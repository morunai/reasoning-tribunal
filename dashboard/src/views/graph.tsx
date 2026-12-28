/** The argument graph: the links that a run recorded, as a canvas or as an outline. */
import { ChevronDown, ChevronUp, GitFork } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { focusAfter } from "@/app/focus";
import { href, useLocation } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { ViewHeader } from "@/components/shared/layout";
import { OriginBlock } from "@/components/shared/origin";
import { Button } from "@/components/ui/knowns/button";
import { Empty } from "@/components/ui/knowns/empty";
import { useInspector } from "@/inspector/inspector-context";
import type { Node, NodeType, Relation, TribunalRun } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { factsOf } from "./graph/facts";
import { GraphCanvas, type Aim } from "./graph/canvas";
import { LegendLine } from "./graph/marks";
import {
  admit, collapse, createModel, expand, fullView, groupIsOpen, NO_FILTERS, outline, RELATIONS, reveal, scene as sceneOf, search, showGroup, shownChildren, startView, TYPES,
  type Filters, type GroupId, type View,
} from "./graph/model";
import { GraphOutline } from "./graph/outline";
import { GROUP, hiddenWords, RELATION, TYPE } from "./graph/words";
import "./graph/graph.css";

/** The canvas draws no more than this. The outline has no limit. */
const LIMIT = 500;
/** From here on, opening everything asks first. */
const LARGE = 120;

const flip = <T,>(set: ReadonlySet<T>, value: T) => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};
const tally = <T extends string>(values: T[]) => {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
};

type Mode = "canvas" | "outline";

