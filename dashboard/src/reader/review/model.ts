/** What the two review sections show, as data: which changes there are, how each is named and addressed, and the challenges by what became of them. */
import type { UnitFill } from "@/components/shared/charts";
import { splitLead } from "@/components/shared/long-text";
import { participantName } from "@/components/shared/participant";
import type { Challenge, Change, ChallengeOutcome, Digest, DigestChange, DigestDisagreement, EpistemicClass, ObjectionOutcome, Quote, Status, TribunalRun } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { afterAudit, challengeMotive, disagreements, motivesOf, reviewChanges, type Motive, type ReviewChange, type WordDiff, type Wording } from "@/lib/narrative";

// ---------------------------------------------------------------- what review changed

/** `settled`: closed. For a challenge that is what the run's own rule says; nobody checked the new wording. */
export type Standing = "settled" | "unchecked" | "unlinked";

export interface ReviewItem {
  /** In the address: the reference of what was changed, with the round only where it was changed in several. */
  key: string;
  ref: string;
  title: string;
  /** The language of the title when a digest gave it. */
  lang?: string;
  told: DigestChange | null;
  /** Null when nothing is recorded under the reference that the digest names. */
  by: ReviewChange["by"] | null;
  object: ReviewChange["object"];
  before: Wording | null;
  /** Null: taken back, and no new wording took its place. */
  after: Wording | null;
  diff: WordDiff | null;
  reworded: boolean;
  motives: Motive[];
  standing: Standing;
}

const short = (ref: string, arm: string | null) => (arm && ref.startsWith(`${arm}:`) ? ref.slice(arm.length + 1) : ref);

/** What a change is called where nobody gave it a plain title. Only recorded words or its kind, never a summary. */
function recordedTitle(object: ReviewChange["object"], by: ReviewChange["by"], before: string): string {
  if (object === "answer") return "The final answer";
  if (object === "participant_answer") return by.kind === "participant" ? `${participantName(by.id)}’s whole answer` : "The whole answer";
  return splitLead(before)[0];
}

const standingOf = (motives: readonly Motive[]): Standing => (!motives.length ? "unlinked" : motives.some((m) => m.standing) ? "unchecked" : "settled");

/** Statements and answers that were taken back. `reviewChanges` has only what has a wording before and after. */
const takenBack = (run: TribunalRun): Change[] => {
  const challenges = new Set(run.challenges.map((c) => c.ref));
  return run.changes.filter((c) => c.before !== null && c.after === null && !challenges.has(c.ref));
};

/** Those the digest tells come first, in its order; the others follow in the order of the run. */
export function reviewItems(run: TribunalRun, digest: Digest | null, arm: string | null): ReviewItem[] {
  type Recorded = Omit<ReviewItem, "key"> & { round: number | null };
  const recorded: Recorded[] = [
    ...reviewChanges(run).map(
      (c): Recorded => ({
        ref: c.ref,
        title: recordedTitle(c.object, c.by, c.before.text),
        told: null,
        by: c.by,
        object: c.object,
        before: c.before,
        after: c.after,
        diff: c.diff,
        reworded: c.reworded,
        motives: c.motives,
        standing: standingOf(c.motives),
        round: c.round,
      }),
    ),
    ...takenBack(run).map((c): Recorded => {
      const before = typeof c.before === "string" ? { text: c.before, status: null } : { text: c.before!.text, status: c.before!.status };
      const by: ReviewItem["by"] = { kind: "participant", id: c.participant };
      const object = c.what === "answer" ? "participant_answer" : "statement";
      const motives = motivesOf(run, c);
      return { ref: c.ref, title: recordedTitle(object, by, before.text), told: null, by, object, before, after: null, diff: null, reworded: false, motives, standing: standingOf(motives), round: c.round };
    }),
  ];
  // What somebody else objected to comes before what the author found itself. Otherwise the order of the run.
  for (const item of recorded) item.motives = [...item.motives.filter((m) => !m.own), ...item.motives.filter((m) => m.own)];
  const times = new Map<string, number>();
  for (const { ref } of recorded) times.set(ref, (times.get(ref) ?? 0) + 1);
  const keyed = recorded.map(({ round, ...item }) => {
    const several = times.get(item.ref)! > 1;
    return { item: { ...item, key: several ? `${item.ref}@${round ?? "audit"}` : item.ref } satisfies ReviewItem, round: several ? round : null };
  });

  const used = new Set<string>();
  const told = (digest?.changed ?? []).flatMap((change, i): ReviewItem[] => {
    const ref = short(change.change_ref, arm);
    const mine = keyed.filter(({ item }) => item.ref === ref && !used.has(item.key));
    const name = { title: change.title, lang: digest!.lang, told: change };
    // Told, but recorded nowhere in this run: the plain words stand alone.
    if (!mine.length) return keyed.some(({ item }) => item.ref === ref) ? [] : [{ key: `told${i + 1}`, ref, ...name, by: null, object: "statement", before: null, after: null, diff: null, reworded: false, motives: [], standing: "unlinked" }];
    return mine.map(({ item, round }) => {
      used.add(item.key);
      // The account may know of a challenge that the record does not join to the change. It is shown as the account's link.
      const cited = new Set(change.refs.map((r) => short(r, arm)));
      const linked = item.motives.length ? [] : run.challenges.filter((c) => cited.has(c.ref)).map((c) => challengeMotive(c, item.by?.kind === "participant" ? item.by.id : "", "account"));
      if (linked.length) return { ...item, motives: linked, standing: standingOf(linked), ...name, title: round ? `${change.title} (${round})` : change.title };
      return { ...item, ...name, title: round ? `${change.title} (${round})` : change.title };
    });
  });
  return [...told, ...keyed.flatMap(({ item }) => (used.has(item.key) ? [] : [item]))];
}

