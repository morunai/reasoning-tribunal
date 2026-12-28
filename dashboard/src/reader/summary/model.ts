/** What the first screen counts and picks. Pure functions of the bundle: every number is a count of recorded things. */
import type { Arm, ArmKind, Bundle, ChallengeOutcome, Digest, DigestClaimKind, Entry, EpistemicClass, Finding, Status, TribunalRun } from "@/lib/bundle-types";
import { duration, integer } from "@/lib/format";
import { reviewChanges, type DiffSegment, type KeyFinding, type ReviewChange } from "@/lib/narrative";
import { splitLead } from "@/components/shared/long-text";
import { participantName } from "@/components/shared/participant";
import type { UnitGroup } from "@/components/shared/charts";

// ---------------------------------------------------------------- What the findings rest on

const RESTS_ON: { name: string; fill: UnitGroup["fill"]; classes: EpistemicClass[] }[] = [
  { name: "quoted from a document", fill: "solid", classes: ["direct_evidence"] },
  { name: "the person's own account", fill: "half", classes: ["self_report"] },
  { name: "reasoned by the models", fill: "soft", classes: ["inference"] },
  { name: "open or a judgement", fill: "dashed", classes: ["hypothesis", "normative", "unresolved"] },
];

/** One unit per finding. The groups together are all findings. */
export const supportGroups = (findings: readonly Finding[]): UnitGroup[] =>
  RESTS_ON.map(({ name, fill, classes }) => ({ name, fill, count: findings.filter((f) => classes.includes(f.epistemic_class)).length }));

/** One plain sentence for a bundle without a digest. A count, and nothing concluded from it. */
export function supportSentence(findings: readonly Finding[]): string {
  const [all, quoted] = [findings.length, supportGroups(findings)[0]!.count];
  if (all === 0) return "The run recorded no findings.";
  if (all === 1) return quoted ? "The one finding is quoted from a document." : "The one finding is not quoted from a document.";
  if (quoted === 0) return `None of the ${all} findings is quoted from a document.`;
  return `${quoted} of ${all} findings ${quoted === 1 ? "is" : "are"} quoted from a document.`;
}

/** The recorded status of a finding as the class whose plain words the Reader uses. */
export const CLASS_OF: Record<Status, EpistemicClass> = {
  documented: "direct_evidence",
  user_reported: "self_report",
  inference: "inference",
  speculation: "hypothesis",
  value_judgment: "normative",
  unresolved: "unresolved",
};

export const CLAIM_KIND: Record<DigestClaimKind, string> = {
  prediction: "A prediction",
  assumption: "An assumption",
  report: "A report",
  interpretation: "An interpretation",
  question: "An open question",
};

// ---------------------------------------------------------------- What became of the challenges

const kept: ChallengeOutcome[] = ["defended", "qualified", "reinstated"];
const taken: ChallengeOutcome[] = ["answered_by_withdrawal", "challenge_withdrawn"];

/** Every recorded challenge once. A rewrite that nobody looked at again is kept apart from one that settled the point. */
export function challengeGroups(run: TribunalRun): UnitGroup[] {
  const count = (test: (outcome: ChallengeOutcome, standing: boolean) => boolean) => run.challenges.filter((c) => test(c.outcome, c.standing)).length;
  return [
    { name: "settled by a rewrite", fill: "solid", count: count((o, standing) => o === "answered_by_revision" && !standing) },
    { name: "rewritten, not checked again", fill: "marked", count: count((o, standing) => o === "answered_by_revision" && standing) },
    { name: "ended with one side taking its words back", fill: "soft", count: count((o) => taken.includes(o)) },
    { name: "met by keeping the wording", fill: "half", count: count((o) => kept.includes(o)) },
    { name: "put to a model, no reply", fill: "dashed", count: count((o) => o === "unanswered") },
    { name: "about the question or a premise, put to no model", fill: "open", count: count((o) => o === "not_put_to_a_participant") },
  ];
}

// ---------------------------------------------------------------- What it cost

const WAY: Record<ArmKind, string> = {
  single: "One call",
  self_critique: "Self-review",
  tribunal_no_review: "No review",
  tribunal: "With review",
};

export interface CostRow {
  arm: string;
  name: string;
  seconds: number | null;
  /** Written by the models. Null when nobody reported any. */
  tokens: number | null;
}

/** `claude:fable` is the participant claude. */
const several = (names: string[]) => names.map((name) => participantName(name.split(":")[0]!)).join(" + ");

/** Arms of one kind are told apart by who took part or, if that is no difference either, by their id in the bundle. */
export function costRows(bundle: Bundle): CostRow[] {
  const suffix = (arm: Arm): string => {
    const same = bundle.arms.filter((a) => a.kind === arm.kind);
    if (same.length < 2) return "";
    const who = same.map((a) => several(a.participants));
    return `, ${who.every(Boolean) && new Set(who).size === same.length ? several(arm.participants) : arm.id}`;
  };
  return bundle.arms.map((arm) => ({ arm: arm.id, name: WAY[arm.kind] + suffix(arm), seconds: arm.wall_seconds, tokens: arm.output_tokens.sum }));
}

