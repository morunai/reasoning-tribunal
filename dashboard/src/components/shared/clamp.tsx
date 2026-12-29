/** Text that shows a few lines at first and the rest on request. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { splitLead } from "./long-text";

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Cut for the eye only, and only where at least two lines would be hidden: a button takes the room of one. Paper and screen
 * readers have all of it. `after` stands behind the last word, such as a citation; where the text is cut, beside the button.
 */
export function Clamp({ children, lines, lang, after, className }: { children: string; lines: number; lang?: string; after?: ReactNode; className?: string }) {
  const id = useId();
  const text = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);

  useBeforePaint(() => {
    const words = text.current;
    const box = words?.parentElement;
    if (!words || !box) return;
    // The words alone are counted. Lines that are cut off are still laid out below the box.
    const look = () => {
      const { height } = words.getBoundingClientRect();
      if (height) setCut(Math.round(height / parseFloat(getComputedStyle(words).lineHeight)) > lines + 1);
    };
    look();
    const observer = new ResizeObserver(look);
    observer.observe(box);
    return () => observer.disconnect();
  }, [children, lines]);

  return (
    <>
      <p id={id} lang={lang} className={cn(className, cut && !open && "clamp")} style={{ "--lines": lines } as CSSProperties}>
        <span ref={text}>{children}</span>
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
