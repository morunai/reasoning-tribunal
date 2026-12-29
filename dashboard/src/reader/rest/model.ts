/** What the last sections of the Reader show, as plain data. Nothing here weighs, scores or orders anything. */
import { splitLead } from "@/components/shared/long-text";
import type { Arm, Bundle, Decision, DecisionStudy, Digest, Hypothesis, NextAction, ReviewedLink, Total, TribunalRun } from "@/lib/bundle-types";
import { hasStopped, reportedFor, stoppedText } from "@/lib/effort";
import { compact, duration, integer, plural } from "@/lib/format";
import type { ObjectStatus } from "@/lib/labels";
import { digestCheck, effortComparison, uncertainty, type MeasuredEffort } from "@/lib/narrative";
import type { Resolved } from "@/lib/resolver";
import { evidenceSize, studyOptions } from "@/lib/selectors";
import { participantName } from "@/components/shared/participant";

type Resolve = (ref: string) => Resolved | null;

// ---------------------------------------------------------------- Text of an analysis, which names objects by identifier

/** `ref`: an identifier that is a word of the sentence. */
export type Piece = { text: string } | { refs: string[] } | { ref: string };

/** `F3`, `OQ10`, `audit1.O2`, `claude.r1.X4`, `C:F3`. A word without a digit is never taken for one. */
const ID = /(?<![\w.:-])(?:[A-Za-z][\w-]*:)?(?:[a-z][\w-]*\.)*[A-Z]{1,2}\d+(?![\w-])/g;
const isId = (text: string) => text.replace(ID, "") === "" && text !== "";

/**
 * A recorded sentence, taken apart for the Reader. References in brackets become one number, which stands behind the
 * punctuation as everywhere else. One that is a word of the sentence stays that word, because another would change what was
 * recorded; only an option is called by its name. What resolves to nothing stays as it was written.
 */
export function pieces(text: string, resolve: Resolve, options: ReadonlyMap<string, string> = new Map()): Piece[] {
  const out: Piece[] = [];
  const say = (words: string) => {
    if (!words) return;
    const last = out.at(-1);
    if (last && "text" in last) last.text += words;
    else out.push({ text: words });
  };
  const inline = (words: string) => {
    let at = 0;
    for (const match of words.matchAll(ID)) {
      const id = match[0];
      const target = resolve(id);
      const option = options.get(id);
      if (!target && !option) continue;
      say(words.slice(at, match.index));
      if (target) out.push({ ref: id });
      else say(`“${option}”`);
      at = match.index + id.length;
    }
    say(words.slice(at));
  };
  let at = 0;
  for (const match of text.matchAll(/\s*\(([^()]+)\)/g)) {
    const ids = match[1]!.split(/\s*[,;]\s*|\s+and\s+/).map((id) => id.trim());
    if (!ids.every((id) => isId(id) && (resolve(id) || options.has(id)))) continue;
    inline(text.slice(at, match.index));
    const refs = ids.filter((id) => resolve(id));
    at = match.index + match[0].length;
    const stop = /^[.,;:!?]+/.exec(text.slice(at))?.[0] ?? "";
    say(stop);
    at += stop.length;
    if (refs.length) out.push({ refs });
  }
  inline(text.slice(at));
  return out;
}

// ---------------------------------------------------------------- Other explanations

export type Side = "supporting" | "counter";

/**
 * The first item of one side that a second model confirmed, in the order of the analysis. A confirmation without a name,
 * or by the author itself, is not one by a second model.
 */
export function secondOpinion(h: Hypothesis, side: Side, author: string): { link: ReviewedLink } | { link: null; none: string } {
  const link = h[side].find(({ review }) => review.status === "confirmed" && review.reviewer_model && review.reviewer_model !== author);
  if (link) return { link };
  if (!h[side].length) return { link: null, none: "None listed." };
  return { link: null, none: h[side].every((l) => l.review.status === "rejected") ? "A reviewer rejected all of them." : "None confirmed." };
}

export const claimOf = (h: Hypothesis) => splitLead(h.statement)[0];

// ---------------------------------------------------------------- Still uncertain

export interface OpenItem {
  text: string;
  refs: string[];
  /** Null unless the digest says so. */
  who: string | null;
}

/** The questions of the digest, otherwise those of the run, otherwise what else the run left unsettled. */
export function openItems(digest: Digest | null, run: TribunalRun | null): { items: OpenItem[]; from: "digest" | "questions" | "findings" } {
  if (digest?.uncertain.length) return { items: digest.uncertain.map((q) => ({ text: q.text, refs: q.refs, who: q.who_could_answer })), from: "digest" };
  if (!run) return { items: [], from: "questions" };
  const { openQuestions, unresolved, contested, standingObjections } = uncertainty(run);
  if (openQuestions.length) return { items: openQuestions.map((q) => ({ text: q.text, refs: [q.ref], who: null })), from: "questions" };
  const findings = [...new Set([...unresolved, ...contested])].map((f) => ({ text: f.text, refs: [f.id], who: null }));
  return { items: [...findings, ...standingObjections.map((o) => ({ text: o.text, refs: [o.id], who: null }))], from: "findings" };
}