/**
 * The one shown when the address names none: the first told one, else the first statement that another participant
 * objected to, best one whose words can be compared. Whole answers are long, so they do not open first.
 */
export function firstShown(items: readonly ReviewItem[]): ReviewItem | undefined {
  const disputed = items.filter((i) => i.object === "statement" && i.motives.some((m) => !m.own));
  return items.find((i) => i.told && i.before) ?? disputed.find((i) => i.diff?.inline) ?? disputed[0] ?? items.find((i) => i.motives.length) ?? items[0];
}

const list = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

/**
 * "11 texts were reworded after a challenge. After the audit, the final answer and 2 findings were reworded, and 1 finding
 * was newly marked as contested." Two groups, because the auditor's objections are no challenges between the models. Null
 * when no words changed.
 */
export function rewordedSentence(items: readonly ReviewItem[], run: TribunalRun): string | null {
  const said: string[] = [];
  const changed = items.filter((i) => i.reworded && i.object !== "answer");
  const were = (n: number) => (n === 1 ? "was" : "were");
  if (changed.length) {
    const linked = changed.filter((i) => i.motives.some((m) => m.link !== "account")).length;
    said.push(sentence(linked === changed.length ? `${plural(changed.length, "text")} ${were(changed.length)} reworded after a challenge` : `${plural(changed.length, "text")} ${were(changed.length)} reworded, ${linked || "none"} of them after a recorded challenge`));
  }
  const gone = items.filter((i) => i.before && !i.after).length;
  if (gone) said.push(sentence(`${plural(gone, "text")} ${were(gone)} taken back`));
  const audit = afterAudit(run);
  if (audit) {
    const texts = [audit.answer && "the final answer", audit.reworded.length > 0 && plural(audit.reworded.length, "finding")].filter((x): x is string => Boolean(x));
    const parts = [
      texts.length > 0 && `${list(texts)} ${were(audit.reworded.length + Number(audit.answer))} reworded`,
      audit.contested.length > 0 && `${plural(audit.contested.length, "finding")} ${were(audit.contested.length)} newly marked as contested`,
    ].filter((x): x is string => Boolean(x));
    if (parts.length) said.push(`After the audit, ${parts.join(", and ")}.`);
  }
  return said.length ? said.join(" ") : null;
}

/** Labels of statements in the words of the Reader. The table is the exporter's. */
export const CLASS_OF: Record<Status, EpistemicClass> = {
  documented: "direct_evidence",
  user_reported: "self_report",
  inference: "inference",
  speculation: "hypothesis",
  value_judgment: "normative",
  unresolved: "unresolved",
};

/** Nobody looked at the new wording of these either. The rule closes them where the claim became weaker or the challenge was a minor one. */
export const CLOSED = "Closed by the run's rule";

