/** A cell of the bento grid, or a panel by itself. */
import { ArrowRight } from "lucide-react";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import type { Origin } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** What the panel answers, small and quiet: "What is still uncertain?" */
  title?: ReactNode;
  /** Makes the whole panel a link, with an arrow beside the title. Do not put other links or citations into it. */
  href?: string;
  /** Sets the edge: none for what the run recorded, dashed for what was written after it, double for a recommendation. */
  origin?: Origin;
  /** Columns of twelve in a `Bento`, from 1100 px on, and from 700 px on. On phones a panel has the whole width. */
  span?: number;
  spanMd?: number;
  as?: "div" | "section" | "article" | "li";
  children: ReactNode;
}

export function Panel({ title, href, origin, span = 12, spanMd = span > 6 ? 12 : 6, as: Tag = "div", className, style, children, ...rest }: PanelProps) {
  const shared = {
    "data-origin": origin,
    className: cn("panel", className),
    style: { "--span": span, "--span-md": spanMd, ...style } as CSSProperties,
    ...rest,
  };
  const content = (
    <>
      {title && (
        <p className="label mb-2 flex items-center justify-between gap-3 text-muted-foreground">
          {title}
          {href && <ArrowRight aria-hidden className="panel-go size-4 flex-none text-faint" strokeWidth={1.75} />}
        </p>
      )}
      {children}
    </>
  );
  return href ? (
    <a href={href} {...shared}>
      {content}
    </a>
  ) : (
    <Tag {...shared}>{content}</Tag>
  );
}

export const Bento = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("bento", className)}>{children}</div>;