function Graph({ run, arm }: { run: TribunalRun; arm: string }) {
  const { resolver } = useBundle();
  const { open, current } = useInspector();
  const { params } = useLocation();
  const model = useMemo(() => createModel(run.graph), [run]);
  const roomy = useMedia("(min-width: 768px)");
  const [chosen, setChosen] = useState<Mode | null>(null);
  const mode = chosen ?? (roomy ? "canvas" : "outline");

  const [view, setView] = useState<View>(() => startView(model));
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [aim, setAim] = useState<Aim>({ turn: 0, id: null, with: [], pulse: false });
  const [asking, setAsking] = useState(false);
  const [term, setTerm] = useState("");
  const [at, setAt] = useState(-1);
  const [notice, setNotice] = useState("");
  const [legend, setLegend] = useState(false);
  // Where the focus goes from controls that remove themselves.
  const field = useRef<HTMLInputElement>(null);
  const all = useRef<HTMLButtonElement>(null);

  const scene = useMemo(() => sceneOf(model, view, filters, LIMIT), [model, view, filters]);
  const rows = useMemo(() => (mode === "outline" ? outline(model, view, filters) : []), [mode, model, view, filters]);
  const facts = useMemo(() => {
    const known = new Map<string, ReturnType<typeof factsOf>>();
    return (node: Node) => {
      let item = known.get(node.id);
      if (!item) known.set(node.id, (item = factsOf(node, resolver, arm)));
      return item;
    };
  }, [resolver, arm]);
  const typeCounts = useMemo(() => tally(run.graph.nodes.map((node) => node.type)), [run]);
  const relationCounts = useMemo(() => tally(run.graph.edges.map((edge) => edge.relation)), [run]);

  const contents = useCallback(
    (id: string) => {
      const count = shownChildren(model, id, filters).length;
      return { open: count ? view.expanded.has(id) : null, count };
    },
    [model, view, filters],
  );
  const inspect = useCallback((id: string) => open(model.nodes.get(id)!.ref, arm), [open, model, arm]);
  const look = (next: Omit<Aim, "turn">) => setAim((now) => ({ ...next, turn: now.turn + 1 }));

  const toggle = useCallback(
    (id: string) => {
      const opening = !view.expanded.has(id);
      setView(opening ? expand(model, view, id) : collapse(model, view, id));
      const beneath = opening ? shownChildren(model, id, filters).map((child) => child.id) : [];
      setAim((now) => ({ turn: now.turn + 1, id, with: beneath, pulse: false }));
    },
    [model, view, filters],
  );

  const show = useCallback(
    (id: string, focus = false) => {
      const next = reveal(model, view, id);
      const allowed = admit(model, next, filters, id);
      setView(next);
      setFilters(allowed);
      setNotice(allowed === filters ? "" : "Some filters were removed to show it.");
      setAim((now) => ({ turn: now.turn + 1, id, with: [], pulse: true, focus }));
    },
    [model, view, filters],
  );

  // An address may name the object to start with: #/graph?focus=F3
  const wanted = params.get("focus");
  const honoured = useRef<string | null>(null);
  useEffect(() => {
    if (wanted === honoured.current) return;
    honoured.current = wanted;
    if (!wanted) return;
    const target = resolver.resolveRef(wanted, arm);
    const node = target && (target.arm ?? arm) === arm ? run.graph.nodes.find((n) => n.ref === target.ref) : undefined;
    if (node) show(node.id);
    else setNotice(`${wanted} has no place in the graph of run ${arm}.`);
  }, [wanted, resolver, arm, run, show]);

  const hits = useMemo(() => search(run.graph, term, (node) => facts(node).text), [run, term, facts]);
  const step = (by: number) => {
    if (!hits.length) return;
    const next = at < 0 ? (by > 0 ? 0 : hits.length - 1) : (at + by + hits.length) % hits.length;
    setAt(next);
    show(hits[next]!);
  };
  const onSearchKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    step(event.shiftKey ? -1 : 1);
  };

  const openAll = () => {
    setAsking(false);
    setView(fullView(model));
    look({ id: null, with: [], pulse: false });
  };
  const closeAll = () => {
    setAsking(false);
    setView(startView(model));
    look({ id: null, with: [], pulse: false });
  };
  const group = (id: GroupId, visible: boolean) => {
    const found = model.groups.find((g) => g.id === id);
    if (found) setView(showGroup(found, view, visible));
  };

  const selected = current && (current.arm ?? arm) === arm ? (run.graph.nodes.find((node) => node.ref === current.ref)?.id ?? null) : null;
  const drawn = useMemo(() => new Set(scene.nodes.map((node) => node.id)), [scene]);
  const filtered = filters.types.size + filters.relations.size > 0;
  /** The signs of the links in short. The panel "Legend and filters" explains each. */
  const strip = (
    <>
      <ul aria-label="Signs of the links" className="flex flex-wrap gap-x-5 gap-y-1 text-[12px]">
        {RELATIONS.filter((relation) => relationCounts.has(relation)).map((relation) => (
          <li key={relation} className="flex items-center gap-1.5">
            <LegendLine relation={relation} /> {RELATION[relation].label}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[12px] text-muted-foreground">Every line is a link that the run recorded. No line means that one thing caused another.</p>
    </>
  );
  const hit = at >= 0 && hits[at] ? model.nodes.get(hits[at])! : null;

  return (
    <OriginBlock origin="experiment">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div role="group" aria-label="Show as" className="flex border border-border-strong">
          {(["canvas", "outline"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => {
                setChosen(value);
                setAsking(false);
              }}
              className="label h-[30px] px-3 text-muted-foreground not-first:border-l not-first:border-border-strong hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground pointer-coarse:h-10"
            >
              {value}
            </button>
          ))}
        </div>
        <div role="search" aria-label="Find in the graph" className="flex min-w-0 flex-1 basis-64 items-end gap-1">
          <label className="min-w-0 flex-1">
            <span className="label mb-1 block text-muted-foreground">Find a reference or wording</span>
            <input
              ref={field}
              type="search"
              className="field w-full"
              value={term}
              onChange={(event) => {
                setTerm(event.target.value);
                setAt(-1);
              }}
              onKeyDown={onSearchKey}
              aria-describedby="graph-hits"
            />
          </label>
          <Button variant="secondary" size="md" aria-label="Previous match" title="Previous match (Shift Enter)" disabled={!hits.length} onClick={() => step(-1)} icon={<ChevronUp />} />
          <Button variant="secondary" size="md" aria-label="Next match" title="Next match (Enter)" disabled={!hits.length} onClick={() => step(1)} icon={<ChevronDown />} />
        </div>
        <div className="flex gap-2">
          <Button ref={all} variant="secondary" size="md" onClick={() => (model.nodes.size > LARGE && mode === "canvas" ? setAsking(true) : openAll())}>
            Expand all
          </Button>
          <Button variant="secondary" size="md" onClick={closeAll}>
            Collapse all
          </Button>
          {roomy && (
            <Button variant="secondary" size="md" aria-expanded={legend} aria-controls="graph-legend" onClick={() => setLegend(!legend)}>
              Legend and filters
            </Button>
          )}
        </div>
      </div>
      <p id="graph-hits" role="status" className="mt-1.5 text-[12px] text-muted-foreground">
        {term.trim() && (hit ? `Match ${at + 1} of ${hits.length}: ${hit.ref}. ` : hits.length ? `${plural(hits.length, "match", "matches")}, also among hidden objects. Enter goes to the first. ` : "No object matches. ")}
        {notice}
      </p>

      {asking && (
        <div role="alert" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 border border-border-strong bg-panel px-3 py-2 text-[13px]">
          <p className="min-w-0 flex-1 basis-72">
            This draws {plural(Math.min(model.nodes.size, LIMIT), "object")}
            {model.nodes.size > LIMIT && ` of ${model.nodes.size}`} and up to {plural(run.graph.edges.length, "link")}. Arranging them can take several seconds, and the picture will be dense. The outline shows the same in reading order.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                openAll();
                focusAfter(() => all.current);
              }}
            >
              Draw all
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setChosen("outline");
                openAll();
                focusAfter(() => all.current);
              }}
            >
              Use the outline
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAsking(false);
                focusAfter(() => all.current);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      <div className={cn("mt-3 grid grid-cols-[minmax(0,1fr)] gap-5", (legend || !roomy) && "@4xl:grid-cols-[minmax(0,1fr)_15.5rem]")}>
        <div className="min-w-0">
          <div className="mb-2 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
            {mode === "canvas" ? (
              <p role="status">
                <span className="tabular-nums">
                  {scene.nodes.length} of {plural(model.nodes.size, "object")}
                </span>{" "}
                and{" "}
                <span className="tabular-nums">
                  {scene.edges.length} of {plural(run.graph.edges.length, "link")}
                </span>{" "}
                drawn. <span className="text-muted-foreground">{hiddenWords(scene.hidden)}.</span>
              </p>
            ) : (
              <p role="status">
                {plural(rows.length, "row")}. <span className="text-muted-foreground">Closed rows and filters hide the others; an object can stand in several places.</span>
              </p>
            )}
            {filtered && (
              <Button
                variant="quiet"
                size="xs"
                onClick={() => {
                  setFilters(NO_FILTERS);
                  focusAfter(() => field.current);
                }}
              >
                Clear filters
              </Button>
            )}
            {mode === "canvas" && selected && !drawn.has(selected) && (
              <span>
                {model.nodes.get(selected)!.ref} is open in the inspector but not drawn.{" "}
                <button type="button" className="text-primary underline underline-offset-2"
                  onClick={() => {
                    // The canvas holds the focus until the card is there.
                    document.querySelector<HTMLElement>(".graph-canvas")?.focus({ preventScroll: true });
                    show(selected, true);
                  }}
                >
                  Draw it
                </button>
              </span>
            )}
          </div>
          {!scene.nodes.length && mode === "canvas" ? (
            <Empty bordered role="status" size="sm" title="The filters hide everything" description="The starting points themselves are filtered out." />
          ) : mode === "canvas" ? (
            <GraphCanvas scene={scene} facts={facts} contents={contents} selected={selected} aim={aim} onInspect={inspect} onToggle={toggle} onOutline={() => {
                setChosen("outline");
                focusAfter(() => document.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]'));
              }} legend={strip} />
          ) : rows.length ? (
            <GraphOutline rows={rows} facts={facts} selected={selected} aim={aim} onInspect={inspect} onToggle={toggle} onGroup={group} />
          ) : (
            <Empty bordered role="status" size="sm" title="The filters hide everything" description="The starting points themselves are filtered out." />
          )}
          <p id="graph-keys" className="measure mt-2 text-[12px] text-muted-foreground">
            {mode === "canvas"
              ? "Drag to move; hold Ctrl or Cmd and scroll, or pinch, to zoom. With the keyboard: Tab enters the canvas, arrow keys go from card to card, Enter opens the inspector, + and - open and close. The outline has the same content as a list. Drawn with React Flow and ELK."
              : "Arrow keys move, right opens and left closes, Enter shows the object in the inspector."}
          </p>
        </div>

        <aside id="graph-legend" hidden={roomy && !legend} aria-label="Legend and filters" className="not-[[hidden]]:grid grid-cols-[minmax(0,1fr)] content-start gap-6 @xl:max-@4xl:grid-cols-2">
          <fieldset className="min-w-0">
            <legend className="label mb-2 text-primary">Links</legend>
            <ul className="space-y-2.5">
              {RELATIONS.filter((relation) => relationCounts.has(relation)).map((relation: Relation) => (
                <li key={relation}>
                  <label className="grid cursor-pointer grid-cols-[14px_minmax(0,1fr)] items-start gap-x-2 text-[12.5px]">
                    <input
                      type="checkbox"
                      className="check mt-0.5"
                      checked={!filters.relations.has(relation)}
                      onChange={() => setFilters({ ...filters, relations: flip(filters.relations, relation) })}
                    />
                    <span>
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 font-medium">{RELATION[relation].label}</span>
                        <span className="text-muted-foreground tabular-nums">{relationCounts.get(relation)}</span>
                        <LegendLine relation={relation} />
                      </span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">{RELATION[relation].explain}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-border pt-2 text-[11.5px] leading-snug text-muted-foreground">
              Every line is a link that the run recorded. The sign stands at the object that is named. No line means that one thing caused another.
            </p>
          </fieldset>
          <div className="space-y-6">
            <fieldset className="min-w-0">
              <legend className="label mb-2 text-primary">Objects</legend>
              <ul className="space-y-1">
                {TYPES.filter((type) => typeCounts.has(type)).map((type: NodeType) => (
                  <li key={type}>
                    <label className="flex cursor-pointer items-center gap-2 text-[12.5px] pointer-coarse:py-1">
                      <input type="checkbox" className="check" checked={!filters.types.has(type)} onChange={() => setFilters({ ...filters, types: flip(filters.types, type) })} />
                      <span className="flex-1">{TYPE[type]}</span>
                      <span className="text-muted-foreground tabular-nums">{typeCounts.get(type)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11.5px] leading-snug text-muted-foreground">What is reached only through a hidden object or link is hidden too.</p>
            </fieldset>
            {mode === "canvas" && model.groups.length > 1 && (
              <fieldset className="min-w-0">
                <legend className="label mb-2 text-primary">Also draw</legend>
                <ul className="space-y-1">
                  {model.groups
                    .filter((g) => g.id !== "answer")
                    .map((g) => (
                      <li key={g.id}>
                        <label className="flex cursor-pointer items-center gap-2 text-[12.5px] pointer-coarse:py-1">
                          <input type="checkbox" className="check" checked={groupIsOpen(g, view)} onChange={() => group(g.id, !groupIsOpen(g, view))} />
                          <span className="flex-1">{GROUP[g.id]}</span>
                          <span className="text-muted-foreground tabular-nums">{g.roots.length}</span>
                        </label>
                      </li>
                    ))}
                </ul>
              </fieldset>
            )}
          </div>
        </aside>
      </div>
    </OriginBlock>
  );
}

export function GraphView() {
  const { selected } = useArms();
  const run = selected?.tribunal;
  return (
    <>
      <ViewHeader
        title="Argument graph"
        lead="How the recorded objects refer to each other. Open a finding to see what lies beneath it."
      />
      {!run || !selected ? (
        <Empty
          bordered
          icon={<GitFork />}
          title="No tribunal run has a result"
          description="Only a tribunal run records links between findings, statements, challenges and passages. This bundle holds arms in which one model worked alone, or runs that failed."
          actions={
            <a className="text-primary underline underline-offset-2" href={href("benchmark")}>
              See the arms in the benchmark lab
            </a>
          }
        />
      ) : run.graph.nodes.length === 0 ? (
        <Empty bordered icon={<GitFork />} title={`Run ${selected.id} has an empty graph`} description="The bundle lists no objects for it, so there is nothing to draw." />
      ) : (
        <Graph key={selected.id} run={run} arm={selected.id} />
      )}
    </>
  );
}
