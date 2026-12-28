/** Exact words of the frozen input, inside the sentence they come from, with their source and lines. */
import type { ReactNode } from "react";
import type { Quote, QuotePlace } from "@/lib/bundle-types";
import { SOURCE_KIND } from "@/lib/labels";
import { useBundle } from "@/app/bundle-context";
import { RefList } from "./ref-link";

export const lineText = (first: number, last: number) => (first === last ? `line ${first}` : `lines ${first} to ${last}`);

/** The name of a source as a reader knows it. A document keeps its file name; the bundle has no other. */
export const sourceName = (source: string) => (source === "context" || source === "question" ? SOURCE_KIND[source] : source);

/** `text` with the first occurrence of `part` marked. */
export function Marked({ text, part }: { text: string; part: string }) {
  const at = part ? text.indexOf(part) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="quoted">{part}</mark>
      {text.slice(at + part.length)}
    </>
  );
}

/** One passage: where it is from, then the words. `refs`: the way to the passage itself. */
export function Passage({ source, lines, text, part, refs, children }: { source: string; lines?: string; text: string; part?: string; refs?: readonly string[]; children?: ReactNode }) {
  return (
    <div>
      <figcaption className="label flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-2 text-muted-foreground">
        <span className="min-w-0 break-words">{sourceName(source)}</span>
        <span className="flex items-center gap-2">
          {lines && <span className="machine">{lines}</span>}
          {refs && refs.length > 0 && <RefList refs={refs} />}
        </span>
      </figcaption>
      <blockquote className={`type-small px-4 py-3 whitespace-pre-line ${part && part !== text ? "text-muted-foreground" : ""}`}>
        {part && part !== text ? <Marked text={text} part={part} /> : text}
      </blockquote>
      {children}
    </div>
  );
}

const note = "type-note px-4 pb-3 text-muted-foreground";

/** All places of one quotation. `whole`: shows the full passage around the words, not only the sentence. */
export function QuoteBlock({ quote, whole = false }: { quote: Quote; whole?: boolean }) {
  const { bundle } = useBundle();
  const { places } = quote;
  const around = (place: QuotePlace) => {
    const entry = whole && place.entry_ids.length === 1 ? bundle.case.entries.find((e) => e.id === place.entry_ids[0]) : undefined;
    return entry?.text.includes(place.text) ? entry.text : (place.sentence ?? place.text);
  };
  return (
    <figure className="overflow-hidden rounded-[10px] border border-border bg-raise">
      {places.map((place, i) => (
        <div key={i} className={i ? "border-t border-border" : undefined}>
          <Passage source={place.source} lines={lineText(place.first_line, place.last_line)} text={around(place)} part={place.text} refs={place.entry_ids} />
        </div>
      ))}
      {!places.length && <blockquote className="type-small px-4 py-3">{quote.text}</blockquote>}
      {!quote.found && <p className="type-note px-4 pb-3 text-critical">These words were not located in the input.</p>}
      {quote.ambiguous && <p className={note}>These words occur in {places.length} places. The run does not know which one was meant.</p>}
      {quote.altered && quote.model_wrote && (
        <p className={note}>
          The model typed this differently: <q>{quote.model_wrote}</q>
        </p>
      )}
    </figure>
  );
}

export function QuoteList({ quotes, whole }: { quotes: readonly Quote[]; whole?: boolean }) {
  return (
    <div className="space-y-3">
      {quotes.map((quote, i) => (
        <QuoteBlock key={i} quote={quote} whole={whole} />
      ))}
    </div>
  );
}
