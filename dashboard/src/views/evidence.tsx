import {
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { navigate, useLocation } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { Section, ViewHeader } from "@/components/shared/layout";
import { OriginBlock } from "@/components/shared/origin";
import { RefLink } from "@/components/shared/ref-link";
import { Select } from "@/components/shared/select";
import { Button } from "@/components/ui/knowns/button";
import { Empty } from "@/components/ui/knowns/empty";
import { useInspector } from "@/inspector/inspector-context";
import type { Entry } from "@/lib/bundle-types";
import { citedBy, filterEntries, NO_FILTERS, type EntryFilters } from "@/lib/evidence";
import { bytes, integer, NONE, plural, sentTime } from "@/lib/format";
import { SOURCE_KIND } from "@/lib/labels";
import { evidenceSize } from "@/lib/selectors";
import { cn } from "@/lib/utils";

const PAGE = 100;

interface Row {
  entry: Entry;
  /** Position in the input, for the default order. */
  position: number;
  findings: number;
  challenges: number;
  other: number;
}

const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: {
    basic: (a, b, id) => {
      const [x, y] = [a.getValue<string | number>(id), b.getValue<string | number>(id)];
      return x < y ? -1 : x > y ? 1 : 0;
    },
  },
});

function Marked({ text, term }: { text: string; term: string }) {
  if (!term) return text;
  const parts: { text: string; hit: boolean }[] = [];
  const lower = text.toLowerCase();
  let at = 0;
  for (let hit = lower.indexOf(term); hit >= 0; hit = lower.indexOf(term, at)) {
    parts.push({ text: text.slice(at, hit), hit: false }, { text: text.slice(hit, hit + term.length), hit: true });
    at = hit + term.length;
  }
  parts.push({ text: text.slice(at), hit: false });
  return parts.map((part, i) => (part.hit ? <mark key={i} className="bg-mark text-foreground">{part.text}</mark> : part.text));
}

const columns: ColumnDef<typeof features, Row>[] = [
  {
    id: "id",
    accessorFn: (row) => row.position,
    header: "Passage",
    sortFn: "basic",
    cell: ({ row }) => <RefLink to={row.original.entry.id} />,
  },
  {
    id: "kind",
    accessorFn: (row) => row.entry.source_kind,
    header: "From",
    sortFn: "basic",
    cell: ({ row }) => {
      const { source_kind, document, first_line, last_line } = row.original.entry;
      return (
        <>
          {source_kind === "document" ? document : SOURCE_KIND[source_kind]}
          <span className="block font-mono text-[11.5px]">{first_line === last_line ? `line ${first_line}` : `lines ${first_line} to ${last_line}`}</span>
        </>
      );
    },
  },
  { id: "sent", accessorFn: (row) => row.entry.sent ?? "", header: "Sent", sortFn: "basic", cell: ({ row }) => sentTime(row.original.entry.sent) },
  { id: "thread", accessorFn: (row) => row.entry.thread ?? "", header: "Thread", sortFn: "basic", cell: ({ row }) => row.original.entry.thread ?? NONE },
  { id: "flags", accessorFn: (row) => row.entry.flags.join(", "), header: "Flags", sortFn: "basic", cell: ({ row }) => row.original.entry.flags.join(", ") || NONE },
  { id: "text", accessorFn: (row) => row.entry.text, header: "Text", enableSorting: false },
  { id: "findings", accessorFn: (row) => row.findings, header: "Findings", sortFn: "basic", cell: ({ getValue }) => integer(getValue() as number) },
  { id: "challenges", accessorFn: (row) => row.challenges, header: "Challenges", sortFn: "basic", cell: ({ getValue }) => integer(getValue() as number) },
  { id: "other", accessorFn: (row) => row.other, header: "Premises and statements", sortFn: "basic", cell: ({ getValue }) => integer(getValue() as number) },
];
const NUMERIC = new Set(["findings", "challenges", "other"]);

