/** Status glyphs. The shape alone tells the class, so colour is never the only signal. */
import type { ReactNode } from "react";
import type { EpistemicClass } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";

const SHAPE: Record<EpistemicClass, ReactNode> = {
  // Filled hexagon: words that are in a document.
  direct_evidence: <path d="M8 1.5 13.6 4.75v6.5L8 14.5l-5.6-3.25v-6.5z" fill="currentColor" />,
  // Circle with a core: one person's account.
  self_report: (
    <>
      <circle cx="8" cy="8" r="6" />
      <circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  // Triangle: a step from something to something.
  inference: <path d="M8 2.2 14.2 13.4H1.8z" />,
  // Open diamond.
  hypothesis: <path d="M8 1.4 14.6 8 8 14.6 1.4 8z" />,
  // Square with a diagonal: two sides to weigh.
  normative: <path d="M2.5 2.5h11v11h-11zM2.5 13.5l11-11" />,
  // Broken circle: not closed.
  unresolved: <circle cx="8" cy="8" r="6" strokeDasharray="4.4 3.14" />,
};

/** The glyph only. For drawing on a canvas; elsewhere use `ClassTag`, which adds the word. */
export function ClassGlyph({ value, className }: { value: EpistemicClass; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={cn("size-3 flex-none", className)} style={{ color: `var(--ep-${value})` }}>
      {SHAPE[value]}
    </svg>
  );
}

/** A flag, planted on what a challenge disputes. Filled while the challenge stands. */
export function FlagGlyph({ standing, className }: { standing: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={cn("size-3 flex-none", standing ? "text-flag" : "text-muted-foreground", className)}>
      <path d="M3 15V1.5" />
      <path d="M3 2h10l-3 3.25 3 3.25H3z" fill={standing ? "currentColor" : "none"} />
    </svg>
  );
}
