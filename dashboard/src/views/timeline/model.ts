/**
 * What the timeline places and where. Pure functions of the bundle.
 *
 * Time is a number of days since 1970-01-01, read from the local time as written. No time zone is applied, because the
 * input names none. Everything here places or counts; nothing measures strength, mood or direction.
 */
import type { Entry, Hypothesis, Origin, Quote, TribunalRun } from "@/lib/bundle-types";
import type { Resolved, Resolver } from "@/lib/resolver";

const DAY = 86_400_000;

/** `2020-03-01T18:05` as days since 1970-01-01. Null for anything that is not a real date. */
export function parseSent(sent: string | null): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?$/.exec(sent ?? "");
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map((part) => Number(part ?? 0)) as [number, number, number, number, number, number];
  const time = new Date(0);
  time.setUTCFullYear(year, month - 1, day);
  if (time.getUTCMonth() !== month - 1 || time.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return null;
  return time.getTime() / DAY + (hour * 3600 + minute * 60 + second) / 86_400;
}

/** `YYYY-MM-DD` of a day number. */
export const isoDay = (day: number) => new Date(Math.floor(day) * DAY).toISOString().slice(0, 10);

export interface DatedEntry {
  entry: Entry;
  at: number;
}

/** Entries that can be placed, earliest first, and those that cannot. Entries sent at the same time keep their order. */
export function splitByDate(entries: readonly Entry[]): { dated: DatedEntry[]; undated: Entry[] } {
  const dated: DatedEntry[] = [];
  const undated: Entry[] = [];
  for (const entry of entries) {
    const at = parseSent(entry.sent);
    if (at === null) undated.push(entry);
    else dated.push({ entry, at });
  }
  dated.sort((a, b) => a.at - b.at);
  return { dated, undated };
}

/** Monday of the week that a day lies in. Day 0 was a Thursday. */
export function weekStart(at: number): number {
  const day = Math.floor(at);
  return day - ((((day + 3) % 7) + 7) % 7);
}

export interface Week {
  /** The Monday. */
  start: number;
  count: number;
}

/** Excerpts per week, from the week of `first` to the week of `last`, empty weeks included. */
export function bucketWeeks(times: readonly number[], first: number, last: number): Week[] {
  const counts = new Map<number, number>();
  for (const at of times) counts.set(weekStart(at), (counts.get(weekStart(at)) ?? 0) + 1);
  const weeks: Week[] = [];
  for (let start = weekStart(first); start <= last; start += 7) weeks.push({ start, count: counts.get(start) ?? 0 });
  return weeks;
}

export interface Gap {
  /** First and last day, both included. */
  from: number;
  to: number;
  weeks: number;
}

/** Runs of weeks without an excerpt. */
export function findGaps(weeks: readonly Week[]): Gap[] {
  const gaps: Gap[] = [];
  for (const { start, count } of weeks) {
    if (count) continue;
    const open = gaps.at(-1);
    if (open && open.to + 1 === start) {
      open.to = start + 6;
      open.weeks += 1;
    } else gaps.push({ from: start, to: start + 6, weeks: 1 });
  }
  return gaps;
}

/** One dated entry that something cites. */
export interface Mark {
  entry: string;
  at: number;
  /** The quoted words occur in several places, so the run does not know that this is the one. */
  ambiguous: boolean;
  /** The object in between, when the entry is cited only through what is cited. */
  via: string | null;
  /** On which side a hypothesis cites it. Absent for findings, whose quotes have no side. */
  side?: "for" | "against" | "both";
}

export interface Placed {
  /** Unambiguous in the bundle, as the resolver writes it. */
  id: string;
  ref: string;
  origin: Origin;
  text: string;
  /** Earliest first, one per entry. Never empty. */
  marks: Mark[];
  first: number;
  last: number;
  /** Different calendar days among the marks. More than one is drawn as a span. */
  days: number;
}

export type Times = ReadonlyMap<string, number>;

export const timesOf = (dated: readonly DatedEntry[]): Times => new Map(dated.map(({ entry, at }) => [entry.id, at]));

/** Dated entries among some citations. A certain and direct citation of an entry wins over a doubtful one. */
function marksOf(cited: Iterable<Omit<Mark, "at">>, times: Times): Mark[] {
  const marks = new Map<string, Mark>();
  const rank = (m: { ambiguous: boolean; via: string | null }) => Number(m.via !== null) * 2 + Number(m.ambiguous);
  for (const item of cited) {
    const at = times.get(item.entry);
    if (at === undefined) continue;
    const known = marks.get(item.entry);
    // A passage cited for and against stays one mark that says both.
    const side = known?.side && item.side && known.side !== item.side ? ("both" as const) : (known?.side ?? item.side);
    const best = !known || rank(item) < rank(known) ? { ...item, at } : known;
    marks.set(item.entry, side ? { ...best, side } : best);
  }
  return [...marks.values()].sort((a, b) => a.at - b.at);
}

