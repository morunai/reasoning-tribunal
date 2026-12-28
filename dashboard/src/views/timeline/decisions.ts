/** Next actions of the recommendations, where the bundle gives a calendar date for them. */
import type { Bundle, NextAction, Verdict } from "@/lib/bundle-types";
import { parseSent } from "./model";

const BY_WHEN = /^(?:(?:by|on|before|until|no later than)\s+)?(\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d)?)?)\.?$/i;

/** Only when the text is a date and nothing else. "The end of the week" or "a week after 2020-03-01" is none. */
export function parseByWhen(text: string | null): number | null {
  const date = BY_WHEN.exec(text?.trim() ?? "")?.[1];
  return date === undefined ? null : parseSent(date);
}

export interface DatedAction {
  id: string;
  at: number;
  action: NextAction;
  /** Whose verdict it is from: `null` for the one that the analysis chose, else the name of the method. */
  sources: (string | null)[];
}

export interface Actions {
  /** Earliest first. */
  dated: DatedAction[];
  /** Different next actions without a calendar date. */
  undated: number;
}

/** The same action in several verdicts is one item that names all of them. */
export function decisionActions({ analysis, decision_study }: Pick<Bundle, "analysis" | "decision_study">): Actions {
  const decision = analysis?.decision ?? null;
  const verdicts: { source: string | null; verdict: Verdict | null }[] = [
    { source: null, verdict: decision?.verdict ?? null },
    ...(decision?.verdicts_by_source ?? []),
    ...(decision_study?.arms ?? []).map((arm) => ({ source: arm.id, verdict: arm.verdict })),
  ];
  const seen = new Map<string, { action: NextAction; sources: Set<string | null> }>();
  for (const { source, verdict } of verdicts) {
    for (const action of verdict?.next_actions ?? []) {
      const key = JSON.stringify([action.text, action.by_when, action.reversible]);
      const known = seen.get(key) ?? { action, sources: new Set() };
      known.sources.add(source);
      seen.set(key, known);
    }
  }
  const all = [...seen.values()].map(({ action, sources }) => ({ action, sources: [...sources], at: parseByWhen(action.by_when) }));
  const dated = all.flatMap((item) => (item.at === null ? [] : [{ ...item, at: item.at }])).sort((a, b) => a.at - b.at);
  return { dated: dated.map((item, i) => ({ ...item, id: `action:${i + 1}` })), undated: all.length - dated.length };
}

export const sourceNames = (sources: DatedAction["sources"]) => sources.map((s) => s ?? "the verdict of the analysis").join(", ");
