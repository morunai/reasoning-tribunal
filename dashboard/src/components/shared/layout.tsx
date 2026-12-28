import type { ReactNode } from "react";
import { useLayer } from "@/app/layer";
import { useMedia } from "@/app/use-media";
import type { Origin } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { LayerTag, OriginTag } from "./origin";

/**
 * The title block of a view. The shell moves focus to the heading when the route changes. On narrow screens, where there
 * is no status line, the layer of the view stands above the title.
 */
export function ViewHeader({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  const layer = useLayer();
  const wide = useMedia("(min-width: 900px)");
  return (
    <header className="mb-5">
      {!wide && <LayerTag layer={layer} className="no-print mb-1 block" />}
      <h1 id="view-title" tabIndex={-1} className="type-title outline-none">
        {title}
      </h1>
      {lead && <p className="measure mt-1.5 text-muted-foreground">{lead}</p>}
      {children}
    </header>
  );
}

export function Section({
  title,
  origin,
  lead,
  actions,
  children,
  className,
}: {
  title: string;
  /** The layer of everything in the section, shown in its heading line. The objects in it still carry their own lines. */
  origin?: Origin;
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mt-10 border-t border-border pt-4", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2 className="type-section">{title}</h2>
          {origin && <OriginTag origin={origin} />}
        </div>
        {actions}
      </div>
      {lead && <p className="measure type-note -mt-1.5 mb-4 text-muted-foreground">{lead}</p>}
      {children}
    </section>
  );
}

/** Name and value pairs. */
export function Facts({ items, className }: { items: [name: string, value: ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(5rem,7.5rem)_1fr] gap-x-4 sm:grid-cols-[minmax(6.5rem,10rem)_1fr] sm:gap-x-5 gap-y-1.5 text-[13px]", className)}>
      {items.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="label pt-0.5 text-muted-foreground">{name}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
