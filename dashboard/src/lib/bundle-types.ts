// Generated from dashboard/schema/bundle.schema.json. Do not edit by hand.
// Command: python3 scripts/bundle_types.py

/**
 * Result bundle of Reasoning Tribunal. Every key is always present; null or [] means absent. The
 * one exception is `digests`, which bundles of version 1.0 do not have. Described in
 * docs/bundle.md.
 */
export interface Bundle {
  /** 1.1 added `digests` and changed nothing else. */
  schema_version: "1.0" | "1.1";
  bundle: BundleInfo;
  case: Case;
  arms: Arm[];
  analysis: Analysis | null;
  decision_study: DecisionStudy | null;
  /**
   * The investigation in plain language, at most once per language. The exporter and the loader
   * refuse a second one in the same language.
   */
  digests?: Digest[];
  reader_reports: ReaderReport[];
}

/**
 * A reference to an object of the same bundle. Inside `arms[].tribunal` it is local to that run
 * (F3, claude.S2, claude.r1.X1, audit1.O2, NS1, claude.answer, framing, answer, synthesis). In
 * `analysis`, `decision_study`, `digests` and reader reports it may start with an arm id (D:F3);
 * without one it means `bundle.primary_arm`. Entry ids are used as they are. See docs/bundle.md.
 */
export type Ref = string;

/**
 * Which of three layers an object belongs to. Set by the exporter, never by a model. experiment:
 * recorded by the run. post_hoc_analysis: written by a model after the run.
 * decision_recommendation: a downstream recommendation, not a finding.
 */
export type Origin = "experiment" | "post_hoc_analysis" | "decision_recommendation";

/**
 * Derived from the run's own label by a fixed table. Findings and statements: documented ->
 * direct_evidence; user_reported -> self_report; inference -> inference; speculation ->
 * hypothesis; value_judgment -> normative; unresolved -> unresolved. Ledger items:
 * document_statement -> direct_evidence; reported_event -> self_report; constraint -> self_report;
 * stated_belief -> hypothesis; implied_assumption -> hypothesis; stated_value -> normative;
 * open_question -> unresolved. direct_evidence means that the quoted words are in a supplied
 * document, not that they are true.
 */
export type EpistemicClass = "direct_evidence" | "self_report" | "inference" | "hypothesis" | "normative" | "unresolved";

/** How the model that wrote a statement or finding holds it. */
export type Status = "documented" | "user_reported" | "inference" | "speculation" | "value_judgment" | "unresolved";

/** What a passage of the input is doing, as classified by the participant that read it. */
export type LedgerKind = "reported_event" | "stated_belief" | "implied_assumption" | "stated_value" | "constraint" | "open_question" | "document_statement";

/** The weakest thing a finding or answer rests on, strongest first. A warning, not a score. */
export type Floor = "documented" | "user_reported" | "inference" | "argument" | "value_judgment" | "belief" | "assumption" | "speculation" | "unresolved";

/** What a challenge is about. */
export type IssueType = "unsupported_premise" | "hidden_assumption" | "mind_reading" | "confirmation_bias" | "motivated_reasoning" | "alternative_explanation" | "counterexample" | "causal_error" | "contradictory_evidence" | "missing_information" | "value_as_fact" | "scope_or_framing" | "status_inflation" | "arithmetic" | "other";

/** What an auditor holds against the synthesis. */
export type AuditIssue = "misrepresents_record" | "unsupported_by_cited" | "overstates_certainty" | "omits_dissent" | "omits_material_point" | "reintroduces_withdrawn_claim" | "invented_content" | "other";

/** As stated by the model that raised the point. */
export type Severity = "note" | "significant" | "critical";

/** As stated by the participant with its first reading. Not calibrated. */
export type Confidence = "low" | "moderate" | "high";

/** The run's own word for what became of a challenge. */
export type Resolution = "open" | "unanswered" | "defended" | "qualified" | "revised" | "revised, not re-examined" | "retracted" | "target withdrawn" | "withdrawn" | "reinstated";

