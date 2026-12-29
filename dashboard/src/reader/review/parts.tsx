/** Small parts that both review sections use. */
import type { ReactNode } from "react";
import { useEvidence } from "@/evidence/evidence-context";
import { useBundle } from "@/app/bundle-context";
import { useArmScope } from "@/app/arm-context";
import { cn } from "@/lib/utils";
import type { Standing } from "./model";

/** Words that open their source, without a number: for what the page does not count among its sources. */
export function Opens({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  const { resolver } = useBundle();
  const scope = useArmScope();
  const { open, current } = useEvidence();
  const target = resolver.resolveRef(to, scope);
  if (!target) return <span className={className}>{children}</span>;
  return (
    <button type="button" aria-pressed={current?.id === target.id} onClick={() => open(target.id)} className={cn("cite-phrase pointer-coarse:py-1", className)}>
      {children}
    </button>
  );
}

/** For `LongText`: the line that opens the rest is no louder than the text it belongs to. */
export const QUIET_MORE = "[&_summary]:text-[13px] [&_summary]:text-muted-foreground [&_summary:hover]:text-foreground";

/** `open`: a topic of the account that was not settled at all. */
type Mark = Standing | "open";
const WORD: Record<Mark, string> = { settled: "Closed", unchecked: "Still stands", unlinked: "No challenge linked", open: "Still open" };

/** Full, half, empty, broken: what stands against it. `word` says it to those who cannot see it; leave it out where the word stands beside it. */
export function StandingGlyph({ value, word = false, className }: { value: Mark; word?: boolean; className?: string }) {
  return (
    <>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={cn("size-3 flex-none", className)}>
        <circle cx="8" cy="8" r="6.25" strokeDasharray={value === "unlinked" ? "3 2.6" : undefined} fill={value === "settled" ? "currentColor" : "none"} />
        {value === "unchecked" && <path d="M8 1.75a6.25 6.25 0 0 0 0 12.5z" fill="currentColor" stroke="none" />}
      </svg>
      {word && <span className="sr-only">{WORD[value]}: </span>}
    </>
  );
}

/** The circle and what it means, in one line that may wrap. */
export function Fate({ value, children, className }: { value: Standing; children: ReactNode; className?: string }) {
  return (
    <p className={cn("type-note flex gap-2 text-muted-foreground", className)}>
      <span className="flex h-[1.5em] flex-none items-center text-foreground">
        <StandingGlyph value={value} />
      </span>
      <span>{children}</span>
    </p>
  );
}
