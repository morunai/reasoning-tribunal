/** One passage as something to read: where it stands, its words, and what the run quotes it for. */
import { memo, useState } from "react";
import { lineText } from "@/components/shared/quote";
import { RefLink } from "@/components/shared/ref-link";
import type { Entry } from "@/lib/bundle-types";
import { plural, sentTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LEDGER } from "@/lib/labels";
import { participantName } from "@/components/shared/participant";
import { pieces, type Cited, type Reading } from "./model";

/** So many references stand beside a passage before the rest is a number. */
const FIRST = 6;

function CitedBy({ cited, arm }: { cited: Cited; arm: string | null }) {
  const [all, setAll] = useState(false);
  const { refs, findings, challenges, statements, premises } = cited;
  if (!refs.length) return <p className="type-note text-faint">{arm === null ? "No run to quote it" : "Not quoted"}</p>;
  // Findings and challenges are what a reader looks for. The others come on request.
  const near = Math.min(FIRST, findings + challenges || refs.length);
  const words = [findings && plural(findings, "finding"), challenges && plural(challenges, "challenge"), statements && plural(statements, "statement"), premises && plural(premises, "premise")].filter(Boolean);
  return (
    <div>
      <p className="type-note text-muted-foreground">Quoted by {words.join(", ")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {(all ? refs : refs.slice(0, near)).map((ref) => (
          <RefLink key={ref} to={ref} />
        ))}
        {refs.length > near && (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="type-note rounded-[5px] px-1.5 text-muted-foreground hover:text-strong pointer-coarse:py-2">
            {all ? "Fewer" : `${refs.length - near} more`}
          </button>
        )}
      </div>
    </div>
  );
}

/** Where the readers put the same words into different classes. */
function ReadDifferently({ readings }: { readings: readonly Reading[] }) {
  if (!readings.length) return null;
  return (
    <div className="mt-4 space-y-2.5 border-t border-border pt-3">
      <p className="type-note text-muted-foreground">The readers classed these words differently</p>
      {readings.map(({ text, ways }, i) => (
        <div key={i} className="type-note">
          <p>“{text}”</p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            {ways.map(({ ref, by, kind }) => (
              <li key={ref}>
                {participantName(by)}: {LEDGER[kind]} <RefLink to={ref} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const NONE: readonly Reading[] = [];

export const PassageRow = memo(function PassageRow({ entry, cited, readings = NONE, arm, quoted, strong, term, current, found, onOpen }: {
  entry: Entry;
  cited: Cited;
  readings?: readonly Reading[];
  arm: string | null;
  /** The words of this passage that are quoted. */
  quoted: readonly string[];
  /** The list shows what one object quotes: then its words are marked, not only underlined. */
  strong: boolean;
  term: string;
  current: boolean;
  /** The address names this passage. */
  found: boolean;
  onOpen: (id: string) => void;
}) {
  const { first_line, last_line, sent, thread, flags } = entry;
  return (
    <li
      data-entry={entry.id}
      data-current={current || undefined}
      tabIndex={-1}
      // The reference is the keyboard's way in; the whole passage is a larger target for the pointer.
      onClick={(event) => {
        if (!(event.target as Element).closest("button, a") && !window.getSelection()?.toString()) onOpen(entry.id);
      }}
      className={cn(
        "grid scroll-mt-[calc(var(--bar-height)+24px)] cursor-pointer gap-x-8 gap-y-3 rounded-panel border border-transparent px-4 py-5 transition-colors duration-(--dur-state) outline-none hover:bg-raise max-sm:-mx-4 @3xl:grid-cols-[8.5rem_minmax(0,1fr)] @5xl:grid-cols-[8.5rem_minmax(0,1fr)_16rem]",
        (current || found) && "border-primary-line bg-raise",
        found && "found-once",
      )}
    >
      <div className="type-note flex flex-wrap items-baseline gap-x-3 gap-y-1 text-muted-foreground @3xl:block @3xl:space-y-1.5">
        <RefLink to={entry.id} className="max-w-full" />
        <p>{lineText(first_line, last_line)}</p>
        {sent && <p className="machine">{sentTime(sent)}</p>}
        {thread && <p>{thread}</p>}
        {flags.length > 0 && <p>{flags.join(", ")}</p>}
      </div>
      <div className="min-w-0 @3xl:-mt-0.5">
        <p className="measure line-clamp-12 text-[16px] leading-[1.65] whitespace-pre-line">
          {pieces(entry.text, quoted, term).map((piece, i) =>
            piece.hit || (piece.quoted && strong) ? (
              <mark key={i} className="quoted">
                {piece.text}
              </mark>
            ) : piece.quoted ? (
              <span key={i} className="underline decoration-border-strong decoration-1 underline-offset-[5px]">
                {piece.text}
              </span>
            ) : (
              piece.text
            ),
          )}
        </p>
        <ReadDifferently readings={readings} />
      </div>
      <div className="@3xl:col-start-2 @5xl:col-start-3">
        <CitedBy cited={cited} arm={arm} />
      </div>
    </li>
  );
});
