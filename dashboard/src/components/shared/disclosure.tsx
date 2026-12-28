/** What a reader opens on demand. Built on `details`, so it works by keyboard, is found by the browser's search and is printed. */
import { useState, type ReactNode } from "react";
import type { Origin } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { LayerMark } from "./layer-mark";

/** A part of a view that starts closed: a heading, what it holds in a few words, and the content. */
export function DisclosureSection({
  title,
  hint,
  origin,
  defaultOpen = false,
  lazy = false,
  level = 2,
  id,
  children,
  className,
}: {
  title: string;
  /** What is inside, so that nobody has to open it to know: "7 reasons", "3 methods". */
  hint?: ReactNode;
  /** The layer of the content, shown in the heading line. */
  origin?: Origin;
  defaultOpen?: boolean;
  /** Draws the content only once it is opened. For canvases, which need a size; such content is not printed while closed. */
  lazy?: boolean;
  level?: 2 | 3;
  /** To open it from elsewhere: `openDisclosure(id)`. */
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  const [drawn, setDrawn] = useState(defaultOpen || !lazy);
  const Heading = `h${level}` as const;
  return (
    <details id={id} open={defaultOpen} onToggle={(event) => event.currentTarget.open && setDrawn(true)} className={cn("disclosure disclosure-section", className)}>
      <summary>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <Heading className={level === 2 ? "type-section" : "text-[15px] font-medium tracking-[-0.012em]"}>{title}</Heading>
          {hint && <span className="type-note text-muted-foreground">{hint}</span>}
          {origin && <LayerMark origin={origin} className="sm:ml-auto" />}
        </span>
      </summary>
      <div className="pt-1 pb-6">{drawn && children}</div>
    </details>
  );
}

/** One line of running text that opens to more, for example a line of provenance and the full note behind it. */
export function DisclosureLine({ line, children, id, className }: { line: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <details id={id} className={cn("disclosure", className)}>
      <summary className="type-note w-fit max-w-full text-muted-foreground hover:text-foreground">
        <span className="min-w-0">{line}</span>
      </summary>
      <div className="type-note measure mt-1.5 mb-2 pl-3.5">{children}</div>
    </details>
  );
}

/** Opens a disclosure, brings it into view and moves the focus to its heading line. */
export function openDisclosure(id: string) {
  const details = document.getElementById(id);
  if (!(details instanceof HTMLDetailsElement)) return;
  details.open = true;
  const summary = details.querySelector("summary");
  summary?.focus({ preventScroll: true });
  summary?.scrollIntoView({ block: "start" });
}
