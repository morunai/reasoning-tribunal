/**
 * What the extra effort changed, counted from what the bundle records and from nothing else. Arms are never ordered,
 * added up or compared as better or worse, and what an arm does not record is absent, not zero.
 */
import type { Arm, ChallengeOutcome, DecisionStudy, Ref, StudyArm, Total, TribunalRun } from "@/lib/bundle-types";
import { OUTCOMES } from "@/lib/labels";
import { outcomeCounts, revisedStanding } from "@/lib/selectors";

/** Shown even when none ended this way, because readers look for them. */
const ALWAYS: readonly ChallengeOutcome[] = ["answered_by_revision", "answered_by_withdrawal", "not_put_to_a_participant", "unanswered"];

export interface Changed {
  findings: number;
  contested: number;
  challenges: number;
  /** Every way in which a challenge ended; the counts add up to `challenges`. */
  outcomes: { outcome: ChallengeOutcome; count: number }[];
  standing: number;
  /** Of those: revised, and the new wording was never looked at again. */
  revisedStanding: number;
  /** Different statements that got a new wording or were taken back in reply to a challenge. */
  statements: number;
  /** The same for the participants' answers. */
  answers: number;
  objections: number;
  objectionsStanding: number;
  /** Of those: remarks, which needed no answer and always remain. */
  remarks: number;
  /** Lost to a formal correction. Nobody answered them, and they are not among `challenges`. */
  unrepeated: number;
}

export function changedBy(run: TribunalRun): Changed {
  const counts = outcomeCounts(run.challenges);
  const statements = new Set(run.statements.map((s) => s.ref));
  const answers = new Set(run.participants.map((p) => `${p.id}.answer`));
  const changed = new Set(run.changes.filter((c) => c.concession !== "challenge").map((c) => c.ref));
  const standing = run.objections.filter((o) => o.standing);
  return {
    findings: run.findings.length,
    contested: run.findings.filter((f) => f.contested).length,
    challenges: run.challenges.length,
    outcomes: OUTCOMES.filter((o) => counts[o] > 0 || ALWAYS.includes(o)).map((outcome) => ({ outcome, count: counts[outcome] })),
    standing: run.challenges.filter((c) => c.standing).length,
    revisedStanding: revisedStanding(run),
    statements: [...changed].filter((ref) => statements.has(ref)).length,
    answers: [...changed].filter((ref) => answers.has(ref)).length,
    objections: run.objections.length,
    objectionsStanding: standing.length,
    remarks: standing.filter((o) => o.outcome === "noted").length,
    unrepeated: run.unrepeated_challenges.length,
  };
}

export interface ArmGroups {
  /** One model, with or without its own critique. They record an answer and no findings, challenges or audit. */
  single: Arm[];
  tribunal: (Arm & { tribunal: TribunalRun })[];
  /** Planned as a tribunal, without a result to count. */
  empty: Arm[];
}

export function groupArms(arms: readonly Arm[]): ArmGroups {
  const groups: ArmGroups = { single: [], tribunal: [], empty: [] };
  for (const arm of arms) {
    if (arm.tribunal) groups.tribunal.push(arm as Arm & { tribunal: TribunalRun });
    else if (arm.kind === "single" || arm.kind === "self_critique") groups.single.push(arm);
    else groups.empty.push(arm);
  }
  return groups;
}

export interface Multiple {
  /** Null: one of the two values is missing, or the reference is 0. */
  value: number | null;
  /** Set when a sum covers only some of the calls, so that the multiple is not exact. */
  partial: string | null;
}

const incomplete = (total: Total) => total.sum !== null && total.reported < total.of;

/** How many times as much as the reference. */
export function multiple(value: number | null, reference: number | null): number | null {
  return value === null || !reference ? null : value / reference;
}

export function tokenMultiple(arm: Total, reference: Total): Multiple {
  const value = multiple(arm.sum, reference.sum);
  if (value === null) return { value, partial: null };
  if (incomplete(reference)) return { value, partial: `arm A reported for ${reference.reported} of ${reference.of} calls` };
  return { value, partial: incomplete(arm) ? `reported for ${arm.reported} of ${arm.of} calls` : null };
}

/** `1×`, `6×`, `17.4×`: a plain multiple with at most one decimal. Below a tenth it says so instead of showing 0. */
export function multipleText(value: number | null): string {
  if (value === null) return "–";
  if (value > 0 && value < 0.05) return "under 0.1×";
  return `${value >= 100 ? Math.round(value) : +value.toFixed(1)}×`;
}

export interface StudySummary {
  /** Arms by the option they chose, in the order of the study. */
  choices: { option: string; arms: string[] }[];
  /** Arms that gave no verdict. */
  without: string[];
  /** Conditions that each verdict lists by id. An empty list means that none is listed there, not that there is none. */
  conditions: { arm: string; ids: string[] }[];
  /** What the reasons cite: named by every verdict, and by one only. Null with fewer than two verdicts. */
  cited: { byAll: Ref[]; onlyBy: { arm: string; refs: Ref[] }[] } | null;
  /** Counts of what each arm wrote down. A longer list is not a better one. */
  lists: { arm: string; reasons: number | null; reversals: number | null; actions: number | null; objections: number; relevant: number; unjudged: number }[];
}

export function studySummary({ arms }: Pick<DecisionStudy, "arms">): StudySummary {
  const given = arms.filter((arm): arm is StudyArm & { verdict: NonNullable<StudyArm["verdict"]> } => arm.verdict !== null);
  const choices = new Map<string, string[]>();
  for (const arm of given) choices.set(arm.verdict.chosen_option, [...(choices.get(arm.verdict.chosen_option) ?? []), arm.id]);
  const cited = given.map((arm) => ({ arm: arm.id, refs: [...new Set(arm.verdict.because.flatMap((b) => b.refs))] }));
  return {
    choices: [...choices].map(([option, ids]) => ({ option, arms: ids })),
    without: arms.filter((arm) => !arm.verdict).map((arm) => arm.id),
    conditions: given.map((arm) => ({ arm: arm.id, ids: arm.verdict.conditional_on })),
    cited:
      cited.length < 2
        ? null
        : {
            byAll: cited[0]!.refs.filter((ref) => cited.every((c) => c.refs.includes(ref))),
            onlyBy: cited.map(({ arm, refs }) => ({ arm, refs: refs.filter((ref) => cited.every((c) => c.arm === arm || !c.refs.includes(ref))) })),
          },
    lists: arms.map(({ id, verdict, objections_raised }) => ({
      arm: id,
      reasons: verdict && verdict.because.length,
      reversals: verdict && verdict.would_reverse_if.length,
      actions: verdict && verdict.next_actions.length,
      objections: objections_raised.length,
      relevant: objections_raised.filter((o) => o.decision_relevant).length,
      unjudged: objections_raised.filter((o) => o.decision_relevant === null).length,
    })),
  };
}

/** `S1`, `S1 and S2`, `S1, S2 and S3`. */
export const listed = (names: readonly string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Whether the verdicts name the same option. That is agreement between models, not a sign that the option is right. */
export function choiceText({ choices, without }: StudySummary): string {
  const missing = without.length ? ` ${listed(without)} gave no verdict.` : "";
  if (!choices.length) return "No method gave a verdict.";
  if (choices.length > 1) return `The methods chose different options.${missing}`;
  const [{ arms }] = choices as [StudySummary["choices"][number]];
  return arms.length === 1 ? `Only ${arms[0]} gave a verdict.${missing}` : `${listed(arms)} chose the same option. That does not show that it is right.${missing}`;
}
