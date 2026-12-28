/** The first sentence or paragraph, and the rest behind a line that opens it. Texts of ordinary length are shown whole. */

const LONG = 320;

/**
 * The first full sentence, however long the text is, and the rest. For one-line items: a claim is shortened to a whole
 * sentence, never cut inside one. `rest` is null when the text is one sentence.
 */
export function splitLead(text: string): [lead: string, rest: string | null] {
  const end = /[.!?]["”’)]?\s+(?=["“‘(]?\p{Lu})/u.exec(text);
  if (!end) return [text.trim(), null];
  const at = end.index + end[0].length;
  return [text.slice(0, at).trim(), text.slice(at)];
}

/** The two halves of a headline: its first sentence and the rest, or what stands before and after a colon or semicolon. */
export function splitHeadline(text: string): [first: string, rest: string | null] {
  const [lead, rest] = splitLead(text);
  if (rest !== null) return [lead, rest];
  const turn = /[;:]\s+/.exec(text);
  return turn ? [text.slice(0, turn.index + 1).trim(), text.slice(turn.index + turn[0].length).trim()] : [lead, null];
}

/**
 * Whole sentences up to about `limit` characters, at least one, and the rest. A rest of a few words is not worth a
 * step of its own, so it stays with the lead.
 */
export function splitWithin(text: string, limit: number): [lead: string, rest: string | null] {
  let [lead, rest] = splitLead(text);
  while (rest !== null) {
    const [next, more] = splitLead(rest);
    if (lead.length + next.length > limit && rest.length > 60) break;
    [lead, rest] = [`${lead} ${next}`, more];
  }
  return [lead, rest];
}

/** Splits after the first full sentence. Null when the text is short or has no such place. */
export function firstSentence(text: string): [first: string, rest: string] | null {
  if (text.length <= LONG) return null;
  const [lead, rest] = splitLead(text);
  return rest === null ? null : [lead, rest];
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
      <details className="disclosure mt-1">
        <summary className="w-fit text-primary">{rest}</summary>
        <p className="mt-1 whitespace-pre-line">{parts[1]}</p>
      </details>
    </div>
  );
}