/**
 * Grouping of Resolution by a fixed table. answered_by_revision: revised, or 'revised, not re-
 * examined' (then `standing` is true: nobody checked whether the new wording meets the point).
 * answered_by_withdrawal: retracted, target withdrawn. challenge_withdrawn: withdrawn by the
 * challenger. defended, qualified, reinstated: same word. unanswered: put to a participant that
 * never replied. not_put_to_a_participant: 'open'; the target is a premise of the input or the
 * framing, so no participant was asked to reply.
 */
export type ChallengeOutcome = "answered_by_revision" | "answered_by_withdrawal" | "challenge_withdrawn" | "defended" | "qualified" | "reinstated" | "unanswered" | "not_put_to_a_participant";

/** What the challenged participant said it did. */
export type ReplyAction = "defend" | "qualify" | "revise" | "retract";

/**
 * What became of an auditor's objection. noted: a remark that needed no answer. not re-examined:
 * the synthesis was corrected but no usable reply says whether that settled it. not repeated: made
 * only in a rejected reply. verdict changed: first upheld, then called resolved.
 */
export type ObjectionOutcome = "resolved" | "stands" | "noted" | "verdict changed" | "not re-examined" | "not repeated";

/** Whether an outright agreement still applies to what is said now. */
export type AgreementState = "current" | "earlier wording" | "retracted" | "challenged later";

/** What a rebuttal did. */
export type ChangeAction = "revised" | "retracted" | "withdrawn";

/**
 * What kind of change it was, computed by the run. hedged: from asserted to not asserted. support:
 * same words, other sources cited. challenge: a challenge was taken back. given, reason,
 * withdrawn: about an answer.
 */
export type Concession = "revised" | "hedged" | "support" | "retracted" | "withdrawn" | "given" | "reason" | "challenge";

/** What the audit found. unaudited: no usable audit. */
export type SynthesisStatus = "audited" | "contested" | "unaudited";

/** How the case was put to the models. */
export type ArmKind = "single" | "self_critique" | "tribunal_no_review" | "tribunal";

/**
 * partial: a self-critique arm that failed after at least one full revision. not_run: planned, but
 * the benchmark was interrupted before it had a result.
 */
export type ArmStatus = "complete" | "partial" | "failed" | "not_run";

/** Role of a tribunal call. */
export type CallRole = "assessment" | "review" | "rebuttal" | "synthesis" | "audit" | "repair" | "reaudit";

/**
 * Kinds of graph node. participant_answer is one participant's own answer; answer is the synthesis
 * answer.
 */
export type NodeType = "finding" | "statement" | "ledger_item" | "challenge" | "objection" | "open_question" | "entry" | "answer" | "participant_answer" | "participant" | "framing" | "synthesis" | "next_step";

/** Kinds of graph edge, each copied from a recorded link. None means causality. */
export type Relation = "cites" | "derived_from" | "rests_on" | "challenges" | "answered_by_revision" | "answered_by_withdrawal" | "objects_to" | "in_answer" | "agrees_with";

/**
 * Whether an independent reviewer judged that the linked item really bears on the claim as stated.
 * A reference that resolves proves only that its target exists.
 */
export type ReviewStatus = "unreviewed" | "confirmed" | "disputed" | "rejected";

/** One place where the quoted words occur. */
export interface QuotePlace {
  /** Document name, or question or context. */
  source: string;
  first_line: number;
  last_line: number;
  /** The source's own words. */
  text: string;
  /** The whole sentence, when the quote leaves part of it out. */
  sentence: string | null;
  altered: boolean;
  entry_ids: string[];
}

