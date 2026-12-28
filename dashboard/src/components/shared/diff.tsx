/** What a text said before and what it says after. Struck words went, tinted words are new. */
import type { DiffSegment } from "@/lib/narrative";
import { cn } from "@/lib/utils";

/** The segments as text. `side` leaves out what the other side has. */
export function DiffText({ segments, side }: { segments: readonly DiffSegment[]; side?: "before" | "after" }) {
  return segments.map((segment, i) => {
    if (segment.kind === "kept") return <span key={i}>{segment.text}</span>;
    if (segment.kind === "removed") return side === "after" ? null : <del key={i} className="diff-removed">{segment.text}</del>;
    if (side === "before") return null;
    // The space after a new word is not new to the eye.
    const [, words = "", space = ""] = /^(.*?)(\s*)$/s.exec(segment.text)!;
    return (
      <span key={i}>
        {words && <ins className="diff-added">{words}</ins>}
        {space}
      </span>
    );
  });
}

/** Two short plain sentences as one line removed and one line added. For `plain_before` and `plain_after` of a digest. */
export function DiffLines({ before, after, lang, className }: { before: string; after: string; lang?: string; className?: string }) {
  return (
    <div lang={lang} className={cn("type-small overflow-hidden rounded-[10px] border border-border", className)}>
      <p className="diff-line" data-side="before">
        <span aria-hidden>−</span>
        <del className="diff-removed">{before}</del>
      </p>
      <p className="diff-line" data-side="after">
        <span aria-hidden>+</span>
        <ins className="no-underline">{after}</ins>
      </p>
    </div>
  );
}
