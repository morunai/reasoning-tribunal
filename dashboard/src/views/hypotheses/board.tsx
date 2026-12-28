import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { LongText } from "@/components/shared/long-text";
import { Button } from "@/components/ui/knowns/button";
import { ReviewedLinkItem } from "@/inspector/details";
import { useInspector } from "@/inspector/inspector-context";
import { RefLink, RefList } from "@/components/shared/ref-link";
import type { Hypothesis, ReviewedLink } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { tallyLinks, tallyText } from "@/lib/selectors";
import { cn } from "@/lib/utils";
import { SIDE, StatusTag, statusText } from "./marks";
import { countedLinks, isRejected, sharedWith, shownLinks, type Matrix, type Side } from "./model";

const heading = "label mb-2 text-muted-foreground";

function Links({ side, links, confirmedOnly }: { side: Side; links: ReviewedLink[]; confirmedOnly: boolean }) {
  const shown = shownLinks(links, confirmedOnly);
  const counted = tallyText(tallyLinks(countedLinks(links, confirmedOnly)));
  const rejected = shown.filter(isRejected).length;
  const hidden = links.length - shown.length;
  return (
    <section>
      <h3 className={heading}>
        {side === "supporting" ? "Cited in support" : "Cited against"} <span className="text-foreground normal-case tabular-nums">{counted}</span>
        {rejected > 0 && <span className="normal-case tracking-normal"> and {rejected} rejected, not counted</span>}
      </h3>
      {shown.length > 0 ? (
        <ul className="space-y-3 text-[13px]">
          {shown.map((link, i) => (
            <ReviewedLinkItem key={`${link.ref}-${i}`} link={link} />
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">{links.length ? "No link here was confirmed by a second model." : "The author names nothing."}</p>
      )}
      {hidden > 0 && <p className="mt-2 text-[12px] text-muted-foreground">{plural(hidden, "link")} left out by the filter</p>}
    </section>
  );
}

function Dossier({ hypothesis: h, matrix, confirmedOnly, open, toggle }: { hypothesis: Hypothesis; matrix: Matrix; confirmedOnly: boolean; open: boolean; toggle: () => void }) {
  const { current } = useInspector();
  const selected = current?.id === h.id;
  const elsewhere = sharedWith(h.id, matrix);
  return (
    <article aria-labelledby={`dossier-${h.id}`} className={cn("chamfer @container flex flex-col border border-border bg-panel", selected && "brackets bg-popover")}>
      <header className="p-4">
        <div className="flex flex-wrap items-center gap-2 pr-3">
          <RefLink to={h.id} />
          <StatusTag status={h.epistemic_status} />
        </div>
        <h2 id={`dossier-${h.id}`} className="mt-3 text-[18px] leading-snug font-semibold tracking-[-0.01em] text-balance">
          {h.title}
        </h2>
        <LongText className="measure mt-1.5 text-[15px] leading-relaxed" text={h.statement} rest="The rest of the statement" />
        <p className="mt-2 text-[12px] text-muted-foreground">Status as given by the author. {statusText(h.epistemic_status)}</p>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] tabular-nums">
          {(["supporting", "counter"] as const).map((side) => (
            <div key={side} className="flex gap-1.5">
              <dt className="text-muted-foreground">{side === "supporting" ? "Cited in support" : "Cited against"}</dt>
              <dd>{tallyText(tallyLinks(countedLinks(h[side], confirmedOnly)))}</dd>
            </div>
          ))}
        </dl>
        <button type="button" aria-expanded={open} aria-controls={`parts-${h.id}`} onClick={toggle} className="mt-3 inline-flex items-center gap-1.5 text-[13px] text-primary pointer-coarse:py-2">
          <ChevronDown aria-hidden className={cn("size-3.5", !open && "-rotate-90")} />
          {open ? "Close" : "Open"} the links, alternatives and unknowns<span className="sr-only"> of {h.id}</span>
        </button>
      </header>
      <div id={`parts-${h.id}`} hidden={!open} className="border-t border-dashed border-(--origin-post_hoc_analysis) print:block">
      <div className="grid gap-x-6 gap-y-5 p-4 @md:grid-cols-2">
        <Links side="supporting" links={h.supporting} confirmedOnly={confirmedOnly} />
        <Links side="counter" links={h.counter} confirmedOnly={confirmedOnly} />
      </div>
      <div className="grid flex-1 content-start gap-x-6 gap-y-5 border-t border-border p-4 @md:grid-cols-2">
        <section>
          <h3 className={heading}>Alternatives named</h3>
          <RefList refs={h.alternatives} none="No other explanation is named." />
        </section>
        <section>
          <h3 className={heading}>Items other explanations use too</h3>
          {elsewhere.length ? (
            <ul className="space-y-1.5 text-[13px]">
              {elsewhere.map(({ row, others }) => (
                <li key={row.key}>
                  <RefLink to={row.ref} />{" "}
                  {others.map((c, i) => (
                    <span key={i}>
                      {i > 0 && ", "}
                      {SIDE[c.side]} {c.hypothesis}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted-foreground">None among the links shown.</p>
          )}
        </section>
        <section>
          <h3 className={heading}>Where the models disagreed</h3>
          {h.model_disagreement.length ? (
            <ul className="space-y-2.5 text-[13px]">
              {h.model_disagreement.map((d, i) => (
                <li key={i}>
                  <p>{d.note}</p>
                  {d.refs.length > 0 && (
                    <p className="mt-1">
                      <RefList refs={d.refs} />
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted-foreground">The author names no disagreement.</p>
          )}
        </section>
        <section>
          <h3 className={heading}>What remains unknown</h3>
          {h.unknowns.length ? (
            <ul className="list-[square] space-y-1 pl-4 text-[13px] marker:text-muted-foreground">
              {h.unknowns.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted-foreground">The author names nothing. That does not mean that everything is known.</p>
          )}
        </section>
      </div>
      </div>
    </article>
  );
}

/** One dossier per hypothesis, in the order of the bundle. */
export function Board({ hypotheses, matrix, confirmedOnly }: { hypotheses: Hypothesis[]; matrix: Matrix; confirmedOnly: boolean }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const allOpen = hypotheses.every((h) => open.has(h.id));
  const toggle = (id: string) => setOpen((now) => (now.has(id) ? new Set([...now].filter((x) => x !== id)) : new Set([...now, id])));
  return (
    <>
      <div className="mb-2 flex min-h-7 items-center justify-end">
        <Button variant="quiet" size="sm" onClick={() => setOpen(allOpen ? new Set() : new Set(hypotheses.map((h) => h.id)))}>
          {allOpen ? "Close all" : "Open all"}
        </Button>
      </div>
      <div className="grid items-start gap-5 @5xl:grid-cols-2">
        {hypotheses.map((h) => (
          <Dossier key={h.id} hypothesis={h} matrix={matrix} confirmedOnly={confirmedOnly} open={open.has(h.id)} toggle={() => toggle(h.id)} />
        ))}
      </div>
    </>
  );
}