/** "5 findings that the material does not settle, 3 disputed findings and 2 objections that still stand." Null when there are none. */
export function alsoOpen(run: TribunalRun): string | null {
  const { unresolved, contested, standingObjections } = uncertainty(run);
  const parts = [
    unresolved.length && `${plural(unresolved.length, "finding")} that the material does not settle`,
    contested.length && plural(contested.length, "disputed finding"),
    standingObjections.length && `${plural(standingObjections.length, "objection")} of the auditor still on record`,
  ].filter((part) => part !== 0);
  return parts.length ? list(parts as string[]) : null;
}

// ---------------------------------------------------------------- Recommendation

export const optionLabels = (bundle: Bundle): Map<string, string> => {
  const decision = bundle.analysis?.decision ?? null;
  const study = bundle.decision_study ? studyOptions(bundle.decision_study, decision) : new Map<string, { label: string }>();
  return new Map([...[...study].map(([id, { label }]) => [id, label] as const), ...(decision?.options ?? []).map((o) => [o.id, o.label] as const)]);
};

/**
 * One line on the methods, or null when fewer than two of them gave a verdict. "The same kind", because each method can have
 * worded a list of options of its own, and which of them count as one is the study's judgment.
 */
export function methodsLine(decision: Decision, study: DecisionStudy | null): string | null {
  const verdicts = new Map(decision.verdicts_by_source.map(({ source, verdict }) => [source, verdict.chosen_option]));
  for (const { id, verdict } of study?.arms ?? []) if (verdict && !verdicts.has(id)) verdicts.set(id, verdict.chosen_option);
  const total = verdicts.size;
  if (total < 2) return null;
  const same = [...verdicts.values()].filter((option) => option === decision.verdict.chosen_option).length;
  const silent = (study?.arms ?? []).filter((arm) => !arm.verdict && !verdicts.has(arm.id)).length;
  const said =
    same === total
      ? `${total === 2 ? "Both" : `All ${integer(total)}`} ways of deciding came to the same kind of option. That does not show it is right.`
      : `${same ? integer(same) : "None"} of ${integer(total)} ways of deciding came to this kind of option.`;
  return `${said}${silent ? ` ${plural(silent, "other way", "other ways")} gave no verdict.` : ""}`;
}

export const undoWord = ({ reversible }: NextAction) => (reversible ? "Can be undone" : "Cannot be undone");
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// ---------------------------------------------------------------- How it was done

