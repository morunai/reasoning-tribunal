/** What a decision leaves open and what would reverse it, read from the analysis and the run. */
import type { Decision, ReasonedText, Verdict } from "@/lib/bundle-types";
import type { Resolved } from "@/lib/resolver";

type Resolve = (ref: string) => Resolved | null;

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
