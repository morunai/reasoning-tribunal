import { useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { focusAfter } from "@/app/focus";
import { href, navigate, useLocation } from "@/app/router";
import { DisclosureLine, DisclosureSection } from "@/components/shared/disclosure";
import { ViewHeader } from "@/components/shared/layout";
import { LayerMark } from "@/components/shared/layer-mark";
import { RefList } from "@/components/shared/ref-link";
import { Select } from "@/components/shared/select";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEvidence } from "@/evidence/evidence-context";
import type { Entry } from "@/lib/bundle-types";
import { integer, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CONFLICT_NOTE, SOURCE_KIND } from "@/lib/labels";
import { Chronicle } from "./timeline/chronicle";
import { isQuoted, readingsOf } from "./timeline/chronology";
import { Compare } from "./timeline/compare";
import { decisionActions } from "./timeline/decisions";
import { heldBackText, knownBy, type Cutoff } from "./timeline/known";
import { Lanes } from "./timeline/lanes";
import { firstLevel, kindsOf, LEVEL, LEVELS, openGroup, periodFor, type Level } from "./timeline/levels";
import {
  bucketWeeks,
  challengeTensions,
  clampPeriod,
  findGaps,
  hypothesisTensions,
  inPeriod,
  isoDay,
  parseSent,
  placeFindings,
  placeHypotheses,
  shiftPeriod,
  splitByDate,
  timesOf,
  zoomPeriod,
  type DatedEntry,
  type Mark,
  type Period,
} from "./timeline/model";
import { gapText, Strip } from "./timeline/strip";
import { Tables } from "./timeline/tables";
import "./timeline/timeline.css";

/** Where the chronology starts with the passages that a finding quotes instead of all of them. A matter of length, not of the record. */
const MANY = 40;
const VIEWS = [
  { value: "chronology", label: "Chronology" },
  { value: "detailed", label: "Detailed view" },
] as const;
const SEND_TIME = "A date here is when a message was sent, not when the events in it happened.";

export function TimelineView() {
  const { bundle } = useBundle();
  const { dated, undated } = useMemo(() => splitByDate(bundle.case.entries), [bundle]);
  return dated.length ? <Dated dated={dated} undated={undated.length} /> : <Undated entries={undated} />;
}

/** What there is instead of a timeline. How many passages of which kind there are is a detail, and stands behind the help. */
function Undated({ entries }: { entries: Entry[] }) {
  const kinds = (["question", "context", "document"] as const).map((kind) => ({ kind, count: entries.filter((e) => e.source_kind === kind).length })).filter(({ count }) => count > 0);
  return (
    <>
      <ViewHeader title="Timeline" lead="What was sent when." />
      <EmptyState
        title="No passage here has a date"
        description="So there is no chronology to show. The passages can be read in the order of their source, which is not the order in time."
        actions={
          <a className="link" href={href("research/evidence")}>
            Read the passages in source order
          </a>
        }
        help={
          <>
            <p>A date is read only from a header line above a passage, never guessed from its text.</p>
            <p>
              {plural(entries.length, "passage")} without a date: {kinds.map(({ kind, count }) => `${integer(count)} from the ${SOURCE_KIND[kind].toLowerCase()}`).join(", ")}.
            </p>
          </>
        }
      />
    </>
  );
}

/** Never `disabled`: a button that becomes disabled while it has the focus loses it. */
const INERT = "aria-disabled:cursor-default aria-disabled:opacity-60";

