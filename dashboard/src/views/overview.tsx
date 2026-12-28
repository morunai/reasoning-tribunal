import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { ArmsTable } from "@/components/shared/arms-table";
import { CaseNote } from "@/components/shared/case-note";
import { DataTable } from "@/components/shared/data-table";
import { Facts, Section, ViewHeader } from "@/components/shared/layout";
import { MetricsTable } from "@/components/shared/metrics-table";
import { LayerObject, OriginBlock } from "@/components/shared/origin";
import { RefLink, RefList } from "@/components/shared/ref-link";
import { Empty } from "@/components/ui/knowns/empty";
import { bytes, NONE, plural, sentTime, utc } from "@/lib/format";
import { FLOOR, SYNTHESIS } from "@/lib/labels";
import { evidenceSize } from "@/lib/selectors";

const link = "text-primary underline underline-offset-2";

export function Overview() {
  const { bundle } = useBundle();
  const { arms, selected } = useArms();
  const size = evidenceSize(bundle.case);
  const run = selected?.tribunal;
  // Beside the question where there is room. On a narrow screen the answer comes first.
  const roomy = useMedia("(min-width: 900px)");
  const material = (
    <section aria-labelledby="material">
      <h2 id="material" className="label mb-2.5 text-primary">
        The material
      </h2>
      <Facts
        items={[
          ["Documents", size.documents ? `${size.documents}, ${bytes(size.documentBytes)}` : "none supplied"],
          ["Passages in documents", size.passages.document],
          ["Passages in the context", size.passages.context],
          ["Passages in the question", size.passages.question],
          ["Dates sent", size.dated ? `${sentTime(size.first).slice(0, 10)} to ${sentTime(size.last).slice(0, 10)}` : "no passage is dated"],
          ["Last run ended", utc(bundle.bundle.created_utc)],
        ]}
      />
      <p className="mt-2 text-[12px] text-muted-foreground">
        A passage is a paragraph or a dated excerpt. The number says how the text is divided, not how strong the evidence is.
      </p>
    </section>
  );
  return (
    <>
      <ViewHeader title="Overview" />
      <LayerObject origin="experiment" as="div">
        <div className="grid gap-x-12 gap-y-7 @5xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-labelledby="question">
          <h2 id="question" className="label mb-2 text-primary">
            The question
          </h2>
          <p className="measure type-lead whitespace-pre-line">{bundle.case.question.trim()}</p>
        </section>
        {roomy && material}
        </div>
      </LayerObject>

      {run && selected ? (
        <>
          <Section title={`Answer of run ${selected.id}`}>
            <OriginBlock origin={run.answer.origin}>
              <div className="grid gap-x-12 gap-y-5 @5xl:grid-cols-[minmax(0,1fr)_21rem]">
              {run.answer.text ? (
                <p className="measure text-[15px] leading-relaxed whitespace-pre-line">{run.answer.text}</p>
              ) : (
                <div className="measure">
                  <p className="font-medium">The run gave no answer.</p>
                  <p className="mt-1">{run.answer.inconclusive_reason}</p>
                </div>
              )}
              <div>
              <Facts
                className="sm:grid-cols-[7.5rem_1fr]"
                items={[
                  ["Built on", <RefList refs={run.answer.basis} />],
                  [
                    "Rests at weakest on",
                    run.answer.floor ? (
                      <>
                        {FLOOR[run.answer.floor]} {run.answer.floor_source && <RefLink to={run.answer.floor_source} />}
                      </>
                    ) : (
                      NONE
                    ),
                  ],
                  ["Serious challenges beneath it", <RefList refs={run.answer.serious_challenges} />],
                  [
                    "Audit",
                    `${SYNTHESIS[run.synthesis_status]}${run.audit.repaired ? ", text corrected once" : ""}${run.audit.independent ? "" : ", by the same model that wrote it"}`,
                  ],
                  ...(run.answer_contested ? ([["Contested", "yes, by a critical audit objection"]] as [string, string][]) : []),
                  ...(run.degraded ? ([["Incomplete", "a call was lost for good during this run"]] as [string, string][]) : []),
                ]}
              />
              <p className="mt-2 text-[12px] text-muted-foreground">
                The weakest support is a warning, not a score. Open an item to see where it comes from.
              </p>
              </div>
              </div>
            </OriginBlock>
          </Section>

          {!roomy && <div className="mt-10 border-t border-border pt-4">{material}</div>}

          <Section title={`Findings of run ${selected.id}`} origin="experiment" lead="Each finding with what it quotes. The stamp repeats the label a model chose. A flag marks a finding that the synthesis calls contested, or a serious challenge beneath it that still stands. Challenges filed as a note are listed in the inspector. A flag does not mean that the challenge is right.">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @3xl:grid-cols-2">
              {run.findings.map((finding) => (
                <CaseNote key={finding.id} finding={finding} arm={selected.id} />
              ))}
            </div>
          </Section>

          <Section
            title="What the runs recorded"
            lead="Counts of recorded objects. They describe how much was said and what became of it, not whether it is right."
          >
            <OriginBlock origin="experiment">
              <MetricsTable arms={arms} />
            </OriginBlock>
          </Section>

          <Section title={`Participants of run ${selected.id}`}>
            <OriginBlock origin="experiment">
              <DataTable
                label="Participants"
                rows={run.participants}
                rowKey={(p) => p.id}
                columns={[
                  { id: "id", header: "Participant", cell: (p) => <RefLink to={p.id} /> },
                  { id: "status", header: "Status", cell: (p) => (p.status === "dropped" ? "dropped out" : p.status) },
                  { id: "requested", header: "Model requested", cell: (p) => p.requested_model ?? NONE },
                  { id: "reported", header: "Model reported back", cell: (p) => p.reported_models.join(", ") || "not reported" },
                  { id: "confidence", header: "Own confidence", cell: (p) => p.confidence ?? NONE },
                  { id: "statements", header: "Statements", numeric: true, cell: (p) => run.statements.filter((s) => s.participant === p.id).length },
                  { id: "raised", header: "Challenges raised", numeric: true, cell: (p) => run.challenges.filter((c) => c.raised_by === p.id).length },
                ]}
              />
              <p className="mt-2 text-[12px] text-muted-foreground">
                Confidence is what the model said about its own first reading. It is not calibrated.
              </p>
            </OriginBlock>
          </Section>
        </>
      ) : (
        <>
        {!roomy && <div className="mt-10 border-t border-border pt-4">{material}</div>}
        <Section title="Tribunal runs">
          <Empty bordered title="No tribunal run has a result" description="This bundle holds only arms in which one model worked alone, or runs that failed. Their answers are in the benchmark lab." />
        </Section>
        </>
      )}

      <Section
        title="Arms of the benchmark"
        lead={`The same material was given to ${plural(bundle.arms.length, "arm")}. Input tokens include cached ones.`}
        actions={
          <a className={`${link} text-[13px]`} href={href("benchmark")}>
            Compare in the benchmark lab
          </a>
        }
      >
        <OriginBlock origin="experiment">
          <ArmsTable arms={bundle.arms} />
        </OriginBlock>
      </Section>
    </>
  );
}
