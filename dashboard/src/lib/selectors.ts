/** Counts and comparisons. Pure functions of the bundle; no weighting, no ranking, no overall score. */
import type { Arm, Bundle, Case, Challenge, ChallengeOutcome, Condition, Decision, DecisionStudy, Finding, ReviewedLink, ReviewStatus, StudyArm, StudyAssessment, StudyScore, TribunalRun } from "./bundle-types";
import { OUTCOME, OUTCOMES, type ConditionState, type ObjectStatus } from "./labels";
import type { Resolved } from "./resolver";

export interface EvidenceSize {
  passages: Record<"document" | "context" | "question", number>;
  documents: number;
  documentBytes: number;
  dated: number;
  first: string | null;
  last: string | null;
}

export function evidenceSize(input: Case): EvidenceSize {
  const passages = { document: 0, context: 0, question: 0 };
  const dates: string[] = [];
  for (const entry of input.entries) {
    passages[entry.source_kind] += 1;
    if (entry.sent) dates.push(entry.sent);
  }
  dates.sort();
  return {
    passages,
    documents: input.documents.length,
    documentBytes: input.documents.reduce((sum, d) => sum + d.bytes, 0),
    dated: dates.length,
    first: dates[0] ?? null,
    last: dates.at(-1) ?? null,
  };
}

export function outcomeCounts(challenges: Challenge[]): Record<ChallengeOutcome, number> {
  const counts = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<ChallengeOutcome, number>;
  for (const challenge of challenges) counts[challenge.outcome] += 1;
  return counts;
}

/** Challenges that led to a new wording and stand all the same, because the new wording was never checked. */
export const revisedStanding = (run: TribunalRun) => run.challenges.filter((c) => c.outcome === "answered_by_revision" && c.standing).length;

export interface Metric {
  id: string;
  label: string;
  value: (run: TribunalRun) => number;
  /** What the number counts. */
  counts: string;
  /** What it must not be read as. */
  not: string;
  /** A part of the metric above it. */
  part?: true;
}

/** Everything that is counted per tribunal arm, in display order. */
export const METRICS: { group: string; metrics: Metric[] }[] = [
  {
    group: "Synthesis",
    metrics: [
      {
        id: "findings",
        label: "Findings",
        value: (run) => run.findings.length,
        counts: "Separate findings in the final synthesis.",
        not: "How good or how new they are. One long finding can hold more than three short ones.",
      },
      {
        id: "contested",
        label: "Contested findings",
        value: (run) => run.findings.filter((f) => f.contested).length,
        counts: "Findings the synthesis itself marks as contested, because a serious challenge still stands or a dissent is recorded.",
        not: "Every disagreement. The mark was set by the model that wrote the synthesis.",
        part: true,
      },
      {
        id: "open_questions",
        label: "Open questions",
        value: (run) => run.open_questions.length,
        counts: "Questions the synthesis lists as not answered by the input.",
        not: "Everything that is unknown.",
      },
    ],
  },
  {
    group: "Challenges",
    metrics: [
      {
        id: "challenges",
        label: "Challenges raised",
        value: (run) => run.challenges.length,
        counts: "Points raised against a premise, a statement, an answer or the framing.",
        not: "How many are right. Several can make the same point.",
      },
      ...OUTCOMES.map(
        (outcome): Metric => ({
          id: outcome,
          label: OUTCOME[outcome].label,
          value: (run) => run.challenges.filter((c) => c.outcome === outcome).length,
          counts: OUTCOME[outcome].counts,
          not: OUTCOME[outcome].not,
          part: true,
        }),
      ),
      {
        id: "revised_standing",
        label: "Revised, but still standing",
        value: revisedStanding,
        counts: "Challenges answered by a revision that nobody checked again. They are also counted under Answered by a revision.",
        not: "That the revision failed. Nobody looked.",
        part: true,
      },
      {
        id: "standing",
        label: "Challenges that still stand",
        value: (run) => run.challenges.filter((c) => c.standing).length,
        counts: "Challenges the run did not settle. They are also counted in the outcomes above.",
        not: "That the challenge is right.",
      },
    ],
  },
  {
    group: "Exchange and audit",
    metrics: [
      {
        id: "changes",
        label: "Changes after a challenge",
        value: (run) => run.changes.length,
        counts: "Statements, answers and challenges that a participant altered in reply.",
        not: "Improvement. A change can also make a statement worse.",
      },
      {
        id: "agreements",
        label: "Agreements stated outright",
        value: (run) => run.agreements.length,
        counts: "Statements that another participant explicitly agreed with.",
        not: "Confirmation. The participants are models and may share the same mistakes.",
      },
      {
        id: "objections",
        label: "Audit objections",
        value: (run) => run.objections.length,
        counts: "Points the auditor raised against the synthesis, remarks included.",
        not: "How many errors the synthesis has. The auditor can miss some and can be wrong.",
      },
      {
        id: "objections_standing",
        label: "Objections not settled",
        value: (run) => run.objections.filter((o) => o.standing).length,
        counts: "Objections that remain on record, remarks included.",
        not: "That the answer is wrong. Remarks needed no answer and always remain.",
        part: true,
      },
    ],
  },
];

/** The arm that the overhead of the others is compared with: arm A, if it has a result. */
export const referenceArm = (arms: Arm[]) => arms.find((arm) => arm.base_id === "A" && arm.status === "complete") ?? null;

