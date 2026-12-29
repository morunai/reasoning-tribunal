/** The frozen input as a list to read, and for every passage what quotes it. */
import { ListFilter, Search } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { focusAfter } from "@/app/focus";
import { navigate, useLocation } from "@/app/router";
import { DisclosureLine, DisclosureSection } from "@/components/shared/disclosure";
import { ViewHeader } from "@/components/shared/layout";
import { sourceName } from "@/components/shared/quote";
import { Select, type Choice } from "@/components/shared/select";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useEvidence } from "@/evidence/evidence-context";
import type { Entry } from "@/lib/bundle-types";
import { citedBy, filterEntries, NO_FILTERS, type EntryFilters } from "@/lib/evidence";
import { bytes, integer, NONE, plural } from "@/lib/format";
import { SOURCE_KIND } from "@/lib/labels";
import { evidenceSize } from "@/lib/selectors";
import { citedIn, grouped, ordered, quotedWords, readingsOf, wordsOfRun, type Order } from "./model";
import { PassageRow } from "./passage";

const PAGE = 100;
const NO_WORDS: readonly string[] = [];

export function EvidenceTool() {
  const { bundle, resolver } = useBundle();
  const { selected } = useArms();
  const { params } = useLocation();
  const { open, current } = useEvidence();
  const { entries } = bundle.case;
  const run = selected?.tribunal;
  const arm = selected?.id ?? null;
  const cited = params.get("cited") ?? "";
  const show = params.get("show");

  // Text filters stay out of the address: browsers keep addresses in their history.
  const [filters, setFilters] = useState<EntryFilters>(NO_FILTERS);
  const [order, setOrder] = useState<Order>("source");
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const change = (next: Partial<EntryFilters>) => {
    setFilters((now) => ({ ...now, ...next }));
    setPage(0);
  };
  const [place, setPlace] = useState<string | null>(null);
  const text = useDeferredValue(filters.text);

  const size = useMemo(() => evidenceSize(bundle.case), [bundle]);
  const { threads, flags } = useMemo(
    () => ({ threads: [...new Set(entries.flatMap((e) => e.thread ?? []))].sort(), flags: [...new Set(entries.flatMap((e) => e.flags))].sort() }),
    [entries],
  );
  const kinds = (["question", "context", "document"] as const).filter((kind) => size.passages[kind] > 0);

  // An address may name one passage, #/research/evidence?show=context:7. It is shown among its neighbours, not alone.
  const asked = `${cited}|${show}`;
  if (asked !== place) {
    setPlace(asked);
    setPage(show ? Math.max(0, Math.floor(entries.findIndex((entry) => entry.id === show) / PAGE)) : 0);
    if (show) {
      setFilters(NO_FILTERS);
      setOrder("source");
    }
  }
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!show) return;
    // After the shell has put the page at its top.
    const frame = requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>(`[data-entry="${CSS.escape(show)}"]`);
      row?.scrollIntoView({ block: "center" });
      row?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [show]);

  const citations = useMemo(() => new Map(entries.map((entry) => [entry.id, citedIn(resolver, entry.id, arm)])), [entries, resolver, arm]);
  const readings = useMemo(() => (run ? readingsOf(run, entries) : null), [run, entries]);
  const target = resolver.resolveRef(cited, arm);
  /** One object whose own words are marked. A participant quotes too much for that. */
  const single = target?.kind === "finding" || target?.kind === "statement" || target?.kind === "ledger_item" || target?.kind === "challenge" ? target : null;
  const words = useMemo(() => (single ? quotedWords(single.data.quotes) : run ? wordsOfRun(run) : new Map<string, string[]>()), [single?.id, run]);
  const passages = useMemo((): Entry[] => {
    const quoted = cited ? citedBy(resolver, cited, arm) : null;
    return ordered(filterEntries(entries, { ...filters, text }, quoted), order, (entry) => citations.get(entry.id)!.findings);
  }, [entries, resolver, filters, text, cited, arm, order, citations]);

  const pages = Math.ceil(passages.length / PAGE);
  const at = Math.min(page, Math.max(0, pages - 1));
  const groups = grouped(passages.slice(at * PAGE, (at + 1) * PAGE), order);
  /** The address names something that does not exist here, for example after another bundle was opened. */
  const lost = cited !== "" && !target && !run?.participants.some((p) => cited === `by:${p.id}`);
  const nowhere = show !== null && !entries.some((entry) => entry.id === show);
  const inPanel = [kinds.some((kind) => !filters.kinds[kind]), filters.thread, filters.flag, filters.from || filters.to].filter(Boolean).length;
  const filtered = cited !== "" || filters.text !== "" || inPanel > 0;

  const field = useRef<HTMLInputElement>(null);
  const reset = () => {
    setFilters(NO_FILTERS);
    setPage(0);
    navigate("research/evidence");
    // The button goes away with the filters.
    focusAfter(() => field.current);
  };
  const turn = (by: 1 | -1) => {
    if (at + by < 0 || at + by >= pages) return;
    setPage(at + by);
    requestAnimationFrame(() => {
      list.current?.scrollIntoView();
      list.current?.focus({ preventScroll: true });
    });
  };
  const opener = useRef(open);
  opener.current = open;
  const onOpen = useCallback((id: string) => void opener.current(id), []);
  const id = useId();

  const citers = useMemo((): Choice[] => {
    if (!run) return [];
    return [
      ...run.participants.map((p) => ({ value: `by:${p.id}`, code: p.id, label: "anything it wrote", group: "Participants" })),
      ...run.findings.filter((f) => f.quotes.length).map((f) => ({ value: `${arm}:${f.id}`, code: f.id, label: f.text, group: "Findings" })),
      ...run.challenges.filter((c) => c.quotes.length).map((c) => ({ value: `${arm}:${c.ref}`, code: c.ref, label: c.text, group: "Challenges" })),
    ];
  }, [run, arm]);
  const chosen = lost || cited.startsWith("by:") ? cited : (target?.id ?? "");
  const documents = bundle.case.documents;

  return (
    <>
      <ViewHeader title="Evidence" lead="Everything the models were given, passage by passage, and what quotes each one." />

      <div role="search" aria-label="Filter passages" className="flex flex-wrap items-end gap-2">
        <label className="relative min-w-0 flex-1 basis-64 max-sm:basis-full">
          <span className="sr-only">Text contains</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <input ref={field} type="search" className="field h-9! w-full pl-9! placeholder:text-faint pointer-coarse:h-11!" placeholder="Find words in the passages" value={filters.text} onChange={(event) => change({ text: event.target.value })} />
        </label>
        {run && (
          <Select
            labelHidden
            className="w-60 max-w-full max-sm:w-auto max-sm:flex-1 [&_[role=combobox]]:h-9 pointer-coarse:[&_[role=combobox]]:h-11"
            label={`Quoted by, run ${arm}`}
            value={chosen}
            onChange={(value) => navigate("research/evidence", value ? { cited: value } : {})}
            choices={[
              { value: "", label: "Quoted by anything or nothing" },
              ...(lost ? [{ value: cited, code: cited, label: "leads to nothing here" }] : []),
              // A link can name something that quotes nothing, or belong to the run that is not selected.
              ...(target && !citers.some((choice) => choice.value === target.id) ? [{ value: target.id, code: target.arm === arm ? target.ref : target.id, label: target.text }] : []),
              ...citers,
            ]}
          />
        )}
        <Button variant="secondary" aria-expanded={more} aria-controls={`${id}-more`} onClick={() => setMore(!more)} icon={<ListFilter />}>
          Filters
          {inPanel > 0 && <span className="machine text-primary">{inPanel}</span>}
        </Button>
      </div>

      <div id={`${id}-more`} hidden={!more} className="expand mt-2 rounded-panel border border-border bg-panel px-5 py-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <fieldset>
            <legend className="label mb-1 text-muted-foreground">From</legend>
            <div className="flex min-h-[34px] flex-wrap items-center gap-x-5 gap-y-1">
              {kinds.map((kind) => (
                <label key={kind} className="flex cursor-pointer items-center gap-2 text-[14px] pointer-coarse:py-2">
                  <input type="checkbox" className="check" checked={filters.kinds[kind]} onChange={(event) => change({ kinds: { ...filters.kinds, [kind]: event.target.checked } })} />
                  {SOURCE_KIND[kind]} <span className="machine text-faint">{size.passages[kind]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {threads.length > 0 && <Select className="w-40" label="Thread" value={filters.thread} onChange={(thread) => change({ thread })} choices={[{ value: "", label: "All" }, ...threads.map((t) => ({ value: t, label: t }))]} />}
          {flags.length > 0 && <Select className="w-40" label="Flag" value={filters.flag} onChange={(flag) => change({ flag })} choices={[{ value: "", label: "All" }, ...flags.map((t) => ({ value: t, label: t }))]} />}
          {size.dated > 0 && (
            <fieldset className="flex items-end gap-2">
              <legend className="sr-only">Sent between</legend>
              {(["from", "to"] as const).map((end) => (
                <label key={end}>
                  <span className="label mb-1 block text-muted-foreground">{end === "from" ? "Sent from" : "to"}</span>
                  <input type="date" className="field" min={size.first?.slice(0, 10)} max={size.last?.slice(0, 10)} value={filters[end]} onChange={(event) => change({ [end]: event.target.value })} />
                </label>
              ))}
            </fieldset>
          )}
          <Select
            className="w-52"
            label="Order"
            value={order}
            onChange={(value) => {
              setOrder(value as Order);
              setPage(0);
            }}
            choices={[
              { value: "source", label: "As supplied" },
              ...(size.dated ? [{ value: "sent", label: "By the time they were sent" }] : []),
              ...(run ? [{ value: "quoted", label: "Quoted by most findings first" }] : []),
            ]}
          />
        </div>
      </div>

      <div className="mt-4 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
        <p role="status" className="type-note text-muted-foreground">
          {filtered ? `${integer(passages.length)} of ${plural(entries.length, "passage")} shown` : `${plural(entries.length, "passage")} in all`}
          {lost && `. ${cited} leads to nothing in run ${arm ?? NONE}, so no passage can be quoted by it.`}
          {nowhere && `. ${show} is not a passage of this bundle.`}
        </p>
        {filtered && (
          <Button variant="quiet" size="sm" onClick={reset}>
            Clear filters
          </Button>
        )}
      </div>

      {passages.length ? (
        <div ref={list} role="region" aria-label="Passages" tabIndex={-1} className="mt-2 scroll-mt-[calc(var(--bar-height)+16px)] outline-none">
          {groups.map((group) => {
            const title = group.source === null ? null : sourceName(group.source);
            const rows = (
              <ul aria-label={title ?? "Passages in this order"} className="sm:-mx-4">
                {group.entries.map((entry) => (
                  <PassageRow
                    key={entry.id}
                    entry={entry}
                    arm={arm}
                    cited={citations.get(entry.id)!}
                    readings={readings?.get(entry.id)}
                    quoted={words.get(entry.id) ?? NO_WORDS}
                    strong={single !== null}
                    term={text}
                    current={current?.id === entry.id}
                    found={show === entry.id}
                    onOpen={onOpen}
                  />
                ))}
              </ul>
            );
            return (
              <section key={`${group.source}|${group.entries[0]!.id}`} className="border-t border-border pt-5 pb-7">
                {title && (
                  <h2 className="type-section mb-2 flex items-baseline gap-3">
                    <span className="min-w-0 break-words">{title}</span>
                    <span className="type-note font-normal tracking-normal text-faint">{plural(group.entries.length, "passage")}</span>
                  </h2>
                )}
                {rows}
              </section>
            );
          })}
        </div>
      ) : (
        <EmptyState
          role="status"
          size="sm"
          className="mt-2"
          title="No passage matches these filters"
          actions={
            <Button variant="secondary" size="sm" onClick={reset}>
              Clear filters
            </Button>
          }
        />
      )}
      {pages > 1 && (
        <nav aria-label="Pages of passages" className="mt-2 mb-8 flex flex-wrap items-center gap-3">
          {/* Never disabled: a button that is disabled while it has the focus loses it. */}
          <Button variant="secondary" size="sm" className="aria-disabled:opacity-45" aria-disabled={at === 0} onClick={() => turn(-1)}>
            Previous
          </Button>
          <Button variant="secondary" size="sm" className="aria-disabled:opacity-45" aria-disabled={at >= pages - 1} onClick={() => turn(1)}>
            Next
          </Button>
          <span role="status" className="type-note text-muted-foreground">
            Page {at + 1} of {pages}, passages {at * PAGE + 1} to {Math.min(passages.length, (at + 1) * PAGE)}
          </span>
        </nav>
      )}

      <DisclosureSection title="Files" level={2} hint={documents.length ? plural(documents.length, "supplied document") : "no documents were supplied"}>
        {documents.length ? (
          <ul className="type-small divide-y divide-border">
            {documents.map((d) => (
              <li key={d.name} className="flex flex-wrap items-baseline gap-x-5 gap-y-0.5 py-2.5">
                <span className="font-medium">{d.name}</span>
                <span className="machine text-muted-foreground">{bytes(d.bytes)}</span>
                <span className="machine min-w-0 text-[13px] break-all text-faint">SHA-256 {d.sha256}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="type-small text-muted-foreground">All passages come from the question and the context.</p>
        )}
      </DisclosureSection>
      <DisclosureLine className="border-t border-border pt-4" line="How to read this">
        <div className="space-y-2 text-muted-foreground">
          <p>The input was frozen before the run and cut into passages, so that a quotation can point at one. Question and context are the person's own words; documents were supplied beside them.</p>
          <p>
            {run
              ? `Underlined words are quoted somewhere in run ${arm}. A passage that is quoted often is not thereby more important or more true.`
              : "No run of this bundle records what it quotes."}
          </p>
        </div>
      </DisclosureLine>
    </>
  );
}
