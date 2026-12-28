import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useInspector } from "@/inspector/inspector-context";
import { RefLink } from "@/components/shared/ref-link";
import { ReviewMark } from "@/components/shared/review-mark";
import { Button } from "@/components/ui/knowns/button";
import type { Hypothesis } from "@/lib/bundle-types";
import { tallyLinks, tallyText } from "@/lib/selectors";
import { cn } from "@/lib/utils";
import { LinkNotes, SIDE, SideGlyph, StatusTag } from "./marks";
import { countedLinks, isRejected, type CitedLink, type Matrix, type MatrixRow } from "./model";
import { useTargets } from "./use-targets";

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** What the row makes visible, in words. */
export function notesOf({ use }: MatrixRow): string[] {
  const { competing, split, disputed } = use;
  return [
    ...(competing.length ? [`Cited in support of competing explanations: ${list.format(competing)}${disputed.competing ? ", including disputed links" : ""}`] : []),
    ...(split ? [`Cited for one explanation and against another${disputed.split ? ", including disputed links" : ""}`] : []),
  ];
}

/** Short enough for seven columns side by side. What author and reviewer wrote opens with the row. */
function Cell({ links, open }: { links: CitedLink[] | undefined; open: boolean }) {
  if (!links) return <span className="text-[12px] text-muted-foreground">not linked</span>;
  return (
    <ul className="space-y-1.5">
      {links.map((c, i) => {
        const rejected = isRejected(c.link);
        return (
          <li key={i}>
            <span className={cn("flex items-center gap-1.5 font-medium", rejected && "text-muted-foreground")}>
              <SideGlyph side={c.side} className={rejected ? undefined : "text-(--origin-post_hoc_analysis)"} />
              <span className={rejected ? "line-through" : undefined}>{SIDE[c.side]}</span>
            </span>
            <span className="text-[12px]">
              <ReviewMark status={c.link.review.status} />
            </span>
            {open && <LinkNotes link={c.link} className="mt-0.5 [overflow-wrap:anywhere]" />}
          </li>
        );
      })}
    </ul>
  );
}

const first = "sticky left-0 z-10 w-36 min-w-36 border-r border-border pr-3 text-left align-top sm:w-68 sm:min-w-68";
const column = "min-w-[7.5rem] pl-3 align-top";
/** The names of the columns stay in sight. Joined borders do not stick, so the line below is a shadow. */
const top = "sticky top-0 bg-background shadow-[inset_0_-1px_var(--border-strong)]";

function Row({ row, hypotheses, open, toggle }: { row: MatrixRow; hypotheses: Hypothesis[]; open: boolean; toggle: () => void }) {
  const { current } = useInspector();
  const target = useTargets()(row.ref);
  const selected = current?.id === row.key;
  const written = [...row.cells.values()].flat().some(({ link }) => link.note || link.review.note);
  return (
    <tr className={cn("group border-b border-border", selected && "bg-accent")}>
      <th scope="row" className={cn(first, "py-2.5 font-normal", selected ? "bg-accent" : "bg-background")}>
        <span className="flex flex-wrap items-center justify-between gap-x-2">
          <RefLink to={row.ref} />
          {written && (
            <button type="button" aria-expanded={open} aria-label={`Notes on ${row.ref}`} onClick={toggle} className="inline-flex items-center gap-1 text-[12px] text-primary pointer-coarse:py-1">
              Notes <ChevronDown aria-hidden className={cn("size-3", !open && "-rotate-90")} />
            </button>
          )}
        </span>
        <p className={cn("mt-1 text-[12.5px] leading-snug", !open && "line-clamp-2")}>{target?.text ?? "This reference leads to nothing in the bundle."}</p>
        {notesOf(row).map((note, i) => (
          <p key={i} className="mt-1.5 border-l-2 border-dashed border-(--origin-post_hoc_analysis) pl-2 text-[12px] leading-snug font-medium">
            {note}
          </p>
        ))}
      </th>
      {hypotheses.map((h) => (
        <td key={h.id} className={cn(column, "py-2.5")}>
          <Cell links={row.cells.get(h.id)} open={open} />
        </td>
      ))}
    </tr>
  );
}

