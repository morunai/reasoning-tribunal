import type { ReactNode } from "react";
import type { Heading } from "@/lib/headings";

/** A long text with its table of contents: beside it on wide screens, folded above it on narrow ones. */
export function Contents({ items, children }: { items: Heading[]; children: ReactNode }) {
  if (items.length < 2) return children;
  const list = (
    <ol className="space-y-1 text-[13px]">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="text-left text-muted-foreground hover:text-foreground"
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
        <details className="no-print mb-6 border-y border-border py-2 @4xl:hidden">
          <summary className="text-[13px] font-medium">Contents</summary>
          <nav aria-label="Contents" className="mt-2">
            {list}
          </nav>
        </details>
        <div className="min-w-0">{children}</div>
        <nav aria-label="Contents" className="no-print sticky top-0 hidden max-h-[80dvh] self-start overflow-y-auto @4xl:block">
          <p className="mb-2 text-[12px] font-semibold">Contents</p>
          {list}
        </nav>
      </div>
    </div>
  );
}
