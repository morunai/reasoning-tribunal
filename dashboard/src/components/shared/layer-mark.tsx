/** The first axis of everything on screen: where it comes from. Told by an edge and a word, never by colour. */
import type { HTMLAttributes, ReactNode } from "react";
import type { EpistemicClass, Origin } from "@/lib/bundle-types";
import { EPISTEMIC, ORIGIN } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { ClassGlyph } from "./glyph";

/** The small square and the word. `children` replaces the word where a fuller one is needed: "Recorded by the run, word for word". */
export function LayerMark({ origin, children, className }: { origin: Origin; children?: ReactNode; className?: string }) {
  return (
    <span data-origin={origin} title={ORIGIN[origin].explain} className={cn("layer-mark label", className)}>
      {children ?? ORIGIN[origin].label}
    </span>
  );
}

/** The layer of a whole tool, which can hold several. */
export function ViewLayer({ layer, className }: { layer: Origin | "mixed"; className?: string }) {
  return layer === "mixed" ? <span className={cn("label text-muted-foreground", className)}>Several layers, each marked</span> : <LayerMark origin={layer} className={className} />;
}

/** A passage of text or a table of one layer: its rule at the left, and its label. For single objects: `LayerObject`. */
export function LayerBlock({ origin, label = true, children, className }: { origin: Origin; label?: boolean; children: ReactNode; className?: string }) {
  return (
    <div data-origin={origin} className={cn("layer-block", className)}>
      {label && <LayerMark origin={origin} className="mb-2 flex" />}
      {children}
    </div>
  );
}

/** One object in a frame whose edge tells its layer. The label stands at the foot; `label={false}` only where the object has a `LayerMark` of its own. */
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
    <Tag data-origin={origin} data-selected={selected || undefined} className={cn("object", className)} {...rest}>
      {children}
      {label && <LayerMark origin={origin} className="mt-3 flex" />}
    </Tag>
  );
}

/** What a claim rests on, as shape and word. `plain`: in the words of the Reader. */
export function ClassWord({ value, plain = false, className }: { value: EpistemicClass; plain?: boolean; className?: string }) {
  return (
    <span title={EPISTEMIC[value].explain} className={cn("status-word label", className)}>
      <ClassGlyph value={value} />
      {plain ? EPISTEMIC[value].plain : EPISTEMIC[value].label}
    </span>
  );
}