/** Words of the frozen input. `found` false would mean that the words were not located. */
export interface Quote {
  origin: "experiment";
  text: string;
  /** What the model typed, when it differs from the source. */
  model_wrote: string | null;
  found: boolean;
  altered: boolean;
  /** The quote is only part of a sentence; show `sentence` of its place. */
  clipped: boolean;
  /** The words occur in more than one place; the run does not know which was meant. */
  ambiguous: boolean;
  /** Main place. All places are in `places`. */
  source: string | null;
  first_line: number | null;
  last_line: number | null;
  /** Entries that overlap the quote in any of its places. */
  entry_ids: string[];
  places: QuotePlace[];
}

/** A stretch of the frozen input: a dated excerpt with a header, or a paragraph. */
export interface Entry {
  origin: "experiment";
  id: string;
  /** The original identifier in brackets, when the entry has one. Usually equal to `id`. */
  header_id: string | null;
  source_kind: "question" | "context" | "document";
  /** Document name, or question or context. */
  document: string;
  first_line: number;
  last_line: number;
  /** Local time as written, without a time zone. When it was sent, not when something happened. */
  sent: string | null;
  thread: string | null;
  flags: string[];
  text: string;
}

/** One frozen input file. */
export interface Document {
  name: string;
  source_kind: "question" | "context" | "document";
  bytes: number;
  sha256: string;
}

/** The frozen input, identical for every arm. */
export interface Case {
  question: string;
  context: string | null;
  /** Supplied documents only. */
  documents: Document[];
  entries: Entry[];
}

/** One benchmark output folder. */
export interface Source {
  index: number;
  /** Last part of the path only. */
  folder_name: string;
  plan_fingerprint: string | null;
  status: string | null;
  engine_version: string | null;
  mode: string | null;
  self_critique_rounds: number | null;
  started_utc: string | null;
  finished_utc: string | null;
  /** Bundle ids of the arms that came from this folder. */
  arms: string[];
  frozen_sha256: Record<string, string>;
  rubric_sha256: string | null;
  prompt_sha256: Record<string, string>;
}

/** Where the bundle comes from. */
export interface BundleInfo {
  /** Hash of the case and the arms. Does not change when an analysis or a reader report is added. */
  id: string;
  title: string;
  /** When the last included run finished, so that the same inputs give the same file. */
  created_utc: string;
  /** True only when the exporter was told so. False means private. */
  synthetic: boolean;
  /** The arm that references without an arm id mean. Null when no tribunal arm has a result. */
  primary_arm: string | null;
  /** The exporter. */
  generator: {
    name: string;
    version: string;
  };
  sources: Source[];
}

/** A sum over attempts. The provider may not have reported every attempt. */
export interface Total {
  sum: number | null;
  /** As in the run, for example '3 of 6 calls'. */
  from: string;
  /** Attempts that reported a value. */
  reported: number;
  /** All attempts. */
  of: number;
}

/** One model role of an arm. */
export interface Role {
  provider: string | null;
  requested_model: string | null;
  reported_models: string[];
  effort: string | null;
  usage: Record<string, number> | null;
}

/** One stored request. */
export interface RequestFile {
  name: string;
  bytes: number;
}

/** Why an arm failed. */
export interface ArmError {
  kind: string;
  message: string;
}

/** One way of putting the case to the models. */
export interface Arm {
  origin: "experiment";
  /** The run's arm id. A second arm of the same id from another folder gets .2, and so on. */
  id: string;
  /** The arm id as the run recorded it. */
  base_id: string;
  /** Index into bundle.sources. */
  source: number;
  kind: ArmKind;
  label: string;
  status: ArmStatus;
  error: ArmError | null;
  calls: number;
  attempts: number;
  rejected: number;
  failed: number;
  wall_seconds: number | null;
  call_seconds: number | null;
  input_tokens: Total;
  output_tokens: Total;
  cost_usd: Total;
  participants: string[];
  roles: Record<string, Role>;
  models_reported: string[];
  /** Largest stored request file. Includes the reply schema and JSON quoting. */
  largest_request_bytes: number | null;
  requests: RequestFile[];
  /** Final text of a single-model arm. */
  output_markdown: string | null;
  /** eval: the neutral copy. arm: the raw output, when there is no neutral copy. */
  output_source: "eval" | "arm" | null;
  tribunal: TribunalRun | null;
}

