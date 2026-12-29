/** Text that shows a few whole sentences at first and the rest on request. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { sentences, splitLead, wholeSentences } from "./long-text";

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * How many sentences to show. `ends`: the line on which each one ends. As many as fit into `lines`, and the first one however
 * long it is. All of them unless at least two lines would be hidden: a button takes the room of one.
 */
export function sentencesShown(ends: readonly number[], lines: number): number {
  const shown = Math.max(1, ends.filter((end) => end <= lines).length);
  return ends.length && ends.at(-1)! - ends[shown - 1]! >= 2 ? shown : ends.length;
}

/** The line, from 1, on which the character at `at` stands. The text can lie in several nodes. */
function lineOf(words: Element, at: number, top: number, height: number): number {
  const nodes = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const { length } = node as Text;
    if (at < length) {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const box = range.getBoundingClientRect();
      return Math.floor((box.top + box.height / 2 - top) / height) + 1;
    }
    at -= length;
  }
  return 1;
}

/**
 * Whole sentences up to a number of lines, then "More". Shortened for the eye only: paper and screen readers have all of it.
 * `after` stands behind the last word, such as a citation; where the text is shortened, beside the button.
 */
export function Clamp({ children, lines, lang, after, className }: { children: string; lines: number; lang?: string; after?: ReactNode; className?: string }) {
  const id = useId();
  const text = useRef<HTMLSpanElement>(null);
  const all = useMemo(() => sentences(children), [children]);
  const [fit, setFit] = useState(all.length);
  const [open, setOpen] = useState(false);

  useBeforePaint(() => {
    const words = text.current;
    const box = words?.parentElement;
    if (!words || !box) return;
    const look = () => {
      // For the length of this function the hidden sentences stand in their places again. Nothing is painted in between.
      box.setAttribute("data-measuring", "");
      const { top, height } = box.getBoundingClientRect();
      if (height) {
        const line = parseFloat(getComputedStyle(words).lineHeight);
        let end = 0;
        const ends = all.map((sentence) => {
          const last = lineOf(words, end + Math.max(0, sentence.trimEnd().length - 1), top, line);
          end += sentence.length;
          return last;
        });
        setFit(sentencesShown(ends, lines));
      }
      box.removeAttribute("data-measuring");
    };
    look();
    const observer = new ResizeObserver(look);
    observer.observe(box);
    return () => observer.disconnect();
  }, [all, lines]);

  const cut = fit < all.length;
  return (
    <>
      <p id={id} lang={lang} className={cn("clamp", className)}>
        <span ref={text}>
          {cut ? all.slice(0, fit).join("") : children}
          {cut && <span className={open ? undefined : "clamp-rest"}>{all.slice(fit).join("")}</span>}
        </span>
        {!cut && after}
      </p>
      {cut && (
        <p className="type-note mt-1">
          <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="no-print font-medium text-muted-foreground underline decoration-border-strong underline-offset-4 hover:text-strong pointer-coarse:py-1.5">
            {open ? "Less" : "More"}
          </button>
          {after}
        </p>
      )}
    </>
  );
}

/**
 * The same inside something that opens the whole text itself, where a button of its own may not stand: "More" is a word there.
 * `limit` in characters.
 */
export function Shortened({ text, limit, as: Words = "span" }: { text: string; limit: number; as?: "span" | "q" }) {
  const shown = wholeSentences(text, limit);
  if (shown === text) return <Words>{text}</Words>;
  return (
    <>
      <span aria-hidden className="print:hidden">
        <Words>{shown}</Words> <span className="type-note font-medium tracking-normal text-muted-foreground underline decoration-border-strong underline-offset-4">More</span>
      </span>
      <Words className="sr-only print:not-sr-only">{text}</Words>
    </>
  );
}

/** Above this many characters a first sentence is set as text and not as a heading. */
const LONG = 110;

/** One sentence that answers the question of a cell, large, and what qualifies it below, in a few lines. */
export function Statement({ text, lang, lines = 3, after }: { text: string; lang?: string; lines?: number; after?: ReactNode }) {
  const [lead, rest] = splitLead(text);
  return (
    <>
      <p lang={lang} className={lead.length > LONG ? "type-statement" : "type-section"}>
        {lead}
        {after}
      </p>
      {rest && (
        <div className="mt-1.5">
          <Clamp lang={lang} lines={lines} className="type-small text-muted-foreground">
            {rest}
          </Clamp>
        </div>
      )}
    </>
  );
}
