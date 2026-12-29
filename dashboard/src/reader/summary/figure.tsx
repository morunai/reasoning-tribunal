/**
 * The figure of the first screen: the claim the case turns on at the right, passages about it at the left, and an empty
 * slot for what the record does not have. A bundle does not say whether a passage speaks for or against the claim, so the
 * lines are all alike, end side by side and carry nothing towards it. It is the one component that the two appearances draw
 * in their own way: Mono as a circle with a rim of light, Glow as a lit card. Data, order and words are the same. The words are text, so they wrap,
 * translate and can be read aloud; only the lines are drawn.
 */
import { X } from "lucide-react";
import { useAppearance } from "@/app/settings";
import { Cite } from "@/components/shared/citation";
import { splitLead } from "@/components/shared/long-text";
import { sourceName } from "@/components/shared/quote";
import { useEvidence } from "@/evidence/evidence-context";
import type { DigestPivot, DigestReview, TribunalRun } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { CLAIM_KIND } from "@/lib/labels";
import { pivotRef } from "@/lib/resolver";
import { cn } from "@/lib/utils";
import { Disputed } from "../disputed";
import { CLAIM_LIMIT, claimLength, clampWords, type AnswerPassage } from "./model";

interface FigureProps {
  /** What the figure shows, above it. */
  caption: string;
  /** What else a screen reader should know at once. */
  aside?: string;
  sources: readonly { ref: string; label: string; quote: string }[];
  /** Language of the labels, of the claim and of the missing support. Quotations keep their own. */
  lang?: string;
  claim: {
    /** What the claim is to the case: "It turns on this". */
    role: string;
    text: string;
    kind?: string;
    refs: readonly string[];
    /** What the evidence panel shows for it: the whole claim. */
    opens?: string;
  };
  missing?: DigestPivot["missing"];
  review?: DigestReview;
  note?: string;
}

/** Where line `i` of `count` leaves its passage, in percent. All rows have one height, so nothing is measured. */
const leaves = (i: number, count: number) => ((i + 0.5) / count) * 100;

