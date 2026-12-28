import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A place with nothing in it. Say what is not there, and that a bundle without it is not a bundle in which there is
 * nothing. `role="status"` where it appears after a filter.
 */
export function EmptyState({
  icon,
  title,
  description,
  actions,
  bordered = true,
  size = "md",
  className,
  ...rest
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  bordered?: boolean;
  size?: "sm" | "md";
} & Omit<HTMLAttributes<HTMLDivElement>, "title">) {
  return (
    <div className={cn("flex flex-col items-start gap-4 rounded-panel", size === "sm" ? "p-5" : "p-6 sm:p-10", bordered && "border border-dashed border-dash", className)} {...rest}>
      {icon && (
        <span aria-hidden className="text-faint [&_svg]:size-5">
          {icon}
        </span>
      )}
      <div className="measure">
        <p className={size === "sm" ? "font-medium" : "type-section"}>{title}</p>
        {description && <p className="type-small mt-1.5 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
