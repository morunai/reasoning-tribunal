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
import type { Node, Relation, TribunalRun } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { factsOf } from "./graph/facts";
import { GraphCanvas, type Aim } from "./graph/canvas";
import { LegendPanel, LegendStrip } from "./graph/legend";
import {
  admit, collapse, createModel, expand, expandBranch, fullView, NO_FILTERS, outline, reveal, search, showGroup, shownChildren, startView,
  type Filters, type GroupId, type View,
} from "./graph/model";
import { GraphOutline } from "./graph/outline";
import { nextAnchor, pathOf, tracedScene, type PathOptions } from "./graph/path";
import { PathBar } from "./graph/path-bar";
import { beyondWords, GROUP, hiddenWords, pathWords } from "./graph/words";
import "./graph/graph.css";

/** The canvas draws no more than this. The outline has no limit. */
const LIMIT = 500;
/** From here on, opening everything asks first. */
const LARGE = 120;

type Mode = "canvas" | "outline";

/** What the reader has set. It stays when another run is chosen; what is open and selected belongs to one run. */
interface Settings {
  /** Null: by the width of the screen. */
  mode: Mode | null;
  filters: Filters;
  path: PathOptions;
}
const START: Settings = { mode: null, filters: NO_FILTERS, path: { source: true, challenges: false, revisions: false } };

