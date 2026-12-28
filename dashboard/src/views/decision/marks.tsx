/** Small shared parts of the Decision view: stamps, and sentences with their references. */
import type { ReactNode } from "react";
import { RefList } from "@/components/shared/ref-link";
import type { DecisionOption, ReasonedText } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";

const GLYPH = {
  // A closed square with its centre held: where things are now.
  status_quo: <path d="M2.5 2.5h11v11h-11zM5.5 8h5" />,
  // An open ring with a handle: look before choosing.
  find_out: <path d="M10.4 10.4 14 14M11.5 6.75a4.75 4.75 0 1 1-9.5 0 4.75 4.75 0 0 1 9.5 0z" />,
  // A corner that points at one thing.
  verdict: <path d="M2 2.5h12L8 13.5z" fill="currentColor" />,
  // A line that arrives at a terminal.
  favoured: <path d="M1 8h8M9 4.5h5.5v7H9z" />,
} as const;

function Stamp({ glyph, className, title, children }: { glyph: keyof typeof GLYPH; className: string; title: string; children: ReactNode }) {
  return (
    <span title={title} className={cn("label inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-[12.5px]!", className)}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="size-2.5 flex-none">
        {GLYPH[glyph]}
      </svg>
      <span>{children}</span>
    </span>
  );
}

/** What kind of option it is, whether the verdict chose it, and which rules favour it now. */
export function OptionStamps({ option, chosen, rules }: { option: DecisionOption; chosen: boolean; rules: readonly string[] }) {
  if (!chosen && !rules.length && !option.status_quo && !option.information_gathering) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {chosen && (
        <Stamp glyph="verdict" className="border-control text-strong" title="The verdict of the analysis chooses this option">
          Verdict
        </Stamp>
      )}
      {rules.length > 0 && (
        <Stamp glyph="favoured" className="border-primary-fill bg-primary-soft text-strong" title="These rules apply under the assumptions set below and favour this option. They belong to the same analysis as the verdict, so they are not independent support.">
          Favoured by {rules.join(", ")}
        </Stamp>
      )}
      {option.status_quo && (
        <Stamp glyph="status_quo" className="border-border-strong text-muted-foreground" title="Leaves things as they are">
          Status quo
        </Stamp>
      )}
      {option.information_gathering && (
        <Stamp glyph="find_out" className="border-border-strong text-muted-foreground" title="Mainly finds something out before a choice is made">
          Find out first
        </Stamp>
      )}
    </span>
  );
}

/** The id by which the texts of the analysis name an option, a condition or a rule. */
export const Id = ({ children, className }: { children: string; className?: string }) => <span className={cn("machine whitespace-nowrap text-muted-foreground", className)}>{children}</span>;

export const None = ({ children = "none stated" }: { children?: ReactNode }) => <span className="text-muted-foreground">{children}</span>;

/** Sentences, each with what it names as its support. */
export function Reasons({ items, className }: { items: readonly ReasonedText[]; className?: string }) {
  if (!items.length) return <None />;
  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((item, i) => (
        <li key={i} className="grid grid-cols-[0.75rem_minmax(0,1fr)]">
          <span aria-hidden className="mt-[0.7em] h-px w-1.5 bg-faint" />
          <span>
            {item.text}
            {item.refs.length > 0 && (
              <span className="mt-1 block">
                <RefList refs={item.refs} />
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A small square: filled when a condition is on. Always next to the word. */
export const Pip = ({ on }: { on: boolean }) => <span aria-hidden className={cn("inline-block size-2 flex-none rounded-[2px] border border-primary-fill", on && "bg-primary-fill")} />;

/** Whether a step can be taken back: an arrow that returns, or one that ends at a wall, and the words. */
export const UndoMark = ({ reversible, className }: { reversible: boolean; className?: string }) => (
  <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", !reversible && "font-semibold text-foreground", className)}>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="size-3 flex-none">
      {reversible ? <path d="M6 2.5 2.5 6 6 9.5M2.5 6H10a3.5 3.5 0 0 1 0 7H6" /> : <path d="M1.5 8h9M7 4.5 10.5 8 7 11.5M14 2.5v11" />}
    </svg>
    {reversible ? "Can be undone" : "Cannot be undone"}
  </span>
);
