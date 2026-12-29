import type { Arm, Total } from "@/lib/bundle-types";
import { hasStopped, stopReason } from "@/lib/effort";
import { dollars, duration, integer } from "@/lib/format";
import { ARM_STATUS } from "@/lib/labels";
import { DataTable } from "./data-table";

const partial = (total: Total) =>
  total.reported < total.of && total.sum !== null ? (
    <span className="block text-[13px] text-muted-foreground">
      {total.reported} of {total.of} attempts
    </span>
  ) : null;

/** Under every number of a run that did not finish. */
const until = (arm: Arm) => (hasStopped(arm) ? <span className="block text-[13px] text-muted-foreground">until it stopped</span> : null);

/** What each arm is and what it took. */
export function ArmsTable({ arms }: { arms: Arm[] }) {
  return (
    <DataTable
      label="Arms of the benchmark"
      rows={arms}
      rowKey={(arm) => arm.id}
      columns={[
        { id: "id", header: "Arm", cell: (arm) => <span className="font-mono text-[13px] whitespace-nowrap">{arm.id}</span> },
        { id: "label", header: "What was done", cell: (arm) => arm.label, className: "min-w-44" },
        {
          id: "status",
          header: "Status",
          cell: (arm) => (
            <>
              {ARM_STATUS[arm.status]}
              {(arm.error || hasStopped(arm)) && <span className="block text-[13px] text-critical [overflow-wrap:anywhere]">{stopReason(arm)}</span>}
            </>
          ),
          className: "min-w-36",
        },
        {
          id: "models",
          header: "Models requested",
          cell: (arm) => arm.participants.map((p) => <span key={p} className="machine block whitespace-nowrap">{p}</span>),
        },
        { id: "calls", header: "Calls", numeric: true, cell: (arm) => integer(arm.calls) },
        { id: "time", header: "Time", numeric: true, cell: (arm) => <>{duration(arm.wall_seconds)}{until(arm)}</> },
        { id: "in", header: "Input tokens", numeric: true, cell: (arm) => <>{integer(arm.input_tokens.sum)}{partial(arm.input_tokens)}{until(arm)}</> },
        { id: "out", header: "Output tokens", numeric: true, cell: (arm) => <>{integer(arm.output_tokens.sum)}{partial(arm.output_tokens)}{until(arm)}</> },
        { id: "cost", header: "Cost", numeric: true, cell: (arm) => <>{dollars(arm.cost_usd.sum)}{partial(arm.cost_usd)}{until(arm)}</> },
      ]}
    />
  );
}