const quoted = (quotes: readonly Quote[], via: string | null = null) =>
  quotes.flatMap((quote) => quote.entry_ids.map((entry) => ({ entry, ambiguous: quote.ambiguous, via })));

function place(target: { id: string; ref: string; origin: Origin; text: string }, marks: Mark[]): Placed | null {
  if (!marks.length) return null;
  const { id, ref, origin, text } = target;
  return { id, ref, origin, text, marks, first: marks[0]!.at, last: marks.at(-1)!.at, days: new Set(marks.map((m) => Math.floor(m.at))).size };
}

const byTime = (a: { first: number; last: number }, b: { first: number; last: number }) => a.first - b.first || a.last - b.last;

export interface Placement {
  placed: Placed[];
  /** References of objects that cite no dated entry. They have no place on the axis. */
  unplaced: string[];
}

function collect(items: { ref: string; placed: Placed | null }[]): Placement {
  return {
    placed: items.flatMap((item) => item.placed ?? []).sort(byTime),
    unplaced: items.filter((item) => !item.placed).map((item) => item.ref),
  };
}

/** Findings at the dates of the entries they quote. */
export function placeFindings(run: TribunalRun, arm: string, times: Times): Placement {
  return collect(
    run.findings.map((f) => ({
      ref: f.id,
      placed: place({ id: `${arm}:${f.id}`, ref: f.id, origin: f.origin, text: f.text }, marksOf(quoted(f.quotes), times)),
    })),
  );
}

const quotesOf = (target: Resolved | null): Quote[] =>
  target && (target.kind === "finding" || target.kind === "statement" || target.kind === "ledger_item" || target.kind === "challenge") ? target.data.quotes : [];

/**
 * Hypotheses at the dates of the entries they link to, and of the entries quoted by the findings and statements they
 * link to. Links that a reviewer rejected do not count. `arm` is the run that their references mean.
 */
export function placeHypotheses(hypotheses: readonly Hypothesis[], resolver: Resolver, arm: string | null, times: Times): Placement {
  return collect(
    hypotheses.map((h) => {
      const cited = (["for", "against"] as const).flatMap((side) =>
        (side === "for" ? h.supporting : h.counter)
          .filter((link) => link.review.status !== "rejected")
          .flatMap((link) => {
            const target = resolver.resolveRef(link.ref, arm);
            const found = target?.kind === "entry" ? [{ entry: target.id, ambiguous: false, via: null }] : quoted(quotesOf(target), link.ref);
            return found.map((item) => ({ ...item, side }));
          }),
      );
      return { ref: h.id, placed: place({ id: h.id, ref: h.id, origin: h.origin, text: `${h.title}. ${h.statement}` }, marksOf(cited, times)) };
    }),
  );
}

export interface Tension {
  id: string;
  ref: string;
  origin: Origin;
  text: string;
  /** What joins the entries, followed by the reference. Only a challenge reads them as conflicting with each other. */
  says: "read as conflicting by" | "cited for and against";
  /** The review of the links, when one of them is not confirmed. Empty for challenges. */
  caution: string;
  /** What puts the entries on two sides, in words. */
  sides: readonly [TensionSide, TensionSide];
  first: number;
  last: number;
}
export interface TensionSide {
  label: string;
  marks: Mark[];
}

export interface Tensions {
  tensions: Tension[];
  /** Challenges about contradictory evidence that do not name a dated entry on both sides. */
  unpaired: string[];
}

function tension(target: Pick<Tension, "id" | "ref" | "origin" | "text" | "says" | "caution">, a: TensionSide, b: TensionSide): Tension | null {
  if (!a.marks.length || !b.marks.length) return null;
  const all = [...a.marks, ...b.marks].map((m) => m.at);
  // The side with the earlier entry comes first.
  const sides = a.marks[0]!.at <= b.marks[0]!.at ? ([a, b] as const) : ([b, a] as const);
  return { ...target, sides, first: Math.min(...all), last: Math.max(...all) };
}

const only = (marks: Mark[], others: Mark[]) => marks.filter((m) => !others.some((o) => o.entry === m.entry));
/** An ambiguous quote cannot say which entry conflicts. */
const certain = (quotes: readonly Quote[]) => quotes.filter((quote) => !quote.ambiguous);