/** A day to type, or null for an empty field. One that cannot be used stays in the field, with the reason, until it is corrected. */
function DayField({ label, day, bounds, take, field }: { label: string; day: number | null; bounds: Period; take: (value: string) => boolean; field?: Ref<HTMLInputElement> }) {
  const id = useId();
  const written = day === null ? "" : isoDay(day);
  const [draft, setDraft] = useState(written);
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    setDraft(written);
    setWrong(false);
  }, [written]);
  const range = `${isoDay(bounds.from)} to ${isoDay(bounds.to)}`;
  const enter = () => setWrong(!take(draft.trim()));
  return (
    <div className="relative">
      <label htmlFor={id} className="label mb-1 block text-muted-foreground">
        {label}
      </label>
      <input
        ref={field}
        id={id}
        type="text"
        inputMode="numeric"
        maxLength={10}
        placeholder="yyyy-mm-dd"
        aria-description={`Year, month, day; from ${range}`}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-wrong` : undefined}
        className={cn("field w-32 font-mono", wrong && "border-critical")}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={enter}
        onKeyDown={(event) => event.key === "Enter" && enter()}
      />
      {wrong && (
        <p id={`${id}-wrong`} role="alert" className="type-note mt-1 w-32 leading-snug text-critical">
          Not a day of this case. Use {range}.
        </p>
      )}
    </div>
  );
}

function Dated({ dated, undated }: { dated: DatedEntry[]; undated: number }) {
  const { bundle, resolver } = useBundle();
  const { selected } = useArms();
  const detailed = useLocation().params.get("view") === "detailed";
  const show = (view: "chronology" | "detailed") => navigate("research/timeline", view === "detailed" ? { view } : {});
  const { open } = useEvidence();
  const primary = bundle.bundle.primary_arm;
  const arm = selected?.id ?? null;
  const run = selected?.tribunal ?? null;

  const [cutoff, setCutoff] = useState<Cutoff>(null);
  const planned = useMemo(() => decisionActions(bundle), [bundle]);
  // The recommendations were written with every passage in view, so none of them belongs to an earlier day.
  const actions = cutoff === null && planned.dated.length ? planned.dated : null;

  const record = useMemo(() => {
    const times = timesOf(dated);
    const hypotheses = bundle.analysis?.hypotheses ?? [];
    const challenged = run && arm ? challengeTensions(run, arm, resolver, times) : { tensions: [], unpaired: [] };
    return {
      entries: new Map(dated.map(({ entry }) => [entry.id, entry])),
      findings: run && arm ? placeFindings(run, arm, times) : { placed: [], unplaced: [] },
      hypotheses: hypotheses.length ? placeHypotheses(hypotheses, resolver, primary, times) : null,
      tensions: [...challenged.tensions, ...hypothesisTensions(hypotheses, times)],
      unpaired: challenged.unpaired,
    };
  }, [bundle, resolver, dated, run, arm, primary]);

  const known = useMemo(
    () => knownBy({ entries: dated, findings: record.findings.placed, hypotheses: record.hypotheses?.placed ?? null, tensions: record.tensions }, cutoff),
    [dated, record, cutoff],
  );
  const { threads, flags, kinds } = useMemo(
    () => ({
      threads: [...new Set(known.entries.flatMap(({ entry }) => entry.thread ?? []))].sort(),
      flags: [...new Set(known.entries.flatMap(({ entry }) => entry.flags))].sort(),
      kinds: kindsOf(known.entries),
    }),
    [known],
  );

  /** The days that can be asked for, whatever is hidden. */
  const all = useMemo((): Period => ({ from: Math.floor(dated[0]!.at), to: Math.floor(dated.at(-1)!.at) }), [dated]);
  // The excerpts end at the last one, or at the chosen day: after it nothing may look like a gap.
  const [first, last] = [all.from, cutoff ?? dated.at(-1)!.at];
  const firstAction = actions?.[0]?.at ?? first;
  const lastAction = actions?.at(-1)?.at ?? last;
  const bounds = useMemo((): Period => ({ from: Math.floor(Math.min(first, firstAction)), to: Math.floor(Math.max(last, lastAction)) }), [first, last, firstAction, lastAction]);
  const [period, setPeriod] = useState(bounds);
  const [level, setLevel] = useState<Level>(() => firstLevel(dated.length, bounds));
  const [thread, setThread] = useState("");
  const [flag, setFlag] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);

  const shown = useMemo(() => {
    const entries = known.entries.filter(({ entry }) => (!thread || entry.thread === thread) && (!flag || entry.flags.includes(flag)));
    const ids = new Set(entries.map(({ entry }) => entry.id));
    const weeks = bucketWeeks(entries.map((e) => e.at), first, last);
    const some = (marks: Mark[]) => marks.some((m) => ids.has(m.entry));
    return {
      entries,
      ids,
      weeks,
      gaps: findGaps(weeks),
      findings: known.findings.filter((p) => some(p.marks)),
      hypotheses: known.hypotheses?.filter((p) => some(p.marks)) ?? null,
      tensions: known.tensions.filter((t) => t.sides.some((s) => some(s.marks))),
    };
  }, [known, thread, flag, first, last]);

  const readings = useMemo(() => readingsOf(known), [known]);
  const quoted = useMemo(() => shown.entries.filter(({ entry }) => isQuoted(readings.get(entry.id))), [shown, readings]);
  const [asked, setAsked] = useState<"quoted" | "all" | null>(null);
  // Without a quoted passage there is nothing to choose, and the switch is not shown.
  const which = quoted.length ? (asked ?? (dated.length > MANY ? "quoted" : "all")) : "all";
  const listed = which === "quoted" ? quoted : shown.entries;

  const most = useMemo(() => Math.max(1, ...bucketWeeks(known.entries.map((e) => e.at), first, last).map((w) => w.count)), [known, first, last]);

  const within = useMemo(() => {
    const seen = (marks: Mark[]) => marks.some((m) => inPeriod(m.at, period));
    return {
      entries: shown.entries.filter((e) => inPeriod(e.at, period)),
      findings: shown.findings.filter((p) => seen(p.marks)),
      hypotheses: shown.hypotheses?.filter((p) => seen(p.marks)) ?? null,
      tensions: shown.tensions.filter((t) => t.sides.some((s) => seen(s.marks))),
      actions: actions?.filter((a) => inPeriod(a.at, period)) ?? null,
    };
  }, [shown, period, actions]);

  const filtered = thread !== "" || flag !== "";
  const whole = period.from === bounds.from && period.to === bounds.to;
  const comparison = known.tensions.find((t) => t.id === chosen) ?? null;
  const closeComparison = () => {
    setChosen(null);
    // Back to the connector, or to the start of the view when the filters have hidden it.
    const connector = document.querySelector<HTMLElement>(`button[data-item="${CSS.escape(chosen ?? "")}"]`);
    (connector ?? document.getElementById("view-title"))?.focus({ preventScroll: true });
  };
  const reset = () => {
    setThread("");
    setFlag("");
    setPeriod(bounds);
    // The button goes away with the filters.
    focusAfter(() => start.current);
  };
  const start = useRef<HTMLInputElement>(null);
  const asKnown = useRef<HTMLInputElement>(null);
  const showUntil = (day: Cutoff) => {
    if (day === cutoff) return;
    setCutoff(day);
    const end = day ?? Math.max(all.to, Math.floor(planned.dated.at(-1)?.at ?? all.to));
    const from = day === null ? Math.min(all.from, Math.floor(planned.dated[0]?.at ?? all.from)) : all.from;
    setPeriod({ from, to: end });
    // A filter for something that only later passages have would leave nothing and could not be seen.
    const left = dated.filter((e) => day === null || e.at < day + 1);
    if (!left.some(({ entry }) => entry.thread === thread)) setThread("");
    if (!left.some(({ entry }) => entry.flags.includes(flag))) setFlag("");
  };
  const typedCutoff = (value: string) => {
    const day = parseSent(value);
    if (value !== "" && (day === null || day < all.from || day > all.to)) return false;
    showUntil(value === "" ? null : Math.floor(day!));
    return true;
  };
  const choose = (next: Level) => {
    setLevel(next);
    setPeriod(periodFor(next, period, bounds));
  };
  const typed = (edge: "from" | "to", value: string) => {
    const day = parseSent(value);
    if (day === null || day < bounds.from || day > bounds.to) return false;
    setPeriod(clampPeriod(edge === "from" ? { from: day, to: Math.max(day, period.to) } : { from: Math.min(day, period.from), to: day }, bounds));
    return true;
  };

  return (
    <>
      <ViewHeader title="Timeline" lead={SEND_TIME}>
        {undated > 0 && (
          <p className="type-note mt-1.5 text-muted-foreground">
            {plural(undated, "passage")} of this case {undated === 1 ? "has" : "have"} no send time and {undated === 1 ? "is" : "are"} not listed here.
          </p>
        )}
        {!detailed && (
          <DisclosureLine className="mt-1.5" line="How to read this">
            Every line is a passage of the input, at the time it was sent; the bundle does not record who wrote it. A filled dot marks one that a finding of the chosen run quotes. That says that the models used it, not that it matters more or that it is true.
          </DisclosureLine>
        )}
      </ViewHeader>
      <Tabs value={detailed ? "detailed" : "chronology"} onValueChange={(view) => show(view as "chronology" | "detailed")}>
        <TabsList aria-label="How to show the time">
          {VIEWS.map(({ value, label }) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* One panel for both: they share the filters, which keep their places. */}
        <TabsContent value={detailed ? "detailed" : "chronology"}>

      <div role="group" aria-label="Filters and period" className="flex flex-wrap items-start gap-x-4 gap-y-3">
        {threads.length > 0 && (
          <Select className="w-40" label="Thread" value={thread} onChange={setThread} choices={[{ value: "", label: "All" }, ...threads.map((t) => ({ value: t, label: t }))]} />
        )}
        {flags.length > 0 && (
          <Select className="w-40" label="Flag" value={flag} onChange={setFlag} choices={[{ value: "", label: "All" }, ...flags.map((t) => ({ value: t, label: t }))]} />
        )}
        {!detailed && <DayField field={asKnown} label="As known on" day={cutoff} bounds={all} take={typedCutoff} />}
        {!detailed && quoted.length > 0 && (
          <div>
            <p aria-hidden className="label mb-1 text-muted-foreground">
              Passages
            </p>
            <SegmentedControl label="Which passages" value={which} onChange={setAsked} segments={[{ value: "all", label: `All ${shown.entries.length}` }, { value: "quoted", label: `Quoted by a finding ${quoted.length}` }]} />
          </div>
        )}
        {detailed && (
          <>
            {(["from", "to"] as const).map((edge) => (
              <DayField key={edge} field={edge === "from" ? start : undefined} label={edge === "from" ? "Shown from" : "to"} day={period[edge]} bounds={bounds} take={(value) => typed(edge, value)} />
            ))}
            <DayField field={asKnown} label="As known on" day={cutoff} bounds={all} take={typedCutoff} />
            <div>
              <p aria-hidden className="label mb-1 text-muted-foreground">
                Zoom level
              </p>
              <SegmentedControl label="Zoom level" value={level} onChange={choose} segments={LEVELS.map((l) => ({ value: l, label: <span title={LEVEL[l].explain}>{LEVEL[l].label}</span> }))} />
            </div>
            <div role="group" aria-label="Move the period" className="flex basis-full flex-wrap gap-2">
              <Button size="sm" variant="secondary" className={INERT} aria-disabled={period.from === bounds.from} onClick={() => !(period.from === bounds.from) && setPeriod(shiftPeriod(period, -1, bounds))}>
                Earlier
              </Button>
              <Button size="sm" variant="secondary" className={INERT} aria-disabled={period.to === bounds.to} onClick={() => !(period.to === bounds.to) && setPeriod(shiftPeriod(period, 1, bounds))}>
                Later
              </Button>
              <Button size="sm" variant="secondary" className={INERT} aria-disabled={period.from === period.to} onClick={() => !(period.from === period.to) && setPeriod(zoomPeriod(period, 0.5, bounds))}>
                Zoom in
              </Button>
              <Button size="sm" variant="secondary" className={INERT} aria-disabled={whole} onClick={() => !(whole) && setPeriod(zoomPeriod(period, 2, bounds))}>
                Zoom out
              </Button>
            </div>
          </>
        )}
      </div>
      <div className="type-note mt-4 mb-6 flex min-h-6 flex-wrap items-center gap-x-5 gap-y-1">
        <p role="status" className="text-muted-foreground">
          {detailed
            ? `${integer(within.entries.length)} of ${plural(known.entries.length, "dated passage")} shown, ${isoDay(period.from)} to ${isoDay(period.to)}`
            : `${integer(listed.length)} of ${plural(known.entries.length, "dated passage")} listed`}
        </p>
        {!detailed && filtered && (
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              setThread("");
              setFlag("");
              focusAfter(() => asKnown.current);
            }}
          >
            Clear filters
          </Button>
        )}
        {detailed && (filtered || !whole) && (
          <Button variant="quiet" size="sm" onClick={reset}>
            Show the whole period without filters
          </Button>
        )}
      </div>

      <div className={cn(cutoff !== null && "panel mb-8")}>
        <div role="status">
          {cutoff !== null && (
            <>
              <p className="font-semibold">As known on {isoDay(cutoff)}</p>
              {heldBackText(known, { actions: planned.dated.length, undated }).map((line, i) => (
                <p key={i} className="measure type-note mt-1">
                  {line}
                </p>
              ))}
            </>
          )}
        </div>
        {cutoff !== null && (
          <Button
            className="mt-4"
            variant="secondary"
            size="sm"
            onClick={() => {
              showUntil(null);
              focusAfter(() => asKnown.current);
            }}
          >
            Show what came later as well
          </Button>
        )}
      </div>

      {!detailed ? (
        <Chronicle
          entries={listed}
          readings={readings}
          actions={actions}
          primary={primary}
          onCompare={(tension) => {
            setChosen(tension.id);
            show("detailed");
          }}
          onAction={href("research/decision-study", bundle.analysis?.decision ? {} : { tab: "study" })}
        />
      ) : (
        <>
          <h2 className="type-section mb-3">Statements and readings</h2>
          <Lanes
            entries={shown.entries}
            shown={shown.ids}
            kinds={kinds}
            level={level}
            gaps={shown.gaps}
            findings={shown.findings}
            hypotheses={shown.hypotheses}
            heldBack={known.hidden.hypotheses}
            actions={actions}
            tensions={shown.tensions}
            period={period}
            chosen={comparison}
            arm={arm}
            onGroup={(group) => {
              if (level === "events") return;
              const next = openGroup(group, level, bounds);
              setLevel(next.level);
              setPeriod(next.period);
              // The mark is replaced by those in it: the focus goes to the first of them.
              focusAfter(() => document.querySelector<HTMLElement>('[aria-label^="What the author wrote"] button[data-item]'));
            }}
            onAction={() => navigate("research/decision-study", bundle.analysis?.decision ? {} : { tab: "study" })}
            onChoose={(tension) => {
              setChosen(tension.id);
              open(tension.id);
            }}
          />
          {comparison && <Compare tension={comparison} arm={arm} entries={record.entries} onClose={closeComparison} />}

          <section className="mt-12">
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 className="type-section">Number of selected excerpts per week</h2>
              <LayerMark origin="experiment" />
            </div>
            <p className="measure type-note mb-3 text-muted-foreground">
              The strip shows how many excerpts were selected, not how strongly anyone felt. Drag across it, or move its two handles, to choose the period.
            </p>
            <Strip most={most} weeks={shown.weeks} gaps={shown.gaps} period={period} bounds={bounds} onChange={setPeriod} />
            {shown.gaps.length > 0 && (
              <details className="disclosure type-note mt-3">
                <summary className="w-fit text-muted-foreground">
                  Hatched: {plural(shown.gaps.length, "gap")} without {filtered ? "an excerpt that matches the filters" : "a selected excerpt"}
                </summary>
                <ul className="mt-1.5 space-y-0.5 machine">
                  {shown.gaps.map((gap) => (
                    <li key={gap.from}>{gapText(gap)}</li>
                  ))}
                </ul>
                <p className="measure mt-1.5 text-muted-foreground">A gap says that nothing from these weeks is in the selection. It does not say that nothing was written or nothing happened.</p>
              </details>
            )}
          </section>

          <DisclosureSection title="How to read it" hint="what the marks and lines mean, and what is not on the axis" className="mt-12">
            <ul className="measure type-note list-disc space-y-1.5 pl-4">
              <li>A finding stands at the dates of the passages it quotes. When it quotes several dates, a line joins them, with a tick at each one. The line does not mean that the finding covers the time in between.</li>
              {record.hypotheses && <li>On the line of a hypothesis a square is a passage cited in support of it, and two bars are a passage cited against it. More marks do not make it better supported.</li>}
              <li>An outlined tick is a passage cited only through something else, or one of several places where the quoted words occur. A faint tick belongs to a passage that the filters leave out. ‹ and › mean that cited dates lie outside the period.</li>
              <li>Years and months show one mark with the number of passages in it, and a bar from the first to the last. The number says how many excerpts were selected, not how much happened.</li>
              {kinds.length > 0 && <li>The lanes of what the author wrote follow the kind that a passage's own header names. Nothing was sorted by its wording.</li>}
              {actions && (
                <li>
                  Under Decisions stand recommended next actions at the date that they name. They are recommendations from models, not things that were done.
                  {planned.undated > 0 && ` ${plural(planned.undated, "other next action")} ${planned.undated === 1 ? "names" : "name"} no calendar date and ${planned.undated === 1 ? "is" : "are"} not on the axis.`}
                </li>
              )}
              {known.tensions.length > 0 ? (
                <li>
                  A connector joins passages that a challenge about contradictory evidence, or the links for and against a hypothesis, put on opposite sides. The first says that they conflict. The second says only that one was cited for the hypothesis and one against it. {CONFLICT_NOTE}
                </li>
              ) : record.tensions.length > 0 ? (
                <li>No connector is left: each one belongs to a passage or a hypothesis that is hidden as not yet known.</li>
              ) : (
                <li>No dated passages are joined as conflicting: no challenge about contradictory evidence and no hypothesis puts two of them on opposite sides.</li>
              )}
              <li>Findings have no field that says two passages conflict, so none is shown as saying so.</li>
              {record.unpaired.length > 0 && (
                <li>
                  Challenges about contradictory evidence without a dated passage on both sides, and so without a connector: <RefList refs={record.unpaired} />
                </li>
              )}
              {record.findings.unplaced.length > 0 && (
                <li>
                  Findings of run {arm} that quote no dated passage and have no place here: <RefList refs={record.findings.unplaced} />
                </li>
              )}
              {!!record.hypotheses?.unplaced.length && (
                <li>
                  Hypotheses that lead to no dated passage: <RefList refs={record.hypotheses.unplaced} />
                </li>
              )}
            </ul>
          </DisclosureSection>

          <Tables
            entries={within.entries}
            findings={within.findings}
            hypotheses={within.hypotheses}
            actions={within.actions}
            tensions={within.tensions}
            weeks={shown.weeks}
            arm={arm}
            primary={primary}
          />
        </>
      )}
        </TabsContent>
      </Tabs>
    </>
  );
}
