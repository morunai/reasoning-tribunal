/**
 * What the Reader tells, computed only from what the run recorded. It works without a digest. Pure functions: no
 * score, no ranking of their own, nothing inferred from similar wording. A bare reference such as F3 belongs to the
 * run that was passed in; put the arm in front before resolving it in another one.
 */
import type {
  Agreement,
  Arm,
  ArmKind,
  ArmStatus,
  AuditIssue,
  Bundle,
  Challenge,
  ChallengeOutcome,
  Change,
  ChangeAction,
  ChangeValue,
  Concession,
  Digest,
  DigestReview,
  EpistemicClass,
  Finding,
  IssueType,
  Objection,
  ObjectionOutcome,
  Quote,
  Severity,
  Status,
  Total,
  TribunalRun,
} from "./bundle-types";
import { tribunalArms, type Resolved } from "./resolver";
import { armAnswer, outcomeCounts, revisedStanding } from "./selectors";

// ---------------------------------------------------------------- (a) key findings

export interface KeyFinding {
  ref: string;
  finding: Finding;
  text: string;
  /** The answer names this finding as its basis. */
  inBasis: boolean;
  status: Status;
  epistemicClass: EpistemicClass;
  contested: boolean;
  dissent: string | null;
  /** Challenges that still stand against the finding or anything it rests on. That one stands does not make it right. */
  standingChallenges: number;
  standingChallengeRefs: string[];
  /**
   * Those of them that dispute a premise in the input, such as what the person takes for granted. The finding often grew
   * out of the same doubt, so they are no objection to it.
   */
  premiseChallengeRefs: string[];
  /** Objections of the auditor to the present wording that still stand, remarks included. */
  standingObjectionRefs: string[];
}

/** Findings the answer rests on first, then the others; within both groups in the run's own order. */
export function keyFindings(run: TribunalRun): KeyFinding[] {
  const basis = new Set(run.answer.basis);
  const standing = new Set(run.challenges.filter((c) => c.standing).map((c) => c.ref));
  const premises = new Set(run.ledger.map((l) => l.ref));
  const onPremise = new Set(run.challenges.filter((c) => premises.has(c.target) || c.outcome === "not_put_to_a_participant").map((c) => c.ref));
  const items = run.findings.map((finding): KeyFinding => {
    const refs = finding.trace.challenges.filter((ref) => standing.has(ref));
    return {
      ref: finding.id,
      finding,
      text: finding.text,
      inBasis: basis.has(finding.id),
      status: finding.status,
      epistemicClass: finding.epistemic_class,
      contested: finding.contested,
      dissent: finding.dissent,
      standingChallenges: refs.length,
      standingChallengeRefs: refs,
      premiseChallengeRefs: refs.filter((ref) => onPremise.has(ref)),
      standingObjectionRefs: run.objections.filter((o) => o.standing && o.target_ref === finding.id).map((o) => o.id),
    };
  });
  return [...items.filter((f) => f.inBasis), ...items.filter((f) => !f.inBasis)];
}

// ---------------------------------------------------------------- (b) what changed after review

export interface DiffSegment {
  kind: "kept" | "removed" | "added";
  text: string;
}

interface Token {
  core: string;
  key: string;
  space: string;
}

/** Words with inner apostrophes, hyphens and decimal signs in one piece, or one other sign, each with the space after it. */
const TOKEN = /([\p{L}\p{M}\p{N}]+(?:['’.,-][\p{L}\p{M}\p{N}]+)*|[^\s\p{L}\p{M}\p{N}])(\s*)/gu;
const WORD = /[\p{L}\p{N}]/u;

const tokens = (text: string): Token[] => [...text.matchAll(TOKEN)].map(([, core = "", space = ""]) => ({ core, key: core.normalize("NFC"), space }));

/** Beyond this many comparisons the changed stretch is shown as one replacement. About 2,000 by 2,000 words. */
const LIMIT = 4_000_000;

/** Pairs of equal tokens, in order, that together are as many as possible. */
function matches(a: Token[], b: Token[]): [number, number][] {
  let start = 0;
  while (start < a.length && start < b.length && a[start]!.key === b[start]!.key) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end]!.key === b[b.length - 1 - end]!.key) end += 1;
  const [n, m] = [a.length - start - end, b.length - start - end];
  const middle: [number, number][] = [];
  if (n && m && n * m <= LIMIT) {
    const width = m + 1;
    const best = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        best[i * width + j] =
          a[start + i]!.key === b[start + j]!.key ? best[(i + 1) * width + j + 1]! + 1 : Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!);
      }
    }
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (a[start + i]!.key === b[start + j]!.key) middle.push([start + i++, start + j++]);
      else if (best[(i + 1) * width + j]! >= best[i * width + j + 1]!) i += 1;
      else j += 1;
    }
  }
  return [
    ...Array.from({ length: start }, (_, i): [number, number] => [i, i]),
    ...middle,
    ...Array.from({ length: end }, (_, i): [number, number] => [a.length - end + i, b.length - end + i]),
  ];
}