/** The synthesis answer. When none was given, `text` is null and `inconclusive_reason` says why. */
export interface Answer {
  origin: "experiment";
  text: string | null;
  inconclusive_reason: string | null;
  basis: Ref[];
  floor: Floor | null;
  floor_source: Ref | null;
  /** Standing serious challenges beneath the answer. */
  serious_challenges: Ref[];
  /** Numbers in the text that the run could not find in the input. */
  numbers_not_in_input: string[];
}

/** Outcome of the audit. */
export interface AuditSummary {
  /** False when the synthesizer's own provider and model checked its text. */
  independent: boolean;
  repaired: boolean;
  /** Ids of objections that stand, notes included. */
  standing: string[];
  faithful_reason: string | null;
}

/** One participant of a tribunal. */
export interface Participant {
  origin: "experiment";
  id: string;
  status: "complete" | "dropped";
  provider: string;
  requested_model: string | null;
  reported_models: string[];
  confidence: Confidence | null;
  initial_answer: string | null;
  final_answer: string | null;
  answer_basis: Ref[];
  inconclusive_reason: string | null;
  restated_question: string | null;
  ambiguities: string[];
  alternative_readings: string[];
  change_conditions: string[];
}

/** Everything a finding rests on, all the way down, as computed by the run. */
export interface Trace {
  statements: Ref[];
  ledger: Ref[];
  /** Challenges against anything in the trace. */
  challenges: Ref[];
  /** Those that are serious and stand. */
  serious_challenges: Ref[];
  other: Ref[];
}

/** One finding of the synthesis. */
export interface Finding {
  origin: "experiment";
  id: string;
  status: Status;
  epistemic_class: EpistemicClass;
  text: string;
  contested: boolean;
  dissent: string | null;
  derived_from: Ref[];
  quotes: Quote[];
  floor: Floor | null;
  floor_source: Ref | null;
  trace: Trace;
  /** Numbers in the text that the run could not find in the input. */
  numbers_not_in_input: string[];
}

/** One statement of a participant, in its final wording. */
export interface Statement {
  origin: "experiment";
  ref: Ref;
  participant: string;
  status: Status;
  epistemic_class: EpistemicClass;
  retracted: boolean;
  text: string;
  basis: Ref[];
  quotes: Quote[];
  /** Numbers in the text that the run could not find in the input. */
  numbers_not_in_input: string[];
}

/** One premise that a participant read in the input. */
export interface LedgerItem {
  origin: "experiment";
  ref: Ref;
  author: string;
  kind: LedgerKind;
  epistemic_class: EpistemicClass;
  text: string | null;
  quotes: Quote[];
}

/** One challenge. That it stands does not mean that it is right. */
export interface Challenge {
  origin: "experiment";
  ref: Ref;
  raised_by: string;
  target: Ref;
  issue: IssueType;
  severity: Severity;
  /** 0 is the first, blind reading. */
  round: number;
  text: string;
  quotes: Quote[];
  reply: string | null;
  reply_action: ReplyAction | null;
  resolution: Resolution;
  outcome: ChallengeOutcome;
  standing: boolean;
  /** Where the challenged claim lives on after it was conceded. */
  moved_to: Ref[];
  /**
   * Raised in a review against the raiser's own reading. Absent when the run did not record it:
   * then it is unknown.
   */
  self_directed?: boolean;
}

/** Wording and label of a statement. */
export interface ChangeValue {
  text: string;
  status: Status;
}

/**
 * What a rebuttal altered. Statements have text and status; answers and withdrawn challenges are
 * plain text.
 */
export interface Change {
  origin: "experiment";
  participant: string;
  ref: Ref;
  what: string;
  action: ChangeAction;
  concession: Concession;
  round: number;
  before: ChangeValue | string | null;
  after: ChangeValue | string | null;
}

