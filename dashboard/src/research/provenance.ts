/** What the Provenance tool says about calls, replies and texts, as plain data. Read from the record, nothing judged. */
import { checkText } from "@/reader/rest/model";
import { participantName } from "@/components/shared/participant";
import type { Arm, Bundle, Call, CallRole, Document, Origin, TribunalRun } from "@/lib/bundle-types";

const DOES: Record<CallRole, string> = {
  assessment: "reads the case",
  review: "challenges the readings",
  rebuttal: "answers the challenges",
  synthesis: "combines the readings",
  audit: "checks the text",
  repair: "corrects the text",
  reaudit: "checks it again",
};

/** `Claude reads the case`. The round is named only where the run has more than one. */
export const callText = ({ actor, role, round }: Pick<Call, "actor" | "role" | "round">, rounds: number) => `${participantName(actor)} ${DOES[role]}${round !== null && rounds > 1 ? `, round ${round}` : ""}`;

export interface Rejections {
  /** Every arm: how many replies were sent back, and how many calls failed for good. */
  arms: { arm: Arm; rejected: number; failed: number }[];
  /** Calls of the run that needed more than one attempt or were not accepted. */
  calls: Call[];
  /** Nothing of this kind is on record: no rejected reply, no failure, no lost challenge. */
  none: boolean;
}

export function rejections(arms: readonly Arm[], run: TribunalRun | null): Rejections {
  const listed = arms.filter((arm) => arm.rejected > 0 || arm.failed > 0).map((arm) => ({ arm, rejected: arm.rejected, failed: arm.failed }));
  const calls = run?.calls.filter((call) => call.attempts > 1 || call.outcome !== "accepted") ?? [];
  return { arms: listed, calls, none: !listed.length && !calls.length && !run?.failures.length && !run?.unrepeated_challenges.length };
}

export interface FrozenFile {
  name: string;
  kind: Document["source_kind"];
  sha256: string;
  /** Null: the bundle gives sizes for supplied documents only. */
  bytes: number | null;
}

/** Question, context and documents as they were frozen. The exporter refuses folders whose input differs, so one folder speaks for all. */
export function frozenFiles({ bundle: { sources }, case: { documents } }: Pick<Bundle, "bundle" | "case">): FrozenFile[] {
  const files = Object.entries(sources[0]?.frozen_sha256 ?? {}).map(([name, sha256]): FrozenFile => {
    const document = documents.find((d) => d.sha256 === sha256);
    return { name: document?.name ?? name, kind: /^question\b/.test(name) ? "question" : /^context\b/.test(name) ? "context" : "document", sha256, bytes: document?.bytes ?? null };
  });
  return files.length ? files : documents.map(({ name, source_kind, sha256, bytes }) => ({ name, kind: source_kind, sha256, bytes }));
}

export interface WrittenText {
  origin: Origin;
  what: string;
  /** Null: the bundle does not name the author. */
  by: string | null;
  at: string | null;
  from: string[];
  /** How much of it a second model checked. Null where the bundle counts no such thing. */
  checked: string | null;
}

/** Everything that a model wrote once the runs were over. A decision study names its models per method. */
export function writtenAfter({ analysis, decision_study, digests, reader_reports }: Pick<Bundle, "analysis" | "decision_study" | "digests" | "reader_reports">): WrittenText[] {
  return [
    ...(analysis ? [{ origin: "post_hoc_analysis" as const, what: analysis.decision ? "Analysis: hypotheses and decision" : "Analysis: hypotheses", by: analysis.provenance.author_model, at: analysis.provenance.written_utc, from: analysis.provenance.inputs, checked: null }] : []),
    ...(decision_study ? [{ origin: "decision_recommendation" as const, what: "Decision study", by: [...new Set(decision_study.arms.flatMap((arm) => arm.models))].join("; ") || null, at: null, from: [decision_study.input.description], checked: null }] : []),
    ...(digests ?? []).map((d) => ({ origin: d.origin, what: `Plain-language account (${d.lang})`, by: d.provenance.author_model, at: d.provenance.written_utc, from: d.provenance.inputs, checked: checkText(d) })),
    ...reader_reports.map((r) => ({ origin: "post_hoc_analysis" as const, what: `Reader report (${r.lang}, ${r.edition})`, by: r.author.model, at: r.author.written_utc, from: [], checked: null })),
  ];
}

/** "claude-x, which took part, also wrote some of it." For every author that a run reports as one of its models. */
export function alsoWrote(bundle: Pick<Bundle, "arms" | "analysis" | "decision_study" | "digests" | "reader_reports">): string[] {
  const took = new Set(bundle.arms.flatMap((arm) => Object.values(arm.roles).flatMap((role) => role.reported_models)));
  const texts = writtenAfter(bundle);
  const authors = [...new Set(texts.flatMap(({ by }) => by?.split("; ") ?? []))].filter((name) => took.has(name));
  return authors.map((name) => `${name}, which took part in it, also wrote ${texts.every(({ by }) => by === name) ? "all" : "some"} of this.`);
}
