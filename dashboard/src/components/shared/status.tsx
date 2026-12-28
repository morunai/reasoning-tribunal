/**
 * The second axis of an object: its status, as glyph and word. The first axis, the layer, is told by its edge (layer-mark.tsx).
 * No status says that something is true, so none is green.
 */
import type { ReactNode } from "react";
import { OBJECT_STATUS, type ObjectStatus } from "@/lib/labels";
import { cn } from "@/lib/utils";

const SHAPE: Record<ObjectStatus, ReactNode> = {
  // A block on the ground: it was not moved.
  established: (
    <>
      <path d="M4 3.5h8v7H4z" fill="currentColor" />
      <path d="M1.5 13.5h13" />
    </>
  ),
  // The planted flag, as in FlagGlyph.
  contested: (
    <>
      <path d="M3 15V1.5" />
      <path d="M3 2h10l-3 3.25 3 3.25H3z" fill="currentColor" />
    </>
  ),
  // The broken circle, as in ClassGlyph.
  unresolved: <circle cx="8" cy="8" r="6" strokeDasharray="4.4 3.14" />,
  rejected: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />,
};

/** The glyph only, for a canvas with a legend. Elsewhere use `StatusWord`. */
export function StatusGlyph({ status, className }: { status: ObjectStatus; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={cn("size-3 flex-none", className)}>
      {SHAPE[status]}
    </svg>
  );
}

/** `children` replaces the word, for example "Still stands" with the flag of `contested`. */
export function StatusWord({ status, children, className }: { status: ObjectStatus; children?: ReactNode; className?: string }) {
  return (
    <span data-status={status} title={OBJECT_STATUS[status].explain} className={cn("status-word label", className)}>
      <StatusGlyph status={status} />
      {children ?? OBJECT_STATUS[status].label}
    </span>
  );
}
