import type { ReactNode } from "react";
import { useLocation } from "@/app/router";
import { toolOf } from "@/app/tools";
import type { Origin } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { LayerMark, ViewLayer } from "./layer-mark";

/** The head of every research tool: its name as in the sidebar, one line, and the layer at the right. Its parts follow as underlined `Tabs`. */
export function ViewHeader({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  const { path, params } = useLocation();
  const layer = toolOf(path)?.layer;
  return (
    <header className="no-print mb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5">
        <h1 id="view-title" tabIndex={-1} className="type-title">
          {title}
        </h1>
        {layer && <ViewLayer layer={typeof layer === "function" ? layer(params) : layer} />}
      </div>
      {lead && <p className="measure mt-2 text-muted-foreground">{lead}</p>}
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
    <section className={cn("mt-12 border-t border-border pt-6", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2 className="type-section">{title}</h2>
          {origin && <LayerMark origin={origin} />}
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
    <dl className={cn("grid grid-cols-[minmax(5rem,7.5rem)_1fr] gap-x-4 sm:grid-cols-[minmax(6.5rem,10rem)_1fr] sm:gap-x-5 gap-y-2 text-[13px]", className)}>
      {items.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="label pt-0.5 text-muted-foreground">{name}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
