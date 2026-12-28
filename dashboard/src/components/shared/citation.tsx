/** The quiet way to the evidence: small numbers behind a sentence, or a phrase that opens its source. */
import { createContext, useContext, useState, type ReactNode } from "react";
import { focusAfter } from "@/app/focus";
import { useArmScope } from "@/app/arm-context";
import { useEvidence } from "@/evidence/evidence-context";
import { KIND } from "@/lib/labels";
import type { Citation, Citations } from "@/lib/narrative";
import { RefList } from "./ref-link";

const Numbers = createContext<Citations | null>(null);
/** The numbers of one page, from `createCitations`. The Reader sets it; a section only uses `Cite`. */
export const CitationNumbers = Numbers.Provider;

const describe = ({ number, ref, target }: Citation) =>
  target ? `Source ${number}. ${KIND[target.kind]}: ${target.text.length > 90 ? `${target.text.slice(0, 90).trimEnd()} …` : target.text}` : `Source ${number}: ${ref} was not found in this bundle`;

function Mark({ citation }: { citation: Citation }) {
  const { open, current } = useEvidence();
  const { target, number } = citation;
  return (
    <button
      type="button"
      disabled={!target}
      aria-label={describe(citation)}
      aria-pressed={target ? current?.id === target.id : undefined}
      onClick={() => target && open(target.id)}
      className={target ? "cite-number" : "cite-number text-critical line-through"}
    >
      {number}
    </button>
  );
}

/**
 * `<Cite refs={item.refs} />` after a sentence (no space in front) puts up to `max` numbers there and folds the others behind "+4".
 * `<Cite refs={["F3"]}>his one reply</Cite>` underlines the phrase, which opens the first reference.
 * Outside the Reader, where no numbers are set, it shows identifiers instead.
 */
export function Cite({ refs, max = 3, children }: { refs: readonly string[]; max?: number; children?: ReactNode }) {
  const numbers = useContext(Numbers);
  const scope = useArmScope();
  const { open, current } = useEvidence();
  const [all, setAll] = useState(false);
  if (!refs.length) return children;
  if (!numbers) {
    return (
      <>
        {children} <RefList refs={refs} arm={scope} />
      </>
    );
  }
  const citations = numbers.cite(refs);
  // One more is shown rather than a "+1" that takes the same room.
  const shown = all || citations.length <= max + 1 ? citations : citations.slice(0, max);
  const first = citations[0]!.target;
  return (
    <>
      {children &&
        (first ? (
          <button type="button" className="cite-phrase" aria-pressed={current?.id === first.id} onClick={() => open(first.id)}>
            {children}
          </button>
        ) : (
          children
        ))}
      {/* The joiner keeps the first number on the line of the last word. */}
      <span className="cite-list" data-all={all || undefined}>
        {!children && "\u2060"}
        {shown.map((citation) => (
          <Mark key={citation.number} citation={citation} />
        ))}
        {shown.length < citations.length && (
          <button
            type="button"
            className="cite-number"
            aria-label={`Show ${citations.length - shown.length} more sources`}
            onClick={(event) => {
              const list = event.currentTarget.parentElement;
              setAll(true);
              focusAfter(() => list?.querySelectorAll<HTMLElement>("button")[shown.length]);
            }}
          >
            +{citations.length - shown.length}
          </button>
        )}
      </span>
    </>
  );
}
