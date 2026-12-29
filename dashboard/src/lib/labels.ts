/** The one place where recorded codes become words. */
import type {
  ArmStatus,
  AuditIssue,
  ChallengeOutcome,
  Concession,
  DigestClaimKind,
  EpistemicClass,
  Floor,
  IssueType,
  LedgerKind,
  ObjectionOutcome,
  Origin,
  ReplyAction,
  ReviewStatus,
  Severity,
  Status,
  StudyArm,
  SynthesisStatus,
} from "./bundle-types";
import type { ObjectKind } from "./resolver";

export const ORIGIN: Record<Origin, { label: string; explain: string }> = {
  experiment: { label: "Recorded by the run", explain: "The run itself recorded this. Recorded does not mean true." },
  post_hoc_analysis: {
    label: "Written after the run",
    explain: "A model wrote this after the run. It is a candidate explanation, not a finding.",
  },
  decision_recommendation: {
    label: "Recommendation",
    explain: "A model recommends this under stated conditions. It is not a finding.",
  },
};

/** What became of an object: the second axis next to the layer. See `findingStatus` in selectors.ts for findings. */
export type ObjectStatus = "contested" | "unresolved" | "rejected";
export const OBJECT_STATUS: Record<ObjectStatus, { label: string; explain: string }> = {
  contested: { label: "Contested", explain: "A dispute about it was not settled. That does not mean that the challenge is right." },
  unresolved: { label: "Unresolved", explain: "The input does not settle it." },
  rejected: { label: "Rejected", explain: "It was taken back, or a reviewer rejected it. That does not show that it is false." },
};

/** `plain` is for the Reader, which speaks to someone who has never seen the data model. */
export const EPISTEMIC: Record<EpistemicClass, { label: string; plain: string; explain: string }> = {
  direct_evidence: {
    label: "Quoted document",
    plain: "Quoted from a document",
    explain: "The quoted words are in a supplied document. That does not make them true.",
  },
  self_report: { label: "Self-report", plain: "The person's own account", explain: "The person says so in the question or the context." },
  inference: { label: "Inference", plain: "Reasoned by the models", explain: "Reasoned from something that is cited." },
  hypothesis: { label: "Hypothesis", plain: "Possible, without adequate support", explain: "Possible, but without adequate support, or an assumption or a belief." },
  normative: { label: "Value judgment", plain: "A judgment about values", explain: "Depends on what someone wants." },
  unresolved: { label: "Unresolved", plain: "Not settled by the record", explain: "Cannot be settled from the input." },
};

export const STATUS: Record<Status, string> = {
  documented: "documented",
  user_reported: "reported by the person",
  inference: "inference",
  speculation: "speculation",
  value_judgment: "value judgment",
  unresolved: "unresolved",
};

export const LEDGER: Record<LedgerKind, string> = {
  reported_event: "reported event",
  stated_belief: "stated belief",
  implied_assumption: "implied assumption",
  stated_value: "stated value",
  constraint: "constraint",
  open_question: "open question",
  document_statement: "statement in a document",
};

export const FLOOR: Record<Floor, string> = {
  documented: "documented",
  user_reported: "reported by the person",
  inference: "inference",
  argument: "argument cited as support",
  value_judgment: "value judgment",
  belief: "belief",
  assumption: "assumption",
  speculation: "speculation",
  unresolved: "unresolved",
};

/** In the order in which they are always listed. */
export const OUTCOME: Record<ChallengeOutcome, { label: string; counts: string; not: string }> = {
  answered_by_revision: {
    label: "Answered by a revision",
    counts: "The participant changed the challenged wording.",
    not: "That the new wording meets the point. Some revisions were never looked at again; those challenges still stand.",
  },
  answered_by_withdrawal: {
    label: "Answered by a withdrawal",
    counts: "The challenged statement was taken back.",
    not: "That the statement was false.",
  },
  challenge_withdrawn: {
    label: "Challenge withdrawn",
    counts: "The challenger took the challenge back.",
    not: "That the challenged statement is right.",
  },
  defended: {
    label: "Defended",
    counts: "The participant kept its statement and gave a reason.",
    not: "That the reason is good. The challenge still stands.",
  },
  qualified: {
    label: "Qualified",
    counts: "The participant kept its statement and limited it in the reply.",
    not: "That the limit is in the statement itself. The challenge still stands.",
  },
  reinstated: {
    label: "Reinstated",
    counts: "The claim was given up, but the same words still stand in another statement or in the participant's answer.",
    not: "That the challenge is right.",
  },
  unanswered: {
    label: "Unanswered",
    counts: "It was put to a participant, and no reply came.",
    not: "That the challenge was correct.",
  },
  not_put_to_a_participant: {
    label: "Not put to a participant",
    counts: "Raised against a premise or the framing; no participant was asked to reply.",
    not: "That somebody failed to answer. Nobody was asked.",
  },
};
export const OUTCOMES = Object.keys(OUTCOME) as ChallengeOutcome[];