function Graph({ run, arm, settings, onSettings }: { run: TribunalRun; arm: string; settings: Settings; onSettings: (change: Partial<Settings>) => void }) {
  const { resolver } = useBundle();
  const { open, current, close } = useInspector();
  const { params } = useLocation();
  const model = useMemo(() => createModel(run.graph), [run]);
  const roomy = useMedia("(min-width: 768px)");
  const named = useMedia("(min-width: 900px)");
  const { filters, path: options } = settings;
  const mode = settings.mode ?? (roomy ? "canvas" : "outline");
  /** On a narrow screen the whole outline at once would be hundreds of rows. */
  const byBranch = mode === "outline" && !roomy;
  const setChosen = (next: Mode) => onSettings({ mode: next });
  const setFilters = useCallback((next: Filters) => onSettings({ filters: next }), [onSettings]);

  const [view, setView] = useState<View>(() => startView(model));
  const [aim, setAim] = useState<Aim>({ turn: 0, id: null, with: [], pulse: false });
  const [asking, setAsking] = useState(false);
  const [term, setTerm] = useState("");
  const [at, setAt] = useState(-1);
  const [notice, setNotice] = useState("");
  /** The object whose path is shown. */
  const [anchor, setAnchor] = useState<string | null>(null);
  /** The row of the outline that the reader is on. */
  const [row, setRow] = useState<{ node: string | null; group: GroupId } | null>(null);
  // Where the focus goes from controls that remove themselves.
  const field = useRef<HTMLInputElement>(null);
  const all = useRef<HTMLButtonElement>(null);

  const changed = useMemo(() => new Set(run.changes.map((change) => change.ref)), [run]);
  const scene = useMemo(() => tracedScene(model, view, filters, LIMIT, anchor === null ? null : { anchor, options, changed }), [model, view, filters, anchor, options, changed]);
  const { path } = scene;
  const drawn = useMemo(() => new Set(scene.nodes.map((node) => node.id)), [scene]);

  const selected = current && (current.arm ?? arm) === arm ? (run.graph.nodes.find((node) => node.ref === current.ref)?.id ?? null) : null;
  // The path follows the inspector. It stays when the inspector is closed, so that the canvas can have the whole width.
  const [followed, setFollowed] = useState<string | null>(null);
  if (selected !== followed) {
    setFollowed(selected);
    if (selected) setAnchor(nextAnchor(model, path, selected, drawn.has(selected)));
  }
  const clearPath = useCallback(() => setAnchor(null), []);
  useEffect(() => {
    if (anchor === null) return;
    // The inspector closes by the same key.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) clearPath();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [anchor, clearPath]);

  const rows = useMemo(() => (mode === "outline" ? outline(model, view, filters) : []), [mode, model, view, filters]);
  const facts = useMemo(() => {
    const known = new Map<string, ReturnType<typeof factsOf>>();
    return (node: Node) => {
      let item = known.get(node.id);
      if (!item) known.set(node.id, (item = factsOf(node, resolver, arm)));
      return item;
    };
  }, [resolver, arm]);
  const contents = useCallback(
    (id: string) => {
      const children = shownChildren(model, id, filters);
      if (!children.length || view.expanded.has(id) || !path) return { open: children.length ? view.expanded.has(id) : null, count: children.length };
      // The path has drawn some of them already.
      const more = children.filter((child) => !drawn.has(child.id)).length;
      return { open: more ? false : null, count: more };
    },
    [model, view, filters, path, drawn],
  );
  const inspect = useCallback(
    (id: string) => {
      open(model.nodes.get(id)!.ref, arm);
      // Also when the object is open already and only its path was cleared.
      setAnchor(nextAnchor(model, path, id, true));
    },
    [open, model, arm, path],
  );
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
      // What a search finds beside the path must not be dimmed.
      setAnchor((now) => (now === null || (path?.nodes.has(id) ?? false) ? now : null));
    },
    [model, view, filters, setFilters, path],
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
    if (node) {
      show(node.id);
      setAnchor(node.id);
    }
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

  const filtered = filters.types.size + filters.relations.size > 0;
  const relations = useMemo(() => new Set<Relation>(scene.edges.map((edge) => edge.relation)), [scene]);
  const wording = useMemo(() => {
    if (!path) return "Select a finding to see what it rests on, down to the quoted passages.";
    const lost = pathOf(model, path.anchor, options).adds.size - pathOf(model, path.anchor, options, filters).adds.size;
    const target = resolver.resolveRef(model.nodes.get(path.anchor)!.ref, arm);
    const refs = new Set([path.anchor, ...path.beneath, ...path.disputes.map((dispute) => dispute.id)].map((id) => model.nodes.get(id)!.ref));
    const without = (list: string[]) => list.filter((ref) => !refs.has(ref)).length;
    // With a filter or without the trace, something is missing for another reason.
    const whole = options.source && !lost && target?.kind === "finding";
    return [
      pathWords(path, model, options.source),
      lost > 0 && `${plural(lost, "object")} of the path ${lost === 1 ? "is" : "are"} hidden by filters.`,
      whole && beyondWords(without(target.data.trace.ledger), without(target.data.trace.challenges)),
    ].filter(Boolean).join(" ");
  }, [path, model, options, filters, resolver, arm]);
  const branch = () => {
    if (!row) return;
    const found = row.node === null ? model.groups.find((g) => g.id === row.group) : null;
    const opened = found ? showGroup(found, view, true) : view;
    setView((found ? found.roots : [row.node!]).reduce((next, id) => expandBranch(model, next, id), opened));
  };
  const hit = at >= 0 && hits[at] ? model.nodes.get(hits[at])! : null;

  return (
    // Below 900 pixels the title already carries the label of the layer.
    <OriginBlock origin="experiment" label={named}>
      <div className="relative flex flex-wrap items-end gap-x-4 gap-y-3">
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
            <span className="sr-only">Find a reference or wording</span>
            <input
              ref={field}
              type="search"
              className="field w-full placeholder:text-muted-foreground"
              placeholder="Find a reference or wording"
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
        <div className="flex flex-wrap gap-2">
          {!byBranch && (
            <Button ref={all} variant="secondary" size="md" onClick={() => (model.nodes.size > LARGE && mode === "canvas" ? setAsking(true) : openAll())}>
              Expand all
            </Button>
          )}
          {!byBranch && (
            <Button variant="secondary" size="md" onClick={closeAll}>
              Collapse all
            </Button>
          )}
          <LegendPanel model={model} view={view} filters={filters} onFilters={setFilters} onGroup={mode === "canvas" ? group : null} />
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

      <div className="mt-2 min-w-0">
        <div className="mb-2 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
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
        {byBranch && (
          // Stays in sight, because the selected row can be far down.
          <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 bg-background px-1 py-2">
            <Button variant="secondary" size="md" aria-disabled={!row || undefined} aria-describedby="graph-branch" className={row ? undefined : "text-muted-foreground"} onClick={branch}>
              Expand selected branch
            </Button>
            <Button variant="secondary" size="md" onClick={closeAll}>
              Collapse all
            </Button>
            <p id="graph-branch" className="type-note w-full text-muted-foreground">
              {!row ? "Tap a row to select its branch." : <>Selected: {row.node ? <span className="machine">{model.nodes.get(row.node)!.ref}</span> : GROUP[row.group]}</>}
            </p>
          </div>
        )}
        {mode === "canvas" && (
          <PathBar
            options={options}
            onOptions={(next) => onSettings({ path: next })}
            challenges={path?.disputes.length ?? null}
            revisions={path?.revised.length ?? null}
            active={path !== null}
            onClear={() => {
              const card = path && model.nodes.has(path.anchor) ? path.anchor : null;
              clearPath();
              // The button is gone. The card stays, unless only the path had drawn it.
              focusAfter(() => document.querySelector<HTMLElement>(`[data-graph-node="${CSS.escape(card ?? "")}"]`) ?? document.querySelector<HTMLElement>(".graph-canvas"));
            }}
          >
            {wording}
          </PathBar>
        )}
        {!scene.nodes.length && mode === "canvas" ? (
          <Empty bordered role="status" size="sm" title="The filters hide everything" description="The starting points themselves are filtered out." />
        ) : mode === "canvas" ? (
          <GraphCanvas scene={scene} facts={facts} contents={contents} selected={selected} aim={aim} onInspect={inspect} onToggle={toggle} onOutline={() => {
              setChosen("outline");
              focusAfter(() => document.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]'));
            }} onClear={() => {
              clearPath();
              if (current) close();
            }} legend={<LegendStrip relations={relations} />} />
        ) : rows.length ? (
          <GraphOutline rows={rows} facts={facts} selected={selected} aim={aim} onInspect={inspect} onToggle={toggle} onGroup={group} onActive={setRow} />
        ) : (
          <Empty bordered role="status" size="sm" title="The filters hide everything" description="The starting points themselves are filtered out." />
        )}
        <p id="graph-keys" className="measure mt-2 text-[12px] text-muted-foreground">
          {mode === "canvas"
            ? "Drag to move; hold Ctrl or Cmd and scroll, or pinch, to zoom. With the keyboard: Tab enters the canvas, arrow keys go from card to card, Enter shows its path and opens the inspector, + and - open and close, Escape clears the path. The outline has the same content as a list. Drawn with React Flow and ELK."
            : "Arrow keys move, right opens and left closes, Enter shows the object in the inspector. No link means that one thing caused another."}
        </p>
      </div>
    </OriginBlock>
  );
}

export function GraphView() {
  const { selected } = useArms();
  const run = selected?.tribunal;
  const [settings, setSettings] = useState(START);
  const change = useCallback((next: Partial<Settings>) => setSettings((now) => ({ ...now, ...next })), []);
  return (
    <>
      <ViewHeader
        title="Argument graph"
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
        <Graph key={selected.id} run={run} arm={selected.id} settings={settings} onSettings={change} />
      )}
    </>
  );
}
