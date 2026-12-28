import { useInspector } from "@/inspector/inspector-context";
import { RefLink } from "@/components/shared/ref-link";
import type { Hypothesis } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { LinkNotes, ReviewMark, SIDE, SideGlyph, StatusTag } from "./marks";
import { countedLinks, isRejected, type CitedLink, type Matrix, type MatrixRow } from "./model";
import { useTargets } from "./use-targets";

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** What the row makes visible, in words. */
export function notesOf({ use }: MatrixRow): string[] {
  return [
    ...(use.competing.length ? [`Cited in support of competing explanations: ${list.format(use.competing)}`] : []),
    ...(use.split ? ["Cited for one explanation and against another"] : []),
  ];
}

function Cell({ links }: { links: CitedLink[] | undefined }) {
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
            <LinkNotes link={c.link} className="mt-0.5 max-w-64" />
          </li>
        );
      })}
    </ul>
  );
}

const first = "sticky left-0 z-10 w-36 min-w-36 border-r border-border pr-3 text-left align-top sm:w-80 sm:min-w-72";

function Row({ row, hypotheses }: { row: MatrixRow; hypotheses: Hypothesis[] }) {
  const { current } = useInspector();
  const target = useTargets()(row.ref);
  const notes = notesOf(row);
  const selected = current?.id === row.key;
  return (
    <tr className={cn("group border-b border-border", selected && "bg-accent")}>
      <th scope="row" className={cn(first, "py-2.5 font-normal", selected ? "bg-accent" : "bg-background")}>
        <RefLink to={row.ref} />
        <p className="mt-1 line-clamp-3 text-[12.5px] leading-snug">{target?.text ?? "This reference leads to nothing in the bundle."}</p>
        {notes.map((note) => (
          <p key={note} className="mt-1.5 border-l-2 border-dashed border-(--origin-post_hoc_analysis) pl-2 text-[12px] leading-snug font-medium">
            {note}
          </p>
        ))}
      </th>
      {hypotheses.map((h) => (
        <td key={h.id} className="min-w-44 py-2.5 pl-4 align-top">
          <Cell links={row.cells.get(h.id)} />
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
  return (
    <div role="region" aria-label="Comparison of hypotheses" tabIndex={0} className="overflow-x-auto border-y border-border-strong">
      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">Which item each hypothesis cites, on which side, and what a reviewer made of the link</caption>
        <thead>
          <tr className="border-b border-border-strong">
            <th scope="col" className={cn(first, "label bg-background py-3 align-bottom text-muted-foreground")}>
              Item of the run
            </th>
            {hypotheses.map((h) => (
              <th key={h.id} scope="col" className="min-w-44 py-3 pl-4 text-left align-top font-normal">
                <RefLink to={h.id} />
                <span className="mt-1.5 mb-2 block leading-snug font-semibold">{h.title}</span>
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
                  <Row key={row.key} row={row} hypotheses={hypotheses} />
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
              <td key={h.id} className="min-w-44 py-2.5 pl-4 align-top tabular-nums">
                {countedLinks(h.supporting, confirmedOnly).length} in support
                <br />
                {countedLinks(h.counter, confirmedOnly).length} against
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
