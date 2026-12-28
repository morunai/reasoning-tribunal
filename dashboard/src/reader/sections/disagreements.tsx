/** Where they disagreed: the topics with their sides, every challenge by what became of it, what was agreed, and the auditor. */
import { useMemo } from "react";
import { Bento } from "@/components/ui/panel";
import { integer, plural } from "@/lib/format";
import { agreements, disagreements } from "@/lib/narrative";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { AuditObjections, StatedAgreements } from "../review/agreed";
import { DisputeCards } from "../review/disputes";
import { reviewItems } from "../review/model";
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
  const aside = between.length ? `${plural(between.length, "challenge")} between them, ${standing ? `${integer(standing)} still open` : "all settled"}.` : undefined;
  return (
    <ReaderSection id="disagreements" origin={told ? "post_hoc_analysis" : "experiment"} layer={told ? RETOLD : undefined} aside={aside}>
      <Bento>
        <DisputeCards digest={told ? digest : null} run={run} arm={arm?.id ?? null} />
      </Bento>
      {run && (
        <>
          <div className="@container mt-(--space-gap)">
            <ChallengeOutcomes run={run} rewrites={rewrites} />
          </div>
          <Bento className="mt-(--space-gap)">
            {(agreed > 0 || run.participants.length > 1) && <StatedAgreements run={run} span={audited ? 6 : 12} />}
            <AuditObjections run={run} span={agreed > 0 || run.participants.length > 1 ? 6 : 12} />
          </Bento>
        </>
      )}
    </ReaderSection>
  );
}
