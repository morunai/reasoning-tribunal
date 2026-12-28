import { useBundle } from "@/app/bundle-context";
import { useArmScope } from "@/app/arm-context";
import { useInspector } from "@/inspector/inspector-context";
import { KIND, ORIGIN } from "@/lib/labels";
import type { Resolved } from "@/lib/resolver";
import { cn } from "@/lib/utils";
import { ClassGlyph, FlagGlyph } from "./glyph";

/** The shape in front of a reference: what a claim rests on, or whether a challenge stands. */
export function KindGlyph({ target }: { target: Resolved }) {
  if (target.kind === "finding" || target.kind === "statement" || target.kind === "ledger_item") {
    return <ClassGlyph value={target.data.epistemic_class} className="size-2.5" />;
  }
  // The diamond of a hypothesis, so that text written after the run is told from the record without its colour.
  if (target.kind === "hypothesis") return <ClassGlyph value="hypothesis" className="size-2.5" />;
  return target.kind === "challenge" || target.kind === "objection" ? <FlagGlyph standing={target.data.standing} className="size-2.5" /> : null;
}

/** A reference that opens its object in the inspector. One that leads nowhere is shown as such, never hidden. */
export function RefLink({ to, arm, className }: { to: string; arm?: string | null; className?: string }) {
  const scope = useArmScope();
  const { resolver } = useBundle();
  const { open, current } = useInspector();
  const from = arm === undefined ? scope : arm;
  const target = resolver.resolveRef(to, from);
  if (!target) {
    return (
      <span className="font-mono text-[12px] text-critical" title="This reference leads to nothing in the bundle">
        {to} (not found)
      </span>
    );
  }
  // The arm is only worth showing when it is not the one the reader is looking at.
  const label = target.arm && target.arm !== scope ? target.id : target.ref;
  return (
    <button
      type="button"
      onClick={() => open(to, from)}
      aria-label={`${KIND[target.kind]} ${label}`}
      aria-pressed={current?.id === target.id}
      title={`${KIND[target.kind]}${target.origin === "experiment" ? "" : ` (${ORIGIN[target.origin].label.toLowerCase()})`}: ${target.text.slice(0, 160)}`}
      className={cn(
        "ref-link inline-flex items-center gap-1 border border-border bg-background px-1 align-baseline font-mono text-[12px] leading-[1.5] whitespace-nowrap text-primary",
        target.origin === "post_hoc_analysis" && "border-dashed border-(--origin-post_hoc_analysis) text-(--origin-post_hoc_analysis)",
        "hover:border-primary aria-pressed:border-primary aria-pressed:bg-accent pointer-coarse:py-1",
        className,
      )}
    >
      <KindGlyph target={target} />
      {label}
    </button>
  );
}

export function RefList({ refs, arm, none = "none" }: { refs: readonly string[]; arm?: string | null; none?: string }) {
  if (!refs.length) return <span className="text-muted-foreground">{none}</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {refs.map((ref, i) => (
        <RefLink key={`${ref}-${i}`} to={ref} arm={arm} />
      ))}
    </span>
  );
}
