/** The timeline as something to read: what was sent, month by month, and which recorded objects quote it. */
import { groupEntries } from "./levels";
import { isoDay, weekStart, type DatedEntry, type Mark, type Placed, type Tension } from "./model";

/** An object that cites the passage, and how: for certain or perhaps, directly or through something else, for or against. */
export interface Reading {
  item: Placed;
  mark: Mark;
}

/** What the run and the analysis make of one passage. Only recorded quotes and links, nothing read out of the wording. */
export interface Readings {
  findings: Reading[];
  hypotheses: Reading[];
  tensions: Tension[];
}

export function readingsOf({ findings, hypotheses, tensions }: { findings: readonly Placed[]; hypotheses: readonly Placed[] | null; tensions: readonly Tension[] }): Map<string, Readings> {
  const all = new Map<string, Readings>();
  const at = (entry: string) => {
    let item = all.get(entry);
    if (!item) all.set(entry, (item = { findings: [], hypotheses: [], tensions: [] }));
    return item;
  };
  for (const item of findings) for (const mark of item.marks) at(mark.entry).findings.push({ item, mark });
  for (const item of hypotheses ?? []) for (const mark of item.marks) at(mark.entry).hypotheses.push({ item, mark });
  for (const item of tensions) for (const mark of item.sides.flatMap((side) => side.marks)) at(mark.entry).tensions.push(item);
  return all;
}

/** Whether a finding quotes the passage for certain. Words that occur in several places leave open which one was meant. */
export const isQuoted = (readings: Readings | undefined) => readings?.findings.some(({ mark }) => !mark.ambiguous) ?? false;

/** How a reading cites the passage, where that needs saying. */
export const howCited = ({ mark }: Reading): string =>
  [mark.side ? { for: "in support", against: "against", both: "in support and against" }[mark.side] : "", mark.via ? `through ${mark.via}` : "", mark.ambiguous ? "one of several places where the quoted words occur" : ""].filter(Boolean).join(", ");

export interface Month {
  /** `2020-03`. */
  key: string;
  items: {
    entry: DatedEntry["entry"];
    at: number;
    /** Whole weeks without a listed passage since the one before. */
    quietWeeks: number;
  }[];
}

/** Passages by month, earliest first. A month without one is not listed; the quiet weeks before the next passage say so. */
export function monthsOf(entries: readonly DatedEntry[]): Month[] {
  let before: number | null = null;
  return groupEntries(entries, "months").map(({ key, entries: items }) => ({
    key,
    items: items.map(({ entry, at }) => {
      const week = weekStart(at);
      const quietWeeks = before === null ? 0 : Math.max(0, (week - before) / 7 - 1);
      before = week;
      return { entry, at, quietWeeks };
    }),
  }));
}

const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
const [monthYear, dayMonth] = [format({ month: "long", year: "numeric" }), format({ weekday: "short", day: "numeric", month: "short" })];
/** `March 2020`. */
export const monthText = (key: string) => monthYear.format(new Date(`${key}-01T00:00:00Z`));
/** `Sun, 1 Mar`. */
export const dayText = (at: number) => dayMonth.format(new Date(`${isoDay(at)}T00:00:00Z`));
/** The time as written, without a zone. Null when only a day is given. */
export const timeText = (sent: string | null) => /[T ](\d\d:\d\d)/.exec(sent ?? "")?.[1] ?? null;
