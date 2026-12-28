/** Numbers and dates, always in the same form and never dependent on the reader's locale. */
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const NONE = "–";

export const integer = (value: number | null | undefined) => (value == null ? NONE : whole.format(value));

export const compact = (value: number) =>
  value >= 1_000_000 ? `${+(value / 1_000_000).toFixed(1)}M` : value >= 10_000 ? `${Math.round(value / 1000)}K` : whole.format(value);

export function duration(seconds: number | null | undefined): string {
  if (seconds == null) return NONE;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
}

export function bytes(value: number | null | undefined): string {
  if (value == null) return NONE;
  if (value < 1000) return `${value} B`;
  return value < 1_000_000 ? `${(value / 1000).toFixed(1)} kB` : `${(value / 1_000_000).toFixed(1)} MB`;
}

export const dollars = (value: number | null) => (value === null ? "not reported" : `$${value.toFixed(2)}`);

/** Ratio to a reference value, for example `4.2x`. */
export const ratio = (value: number | null | undefined, reference: number | null | undefined) =>
  value == null || !reference ? NONE : `${(value / reference).toFixed(1)}×`;

/** `2026-12-27T04:17:53+00:00` becomes `2026-12-27 04:17 UTC`. */
export function utc(value: string | null): string {
  if (!value) return NONE;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** Local time of an entry, as written, without a zone. */
export const sentTime = (value: string | null) => (value ? value.slice(0, 16).replace("T", " ") : NONE);

export const plural = (count: number, one: string, many = `${one}s`) => `${integer(count)} ${count === 1 ? one : many}`;
