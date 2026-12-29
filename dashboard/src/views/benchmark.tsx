import { useState } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { navigate, useLocation } from "@/app/router";
import { BarPanel } from "@/components/shared/bar-panel";
import { DisclosureLine } from "@/components/shared/disclosure";
import { ViewHeader } from "@/components/shared/layout";
import { Markdown } from "@/components/shared/markdown";
import { MetricsTable } from "@/components/shared/metrics-table";
import { LayerMark } from "@/components/shared/layer-mark";
import { Select } from "@/components/shared/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsList, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import type { TribunalRun } from "@/lib/bundle-types";
import { callsAndTime } from "@/lib/effort";
import { integer, plural } from "@/lib/format";
import { OUTCOME, OUTCOMES } from "@/lib/labels";
import { armAnswer, outcomeCounts, revisedStanding } from "@/lib/selectors";
import { DidNotHelp, Recorded } from "./benchmark/changed";
import { Effort, EffortTables } from "./benchmark/effort";
import { triedText } from "./benchmark/model";
import { wayNames } from "@/lib/ways";

const TABS = ["changed", "record", "answers"] as const;

export function Benchmark() {
  const { params } = useLocation();
  const { arms } = useBundle().bundle;
  const asked = params.get("tab");
  const tab = TABS.find((t) => t === asked) ?? "changed";
  return (
    <>
      <ViewHeader
        title="Benchmark"
        lead={triedText(arms)}
      >
        <DisclosureLine className="mt-2" line="How to read this">
          It shows what each way did with this material, not that one way is better in general. Bars on one chart share one scale and keep the order of the bundle, so the order is no ranking. A letter such as D is the name of a way in the record.
        </DisclosureLine>
      </ViewHeader>
      <Tabs value={tab} onValueChange={(value) => navigate("research/benchmark", { tab: value })}>
        <TabsList aria-label="Parts of the benchmark">
          <TabsTrigger value="changed">Comparison</TabsTrigger>
          <TabsTrigger value="record">Every count</TabsTrigger>
          <TabsTrigger value="answers">Answers side by side</TabsTrigger>
        </TabsList>
        <TabsContent value="changed">
          <Effort />
          <Recorded />
          <DidNotHelp />
          <div className="mt-16">
            <EffortTables />
          </div>
        </TabsContent>
        <TabsContent value="record">
          <Record />
        </TabsContent>
        <TabsContent value="answers">
          <Answers />
        </TabsContent>
      </Tabs>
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
    return <EmptyState title="No run here recorded findings or challenges" description="Only runs in which several models challenge each other do." />;
  }
  const counts = arms.map((arm) => ({ arm, by: outcomeCounts(arm.tribunal.challenges) }));
  const most = Math.max(1, ...counts.flatMap(({ by }) => Object.values(by)));
  const used = OUTCOMES.filter((o) => counts.some(({ by }) => by[o] > 0));
  return (
    <>
      <div className="grid gap-3 @4xl:grid-cols-2">
        {counts.map(({ arm, by }) => (
          <div key={arm.id} className="panel">
            <BarPanel
              title={`What became of the ${plural(arm.tribunal.challenges.length, "challenge")} of run ${arm.id}`}
              // Both runs on one axis: equal lengths are equal counts.
              max={most}
              note={standingNote(arm)}
              rows={used.map((o) => ({ name: OUTCOME[o].label, value: by[o] }))}
              format={integer}
            />
          </div>
        ))}
      </div>
      <div className="mt-10">
        <MetricsTable arms={arms} />
      </div>
    </>
  );
}

function Answers() {
  const { bundle } = useBundle();
  const { arms } = bundle;
  const names = wayNames(arms);
  const first = arms.find((arm) => arm.base_id === "A") ?? arms[0]!;
  const second = arms.find((arm) => arm.id === bundle.bundle.primary_arm) ?? arms.at(-1)!;
  const [chosen, setChosen] = useState([first.id, second.id]);
  return (
    <div className="grid gap-3 @4xl:grid-cols-2">
      {chosen.map((id, side) => {
        const arm = arms.find((a) => a.id === id)!;
        const { text, reason } = armAnswer(arm);
        return (
          <section key={side} aria-label={side ? "Second answer" : "First answer"} className="panel">
            <Select
              className="mb-3"
              label={side ? "Second answer" : "First answer"}
              value={id}
              onChange={(value) => setChosen(chosen.map((c, i) => (i === side ? value : c)))}
              choices={arms.map((a) => ({ value: a.id, code: a.id, label: names.get(a.id)! }))}
            />
            <p className="type-note mb-5 border-b border-border pb-4 text-muted-foreground tabular-nums">
              {callsAndTime(arm)}, {integer(arm.input_tokens.sum)} tokens in, {integer(arm.output_tokens.sum)} out
            </p>
            <LayerMark origin="experiment" className="mb-3" />
            {text ? (
              <Markdown className="prose-compact">{text}</Markdown>
            ) : (
              <div className="measure">
                <p className="font-medium">There is no answer to show.</p>
                <p className="mt-1">{reason}</p>
              </div>
            )}
            <p className="type-note mt-6 border-t border-border pt-4 text-muted-foreground">
              {arm.status === "partial" && "The last complete version before the run stopped. "}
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
