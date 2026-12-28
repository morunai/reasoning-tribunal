/** What the lines mean, and what is drawn. A panel below its button, so that it takes no width from the canvas. */
import { ListFilter } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { focusAfter } from "@/app/focus";
import { Button } from "@/components/ui/knowns/button";
import type { NodeType, Relation } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { LegendLine } from "./marks";
import { groupIsOpen, RELATIONS, TYPES, type Filters, type GroupId, type Model, type View } from "./model";
import { GROUP, RELATION, TYPE } from "./words";

const flip = <T,>(set: ReadonlySet<T>, value: T) => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};
const tally = <T extends string>(values: T[]) => {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
};

export const NO_CAUSE = "No line means that one thing caused another.";

export function LegendPanel({ model, view, filters, onFilters, onGroup }: {
  model: Model;
  view: View;
  filters: Filters;
  onFilters: (next: Filters) => void;
  /** Null in the outline, where groups are rows. */
  onGroup: ((id: GroupId, show: boolean) => void) | null;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { nodes, edges } = model.graph;
  const types = tally(nodes.map((node) => node.type));
  const relations = tally(edges.map((edge) => edge.relation));
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => !root.current?.contains(event.target as globalThis.Node) && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);
  const hiding = filters.types.size + filters.relations.size;
  return (
    <div
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // Escape closes this only, not the inspector or the path.
        event.preventDefault();
        setOpen(false);
        focusAfter(() => trigger.current);
      }}
      onBlur={(event) => event.relatedTarget && !root.current?.contains(event.relatedTarget) && setOpen(false)}
    >
      <Button ref={trigger} variant="secondary" size="md" aria-expanded={open} aria-controls="graph-legend" onClick={() => setOpen(!open)} icon={<ListFilter />}>
        Legend and filters
      </Button>
      <section
        id="graph-legend"
        hidden={!open}
        aria-label="Legend and filters"
        className={cn(
          "expand absolute inset-x-0 top-full z-20 mt-2 max-h-[min(34rem,62dvh)] overflow-y-auto border border-border-strong bg-popover p-4",
          "not-[[hidden]]:grid grid-cols-[minmax(0,1fr)] content-start gap-x-8 gap-y-5 @2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]",
        )}
      >
        <fieldset className="min-w-0">
          <legend className="label mb-2">Links</legend>
          <ul className="space-y-2.5">
            {RELATIONS.filter((relation) => relations.has(relation)).map((relation: Relation) => (
              <li key={relation}>
                <label className="grid cursor-pointer grid-cols-[14px_minmax(0,1fr)] items-start gap-x-2.5 text-[13px]">
                  <input
                    type="checkbox"
                    className="check mt-1"
                    checked={!filters.relations.has(relation)}
                    onChange={() => onFilters({ ...filters, relations: flip(filters.relations, relation) })}
                  />
                  <span>
                    <span className="flex items-center gap-2.5">
                      <LegendLine relation={relation} />
                      <span className="min-w-0 flex-1 font-medium">{RELATION[relation].label}</span>
                      <span className="machine text-muted-foreground">{relations.get(relation)}</span>
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">{RELATION[relation].explain}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-border pt-2 text-[12px] leading-snug text-muted-foreground">
            Every line is a link that the run recorded. The sign stands at the object that is named. {NO_CAUSE}
          </p>
        </fieldset>
        <div className="space-y-5">
          <fieldset className="min-w-0">
            <legend className="label mb-2">Objects</legend>
            <ul className="space-y-1">
              {TYPES.filter((type) => types.has(type)).map((type: NodeType) => (
                <li key={type}>
                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px] pointer-coarse:py-1">
                    <input type="checkbox" className="check" checked={!filters.types.has(type)} onChange={() => onFilters({ ...filters, types: flip(filters.types, type) })} />
                    <span className="flex-1">{TYPE[type]}</span>
                    <span className="machine text-muted-foreground">{types.get(type)}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] leading-snug text-muted-foreground">What is reached only through a hidden object or link is hidden too.</p>
          </fieldset>
          {onGroup && model.groups.length > 1 && (
            <fieldset className="min-w-0">
              <legend className="label mb-2">Also draw</legend>
              <ul className="space-y-1">
                {model.groups
                  .filter((group) => group.id !== "answer")
                  .map((group) => (
                    <li key={group.id}>
                      <label className="flex cursor-pointer items-center gap-2.5 text-[13px] pointer-coarse:py-1">
                        <input type="checkbox" className="check" checked={groupIsOpen(group, view)} onChange={() => onGroup(group.id, !groupIsOpen(group, view))} />
                        <span className="flex-1">{GROUP[group.id]}</span>
                        <span className="machine text-muted-foreground">{group.roots.length}</span>
                      </label>
                    </li>
                  ))}
              </ul>
            </fieldset>
          )}
        </div>
      </section>
      {hiding > 0 && <span className="sr-only">Filters are on.</span>}
    </div>
  );
}

/** The signs of the links that are drawn, in short. The panel explains each. */
export function LegendStrip({ relations }: { relations: ReadonlySet<Relation> }) {
  return (
    <>
      <ul aria-label="Signs of the links" className="flex flex-wrap gap-x-4 gap-y-0.5 text-[12px]">
        {RELATIONS.filter((relation) => relations.has(relation)).map((relation) => (
          <li key={relation} className="flex items-center gap-1.5 whitespace-nowrap">
            <LegendLine relation={relation} /> {RELATION[relation].label}
          </li>
        ))}
      </ul>
      <p className="mt-0.5 text-[12px] text-muted-foreground">{NO_CAUSE}</p>
    </>
  );
}