/** A single word or a comma that happens to be the same between two changes is no help to a reader. */
function withoutCrumbs(a: Token[], pairs: [number, number][], ends: [number, number]): [number, number][] {
  const runs: [number, number][][] = [];
  for (const pair of pairs) {
    const last = runs.at(-1)?.at(-1);
    if (last && last[0] + 1 === pair[0] && last[1] + 1 === pair[1]) runs.at(-1)!.push(pair);
    else runs.push([pair]);
  }
  return runs
    .filter((run) => {
      const [first, last] = [run[0]!, run.at(-1)!];
      const atEdge = (first[0] === 0 && first[1] === 0) || (last[0] === ends[0] - 1 && last[1] === ends[1] - 1);
      return atEdge || run.filter(([i]) => WORD.test(a[i]!.core)).length > 1;
    })
    .flat();
}

/**
 * Word by word from `before` to `after`. Kept and removed text together give `before` exactly, kept and added text
 * give `after` (two Unicode spellings of the same letters count as equal and are kept as in `after`). In one place
 * what was removed comes before what was added.
 */
export function diffWords(before: string, after: string): DiffSegment[] {
  const [a, b] = [tokens(before), tokens(after)];
  const segments: DiffSegment[] = [];
  const push = (kind: DiffSegment["kind"], text: string) => {
    if (!text) return;
    const last = segments.at(-1);
    if (last?.kind === kind) last.text += text;
    else segments.push({ kind, text });
  };
  // Space before the first word belongs to no token.
  let removed = /^\s*/.exec(before)![0];
  let added = /^\s*/.exec(after)![0];
  let [i, j] = [0, 0];
  const flush = () => {
    if (removed === added) push("kept", added);
    else {
      push("removed", removed);
      push("added", added);
    }
    removed = added = "";
  };
  for (const [x, y] of [...withoutCrumbs(a, matches(a, b), [a.length, b.length]), [a.length, b.length] as const]) {
    for (; i < x; i += 1) removed += a[i]!.core + a[i]!.space;
    for (; j < y; j += 1) added += b[j]!.core + b[j]!.space;
    flush();
    if (x === a.length || y === b.length) continue;
    push("kept", b[y]!.core);
    if (a[x]!.space === b[y]!.space) push("kept", b[y]!.space);
    else [removed, added] = [a[x]!.space, b[y]!.space];
    [i, j] = [x + 1, y + 1];
  }
  flush();
  return segments;
}

export interface WordDiff {
  segments: DiffSegment[];
  /** False: too little is left of the first text, or it is cut up too much. Show the two side by side. */
  inline: boolean;
  /** Whether marks help where the two stand side by side: they share a stretch of words, and not only here and there. */
  marked: boolean;
}

/** So many words in a row, and such a part of the text, make it the same text reworded and not another one. */
const [STRETCH, SHARE] = [5, 0.2];

/**
 * The difference, whether it reads well inside one text (half of the words are kept, with five or more words to each
 * change), and whether it is worth marking side by side.
 */
export function compareWording(before: string, after: string): WordDiff {
  const segments = diffWords(before, after);
  const size = (s: DiffSegment) => tokens(s.text).filter((t) => WORD.test(t.core)).length;
  const words = (kind: DiffSegment["kind"]) => segments.filter((s) => s.kind === kind).reduce((sum, s) => sum + size(s), 0);
  const kept = words("kept");
  /** The average length of the two texts. */
  const length = kept + (words("removed") + words("added")) / 2;
  const places = segments.filter((s, i) => s.kind !== "kept" && s.text.trim() && (i === 0 || segments[i - 1]!.kind === "kept")).length;
  const inline = length === 0 || (kept * 2 >= length && length >= places * 5);
  return { segments, inline, marked: inline || (kept >= length * SHARE && segments.some((s) => s.kind === "kept" && size(s) >= STRETCH)) };
}

