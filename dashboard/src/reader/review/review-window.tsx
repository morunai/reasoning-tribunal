/** One change, read like a pull request: the line that went, who objected and with which passages, the line that came, and whether that settled it. */
import { useState, type ReactNode } from "react";
import { Cite } from "@/components/shared/citation";
import { DiffLines, DiffText } from "@/components/shared/diff";
import { ClassWord, LayerMark } from "@/components/shared/layer-mark";
import { LongText } from "@/components/shared/long-text";
import { Participant, participantName } from "@/components/shared/participant";
import { lineText, Marked, sourceName } from "@/components/shared/quote";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { DigestChange } from "@/lib/bundle-types";
import type { Motive, Wording } from "@/lib/narrative";
import { cn } from "@/lib/utils";
import { RETOLD } from "../section";
import { CLASS_OF, itemFate, motiveFate, muchLonger, shownQuotes, type ReviewItem } from "./model";
import { Disputed } from "../disputed";
import { Fate, Opens, QUIET_MORE } from "./parts";

/** Above this many characters both texts are shown in part at first, so that the objection stays in sight. */
const LONG = 900;

type View = "before" | "objection" | "after";

const authorOf = (item: ReviewItem) => (item.by?.kind === "participant" ? item.by.id : "synthesizer");

function heading(item: ReviewItem): string {
  if (item.told || item.object !== "statement" || !item.by) return item.title;
  return item.by.kind === "participant" ? `A statement by ${participantName(item.by.id)}` : item.title;
}

/** The change in the words of the digest: one line out, one line in, and the reason. */
function Told({ told, lang }: { told: DigestChange; lang: string }) {
  return (
    <div className="border-b border-border p-(--space-panel)">
      <DiffLines before={told.plain_before} after={told.plain_after} lang={lang} className="[&_.diff-line]:text-[15px]" />
      <p className="mt-4 text-[15px]">
        <span className="font-medium text-strong">Why. </span>
        <span lang={lang}>{told.why}</span>
        <Cite refs={told.refs} />
      </p>
      <Disputed review={told.review} />
      <LayerMark origin="post_hoc_analysis" className="mt-4">
        {RETOLD}
      </LayerMark>
    </div>
  );
}

function Side({ item, side, first, clipped, className }: { item: ReviewItem; side: "before" | "after"; first?: string; clipped: boolean; className?: string }) {
  const wording: Wording | null = item[side];
  const author = authorOf(item);
  return (
    <div className={cn("flex min-w-0 flex-col p-(--space-panel)", className)}>
      <Participant id={author} first={author === first}>
        {side === "before" ? "wrote at first" : "wrote after review"}
      </Participant>
      {wording ? (
        <p className={cn("mt-3 text-[15px] leading-[1.7] whitespace-pre-line", side === "before" && "text-muted-foreground", clipped && "max-h-96 overflow-hidden mask-b-from-60%")}>
          {item.reworded && item.diff?.inline ? <DiffText segments={item.diff.segments} side={side} /> : wording.text}
        </p>
      ) : (
        <p className="mt-3 text-[15px] text-muted-foreground">Taken back. No new wording took its place.</p>
      )}
      {wording?.status && <ClassWord value={CLASS_OF[wording.status]} plain className="mt-4" />}
    </div>
  );
}

