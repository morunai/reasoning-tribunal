/** One conclusion and what it rests on, opened one step at a time: as a map, or as an outline. */
import { Check, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { focusAfter } from "@/app/focus";
import { href, navigate, useLocation } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { DisclosureLine } from "@/components/shared/disclosure";
import { ViewHeader } from "@/components/shared/layout";
import { Select, type Choice } from "@/components/shared/select";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useEvidence } from "@/evidence/evidence-context";
import type { TribunalRun } from "@/lib/bundle-types";
import { integer, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { claimLine } from "./claim";
import { factsOf, quotedIn, type Facts } from "./facts";
import { ArgumentMap, type ArgumentParts } from "./map";
import { close, createModel, deeper, LIMIT, open as openStep, openedStep, openWay, reach, shown as shownOf, stage, STAGES, startView, type Facet, type View } from "./model";
import { ArgumentOutline } from "./outline";
import { beyondWords, countWords, GROUP, STAGE, UPWARDS } from "./words";
import "./argument.css";

type Mode = "map" | "outline";
/** So many places that an object leads to are named before the rest is a number. */
const LEADS = 5;

function Argument({ run, arm, start, lost, mode, onMode }: { run: TribunalRun; arm: string; start: string | null; lost: string | null; mode: Mode; onMode: (mode: Mode) => void }) {
  const { bundle, resolver } = useBundle();
  const evidence = useEvidence();
  const model = useMemo(() => createModel(run.graph, run.changes), [run]);
  const first = model.byRef.get("answer") ?? model.groups[0]!.roots[0]!;
  const root = (start !== null && model.byRef.get(start)) || first;

  /** What is open, for each conclusion that has been looked at, so that going back finds it as it was left. */
  const [views, setViews] = useState<Record<string, View>>({});
  const [notice, setNotice] = useState<{ root: string; text: string } | null>(null);
  const view = useMemo(() => views[root] ?? startView(model, root), [views, model, root]);
  const setView = useCallback((next: View) => setViews((all) => ({ ...all, [root]: next })), [root]);

  const limit = mode === "map" ? LIMIT : Infinity;
  const shown = useMemo(() => shownOf(model, root, view, limit), [model, root, view, limit]);
  const known = useMemo(() => new Map<string, Facts>(), [model, resolver, arm]);
  const facts = useCallback(
    (id: string) => {
      let own = known.get(id);
      if (!own) known.set(id, (own = factsOf(model.items.get(id)!, resolver, arm)));
      return own;
    },
    [known, model, resolver, arm],
  );
  const quoted = useCallback((parent: string, entry: string) => quotedIn(resolver.resolveRef(model.items.get(parent)!.ref, arm), model.items.get(entry)!.ref), [model, resolver, arm]);

  const { current } = evidence;
  const selected = current && (current.arm ?? arm) === arm ? (model.byRef.get(current.ref) ?? null) : null;
  const inspect = (id: string) => void evidence.open(model.items.get(id)!.ref, arm);
  /** An address without a run means the primary one, so another run is named. */
  const place = (id: string) => (id === first ? {} : { focus: arm === bundle.bundle.primary_arm ? model.items.get(id)!.ref : `${arm}:${model.items.get(id)!.ref}` }) as Record<string, string>;
  const goTo = (id: string) => navigate("research/argument", place(id));
  const startFrom = (id: string) => {
    goTo(id);
    // The button that asked for it is gone.
    requestAnimationFrame(() => focusAfter(() => document.querySelector<HTMLElement>(`[data-graph-node="${CSS.escape(id)}"], [data-row="${CSS.escape(id)}"]`)));
  };
  const step = (id: string, facet: Facet, all = false) => {
    setNotice(null);
    if (openedStep(view, id, facet) && !all) return setView(close(model, root, view, id, facet));
    const next = openStep(model, root, view, { id, facet, all }, limit);
    setView(next.view);
    if (next.closed) setNotice({ root, text: `${plural(next.closed, "earlier step")} closed to keep the map readable.` });
  };

  const choices = useMemo((): Choice[] => {
    const listed = model.groups
      // Nothing is recorded beneath an open question, so there is no argument to follow.
      .filter((group) => group.id !== "questions")
      .flatMap((group) => group.roots.map((id) => ({ value: id, code: facts(id).type === "answer" ? undefined : facts(id).ref, label: claimLine(facts(id).text, 90), group: GROUP[group.id] })));
    if (listed.some((choice) => choice.value === root)) return listed;
    return [{ value: root, code: facts(root).ref, label: claimLine(facts(root).text, 90), group: facts(root).name }, ...listed];
  }, [model, facts, root]);
  const at = choices.findIndex((choice) => choice.value === root);
  const turn = (by: 1 | -1) => {
    const next = choices[at + by];
    if (next) goTo(next.value);
  };

  const above = model.parents.get(root) ?? [];
  const target = resolver.resolveRef(model.items.get(root)!.ref, arm);
  const beyond = useMemo(() => {
    if (target?.kind !== "finding") return "";
    const refs = new Set([...reach(model, root)].map((id) => model.items.get(id)!.ref));
    const without = (list: string[]) => list.filter((ref) => !refs.has(ref)).length;
    return beyondWords(without(target.data.trace.ledger), without(target.data.trace.challenges));
  }, [target, model, root]);
  const [here, hidden] = countWords(shown);
  /** Named by the run itself as serious and unsettled beneath the conclusion. */
  const serious = target?.kind === "answer" ? target.data.serious_challenges : target?.kind === "finding" ? target.data.trace.serious_challenges : [];
  const fresh = JSON.stringify(view) === JSON.stringify(startView(model, root));
  const parts: ArgumentParts = { model, root, view, facts, quoted, selected, onInspect: inspect, onStep: step, onStart: startFrom };

  return (
    <>
      {/* The head of the tool and its menu are not printed. The outline begins with the conclusion itself. */}
      <h2 className="type-section mb-5 hidden print:block">Argument, run {arm}</h2>
      <div className="no-print flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-72 items-end gap-1.5">
          <Select label="Start from" className="max-w-[34rem] min-w-0 flex-1" value={root} onChange={goTo} choices={choices} />
          <Button variant="ghost" size="sm" aria-label="Previous conclusion" title="Previous" aria-disabled={at <= 0} className="aria-disabled:opacity-40" onClick={() => turn(-1)} icon={<ChevronLeft />} />
          <Button variant="ghost" size="sm" aria-label="Next conclusion" title="Next" aria-disabled={at >= choices.length - 1} className="aria-disabled:opacity-40" onClick={() => turn(1)} icon={<ChevronRight />} />
        </div>
        <SegmentedControl label="Show as" segments={[{ value: "map", label: "Map" }, { value: "outline", label: "Outline" }]} value={mode} onChange={onMode} />
      </div>

      {(above.length > 0 || lost) && (
        <p className="no-print type-note mt-3 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-muted-foreground">
          {lost && <span role="status">{lost}</span>}
          {above.slice(0, LEADS).map((parent, i) => {
            const words = UPWARDS[parent.edges[0]!.relation];
            const same = i > 0 && words === UPWARDS[above[i - 1]!.edges[0]!.relation];
            const next = above[i + 1];
            const own = facts(parent.id);
            return (
              <span key={parent.id} className={cn(i > 0 && !same && "ml-3")}>
                {!same && `${words} `}
                <a className="link" href={href("research/argument", place(parent.id))} title={claimLine(own.text, 160)}>
                  {own.type === "answer" ? "the answer" : own.type === "finding" ? own.ref : `${own.type === "next_step" ? own.name.toLowerCase() : own.name} ${own.ref}`}
                </a>
                {next && words === UPWARDS[next.edges[0]!.relation] && i < LEADS - 1 && ","}
              </span>
            );
          })}
          {above.length > LEADS && <span>and {above.length - LEADS} more</span>}
        </p>
      )}

      <div className="no-print mt-6 mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-4">
        <div role="group" aria-label="Open for everything shown" className="flex flex-wrap items-center gap-1.5">
          {STAGES.map((which) => {
            const { count, open, fits, next } = stage(model, root, view, which, limit);
            const { label, explain } = STAGE[which];
            // Nothing on these cards is not nothing at all: what lies further down is counted, and one press leads there.
            const below = count === 0 && which !== "beneath" ? deeper(model, root, view, which, which === "challenges" ? serious : []) : [];
            // The run's own trace can name more than the links lead to, so its count is the one that is shown.
            const total = which === "challenges" && serious.length ? serious.length : below.length;
            const kind = which === "challenges" && below.some((id) => serious.includes(model.items.get(id)!.ref)) ? " serious" : "";
            const off = !open && !below.length && (count === 0 || !fits);
            const why = below.length ? `None on these cards. Opens the way to the first of ${integer(total)}${kind} further down` : count === 0 ? "None recorded beneath this conclusion" : fits || open ? explain : `${plural(count, "object")}: more than the map holds. Open one card at a time, or use the outline.`;
            return (
              <button
                key={which}
                type="button"
                aria-pressed={open}
                aria-disabled={off || undefined}
                title={why}
                onClick={() => {
                  if (below.length) {
                    const way = openWay(model, root, view, below[0]!, limit);
                    setView(way.view);
                    const others = below.length > 1 ? " Open the others from their own cards or in the outline." : "";
                    return setNotice({ root, text: `Opened the way to ${facts(below[0]!).ref}.${others}${way.closed ? ` ${plural(way.closed, "earlier step")} closed to keep the map readable.` : ""}` });
                  }
                  if (off) return setNotice({ root, text: `${label}: ${why.charAt(0).toLowerCase()}${why.slice(1)}${why.endsWith(".") ? "" : "."}` });
                  setNotice(null);
                  setView(next);
                }}
                className="inline-flex h-8 items-center gap-2 rounded-full border border-border-strong px-3 text-[13px] font-medium text-foreground transition-colors duration-(--dur-state) hover:bg-muted aria-disabled:border-border aria-disabled:text-faint aria-pressed:border-primary-line aria-pressed:bg-primary-soft aria-pressed:text-strong pointer-coarse:h-10"
              >
                {open && <Check aria-hidden className="size-3.5 text-primary" />}
                {label}
                <span className="font-normal text-muted-foreground tabular-nums">{below.length ? `none here, ${integer(total)}${kind} further down` : count}</span>
              </button>
            );
          })}
          {/* Never taken away: a button that goes while it has the focus loses it. */}
          <Button variant="ghost" size="sm" aria-disabled={fresh} className="aria-disabled:opacity-45" onClick={() => (setNotice(null), setView(startView(model, root)))} icon={<RotateCcw />}>
            Start over
          </Button>
        </div>
        <p role="status" className="type-note min-w-0 text-muted-foreground">
          <span className="text-foreground">{here}</span> {hidden} {notice?.root === root && notice.text}
        </p>
      </div>

      {mode === "map" && (
        <div className="print:hidden">
          <ArgumentMap key={root} {...parts} shown={shown} />
        </div>
      )}
      {/* A map is wider than paper and its cards cannot wrap there. The outline has the same objects and steps as running text. */}
      <div className={mode === "map" ? "hidden print:block" : "max-w-[60rem] max-md:-mx-3"}>
        <ArgumentOutline key={root} {...parts} onClose={(id) => setView(close(model, root, view, id))} />
      </div>

      <DisclosureLine className="no-print mt-8 border-t border-border pt-4" line="How to read this">
        <div className="space-y-2 text-muted-foreground">
          <p>A line says that one object names another: as its source, its basis, the words it quotes, or what it disputes. No line means that one thing caused another.</p>
          <p>The words on each card say which of these it is. On the map a dotted line leads to quoted or earlier words and a broken one to a challenge. A card stands once, also when several objects name it; their lines all lead there.</p>
          <p>“Quotes” says that the words are in the passage, not that the passage proves the claim. A challenge that still stands is not thereby right.</p>
          {beyond && <p>{beyond}</p>}
          <p id="argument-keys">
            {mode === "map"
              ? "With the keyboard: the arrow keys go from card to card, Tab to what a card can open, Enter shows the card in the evidence panel."
              : "With the keyboard: the arrow keys move, right opens and left closes, Enter shows an object in the evidence panel."}
          </p>
        </div>
      </DisclosureLine>
    </>
  );
}

export function ArgumentTool() {
  const { bundle, resolver } = useBundle();
  const { selected, select } = useArms();
  const { current } = useEvidence();
  const wanted = useLocation().params.get("focus");
  const roomy = useMedia("(min-width: 768px)");
  const [chosen, setChosen] = useState<Mode | null>(null);

  // An address may name the conclusion to start with: #/research/argument?focus=F3 or C:F3. It belongs to the run that
  // it was opened for: findings are numbered afresh in every run, so in another one the same number is another finding.
  const lookUp = () => {
    if (!wanted) return { wanted, arm: null, ref: null };
    // A link from the evidence panel means the object in the panel.
    const home = current?.arm && current.ref === wanted ? current.arm : (selected?.id ?? bundle.bundle.primary_arm);
    const target = resolver.resolveRef(wanted, home);
    return { wanted, arm: target?.arm ?? home, ref: target?.ref ?? null };
  };
  const [asked, setAsked] = useState(lookUp);
  if (asked.wanted !== wanted) setAsked(lookUp());
  const { arm: askedArm } = asked;
  useEffect(() => {
    if (askedArm && askedArm !== selected?.id) select(askedArm);
    // Only when the address changes. After that the reader's own choice of a run counts.
  }, [asked]);

  const run = selected?.tribunal;
  const here = asked.arm === selected?.id;
  const start = here ? asked.ref : null;
  const found = start !== null && run?.graph.nodes.some((node) => node.ref === start);
  const lost = here && wanted && !found ? `${wanted} has no place in the argument of run ${selected?.id}, so this starts from the answer.` : null;
  return (
    <>
      <ViewHeader title="Argument" lead="Start from one conclusion and open what it rests on, one step at a time." />
      {!run || !selected ? (
        <EmptyState
          title="No run here recorded how its conclusions hang together"
          description="Only a run in which several models challenge each other records these links."
          actions={
            <a className="link" href={href("research/benchmark")}>
              See what the runs did in Benchmark
            </a>
          }
        />
      ) : run.graph.nodes.length === 0 ? (
        <EmptyState title={`Run ${selected.id} has no recorded links`} description="So there is nothing to follow here." />
      ) : (
        <Argument key={selected.id} run={run} arm={selected.id} start={start} lost={lost} mode={chosen ?? (roomy ? "map" : "outline")} onMode={setChosen} />
      )}
    </>
  );
}
