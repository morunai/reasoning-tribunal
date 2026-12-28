import type { Arm, TribunalRun } from "@/lib/bundle-types";
import { METRICS } from "@/lib/selectors";
import { integer } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Counts per tribunal run. Every number stands next to what it counts and what it does not show. */
export function MetricsTable({ arms }: { arms: (Arm & { tribunal: TribunalRun })[] }) {
  const head = "py-1.5 pr-5 label text-left align-bottom text-muted-foreground";
  return (
    <div role="region" aria-label="Counts per run" tabIndex={0} className="overflow-x-auto">
      <table className="w-full sm:min-w-[44rem] border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-border-strong">
            <th scope="col" className={head}>
              <span className="sr-only">Measure</span>
            </th>
            {arms.map((arm) => (
              <th key={arm.id} scope="col" className={cn(head, "num w-14")}>
                Run {arm.id}
              </th>
            ))}
            <th scope="col" className={cn(head, "max-sm:hidden")}>
              What it counts
            </th>
            <th scope="col" className={cn(head, "max-sm:hidden")}>
              What it does not show
            </th>
          </tr>
        </thead>
        {METRICS.map(({ group, metrics }) => (
          <tbody key={group} className="border-b border-border-strong last:border-b-0">
            <tr>
              <th scope="rowgroup" colSpan={arms.length + 3} className="label pt-5 pb-1.5 text-left text-muted-foreground">
                {group}
              </th>
            </tr>
            {metrics.map((metric) => {
              const values = arms.map((arm) => metric.value(arm.tribunal));
              // A kind of outcome that no run had is left out, except the one that readers look for.
              if (metric.part && metric.id !== "unanswered" && values.every((v) => v === 0)) return null;
              return (
                <tr key={metric.id} className="border-t border-border">
                  <th scope="row" className={cn("py-1.5 sm:min-w-44 pr-5 text-left align-top font-medium", metric.part && "pl-4 font-normal")}>
                    {metric.label}
                    {/* On narrow screens the notes stand under the name instead of in their own columns. */}
                    <span className="mt-0.5 block text-[12px] font-normal text-muted-foreground sm:hidden">
                      {metric.counts} Does not show: {metric.not.charAt(0).toLowerCase() + metric.not.slice(1)}
                    </span>
                  </th>
                  {values.map((value, i) => (
                    <td key={arms[i]!.id} className="num py-1.5 pr-5 align-top font-medium">
                      {integer(value)}
                    </td>
                  ))}
                  <td className="min-w-48 py-1.5 max-sm:hidden pr-5 align-top text-muted-foreground">{metric.counts}</td>
                  <td className="min-w-48 py-1.5 max-sm:hidden align-top text-muted-foreground">{metric.not}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
