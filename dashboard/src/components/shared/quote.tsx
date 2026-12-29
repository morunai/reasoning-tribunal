/** Exact words of the frozen input, inside the sentence they come from, with their source and lines. */
import { Fragment, type ReactNode } from "react";
import type { Quote, QuotePlace } from "@/lib/bundle-types";
import { langOf } from "@/lib/format";
import { SOURCE_KIND } from "@/lib/labels";
import { useBundle } from "@/app/bundle-context";
import { RefList } from "./ref-link";

export const lineText = (first: number, last: number) => (first === last ? `line ${first}` : `lines ${first} to ${last}`);

/** The name of a source as a reader knows it. A document keeps its file name; the bundle has no other. */
export const sourceName = (source: string) => (source === "context" || source === "question" ? SOURCE_KIND[source] : source);

/** `text` with the first occurrence of each part marked. Parts that overlap are marked as one. */
export function Marked({ text, part }: { text: string; part: string | readonly string[] }) {
  const spans = (typeof part === "string" ? [part] : [...part])
    .flatMap((words) => {
      const at = words ? text.indexOf(words) : -1;
      return at < 0 ? [] : [[at, at + words.length] as [number, number]];
    })
    .sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const [from, to] of spans) {
    const last = joined.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return (
    <>
      {joined.map(([from, to], i) => (
        <Fragment key={from}>
          {text.slice(joined[i - 1]?.[1] ?? 0, from)}
          <mark className="quoted">{text.slice(from, to)}</mark>
        </Fragment>
      ))}
      {text.slice(joined.at(-1)?.[1] ?? 0)}
    </>
  );
}

/** One passage: where it is from, then the words. `refs`: the way to the passage itself. */
export function Passage({ source, lines, text, part, refs, children }: { source: string; lines?: string; text: string; part?: string | readonly string[]; refs?: readonly string[]; children?: ReactNode }) {
  const marked = part !== undefined && part !== text;
  return (
    <div>
      <figcaption className="label flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-2 text-muted-foreground">
        <span className="min-w-0 break-words">{sourceName(source)}</span>
        <span className="flex items-center gap-2">
          {lines && <span className="machine">{lines}</span>}
          {refs && refs.length > 0 && <RefList refs={refs} />}
        </span>
      </figcaption>
      <blockquote lang={langOf(text)} className={`type-small px-4 py-3 whitespace-pre-line ${marked ? "text-muted-foreground" : ""}`}>
        {marked ? <Marked text={text} part={part} /> : text}
      </blockquote>
      {children}
    </div>
  );
}

const note = "type-note px-4 pb-3 text-muted-foreground";

/** All places of one quotation. `whole`: shows the full passage around the words, not only the sentence. `ids={false}`: without the identifiers of the passages. */
export function QuoteBlock({ quote, whole = false, ids = true }: { quote: Quote; whole?: boolean; ids?: boolean }) {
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
          <Passage source={place.source} lines={lineText(place.first_line, place.last_line)} text={around(place)} part={place.text} refs={ids ? place.entry_ids : undefined} />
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

/** The one passage a quotation certainly comes from, when nothing else has to be said about it. */
const placeOf = (quote: Quote): string | null => (quote.found && !quote.ambiguous && !(quote.altered && quote.model_wrote) && quote.places.length === 1 && quote.places[0]!.entry_ids.length === 1 ? quote.places[0]!.entry_ids[0]! : null);

/** Quotations from the same passage together, in the order in which the passages first come up. */
export function byPassage<T>(items: readonly T[], quoteOf: (item: T) => Quote): T[][] {
  const groups = new Map<string, T[]>();
  items.forEach((item, i) => {
    const key = placeOf(quoteOf(item)) ?? `alone:${i}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  });
  return [...groups.values()];
}

/** One passage, whole, with all the words that were quoted from it. */
export function SharedPassage({ quotes, ids = true }: { quotes: readonly Quote[]; ids?: boolean }) {
  const { bundle } = useBundle();
  const entry = quotes.length > 1 ? bundle.case.entries.find((e) => e.id === placeOf(quotes[0]!)) : undefined;
  if (!entry) return quotes.map((quote, i) => <QuoteBlock key={i} quote={quote} whole ids={ids} />);
  return (
    <figure className="overflow-hidden rounded-[10px] border border-border bg-raise">
      <Passage source={quotes[0]!.places[0]!.source} lines={lineText(entry.first_line, entry.last_line)} text={entry.text} part={quotes.map((q) => q.places[0]!.text)} refs={ids ? [entry.id] : undefined} />
    </figure>
  );
}

export function QuoteList({ quotes, whole, ids }: { quotes: readonly Quote[]; whole?: boolean; ids?: boolean }) {
  return (
    <div className="space-y-3">
      {whole ? byPassage(quotes, (quote) => quote).map((group, i) => <SharedPassage key={i} quotes={group} ids={ids} />) : quotes.map((quote, i) => <QuoteBlock key={i} quote={quote} ids={ids} />)}
    </div>
  );
}
