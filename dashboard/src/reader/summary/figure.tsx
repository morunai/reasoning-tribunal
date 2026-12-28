/**
 * The figure of the first screen: passages at the left, what they feed at the right, and an empty slot for support that
 * the record does not have. The words are text, so they wrap, translate and can be read aloud; only the lines are drawn.
 */
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Cite } from "@/components/shared/citation";
import { sourceName } from "@/components/shared/quote";
import { useEvidence } from "@/evidence/evidence-context";
import type { DigestPivot, TribunalRun } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { Told } from "../told";
import { Disputed } from "../disputed";
import { CLAIM_KIND, type AnswerPassage } from "./model";

interface Source {
  ref: string;
  label: string;
  quote: string;
}

/** The lines meet the claim close together, in the order of the passages. All rows have one height, so nothing is measured. */
function Lines({ count }: { count: number }) {
  const from = (i: number) => ((i + 0.5) / count) * 100;
  const to = (i: number) => 50 + (from(i) - 50) * 0.16;
  return (
    <div aria-hidden className="relative max-sm:hidden">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none" stroke="var(--primary-fill)" strokeWidth="1.5">
        {Array.from({ length: count }, (_, i) => (
          <path key={i} d={`M0 ${from(i)} C 55 ${from(i)} 45 ${to(i)} 100 ${to(i)}`} vectorEffect="non-scaling-stroke" opacity="0.75" />
        ))}
      </svg>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="absolute -left-[3px] size-[6px] -translate-y-1/2 rounded-full bg-primary-fill" style={{ top: `${from(i)}%` }} />
      ))}
    </div>
  );
}

/** On phones the figure is a stack, and one short line leads from part to part. */
const Down = () => (
  <svg aria-hidden viewBox="0 0 2 24" className="mx-auto h-6 w-0.5 sm:hidden" stroke="var(--primary-fill)" strokeWidth="1.5">
    <path d="M1 0v24" />
  </svg>
);

const Broken = () => <span className="w-0 flex-1 border-l-[1.5px] border-dashed border-control" />;

function Figure({ sources, sourceLang, caption, claim, missing }: { sources: readonly Source[]; sourceLang?: string; caption: string; claim: ReactNode; missing?: ReactNode }) {
  const { open, current } = useEvidence();
  return (
    <figure className="hero-figure">
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="sm:grid sm:grid-cols-[minmax(0,1.3fr)_3.25rem_minmax(0,1fr)]">
        <ul className="grid auto-rows-fr max-sm:gap-2">
          {sources.map((source, i) => (
            <li key={i} className="flex sm:py-[3px]">
              <button
                type="button"
                onClick={() => open(source.ref)}
                aria-pressed={current?.id === source.ref}
                className="w-full rounded-panel border border-border bg-panel px-3.5 py-2 text-left transition-colors duration-(--dur-state) hover:border-border-strong hover:bg-raise aria-pressed:border-primary-fill"
              >
                <span lang={sourceLang} className="type-note block text-muted-foreground">
                  {source.label}
                </span>
                <q className="type-small line-clamp-3 leading-[1.4]! text-strong max-sm:line-clamp-2">{source.quote}</q>
              </button>
            </li>
          ))}
        </ul>
        <Lines count={sources.length} />
        <Down />
        <div className="grid grid-rows-[1fr_auto_1fr]">
          <div className="row-start-2 rounded-panel border border-primary-fill bg-panel p-4 shadow-[0_0_44px_var(--glow)]">{claim}</div>
          {/* The line that would lead here from the empty slot, broken off. */}
          {missing && (
            <div aria-hidden className="row-start-3 -mb-3 flex min-h-10 flex-col items-center gap-1 text-muted-foreground max-sm:my-0 max-sm:min-h-14">
              <Broken />
              <X className="size-3.5 flex-none" strokeWidth={1.75} />
              <Broken />
            </div>
          )}
        </div>
      </div>
      {missing}
    </figure>
  );
}

/** The statement the case turns on, from the digest. */
export function PivotFigure({ pivot, lang }: { pivot: DigestPivot; lang: string }) {
  const { missing } = pivot;
  const kind = CLAIM_KIND[pivot.claim_kind];
  return (
    <Figure
      sources={pivot.sources.map((s) => ({ ref: s.quote_ref, label: s.label, quote: s.quote }))}
      sourceLang={lang}
      caption={`What the case turns on, and ${plural(pivot.sources.length, "passage")} it is drawn from.${missing ? " One source of support is missing." : ""}`}
      claim={
        <>
          <p className="type-note text-muted-foreground">It turns on this</p>
          <p lang={lang} className="type-section mt-1 text-strong">
            {pivot.claim}
            <Cite refs={pivot.refs} />
          </p>
          <p className="label mt-3 text-primary">{kind}</p>
          <Disputed review={pivot.review} />
        </>
      }
      missing={
        missing && (
          <div className="rounded-panel border border-dashed border-control px-3.5 py-2.5 sm:mt-3">
            <p className="type-note flex flex-wrap items-baseline justify-between gap-x-4 text-muted-foreground">
              <span lang={lang}>{missing.label}</span>
              <span>No support from here</span>
            </p>
            <Told text={missing.note} lang={lang} limit={90} className="type-small leading-[1.45]! text-foreground" />
          </div>
        )
      }
    />
  );
}

/** Without a digest: passages behind the answer. It says what they are and does not say which matter most. */
export function AnswerFigure({ passages, run }: { passages: readonly AnswerPassage[]; run: TribunalRun }) {
  const basis = run.answer.basis.length;
  return (
    <Figure
      sources={passages.map(({ entry, quote }) => ({ ref: entry.id, label: sourceName(entry.document), quote }))}
      caption={`${plural(passages.length, "passage")} quoted by the findings behind the answer.`}
      claim={
        <>
          <p className="type-note text-muted-foreground">The run's answer</p>
          <p className="type-section mt-1 text-strong">
            Rests on {plural(basis, "finding")}
            <Cite refs={["answer"]} />
          </p>
          <p className="type-note mt-2 text-muted-foreground">These are passages that the first of them quote.</p>
        </>
      }
    />
  );
}