/** Agreement that a participant stated outright. */
export interface Agreement {
  origin: "experiment";
  participant: string;
  round: number;
  target: Ref;
  state: AgreementState;
  text: string;
}

/** The synthesizer's reply. */
export interface ObjectionResponse {
  action: "accept" | "reject";
  text: string;
}

/** The auditor's second look. */
export interface ObjectionVerdict {
  verdict: "resolved" | "stands";
  text: string;
}

/** One objection of the auditor to the synthesis. */
export interface Objection {
  origin: "experiment";
  id: string;
  /** As recorded: a finding id, answer, step:N or synthesis. */
  target: string;
  /**
   * The target in the final synthesis. Null when the objection is about an earlier version in
   * which the target read differently or that no longer has it.
   */
  target_ref: Ref | null;
  /** The words objected to. */
  target_text: string | null;
  version: "first" | "repaired";
  issue: AuditIssue;
  severity: Severity;
  text: string;
  evidence: Ref[];
  response: ObjectionResponse | null;
  verdict: ObjectionVerdict | null;
  outcome: ObjectionOutcome;
  standing: boolean;
  contests_answer: boolean;
}

/** A suggestion of the synthesis. Referred to as NS1, NS2 and so on. */
export interface NextStep {
  origin: "experiment";
  text: string;
  basis: Ref[];
}

/** Something a participant thinks all readings share. */
export interface BlindSpot {
  origin: "experiment";
  participant: string;
  round: number;
  text: string;
}

/** A finding before the correction. */
export interface EarlierFinding {
  id: string;
  status: Status;
  text: string;
  contested: boolean;
  dissent: string | null;
}

/** The synthesis before it was corrected after the audit. Not a result. */
export interface EarlierSynthesis {
  origin: "experiment";
  answer: string | null;
  inconclusive_reason: string | null;
  findings: EarlierFinding[];
  next_steps: string[];
}

/**
 * A serious challenge from a rejected reply that the accepted reply left out. Nobody was asked to
 * answer it.
 */
export interface UnrepeatedChallenge {
  origin: "experiment";
  raised_by: string;
  round: number;
  target: string;
  issue: IssueType;
  severity: Severity;
  text: string;
}

/** A passage that participants classed differently. */
export interface ReadingConflict {
  origin: "experiment";
  passages: {
    source: string;
    line: number;
    text: string;
  }[];
  premises: {
    ref: Ref;
    kind: LedgerKind;
  }[];
}

/** A call that was lost. */
export interface RunFailure {
  stage: string | null;
  round: number | null;
  participant: string | null;
  kind: string | null;
  message: string;
  effect: string | null;
}

/** One tribunal call, all of its attempts together. */
export interface Call {
  name: string;
  role: CallRole;
  /** A participant id, synthesizer or auditor. */
  actor: string;
  /** Null for the synthesizer and the auditor. */
  participant: string | null;
  provider: string | null;
  requested_model: string | null;
  reported_model: string | null;
  round: number | null;
  attempts: number;
  outcome: string;
  seconds: number;
  /** Largest stored request of the call. */
  request_bytes: number | null;
}

/** A graph node. */
export interface Node {
  origin: "experiment";
  id: string;
  type: NodeType;
  /** Shortened text for display. */
  label: string;
  ref: Ref;
}

/** Null where it does not apply. */
export interface EdgeAttributes {
  outcome: ChallengeOutcome | null;
  standing: boolean | null;
  /** On cites: the quoted words also occur elsewhere. */
  ambiguous: boolean | null;
  agreement_state: AgreementState | null;
}

/** A recorded link. */
export interface Edge {
  id: string;
  source: string;
  target: string;
  relation: Relation;
  attributes: EdgeAttributes;
}

/** Nodes and recorded links of one run. Entries appear only when something quotes them. */
export interface Graph {
  nodes: Node[];
  edges: Edge[];
}

