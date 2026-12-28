import { useMemo, type ReactNode } from "react";
import { useCurrent } from "@/app/use-current";
import type { Heading } from "@/lib/headings";
import { cn } from "@/lib/utils";

/**
 * A long text with its table of contents: beside it on wide screens, folded above it on narrow ones. Parts of a section
 * are listed while the reader is in it. `lang` is the language of the headings.
 */
export function Contents({ items, lang, children }: { items: Heading[]; lang?: string; children: ReactNode }) {
  const current = useCurrent(items.map((item) => item.id), 0.2);
  const shown = useMemo(() => {
    const top = Math.min(...items.map((item) => item.level));
    let section: string | null = null;
    const placed = items.map((item) => ({ ...item, part: item.level > top, section: (section = item.level === top ? item.id : section) }));
    const here = placed.find((item) => item.id === current)?.section;
    return placed.filter((item) => !item.part || item.section === here);
  }, [items, current]);
  if (items.length < 2) return children;
  const list = (
    <ol lang={lang} className="space-y-1 text-[13px]">
      {shown.map((item) => (
        <li key={item.id} className={cn(item.part && "pl-3 text-[12.5px]")}>
          <button
            type="button"
            aria-current={item.id === current ? "location" : undefined}
            className="text-left text-muted-foreground hover:text-foreground aria-[current=location]:font-medium aria-[current=location]:text-strong"
            onClick={() => {
              const target = document.getElementById(item.id);
              target?.scrollIntoView();
              target?.focus({ preventScroll: true });
            }}
          >
            {item.text}
          </button>
        </li>
      ))}
    </ol>
  );
  return (
    <div className="@container">
      <div className="@4xl:grid @4xl:grid-cols-[minmax(0,44rem)_13rem] @4xl:gap-x-12 print:block">
        <details className="disclosure no-print mb-6 border-y border-border py-2 @4xl:hidden">
          <summary className="text-[13px] font-medium">Contents</summary>
          <nav aria-label="Contents" className="mt-2">
            {list}
          </nav>
        </details>
        <div className="min-w-0">{children}</div>
        <nav aria-label="Contents" className="no-print sticky top-[calc(var(--bar-height)+32px)] hidden max-h-[80dvh] self-start overflow-y-auto @4xl:block">
          <p className="label mb-2 text-muted-foreground">Contents</p>
          {list}
        </nav>
      </div>
    </div>
  );
}