/** What became of the objection behind a change. */
export function motiveFate(m: Motive): string {
  if (m.kind === "objection") return OBJECTION_FATE[m.outcome];
  if (m.outcome === "answered_by_revision") return m.standing ? "Rewritten, still standing" : CLOSED;
  return GROUPS.find((g) => g.outcome === m.outcome)!.name;
}

/** The one line beside the title of a change. */
export function itemFate({ motives, before, after }: ReviewItem): string | null {
  if (!before) return null;
  if (!motives.length) return "No challenge is linked to it";
  if (motives.length === 1) return motiveFate(motives[0]!);
  const open = motives.filter((m) => m.standing);
  if (!open.length) return after ? CLOSED : "Closed by the withdrawal";
  return open.every((m) => m.outcome === "answered_by_revision" || m.outcome === "not re-examined") ? "Rewritten, still standing" : "An objection still stands";
}

export const RESOLVED = { yes: "Settled", partly: "Settled in part", no: "Still open" } as const;

/** Whom a challenge was aimed at, after the name of who raised it. */
export function aimOf(run: TribunalRun): (challenge: Challenge) => { words: string; between: boolean } {
  const { betweenParticipants, elsewhere } = disagreements(run);
  const against = new Map(betweenParticipants.map((d) => [d.ref, d.against]));
  const own = new Set(elsewhere.own.map((c) => c.ref));
  return (c) => {
    const other = against.get(c.ref);
    if (other) return { words: `objected to ${participantName(other)}`, between: true };
    if (own.has(c.ref)) return { words: "questioned its own wording", between: false };
    return { words: `${c.target === "framing" ? "questioned how the question is posed" : "questioned a premise"}${c.outcome === "not_put_to_a_participant" ? "; put to no model" : ""}`, between: false };
  };
}

// ---------------------------------------------------------------- the topics of a digest

/** Who disagreed: one model with the other, a model with its own reading or the auditor with the summary, or two readings that nobody put to each other. */
export type DisputeKind = "between" | "within" | "apart";
export const DISPUTE_KIND: Record<DisputeKind, string> = {
  between: "Between the models",
  within: "Raised by a model against its own reading, or by the auditor",
  apart: "Read differently, but never put to each other",
};

const refsOf = (item: DigestDisagreement, arm: string | null) => new Set([...item.refs, ...item.sides.flatMap((s) => s.refs)].map((ref) => short(ref, arm)));

/** The challenges that a topic points to: they say why, in the words of the run. */
export function challengesOf(item: DigestDisagreement, run: TribunalRun | null, arm: string | null): Challenge[] {
  const refs = refsOf(item, arm);
  return run?.challenges.filter((c) => refs.has(c.ref)) ?? [];
}

/** By what the topic cites, never by how it is worded. */
export function kindOf(item: DigestDisagreement, run: TribunalRun | null, arm: string | null): DisputeKind {
  if (!run) return "apart";
  const aim = aimOf(run);
  const cited = challengesOf(item, run, arm);
  if (cited.some((c) => aim(c).between)) return "between";
  const refs = refsOf(item, arm);
  return cited.length || run.objections.some((o) => refs.has(o.id)) ? "within" : "apart";
}

export interface DisputeCount {
  total: number;
  between: number;
  yes: number;
  partly: number;
  no: number;
}
export function countDisputes(items: readonly DigestDisagreement[], run: TribunalRun | null, arm: string | null): DisputeCount {
  const count = (resolved: DigestDisagreement["resolved"]) => items.filter((d) => d.resolved === resolved).length;
  return { total: items.length, between: items.filter((d) => kindOf(d, run, arm) === "between").length, yes: count("yes"), partly: count("partly"), no: count("no") };
}

/** "4 points in dispute, 1 of them between the models". The first screen and the section say the same. */
export function disputeWords({ total, between }: DisputeCount): string {
  const points = `${plural(total, "point")} in dispute`;
  if (total === 1) return `${points}, ${between ? "between the models" : "with no challenge between the models"}`;
  return `${points}, ${between === total ? "all" : between || "none"} of them between the models`;
}

/** What the participant did whose words a side cites: "objected to Claude", "questioned its own first wording". Null for a side that only states its reading. */
export function deedOf(refs: readonly string[], run: TribunalRun, arm: string | null): string | null {
  const own = new Set(refs.map((ref) => short(ref, arm)));
  const cited = run.challenges.find((c) => own.has(c.ref));
  if (!cited) return null;
  const { words, between } = aimOf(run)(cited);
  return between ? words : words.replace(/; put to no model$/, "").replace("its own wording", "its own first wording");
}