function Passages({ motive }: { motive: Motive }) {
  if (motive.kind === "objection") {
    return motive.evidence.length ? (
      <p className="type-small text-muted-foreground">
        It points to other parts of the record
        <Cite refs={motive.evidence} max={6} />
      </p>
    ) : null;
  }
  if (!motive.quotes.length) return null;
  return (
    <div>
      <p className="label text-muted-foreground">{motive.quotes.length === 1 ? "The passage behind it" : "The passages behind it"}</p>
      <div className="mt-3 space-y-4">
        {shownQuotes(motive.quotes).map(({ quote, text, part, source, lines, entry, elsewhere }, i) => {
          const place = [source && sourceName(source), lines && lineText(...lines)].filter(Boolean).join(", ");
          return (
            <figure key={i} className="border-l-2 border-border-strong pl-3.5">
              <blockquote className={cn("type-small whitespace-pre-line", part && "text-muted-foreground")}>{part ? <Marked text={text} part={part} /> : text}</blockquote>
              <figcaption className="type-note mt-1.5 text-muted-foreground">
                {place && (entry ? <Opens to={entry}>{place}</Opens> : place)}
                {elsewhere > 0 && `${place ? ". " : ""}The same words also stand elsewhere.`}
                {!quote.found && <span className="text-critical"> These words were not found in the input.</span>}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}

function Objection({ motive, author, first, fate }: { motive: Motive; author: string; first?: string; fate: string | null }) {
  const passages = motive.kind === "objection" ? motive.evidence.length : motive.quotes.length;
  return (
    <div className={cn("grid content-start gap-x-10 gap-y-5 p-(--space-panel)", passages > 0 && "@2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @2xl:grid-rows-[auto_1fr]")}>
      <div className="min-w-0">
        <Participant id={motive.raisedBy} first={motive.raisedBy === first}>
          {motive.own ? "questioned its own wording" : "objected"}
          <Cite refs={[motive.ref]} />
        </Participant>
        <LongText text={motive.text} rest="Read the whole objection" className={cn("mt-2.5 text-[15px]", QUIET_MORE)} />
      </div>
      {passages > 0 && (
        <div className="min-w-0 @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1">
          <Passages motive={motive} />
        </div>
      )}
      <div className="min-w-0 empty:hidden">
        {motive.reply && (
          <div className="border-t border-border pt-4">
            <Participant id={author} first={author === first}>
              replied
            </Participant>
            <LongText text={motive.reply} rest="Read the whole reply" className={cn("type-small mt-2 text-muted-foreground", QUIET_MORE)} />
          </div>
        )}
        {fate && (
          <Fate value={motive.standing ? "unchecked" : "settled"} className="mt-4">
            {fate}
          </Fate>
        )}
      </div>
    </div>
  );
}

export function ReviewWindow({ item, first }: { item: ReviewItem; first?: string }) {
  const [view, setView] = useState<View>("before");
  const [whole, setWhole] = useState(false);
  const fate = itemFate(item);
  // Where all objections ended alike, the line under the title says it.
  const mixed = new Set(item.motives.map(motiveFate)).size > 1;
  const long = Math.max(item.before?.text.length ?? 0, item.after?.text.length ?? 0) > LONG;
  const clipped = long && !whole;
  const wide = item.before !== null && item.after !== null && muchLonger(item.before.text, item.after.text);
  // Below the width for two columns one pane is shown at a time. Paper has them all.
  const pane = (...names: View[]) => (names.includes(view) ? undefined : "not-print:@max-2xl:hidden");
  const hint = !item.after ? null : !item.reworded ? "The words stayed as they were. Only the label or the sources changed." : item.diff?.inline ? "Struck words went. Marked words are new." : "Too little was kept to compare word by word.";
  const segments: { value: View; label: ReactNode }[] = [
    { value: "before", label: "Before" },
    { value: "objection", label: item.motives.length > 1 ? "Objections" : "Objection" },
    { value: "after", label: "After" },
  ];
  return (
    <article aria-labelledby="change-title" data-change={item.key} className="appear min-w-0">
      <header className="border-b border-border px-(--space-panel) py-4.5">
        <h3 id="change-title" lang={item.lang} className="type-section">
          {heading(item)}
        </h3>
        {fate && (
          <Fate value={item.standing} className="mt-1">
            {fate}
          </Fate>
        )}
      </header>
      {item.told && <Told told={item.told} lang={item.lang!} />}
      {item.before ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border bg-raise px-(--space-panel) py-2.5">
            <LayerMark origin="experiment">Recorded by the run, word for word</LayerMark>
            {hint && <span className="type-note text-muted-foreground">{hint}</span>}
          </div>
          <div className="border-b border-border p-3 @2xl:hidden print:hidden">
            <SegmentedControl fill label="Part of the change" value={view} onChange={setView} segments={segments} />
          </div>
          {/* In the order of events. Side by side, the objection stands under both texts. */}
          <div className={cn("grid grid-cols-1", wide ? "@2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "@2xl:grid-cols-2")}>
            <Side item={item} side="before" first={first} clipped={clipped} className={pane("before")} />
            <div className={cn("divide-y divide-border border-border bg-raise @2xl:col-span-2 @2xl:row-start-3 @2xl:border-t", pane("objection"))}>
              {item.motives.map((motive) => (
                <Objection key={motive.ref} motive={motive} author={authorOf(item)} first={first} fate={mixed ? motiveFate(motive) : null} />
              ))}
              {!item.motives.length && <p className="type-small p-(--space-panel) text-muted-foreground">The record links no challenge to this change, so it gives no reason for it.</p>}
            </div>
            <Side item={item} side="after" first={first} clipped={clipped} className={cn("@2xl:col-start-2 @2xl:row-start-1 @2xl:border-l @2xl:border-border", pane("after"))} />
            {long && (
              <div className={cn("no-print px-(--space-panel) pb-5 @2xl:col-span-2 @2xl:row-start-2 @2xl:border-t @2xl:border-border @2xl:py-3 @2xl:text-center", pane("before", "after"))}>
                <Button variant="ghost" size="sm" aria-expanded={whole} onClick={() => setWhole(!whole)}>
                  {whole ? "Show less of both texts" : item.after ? "Show both texts in full" : "Show the whole text"}
                </Button>
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="type-small p-(--space-panel) text-muted-foreground">The run of this page holds no wording before and after for it.</p>
      )}
    </article>
  );
}
