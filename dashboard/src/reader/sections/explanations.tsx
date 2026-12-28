/** Competing explanations side by side, in the order of the analysis. None is ranked, and the counts are not compared. */
import { href } from "@/app/router";
import { Cite } from "@/components/shared/citation";
import { ClassGlyph } from "@/components/shared/glyph";
import { DisclosureLine } from "@/components/shared/disclosure";
import { Participant } from "@/components/shared/participant";
import { StatusGlyph } from "@/components/shared/status";
import type { Hypothesis } from "@/lib/bundle-types";
import { integer } from "@/lib/format";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { claimOf, EXPLANATION_STATUS, secondOpinion, type Side } from "../rest/model";
import { Fold, Onward, Prose } from "../rest/parts";
import { ReaderSection } from "../section";

const SHOWN = 4;
const HEAD: Record<Side, string> = { supporting: "First item for it that a second model confirmed", counter: "First item against it that a second model confirmed" };
/** Explanation, for, against. From 700 px on; below that every explanation is a card of its own. */
const COLUMNS = "min-[700px]:grid min-[700px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] min-[700px]:gap-x-8";

function Item({ h, side, author }: { h: Hypothesis; side: Side; author: string }) {
  const found = secondOpinion(h, side, author);
  return (
    <div className="mt-5 min-w-0 min-[700px]:mt-0">
      <dt className="label mb-1 text-foreground min-[700px]:sr-only">{HEAD[side]}</dt>
      <dd className="type-small text-muted-foreground">
        {found.link ? <Prose text={found.link.note} refs={[found.link.ref]} /> : <span className="text-faint">{found.none}</span>}
      </dd>
    </div>
  );
}

function Explanation({ h, author }: { h: Hypothesis; author: string }) {
  const { status, word } = EXPLANATION_STATUS[h.epistemic_status];
  const open = h.unknowns[0];
  return (
    <li className="w-[min(84vw,22rem)] flex-none snap-start rounded-panel border border-dashed border-dash p-5 min-[700px]:w-auto min-[700px]:rounded-none min-[700px]:border-0 min-[700px]:border-t min-[700px]:px-6 min-[700px]:py-6">
      <article aria-label={h.title} className={`${COLUMNS} min-[700px]:grid-rows-[auto_1fr]`}>
        <div className="min-w-0 min-[700px]:row-span-2">
          <h3 className="text-[17px] leading-snug font-semibold tracking-[-0.018em] text-strong">{h.title}</h3>
          <p className="type-small mt-2 text-muted-foreground">
            <Prose text={claimOf(h)} refs={[h.id]} />
          </p>
          <p className="status-word type-note mt-3">
            {status ? <StatusGlyph status={status} /> : <ClassGlyph value="self_report" />}
            {word}
          </p>
        </div>
        <dl className="contents">
          <Item h={h} side="supporting" author={author} />
          <Item h={h} side="counter" author={author} />
          <div className="mt-5 min-[700px]:col-span-2 min-[700px]:col-start-2 min-[700px]:mt-4 min-[700px]:border-t min-[700px]:border-dashed min-[700px]:border-border min-[700px]:pt-3">
            <dt className="label mb-1 text-foreground">What it does not explain</dt>
            <dd className="type-small text-muted-foreground">{open ? <Prose text={open} /> : <span className="text-faint">The analysis names nothing.</span>}</dd>
          </div>
        </dl>
      </article>
    </li>
  );
}

function Written() {
  const { bundle } = useReader();
  const { hypotheses, provenance } = bundle.analysis!;
  const shown = hypotheses.slice(0, SHOWN);
  const others = hypotheses.slice(SHOWN);
  return (
    <ReaderSection
      id="interpretations"
      origin="post_hoc_analysis"
      layer="Written by a model after the run. Possible, not established"
      aside={others.length ? `${shown.length} of ${integer(hypotheses.length)}, in no particular order.` : "In no particular order."}
    >
      <div className="min-[700px]:rounded-panel min-[700px]:border min-[700px]:border-dashed min-[700px]:border-dash">
        <div aria-hidden className={`${COLUMNS} label hidden px-6 py-3.5 text-muted-foreground max-[699px]:hidden`}>
          <span>Explanation</span>
          <span>{HEAD.supporting}</span>
          <span>{HEAD.counter}</span>
        </div>
        <ul className="-mx-(--gutter) flex snap-x snap-mandatory scroll-px-(--gutter) gap-3 overflow-x-auto px-(--gutter) pb-3 min-[700px]:mx-0 min-[700px]:block min-[700px]:overflow-visible min-[700px]:p-0">
          {shown.map((h) => (
            <Explanation key={h.id} h={h} author={provenance.author_model} />
          ))}
        </ul>
      </div>
      {others.length > 0 && (
        <div className="type-small mt-6 text-muted-foreground">
          <h3 className="label mb-2">Also proposed</h3>
          <ul className="min-[700px]:flex min-[700px]:flex-wrap min-[700px]:gap-x-6 min-[700px]:gap-y-1">
            {others.map((h) => (
              <li key={h.id} className="text-foreground max-[699px]:border-t max-[699px]:border-border max-[699px]:py-2.5">
                {h.title}
                <Cite refs={[h.id]} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
        <Onward href={href("research/hypotheses")}>{hypotheses.length > 1 ? `Compare all ${integer(hypotheses.length)} in Research` : "See everything on it in Research"}</Onward>
        <DisclosureLine line="How to read this">
          For each side you see one item: the first in the order of the analysis that another model than its author checked and confirmed. It need not be the strongest. More than one explanation can hold at once, and none is a finding.
        </DisclosureLine>
      </div>
    </ReaderSection>
  );
}

/** Without an analysis: the other readings that the participants themselves kept open. */
function Named() {
  const { run } = useReader();
  const people = run!.participants.filter((p) => p.alternative_readings.length);
  return (
    <ReaderSection id="interpretations" origin="experiment" aside="Other readings the models kept open.">
      <div className="grid gap-x-10 gap-y-10 min-[700px]:grid-cols-2">
        {people.map((p) => {
          const items = (texts: string[]) => (
            <ul className="divide-y divide-border">
              {texts.map((text) => (
                <li key={text} className="type-small py-3.5 text-muted-foreground">
                  {text}
                </li>
              ))}
            </ul>
          );
          const rest = p.alternative_readings.slice(3);
          return (
            <div key={p.id} className="min-w-0">
              <h3 className="mb-3">
                <Participant id={p.id} first={p.id === run!.participants[0]!.id} />
              </h3>
              <div className="border-t border-border">{items(p.alternative_readings.slice(0, 3))}</div>
              {rest.length > 0 && <Fold label={`${rest.length} more`}>{items(rest)}</Fold>}
            </div>
          );
        })}
      </div>
    </ReaderSection>
  );
}

export const Explanations = ({ sources }: SectionProps) => (sources.includes("analysis") ? <Written /> : <Named />);
