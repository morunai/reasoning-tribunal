/** Where they disagreed: the topics with their sides, every challenge by what became of it, what was agreed, and the auditor. */
import { useMemo } from "react";
import { Bento } from "@/components/ui/panel";
import { integer, plural } from "@/lib/format";
import { agreements, disagreements } from "@/lib/narrative";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { AuditObjections, StatedAgreements } from "../review/agreed";
import { DisputeCards } from "../review/disputes";
import { countDisputes, disputeWords, reviewItems } from "../review/model";
import { whoTookPart } from "../rest/model";
import { ChallengeOutcomes } from "../review/outcomes";
import { ReaderSection, RETOLD } from "../section";

export function Disagreements({ sources }: SectionProps) {
  const { digest, run, arm } = useReader();
  const told = sources[0] === "digest";
  const between = useMemo(() => (run ? disagreements(run).betweenParticipants : []), [run]);
  const audited = Boolean(run?.objections.length);
  const agreed = run ? agreements(run).stated.length : 0;
  const rewrites = useMemo(() => new Map(run ? reviewItems(run, digest, arm?.id ?? null).flatMap((i) => i.motives.map((m) => [m.ref, i.key] as const)) : []), [run, digest, arm]);
  const standing = between.filter((d) => d.standing).length;
  const topics = told ? digest!.disagreements : [];
  const count = countDisputes(topics, run, arm?.id ?? null);
  const states = [count.yes && `${count.yes} settled`, count.partly && `${count.partly} settled in part`, count.no && `${count.no} still open`].filter(Boolean);
  const meta = topics.length ? `${disputeWords(count)}: ${states.join(", ")}.` : between.length ? `${plural(between.length, "challenge")} between them: ${integer(between.length - standing)} closed by the run's rule, ${integer(standing)} still standing.` : undefined;
  return (
    <ReaderSection id="disagreements" origin={told ? "post_hoc_analysis" : "experiment"} layer={told ? RETOLD : undefined} check={topics} meta={meta} lead={run && whoTookPart(run)}>
      <DisputeCards digest={told ? digest : null} run={run} arm={arm?.id ?? null} />
      {(told ? count.yes < topics.length : standing > 0 || run?.findings.some((f) => f.contested)) && (
        <p className="type-small mt-3 mb-8 text-muted-foreground">Where one is open, the record does not say which side has the stronger support.</p>
      )}
      {run && (
        <>
          <Bento className="mt-(--space-gap)">
            {(agreed > 0 || run.participants.length > 1) && <StatedAgreements run={run} span={audited ? 6 : 12} />}
            <AuditObjections run={run} span={agreed > 0 || run.participants.length > 1 ? 6 : 12} />
          </Bento>
          <div className="@container mt-(--space-gap)">
            <ChallengeOutcomes run={run} rewrites={rewrites} />
          </div>
        </>
      )}
    </ReaderSection>
  );
}
