/** Under every comparison of effort: which runs stopped, why, and what their numbers therefore are not. */
import type { Arm } from "@/lib/bundle-types";
import { hasStopped, stopReason } from "@/lib/effort";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

export function StoppedRuns({ arms, names, className }: { arms: readonly Arm[]; names: ReadonlyMap<string, string>; className?: string }) {
  const stopped = arms.filter(hasStopped);
  if (!stopped.length) return null;
  const one = stopped.length === 1;
  return (
    <div className={cn("type-note text-muted-foreground", className)}>
      <p>
        <span className="font-medium text-foreground">{plural(stopped.length, "run")} stopped before the end.</span> The numbers of {one ? "that run" : "those runs"} are what was used until then, not the cost of a finished run.
      </p>
      <ul aria-label="Runs that stopped" className="mt-1.5 space-y-1">
        {stopped.map((arm) => (
          <li key={arm.id} className="[overflow-wrap:anywhere]">
            <span className="text-foreground">{names.get(arm.id)}.</span> {stopReason(arm)}
          </li>
        ))}
      </ul>
    </div>
  );
}