export interface Wording {
  text: string;
  /** Null for answers, which have no label. */
  status: Status | null;
}

/** A challenge or an objection that a change answers, as far as the record links them. */
export type Motive =
  | {
      kind: "challenge";
      ref: string;
      /** A participant. */
      raisedBy: string;
      /** The participant challenged its own statement. */
      own: boolean;
      /** `target`: aimed at what was changed. `reply`: aimed at something else, and its reply names the change. `account`: only the later account joins the two. */
      link: "target" | "reply" | "account";
      text: string;
      issue: IssueType;
      severity: Severity;
      quotes: Quote[];
      reply: string | null;
      outcome: ChallengeOutcome;
      standing: boolean;
      /** Where the challenged claim lives on after it was conceded. */
      movedTo: string[];
    }
  | {
      kind: "objection";
      ref: string;
      /** `target`: aimed at the answer. `reply`: aimed at something else, and its accepted reply names the answer. */
      link: "target" | "reply";
      raisedBy: "auditor";
      own: false;
      text: string;
      issue: AuditIssue;
      severity: Severity;
      /** Objections cite objects of the run, not passages. */
      quotes: [];
      evidence: string[];
      reply: string | null;
      outcome: ObjectionOutcome;
      standing: boolean;
    };

export interface ReviewChange {
  /** Unique within the run: `claude.S3@1`. */
  id: string;
  /** What was changed. `claude.S3`, `claude.answer`, or `answer` for the synthesis. */
  ref: string;
  object: "statement" | "participant_answer" | "answer";
  /** A participant, or the synthesizer for a correction after the audit. */
  by: { kind: "participant"; id: string } | { kind: "synthesizer" };
  /** Null for a correction after the audit. */
  round: number | null;
  action: ChangeAction;
  /** What kind of change the run computed. Null for a correction after the audit. */
  concession: Concession | null;
  before: Wording;
  after: Wording;
  /** False when only the label or the cited sources changed. */
  reworded: boolean;
  statusChanged: boolean;
  diff: WordDiff;
  /** Empty when the record links the change to nothing. Then say so and give no reason. */
  motives: Motive[];
  /** Passages quoted by the challenges, each once. */
  quotes: Quote[];
  /** Whether any of the motives still stands. Null when there is none. */
  stillStands: boolean | null;
}

const wording = (value: ChangeValue | string): Wording => (typeof value === "string" ? { text: value, status: null } : { text: value.text, status: value.status });

/**
 * Challenges that a change answers. The record links the two by target and round, and the reply says whether the
 * target was changed: a challenge that was defended in the same round did not cause the change.
 */
export const challengesAnswered = (run: TribunalRun, change: Change): Challenge[] =>
  run.challenges.filter((c) => c.target === change.ref && c.round === change.round && (c.reply_action === "revise" || c.reply_action === "retract"));

/** Challenges aimed at something else of the same participant whose recorded reply names this statement as changed: "I have revised S5". */
export const challengesNaming = (run: TribunalRun, change: Change): Challenge[] => {
  const name = change.ref.slice(change.ref.lastIndexOf(".") + 1);
  // Only a number names a statement; "answer" is an ordinary word.
  if (!/^[A-Z]+\d+$/.test(name)) return [];
  const named = new RegExp(`(?<![\\w.])(?:${change.participant}\\.)?${name}(?!\\w)`);
  return run.challenges.filter(
    (c) => c.target !== change.ref && c.target.startsWith(`${change.participant}.`) && c.round === change.round && (c.reply_action === "revise" || c.reply_action === "retract") && c.reply !== null && named.test(c.reply),
  );
};

/** Every challenge that the record joins to a change, those aimed at it first. */
export const motivesOf = (run: TribunalRun, change: Change): Motive[] => [
  ...challengesAnswered(run, change).map((c) => challengeMotive(c, change.participant)),
  ...challengesNaming(run, change).map((c) => challengeMotive(c, change.participant, "reply")),
];

