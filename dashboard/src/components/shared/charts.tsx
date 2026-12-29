/**
 * The two chart primitives: bars that share a zero, and a strip in which every unit is one recorded object. Both are
 * plain HTML with their numbers as text, so they need no table beside them. No axis, no percentage, no gauge.
 */
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Bar {
  id?: string;
  name: ReactNode;
  /** Null: nobody reported it. The row stays and says so. */
  value: number | null;
  /** The number as it is shown. For null, why there is none. */
  text: string;
  /** The strongest fill. At most one bar of a set: the one the text beside it speaks of. */
  marked?: boolean;
  /** The run did not finish: a broken outline instead of a fill. `text` has to say so too. */
  stopped?: boolean;
}

/** `max`: give the same one to sets that are compared with each other. Rows keep the order they come in. */
export function BarSet({ label, bars, max, nameWidth = "9.5rem", className }: { label: string; bars: readonly Bar[]; max?: number; nameWidth?: string; className?: string }) {
  const most = max ?? Math.max(0, ...bars.map((bar) => bar.value ?? 0));
  /** Room behind the longest bar, so that every number can stand at the end of its own. */
  const room = Math.max(...bars.map((bar) => bar.text.length)) + 2;
  return (
    <ul aria-label={label} className={cn("grid gap-3", className)} style={{ "--name": nameWidth, "--room": `${room}ch` } as CSSProperties}>
      {bars.map((bar, i) => (
        <li
          key={bar.id ?? i}
          data-marked={bar.marked || undefined}
          className="type-note grid grid-cols-[minmax(0,1fr)_fit-content(62%)] items-center gap-x-4 gap-y-1.5 text-muted-foreground data-marked:font-medium data-marked:text-strong sm:grid-cols-[var(--name)_minmax(0,1fr)]"
        >
          <span className="min-w-0">{bar.name}</span>
          {/* The number follows its bar; on phones it stands above it, beside the name. */}
          <span className="contents sm:flex sm:items-center sm:gap-3">
            {bar.value !== null && bar.value > 0 && (
              <span aria-hidden className="h-2 max-sm:order-last max-sm:col-span-2 sm:w-(--bar) sm:flex-none" style={{ "--bar": `calc((100% - var(--room)) * ${bar.value / most})` } as CSSProperties}>
                <span className="bar-fill max-sm:w-(--part)" data-stopped={bar.stopped || undefined} style={{ "--part": `${(bar.value / most) * 100}%` } as CSSProperties} />
              </span>
            )}
            <span className={cn("tabular-nums max-sm:text-right", bar.value === null ? "text-faint" : "text-foreground")}>{bar.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export type UnitFill = "solid" | "half" | "soft" | "open" | "dashed" | "marked";

export interface UnitGroup {
  /** What the units of this group are, in words: "quoted from a document". */
  name: string;
  count: number;
  fill: UnitFill;
}

/** Every unit is one object, for example one finding. The legend carries the counts; the strip is drawn for the eye only. */
export function UnitStrip({ groups, height = 26, legend = true, className }: { groups: readonly UnitGroup[]; height?: number; legend?: boolean; className?: string }) {
  const shown = groups.filter((group) => group.count > 0);
  return (
    <div className={className}>
      <div aria-hidden className="flex gap-[3px]" style={{ height }}>
        {shown.flatMap((group) => Array.from({ length: group.count }, (_, i) => <span key={`${group.name}${i}`} className="unit" data-fill={group.fill} />))}
      </div>
      <ul className={cn("type-note mt-3 flex flex-wrap gap-x-4.5 gap-y-1 text-muted-foreground", !legend && "sr-only")}>
        {shown.map((group) => (
          <li key={group.name} className="flex items-center gap-2">
            <span aria-hidden className="flex size-2.5">
              <span className="unit" data-fill={group.fill} />
            </span>
            <span>
              <span className="tabular-nums text-foreground">{group.count}</span> {group.name}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
