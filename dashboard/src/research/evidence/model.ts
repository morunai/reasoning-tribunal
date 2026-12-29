/** What the list of passages says about each one, as pure functions. The filters themselves are in src/lib/evidence.ts. */
import type { Entry, LedgerKind, Quote, TribunalRun } from "@/lib/bundle-types";
import type { Resolver } from "@/lib/resolver";

export interface Cited {
  /** Findings first, then challenges, statements and premises, each in the order of the run. */
  refs: string[];
  findings: number;
  challenges: number;
  statements: number;
  premises: number;
}

export function citedIn(resolver: Resolver, entry: string, arm: string | null): Cited {
  if (arm === null) return { refs: [], findings: 0, challenges: 0, statements: 0, premises: 0 };
  const { findings, challenges, statements, ledger } = resolver.citations(entry, arm);
  return {
    refs: [...findings, ...challenges, ...statements, ...ledger],
    findings: findings.length,
    challenges: challenges.length,
    statements: statements.length,
    premises: ledger.length,
  };
}

const quotesOf = (run: TribunalRun): Quote[] => [run.findings, run.statements, run.ledger, run.challenges].flatMap((list: readonly { quotes: Quote[] }[]) => list.flatMap((item) => item.quotes));

/** The words quoted from each passage, as the run located them. Words that run over several passages are left out. */
export function quotedWords(quotes: readonly Quote[]): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const quote of quotes) {
    for (const { entry_ids, text } of quote.places) {
      const [entry] = entry_ids;
      if (entry === undefined || entry_ids.length > 1 || !text) continue;
      let own = found.get(entry);
      if (!own) found.set(entry, (own = new Set()));
      own.add(text);
    }
  }
  return new Map([...found].map(([entry, texts]) => [entry, [...texts]]));
}

export const wordsOfRun = (run: TribunalRun) => quotedWords(quotesOf(run));

export interface Piece {
  text: string;
  quoted: boolean;
  hit: boolean;
}

/** A passage cut where a quotation or a searched word begins or ends. Joined together, the pieces are the text again. */
export function pieces(text: string, quoted: readonly string[], term: string): Piece[] {
  const spans = (part: string, own: string): [number, number][] => {
    const found: [number, number][] = [];
    for (let at = part ? own.indexOf(part) : -1; at >= 0; at = own.indexOf(part, at + part.length)) found.push([at, at + part.length]);
    return found;
  };
  const used = quoted.flatMap((words) => spans(words, text));
  // A few letters get longer in lower case. Then the places would not fit, and nothing is marked.
  const lower = text.toLowerCase();
  const hits = lower.length === text.length ? spans(term.trim().toLowerCase(), lower) : [];
  const cuts = [...new Set([0, text.length, ...used.flat(), ...hits.flat()])].sort((a, b) => a - b);
  const inside = (list: [number, number][], from: number, to: number) => list.some(([a, b]) => a <= from && to <= b);
  const result: Piece[] = [];
  cuts.slice(1).forEach((to, i) => {
    const from = cuts[i]!;
    const piece = { text: text.slice(from, to), quoted: inside(used, from, to), hit: inside(hits, from, to) };
    const last = result.at(-1);
    if (last && last.quoted === piece.quoted && last.hit === piece.hit) last.text += piece.text;
    else result.push(piece);
  });
  return result;
}

export interface Reading {
  /** The words that were read in different ways. */
  text: string;
  /** How each participant classed them, by the premise it wrote down. */
  ways: { ref: string; by: string; kind: LedgerKind }[];
}

/** Passages that the readers classed differently, by entry. The run found them; nothing is inferred here. */
export function readingsOf(run: TribunalRun, entries: readonly Entry[]): Map<string, Reading[]> {
  const found = new Map<string, Reading[]>();
  for (const { passages, premises } of run.reading_conflicts) {
    const ways = premises.map(({ ref, kind }) => ({ ref, by: run.ledger.find((l) => l.ref === ref)?.author ?? ref.split(".")[0]!, kind }));
    for (const { source, line, text } of passages) {
      const entry = entries.find((e) => (e.source_kind === "document" ? e.document : e.source_kind) === source && e.first_line <= line && line <= e.last_line);
      if (entry) found.set(entry.id, [...(found.get(entry.id) ?? []), { text, ways }]);
    }
  }
  return found;
}

export type Order = "source" | "sent" | "quoted";

/** Stable, so that passages without a difference keep their order. Undated ones come last. */
export function ordered(entries: readonly Entry[], order: Order, count: (entry: Entry) => number): Entry[] {
  if (order === "sent") return [...entries].sort((a, b) => (a.sent === b.sent ? 0 : a.sent === null ? 1 : b.sent === null ? -1 : a.sent < b.sent ? -1 : 1));
  if (order === "quoted") return [...entries].sort((a, b) => count(b) - count(a));
  return [...entries];
}

export interface Group {
  /** `question`, `context` or the name of a document. Null when the order is not that of the sources. */
  source: string | null;
  entries: Entry[];
}

/** Neighbours from the same source stand together under its name. */
export function grouped(entries: readonly Entry[], order: Order): Group[] {
  if (order !== "source") return entries.length ? [{ source: null, entries: [...entries] }] : [];
  const groups: Group[] = [];
  for (const entry of entries) {
    const source = entry.source_kind === "document" ? entry.document : entry.source_kind;
    const last = groups.at(-1);
    if (last?.source === source) last.entries.push(entry);
    else groups.push({ source, entries: [entry] });
  }
  return groups;
}
