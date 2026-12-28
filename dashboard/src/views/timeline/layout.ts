/** Where things are drawn. Pixels only; what is drawn comes from model.ts. */
import { isoDay, weekStart, type Period } from "./model";

/** Space beside the plot. The left one holds the reference of a finding that begins on the first day. */
export const LEFT = 66;
export const RIGHT = 14;

/** Pixel position of a time. */
export const scale = ({ from, to }: Period, width: number, left = LEFT, right = RIGHT) => {
  const room = Math.max(1, width - left - right);
  return (at: number) => left + ((at - from) / (to + 1 - from)) * room;
};

/** Puts intervals into rows so that none overlap: each into the first row with room. */
export function pack(items: readonly { x0: number; x1: number }[], gap: number): { rows: number[]; count: number } {
  const taken: { x0: number; x1: number }[][] = [];
  const rows = items.map((item) => {
    const free = taken.findIndex((row) => row.every((other) => item.x0 >= other.x1 + gap || item.x1 + gap <= other.x0));
    if (free >= 0) {
      taken[free]!.push(item);
      return free;
    }
    return taken.push([item]) - 1;
  });
  return { rows, count: taken.length };
}

export interface Tick {
  at: number;
  label: string;
}

/** Calendar ticks, at most `most`: days, weeks, months, quarters or years, whichever is the finest that fits. */
export function axisTicks({ from, to }: Period, most: number): Tick[] {
  const limit = Math.max(1, most);
  const days = to - from + 1;
  for (const step of [1, 7]) {
    if (days / step > limit) continue;
    const ticks: Tick[] = [];
    for (let day = step === 1 ? from : weekStart(from + 6); day <= to; day += step) ticks.push({ at: day, label: isoDay(day) });
    return ticks;
  }
  const [year, month] = isoDay(from).split("-").map(Number) as [number, number];
  for (const step of [1, 3, 12, 24, 60, 120, 240, 600, 1200]) {
    const ticks: Tick[] = [];
    const start = year * 12 + month - 1;
    for (let at = Math.ceil(start / step) * step; ; at += step) {
      const time = new Date(0);
      time.setUTCFullYear(Math.floor(at / 12), at % 12, 1);
      const day = time.getTime() / 86_400_000;
      if (day > to) break;
      if (day >= from) ticks.push({ at: day, label: step < 12 ? isoDay(day).slice(0, 7) : isoDay(day).slice(0, 4) });
    }
    if (ticks.length <= limit) return ticks;
  }
  return [];
}
