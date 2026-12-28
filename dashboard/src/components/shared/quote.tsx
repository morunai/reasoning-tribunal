import type { Quote, QuotePlace } from "@/lib/bundle-types";
import { RefList } from "./ref-link";

const lines = (place: Pick<QuotePlace, "first_line" | "last_line">) =>
  place.first_line === place.last_line ? `line ${place.first_line}` : `lines ${place.first_line} to ${place.last_line}`;

/** The sentence with the quoted part marked. */
function Sentence({ sentence, part }: { sentence: string; part: string }) {
  const at = sentence.indexOf(part);
  if (at < 0) return <>{sentence}</>;
  return (
    <>
      <span className="text-muted-foreground">{sentence.slice(0, at)}</span>
      <mark className="bg-transparent text-foreground underline decoration-primary decoration-1 underline-offset-4">{part}</mark>
      <span className="text-muted-foreground">{sentence.slice(at + part.length)}</span>
    </>
  );
}

const note = "mt-1.5 text-[12px] text-muted-foreground";

/** Words of the frozen input as an exhibit: where they are from, then the words, a partial quote inside its whole sentence. */
export function QuoteBlock({ quote }: { quote: Quote }) {
  const { places } = quote;
  return (
    <figure data-origin="experiment" className="object p-0">
      {places.map((place, i) => (
        <div key={i} className={i ? "border-t border-border" : undefined}>
          <figcaption className="label flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-border px-2.5 py-1 pr-4 text-muted-foreground">
            <span>
              <RefList refs={place.entry_ids} none="" />
            </span>
            <span className="machine break-all">{place.source}</span>
            <span>{lines(place)}</span>
          </figcaption>
          <div className="px-2.5 py-2">
            <blockquote className="measure whitespace-pre-line">
              <Sentence sentence={place.sentence ?? place.text} part={place.text} />
            </blockquote>
            {place.sentence && <p className={note}>Only the underlined part was quoted.</p>}
          </div>
        </div>
      ))}
      {!places.length && <blockquote className="px-2.5 py-2">{quote.text}</blockquote>}
      {(!quote.found || quote.ambiguous || (quote.altered && quote.model_wrote)) && (
        <div className="border-t border-border px-2.5 pb-2">
          {!quote.found && <p className="mt-1.5 text-[12px] text-critical">These words were not located in the input.</p>}
          {quote.ambiguous && <p className={note}>These words occur in {places.length} places. The run does not know which one was meant.</p>}
          {quote.altered && quote.model_wrote && (
            <p className={note}>
              The model typed this differently: <q>{quote.model_wrote}</q>
            </p>
          )}
        </div>
      )}
    </figure>
  );
}

/** Exhibits, wired to the claim above them. */
export function QuoteList({ quotes }: { quotes: Quote[] }) {
  return (
    <div className="wire space-y-3" data-live>
      {quotes.map((quote, i) => (
        <div key={i}>
          <span className="wire-trunk" aria-hidden />
          <QuoteBlock quote={quote} />
        </div>
      ))}
    </div>
  );
}
