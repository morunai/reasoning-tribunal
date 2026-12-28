/** The search over everything in a bundle that can be opened. Nothing is ranked: exact references first, then kind by kind. */
import type { ObjectKind, Resolved } from "./resolver";

/** Above this many hits each kind shows its first few only. */
const LIMIT = 96;
/** In the order in which the groups stand. */
export const FOUND_KINDS: readonly ObjectKind[] = [
  "finding",
  "entry",
  "hypothesis",
  "challenge",
  "objection",
  "statement",
  "ledger_item",
  "open_question",
  "change_condition",
  "next_step",
  "answer",
  "participant_answer",
];
export const FOUND_GROUP: Partial<Record<ObjectKind, string>> = {
  finding: "Findings",
  entry: "Passages of the input",
  hypothesis: "Other explanations",
  challenge: "Challenges",
  objection: "Objections of the auditor",
  statement: "Statements of the participants",
  ledger_item: "Premises",
  open_question: "Open questions",
  change_condition: "What would change the answer",
  next_step: "Suggested steps",
  answer: "Answers",
  participant_answer: "Answers of the participants",
};

/** Some words around the first match, so that the reason for the hit is visible. */
export function excerpt(text: string, term: string, length = 110): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = term ? flat.toLowerCase().indexOf(term.toLowerCase()) : -1;
  const from = at > length * 0.6 ? flat.lastIndexOf(" ", at - 30) + 1 : 0;
  return `${from ? "… " : ""}${flat.slice(from, from + length).trimEnd()}${from + length < flat.length ? " …" : ""}`;
}

/** Every word must occur in the text. */
export function matches(text: string, query: string): boolean {
  const flat = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => flat.includes(word));
}

/**
 * Every word must occur in the reference or the text. A reference typed exactly comes first. When there are more hits
 * than `limit`, every kind keeps its first few, so that no kind disappears; `total` says how many there are.
 */
export function findObjects(objects: Resolved[], query: string, limit = LIMIT): { shown: Resolved[]; total: number } {
  if (!query.trim()) return { shown: [], total: 0 };
  const order = new Map(FOUND_KINDS.map((kind, i) => [kind, i]));
  const exact = (o: Resolved) => Number(o.ref.toLowerCase() === query.trim().toLowerCase());
  const hits = objects
    .filter((o) => order.has(o.kind) && matches(`${o.id} ${o.text}`, query))
    .sort((a, b) => exact(b) - exact(a) || order.get(a.kind)! - order.get(b.kind)!);
  if (hits.length <= limit) return { shown: hits, total: hits.length };
  const each = Math.floor(limit / FOUND_KINDS.length);
  const seen = new Map<ObjectKind, number>();
  const shown = hits.filter((o) => {
    const count = seen.get(o.kind) ?? 0;
    seen.set(o.kind, count + 1);
    return count < each;
  });
  return { shown, total: hits.length };
}
