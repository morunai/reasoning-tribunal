/**
 * What the Hypotheses view shows, as plain data. Counts are counts of links and nothing else: nothing here weighs,
 * scores or orders hypotheses. They keep the order of the bundle.
 */
import type { Hypothesis, ReviewedLink, ReviewStatus } from "@/lib/bundle-types";

export type Side = "supporting" | "counter";
const SIDES: Side[] = ["supporting", "counter"];

/** One link, with the hypothesis that makes it. */
export interface CitedLink {
  hypothesis: string;
  side: Side;
  link: ReviewedLink;
}

export const isRejected = (link: ReviewedLink) => link.review.status === "rejected";

/** The filter of the view. Without it every link is shown, rejected ones too, because they stay inspectable. */
export const shownLinks = (links: readonly ReviewedLink[], confirmedOnly: boolean): ReviewedLink[] =>
  confirmedOnly ? links.filter((link) => link.review.status === "confirmed") : [...links];

/** The links that enter a count: those that are shown, without the rejected ones. */
export const countedLinks = (links: readonly ReviewedLink[], confirmedOnly: boolean): ReviewedLink[] =>
  shownLinks(links, confirmedOnly).filter((link) => !isRejected(link));

export function linksOf(hypotheses: readonly Hypothesis[]): CitedLink[] {
  return hypotheses.flatMap((h) => SIDES.flatMap((side) => h[side].map((link) => ({ hypothesis: h.id, side, link }))));
}

export interface ReviewSummary {
  total: number;
  byStatus: Record<ReviewStatus, number>;
  /** Confirmed links whose reviewer is not named, or is the model that wrote the analysis. */
  doubtfulReviewer: number;
}

export function reviewSummary(hypotheses: readonly Hypothesis[], author: string): ReviewSummary {
  const summary: ReviewSummary = { total: 0, byStatus: { unreviewed: 0, confirmed: 0, disputed: 0, rejected: 0 }, doubtfulReviewer: 0 };
  for (const { link } of linksOf(hypotheses)) {
    const { status, reviewer_model } = link.review;
    summary.total++;
    summary.byStatus[status]++;
    if (status === "confirmed" && (reviewer_model === null || reviewer_model === author)) summary.doubtfulReviewer++;
  }
  return summary;
}

/** Two hypotheses of which at least one names the other as its alternative. */
export interface Pair {
  a: string;
  b: string;
  /** Who names whom. One id when the other hypothesis does not return it. */
  namedBy: string[];
}

export function alternativePairs(hypotheses: readonly Hypothesis[]): Pair[] {
  const position = new Map(hypotheses.map((h, i) => [h.id, i]));
  const pairs = new Map<string, Pair>();
  for (const h of hypotheses) {
    for (const other of h.alternatives) {
      if (other === h.id || !position.has(other)) continue;
      const [a, b] = position.get(h.id)! < position.get(other)! ? [h.id, other] : [other, h.id];
      const key = `${a} ${b}`;
      const pair = pairs.get(key) ?? { a, b, namedBy: [] };
      if (!pair.namedBy.includes(h.id)) pair.namedBy.push(h.id);
      pairs.set(key, pair);
    }
  }
  return [...pairs.values()];
}

/** How several explanations use one item. Only links that count are looked at. */
export interface SharedUse {
  /** Hypotheses that name each other as alternatives and all cite the item in support. */
  competing: string[];
  /** The item is cited in support of one hypothesis and against another. */
  split: boolean;
  /** Whether a disputed link is among those that `competing` or `split` rests on. */
  disputed: { competing: boolean; split: boolean };
}

export interface MatrixRow {
  /** The object's id in the whole bundle, so that `F1` and `D:F1` are one row. */
  key: string;
  /** The reference as first written. */
  ref: string;
  /** The links by hypothesis, rejected ones included. No entry means that nothing links the two. */
  cells: Map<string, CitedLink[]>;
  /** Hypotheses with a link that counts, in the order of the bundle. */
  linked: string[];
  use: SharedUse;
}

export interface Matrix {
  /** Linked to more than one hypothesis. */
  shared: MatrixRow[];
  /** Linked to one hypothesis only. */
  single: MatrixRow[];
  /** Every link to it was rejected. */
  rejected: MatrixRow[];
}

/** `identify` turns a reference into the id of its object. It returns null when the reference leads nowhere. */
export function buildMatrix(hypotheses: readonly Hypothesis[], identify: (ref: string) => string | null, confirmedOnly = false): Matrix {
  const rows = new Map<string, MatrixRow>();
  for (const cited of linksOf(hypotheses)) {
    if (!shownLinks([cited.link], confirmedOnly).length) continue;
    const key = identify(cited.link.ref) ?? cited.link.ref;
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { key, ref: cited.link.ref, cells: new Map(), linked: [], use: { competing: [], split: false, disputed: { competing: false, split: false } } }));
    row.cells.set(cited.hypothesis, [...(row.cells.get(cited.hypothesis) ?? []), cited]);
  }
  const pairs = alternativePairs(hypotheses);
  const matrix: Matrix = { shared: [], single: [], rejected: [] };
  for (const row of rows.values()) {
    const on = (side: Side) =>
      hypotheses.filter((h) => row.cells.get(h.id)?.some((c) => c.side === side && !isRejected(c.link))).map((h) => h.id);
    const [support, counter] = [on("supporting"), on("counter")];
    row.linked = hypotheses.map((h) => h.id).filter((id) => support.includes(id) || counter.includes(id));
    const competing = new Set(pairs.filter((p) => support.includes(p.a) && support.includes(p.b)).flatMap((p) => [p.a, p.b]));
    const disputed = (ids: readonly string[], sides: readonly Side[]) =>
      ids.some((id) => row.cells.get(id)?.some((c) => sides.includes(c.side) && c.link.review.status === "disputed") ?? false);
    const shared = support.filter((id) => competing.has(id));
    const split = support.some((id) => counter.some((other) => other !== id));
    row.use = {
      competing: shared,
      split,
      disputed: { competing: disputed(shared, ["supporting"]), split: split && disputed(row.linked, SIDES) },
    };
    matrix[row.linked.length > 1 ? "shared" : row.linked.length ? "single" : "rejected"].push(row);
  }
  return matrix;
}

/** The shared items of one hypothesis, each with what the others make of it. */
export function sharedWith(id: string, matrix: Matrix): { row: MatrixRow; others: CitedLink[] }[] {
  return matrix.shared
    .filter((row) => row.linked.includes(id))
    .map((row) => ({ row, others: [...row.cells.values()].flat().filter((c) => c.hypothesis !== id && !isRejected(c.link)) }));
}
