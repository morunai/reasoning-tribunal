/** What every way of asking took. One measure at a time, on one scale, and never a figure that combines them. */
import { useState } from "react";
import { useBundle } from "@/app/bundle-context";
import { ArmsTable } from "@/components/shared/arms-table";
import { BarSet } from "@/components/shared/charts";
import { DataTable } from "@/components/shared/data-table";
import { DisclosureSection } from "@/components/shared/disclosure";
import { LayerMark } from "@/components/shared/layer-mark";
import { StoppedRuns } from "@/components/shared/stopped";
import type { Arm, Total } from "@/lib/bundle-types";
import { hasStopped, reportedFor, stopReason, stoppedText } from "@/lib/effort";
import { bytes, dollars, duration, integer, NONE } from "@/lib/format";
import { ARM_STATUS } from "@/lib/labels";
import { referenceArm } from "@/lib/selectors";
import { wayNames } from "@/lib/ways";
import { multiple, multipleText, tokenMultiple, type Multiple } from "./model";

interface Measure {
  id: string;
  label: string;
  value: (arm: Arm) => number | null;
  format: (value: number) => string;
  /** Set for sums that can cover some of the attempts only. */
  total?: (arm: Arm) => Total;
  note: string;
}

const MEASURES: Measure[] = [
  { id: "time", label: "Time taken", value: (a) => a.wall_seconds, format: duration, note: "From start to end. Calls of one stage ran at the same time, and caching can favour later runs." },
  { id: "out", label: "Tokens written", value: (a) => a.output_tokens.sum, format: integer, total: (a) => a.output_tokens, note: "Everything the models wrote, rejected replies included." },
  { id: "in", label: "Tokens read", value: (a) => a.input_tokens.sum, format: integer, total: (a) => a.input_tokens, note: "Everything sent to the models. Token counts include cached input and are not cost." },
  { id: "calls", label: "Model calls", value: (a) => a.calls, format: integer, note: "Requests to a model. A repetition after a rejected reply is an attempt, not a call." },
  { id: "cost", label: "Cost reported", value: (a) => a.cost_usd.sum, format: dollars, total: (a) => a.cost_usd, note: "Only what a provider reported. A sum that covers some of the attempts is not the whole cost." },
];

function barText(measure: Measure, arm: Arm): string {
  const value = measure.value(arm);
  if (arm.status === "not_run") return ARM_STATUS.not_run;
  const text = value === null ? null : [measure.format(value), reportedFor(measure.total?.(arm))].filter(Boolean).join(" ");
  return hasStopped(arm) ? stoppedText(text, measure.id === "time" ? "after" : "at") : (text ?? "not reported");
}

const ArmTitle = ({ arm, names }: { arm: Arm; names: ReadonlyMap<string, string> }) => (
  <>
    {names.get(arm.id)} <span className="machine ml-1 font-normal text-faint">{arm.id}</span>
  </>
);

export function Effort() {
  const { bundle } = useBundle();
  const { arms } = bundle;
  const [chosen, setChosen] = useState("time");
  const measure = MEASURES.find((m) => m.id === chosen)!;
  const names = wayNames(arms);
  const main = arms.find((arm) => arm.id === bundle.bundle.primary_arm) ?? arms.at(-1)!;
  return (
    <section aria-labelledby="effort">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="effort" className="type-section">
          What each way took
        </h2>
        <LayerMark origin="experiment">Measured by the run</LayerMark>
      </div>
      <div className="panel overflow-hidden p-0!">
        <div role="group" aria-label="Measure" className="grid grid-cols-2 overflow-hidden border-b border-border @lg:grid-cols-6 @4xl:grid-cols-5">
          {MEASURES.map((m) => {
            const value = m.value(main);
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={m.id === chosen}
                onClick={() => setChosen(m.id)}
                // One row of five; narrower, three and two, on phones two by two with the last alone.
                className="relative -mt-px -ml-px min-w-0 border-t border-l border-border px-5 py-4 text-left outline-offset-[-3px] transition-colors duration-(--dur-state) @max-lg:last:col-span-2 @lg:col-span-2 @lg:nth-[n+4]:col-span-3 @4xl:col-span-1 @4xl:nth-[n+4]:col-span-1 hover:bg-muted aria-pressed:bg-raise aria-pressed:after:absolute aria-pressed:after:inset-x-0 aria-pressed:after:bottom-0 aria-pressed:after:h-0.5 aria-pressed:after:bg-primary-fill @4xl:px-6 @4xl:py-5"
              >
                <span className="label block text-muted-foreground">{m.label}</span>
                <span className="mt-1.5 block text-[20px] leading-tight font-semibold tracking-[-0.03em] text-strong">{value === null ? NONE : m.format(value)}
                  {reportedFor(m.total?.(main)) && <span className="type-note ml-2 font-normal tracking-normal text-muted-foreground">{reportedFor(m.total?.(main))}</span>}
                </span>
                <span className="type-note mt-1 block text-faint">{wayNames(arms, { short: true }).get(main.id)}{hasStopped(main) && ", until it stopped"}</span>
              </button>
            );
          })}
        </div>
        <div className="px-5 py-6 @4xl:px-6 @4xl:py-7">
          <BarSet
            label={`${measure.label}, every way of asking`}
            nameWidth="15rem"
            className="gap-4"
            bars={arms.map((arm) => ({ id: arm.id, name: <ArmTitle arm={arm} names={names} />, value: measure.value(arm), text: barText(measure, arm), marked: arm === main, stopped: hasStopped(arm) }))}
          />
          <StoppedRuns arms={arms} names={names} className="mt-6" />
        </div>
        <p className="type-note border-t border-border px-5 py-3.5 text-muted-foreground @4xl:px-6">
          <span className="text-foreground">This is effort, not how good the answer was.</span> {measure.note}
        </p>
      </div>
    </section>
  );
}