/** The result of one tribunal run. */
export interface TribunalRun {
  origin: "experiment";
  run_id: string;
  status: string;
  synthesis_status: SynthesisStatus;
  /** A call was lost for good. */
  degraded: boolean;
  rounds: number;
  answer: Answer;
  answer_contested: boolean;
  audit: AuditSummary;
  participants: Participant[];
  findings: Finding[];
  statements: Statement[];
  ledger: LedgerItem[];
  challenges: Challenge[];
  changes: Change[];
  agreements: Agreement[];
  objections: Objection[];
  /** Referred to as OQ1, OQ2 and so on. */
  open_questions: string[];
  /** Referred to as CC1, CC2 and so on. */
  change_conditions: string[];
  next_steps: NextStep[];
  blind_spots: BlindSpot[];
  earlier_synthesis: EarlierSynthesis | null;
  unrepeated_challenges: UnrepeatedChallenge[];
  reading_conflicts: ReadingConflict[];
  failures: RunFailure[];
  limitations: string[];
  calls: Call[];
  graph: Graph;
}

/** Judgment of an independent reviewer on one link. */
export interface Review {
  status: ReviewStatus;
  reviewer_model: string | null;
  note: string | null;
}

/** A link from a hypothesis to an item for or against it. Leave rejected links out of counts. */
export interface ReviewedLink {
  ref: Ref;
  note: string;
  review: Review;
}

/** Where the models differed. */
export interface Disagreement {
  refs: Ref[];
  note: string;
}

/** A candidate explanation written after the run. Not a finding. */
export interface Hypothesis {
  origin: "post_hoc_analysis";
  id: string;
  title: string;
  statement: string;
  epistemic_status: "supported_as_self_report" | "contested" | "unresolved" | "insufficient_evidence";
  supporting: ReviewedLink[];
  counter: ReviewedLink[];
  /** Ids of competing hypotheses. */
  alternatives: string[];
  model_disagreement: Disagreement[];
  unknowns: string[];
}

/** How hard an option is to undo. */
export interface Reversibility {
  level: "easily_reversible" | "partly_reversible" | "hard_to_reverse" | "unknown";
  basis: string;
}

/** One option. */
export interface DecisionOption {
  id: string;
  label: string;
  status_quo: boolean;
  information_gathering: boolean;
  description: string;
  requires: string[];
  constraints: string[];
  uncertainties: string[];
  opportunity_costs: string[];
  reversibility: Reversibility;
  failure_scenarios: string[];
  refs: Ref[];
}

/** An assumption or preference that the reader can switch. */
export interface Condition {
  id: string;
  label: string;
  default: boolean;
  refs: Ref[];
}

/** All of `all` are on and none of `none` is on. At least one list has an item. */
export interface RuleWhen {
  all: string[];
  none: string[];
}

/** If these conditions hold, these options are favoured. */
export interface DecisionRule {
  id: string;
  when: RuleWhen;
  favours: string[];
  rationale: string;
  refs: Ref[];
}

/** A sentence and what it rests on. */
export interface ReasonedText {
  text: string;
  refs: Ref[];
}

/** Something to do. */
export interface NextAction {
  text: string;
  by_when: string | null;
  reversible: boolean;
}

/** A conditional recommendation from a model. Not a finding. */
export interface Verdict {
  origin: "decision_recommendation";
  chosen_option: string;
  /** Ids of assumptions and preferences. */
  conditional_on: string[];
  statement: string;
  because: ReasonedText[];
  would_reverse_if: ReasonedText[];
  next_actions: NextAction[];
  confidence_note: string;
}

/** The verdict of one method. */
export interface SourcedVerdict {
  /** A decision_study arm id or the name of the method. */
  source: string;
  verdict: Verdict;
}

/** Qualitative decision logic. No probabilities, weights or scores. */
export interface Decision {
  origin: "decision_recommendation";
  question: string;
  kind: "qualitative";
  note: string;
  options: DecisionOption[];
  assumptions: Condition[];
  preferences: Condition[];
  rules: DecisionRule[];
  reversal_conditions: ReasonedText[];
  verdict: Verdict;
  verdicts_by_source: SourcedVerdict[];
}

