/** The one line of a card. */
import { splitLead } from "@/components/shared/long-text";

/** Where a text without spaces, for example Chinese, may be cut. */
function lastWordEnd(text: string, most: number): number {
  let end = 0;
  for (const { index, segment } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) {
    if (index + segment.length > most) break;
    end = index + segment.length;
  }
  return end;
}

/**
 * The first sentence, shortened between two words if it is longer than `most` characters. An ellipsis stands wherever
 * something is left out, also after a whole sentence that others follow. A single word is never cut.
 */
export function claimLine(text: string, most: number): string {
  const [lead, rest] = splitLead(text.replace(/\s+/g, " ").trim());
  if (lead.length + (rest ? 2 : 0) <= most) return rest ? `${lead} …` : lead;
  const room = lead.slice(0, most - 1);
  const space = lead[most - 1] === " " ? most - 1 : room.lastIndexOf(" ");
  const end = space > 0 ? space : lastWordEnd(lead, most - 1);
  if (end <= 0) return lead;
  return `${lead.slice(0, end).replace(/[\s,;:([{“‘–-]+$/u, "")}…`;
}

/** Whole sentences up to a length, for the answer. The first one is shortened like a claim if it alone is too long. */
export function opening(text: string, most: number): string {
  let shown = "";
  let left: string | null = text.replace(/\s+/g, " ").trim();
  while (left) {
    const [lead, rest] = splitLead(left);
    const next: string = shown ? `${shown} ${lead}` : lead;
    if (next.length + (rest ? 2 : 0) > most) break;
    shown = next;
    left = rest;
  }
  if (!shown) return claimLine(text, most);
  return left ? `${shown} …` : shown;
}
