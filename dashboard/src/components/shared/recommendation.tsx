/** What a recommendation looks like wherever it is shown, in the Reader and in Research: its parts, its steps, and its conditions each with their state. */
import type { ReactNode } from "react";
import { CONDITION, type ConditionState } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { ClassGlyph } from "./glyph";

export const RecommendationPart = ({ title, children, className }: { title: string; children: ReactNode; className?: string }) => (
  <section aria-label={title} className={cn("min-w-0", className)}>
    <h3 className="label mb-3 text-strong">{title}</h3>
    {children}
  </section>
);

/** Numbered, with a line from each to the next. */
export function Steps({ steps, lang, start = 1 }: { steps: readonly { text: ReactNode; meta?: string }[]; lang?: string; start?: number }) {
  return (
    <ol lang={lang} start={start}>
      {steps.map(({ text, meta }, i) => (
        <li key={i} className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-4 pb-6 last:pb-0 not-last:before:absolute not-last:before:top-9 not-last:before:bottom-2 not-last:before:left-3.5 not-last:before:w-px not-last:before:bg-border-strong">
          <span aria-hidden className="grid size-7 place-items-center rounded-control border border-border-strong bg-raise text-[13px] font-medium text-strong tabular-nums">
            {start + i}
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-foreground">{text}</p>
            {meta && <p className="type-note mt-1 text-muted-foreground">{meta}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

const GLYPH = { assumed: "hypothesis", not_established: "unresolved" } as const;

/** The state of a condition in a word, with a broken circle. Never "met": the record cannot say that. */
export function ConditionMark({ state, href }: { state: ConditionState; href?: string }) {
  const { label, explain } = CONDITION[state];
  return (
    <span title={explain} className="status-word label">
      {state === "off" ? (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden className="size-3">
          <path d="M3 8h10" />
        </svg>
      ) : (
        <ClassGlyph value={GLYPH[state]} />
      )}
      {href ? (
        <a href={href} className="underline decoration-border-strong underline-offset-4 hover:text-foreground">
          {label}
        </a>
      ) : (
        label
      )}
    </span>
  );
}

export interface ConditionItem {
  id: string;
  text: ReactNode;
  /** Null: the analysis does not define it. */
  state: ConditionState | null;
  /** Where the question behind it stands. */
  href?: string;
  /** Beside the state: "changed by you". */
  aside?: ReactNode;
}

export const Conditions = ({ items, empty }: { items: readonly ConditionItem[]; empty: string }) => (
  <ul className="divide-y divide-border border-t border-border">
    {items.length ? (
      items.map(({ id, text, state, href, aside }) => (
        <li key={id} className="type-small py-3">
          <p className="text-foreground">{text}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3">
            {state ? <ConditionMark state={state} href={href} /> : <span className="label text-critical">The analysis does not define this condition</span>}
            {aside}
          </p>
        </li>
      ))
    ) : (
      <li className="type-small py-3 text-muted-foreground">{empty}</li>
    )}
  </ul>
);