export const challengeMotive = (c: Challenge, by: string, link: "target" | "reply" | "account" = "target"): Motive => ({
  kind: "challenge",
  link,
  ref: c.ref,
  raisedBy: c.raised_by,
  own: c.raised_by === by,
  text: c.text,
  issue: c.issue,
  severity: c.severity,
  quotes: c.quotes,
  reply: c.reply,
  outcome: c.outcome,
  standing: c.standing,
  movedTo: c.moved_to,
});

const objectionMotive = (o: Objection): Motive => ({
  kind: "objection",
  link: o.target === "answer" ? "target" : "reply",
  ref: o.id,
  raisedBy: "auditor",
  own: false,
  text: o.text,
  issue: o.issue,
  severity: o.severity,
  quotes: [],
  evidence: o.evidence,
  reply: o.response?.text ?? null,
  outcome: o.outcome,
  standing: o.standing,
});

const quoteKey = (q: Quote) => JSON.stringify([q.source, q.first_line, q.last_line, q.text]);

/**
 * Recorded changes with a wording before and after, in the run's order. The corrected answer of the synthesis comes
 * last. Corrected findings are left out: they are numbered afresh, so the record does not say which became which.
 * Withdrawals have no wording after; see `disagreements`.
 */
export function reviewChanges(run: TribunalRun): ReviewChange[] {
  const item = (
    what: Pick<ReviewChange, "id" | "ref" | "object" | "by" | "round" | "action" | "concession">,
    before: Wording,
    after: Wording,
    motives: Motive[],
  ): ReviewChange => ({
    ...what,
    before,
    after,
    reworded: before.text !== after.text,
    statusChanged: before.status !== after.status,
    diff: compareWording(before.text, after.text),
    motives,
    quotes: [...new Map(motives.flatMap((m) => m.quotes).map((q) => [quoteKey(q), q])).values()],
    stillStands: motives.length ? motives.some((m) => m.standing) : null,
  });
  const items = run.changes.flatMap((change) => {
    if (change.before === null || change.after === null) return [];
    return [
      item(
        {
          id: `${change.ref}@${change.round}`,
          ref: change.ref,
          object: change.what === "answer" ? "participant_answer" : "statement",
          by: { kind: "participant", id: change.participant },
          round: change.round,
          action: change.action,
          concession: change.concession,
        },
        wording(change.before),
        wording(change.after),
        motivesOf(run, change),
      ),
    ];
  });
  const [before, after] = [run.earlier_synthesis?.answer, run.answer.text];
  if (before && after && before !== after) {
    // Those aimed at the answer, and those whose reply says that it was changed. Any other may have led to this too, but
    // the record does not say so.
    const accepted = run.objections.filter((o) => o.version === "first" && o.response?.action === "accept" && (o.target === "answer" || /\bthe answer\b/i.test(o.response.text)));
    items.push(
      item(
        { id: "answer@audit", ref: "answer", object: "answer", by: { kind: "synthesizer" }, round: null, action: "revised", concession: null },
        wording(before),
        wording(after),
        accepted.map(objectionMotive),
      ),
    );
  }
  return items;
}

export interface AfterAudit {
  /** The final answer has a new wording. */
  answer: boolean;
  /** Findings whose words the first version did not have. Which earlier finding each replaced is not recorded. */
  reworded: Finding[];
  /** The same words as before, and marked as contested only since the audit. */
  contested: Finding[];
  /** The same words as before, with another dissent. */
  dissent: Finding[];
  /** Suggested steps with words that the first version did not have. */
  steps: { ref: string; text: string }[];
}

/** What the corrected synthesis has that the first one had not. Null when it was never corrected or nothing differs. */
export function afterAudit(run: TribunalRun): AfterAudit | null {
  const first = run.earlier_synthesis;
  if (!first) return null;
  const earlier = (finding: Finding) => first.findings.find((f) => f.id === finding.id && f.text === finding.text) ?? first.findings.find((f) => f.text === finding.text);
  const result: AfterAudit = { answer: Boolean(first.answer && run.answer.text && first.answer !== run.answer.text), reworded: [], contested: [], dissent: [], steps: [] };
  for (const finding of run.findings) {
    const before = earlier(finding);
    if (!before) result.reworded.push(finding);
    else if (finding.contested && !before.contested) result.contested.push(finding);
    else if (finding.dissent !== before.dissent) result.dissent.push(finding);
  }
  result.steps = run.next_steps.flatMap(({ text }, i) => (first.next_steps.includes(text) ? [] : [{ ref: `NS${i + 1}`, text }]));
  return result.answer || result.reworded.length || result.contested.length || result.dissent.length || result.steps.length ? result : null;
}

