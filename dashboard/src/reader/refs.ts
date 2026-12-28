import type { Bundle, Digest, TribunalRun } from "@/lib/bundle-types";
import { digestRefs, disagreements, keyFindings, reviewChanges, uncertainty } from "@/lib/narrative";
import { explanationRefs } from "./rest/model";

/**
 * Every reference that the Reader may cite, in reading order, so that a number depends neither on what is opened nor on
 * what is drawn first. With a digest its references come first. What a section cites beyond this list gets the next number.
 */
export function readerRefs(bundle: Bundle, digest: Digest | null, run: TribunalRun | null): string[] {
  const analysis = bundle.analysis;
  const refs = digest ? digestRefs(digest) : [];
  if (run) {
    const disputes = disagreements(run);
    const open = uncertainty(run);
    refs.push(
      "answer",
      // The first screen names the open questions, so they come before the findings.
      ...open.openQuestions.map((q) => q.ref),
      ...keyFindings(run).map((f) => f.ref),
      ...keyFindings(run).flatMap((f) => [...f.standingChallengeRefs, ...f.standingObjectionRefs]),
      ...disputes.betweenParticipants.map((d) => d.ref),
      ...run.challenges.map((c) => c.ref),
      ...disputes.audit.map((d) => d.ref),
      ...run.objections.flatMap((o) => o.evidence),
      ...reviewChanges(run).flatMap((c) => [c.ref, ...c.motives.map((m) => m.ref)]),
      ...open.changeConditions.map((q) => q.ref),
    );
  }
  refs.push(...explanationRefs(bundle));
  for (const reason of analysis?.decision?.verdict.because ?? []) refs.push(...reason.refs);
  return refs;
}
