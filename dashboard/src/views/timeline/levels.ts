/** The zoom levels: one mark per year, one per month, or one per passage. Groups are counted, never summed up in words. */
import { inPeriod, isoDay, parseSent, clampPeriod, type DatedEntry, type Period } from "./model";

export const LEVELS = ["years", "months", "events"] as const;
export type Level = (typeof LEVELS)[number];
type Grouped = Exclude<Level, "events">;

export const LEVEL: Record<Level, { label: string; explain: string }> = {
  years: { label: "Years", explain: "One mark per year, with the number of passages in it" },
  months: { label: "Months", explain: "One mark per month, with the number of passages in it" },
  events: { label: "Events", explain: "One mark per passage" },
};

/** Passages that can still be told apart when each has a mark of its own. A matter of space, not of the record. */
const MANY = 60;
const TWO_YEARS = 731;

/** Where the view starts: every passage by itself where that can be read, else the finest level with few enough marks. */
export function firstLevel(count: number, { from, to }: Period): Level {
  if (count <= MANY) return "events";
  return to - from + 1 > TWO_YEARS ? "years" : "months";
}

/** First and last day of the calendar year or month that a day lies in. */
export function unitOf(at: number, level: Grouped): Period & { key: string } {
  const [year, month] = isoDay(at).split("-") as [string, string];
  const start = level === "years" ? `${year}-01-01` : `${year}-${month}-01`;
  const next = new Date(0);
  if (level === "years") next.setUTCFullYear(Number(year) + 1, 0, 1);
  else next.setUTCFullYear(Number(year), Number(month), 1);
  return { key: start.slice(0, level === "years" ? 4 : 7), from: parseSent(start)!, to: next.getTime() / 86_400_000 - 1 };
}

export interface Group {
  /** `2020` or `2020-03`. */
  key: string;
  /** The whole unit of the calendar. */
  unit: Period;
  entries: DatedEntry[];
  /** Times of the first and last passage in it. */
  first: number;
  last: number;
}

/** Passages by calendar year or month, earliest first. `entries` are in order of time. */
export function groupEntries(entries: readonly DatedEntry[], level: Grouped): Group[] {
  const groups: Group[] = [];
  for (const item of entries) {
    const { key, from, to } = unitOf(item.at, level);
    const open = groups.at(-1);
    if (open?.key === key) {
      open.entries.push(item);
      open.last = item.at;
    } else groups.push({ key, unit: { from, to }, entries: [item], first: item.at, last: item.at });
  }
  return groups;
}

/** The period after a level is chosen: everything for years, whole calendar months for months, unchanged for events. */
export function periodFor(level: Level, period: Period, bounds: Period): Period {
  if (level === "years") return bounds;
  if (level === "events") return period;
  return clampPeriod({ from: Math.max(bounds.from, unitOf(period.from, "months").from), to: Math.min(bounds.to, unitOf(period.to, "months").to) }, bounds);
}

/** What opening a group shows: its unit of the calendar, one level further in. */
export const openGroup = (group: Group, level: Grouped, bounds: Period): { level: Level; period: Period } => ({
  level: level === "years" ? "months" : "events",
  period: clampPeriod({ from: Math.max(bounds.from, group.unit.from), to: Math.min(bounds.to, group.unit.to) }, bounds),
});

export const visibleIn = (entries: readonly DatedEntry[], period: Period) => entries.filter((e) => inPeriod(e.at, period));

const KIND = /^kind[:\s]\s*(.+)$/i;

/** The kind that the header of a passage names itself, as in `[E0123] sent 2020-03-01 | kind self-report`. */
export function namedKind(flags: readonly string[]): string | null {
  for (const flag of flags) {
    const kind = KIND.exec(flag)?.[1]?.trim();
    if (kind) return kind;
  }
  return null;
}

/**
 * The kinds that the input names, in the order in which they first occur, and null for passages that name none. Empty
 * when no passage names a kind: then nothing in the bundle tells passages apart, and they share one lane. Other flags,
 * such as "edited", are not kinds.
 */
export function kindsOf(entries: readonly DatedEntry[]): (string | null)[] {
  const kinds = [...new Set(entries.map(({ entry }) => namedKind(entry.flags)))];
  const named = kinds.filter((kind) => kind !== null);
  if (!named.length) return [];
  return kinds.includes(null) ? [...named, null] : named;
}