/** Rows for a chart or table; arms without a value keep their place. */
export const measure = (arms: Arm[], value: (arm: Arm) => number | null) => arms.map((arm) => ({ arm: arm.id, value: value(arm) }));

/** The final text of an arm, whatever its kind. `reason` says why there is none. */
export function armAnswer(arm: Arm): { text: string | null; reason: string | null } {
  if (arm.tribunal) {
    const { text, inconclusive_reason } = arm.tribunal.answer;
    return { text: text || null, reason: text ? null : (inconclusive_reason ?? "The run gave no reason.") };
  }
  if (arm.output_markdown) return { text: arm.output_markdown, reason: null };
  if (arm.status === "not_run") return { text: null, reason: "This arm was planned but never ran." };
  return { text: null, reason: arm.error ? `${arm.error.kind}: ${arm.error.message}` : "This arm has no output." };
}

export interface StudyOption {
  label: string;
  /** Null: nothing in the bundle says so. */
  statusQuo: boolean | null;
  /** Mainly finds something out before a choice is made. */
  findOut: boolean | null;
}

/** How an option relates to the way things are. "Find out first" is neither staying nor changing. */
export function statusQuoText(option: StudyOption | undefined): string {
  if (option?.statusQuo == null) return "the study does not mark which option is the status quo";
  if (option.statusQuo) return "chooses the option marked as status quo";
  return option.findOut ? "finds out first; chooses neither the status quo nor a change yet" : "chooses an option not marked as status quo";
}

/** Options that the verdicts of a decision study name. */
export function studyOptions(study: DecisionStudy, decision: Decision | null): Map<string, StudyOption> {
  const known = new Map((decision?.options ?? []).map((o) => [o.id, o]));
  const options = study.options ?? decision?.options ?? [];
  return new Map(options.map((o) => [o.id, { label: o.label, statusQuo: known.get(o.id)?.status_quo ?? null, findOut: known.get(o.id)?.information_gathering ?? null }]));
}

/** Labels of what a verdict depends on: stated preferences of the study, assumptions and preferences of the decision. */
export function conditionLabels(bundle: Bundle): Map<string, string> {
  const decision = bundle.analysis?.decision;
  return new Map([
    ...[...(decision?.assumptions ?? []), ...(decision?.preferences ?? [])].map((c) => [c.id, c.label] as const),
    ...(bundle.decision_study?.preferences_stated ?? []).flatMap((p) => (p.id ? [[p.id, p.text] as const] : [])),
  ]);
}

/**
 * The state of a condition while it is taken as given: open when it names an open question, else only assumed. A finding
 * among its references decides nothing: it shows what the condition is about, not whether the condition holds.
 */
export const conditionState = (condition: Pick<Condition, "refs">, resolve: (ref: string) => Resolved | null): ConditionState =>
  condition.refs.some((ref) => resolve(ref)?.kind === "open_question") ? "not_established" : "assumed";

/** Every score for one arm and one criterion: one per assessor, in the order of the bundle. Never averaged. */
export const scoresOf = (assessment: StudyAssessment, arm: string, criterion: string): StudyScore[] =>
  (assessment.scores ?? []).filter((score) => score.arm === arm && score.criterion === criterion);

export const scoresDiffer = (scores: readonly StudyScore[]) => new Set(scores.map((s) => s.score)).size > 1;

/** What the flag of a study says, and no more. The rule behind it is the study's own and stands in its notes. */
export const negativeText = (negative: boolean) =>
  negative
    ? "Marked as a negative result by the study's own rule; see the notes. It does not show that the extra effort added nothing."
    : "Not marked as a negative result by the study's own rule; see the notes. It does not show that one method is better.";

export type LinkTally = Record<Exclude<ReviewStatus, "rejected">, number> & { total: number };

/** The links on one side of a hypothesis by what the review made of them. Rejected ones are left out of every count. */
export function tallyLinks(links: readonly ReviewedLink[]): LinkTally {
  const tally: LinkTally = { total: 0, confirmed: 0, disputed: 0, unreviewed: 0 };
  for (const { review } of links) {
    if (review.status === "rejected") continue;
    tally.total += 1;
    tally[review.status] += 1;
  }
  return tally;
}

/** Never the bare number: five disputed links would look like five that hold. */
export const tallyText = ({ total, confirmed, disputed, unreviewed }: LinkTally) =>
  total ? `${total}: ${[`${confirmed} confirmed`, `${disputed} disputed`, ...(unreviewed ? [`${unreviewed} not reviewed`] : [])].join(", ")}` : "0";

/**
 * The status of a finding, read from what the run recorded and nothing else. Null when none of the words fits, for
 * example for a quoted document that nobody contested: say nothing then, and let `ClassWord` say what the finding rests on.
 */
export function findingStatus(finding: Pick<Finding, "contested" | "epistemic_class">): ObjectStatus | null {
  if (finding.contested) return "contested";
  return finding.epistemic_class === "unresolved" ? "unresolved" : null;
}

/** For places that show one link only. A bundle does not say which link is the strongest; `FIRST_CONFIRMED` says how this one was chosen. */
export const firstConfirmed = (links: readonly ReviewedLink[]): ReviewedLink | null => links.find((link) => link.review.status === "confirmed") ?? null;
export const FIRST_CONFIRMED = "first confirmed item, in the analysis' order";

export const studyReference = (arms: StudyArm[]) => arms.find((arm) => arm.id === "S1") ?? null;