const Times = ({ value, partial }: Multiple) =>
  value === null ? (
    NONE
  ) : (
    <>
      {multipleText(value)}
      {partial && <span className="type-note block font-sans whitespace-normal text-faint">{partial}</span>}
    </>
  );

/** Plain multiples of arm A, one measure per column. Never one number for all of them. */
function Multiples() {
  const { arms } = useBundle().bundle;
  const names = wayNames(arms);
  const reference = referenceArm(arms);
  if (!reference) return <p className="text-muted-foreground">Arm A has no complete result in this bundle, so there is nothing to compare with.</p>;
  return (
    <>
      <p className="measure type-note mb-3 text-muted-foreground">
        Arm A is one call to one model (<span className="machine">{reference.participants.join(", ")}</span>). 2× means twice as much. Arms with another model differ in more than the method.{arms.some(hasStopped) && " A run that stopped has no multiple, because what it would have taken to the end is not known."}
      </p>
      <DataTable
        label="Effort relative to arm A"
        rows={arms}
        rowKey={(arm) => arm.id}
        marked={(arm) => arm.kind === "tribunal"}
        columns={[
          { id: "arm", header: "Way of asking", cell: (arm) => <ArmTitle arm={arm} names={names} />, className: "min-w-52" },
          { id: "calls", header: "Calls", numeric: true, cell: (arm) => (hasStopped(arm) ? "stopped" : multipleText(multiple(arm.calls, reference.calls))) },
          { id: "in", header: "Tokens read", numeric: true, cell: (arm) => (hasStopped(arm) ? "stopped" : <Times {...tokenMultiple(arm.input_tokens, reference.input_tokens)} />) },
          { id: "out", header: "Tokens written", numeric: true, cell: (arm) => (hasStopped(arm) ? "stopped" : <Times {...tokenMultiple(arm.output_tokens, reference.output_tokens)} />) },
          { id: "time", header: "Time", numeric: true, cell: (arm) => (hasStopped(arm) ? "stopped" : multipleText(multiple(arm.wall_seconds, reference.wall_seconds))) },
        ]}
      />
    </>
  );
}

/** Every number behind the bars, as tables. */
export function EffortTables() {
  const { arms } = useBundle().bundle;
  return (
    <div className="border-b border-border">
      <DisclosureSection title="Compared with one call" hint="how many times as much as arm A" origin="experiment">
        <Multiples />
      </DisclosureSection>
      <DisclosureSection title="Every number" hint="models, status, tokens, attempts, rejections, cost" origin="experiment">
        <p className="measure type-note mb-3 text-muted-foreground">A sum covers only the attempts for which the provider reported a value. Where that is not all of them, the table says how many.</p>
        <ArmsTable arms={arms} />
        <h3 className="mt-8 mb-1 text-[16px] font-medium">Attempts and cost</h3>
        <p className="measure type-note mb-3 text-muted-foreground">An attempt is rejected when the reply breaks a rule; the model is then asked again. A tribunal reply has more rules to break than a single model's reply.</p>
        <DataTable
          label="Attempts, rejections and cost"
          rows={arms}
          rowKey={(arm) => arm.id}
          columns={[
            { id: "arm", header: "Arm", cell: (arm) => <><span className="machine">{arm.id}</span>{hasStopped(arm) && <span className="block text-muted-foreground">{ARM_STATUS[arm.status]}</span>}</> },
            { id: "calls", header: "Calls", numeric: true, cell: (arm) => integer(arm.calls) },
            { id: "attempts", header: "Attempts", numeric: true, cell: (arm) => integer(arm.attempts) },
            { id: "rejected", header: "Rejected", numeric: true, cell: (arm) => integer(arm.rejected) },
            { id: "failed", header: "Failed", numeric: true, cell: (arm) => integer(arm.failed) },
            { id: "largest", header: "Largest request", numeric: true, cell: (arm) => bytes(arm.largest_request_bytes) },
            { id: "cost", header: "Cost", numeric: true, cell: (arm) => dollars(arm.cost_usd.sum) },
            { id: "from", header: "Cost reported for", numeric: true, cell: (arm) => `${arm.cost_usd.reported} of ${arm.cost_usd.of} attempts` },
            { id: "error", header: "Error", cell: (arm) => (arm.error || hasStopped(arm) ? stopReason(arm) : "none"), className: "min-w-40" },
          ]}
        />
      </DisclosureSection>
    </div>
  );
}
