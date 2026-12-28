import { Clock } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { focusAfter } from "@/app/focus";
import { href } from "@/app/router";
import { Section, ViewHeader } from "@/components/shared/layout";
import { OriginBlock } from "@/components/shared/origin";
import { RefList } from "@/components/shared/ref-link";
import { Select } from "@/components/shared/select";
import { Button } from "@/components/ui/knowns/button";
import { Empty } from "@/components/ui/knowns/empty";
import { useInspector } from "@/inspector/inspector-context";
import { integer, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CONFLICT_NOTE } from "@/lib/labels";
import { Compare } from "./timeline/compare";
import { Lanes } from "./timeline/lanes";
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

const link = "text-primary underline underline-offset-2";
const SEND_TIME = "A date here is when a message was sent, not when the events in it happened.";

export function TimelineView() {
  const { bundle } = useBundle();
  const { dated, undated } = useMemo(() => splitByDate(bundle.case.entries), [bundle]);
  if (!dated.length) {
    return (
      <>
        <ViewHeader title="Timeline" />
        <Empty
          bordered
          icon={<Clock />}
          title="No passage of this case has a date"
          description={`A timeline needs passages that say when they were sent. None of the ${plural(bundle.case.entries.length, "passage")} here does: a date is read only from a header line above a passage, never guessed from its text.`}
          actions={
            <a className={link} href={href("evidence")}>
              See the passages in Evidence
            </a>
          }
        />
      </>
    );
  }
  return <Dated dated={dated} undated={undated.length} />;
}

/** Never `disabled`: a button that becomes disabled while it has the focus loses it. */
const INERT = "aria-disabled:cursor-default aria-disabled:opacity-60";

/** A day to type. One that cannot be used stays in the field, with the reason, until it is corrected. */
function DayField({ label, day, bounds, take, field }: { label: string; day: number; bounds: Period; take: (value: string) => boolean; field?: Ref<HTMLInputElement> }) {
  const id = useId();
  const [draft, setDraft] = useState(isoDay(day));
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    setDraft(isoDay(day));
    setWrong(false);
  }, [day]);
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
        <p id={`${id}-wrong`} role="alert" className="mt-1 w-32 text-[12px] leading-snug text-critical">
          Not a day of this case. Use {range}.
        </p>
      )}
    </div>
  );
}