/**
 * Challenges that the run itself filed under "contradictory evidence": what the challenge quotes stands against what its
 * target quotes, or, when the target quotes nothing dated, against what the target names as its basis. No wording is read.
 */
export function challengeTensions(run: TribunalRun, arm: string, resolver: Resolver, times: Times): Tensions {
  const result: Tensions = { tensions: [], unpaired: [] };
  for (const c of run.challenges) {
    if (c.issue !== "contradictory_evidence") continue;
    const target = resolver.resolveRef(c.target, arm);
    let held = marksOf(quoted(certain(quotesOf(target))), times);
    if (!held.length) {
      const basis =
        target?.kind === "statement" ? target.data.basis : target?.kind === "finding" ? target.data.derived_from : target?.kind === "participant_answer" ? target.data.answer_basis : [];
      held = marksOf(
        basis.flatMap((ref) => quoted(certain(quotesOf(resolver.resolveRef(ref, arm))), ref)),
        times,
      );
    }
    const against = only(marksOf(quoted(certain(c.quotes)), times), held);
    const found = tension(
      { id: `${arm}:${c.ref}`, ref: c.ref, origin: c.origin, text: c.text, says: "read as conflicting by", caution: "" },
      { label: `Beneath the challenged ${c.target}`, marks: held },
      { label: "Quoted by the challenge", marks: against },
    );
    if (found) result.tensions.push(found);
    else result.unpaired.push(c.ref);
  }
  result.tensions.sort(byTime);
  return result;
}

/**
 * Hypotheses with one dated entry linked in support and another linked against. That does not say that the two entries
 * conflict with each other, only that the author of the hypothesis put them on different sides of it. Rejected and
 * indirect links do not count.
 */
export function hypothesisTensions(hypotheses: readonly Hypothesis[], times: Times): Tension[] {
  const linked = (links: Hypothesis["supporting"]) =>
    marksOf(
      links.filter((link) => link.review.status !== "rejected").map((link) => ({ entry: link.ref, ambiguous: false, via: null })),
      times,
    );
  return hypotheses
    .flatMap((h) => {
      const [support, counter] = [linked(h.supporting), linked(h.counter)];
      return (
        tension(
          { id: h.id, ref: h.id, origin: h.origin, text: `${h.title}. ${h.statement}`, says: "cited for and against", caution: cautionOf(h, times) },
          { label: `Linked in support of ${h.id}`, marks: only(support, counter) },
          { label: `Linked against ${h.id}`, marks: only(counter, support) },
        ) ?? []
      );
    })
    .sort(byTime);
}

function cautionOf(h: Hypothesis, times: Times): string {
  const states = new Set([...h.supporting, ...h.counter].filter((link) => times.has(link.ref)).map((link) => link.review.status));
  return states.has("disputed") ? "disputed link" : states.has("unreviewed") ? "link not reviewed" : "";
}

/** The words on a connector: what it says, by or for what, and how far the links behind it were checked. */
export const tensionLabel = ({ says, ref, caution }: Tension) => `${says} ${ref}${caution ? ` (${caution})` : ""}`;

/** Every pair of entries that a tension puts on opposite sides. */
export const tensionPairs = ({ sides: [a, b] }: Tension): [string, string][] => a.marks.flatMap((x) => b.marks.map((y): [string, string] => [x.entry, y.entry]));

/** Days shown, both included. */
export interface Period {
  from: number;
  to: number;
}

export const inPeriod = (at: number, { from, to }: Period) => at >= from && at < to + 1;

/** Puts a period inside the bounds, at least one day long. Keeps its length where possible. */
export function clampPeriod({ from, to }: Period, bounds: Period): Period {
  const length = Math.min(Math.max(0, Math.round(to) - Math.round(from)), bounds.to - bounds.from);
  const start = Math.min(Math.max(Math.round(from), bounds.from), bounds.to - length);
  return { from: start, to: start + length };
}

/** Around the middle; a factor below 1 zooms in. */
export function zoomPeriod(period: Period, factor: number, bounds: Period): Period {
  const days = period.to - period.from + 1;
  const wanted = Math.min(bounds.to - bounds.from + 1, Math.max(1, Math.round(days * factor)));
  const from = Math.round(period.from + (days - wanted) / 2);
  return clampPeriod({ from, to: from + wanted - 1 }, bounds);
}

export function shiftPeriod(period: Period, direction: 1 | -1, bounds: Period): Period {
  const step = Math.max(1, Math.round((period.to - period.from + 1) / 2)) * direction;
  return clampPeriod({ from: period.from + step, to: period.to + step }, bounds);
}
