import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The title block of a view. The shell moves focus to the heading when the route changes. */
export function ViewHeader({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 id="view-title" tabIndex={-1} className="text-[26px] leading-tight font-semibold tracking-[-0.02em] outline-none">
        {title}
      </h1>
      {lead && <p className="measure mt-1.5 text-muted-foreground">{lead}</p>}
      {children}
    </header>
  );
}

export function Section({
  title,
  lead,
  actions,
  children,
  className,
}: {
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mt-10 border-t border-border pt-4", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {actions}
      </div>
      {lead && <p className="measure -mt-1.5 mb-4 text-[13px] text-muted-foreground">{lead}</p>}
      {children}
    </section>
  );
}

/** Name and value pairs. */
export function Facts({ items, className }: { items: [name: string, value: ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(6.5rem,10rem)_1fr] gap-x-5 gap-y-1.5 text-[13px]", className)}>
      {items.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="label pt-0.5 text-muted-foreground">{name}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