export function list(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export type Measure = "time" | "written" | "calls";
export const MEASURE: Record<Measure, string> = { time: "Time", written: "Tokens written", calls: "Calls" };

/** A sum that covers only some of the attempts says so. */
const total = (value: Total) => (value.sum === null ? null : [compact(value.sum), reportedFor(value)].filter(Boolean).join(" "));

export function effortBars(measured: readonly MeasuredEffort[], names: ReadonlyMap<string, string>, measure: Measure, marked: string | null) {
  return measured.map((e) => {
    const [value, text] =
      measure === "time"
        ? [e.wallSeconds, e.wallSeconds === null ? null : duration(e.wallSeconds)]
        : measure === "written"
          ? [e.outputTokens.sum, total(e.outputTokens)]
          : [e.calls, integer(e.calls)];
    const stopped = hasStopped(e);
    const said = e.status === "not_run" ? "not run" : stopped ? stoppedText(text, measure === "time" ? "after" : "at") : (text ?? "not reported");
    return { id: e.arm, name: names.get(e.arm) ?? e.label, value: e.status === "not_run" ? null : value, text: said, marked: e.arm === marked, stopped };
  });
}

/** Who the readers, the summary and the auditor are, in one or two sentences from the record of the calls. It stands before these words are used. */
export function whoTookPart(run: TribunalRun): string {
  const who = list(run.participants.map((p) => participantName(p.id)));
  const one = run.participants.length === 1;
  const audited = run.calls.some((c) => c.role === "audit");
  const read = one ? `${who} read the case.` : `${who}, the readers, each read the case alone${run.rounds > 0 ? " and then challenged each other" : ""}.`;
  return `${read} One more step merged ${one ? "its answer" : "their answers"} into the summary${audited ? `, and the auditor, ${run.audit.independent ? "another model than the one that merged them" : "the same model that merged them"}, checked it` : ""}.`;
}

/** What a second model checked of the account, counted, and which of its main statements it did not. */
export function checkText(digest: Digest): string {
  const { checked, disputed, total, unchecked } = digestCheck(digest);
  const head = checked ? `A second model checked ${integer(checked)} of the ${integer(total)} parts of this account${disputed ? ` and disputes ${integer(disputed)}` : ""}.` : `No second model has checked any of the ${integer(total)} parts of this account.`;
  return checked && unchecked.length ? `${head} Not checked: ${list(unchecked)}.` : head;
}

/** One recorded sentence cut at its references, which Research shows as they were written. */
export function recordedParts(text: string, resolve: Resolve): ({ text: string } | { ref: string })[] {
  const out: ({ text: string } | { ref: string })[] = [];
  let at = 0;
  for (const match of text.matchAll(ID)) {
    if (!resolve(match[0])) continue;
    if (match.index > at) out.push({ text: text.slice(at, match.index) });
    out.push({ ref: match[0] });
    at = match.index + match[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** Two or three sentences on the run, from its record alone. For bundles without a digest. */
export function methodText(bundle: Bundle, arm: Arm | null): string {
  const others = bundle.arms.length - (arm ? 1 : 0);
  const run = arm?.tribunal;
  if (!arm || !run) return `The question was put to the models in ${plural(others, "way")}. None of them has a panel's result to retell here.`;
  const who = list(run.participants.map((p) => participantName(p.id)));
  const one = run.participants.length === 1;
  const checked = run.calls.some((c) => c.role === "audit");
  const sentences = [
    `${who} ${one ? "read the case" : "each read the case on their own"}${run.rounds > 0 ? `, then raised objections and replied to them in ${plural(run.rounds, "round")}` : ""}.`,
    `${run.calls.some((c) => c.role === "synthesis") ? "One model then combined the readings into findings and an answer" : "The findings were then combined"}${
      checked ? `, and ${run.audit.independent ? "another" : "the same model"} checked them against the record${run.audit.repaired ? " and had them corrected" : ""}` : ""
    }.`,
    `${hasStopped(arm) ? "It stopped before the end, after" : "That took"} ${plural(arm.calls, "call")}${arm.wall_seconds === null ? "" : ` and ${duration(arm.wall_seconds)}`}.`,
  ];
  return sentences.join(" ");
}

/** Name, what was asked for, and what the provider said had answered. */
export function modelRows(arm: Arm): [name: string, value: string][] {
  return Object.entries(arm.roles).map(([role, { requested_model, reported_models }]) => [
    participantName(role),
    reported_models.length ? list(reported_models) : requested_model ? `${requested_model} was asked for; the provider did not say what answered` : "not reported",
  ]);
}

export const effortOf = (bundle: Bundle) => effortComparison(bundle).measured;

// ---------------------------------------------------------------- Go deeper

export interface Door {
  /** What the tool answers. */
  question: string;
  /** Counted in this bundle. */
  count: number;
  unit: string;
}

/** Null for a tool that this list does not know; then its hint stands alone. */
export function doorOf(id: string, bundle: Bundle, run: TribunalRun | null): Door | null {
  const door = (question: string, count: number, one: string, many = `${one}s`): Door => ({ question, count, unit: count === 1 ? one : many });
  const decision = bundle.analysis?.decision;
  /** "How it was done" counts the calls of one way, so this says that it means all of them. */
  const all = bundle.arms.length > 1 ? ` across the ${integer(bundle.arms.length)} ways` : "";
  switch (id) {
    case "evidence":
      return door("What was actually said, and who cites it?", bundle.case.entries.length, "passage");
    case "argument":
      return door("What does a conclusion rest on?", run?.findings.length ?? 0, "finding");
    case "timeline":
      return door("What was sent, and in what order?", evidenceSize(bundle.case).dated, "dated passage");
    case "hypotheses":
      return door("What else could explain it?", bundle.analysis?.hypotheses.length ?? 0, "explanation");
    case "benchmark":
      return door("What did each way of asking lead to?", bundle.arms.length, "way of asking", "ways of asking");
    case "decision-study":
      return bundle.decision_study
        ? door("How was the recommendation reached?", bundle.decision_study.arms.length, "method compared", "methods compared")
        : door("How was the recommendation reached?", decision?.options.length ?? 0, "option compared", "options compared");
    case "reports":
      // The research report is made from the bundle itself, so there is always one.
      return door("Where is it all written out?", bundle.reader_reports.length + 1, "report");
    case "provenance":
      return door("Which models and files were used?", bundle.arms.reduce((sum, arm) => sum + arm.calls, 0), `model call${all}`, `model calls${all}`);
    default:
      return null;
  }
}

export const EXPLANATION_STATUS: Record<Hypothesis["epistemic_status"], { status: ObjectStatus | null; word: string }> = {
  // Null: it is no dispute; the shape of a self-report stands before the word.
  supported_as_self_report: { status: null, word: "Rests on the person's own account" },
  contested: { status: "contested", word: "Contested" },
  unresolved: { status: "unresolved", word: "Not settled" },
  insufficient_evidence: { status: "unresolved", word: "Too little on record" },
};
