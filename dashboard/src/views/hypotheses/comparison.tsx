import { useEffect, type ReactNode } from "react";
import { focusAfter } from "@/app/focus";
import { href } from "@/app/router";
import { DisclosureLine, DisclosureSection } from "@/components/shared/disclosure";
import { RefLink, RefList } from "@/components/shared/ref-link";
import { ReviewMark } from "@/components/shared/review-mark";
import { useEvidence } from "@/evidence/evidence-context";
import type { Hypothesis } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { briefOf, confirmedBy, FIRST_IN, firstItem } from "./brief";
import { LinkTable } from "./link-table";
import { StatedStatus } from "./marks";
import type { Matrix, Side } from "./model";
import { sameSource, sourcesOf } from "./sources";
import { useTrace } from "./use-targets";

/** The columns: a short name in the head of the table, the exact one for screen readers and on narrow screens. */
const COLUMNS = {
  supporting: { short: "Cited for it, first confirmed", exact: FIRST_IN.supporting },
  counter: { short: "Cited against it, first confirmed", exact: FIRST_IN.counter },
  open: { short: "Still open", exact: "Unresolved question, the first it lists" },
} as const;
const GRID = "@4xl:grid @4xl:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))] @4xl:gap-x-8";

/** The heading of a part is in sight where the table has no head. */
function Part({ title, always = false, children }: { title: string; always?: boolean; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className={cn("label mb-1 text-muted-foreground", !always && "@4xl:sr-only")}>{title}</h3>
      <div className="type-small">{children}</div>
    </section>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;

function FirstItem({ hypothesis, side, author }: { hypothesis: Hypothesis; side: Side; author: string }) {
  const { link, none } = firstItem(hypothesis, side);
  return (
    <Part title={COLUMNS[side].exact}>
      {link ? (
        <>
          <p>{link.note || "The analysis adds no note to this link."}</p>
          <p className="type-note mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
            <RefLink to={link.ref} />
            <span>
              <ReviewMark status={link.review.status} /> {confirmedBy(link, author)}
            </span>
          </p>
        </>
      ) : (
        <Quiet>{none}</Quiet>
      )}
    </Part>
  );
}

const linkId = (id: string) => `open-dossier-${id}`;

function Row({ hypothesis: h, author, confirmedOnly }: { hypothesis: Hypothesis; author: string; confirmedOnly: boolean }) {
  const { current } = useEvidence();
  const { claim, more, question, unexplained, notStated } = briefOf(h);
  const repeated = sourcesOf(h, useTrace(), confirmedOnly);
  const [next, ...others] = unexplained.unknowns;
  return (
    <article aria-labelledby={`hypothesis-${h.id}`} className={cn("grid gap-y-5 border-t border-dashed border-dash px-(--space-panel) py-6 first:border-t-0 @4xl:py-7", GRID, current?.id === h.id && "is-chosen bg-raise")}>
      <div className="min-w-0">
        <h2 id={`hypothesis-${h.id}`} className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-strong">
          {h.title}
        </h2>
        <p className="type-small mt-2 text-muted-foreground">
          {claim}
          {more && (
            <span className="text-faint">
              {" "}
              <span aria-hidden>…</span>
              <span className="sr-only">The statement goes on in the dossier.</span>
            </span>
          )}
        </p>
        <p className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <RefLink to={h.id} />
          <StatedStatus status={h.epistemic_status} />
          <a id={linkId(h.id)} className="link type-note pointer-coarse:py-1" href={href("research/hypotheses", { layout: "board", h: h.id, ...(confirmedOnly ? { links: "confirmed" } : {}) })}>
            Open the dossier<span className="sr-only"> of {h.id}</span>
          </a>
        </p>
        {repeated.length > 0 && (
          <ul aria-label={`Sources that several links of ${h.id} go back to`} className="type-note mt-3.5 space-y-1.5 text-muted-foreground">
            {repeated.map(({ sources, links }) => (
              <li key={sources.join(" ")}>
                <RefList refs={sources} /> <span>{sameSource(sources.length, links.length)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <FirstItem hypothesis={h} side="supporting" author={author} />
      <FirstItem hypothesis={h} side="counter" author={author} />
      <div className="grid content-start gap-5">
        <Part title={COLUMNS.open.exact}>{question ? <p>{question}</p> : <Quiet>The analysis lists none. That does not mean that everything is known.</Quiet>}</Part>
        <Part always title="What this does not explain">
          {notStated ? (
            <Quiet>{notStated}</Quiet>
          ) : (
            <>
              {next && <p>{next}</p>}
              {others.length > 0 && <p className="type-note mt-1 text-muted-foreground">{plural(others.length, "more unknown")} in the dossier</p>}
              {unexplained.alternatives.length > 0 && (
                <p className="type-note mt-2 text-muted-foreground">
                  Alternatives it names <RefList refs={unexplained.alternatives} />
                </p>
              )}
            </>
          )}
        </Part>
      </div>
    </article>
  );
}

interface Props {
  hypotheses: Hypothesis[];
  matrix: Matrix;
  confirmedOnly: boolean;
  author: string;
  /** The hypothesis whose dossier the reader comes back from. */
  chosen: string | null;
  /** Whether the table of every link starts open. */
  table: boolean;
}

/** The hypotheses below each other with the same parts at the same place, then every link as a table. */
export function Comparison({ hypotheses, matrix, confirmedOnly, author, chosen, table }: Props) {
  useEffect(() => {
    if (!chosen) return;
    focusAfter(() => {
      const link = document.getElementById(linkId(chosen));
      link?.scrollIntoView({ block: "center" });
      return link;
    });
  }, [chosen]);
  const items = matrix.shared.length + matrix.single.length + matrix.rejected.length;
  return (
    <>
      <div data-origin="post_hoc_analysis" className="panel p-0!">
        <div aria-hidden className={cn("label hidden border-b border-dashed border-dash px-(--space-panel) py-3 text-faint", GRID)}>
          <span>Explanation</span>
          {(["supporting", "counter", "open"] as const).map((column) => (
            <span key={column}>{COLUMNS[column].short}</span>
          ))}
        </div>
        {/* Their own box, so that the first of them has no line above it. */}
        <div>
          {hypotheses.map((h) => (
            <Row key={h.id} hypothesis={h} author={author} confirmedOnly={confirmedOnly} />
          ))}
        </div>
      </div>
      <p className="type-note mt-4 text-muted-foreground">For and against: the first item a second model confirmed, in the order of the analysis. It need not be the strongest.</p>
      <DisclosureLine className="mt-1 mb-8" line="What “the same source, cited n times” counts">
        “The same source, cited n times” counts the links for and against that go back to one input passage or one recorded item, by their references and quotes. Repeated tellings are one source, not several. A link can rest on other passages too. Rejected links are left out.
      </DisclosureLine>
      <DisclosureSection title="Every linked item, side by side" hint={plural(items, "item")} origin="post_hoc_analysis" defaultOpen={table} lazy>
        <LinkTable hypotheses={hypotheses} matrix={matrix} />
      </DisclosureSection>
    </>
  );
}