// ---------------------------------------------------------------- (c) disagreement and agreement

interface Owned {
  owner: string;
  about: "statement" | "answer" | "premise" | "challenge";
  text: string;
}

/** Who wrote what can be challenged or agreed with. The framing of the question belongs to nobody. */
function owned(run: TribunalRun): Map<string, Owned> {
  const map = new Map<string, Owned>();
  for (const s of run.statements) map.set(s.ref, { owner: s.participant, about: "statement", text: s.text });
  for (const l of run.ledger) map.set(l.ref, { owner: l.author, about: "premise", text: l.text ?? l.quotes[0]?.text ?? "" });
  for (const c of run.challenges) map.set(c.ref, { owner: c.raised_by, about: "challenge", text: c.text });
  for (const p of run.participants) map.set(`${p.id}.answer`, { owner: p.id, about: "answer", text: p.final_answer || p.inconclusive_reason || "" });
  return map;
}

export interface ParticipantDispute {
  ref: string;
  raisedBy: string;
  against: string;
  /** `premise`: how the other participant read the input. It is the person's, so nobody was asked to reply. */
  about: Owned["about"];
  target: string;
  /** The target as it reads now. For the wording that was challenged see `changes`. */
  targetText: string;
  text: string;
  outcome: ChallengeOutcome;
  /** It still stands. That does not mean that it is right. */
  standing: boolean;
  reply: string | null;
  challenge: Challenge;
  /** What was changed or taken back in reply. */
  changes: Change[];
}

export interface FindingDispute {
  ref: string;
  text: string;
  contested: boolean;
  /** Null: marked as contested, but the synthesis does not say how. */
  dissent: string | null;
  finding: Finding;
}

export interface AuditDispute {
  ref: string;
  target: string;
  /** Null when the words objected to are gone; `targetText` still has them. */
  targetRef: string | null;
  targetText: string | null;
  text: string;
  outcome: ObjectionOutcome;
  /** What the synthesizer did. Null: it was not asked or did not reply. */
  response: "accept" | "reject" | null;
  standing: boolean;
  contestsAnswer: boolean;
  objection: Objection;
}

export interface Disagreements {
  /** One participant against another. */
  betweenParticipants: ParticipantDispute[];
  /** Findings with a dissent, or marked as contested. */
  findings: FindingDispute[];
  /** The auditor against the synthesis. */
  audit: AuditDispute[];
  /** Challenges that are no disagreement between participants. With `betweenParticipants` they are all there are. */
  elsewhere: {
    /** A participant against its own statement or answer. */
    own: Challenge[];
    /** Against a premise the participant itself read in the input, or against the way the question is posed. */
    input: Challenge[];
  };
}

/** Nothing here says which side has the better support, because the run records no such thing. */
export function disagreements(run: TribunalRun): Disagreements {
  const owners = owned(run);
  const result: Disagreements = { betweenParticipants: [], findings: [], audit: [], elsewhere: { own: [], input: [] } };
  for (const challenge of run.challenges) {
    const target = owners.get(challenge.target);
    if (target && target.owner !== challenge.raised_by) {
      result.betweenParticipants.push({
        ref: challenge.ref,
        raisedBy: challenge.raised_by,
        against: target.owner,
        about: target.about,
        target: challenge.target,
        targetText: target.text,
        text: challenge.text,
        outcome: challenge.outcome,
        standing: challenge.standing,
        reply: challenge.reply,
        challenge,
        changes: run.changes.filter((change) => challengesAnswered(run, change).includes(challenge)),
      });
    } else result.elsewhere[target && target.about !== "premise" ? "own" : "input"].push(challenge);
  }
  result.findings = run.findings
    .filter((f) => f.dissent || f.contested)
    .map((finding) => ({ ref: finding.id, text: finding.text, contested: finding.contested, dissent: finding.dissent, finding }));
  result.audit = run.objections.map((objection) => ({
    ref: objection.id,
    target: objection.target,
    targetRef: objection.target_ref,
    targetText: objection.target_text,
    text: objection.text,
    outcome: objection.outcome,
    response: objection.response?.action ?? null,
    standing: objection.standing,
    contestsAnswer: objection.contests_answer,
    objection,
  }));
  return result;
}

