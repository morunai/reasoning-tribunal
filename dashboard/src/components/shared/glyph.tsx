/** Small shapes. A shape alone never says anything: it stands beside its word, or on a canvas beside a legend. */
import type { ReactNode } from "react";
import type { EpistemicClass } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";

/** From full to open: the more a dot is filled, the closer the claim stands to quoted words. It is no measure of truth. */
const SHAPE: Record<EpistemicClass, ReactNode> = {
  direct_evidence: <circle cx="8" cy="8" r="6" fill="currentColor" />,
  self_report: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 2a6 6 0 0 0 0 12z" fill="currentColor" stroke="none" />
    </>
  ),
  inference: <circle cx="8" cy="8" r="6" />,
  hypothesis: <circle cx="8" cy="8" r="6" strokeDasharray="0.1 3.04" strokeLinecap="round" strokeWidth="2" />,
  // Two sides to weigh.
  normative: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 2v12" />
    </>
  ),
  unresolved: <circle cx="8" cy="8" r="6" strokeDasharray="4.4 3.14" />,
};

/** What a claim rests on. On a canvas; elsewhere use `ClassWord`, which adds the word. */
export function ClassGlyph({ value, className }: { value: EpistemicClass; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden className={cn("size-3 flex-none", className)}>
      {SHAPE[value]}
    </svg>
  );
}

/** A flag, planted on what a challenge disputes. Filled while the challenge stands. */
export function FlagGlyph({ standing, className }: { standing: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden className={cn("size-3 flex-none", !standing && "text-faint", className)}>
      <path d="M3.5 15V2" />
      <path d="M3.5 2.5h9.5l-2.75 3.25L13 9H3.5z" fill={standing ? "currentColor" : "none"} />
    </svg>
  );
}
