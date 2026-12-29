/** The first sentence or paragraph, and the rest behind a line that opens it. Texts of ordinary length are shown whole. */

import { langOf } from "@/lib/format";

const LONG = 320;

/** Where a sentence ends: a stop, a space, a capital. Not after the short form of a title, as in "Dr. Ade". */
const END = /(?<!\b(?:Mr|Mrs|Ms|Dr|St|Prof))[.!?]["”’)]?\s+(?=["“‘(]?\p{Lu})/u;
const ENDS = new RegExp(`${END.source}|\\n\\s*\\n`, "gu");

/** The sentences of a text with the space behind each, so that together they are the text. A paragraph ends one too. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let at = 0;
  for (const end of text.matchAll(ENDS)) {
    out.push(text.slice(at, end.index + end[0].length));
    at = end.index + end[0].length;
  }
  if (at < text.length || !out.length) out.push(text.slice(at));
  return out;
}

/** As many whole sentences as the limit allows, and the first one however long it is. Everything if nothing has to go. */
export function wholeSentences(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let shown = "";
  for (const sentence of sentences(text)) {
    if (shown && shown.length + sentence.trimEnd().length > limit) return shown.trimEnd();
    shown += sentence;
  }
  return text;
}

/**
 * The first full sentence, however long the text is, and the rest. For one-line items: a claim is shortened to a whole
 * sentence, never cut inside one. `rest` is null when the text is one sentence.
 */
export function splitLead(text: string): [lead: string, rest: string | null] {
  const end = END.exec(text);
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
  if (!parts)
    return (
      <p lang={langOf(text)} className={className}>
        {text}
      </p>
    );
  return (
    <div lang={langOf(text)} className={className}>
      <p>{parts[0]}</p>
      <details className="disclosure mt-1">
        <summary lang="en" className="w-fit text-primary">
          {rest}
        </summary>
        <p className="mt-1 whitespace-pre-line">{parts[1]}</p>
      </details>
    </div>
  );
}
