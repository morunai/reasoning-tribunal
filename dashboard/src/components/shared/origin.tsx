import type { HTMLAttributes, ReactNode } from "react";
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

/** The layer of a whole view, which can hold several. */
export function LayerTag({ layer, className }: { layer: Origin | "mixed"; className?: string }) {
  return layer === "mixed" ? <span className={cn("label text-foreground", className)}>Several layers, each marked</span> : <OriginTag origin={layer} className={className} />;
}

/** A block of one layer: a left rule in the layer's colour and line style, plus its label. For single objects: `LayerObject`. */
export function OriginBlock({ origin, label = true, children, className }: { origin: Origin; label?: boolean; children: ReactNode; className?: string }) {
  return (
    <div data-origin={origin} className={cn("origin", className)}>
      {label && <OriginTag origin={origin} className="mb-2 block" />}
      {children}
    </div>
  );
}

/**
 * One object with its layer told by line: a solid left rule and a cut corner for what the run recorded, a dashed outline
 * for what was written after it, a double rule for a recommendation. `selected` lifts it and puts the brackets around it.
 * The label stands at the foot; `label={false}` only where the object carries an `OriginTag` of its own.
 */
export function LayerObject({
  origin,
  selected = false,
  label = true,
  as: Tag = "article",
  children,
  className,
  ...rest
}: { origin: Origin; selected?: boolean; label?: boolean; as?: "article" | "div" | "section" | "li"; children: ReactNode } & Omit<HTMLAttributes<HTMLElement>, "children">) {
  return (
    <Tag data-origin={origin} data-selected={selected || undefined} className={cn("object", selected && "brackets", className)} {...rest}>
      {children}
      {label && <OriginTag origin={origin} className="mt-3 block" />}
    </Tag>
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

/** Amber: a dispute that is not settled. Never used for anything else. `StatusTag` is the same without a frame. */
export function FlagTag({ children }: { children: ReactNode }) {
  return (
    <span className={cn(stamp, "border-flag/55 text-flag")}>
      <FlagGlyph standing className="size-2.5" />
      {children}
    </span>
  );
}
