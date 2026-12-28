/** Filters of the Evidence view. */
import type { Entry } from "./bundle-types";
import type { Resolver } from "./resolver";

export interface EntryFilters {
  text: string;
  kinds: Record<Entry["source_kind"], boolean>;
  thread: string;
  flag: string;
  /** Days, `YYYY-MM-DD`, both included. */
  from: string;
  to: string;
}

export const NO_FILTERS: EntryFilters = {
  text: "",
  kinds: { document: true, context: true, question: true },
  thread: "",
  flag: "",
  from: "",
  to: "",
};

/** `cited` is null when it does not matter who quotes a passage. */
export function filterEntries(entries: Entry[], filters: EntryFilters, cited: ReadonlySet<string> | null): Entry[] {
  const text = filters.text.trim().toLowerCase();
  return entries.filter((entry) => {
    const day = entry.sent?.slice(0, 10) ?? "";
    return (
      filters.kinds[entry.source_kind] &&
      (!cited || cited.has(entry.id)) &&
      (!filters.thread || entry.thread === filters.thread) &&
      (!filters.flag || entry.flags.includes(filters.flag)) &&
      (!filters.from || (day !== "" && day >= filters.from)) &&
      (!filters.to || (day !== "" && day <= filters.to)) &&
      (!text || entry.text.toLowerCase().includes(text) || entry.id.toLowerCase().includes(text))
    );
  });
}

/** Passages quoted by one object (`F3`, `C:claude.X1`) or by anything one participant wrote (`by:claude`). */
export function citedBy(resolver: Resolver, source: string, arm: string | null): Set<string> {
  if (!source.startsWith("by:")) {
    const target = resolver.resolveRef(source, arm);
    return new Set(target ? resolver.quotedEntries(target) : []);
  }
  const participant = source.slice(3);
  return new Set(
    resolver.all().flatMap((item) => {
      if (item.arm !== arm) return [];
      const author =
        item.kind === "statement" ? item.data.participant : item.kind === "ledger_item" ? item.data.author : item.kind === "challenge" ? item.data.raised_by : null;
      return author === participant ? resolver.quotedEntries(item) : [];
    }),
  );
}