export interface StatedAgreement {
  participant: string;
  /** Null when the target belongs to nobody, such as the framing of the question. */
  with: string | null;
  target: string;
  /** The target as it reads now, which is what was agreed with only when `current` is true. */
  targetText: string;
  text: string;
  /** False: the target was reworded, taken back or challenged later. */
  current: boolean;
  agreement: Agreement;
}

export interface UndisputedFinding {
  ref: string;
  text: string;
  status: Status;
  /** Whose statements or premises the finding names as its source. With one name nobody else has agreed. */
  sources: string[];
  finding: Finding;
}

export interface Agreements {
  /** Said outright by a participant. */
  stated: StatedAgreement[];
  /** No dissent, not contested, and no challenge or objection stands. That is not the same as agreement. */
  undisputed: UndisputedFinding[];
}

export function agreements(run: TribunalRun): Agreements {
  const owners = owned(run);
  return {
    stated: run.agreements.map((agreement) => ({
      participant: agreement.participant,
      with: owners.get(agreement.target)?.owner ?? null,
      target: agreement.target,
      targetText: owners.get(agreement.target)?.text ?? "",
      text: agreement.text,
      current: agreement.state === "current",
      agreement,
    })),
    undisputed: keyFindings(run)
      .filter((f) => !f.dissent && !f.contested && !f.standingChallenges && !f.standingObjectionRefs.length)
      .map(({ finding }) => ({
        ref: finding.id,
        text: finding.text,
        status: finding.status,
        sources: [...new Set(finding.derived_from.flatMap((ref) => owners.get(ref)?.owner ?? []))],
        finding,
      })),
  };
}

// ---------------------------------------------------------------- (d) uncertainty

export interface NamedText {
  ref: string;
  text: string;
}

export interface Uncertainty {
  openQuestions: NamedText[];
  /** What would change the answer. */
  changeConditions: NamedText[];
  /** Findings that the input does not settle. */
  unresolved: Finding[];
  /** Findings marked as contested. One that is also unresolved is in both lists. */
  contested: Finding[];
  standingObjections: Objection[];
  answer: {
    /** The audit contests the answer itself. */
    contested: boolean;
    /** Why there is no answer. Null when there is one. */
    inconclusiveReason: string | null;
    /** Serious challenges beneath the answer that still stand. */
    standingChallenges: string[];
  };
}

const named = (texts: string[], prefix: string): NamedText[] => texts.map((text, i) => ({ ref: `${prefix}${i + 1}`, text }));

export function uncertainty(run: TribunalRun): Uncertainty {
  return {
    openQuestions: named(run.open_questions, "OQ"),
    changeConditions: named(run.change_conditions, "CC"),
    unresolved: run.findings.filter((f) => f.epistemic_class === "unresolved"),
    contested: run.findings.filter((f) => f.contested),
    standingObjections: run.objections.filter((o) => o.standing),
    answer: {
      contested: run.answer_contested,
      inconclusiveReason: run.answer.text ? null : run.answer.inconclusive_reason,
      standingChallenges: run.answer.serious_challenges,
    },
  };
}

// ---------------------------------------------------------------- (e) effort

interface ArmName {
  arm: string;
  label: string;
  kind: ArmKind;
}

export interface MeasuredEffort extends ArmName {
  status: ArmStatus;
  calls: number;
  attempts: number;
  rejected: number;
  failed: number;
  wallSeconds: number | null;
  /** `sum` is null when nobody reported any, and covers `reported` of `of` attempts. */
  inputTokens: Total;
  outputTokens: Total;
  costUsd: Total;
}

export interface RecordedProcedure extends ArmName {
  findings: number;
  challenges: number;
  challengesByOutcome: Record<ChallengeOutcome, number>;
  challengesStanding: number;
  /** Also counted under answered by a revision: nobody checked the new wording. */
  revisedStanding: number;
  changes: number;
  changesByAction: Record<ChangeAction, number>;
  objections: number;
  objectionsStanding: number;
}