/** Hypotheses as columns, the items they link to as rows. */
export function Comparison({ hypotheses, matrix, confirmedOnly }: { hypotheses: Hypothesis[]; matrix: Matrix; confirmedOnly: boolean }) {
  const groups = [
    ["Linked to more than one explanation", matrix.shared],
    ["Linked to one explanation only", matrix.single],
    ["Every link rejected by a reviewer, not counted", matrix.rejected],
  ] as const;
  const keys = groups.flatMap(([, rows]) => rows.map((row) => row.key));
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const allOpen = keys.every((key) => open.has(key));
  const toggle = (key: string) => setOpen((now) => (now.has(key) ? new Set([...now].filter((k) => k !== key)) : new Set([...now, key])));

  // Says which columns lie outside, because a cut table looks complete.
  const box = useRef<HTMLDivElement>(null);
  const [outside, setOutside] = useState("");
  const look = useCallback(() => {
    const edge = box.current!.getBoundingClientRect().right;
    const beyond = [...box.current!.querySelectorAll<HTMLElement>("th[data-column]")].filter((th) => th.getBoundingClientRect().right > edge + 8);
    setOutside(list.format(beyond.map((th) => th.dataset.column!)));
  }, []);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(look);
    observer.observe(box.current!);
    look();
    return () => observer.disconnect();
  }, [look, hypotheses]);

  return (
    <>
      <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-x-5 gap-y-1 text-[12.5px]">
        <p className="text-muted-foreground">{outside ? `Further to the right: ${outside}. Scroll the table sideways.` : "Every explanation is in sight."}</p>
        <Button variant="quiet" size="sm" onClick={() => setOpen(allOpen ? new Set() : new Set(keys))}>
          {allOpen ? "Close all notes" : "Open all notes"}
        </Button>
      </div>
      <div ref={box} onScroll={look} role="region" aria-label="Comparison of hypotheses" tabIndex={0} className="max-h-[85dvh] overflow-auto border-y border-border-strong print:max-h-none">
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">Which item each hypothesis cites, on which side, and what a reviewer made of the link</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(first, top, "label z-30 py-3 align-bottom text-muted-foreground")}>
                Item of the run
              </th>
              {hypotheses.map((h) => (
                <th key={h.id} data-column={h.id} scope="col" className={cn(column, top, "z-20 py-2.5 text-left font-normal")}>
                  <RefLink to={h.id} />
                  <span title={h.title} className="mt-1.5 mb-1.5 line-clamp-4 text-[12px] leading-snug font-semibold [overflow-wrap:anywhere]">
                    {h.title}
                  </span>
                  <StatusTag status={h.epistemic_status} />
                </th>
              ))}
            </tr>
          </thead>
          {groups.map(
            ([title, rows]) =>
              rows.length > 0 && (
                <tbody key={title}>
                  <tr className="border-b border-border bg-panel">
                    <th scope="rowgroup" colSpan={hypotheses.length + 1} className="label py-1.5 text-left text-muted-foreground">
                      <span className="sticky left-0 inline-block max-w-[80vw] px-2">
                        {title} <span className="text-foreground">{rows.length}</span>
                      </span>
                    </th>
                  </tr>
                  {rows.map((row) => (
                    <Row key={row.key} row={row} hypotheses={hypotheses} open={open.has(row.key)} toggle={() => toggle(row.key)} />
                  ))}
                </tbody>
              ),
          )}
          <tfoot>
            <tr className="border-t border-border-strong">
              <th scope="row" className={cn(first, "bg-background py-2.5 font-normal")}>
                Number of links
                <span className="block text-[12px] text-muted-foreground">not strength of support</span>
              </th>
              {hypotheses.map((h) => (
                <td key={h.id} className={cn(column, "space-y-1.5 py-2.5 text-[12px] tabular-nums")}>
                  <p>In support {tallyText(tallyLinks(countedLinks(h.supporting, confirmedOnly)))}</p>
                  <p>Against {tallyText(tallyLinks(countedLinks(h.counter, confirmedOnly)))}</p>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
