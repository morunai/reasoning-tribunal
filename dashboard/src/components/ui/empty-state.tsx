import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A place with nothing in it, the same everywhere: what is missing in plain words, one sentence, and one way on. Counts,
 * file formats and options of the exporter go into `help`, behind "How to read this". Never say that there is nothing
 * where only the bundle holds nothing. `role="status"` where it appears after a filter.
 */
export function EmptyState({
  title,
  description,
  actions,
  help,
  size = "md",
  className,
  ...rest
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  help?: ReactNode;
  size?: "sm" | "md";
} & Omit<HTMLAttributes<HTMLDivElement>, "title">) {
  return (
    <div className={cn("max-w-3xl rounded-panel border border-dashed border-dash", size === "sm" ? "p-5" : "p-6 sm:p-8", className)} {...rest}>
      <div className="measure">
        <p className={size === "sm" ? "font-medium" : "type-section"}>{title}</p>
        {description && <p className="type-small mt-1.5 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="type-small mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
      {help && (
        <details className="disclosure mt-5">
          <summary className="type-note w-fit text-muted-foreground hover:text-foreground">How to read this</summary>
          <div className="type-note measure mt-2 space-y-2 pl-4 text-muted-foreground">{help}</div>
        </details>
      )}
    </div>
  );
}