function Dated({ dated, undated }: { dated: DatedEntry[]; undated: number }) {
  const { bundle, resolver } = useBundle();
  const { selected } = useArms();
  const { open } = useInspector();
  const primary = bundle.bundle.primary_arm;
  const arm = selected?.id ?? null;
  const run = selected?.tribunal ?? null;

  const [first, last] = [dated[0]!.at, dated.at(-1)!.at];
  const bounds = useMemo((): Period => ({ from: Math.floor(first), to: Math.floor(last) }), [first, last]);
  const [period, setPeriod] = useState(bounds);
  const [thread, setThread] = useState("");
  const [flag, setFlag] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);

  const record = useMemo(() => {
    const times = timesOf(dated);
    const hypotheses = bundle.analysis?.hypotheses ?? [];
    const challenged = run && arm ? challengeTensions(run, arm, resolver, times) : { tensions: [], unpaired: [] };
    return {
      entries: new Map(dated.map(({ entry }) => [entry.id, entry])),
      threads: [...new Set(dated.flatMap(({ entry }) => entry.thread ?? []))].sort(),
      flags: [...new Set(dated.flatMap(({ entry }) => entry.flags))].sort(),
      findings: run && arm ? placeFindings(run, arm, times) : { placed: [], unplaced: [] },
      hypotheses: hypotheses.length ? placeHypotheses(hypotheses, resolver, primary, times) : null,
      tensions: [...challenged.tensions, ...hypothesisTensions(hypotheses, times)],
      unpaired: challenged.unpaired,
    };
  }, [bundle, resolver, dated, run, arm, primary]);

  const shown = useMemo(() => {
    const entries = dated.filter(({ entry }) => (!thread || entry.thread === thread) && (!flag || entry.flags.includes(flag)));
    const ids = new Set(entries.map(({ entry }) => entry.id));
    const weeks = bucketWeeks(entries.map((e) => e.at), first, last);
    const some = (marks: Mark[]) => marks.some((m) => ids.has(m.entry));
    return {
      entries,
      ids,
      weeks,
      gaps: findGaps(weeks),
      findings: record.findings.placed.filter((p) => some(p.marks)),
      hypotheses: record.hypotheses?.placed.filter((p) => some(p.marks)) ?? null,
      tensions: record.tensions.filter((t) => t.sides.some((s) => some(s.marks))),
    };
  }, [dated, thread, flag, first, last, record]);

  const most = useMemo(() => Math.max(1, ...bucketWeeks(dated.map((e) => e.at), first, last).map((w) => w.count)), [dated, first, last]);

  const within = useMemo(() => {
    const seen = (marks: Mark[]) => marks.some((m) => inPeriod(m.at, period));
    return {
      entries: shown.entries.filter((e) => inPeriod(e.at, period)),
      findings: shown.findings.filter((p) => seen(p.marks)),
      hypotheses: shown.hypotheses?.filter((p) => seen(p.marks)) ?? null,
      tensions: shown.tensions.filter((t) => t.sides.some((s) => seen(s.marks))),
    };
  }, [shown, period]);

  const filtered = thread !== "" || flag !== "";
  const whole = period.from === bounds.from && period.to === bounds.to;
  const comparison = record.tensions.find((t) => t.id === chosen) ?? null;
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
  const typed = (edge: "from" | "to", value: string) => {
    const day = parseSent(value);
    if (day === null || day < bounds.from || day > bounds.to) return false;
    setPeriod(clampPeriod(edge === "from" ? { from: day, to: Math.max(day, period.to) } : { from: Math.min(day, period.from), to: day }, bounds));
    return true;
  };

  return (
    <>
      <ViewHeader title="Timeline" lead="Dated passages on one axis, and below them what the models made of them." />
      <p className="measure -mt-3 mb-5 border-l-2 border-border-strong pl-3 text-[13px]">
        {SEND_TIME}
        {undated > 0 && ` ${plural(undated, "passage")} of this case ${undated === 1 ? "has" : "have"} no send time and ${undated === 1 ? "is" : "are"} not on the axis.`}
      </p>

      <div role="group" aria-label="Filters and period" className="flex flex-wrap items-start gap-x-4 gap-y-3">
        {record.threads.length > 0 && (
          <Select className="w-40" label="Thread" value={thread} onChange={setThread} choices={[{ value: "", label: "All" }, ...record.threads.map((t) => ({ value: t, label: t }))]} />
        )}
        {record.flags.length > 0 && (
          <Select className="w-40" label="Flag" value={flag} onChange={setFlag} choices={[{ value: "", label: "All" }, ...record.flags.map((t) => ({ value: t, label: t }))]} />
        )}
        {(["from", "to"] as const).map((edge) => (
          <DayField key={edge} field={edge === "from" ? start : undefined} label={edge === "from" ? "Shown from" : "to"} day={period[edge]} bounds={bounds} take={(value) => typed(edge, value)} />
        ))}
        <div role="group" aria-label="Move the period" className="flex flex-wrap gap-2 self-start pt-5">
          <Button variant="secondary" className={INERT} aria-disabled={period.from === bounds.from} onClick={() => !(period.from === bounds.from) && setPeriod(shiftPeriod(period, -1, bounds))}>
            Earlier
          </Button>
          <Button variant="secondary" className={INERT} aria-disabled={period.to === bounds.to} onClick={() => !(period.to === bounds.to) && setPeriod(shiftPeriod(period, 1, bounds))}>
            Later
          </Button>
          <Button variant="secondary" className={INERT} aria-disabled={period.from === period.to} onClick={() => !(period.from === period.to) && setPeriod(zoomPeriod(period, 0.5, bounds))}>
            Zoom in
          </Button>
          <Button variant="secondary" className={INERT} aria-disabled={whole} onClick={() => !(whole) && setPeriod(zoomPeriod(period, 2, bounds))}>
            Zoom out
          </Button>
        </div>
      </div>
      <div className="mt-3 mb-5 flex min-h-6 flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
        <p role="status" className="text-muted-foreground">
          {integer(within.entries.length)} of {plural(dated.length, "dated passage")} shown, {isoDay(period.from)} to {isoDay(period.to)}
        </p>
        {(filtered || !whole) && (
          <Button variant="quiet" size="sm" onClick={reset}>
            Show the whole period without filters
          </Button>
        )}
      </div>

      <OriginBlock origin="experiment">
        <h2 className="mb-1 text-[14px] font-semibold">Number of selected excerpts per week</h2>
        <p className="measure mb-2 text-[12.5px] text-muted-foreground">
          The strip shows how many excerpts were selected, not how strongly anyone felt. Drag across it, or move its two handles, to choose the period.
        </p>
        <Strip most={most} weeks={shown.weeks} gaps={shown.gaps} period={period} bounds={bounds} onChange={setPeriod} />
        {shown.gaps.length > 0 && (
          <details className="mt-2 text-[12.5px]">
            <summary className="w-fit text-muted-foreground">
              Hatched: {plural(shown.gaps.length, "gap")} without {filtered ? "an excerpt that matches the filters" : "a selected excerpt"}
            </summary>
            <ul className="mt-1.5 space-y-0.5 font-mono text-[12px]">
              {shown.gaps.map((gap) => (
                <li key={gap.from}>{gapText(gap)}</li>
              ))}
            </ul>
            <p className="measure mt-1.5 text-muted-foreground">A gap says that nothing from these weeks is in the selection. It does not say that nothing was written or nothing happened.</p>
          </details>
        )}
      </OriginBlock>

      <h2 className="mt-8 mb-2 text-[17px] font-semibold tracking-[-0.01em]">Statements and readings</h2>
      <Lanes
        entries={shown.entries}
        shown={shown.ids}
        gaps={shown.gaps}
        findings={shown.findings}
        hypotheses={shown.hypotheses}
        tensions={shown.tensions}
        period={period}
        chosen={comparison}
        arm={arm}
        onChoose={(tension) => {
          setChosen(tension.id);
          open(tension.id);
        }}
      />
      {comparison && <Compare tension={comparison} arm={arm} entries={record.entries} onClose={closeComparison} />}

      <Section title="How to read it">
        <ul className="measure list-disc space-y-1.5 pl-4 text-[13px]">
          <li>A finding stands at the dates of the passages it quotes. When it quotes several dates, a line joins them, with a tick at each one. The line does not mean that the finding covers the time in between.</li>
          {record.hypotheses && <li>On the line of a hypothesis a square is a passage cited in support of it, and two bars are a passage cited against it. More marks do not make it better supported.</li>}
          <li>An outlined tick is a passage cited only through something else, or one of several places where the quoted words occur. A faint tick belongs to a passage that the filters leave out. ‹ and › mean that cited dates lie outside the period.</li>
          {record.tensions.length > 0 ? (
            <li>
              A connector joins passages that a challenge about contradictory evidence, or the links for and against a hypothesis, put on opposite sides. The first says that they conflict. The second says only that one was cited for the hypothesis and one against it. {CONFLICT_NOTE}
            </li>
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
      </Section>

      <Tables
        entries={within.entries}
        findings={within.findings}
        hypotheses={within.hypotheses}
        tensions={within.tensions}
        weeks={shown.weeks}
        arm={arm}
        primary={primary}
      />
    </>
  );
}