/** 375.8 becomes 6:16. For a column; in a sentence use `duration`. */
export function clock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export const costWords = ({ seconds, tokens }: CostRow) =>
  `${seconds === null ? "time not reported" : duration(seconds)}, ${tokens === null ? "tokens not reported" : `${integer(tokens)} tokens written`}`;

// ---------------------------------------------------------------- The answer without a digest

export interface AnswerText {
  headline: string;
  /** Up to three whole sentences. */
  lead: string | null;
  /** There is more than headline and lead. */
  more: boolean;
}

/** The first paragraph of prose in a Markdown answer, without the signs of its markup. */
function prose(markdown: string): string {
  const paragraphs = markdown.split(/\n\s*\n/).filter((p) => p.trim() && !/^\s*(?:#|[-*+>|]\s|\d+[.)]\s|```|---)/.test(p));
  return (paragraphs.length ? paragraphs.join("\n\n") : markdown.replace(/^\s*#+\s*/gm, "")).replace(/\*\*|__|`/g, "").trim();
}

/** The first sentence is the headline, the next ones the body. Nothing is reworded and no sentence is cut. */
export function answerText(text: string, markdown = false): AnswerText {
  const plain = markdown ? prose(text) : text.trim();
  const [headline, after] = splitLead(plain);
  let rest = after?.trim() || null;
  const lead: string[] = [];
  while (rest && lead.length < 3 && lead.join(" ").length < 180) {
    const [sentence, next] = splitLead(rest);
    if (lead.length && lead.join(" ").length + sentence.length > 340) break;
    lead.push(sentence.replace(/\s*\n\s*/g, " "));
    rest = next?.trim() || null;
  }
  return { headline, lead: lead.join(" ") || null, more: rest !== null || (markdown && plain !== text.trim()) };
}

export interface AnswerPassage {
  /** The entry, which the evidence panel can open. */
  entry: Entry;
  quote: string;
}

/**
 * Passages for the figure: the first quotation of each finding the answer names as its basis, in the answer's own order,
 * and no passage twice. Only words that were located in the input.
 */
export function answerPassages(run: TribunalRun, entries: readonly Entry[], limit = 3): AnswerPassage[] {
  const passages: AnswerPassage[] = [];
  for (const ref of run.answer.basis) {
    if (passages.length === limit) break;
    const quotes = run.findings.find((f) => f.id === ref)?.quotes ?? [];
    for (const quote of quotes) {
      const entry = quote.found && !quote.ambiguous ? entries.find((e) => e.id === quote.entry_ids[0]) : undefined;
      if (!entry || passages.some((p) => p.entry.id === entry.id)) continue;
      passages.push({ entry, quote: quote.text });
      break;
    }
  }
  return passages;
}

// ---------------------------------------------------------------- The one change shown first

/** Without the arm in front: `D:claude.S3` becomes `claude.S3`. */
const bare = (ref: string) => ref.slice(ref.indexOf(":") + 1);

export interface ChangePreview {
  /** Texts that review had reworded, in the whole run. */
  count: number;
  told: Digest["changed"][number] | null;
  change: ReviewChange | null;
}

/** The first change of the digest with its record; without a digest the shortest recorded rewrite that reads well as a comparison. */
export function changePreview(run: TribunalRun, digest: Digest | null): ChangePreview | null {
  const reworded = reviewChanges(run).filter((c) => c.reworded);
  const told = digest?.changed[0] ?? null;
  if (told) return { count: reworded.length, told, change: reworded.findLast((c) => c.ref === bare(told.change_ref)) ?? null };
  const length = (c: ReviewChange) => c.before.text.length + c.after.text.length;
  const readable = reworded.filter((c) => c.diff.inline);
  const change = (readable.length ? readable : reworded).reduce<ReviewChange | null>((best, c) => (best && length(best) <= length(c) ? best : c), null);
  return change && { count: reworded.length, told: null, change };
}

/** Words at the start or the end of a kept stretch, with a mark where the others were. */
const startOf = (text: string, length: number) => (text.length <= length ? text : `${text.slice(0, length).replace(/\s+\S*$/, "")} …`);
const endOf = (text: string, length: number) => (text.length <= length ? text : `… ${text.slice(-length).replace(/^\S*\s+/, "")}`);

/** A comparison around its first change, up to about `limit` characters. Only unchanged words are left out, and marked. */
export function excerpt(segments: readonly DiffSegment[], limit = 280, context = 48): DiffSegment[] {
  const shown: DiffSegment[] = [];
  let length = 0;
  for (const [i, segment] of segments.entries()) {
    const last = i === segments.length - 1;
    const enough = segment.kind === "kept" && i > 0 && length + segment.text.length > limit;
    const text = segment.kind !== "kept" ? segment.text : i === 0 && !last ? endOf(segment.text, context) : enough ? startOf(segment.text, context) : segment.text;
    shown.push({ kind: segment.kind, text });
    length += text.length;
    if (enough) break;
  }
  return shown;
}

/** The records behind a retold finding, in the order in which it names them. */
export const recordedFindings = (refs: readonly string[], findings: readonly KeyFinding[]): KeyFinding[] =>
  [...new Set(refs.map(bare))].flatMap((ref) => findings.find((f) => f.ref === ref) ?? []);