export function Evidence() {
  const { bundle, resolver } = useBundle();
  const { selected } = useArms();
  const { params } = useLocation();
  const { open, current } = useInspector();
  const cited = params.get("cited") ?? "";
  // Text filters stay out of the address: browsers keep addresses in their history.
  const [filters, setFilters] = useState<EntryFilters>(NO_FILTERS);
  const change = (next: Partial<EntryFilters>) => setFilters((now) => ({ ...now, ...next }));
  const text = useDeferredValue(filters.text);
  const wide = useMedia("(min-width: 700px)");

  const size = useMemo(() => evidenceSize(bundle.case), [bundle]);
  const { threads, flags } = useMemo(
    () => ({
      threads: [...new Set(bundle.case.entries.flatMap((e) => e.thread ?? []))].sort(),
      flags: [...new Set(bundle.case.entries.flatMap((e) => e.flags))].sort(),
    }),
    [bundle],
  );
  const arm = selected?.id ?? null;

  const rows = useMemo((): Row[] => {
    const quoted = cited ? citedBy(resolver, cited, arm) : null;
    const position = new Map(bundle.case.entries.map((entry, i) => [entry, i]));
    return filterEntries(bundle.case.entries, { ...filters, text }, quoted).map((entry) => {
      const by = arm ? resolver.citations(entry.id, arm) : null;
      return {
        entry,
        position: position.get(entry)!,
        findings: by?.findings.length ?? 0,
        challenges: by?.challenges.length ?? 0,
        other: (by?.ledger.length ?? 0) + (by?.statements.length ?? 0),
      };
    });
  }, [bundle, resolver, filters, text, cited, arm]);

  const table = useTable({
    features,
    columns,
    data: rows,
    initialState: { pagination: { pageIndex: 0, pageSize: PAGE }, sorting: [] },
  });
  const hidden = new Set([...(size.dated ? [] : ["sent"]), ...(threads.length ? [] : ["thread"]), ...(flags.length ? [] : ["flags"])]);
  const pages = Math.ceil(rows.length / PAGE);
  const page = table.state.pagination.pageIndex;
  const run = selected?.tribunal;
  const target = resolver.resolveRef(cited, arm);
  const filtered = cited !== "" || JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const reset = () => {
    setFilters(NO_FILTERS);
    navigate("evidence");
  };

  return (
    <>
      <ViewHeader
        title="Evidence"
        lead="The frozen input, cut into passages so that a quote can point at one. Question and context are the person's own words and are counted separately from supplied documents."
      />
      <OriginBlock origin="experiment">
        <div role="search" aria-label="Filter passages" className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="min-w-52 flex-1 basis-60">
            <span className="label mb-1 block text-muted-foreground">Text contains</span>
            <input type="search" className="field w-full" value={filters.text} onChange={(event) => change({ text: event.target.value })} />
          </label>
          {run && (
            <Select
              className="w-64 max-w-full"
              label={`Quoted by, run ${arm}`}
              value={cited.startsWith("by:") ? cited : (target?.id ?? "")}
              onChange={(value) => navigate("evidence", value ? { cited: value } : {})}
              choices={[
                { value: "", label: "anything or nothing" },
                // A link can come from the run that is not selected.
                ...(target && target.arm !== arm ? [{ value: target.id, code: target.id, label: "" }] : []),
                ...run.participants.map((p) => ({ value: `by:${p.id}`, code: p.id, label: "anything it wrote", group: "Participants" })),
                ...run.findings.filter((f) => f.quotes.length).map((f) => ({ value: `${arm}:${f.id}`, code: f.id, label: f.text, group: "Findings" })),
                ...run.challenges.filter((c) => c.quotes.length).map((c) => ({ value: `${arm}:${c.ref}`, code: c.ref, label: c.text, group: "Challenges" })),
              ]}
            />
          )}
          {threads.length > 0 && (
            <Select
              className="w-40"
              label="Thread"
              value={filters.thread}
              onChange={(thread) => change({ thread })}
              choices={[{ value: "", label: "All" }, ...threads.map((t) => ({ value: t, label: t }))]}
            />
          )}
          {flags.length > 0 && (
            <Select
              className="w-40"
              label="Flag"
              value={filters.flag}
              onChange={(flag) => change({ flag })}
              choices={[{ value: "", label: "All" }, ...flags.map((t) => ({ value: t, label: t }))]}
            />
          )}
          {size.dated > 0 && (
            <fieldset className="flex items-end gap-2">
              <legend className="sr-only">Sent between</legend>
              {(["from", "to"] as const).map((end) => (
                <label key={end}>
                  <span className="label mb-1 block text-muted-foreground">{end === "from" ? "Sent from" : "to"}</span>
                  <input
                    type="date"
                    className="field"
                    min={size.first?.slice(0, 10)}
                    max={size.last?.slice(0, 10)}
                    value={filters[end]}
                    onChange={(event) => change({ [end]: event.target.value })}
                  />
                </label>
              ))}
            </fieldset>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
          <fieldset className="flex flex-wrap gap-x-5 gap-y-1">
            <legend className="sr-only">Show passages from</legend>
            {(["document", "context", "question"] as const).map((kind) => (
              <label key={kind} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="check"
                  checked={filters.kinds[kind]}
                  onChange={(event) => change({ kinds: { ...filters.kinds, [kind]: event.target.checked } })}
                />
                {SOURCE_KIND[kind]} <span className="text-muted-foreground tabular-nums">{size.passages[kind]}</span>
              </label>
            ))}
          </fieldset>
          <p role="status" className="text-muted-foreground">
            {filtered ? `${integer(rows.length)} of ${plural(bundle.case.entries.length, "passage")} shown` : `${plural(bundle.case.entries.length, "passage")} in all`}
          </p>
          {filtered && (
            <Button variant="quiet" size="sm" onClick={reset}>
              Clear filters
            </Button>
          )}
        </div>

        {rows.length && !wide ? (
          <ul className="mt-3 divide-y divide-border border-y border-border-strong">
            {table.getRowModel().rows.map(({ id, original: { entry, findings, challenges } }) => (
              <li key={id} className="py-3">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                  <RefLink to={entry.id} />
                  <span>
                    {entry.source_kind === "document" ? entry.document : SOURCE_KIND[entry.source_kind]}, line {entry.first_line}
                  </span>
                  {entry.sent && <span>{sentTime(entry.sent)}</span>}
                  {entry.thread && <span>{entry.thread}</span>}
                </p>
                <p className="mt-1.5 line-clamp-6 whitespace-pre-line">
                  <Marked text={entry.text} term={text.trim().toLowerCase()} />
                </p>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  Quoted by {plural(findings, "finding")} and {plural(challenges, "challenge")}
                </p>
              </li>
            ))}
          </ul>
        ) : rows.length ? (
          <div role="region" aria-label="Passages" tabIndex={0} className="mt-3 overflow-x-auto border-t border-border-strong">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id} className="border-b border-border-strong">
                    {group.headers
                      .filter((header) => !hidden.has(header.column.id))
                      .map((header) => {
                        const sorted = header.column.getIsSorted();
                        const numeric = NUMERIC.has(header.column.id);
                        const label = String(header.column.columnDef.header);
                        return (
                          <th
                            key={header.id}
                            scope="col"
                            aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                            className={cn(
                              "label py-1.5 pr-4 text-left align-bottom text-muted-foreground",
                              numeric && "max-w-24 text-right",
                              header.column.id === "text" && "w-full min-w-64",
                            )}
                          >
                            {header.column.getCanSort() ? (
                              <button type="button" onClick={header.column.getToggleSortingHandler()} className={cn("uppercase hover:text-foreground", numeric ? "text-right" : "text-left")}>
                                {label}
                                {sorted === "asc" && <ArrowUp aria-hidden className="ml-0.5 inline size-3" />}
                                {sorted === "desc" && <ArrowDown aria-hidden className="ml-0.5 inline size-3" />}
                              </button>
                            ) : (
                              label
                            )}
                          </th>
                        );
                      })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => {
                  const { entry } = row.original;
                  return (
                    <tr
                      key={row.id}
                      // The reference in the first cell is the keyboard's way in; the row is a larger target for the pointer.
                      onClick={(event) => {
                        if (!(event.target as Element).closest("button, a") && !window.getSelection()?.toString()) open(entry.id);
                      }}
                      data-current={current?.id === entry.id || undefined}
                      className="cursor-pointer border-b border-border hover:bg-panel data-current:bg-accent"
                    >
                      {row
                        .getAllCells()
                        .filter((cell) => !hidden.has(cell.column.id))
                        .map((cell) => (
                          <td
                            key={cell.id}
                            className={cn(
                              "py-2 pr-4 align-top",
                              NUMERIC.has(cell.column.id) && "num",
                              ["kind", "sent", "thread"].includes(cell.column.id) && "whitespace-nowrap text-muted-foreground",
                            )}
                          >
                            {cell.column.id === "text" ? (
                              <p className="line-clamp-4 max-w-[80ch] whitespace-pre-line">
                                <Marked text={entry.text} term={text.trim().toLowerCase()} />
                              </p>
                            ) : (
                              <table.FlexRender cell={cell} />
                            )}
                          </td>
                        ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            role="status"
            size="sm"
            className="mt-3"
            title="No passage matches these filters"
            actions={
              <Button variant="secondary" size="sm" onClick={reset}>
                Clear filters
              </Button>
            }
          />
        )}
        {pages > 1 && (
          <nav aria-label="Pages of passages" className="mt-3 flex items-center gap-3 text-[13px]">
            <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => table.previousPage()}>
              Previous
            </Button>
            <span>
              Page {page + 1} of {pages}
            </span>
            <Button variant="secondary" size="sm" disabled={page >= pages - 1} onClick={() => table.nextPage()}>
              Next
            </Button>
          </nav>
        )}
        <p className="measure mt-3 text-[12px] text-muted-foreground">
          The counts say what quotes a passage in run {arm ?? NONE}. A passage that is quoted often is not thereby more important or more true.
          {hidden.size > 0 && ` No passage of this case has ${[...hidden].map((id) => ({ sent: "a send time", thread: "a thread", flags: "flags" })[id]).join(" or ")}, so there is no column for it.`}
        </p>
      </OriginBlock>

      <Section title="Files">
        {bundle.case.documents.length ? (
          <ul className="divide-y divide-border text-[13px]">
            {bundle.case.documents.map((d) => (
              <li key={d.name} className="flex flex-wrap gap-x-5 gap-y-0.5 py-1.5">
                <span className="font-medium">{d.name}</span>
                <span className="text-muted-foreground tabular-nums">{bytes(d.bytes)}</span>
                <span className="min-w-0 font-mono text-[11.5px] break-all text-muted-foreground">SHA-256 {d.sha256}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">No documents were supplied. All passages come from the question and the context.</p>
        )}
      </Section>
    </>
  );
}
