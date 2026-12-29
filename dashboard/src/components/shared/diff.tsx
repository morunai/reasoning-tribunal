/** What a text said before and what it says after. Struck words went, marked words are new. Screen readers rarely announce `del` and `ins`, so words say it too. */
import { compareWording, type DiffSegment } from "@/lib/narrative";
import { cn } from "@/lib/utils";

/** For screen readers only, and not taken along when the text is copied. */
const Said = ({ children }: { children: string }) => <span className="sr-only select-none">{children}</span>;

/** The segments as text. `side` leaves out what the other side has. */
export function DiffText({ segments, side }: { segments: readonly DiffSegment[]; side?: "before" | "after" }) {
  return segments.map((segment, i) => {
    if (segment.kind === "kept") return <span key={i}>{segment.text}</span>;
    // The space around words is neither struck nor new to the eye.
    const [, lead = "", words = "", space = ""] = /^(\s*)(.*?)(\s*)$/s.exec(segment.text)!;
    if (segment.kind === "removed") {
      if (side === "after") return null;
      return (
        <span key={i}>
          {lead}
          {words && (
            <del className="diff-removed">
              <Said>removed: </Said>
              {words}
            </del>
          )}
          {space}
        </span>
      );
    }
    if (side === "before") return null;
    return (
      <span key={i}>
        {lead}
        {words && (
          <ins className="diff-added">
            <Said>added: </Said>
            {words}
          </ins>
        )}
        {space}
      </span>
    );
  });
}

/**
 * The plain sentences of a digest, one above the other: "Before" quiet, "After" bright. Words are struck and marked only
 * where the two are nearly the same; a sentence that was struck from end to end could not be read.
 */
export function DiffLines({ before, after, lang, className }: { before: string; after: string; lang?: string; className?: string }) {
  const { inline, segments } = compareWording(before, after);
  const line = (side: "before" | "after", text: string) => (
    <p className="diff-line" data-side={side}>
      <span className="type-note font-medium">{side === "before" ? "Before" : "After"}</span> <span lang={lang}>{inline ? <DiffText segments={segments} side={side} /> : text}</span>
    </p>
  );
  return (
    <div className={cn("type-small overflow-hidden rounded-[10px] border border-border", className)}>
      {line("before", before)}
      {line("after", after)}
    </div>
  );
}
