/**
 * Where the links of a hypothesis go back to. Several links to one passage, or to one finding, are one source told
 * several times. Read from the references and quotes of the bundle alone; nothing is compared by its wording.
 */
import type { Hypothesis, Quote, ReviewedLink } from "@/lib/bundle-types";
import type { Resolved, Resolver } from "@/lib/resolver";
import { countedLinks, isRejected, type CitedLink } from "./model";

export interface Trace {
  /** Ids of the input passages it goes back to. */
  passages: string[];
  /** Ids of recorded objects: itself, and what it names as its basis. */
  objects: string[];
}
export type TraceOf = (ref: string) => Trace;

/** Words that occur in several places are left out: the run does not know which place was meant. */
const quoted = (quotes: readonly Quote[]) => quotes.filter((q) => !(q.ambiguous && q.entry_ids.length > 1)).flatMap((q) => q.entry_ids);

function read(target: Resolved): { quotes: string[]; basis: string[] } {
  switch (target.kind) {
    case "finding":
      return { quotes: quoted(target.data.quotes), basis: target.data.derived_from };
    case "statement":
      return { quotes: quoted(target.data.quotes), basis: target.data.basis };
    case "ledger_item":
    case "challenge":
      // What a challenge is aimed at is not its source.
      return { quotes: quoted(target.data.quotes), basis: [] };
    case "objection":
      return { quotes: [], basis: target.data.evidence };
    case "next_step":
      return { quotes: [], basis: target.data.basis };
    default:
      return { quotes: [], basis: [] };
  }
}

/** The passages that an item quotes itself. Only one that quotes none is followed to the quotes of its basis. */
export function traceOf(resolve: Resolver["resolveRef"], arm: string | null): TraceOf {
  return (ref) => {
    const [passages, objects, seen] = [new Set<string>(), new Set<string>(), new Set<string>()];
    const walk = (to: string, from: string | null) => {
      const target = resolve(to, from);
      if (!target || seen.has(target.id)) return;
      seen.add(target.id);
      if (target.kind === "entry") return void passages.add(target.id);
      objects.add(target.id);
      const { quotes, basis } = read(target);
      for (const id of quotes) passages.add(id);
      for (const next of basis) {
        if (!quotes.length) walk(next, target.arm);
        else {
          const named = resolve(next, target.arm);
          if (named) (named.kind === "entry" ? passages : objects).add(named.id);
        }
      }
    };
    walk(ref, arm);
    return { passages: [...passages], objects: [...objects] };
  };
}

const within = <T>(part: ReadonlySet<T>, whole: ReadonlySet<T>) => [...part].every((item) => whole.has(item));

export interface RepeatedSource<T> {
  /** One id, or several when exactly the same links go back to each of them. */
  sources: string[];
  /** At least two, in the order of the analysis. */
  links: T[];
}

/**
 * Sources that two or more of the links go back to, in the order of the analysis. A source is left out when a passage
 * is listed that all of its links share as well. Rejected links do not count.
 */
export function repeatedSources<T>(links: readonly T[], linkOf: (item: T) => ReviewedLink, trace: TraceOf): RepeatedSource<T>[] {
  const kinds = { passages: new Map<string, Set<T>>(), objects: new Map<string, Set<T>>() };
  for (const item of links) {
    const link = linkOf(item);
    if (isRejected(link)) continue;
    const found = trace(link.ref);
    for (const kind of ["passages", "objects"] as const) {
      for (const id of found[kind]) kinds[kind].set(id, (kinds[kind].get(id) ?? new Set()).add(item));
    }
  }
  const merged = (sources: Map<string, Set<T>>) => {
    const groups: { sources: string[]; links: Set<T> }[] = [];
    for (const [id, items] of sources) {
      if (items.size < 2) continue;
      const same = groups.find((g) => g.links.size === items.size && within(items, g.links));
      if (same) same.sources.push(id);
      else groups.push({ sources: [id], links: items });
    }
    return groups.filter((g) => !groups.some((other) => other !== g && within(g.links, other.links)));
  };
  const passages = merged(kinds.passages);
  const objects = merged(kinds.objects).filter((g) => !passages.some((p) => within(g.links, p.links)));
  const first = (g: { links: Set<T> }) => links.findIndex((item) => g.links.has(item));
  return [...passages, ...objects].sort((a, b) => first(a) - first(b)).map((g) => ({ sources: g.sources, links: links.filter((item) => g.links.has(item)) }));
}

/** Both sides of one hypothesis together, so that a passage cited for and against is seen to be one passage. */
export function sourcesOf(h: Hypothesis, trace: TraceOf, confirmedOnly = false): RepeatedSource<CitedLink>[] {
  const cited = (["supporting", "counter"] as const).flatMap((side) => countedLinks(h[side], confirmedOnly).map((link) => ({ hypothesis: h.id, side, link })));
  return repeatedSources(cited, (c) => c.link, trace);
}

export interface LinkGroup {
  /** Empty for a link that shares no source with another one of the list. */
  sources: string[];
  /** How many links of the list go back to the source. */
  cited: number;
  links: ReviewedLink[];
}

/** Each link once, under the source that most of the links still to be placed share. Everything keeps the analysis' order. */
export function groupLinks(links: readonly ReviewedLink[], trace: TraceOf): LinkGroup[] {
  const repeated = repeatedSources(links, (link) => link, trace);
  const left = new Set(links);
  const groups: LinkGroup[] = [];
  for (;;) {
    let best: LinkGroup | null = null;
    for (const { sources, links: all } of repeated) {
      const free = all.filter((link) => left.has(link));
      if (free.length > (best?.links.length ?? 0) && groups.every((g) => g.sources !== sources)) best = { sources, cited: all.length, links: free };
    }
    if (!best) break;
    groups.push(best);
    for (const link of best.links) left.delete(link);
  }
  for (const link of left) groups.push({ sources: [], cited: 1, links: [link] });
  return groups.sort((a, b) => links.indexOf(a.links[0]!) - links.indexOf(b.links[0]!));
}

/** "the same source, cited 3 times" */
export const sameSource = (sources: number, cited: number) => `the same ${sources > 1 ? "sources" : "source"}, cited ${cited} times`;
