/** The first sentence or paragraph, and the rest behind a line that opens it. Texts of ordinary length are shown whole. */

const LONG = 320;

/** Splits after the first full sentence. Null when the text is short or has no such place. */
export function firstSentence(text: string): [first: string, rest: string] | null {
  if (text.length <= LONG) return null;
  const end = /[.!?]["”’)]?\s+(?=["“‘(]?\p{Lu})/u.exec(text);
  if (!end) return null;
  const at = end.index + end[0].length;
  return [text.slice(0, at).trim(), text.slice(at)];
}

/** Splits after the first paragraph. Null when there is only one. */
export function firstParagraph(text: string): [first: string, rest: string] | null {
  const end = /\n\s*\n/.exec(text.trim());
  return end ? [text.trim().slice(0, end.index), text.trim().slice(end.index + end[0].length)] : null;
}

export function LongText({ text, rest, by = "sentence", className }: { text: string; rest: string; by?: "sentence" | "paragraph"; className?: string }) {
  const parts = (by === "paragraph" ? firstParagraph : firstSentence)(text);
  if (!parts) return <p className={className}>{text}</p>;
  return (
    <div className={className}>
      <p>{parts[0]}</p>
      <details className="mt-1">
        <summary className="w-fit text-primary">{rest}</summary>
        <p className="mt-1 whitespace-pre-line">{parts[1]}</p>
      </details>
    </div>
  );
}
