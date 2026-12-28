import { useState } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { navigate, useLocation } from "@/app/router";
import { ArmsTable } from "@/components/shared/arms-table";
import { BarPanel } from "@/components/shared/bar-panel";
import { DataTable } from "@/components/shared/data-table";
import { Section, ViewHeader } from "@/components/shared/layout";
import { Markdown } from "@/components/shared/markdown";
import { MetricsTable } from "@/components/shared/metrics-table";
import { OriginBlock } from "@/components/shared/origin";
import { Select } from "@/components/shared/select";
import { Empty } from "@/components/ui/knowns/empty";
import { Tabs, TabsList, TabsContent, TabsTrigger } from "@/components/ui/knowns/tabs";
import type { Arm, TribunalRun } from "@/lib/bundle-types";
import { bytes, dollars, duration, integer, plural, ratio } from "@/lib/format";
import { OUTCOME, OUTCOMES } from "@/lib/labels";
import { armAnswer, outcomeCounts, referenceArm, revisedStanding } from "@/lib/selectors";
import { DecisionStudyTab } from "./decision-study";

const TABS = ["cost", "record", "answers", "study"] as const;

export function Benchmark() {
  const { params } = useLocation();
  const asked = params.get("tab");
  const tab = TABS.find((t) => t === asked) ?? "cost";
  return (
    <>
      <ViewHeader
        title="Benchmark lab"
        lead="The same material was put to the models in different ways. This is one case, run once. It shows what each arm did with this material, not that one way is better in general."
      />
      <Tabs value={tab} onValueChange={(value) => navigate("benchmark", { tab: value })} draggable={false}>
        <TabsList aria-label="Parts of the benchmark lab" flush>
          <TabsTrigger value="cost">Effort</TabsTrigger>
          <TabsTrigger value="record">Findings and challenges</TabsTrigger>
          <TabsTrigger value="answers">Answers side by side</TabsTrigger>
          <TabsTrigger value="study">Decision Study</TabsTrigger>
        </TabsList>
        <TabsContent value="cost">
          <Effort />
        </TabsContent>
        <TabsContent value="record">
          <Record />
        </TabsContent>
        <TabsContent value="answers">
          <Answers />
        </TabsContent>
        <TabsContent value="study">
          <DecisionStudyTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Effort() {
  const { arms } = useBundle().bundle;
  const reference = referenceArm(arms);
  const rows = (value: (arm: Arm) => number | null) => arms.map((arm) => ({ name: arm.id, value: value(arm) }));
  const seconds = (value: number | null) => (value === null ? "–" : value.toFixed(1));
  return (
    <>
      <OriginBlock origin="experiment" className="mt-5">
        <div className="grid gap-x-12 gap-y-9 @5xl:grid-cols-2">
          <BarPanel title="Input tokens" unit="tokens" note="Everything sent to the models, cached parts included." rows={rows((a) => a.input_tokens.sum)} format={integer} />
          <BarPanel title="Output tokens" unit="tokens" note="Everything the models wrote, rejected replies included." rows={rows((a) => a.output_tokens.sum)} format={integer} />
          <BarPanel title="Running time" unit="seconds" note="Start to end. Calls of one stage run at the same time. Caching can favour later arms." rows={rows((a) => a.wall_seconds)} format={seconds} />
          <BarPanel title="Calls" unit="calls" note="Requests to a model. Repetitions after a rejected reply are listed below as attempts." rows={rows((a) => a.calls)} format={integer} />
        </div>
      </OriginBlock>

      <Section title="All arms" lead="A sum covers only the calls for which the provider reported a value. Where that is not all of them, the table says how many.">
        <OriginBlock origin="experiment">
          <ArmsTable arms={arms} />
        </OriginBlock>
      </Section>

      <Section
        title="Relative to arm A"
        lead={
          reference
            ? `Arm A is one call to one model (${reference.participants.join(", ")}). A ratio of 2.0× means twice as much as arm A. Arms with another model differ in more than the method. More effort is not a better result.`
            : undefined
        }
      >
        {reference ? (
          <OriginBlock origin="experiment">
            <DataTable
              label="Effort relative to arm A"
              rows={arms}
              rowKey={(arm) => arm.id}
              columns={[
                { id: "arm", header: "Arm", cell: (arm) => <span className="font-mono text-[12px]">{arm.id}</span> },
                { id: "in", header: "Input tokens", numeric: true, cell: (arm) => ratio(arm.input_tokens.sum, reference.input_tokens.sum) },
                { id: "out", header: "Output tokens", numeric: true, cell: (arm) => ratio(arm.output_tokens.sum, reference.output_tokens.sum) },
                { id: "time", header: "Time", numeric: true, cell: (arm) => ratio(arm.wall_seconds, reference.wall_seconds) },
                { id: "calls", header: "Calls", numeric: true, cell: (arm) => ratio(arm.calls, reference.calls) },
              ]}
            />
          </OriginBlock>
        ) : (
          <p className="text-muted-foreground">Arm A has no complete result in this bundle, so there is nothing to compare with.</p>
        )}
      </Section>

      <Section title="Attempts and cost" lead="An attempt is rejected when the reply breaks a rule; the model is then asked again. A tribunal reply has more rules to break than a single model's reply.">
        <OriginBlock origin="experiment">
          <DataTable
            label="Attempts, rejections and cost"
            rows={arms}
            rowKey={(arm) => arm.id}
            columns={[
              { id: "arm", header: "Arm", cell: (arm) => <span className="font-mono text-[12px]">{arm.id}</span> },
              { id: "calls", header: "Calls", numeric: true, cell: (arm) => integer(arm.calls) },
              { id: "attempts", header: "Attempts", numeric: true, cell: (arm) => integer(arm.attempts) },
              { id: "rejected", header: "Rejected", numeric: true, cell: (arm) => integer(arm.rejected) },
              { id: "failed", header: "Failed", numeric: true, cell: (arm) => integer(arm.failed) },
              { id: "largest", header: "Largest request", numeric: true, cell: (arm) => bytes(arm.largest_request_bytes) },
              { id: "cost", header: "Cost", numeric: true, cell: (arm) => dollars(arm.cost_usd.sum) },
              { id: "from", header: "Cost reported for", numeric: true, cell: (arm) => `${arm.cost_usd.reported} of ${arm.cost_usd.of} calls` },
              { id: "error", header: "Error", cell: (arm) => (arm.error ? `${arm.error.kind}: ${arm.error.message}` : "none"), className: "min-w-40" },
            ]}
          />
        </OriginBlock>
      </Section>
    </>
  );
}

/** What the outcomes do not show: a revision ends the exchange, not always the challenge. */
function standingNote({ label, tribunal }: { label: string; tribunal: TribunalRun }): string {
  const revised = revisedStanding(tribunal);
  return `${label}. ${tribunal.challenges.filter((c) => c.standing).length} still stand${revised ? `, ${revised} of them after a revision that nobody checked again` : ""}.`;
}

function Record() {
  const { arms } = useArms();
  if (!arms.length) {
    return <Empty bordered className="mt-5" title="No tribunal run has a result" description="Findings and challenges are recorded only by tribunal arms." />;
  }
  const counts = arms.map((arm) => ({ arm, by: outcomeCounts(arm.tribunal.challenges) }));
  const most = Math.max(1, ...counts.flatMap(({ by }) => Object.values(by)));
  const used = OUTCOMES.filter((o) => counts.some(({ by }) => by[o] > 0));
  return (
    <OriginBlock origin="experiment" className="mt-5">
      <div className="grid gap-x-12 gap-y-9 @5xl:grid-cols-2">
        {counts.map(({ arm, by }) => (
          <BarPanel
            key={arm.id}
            title={`What became of the ${plural(arm.tribunal.challenges.length, "challenge")} of run ${arm.id}`}
            unit="challenges"
            // Both runs on one axis: equal lengths are equal counts.
            max={most}
            note={standingNote(arm)}
            rows={used.map((o) => ({ name: OUTCOME[o].label, value: by[o] }))}
            format={integer}
          />
        ))}
      </div>
      <div className="mt-9">
        <MetricsTable arms={arms} />
      </div>
    </OriginBlock>
  );
}

function Answers() {
  const { bundle } = useBundle();
  const { arms } = bundle;
  const first = arms.find((arm) => arm.base_id === "A") ?? arms[0]!;
  const second = arms.find((arm) => arm.id === bundle.bundle.primary_arm) ?? arms.at(-1)!;
  const [chosen, setChosen] = useState([first.id, second.id]);
  return (
    <div className="mt-5 grid gap-x-10 gap-y-10 lg:grid-cols-2">
      {chosen.map((id, side) => {
        const arm = arms.find((a) => a.id === id)!;
        const { text, reason } = armAnswer(arm);
        return (
          <section key={side} aria-label={side ? "Second answer" : "First answer"} className="min-w-0">
            <Select
              className="mb-3"
              label={side ? "Second answer" : "First answer"}
              value={id}
              onChange={(value) => setChosen(chosen.map((c, i) => (i === side ? value : c)))}
              choices={arms.map((a) => ({ value: a.id, code: a.id, label: a.label }))}
            />
            <p className="mb-3 text-[12px] text-muted-foreground tabular-nums">
              {plural(arm.calls, "call")}, {duration(arm.wall_seconds)}, {integer(arm.input_tokens.sum)} tokens in, {integer(arm.output_tokens.sum)} out
            </p>
            <OriginBlock origin="experiment">
              {text ? (
                <Markdown className="prose-compact">{text}</Markdown>
              ) : (
                <div className="measure">
                  <p className="font-medium">There is no answer to show.</p>
                  <p className="mt-1">{reason}</p>
                </div>
              )}
            </OriginBlock>
            <p className="mt-3 text-[12px] text-muted-foreground">
              {arm.tribunal
                ? "The answer of the synthesis only. Its findings, dissent and audit are in the research report."
                : arm.output_source === "eval"
                  ? "The neutral copy made for scoring: names of models are replaced."
                  : arm.output_source === "arm"
                    ? "The raw output. There is no neutral copy."
                    : ""}
            </p>
          </section>
        );
      })}
    </div>
  );
}
