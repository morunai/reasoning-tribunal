/** How many excerpts were selected per week, and the control for the period that the lanes show. */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { axisTicks, scale } from "./layout";
import { clampPeriod, isoDay, weekStart, type Gap, type Period, type Week } from "./model";
import { useWidth } from "./use-width";

const HEIGHT = 72;
const EDGE = 14;

export const hatch = "repeating-linear-gradient(135deg, var(--border) 0 1px, transparent 1px 6px)";
export const gapText = ({ from, to, weeks }: Gap) => `${isoDay(from)} to ${isoDay(to)} (${plural(weeks, "week")})`;

export function Strip({ weeks, most, gaps, period, bounds, onChange }: { weeks: Week[]; /** Largest count without filters, so that a filter only lowers bars. */ most: number; gaps: Gap[]; period: Period; bounds: Period; onChange: (next: Period) => void }) {
  const [box, width] = useWidth();
  const start = useRef<number | null>(null);
  const [draft, setDraft] = useState<Period | null>(null);
  const shown = draft ?? period;
  const x = scale(bounds, width, EDGE, EDGE);
  const top = 18;
  const high = (count: number) => (count / most) * (HEIGHT - top);

  const dayAt = (clientX: number) => {
    const left = box.current!.getBoundingClientRect().left;
    const share = (clientX - left - EDGE) / Math.max(1, width - 2 * EDGE);
    return Math.min(bounds.to, Math.max(bounds.from, Math.floor(bounds.from + share * (bounds.to + 1 - bounds.from))));
  };
  /** Whole weeks between two days, either way round. */
  const between = (a: number, b: number) => clampPeriod({ from: Math.max(bounds.from, weekStart(Math.min(a, b))), to: Math.min(bounds.to, weekStart(Math.max(a, b)) + 6) }, bounds);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("[role=slider]")) return;
    start.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (start.current !== null && Math.abs(event.clientX - start.current) > 4) setDraft(between(dayAt(start.current), dayAt(event.clientX)));
  };
  const end = (keep: boolean) => {
    if (keep && draft) onChange(draft);
    start.current = null;
    setDraft(null);
  };

  const step = (edge: "from" | "to", event: KeyboardEvent) => {
    const by = { ArrowLeft: -7, ArrowDown: -7, ArrowRight: 7, ArrowUp: 7, PageDown: -28, PageUp: 28, Home: -Infinity, End: Infinity }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const [low, high] = edge === "from" ? [bounds.from, period.to] : [period.from, bounds.to];
    onChange({ ...period, [edge]: Math.min(high, Math.max(low, period[edge] + by)) });
  };

  return (
    <div>
      <div
        ref={box}
        className="relative touch-pan-y overflow-hidden rounded-panel border border-border bg-panel select-none"
        style={{ height: HEIGHT + 24 }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
      >
        {width > 0 && (
          <>
            <div aria-hidden>
              {gaps.map((gap) => {
                const [left, right] = [Math.max(EDGE, x(gap.from)), Math.min(width - EDGE, x(gap.to + 1))];
                return <div key={gap.from} title={`No excerpt: ${gapText(gap)}`} className="absolute top-0 border-x border-border-strong/50" style={{ left, width: Math.max(1, right - left), height: HEIGHT, background: hatch }} />;
              })}
              {weeks.map(({ start: monday, count }) => {
                if (!count) return null;
                const left = Math.max(EDGE, x(monday));
                const right = Math.min(width - EDGE, x(monday + 7));
                return (
                  <div
                    key={monday}
                    title={`Week of ${isoDay(monday)}: ${plural(count, "excerpt")}`}
                    className="absolute"
                    style={{ left, width: Math.max(1, right - left - (right - left > 5 ? 1 : 0)), height: high(count), top: HEIGHT - high(count), background: "var(--chart)" }}
                  />
                );
              })}
              <div className="absolute inset-x-0 border-t border-border-strong" style={{ top: HEIGHT }} />
              {axisTicks(bounds, width / 88).map(({ at, label }) => (
                <span key={at} className="absolute border-l border-border-strong pl-1 font-mono text-[11px] whitespace-nowrap text-muted-foreground" style={{ left: Math.min(x(at), width - label.length * 7 - 6), top: HEIGHT + 3 }}>
                  {label}
                </span>
              ))}
              {/* What lies outside the period steps back. */}
              <div className="pointer-events-none absolute top-0 left-0 bg-background/70" style={{ width: x(shown.from), height: HEIGHT }} />
              <div className="pointer-events-none absolute top-0 right-0 bg-background/70" style={{ left: x(shown.to + 1), height: HEIGHT }} />
              <div className="pointer-events-none absolute top-0 border-y-2 border-primary-fill" style={{ left: x(shown.from), width: x(shown.to + 1) - x(shown.from), height: HEIGHT }} />
              <span className="absolute top-[3px] left-4 bg-panel px-1 text-[12.5px] leading-[14px] text-muted-foreground">full height: {plural(most, "excerpt")} in one week</span>
            </div>
            {(["from", "to"] as const).map((edge) => (
              <div
                key={edge}
                role="slider"
                tabIndex={0}
                aria-label={edge === "from" ? "First day shown" : "Last day shown"}
                aria-valuemin={edge === "from" ? bounds.from : period.from}
                aria-valuemax={edge === "from" ? period.to : bounds.to}
                aria-valuenow={period[edge]}
                aria-valuetext={isoDay(period[edge])}
                onKeyDown={(event) => step(edge, event)}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                  const day = dayAt(event.clientX);
                  onChange({ ...period, [edge]: edge === "from" ? Math.min(day, period.to) : Math.max(day, period.from) });
                }}
                className={cn("absolute top-0 flex w-6 cursor-ew-resize touch-none items-center", edge === "from" ? "justify-end" : "justify-start")}
                style={{ left: edge === "from" ? x(shown.from) - 22 : x(shown.to + 1) - 2, height: HEIGHT }}
              >
                <span className={cn("h-7 w-2 rounded-[3px] border border-primary-fill bg-background", edge === "from" ? "border-r-2" : "border-l-2")} />
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