export interface EffortComparison {
  /** Every arm, failed ones too, in the bundle's order. */
  measured: MeasuredEffort[];
  /** Arms with a tribunal result, in the bundle's order. More of anything here is not better. */
  recorded: RecordedProcedure[];
}

/** Two groups that must stay apart: there is no figure that combines them. */
export function effortComparison(bundle: Bundle): EffortComparison {
  const name = ({ id, label, kind }: Arm): ArmName => ({ arm: id, label, kind });
  return {
    measured: bundle.arms.map((arm) => ({
      ...name(arm),
      status: arm.status,
      calls: arm.calls,
      attempts: arm.attempts,
      rejected: arm.rejected,
      failed: arm.failed,
      wallSeconds: arm.wall_seconds,
      inputTokens: arm.input_tokens,
      outputTokens: arm.output_tokens,
      costUsd: arm.cost_usd,
    })),
    recorded: bundle.arms.flatMap((arm) => {
      const run = arm.tribunal;
      if (!run) return [];
      const changesByAction = { revised: 0, retracted: 0, withdrawn: 0 };
      for (const change of run.changes) changesByAction[change.action] += 1;
      return [
        {
          ...name(arm),
          findings: run.findings.length,
          challenges: run.challenges.length,
          challengesByOutcome: outcomeCounts(run.challenges),
          challengesStanding: run.challenges.filter((c) => c.standing).length,
          revisedStanding: revisedStanding(run),
          changes: run.changes.length,
          changesByAction,
          objections: run.objections.length,
          objectionsStanding: run.objections.filter((o) => o.standing).length,
        },
      ];
    }),
  };
}

// ---------------------------------------------------------------- (f) outline

export const READER_PARTS = ["summary", "changes", "findings", "revealed", "disagreements", "interpretations", "uncertainty", "recommendation", "method"] as const;
export type ReaderPartId = (typeof READER_PARTS)[number];
/** Where the material of a part comes from: the digest, the analysis written after the run, or the run itself. */
export type ReaderSource = "digest" | "analysis" | "run";

export interface ReaderPart {
  id: ReaderPartId;
  present: boolean;
  /** Plainest first. Empty when the part is absent. */
  sources: ReaderSource[];
}

export interface ReaderOutline {
  /** All nine, in reading order. */
  parts: ReaderPart[];
  /** The arm whose run the Reader tells. Null when no tribunal arm has a result. */
  arm: string | null;
  hasDigest: boolean;
  hasHypotheses: boolean;
  hasDecision: boolean;
  /** Verdicts of several methods side by side. Alone it is no recommendation. */
  hasDecisionStudy: boolean;
  hasReaderReports: boolean;
}

/** The digest in this language, otherwise the first one. Check its `lang`: it need not be the one asked for. */
export function digestFor(bundle: Bundle, lang?: string): Digest | null {
  const digests = bundle.digests ?? [];
  return digests.find((digest) => digest.lang.toLowerCase() === lang?.toLowerCase()) ?? digests[0] ?? null;
}

