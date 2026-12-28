/** What belongs into the dossier of an object, as pure functions of the recorded run. */
import type { Challenge, Change, EarlierFinding, Finding, Objection, TribunalRun } from "@/lib/bundle-types";

/** Challenges aimed at the finding itself, and those that the run's trace found beneath it. Each in the order of the run. */
export function challengesOf(run: TribunalRun, finding: Finding): { own: Challenge[]; beneath: Challenge[] } {
  const traced = new Set(finding.trace.challenges);
  const own = run.challenges.filter((c) => c.target === finding.id);
  return { own, beneath: run.challenges.filter((c) => c.target !== finding.id && traced.has(c.ref)) };
}

/** `5; 4 still stand`. Never the bare number, and never only those that stand. */
export function standingText(items: readonly { standing: boolean }[]): string {
  if (!items.length) return "none recorded";
  const standing = items.filter((item) => item.standing).length;
  return `${items.length}; ${standing ? `${standing} still ${standing === 1 ? "stands" : "stand"}` : "none still stands"}`;
}

export type FindingHistory =
  /** The synthesis was never corrected. */
  | { kind: "single" }
  /** The first synthesis had the same words, perhaps under another number. */
  | { kind: "unchanged"; id: string }
  /** No earlier finding has these words. `sameId` had the same number, which does not make it the same finding. */
  | { kind: "corrected"; sameId: EarlierFinding | null };

/** Findings are numbered afresh in a corrected synthesis, so only equal words connect two versions. */
export function historyOf(run: TribunalRun, finding: Finding): FindingHistory {
  if (!run.earlier_synthesis) return { kind: "single" };
  const { findings } = run.earlier_synthesis;
  const same = findings.find((f) => f.id === finding.id && f.text === finding.text) ?? findings.find((f) => f.text === finding.text);
  return same ? { kind: "unchanged", id: same.id } : { kind: "corrected", sameId: findings.find((f) => f.id === finding.id) ?? null };
}

/** Changes to what a finding rests on. */
export function changesBeneath(run: TribunalRun, finding: Finding): Change[] {
  const { statements, other } = finding.trace;
  const refs = new Set([...statements, ...other]);
  return run.changes.filter((change) => refs.has(change.ref));
}

/** The change made in the reply to a challenge. The record links the two by target and round only. */
export const changesInReply = (run: TribunalRun, challenge: Challenge): Change[] =>
  challenge.outcome === "answered_by_revision" || challenge.outcome === "answered_by_withdrawal"
    ? run.changes.filter((change) => change.ref === challenge.target && change.round === challenge.round)
    : [];

/** Objections to the present wording, and those that named this reference when it read differently. */
export function objectionsOf(run: TribunalRun, ref: string): { present: Objection[]; earlier: Objection[] } {
  return {
    present: run.objections.filter((o) => o.target_ref === ref),
    earlier: run.objections.filter((o) => o.target_ref === null && o.target === ref),
  };
}
