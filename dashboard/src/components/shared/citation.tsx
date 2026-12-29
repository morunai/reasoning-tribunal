/** The quiet way to the evidence: one small number behind a sentence, or a phrase that opens its source. */
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { useEvidence } from "@/evidence/evidence-context";
import { KIND } from "@/lib/labels";
import { citeKey, createNumbers, type CiteNumbers } from "@/lib/narrative";
import type { Resolved } from "@/lib/resolver";
import { RefList } from "./ref-link";

interface Page {
  numbers: CiteNumbers;
  /** A marker has been drawn that may have no number yet. */
  met: () => void;
}
const Context = createContext<Page | null>(null);

/**
 * Numbers the markers inside it from 1 in the order in which they stand on the page. What is folded away comes after
 * everything that is in sight, so the numbers of the open text have no gaps, and none changes when a part is opened.
 * `of`: a new one starts the numbers again, such as another bundle.
 */
export function CitationNumbers({ of, children }: { of: unknown; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const page = useMemo((): Page => {
    const numbers = createNumbers();
    let waiting = false;
    return {
      numbers,
      met() {
        if (waiting) return;
        waiting = true;
        // Once for all markers of a drawing, and before anything is painted.
        queueMicrotask(() => {
          waiting = false;
          const marks = [...(box.current?.querySelectorAll<HTMLElement>("[data-cite]") ?? [])];
          const folded = (mark: HTMLElement) => mark.closest("details") !== null;
          numbers.add([...marks.filter((m) => !folded(m)), ...marks.filter(folded)].map((m) => m.dataset.cite!));
        });
      },
    };
    // `of` is what the numbers belong to.
  }, [of]);
  return (
    <Context value={page}>
      <div ref={box} className="contents">
        {children}
      </div>
    </Context>
  );
}

const NOTHING = () => () => {};
// The server has no layout, and the tests draw without a browser.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useNumber(page: Page | null, key: string): number | undefined {
  const get = () => page?.numbers.get(key);
  const number = useSyncExternalStore(page?.numbers.subscribe ?? NOTHING, get, get);
  useBeforePaint(() => {
    if (key && number === undefined) page?.met();
  }, [page, key, number]);
  return number;
}

const describe = (number: number | undefined, target: Resolved, others: number) =>
  `Source${number ? ` ${number}` : ""}. ${KIND[target.kind]}: ${target.text.length > 90 ? `${target.text.slice(0, 90).trimEnd()} …` : target.text}${others ? ` First of ${others + 1} sources.` : ""}`;

/**
 * `<Cite refs={item.refs} />` after a sentence (no space in front) puts one number there. It opens the panel, which goes
 * through all sources of the sentence. The same sources have the same number everywhere on the page. A reference that
 * leads nowhere is shown, struck.
 * `<Cite refs={["F3"]}>his one reply</Cite>` underlines the phrase, which opens the same.
 * Outside the Reader, where no numbers are set, it shows identifiers instead.
 */
export function Cite({ refs, children }: { refs: readonly string[]; children?: ReactNode }) {
  const page = useContext(Context);
  const scope = useArmScope();
  const { resolver } = useBundle();
  const { open, current } = useEvidence();
  const found = [...new Map(refs.flatMap((ref) => resolver.resolveRef(ref, scope) ?? []).map((target) => [target.id, target])).values()];
  const lost = [...new Set(refs.filter((ref) => !resolver.resolveRef(ref, scope)))];
  const key = citeKey(found);
  const number = useNumber(page, key);
  if (!refs.length) return children;
  if (!page) {
    return (
      <>
        {children} <RefList refs={refs} arm={scope} />
      </>
    );
  }
  const first = found[0];
  const on = found.some((target) => target.id === current?.id);
  const show = () => open(first!.id, null, found.map((target) => target.id));
  return (
    <>
      {children &&
        (first ? (
          <button type="button" className="cite-phrase" aria-pressed={on} onClick={show}>
            {children}
          </button>
        ) : (
          children
        ))}
      {/* The joiner keeps the first number on the line of the last word. */}
      <span className="cite-list">
        {!children && "\u2060"}
        {first && (
          <button type="button" data-cite={key} aria-label={describe(number, first, found.length - 1)} title={found.length > 1 ? `${found.length} sources` : undefined} aria-pressed={on} onClick={show} className="cite-number">
            {number}
          </button>
        )}
        {lost.map((ref) => (
          <button key={ref} type="button" disabled aria-label={`${ref} was not found in this bundle`} className="cite-number text-critical line-through">
            {ref}
          </button>
        ))}
      </span>
    </>
  );
}