/** The one participant whose words the references of a side are. Null when they are of several, or of nobody in particular. */
export function speakerOf(refs: readonly string[], run: TribunalRun, arm: string | null): string | null {
  const names = new Set(
    refs.flatMap((ref) => {
      const own = short(ref, arm);
      return run.challenges.find((c) => c.ref === own)?.raised_by ?? run.statements.find((s) => s.ref === own)?.participant ?? run.participants.find((p) => own === `${p.id}.answer`)?.id ?? [];
    }),
  );
  return names.size === 1 ? [...names][0]! : null;
}

export const OBJECTION_FATE: Record<ObjectionOutcome, string> = {
  resolved: "Corrected, and the auditor accepted it",
  stands: "Still stands",
  noted: "A minor remark, not looked at again",
  "verdict changed": "First upheld, then called resolved",
  "not re-examined": "Corrected, but not checked again",
  "not repeated": "Raised in a rejected reply, so still open",
};

/** The rewrite is much longer than what it replaced, so it gets the wider column. */
export const muchLonger = (before: string, after: string) => after.length > before.length * 1.45;

/** A quotation as it is shown: the whole sentence, with the quoted part marked where it is only a part. */
export function shownQuotes(quotes: readonly Quote[]) {
  return quotes.map((quote) => {
    const place = quote.places[0];
    return {
      quote,
      text: place?.sentence ?? place?.text ?? quote.text,
      part: place?.sentence && place.sentence !== place.text ? place.text : null,
      source: place?.source ?? quote.source,
      lines: place ? ([place.first_line, place.last_line] as const) : null,
      entry: place?.entry_ids[0] ?? null,
      elsewhere: Math.max(0, quote.places.length - 1),
    };
  });
}

// ---------------------------------------------------------------- challenges by what became of them

export interface OutcomeGroup {
  id: string;
  outcome: ChallengeOutcome;
  /** Only for rewrites: whether anybody looked at the new wording. */
  standing?: boolean;
  name: string;
  meaning: string;
  fill: UnitFill;
}

/** Settled ones first, then those that somebody replied to, then those that nobody did. The one marked group is the one that is easily missed. */
export const GROUPS: readonly OutcomeGroup[] = [
  { id: "rewrite", outcome: "answered_by_revision", standing: false, name: CLOSED, meaning: "The claim is now put as a possibility, or the challenge was a minor one, so the run's rule closes it. Nobody checked the new wording.", fill: "solid" },
  { id: "withdrawal", outcome: "answered_by_withdrawal", name: "Answered by a withdrawal", meaning: "The statement was taken back. That does not show it was false.", fill: "half" },
  { id: "dropped", outcome: "challenge_withdrawn", name: "Dropped by the challenger", meaning: "The challenge was taken back. That does not show the statement is right.", fill: "soft" },
  { id: "unchecked", outcome: "answered_by_revision", standing: true, name: "Rewritten, still standing", meaning: "The rule does not close these. Nobody checked the new wording here either.", fill: "marked" },
  { id: "defended", outcome: "defended", name: "Defended", meaning: "The statement was kept, with a reason. The challenge still stands.", fill: "soft" },
  { id: "qualified", outcome: "qualified", name: "Limited in the reply only", meaning: "The reply narrowed the statement, its wording did not change. The challenge still stands.", fill: "soft" },
  { id: "reinstated", outcome: "reinstated", name: "Given up, but still said elsewhere", meaning: "The same words remain in another statement or answer.", fill: "dashed" },
  { id: "unanswered", outcome: "unanswered", name: "Unanswered", meaning: "It was put to a participant, and no reply came.", fill: "dashed" },
  { id: "unasked", outcome: "not_put_to_a_participant", name: "Never put to a participant", meaning: "Aimed at a premise of the input or at the question itself, so nobody was asked to reply.", fill: "open" },
];

/** Every recorded challenge is in exactly one group. Empty groups are left out. */
export const challengeGroups = (run: TribunalRun): (OutcomeGroup & { challenges: Challenge[] })[] =>
  GROUPS.map((group) => ({
    ...group,
    challenges: run.challenges.filter((c) => c.outcome === group.outcome && (group.standing === undefined || c.standing === group.standing)),
  })).filter((group) => group.challenges.length);
