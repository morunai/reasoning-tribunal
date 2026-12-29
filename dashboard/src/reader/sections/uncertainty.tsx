/** What is open, who could answer it where the account says so, and what would change the assessment. */
import { href } from "@/app/router";
import { Cite } from "@/components/shared/citation";
import { ClassGlyph } from "@/components/shared/glyph";
import { LayerMark } from "@/components/shared/layer-mark";
import { splitLead } from "@/components/shared/long-text";
import { langOf, plural } from "@/lib/format";
import { uncertainty, type NamedText } from "@/lib/narrative";
import { cn } from "@/lib/utils";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { alsoOpen, openItems, type OpenItem } from "../rest/model";
import { Disputed } from "../disputed";
import { Fold } from "../rest/parts";
import { ReaderSection, RETOLD } from "../section";

/** So many are read at a glance; the others open on demand. */
const QUESTIONS = 6;
const CHANGES = 4;

function Changes({ items }: { items: readonly NamedText[] }) {
  return (
    <ul className="grid gap-x-10 min-[700px]:grid-cols-2">
      {items.map(({ ref, text }) => {
        const [lead, rest] = splitLead(text);
        return (
          <li key={ref} className="border-t border-border py-4">
            <p className="text-foreground">
              {lead}
              {!rest && <Cite refs={[ref]} />}
            </p>
            {rest && (
              <p className="type-small mt-1 text-muted-foreground">
                {rest}
                <Cite refs={[ref]} />
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Uncertainty({ sources }: SectionProps) {
  const { digest, run } = useReader();
  const told = sources[0] === "digest" ? digest! : null;
  const { items, from } = openItems(told, run);
  const changes = run ? uncertainty(run).changeConditions : [];
  const also = run && from !== "findings" ? alsoOpen(run) : null;
  const asked = items.some((item) => item.who);
  const questions = (part: readonly OpenItem[], offset = 0) => (
    <ul lang={told?.lang} className={cn(!asked && "grid gap-x-10 min-[700px]:grid-cols-2")}>
      {part.map((item, i) => (
        <li key={i} className="flex gap-3.5 border-t border-border py-4">
          <ClassGlyph value="unresolved" className="mt-[0.4em] size-3.5 text-muted-foreground" />
          <div className={cn("min-w-0 flex-1", asked && "min-[700px]:grid min-[700px]:grid-cols-[minmax(0,1fr)_14rem] min-[700px]:gap-x-10")}>
            <div className="min-w-0">
              <p lang={told ? undefined : langOf(item.text)} className={asked ? "text-[17px] leading-normal font-medium tracking-[-0.014em] text-strong" : "text-foreground"}>
                {item.text}
                <Cite refs={item.refs} />
              </p>
              <Disputed review={told?.uncertain[offset + i]?.review} />
            </div>
            {item.who && (
              <p className="type-small mt-1 text-muted-foreground min-[700px]:mt-0.5">
                <span lang="en" className="text-faint min-[700px]:sr-only">
                  Could answer:{" "}
                </span>
                {item.who}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
  // One or two behind a fold would cost more than they take.
  const cut = items.length > QUESTIONS + 2 ? QUESTIONS : items.length;
  const cutChanges = changes.length > CHANGES + 1 ? CHANGES : changes.length;
  return (
    <ReaderSection
      id="uncertainty"
      origin={told ? "post_hoc_analysis" : "experiment"}
      layer={told ? RETOLD : undefined}
      check={told?.uncertain}
      aside={from === "findings" ? "What the material does not settle." : items.length ? undefined : "What could change the answer."}
      meta={from !== "findings" && items.length > 0 ? `${plural(items.length, "question")} the record cannot answer.` : undefined}
    >
      {asked && (
        <div aria-hidden className="label mb-2.5 hidden grid-cols-[minmax(0,1fr)_14rem] gap-x-10 pl-7 text-muted-foreground min-[700px]:grid">
          <span>Open question</span>
          <span>Who could answer it</span>
        </div>
      )}
      {items.length > 0 && questions(items.slice(0, cut))}
      {cut < items.length && <Fold label={`${items.length - cut} more questions`}>{questions(items.slice(cut), cut)}</Fold>}
      {changes.length > 0 && (
        <div className={cn(items.length > 0 && "mt-12")}>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h3 className="type-section">What would change the assessment</h3>
            {told && <LayerMark origin="experiment">Recorded by the run, word for word</LayerMark>}
          </div>
          <Changes items={changes.slice(0, cutChanges)} />
          {cutChanges < changes.length && (
            <Fold label={`${changes.length - cutChanges} more`}>
              <Changes items={changes.slice(cutChanges)} />
            </Fold>
          )}
        </div>
      )}
      {also && (
        <p className="type-small mt-6 text-muted-foreground">
          The run also lists {also}.{" "}
          <a className="link" href={href("research/argument")}>
            See them in Research
          </a>
        </p>
      )}
    </ReaderSection>
  );
}