export const ISSUE: Record<IssueType, string> = {
  unsupported_premise: "unsupported premise",
  hidden_assumption: "hidden assumption",
  mind_reading: "mind reading",
  confirmation_bias: "confirmation bias",
  motivated_reasoning: "motivated reasoning",
  alternative_explanation: "alternative explanation",
  counterexample: "counterexample",
  causal_error: "causal error",
  contradictory_evidence: "contradictory evidence",
  missing_information: "missing information",
  value_as_fact: "value stated as fact",
  scope_or_framing: "scope or framing",
  status_inflation: "status claimed too high",
  arithmetic: "arithmetic",
  other: "other",
};

export const AUDIT_ISSUE: Record<AuditIssue, string> = {
  misrepresents_record: "misrepresents the record",
  unsupported_by_cited: "not supported by what it cites",
  overstates_certainty: "overstates certainty",
  omits_dissent: "omits dissent",
  omits_material_point: "omits a material point",
  reintroduces_withdrawn_claim: "brings back a withdrawn claim",
  invented_content: "invented content",
  other: "other",
};

export const SEVERITY: Record<Severity, string> = { note: "note", significant: "significant", critical: "critical" };

export const REPLY: Record<ReplyAction, string> = {
  defend: "defended the statement",
  qualify: "qualified the statement",
  revise: "revised the statement",
  retract: "took the statement back",
};

export const OBJECTION_OUTCOME: Record<ObjectionOutcome, string> = {
  resolved: "resolved: the auditor accepted the correction",
  stands: "stands",
  noted: "noted: a remark that needed no answer",
  "verdict changed": "first upheld, then called resolved",
  "not re-examined": "corrected, but not looked at again",
  "not repeated": "made only in a rejected reply",
};

export const CONCESSION: Record<Concession, string> = {
  revised: "wording changed",
  hedged: "from asserted to not asserted",
  support: "same words, other sources",
  retracted: "taken back",
  withdrawn: "answer withdrawn",
  given: "answer given",
  reason: "reason changed",
  challenge: "challenge taken back",
};

export const ARM_STATUS: Record<ArmStatus, string> = {
  complete: "complete",
  partial: "stopped partway",
  failed: "stopped, failed",
  not_run: "not run",
};

export const SYNTHESIS: Record<SynthesisStatus, string> = {
  audited: "audited",
  contested: "contested by the audit",
  unaudited: "no usable audit",
};

export const REVIEW: Record<ReviewStatus, string> = {
  unreviewed: "not reviewed",
  confirmed: "confirmed by a reviewer",
  disputed: "disputed by a reviewer",
  rejected: "rejected by a reviewer",
};

export const KIND: Record<ObjectKind, string> = {
  finding: "Finding",
  statement: "Statement",
  ledger_item: "Premise",
  challenge: "Challenge",
  objection: "Audit objection",
  participant: "Participant",
  participant_answer: "Participant's answer",
  answer: "Answer",
  next_step: "Suggested step",
  open_question: "Open question",
  change_condition: "What would change the answer",
  framing: "Framing of the question",
  synthesis: "Synthesis",
  entry: "Input passage",
  hypothesis: "Hypothesis",
  pivot: "What the case turns on",
};

/** What kind of claim the case turns on, as the digest puts it. */
export const CLAIM_KIND: Record<DigestClaimKind, string> = {
  prediction: "A prediction",
  assumption: "An assumption",
  report: "A report",
  interpretation: "An interpretation",
  question: "An open question",
};

export const SOURCE_KIND = { document: "Supplied document", context: "Context", question: "Question" } as const;

/** The ways of deciding that a decision study compares. */
export const METHOD: Record<StudyArm["method"], string> = {
  standalone: "one model, one pass",
  self_critique: "one model, own critique and revision",
  chamber: "several models that object to each other",
};

/** What the record says about a condition of a recommendation. It never says that one is met: a reference shows what a condition is about, not that it holds. */
export type ConditionState = "assumed" | "not_established" | "off";
export const CONDITION: Record<ConditionState, { label: string; explain: string }> = {
  assumed: { label: "Assumed", explain: "The recommendation takes it as given. Nothing on record shows that it holds." },
  not_established: { label: "Not established", explain: "It leads to a question that the record leaves open." },
  off: { label: "Not assumed", explain: "It is not taken as given here." },
};

/** For a verdict with an empty list of conditions. It can name some in its statement, so "none" would be wrong. */
export const NO_LISTED_CONDITIONS = "no condition is listed separately; see the statement";

/** Stands wherever two statements are shown as conflicting. */
export const CONFLICT_NOTE = "Two conflicting statements do not by themselves show dishonesty or lack of progress.";
