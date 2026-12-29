/** A cell of the bento grid, or a panel by itself. */
import { ArrowRight } from "lucide-react";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import type { Origin } from "@/lib/bundle-types";
import { ORIGIN } from "@/lib/labels";
import { cn } from "@/lib/utils";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** What the panel answers, small and quiet: "What is still uncertain?" */
  title?: ReactNode;
  /**
   * Makes the whole panel a link, with an arrow beside the title. With a title the link is the title, laid over the panel,
   * so that its name is short and the content is read as content. Do not put other links or citations into it.
   */
  href?: string;
  /** The layer of the content. A recommendation gets a double edge. Of what was written after the run the title says so with a small mark. */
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
        // A `div`, because the title is often a heading.
        <div className="label mb-2 flex items-center text-muted-foreground">
          {origin === "post_hoc_analysis" && <span role="img" aria-label={ORIGIN[origin].label} title={ORIGIN[origin].explain} data-origin={origin} className="layer-mark before:mt-0!" />}
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
            {href ? (
              <a href={href} className="panel-link">
                {title}
              </a>
            ) : (
              title
            )}
            {href && <ArrowRight aria-hidden className="panel-go size-4 flex-none text-faint" strokeWidth={1.75} />}
          </div>
        </div>
      )}
      {children}
    </>
  );
  return href && !title ? (
    <a href={href} {...shared}>
      {content}
    </a>
  ) : (
    <Tag {...shared} data-link={href ? "" : undefined}>
      {content}
    </Tag>
  );
}

export const Bento = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("bento", className)}>{children}</div>;
