/** The first sentence, and the rest behind a line that opens it. Texts of ordinary length are shown whole. */

const LONG = 320;

/** Splits after the first full sentence. Null when the text is short or has no such place. */
export function firstSentence(text: string): [first: string, rest: string] | null {
  if (text.length <= LONG) return null;
  const end = /[.!?]["”’)]?\s+(?=["“‘(]?\p{Lu})/u.exec(text);
  if (!end) return null;
  const at = end.index + end[0].length;
  return [text.slice(0, at).trim(), text.slice(at)];
}

export function LongText({ text, rest, className }: { text: string; rest: string; className?: string }) {
  const parts = firstSentence(text);
  if (!parts) return <p className={className}>{text}</p>;
  return (
    <div className={className}>
      <p>{parts[0]}</p>
      <details className="mt-1">
        <summary className="w-fit text-primary">{rest}</summary>
        <p className="mt-1">{parts[1]}</p>
      </details>
    </div>
  );
}