/** `lang` chooses the digest, as in `digestFor`. */
export function readerOutline(bundle: Bundle, lang?: string): ReaderOutline {
  const digest = digestFor(bundle, lang);
  const { analysis } = bundle;
  const primary = tribunalArms(bundle)[0] ?? null;
  const run = primary?.tribunal ?? null;
  const disputes = run && disagreements(run);
  const agreed = run && agreements(run);
  const open = run && uncertainty(run);
  const some = (...lists: (readonly unknown[] | null | undefined)[]) => lists.some((list) => list?.length);
  const material: Record<ReaderPartId, Partial<Record<ReaderSource, unknown>>> = {
    summary: { digest, run: bundle.arms.some((arm) => armAnswer(arm).text) || run?.answer.inconclusive_reason },
    findings: { digest: some(digest?.key_findings), run: some(run?.findings) },
    // Without a digest: points that the participants say all of them had missed.
    revealed: { digest: some(digest?.revealed), run: some(run?.blind_spots) },
    disagreements: {
      digest: some(digest?.disagreements),
      run: some(disputes?.betweenParticipants, disputes?.findings, disputes?.audit, agreed?.stated),
    },
    changes: { digest: some(digest?.changed), run: run && some(reviewChanges(run)) },
    interpretations: { analysis: some(analysis?.hypotheses), run: run?.participants.some((p) => p.alternative_readings.length) },
    uncertainty: {
      digest: some(digest?.uncertain),
      run: some(open?.openQuestions, open?.changeConditions, open?.unresolved, open?.contested, open?.standingObjections),
    },
    // A digest can only retell the decision.
    recommendation: { digest: analysis?.decision && digest?.recommendation, analysis: analysis?.decision },
    method: { digest, run: true },
  };
  return {
    parts: READER_PARTS.map((id) => {
      const sources = (["digest", "analysis", "run"] as const).filter((source) => material[id][source]);
      return { id, present: sources.length > 0, sources };
    }),
    arm: primary?.id ?? null,
    hasDigest: digest !== null,
    hasHypotheses: Boolean(analysis?.hypotheses.length),
    hasDecision: Boolean(analysis?.decision),
    hasDecisionStudy: bundle.decision_study !== null,
    hasReaderReports: bundle.reader_reports.length > 0,
  };
}

// ---------------------------------------------------------------- (g) what a second model made of the digest

export interface DigestCheck {
  /** Items that a second model looked at, whatever it found. */
  checked: number;
  disputed: number;
  total: number;
  /** Everything that nobody checked, in reading order: single statements by name, lists by how much of them. */
  unchecked: string[];
}

/** Every item of a digest that can have a review, counted. A note or a name without the status `confirmed` or `disputed` is no check. */
export function digestCheck(digest: Digest): DigestCheck {
  type Item = { review: DigestReview };
  const one = (name: string, item: Item | null) => ({ items: item ? [item] : [], missing: () => name });
  /** `whole`: when nobody checked any of them. */
  const many = (items: readonly Item[], whole: string, noun: string, nouns: string) => ({
    items,
    missing: (open: number) => (open === items.length ? whole : `${open} of the ${items.length} ${items.length === 1 ? noun : nouns}`),
  });
  const parts = [
    one("the conclusion", digest.conclusion),
    one("the claim it turns on", digest.pivot),
    one("the statement on its support", digest.support),
    one("why it matters", digest.why_it_matters),
    many(digest.changed, "the retold changes", "retold change", "retold changes"),
    many(digest.key_findings, "the key findings", "key finding", "key findings"),
    many(digest.revealed, "everything under What it revealed", "point under What it revealed", "points under What it revealed"),
    many(digest.disagreements, "the disagreements", "disagreement", "disagreements"),
    many(digest.uncertain, "the open questions", "open question", "open questions"),
    one("the recommendation", digest.recommendation),
    one("how it was done", digest.method),
  ];
  const items = parts.flatMap((part) => part.items);
  const count = (all: readonly Item[], status: DigestReview["status"]) => all.filter((item) => item.review.status === status).length;
  return {
    checked: items.length - count(items, "unreviewed"),
    disputed: count(items, "disputed"),
    total: items.length,
    unchecked: parts.flatMap((part) => {
      const open = count(part.items, "unreviewed");
      return open ? [part.missing(open)] : [];
    }),
  };
}

// ---------------------------------------------------------------- (h) citations

/** What one marker stands for: the same sources, the same key. */
export const citeKey = (found: readonly Resolved[]) => [...new Set(found.map((target) => target.id))].sort().join(" ");

export interface CiteNumbers {
  /** From 1. Undefined until the marker has been met on the page. */
  get(key: string): number | undefined;
  /** Gives the next numbers to those that have none, in this order. A number never changes. */
  add(keys: readonly string[]): void;
  subscribe(notify: () => void): () => void;
}

/** The numbers of one page. `CitationNumbers` in src/components/shared/citation.tsx hands them out in reading order. */
export function createNumbers(): CiteNumbers {
  const known = new Map<string, number>();
  const listeners = new Set<() => void>();
  return {
    get: (key) => known.get(key),
    add(keys) {
      const before = known.size;
      for (const key of keys) if (!known.has(key)) known.set(key, known.size + 1);
      if (known.size > before) for (const notify of listeners) notify();
    },
    subscribe(notify) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
}