/** From each passage to its own place at the edge of the claim. `reach`: how far the lines go on behind it, for a round edge. */
function Wires({ count, reach }: { count: number; reach: number }) {
  const arrives = (i: number) => 50 + (leaves(i, count) - 50) * 0.32;
  const all = Array.from({ length: count }, (_, i) => i);
  return (
    <div aria-hidden className="wires relative max-sm:hidden">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none" stroke="var(--wire)" strokeWidth="1.25">
        {all.map((i) => (
          <path key={i} d={`M0 ${leaves(i, count)} C 55 ${leaves(i, count)} 45 ${arrives(i)} 100 ${arrives(i)} H ${100 + reach}`} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {all.map((i) => (
        <span key={i} className="absolute -left-[2.5px] size-[5px] -translate-y-1/2 rounded-full bg-(--wire)" style={{ top: `${leaves(i, count)}%` }} />
      ))}
    </div>
  );
}

/** On phones the figure is a stack, and one short line leads from part to part. */
const Down = () => <span aria-hidden className="mx-auto block h-6 w-px bg-(--wire) sm:hidden" />;

/** The line that would lead from the empty slot to the claim, broken off. */
const BrokenOff = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("flex flex-col items-center gap-1 text-muted-foreground", className)}>
    <span className="w-0 flex-1 border-l-[1.5px] border-dashed border-control" />
    <X className="size-3.5 flex-none" strokeWidth={1.75} />
    <span className="w-0 flex-1 border-l-[1.5px] border-dashed border-control" />
  </span>
);

/** Cut for the eye only: paper, the evidence panel and whoever listens have all of it. A first sentence that fits is not cut. */
function Shortened({ text, limit }: { text: string; limit: number }) {
  const [lead] = splitLead(text);
  const shown = lead.length <= limit ? lead : clampWords(text, limit);
  if (shown === text) return text;
  return (
    <>
      <span aria-hidden className="print:hidden">
        {shown}
      </span>
      <span className="sr-only print:not-sr-only">{text}</span>
    </>
  );
}

const ABSENT = "Not in the record";

function Figure({ caption, aside, sources, lang, claim, missing, review, note }: FigureProps) {
  const [appearance] = useAppearance();
  const { open, current } = useEvidence();
  const circle = appearance === "mono";
  const length = claimLength(claim.text);

  const passages = (
    <ul className="grid gap-2 sm:auto-rows-fr">
      {sources.map((source, i) => (
        <li key={i} className="flex min-w-0">
          <button type="button" onClick={() => open(source.ref, undefined, sources.map((s) => s.ref))} aria-pressed={current?.id === source.ref} className="figure-card">
            <span lang={lang} className="type-note leading-[1.4]! text-muted-foreground">
              {source.label}
            </span>
            <q className="type-small line-clamp-3 text-[14px]! leading-[1.42]! text-strong">{source.quote}</q>
          </button>
        </li>
      ))}
    </ul>
  );

  const statement = claim.opens ? (
    <button type="button" lang={lang} onClick={() => open(claim.opens!)} aria-pressed={current?.id === claim.opens} className="claim-text">
      <Shortened text={claim.text} limit={CLAIM_LIMIT} />
    </button>
  ) : (
    <p className="claim-text">{claim.text}</p>
  );
  const cites = <Cite refs={claim.refs} />;

  const slot = missing && (
    <>
      <BrokenOff className="h-10 sm:hidden" />
      <button type="button" onClick={() => claim.opens && open(claim.opens)} className="figure-card sm:mt-2.5" data-empty>
        <span className="type-note flex flex-wrap items-baseline justify-between gap-x-4 leading-[1.4]! text-muted-foreground">
          <span lang={lang}>{missing.label}</span>
          <span>{ABSENT}</span>
        </span>
        <span lang={lang} className="type-small mt-0.5 line-clamp-3 text-[14px]! leading-[1.45]! text-foreground print:line-clamp-none">
          <Shortened text={missing.note} limit={170} />
        </span>
      </button>
    </>
  );
  const broken = missing && <BrokenOff className="min-h-8 w-full max-sm:hidden sm:row-start-3 sm:-mb-2.5" />;

  return (
    <figure className="hero-figure" data-drawn={circle ? "circle" : "card"}>
      <figcaption className="type-note mb-3 text-muted-foreground">
        {caption}
        {aside && <span className="sr-only"> {aside}</span>}
      </figcaption>
      <div className={cn("sm:grid", circle ? "sm:grid-cols-[minmax(0,1fr)_minmax(2.5rem,0.3fr)_auto]" : "sm:grid-cols-[minmax(0,1.15fr)_minmax(2.5rem,0.28fr)_minmax(0,1fr)]")}>
        {passages}
        <Wires count={sources.length} reach={circle ? 60 : 0} />
        <Down />
        <div className="grid justify-items-center sm:grid-rows-[1fr_auto_1fr]">
          {circle ? (
            <div className="claim sm:row-start-2" data-shape="circle" data-length={length}>
              <p className="sr-only">{claim.role}</p>
              {statement}
              <p className="type-note mt-1.5 text-muted-foreground">
                {claim.kind ?? claim.role}
                {cites}
              </p>
            </div>
          ) : (
            <div className="claim w-full sm:row-start-2" data-shape="card" data-length={length}>
              <p className="type-note text-muted-foreground">{claim.role}</p>
              <div className="mt-1">
                {statement}
                {!claim.kind && cites}
              </div>
              {claim.kind && (
                <p className="label mt-3 flex items-center gap-1.5 text-primary">
                  <svg aria-hidden viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="size-3.5 flex-none">
                    <path d="M3.5 2.5V5L8 9.5M12.5 2.5V5L8 9.5v4" />
                  </svg>
                  <span>
                    {claim.kind}
                    {cites}
                  </span>
                </p>
              )}
            </div>
          )}
          {broken}
        </div>
      </div>
      {slot}
      <Disputed review={review} />
      {note && <p className="type-note mt-3 text-muted-foreground">{note}</p>}
    </figure>
  );
}

/** The statement the case turns on, from the digest. */
export function PivotFigure({ pivot, lang }: { pivot: DigestPivot; lang: string }) {
  return (
    <Figure
      caption="What the case turns on, and what the record says about it"
      aside={`${plural(pivot.sources.length, "passage")}, for or against.${pivot.missing ? " One thing is not in the record." : ""}`}
      sources={pivot.sources.map(({ quote_ref, label, quote }) => ({ ref: quote_ref, label, quote }))}
      lang={lang}
      claim={{ role: "It turns on this", text: pivot.claim, kind: CLAIM_KIND[pivot.claim_kind], refs: pivot.refs, opens: pivotRef(lang) }}
      missing={pivot.missing}
      review={pivot.review}
    />
  );
}

/** Without a digest: passages behind the answer. It says what they are and does not say which matter most. */
export function AnswerFigure({ passages, run }: { passages: readonly AnswerPassage[]; run: TribunalRun }) {
  return (
    <Figure
      caption="What the answer rests on"
      sources={passages.map(({ entry, quote }) => ({ ref: entry.id, label: sourceName(entry.document), quote }))}
      claim={{ role: "The run's answer", text: `Rests on ${plural(run.answer.basis.length, "finding")}`, refs: ["answer"] }}
      note="Passages quoted by the first of these findings."
    />
  );
}