/** Who wrote the analysis or the digest. */
export interface AnalysisProvenance {
  author_model: string;
  written_utc: string;
  inputs: string[];
  note: string;
}

/** Written by a model after the run, from the bundle alone. */
export interface Analysis {
  provenance: AnalysisProvenance;
  hypotheses: Hypothesis[];
  decision: Decision | null;
}

/** What every method of the study was given. */
export interface StudyInput {
  description: string;
  sha256: string;
}

/** A preference the person stated. */
export interface StatedPreference {
  /** Needed only when a verdict names it in conditional_on. */
  id: string | null;
  text: string;
  refs: Ref[];
}

/** An option of the study. */
export interface StudyOption {
  id: string;
  label: string;
}

/** An objection a method raised. */
export interface StudyObjection {
  text: string;
  /** Null: not judged. */
  decision_relevant: boolean | null;
  refs: Ref[];
}

/** One decision method. */
export interface StudyArm {
  origin: "decision_recommendation";
  id: "S1" | "S2" | "S3";
  label: string;
  method: "standalone" | "self_critique" | "chamber";
  models: string[];
  calls: number;
  wall_seconds: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  /** Null when the method gave none. */
  verdict: Verdict | null;
  objections_raised: StudyObjection[];
  transcript_ref: string | null;
}

/** One judgment on one criterion. Never added up. */
export interface StudyScore {
  arm: string;
  criterion: string;
  score: number;
  note: string | null;
}

/** Assessment of the study by a person or a model. */
export interface StudyAssessment {
  by: string;
  rubric: {
    criterion: string;
    definition: string;
  }[];
  scores: StudyScore[] | null;
  notes: string;
  /** True: the extra effort of more agents added nothing material. Null: not judged. */
  negative_result: boolean | null;
}

/** A separate downstream experiment on decision methods. Not a phase of the benchmark. */
export interface DecisionStudy {
  origin: "decision_recommendation";
  input: StudyInput;
  question: string;
  /** Null: the options of analysis.decision apply. */
  options: StudyOption[] | null;
  preferences_stated: StatedPreference[];
  arms: StudyArm[];
  assessment: StudyAssessment | null;
}

/** Whether an independent reviewer judged that the plain words say what the record says. */
export type DigestReviewStatus = "unreviewed" | "confirmed" | "disputed";

/** Fidelity review of one item of a digest. */
export interface DigestReview {
  status: DigestReviewStatus;
  reviewer_model: string | null;
  note: string | null;
}

/** What the investigation concluded. */
export interface DigestConclusion {
  origin: "post_hoc_analysis";
  /** One sentence. */
  headline: string;
  /** Two to four sentences. */
  body: string;
  refs: Ref[];
  review: DigestReview;
}

/** A plain passage and what it retells. */
export interface DigestText {
  origin: "post_hoc_analysis";
  text: string;
  refs: Ref[];
  review: DigestReview;
}

/** How well the conclusion is supported, in words tied to the record. Never a score. */
export interface DigestSupport {
  origin: "post_hoc_analysis";
  statement: string;
  refs: Ref[];
  review: DigestReview;
}

/** One or more findings of a run in plain words. */
export interface DigestFinding {
  origin: "post_hoc_analysis";
  title: string;
  text: string;
  /** Findings only. */
  finding_refs: Ref[];
  /**
   * The recorded status of the findings; of several, the weakest. Checked by the exporter. Whether
   * a finding is contested is read from the finding.
   */
  status_word: Status;
  review: DigestReview;
}

/** Something the investigation revealed beyond the obvious. */
export interface DigestInsight {
  origin: "post_hoc_analysis";
  title: string;
  text: string;
  refs: Ref[];
  review: DigestReview;
}

