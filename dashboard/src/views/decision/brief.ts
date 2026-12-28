/** What the decision brief shows of a verdict: whole first sentences in the order of the analysis, and how much is left out. */
import { splitLead } from "@/components/shared/long-text";
import type { Decision, NextAction, ReasonedText, Verdict } from "@/lib/bundle-types";
import type { Resolved } from "@/lib/resolver";

/** Items of a block that are always open. */
export const SHOWN = 3;
/** References of one line. All of them stand in the full text. */
export const SHOWN_REFS = 4;

type Resolve = (ref: string) => Resolved | null;

export interface Line {
  /** The first whole sentence. */
  text: string;
  refs: string[];
  /** References that are left out of the line. */
  hiddenRefs: number;
}

/** A block as it is first seen. `partial`: something is left out, so the full wording must be offered. */
export interface Lead<T> {
  shown: T[];
  partial: boolean;
}

const lead = <I, T>(items: readonly I[], line: (item: I) => { line: T; cut: boolean }): Lead<T> => {
  const lines = items.slice(0, SHOWN).map(line);
  return { shown: lines.map((l) => l.line), partial: items.length > SHOWN || lines.some((l) => l.cut) };
};

export const leadReasons = (items: readonly ReasonedText[]): Lead<Line> =>
  lead(items, ({ text, refs }) => {
    const [first, rest] = splitLead(text);
    const hiddenRefs = Math.max(0, refs.length - SHOWN_REFS);
    return { line: { text: first, refs: refs.slice(0, SHOWN_REFS), hiddenRefs }, cut: rest !== null || hiddenRefs > 0 };
  });

export const leadActions = (items: readonly NextAction[]): Lead<NextAction> =>
  lead(items, (action) => {
    const [text, rest] = splitLead(action.text);
    return { line: { ...action, text }, cut: rest !== null };
  });

export interface OpenPoint {
  text: string;
  refs: string[];
  /** `option`: an uncertainty that the analysis lists for the option. `run`: an open question that the run recorded. */
  from: "option" | "run";
}

/** `Whether X (F18, OQ3)` becomes the words and its references. Brackets that hold anything else stay in the words. */
export function splitRefs(text: string, resolve: Resolve): { text: string; refs: string[] } {
  const end = /^(.*\S)\s*\(([^()]+)\)(\.?)$/s.exec(text.trim());
  if (!end) return { text, refs: [] };
  const refs = end[2]!.split(",").map((ref) => ref.trim());
  return refs.every((ref) => resolve(ref)) ? { text: end[1]! + end[3]!, refs } : { text, refs: [] };
}

/**
 * What is not known: the uncertainties of the chosen option, then the open questions of the run that the reasons of the
 * verdict cite and that no uncertainty names already. The bundle has no other list of what a decision leaves open.
 */
export function openPoints({ options, verdict }: Decision, resolve: Resolve): OpenPoint[] {
  const uncertainties = options.find((o) => o.id === verdict.chosen_option)?.uncertainties ?? [];
  const named = new Set(uncertainties.flatMap((text) => text.match(/\bOQ\d+\b/g) ?? []));
  const questions = new Map<string, OpenPoint>();
  for (const ref of verdict.because.flatMap((reason) => reason.refs)) {
    const target = resolve(ref);
    if (target?.kind === "open_question" && !named.has(target.ref)) questions.set(target.id, { text: target.text, refs: [ref], from: "run" });
  }
  return [...uncertainties.map((text): OpenPoint => ({ ...splitRefs(text, resolve), from: "option" })), ...questions.values()];
}

/** Reversal conditions of the verdict, and those of the analysis that the verdict does not repeat word for word. */
export function reversals(decision: Decision): { verdict: ReasonedText[]; others: ReasonedText[] } {
  const verdict: Verdict["would_reverse_if"] = decision.verdict.would_reverse_if;
  const known = new Set(verdict.map((r) => JSON.stringify([r.text, r.refs])));
  return { verdict, others: decision.reversal_conditions.filter((r) => !known.has(JSON.stringify([r.text, r.refs]))) };
}
