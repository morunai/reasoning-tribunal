import type { ReactNode } from "react";
import type { EpistemicClass, Origin } from "@/lib/bundle-types";
import { EPISTEMIC, ORIGIN } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { ClassGlyph, FlagGlyph } from "./glyph";

/** The label of a layer. Every object on screen has one, on itself or on the block it stands in. */
export function OriginTag({ origin, className }: { origin: Origin; className?: string }) {
  return (
    <span data-origin={origin} title={ORIGIN[origin].explain} className={cn("origin-tag label", className)}>
      {ORIGIN[origin].label}
    </span>
  );
}

/** A block of one layer: a left rule in the layer's colour and line style, plus its label. */
export function OriginBlock({ origin, label = true, children, className }: { origin: Origin; label?: boolean; children: ReactNode; className?: string }) {
  return (
    <div data-origin={origin} className={cn("origin", className)}>
      {label && <OriginTag origin={origin} className="mb-2 block" />}
      {children}
    </div>
  );
}

const stamp = "label inline-flex items-center gap-1.5 border px-1.5 py-px whitespace-nowrap";

/** What a claim rests on, as a stamp: glyph and word. */
export function ClassTag({ value }: { value: EpistemicClass }) {
  return (
    <span title={EPISTEMIC[value].explain} className={stamp} style={{ color: `var(--ep-${value})`, borderColor: `color-mix(in srgb, var(--ep-${value}) 55%, transparent)` }}>
      <ClassGlyph value={value} className="size-2.5" />
      {EPISTEMIC[value].label}
    </span>
  );
}

/** Amber: a dispute that is not settled. Never used for anything else. */
export function FlagTag({ children }: { children: ReactNode }) {
  return (
    <span className={cn(stamp, "border-flag/55 text-flag")}>
      <FlagGlyph standing className="size-2.5" />
      {children}
    </span>
  );
}