/** A recorded change in plain words. The recorded wording is in `changes` of the run. */
export interface DigestChange {
  origin: "post_hoc_analysis";
  title: string;
  /**
   * The `ref` of a recorded change, for example claude.S3. If that was changed in several rounds,
   * all of them are meant.
   */
  change_ref: Ref;
  plain_before: string;
  plain_after: string;
  /** The objection in plain words. */
  why: string;
  refs: Ref[];
  review: DigestReview;
}

/** One position in a disagreement. */
export interface DigestSide {
  who: string;
  position: string;
  refs: Ref[];
}

/** Where the participants or the auditor disagreed. */
export interface DigestDisagreement {
  origin: "post_hoc_analysis";
  topic: string;
  sides: DigestSide[];
  resolved: "yes" | "no" | "partly";
  how: string;
  refs: Ref[];
  review: DigestReview;
}

/**
 * Retells `analysis.decision.verdict`, and exists only when there is one. Its origin is that of
 * the retelling: the recommendation itself is a decision_recommendation and must be shown as one.
 */
export interface DigestRecommendation {
  origin: "post_hoc_analysis";
  /** Must be the option that the verdict chose. */
  chosen_option: string;
  headline: string;
  why: string[];
  conditions: string[];
  next_steps: string[];
  refs: Ref[];
  review: DigestReview;
}

/** What was run, and its limits. `refs` may be empty, because calls and arms have no reference. */
export interface DigestMethod {
  origin: "post_hoc_analysis";
  text: string;
  limits: string[];
  refs: Ref[];
  review: DigestReview;
}

/** Something the investigation left uncertain. */
export interface DigestUncertainty {
  origin: "post_hoc_analysis";
  text: string;
  /** Who or what could settle it, in plain words. Null unless the record says so. */
  who_could_answer: string | null;
  refs: Ref[];
  review: DigestReview;
}

/** What sort of statement the case turns on. */
export type DigestClaimKind = "prediction" | "assumption" | "report" | "interpretation" | "question";

/** A passage of the input about the claim. Nothing here says whether it speaks for or against it. */
export interface DigestPivotSource {
  /** Two or three words. */
  label: string;
  /** The id of an entry in `case.entries`. Nothing else. */
  quote_ref: Ref;
  /** Copied character for character from the text of that entry. Checked by the exporter. */
  quote: string;
}

/** Support that the record does not contain, for example the other person's own words. */
export interface DigestMissing {
  /** Two or three words. */
  label: string;
  note: string;
}

/** The statement the case turns on, passages about it, and what is missing. */
export interface DigestPivot {
  origin: "post_hoc_analysis";
  /** The statement in one short sentence. The exporter refuses more than 120 characters. */
  claim: string;
  claim_kind: DigestClaimKind;
  sources: DigestPivotSource[];
  /** Null when nothing that matters is missing. */
  missing: DigestMissing | null;
  refs: Ref[];
  review: DigestReview;
}

/**
 * The investigation in plain language, written by a model after the run from the bundle alone. It
 * retells and adds nothing.
 */
export interface Digest {
  origin: "post_hoc_analysis";
  provenance: AnalysisProvenance;
  lang: string;
  /** A short, human name for the investigation. */
  title: string;
  /** The question in one plain sentence. */
  question: string;
  conclusion: DigestConclusion;
  support: DigestSupport;
  /** For one figure at the top of the page. Null when the case turns on no single statement. */
  pivot: DigestPivot | null;
  uncertain: DigestUncertainty[];
  why_it_matters: DigestText;
  key_findings: DigestFinding[];
  revealed: DigestInsight[];
  changed: DigestChange[];
  disagreements: DigestDisagreement[];
  recommendation: DigestRecommendation | null;
  method: DigestMethod;
}

/** A prose report on this bundle. References are written [[ref]]. */
export interface ReaderReport {
  lang: string;
  edition: string;
  markdown: string;
  /** Null where the author did not say. */
  author: {
    model: string | null;
    written_utc: string | null;
  };
}
