/** Global search over findings, challenges, objections, input passages and everything else that can be opened. */
import { useMemo } from "react";
import { CommandMenu, type CommandItem } from "@/components/ui/knowns/command-menu/command-menu";
import { useInspector } from "@/inspector/inspector-context";
import { KindGlyph } from "@/components/shared/ref-link";
import { FlagTag } from "@/components/shared/origin";
import { KIND, ORIGIN } from "@/lib/labels";
import type { ObjectKind, Resolved } from "@/lib/resolver";
import { useBundle } from "./bundle-context";
import { navigate } from "./router";
import { ROUTES } from "./routes";

/** Above this many hits each kind shows its first few only. */
const LIMIT = 96;
const SHOWN: ObjectKind[] = [
  "finding",
  "challenge",
  "objection",
  "hypothesis",
  "entry",
  "statement",
  "ledger_item",
  "open_question",
  "change_condition",
  "next_step",
  "answer",
  "participant_answer",
];
const GROUP = Object.fromEntries(SHOWN.map((kind) => [kind, kind === "entry" ? "Input passages" : `${KIND[kind]}${/s$/.test(KIND[kind]) ? "" : "s"}`]));
GROUP.hypothesis = "Hypotheses";
GROUP.change_condition = "What would change the answer";

/** Some words around the first match, so that the reason for the hit is visible. */
export function excerpt(text: string, term: string, length = 110): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = term ? flat.toLowerCase().indexOf(term.toLowerCase()) : -1;
  const from = at > length * 0.6 ? flat.lastIndexOf(" ", at - 30) + 1 : 0;
  return `${from ? "… " : ""}${flat.slice(from, from + length).trimEnd()}${from + length < flat.length ? " …" : ""}`;
}

/**
 * Every word must occur in the reference or the text. A reference typed exactly comes first. When there are more hits
 * than `limit`, every kind keeps its first few, so that no kind disappears; `total` says how many there are.
 */
export function findObjects(objects: Resolved[], query: string, limit = LIMIT): { shown: Resolved[]; total: number } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { shown: [], total: 0 };
  const order = new Map(SHOWN.map((kind, i) => [kind, i]));
  const exact = (o: Resolved) => Number(o.ref.toLowerCase() === query.trim().toLowerCase());
  const hits = objects
    .filter((o) => order.has(o.kind))
    .filter((o) => {
      const text = `${o.id} ${o.text}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => exact(b) - exact(a) || order.get(a.kind)! - order.get(b.kind)!);
  if (hits.length <= limit) return { shown: hits, total: hits.length };
  const each = Math.floor(limit / SHOWN.length);
  const seen = new Map<ObjectKind, number>();
  const shown = hits.filter((o) => {
    const count = seen.get(o.kind) ?? 0;
    seen.set(o.kind, count + 1);
    return count < each;
  });
  return { shown, total: hits.length };
}

/** What a reader must know before using a hit: that it is disputed. */
function standing(o: Resolved): string | null {
  if (o.kind === "finding" && o.data.contested) return "Contested";
  return (o.kind === "challenge" || o.kind === "objection") && o.data.standing ? "Still stands" : null;
}

export function Search({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { resolver } = useBundle();
  const inspector = useInspector();
  const objects = useMemo(() => resolver.all(), [resolver]);
  const views = useMemo(
    (): CommandItem[] =>
      ROUTES.map(({ path, label, icon: Icon }) => ({
        id: `view:${path}`,
        label,
        group: "Views",
        icon: <Icon />,
        onSelect: () => navigate(path),
      })),
    [],
  );
  const named = (items: CommandItem[], query: string) => items.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()));
  const search = (items: CommandItem[], query: string): CommandItem[] => [
    ...named(items, query),
    ...findObjects(objects, query).shown.map((o) => ({
      id: o.id,
      label: excerpt(o.text, query.trim().split(/\s+/)[0] ?? ""),
      meta: <span className="font-mono">{o.id}</span>,
      icon: <KindGlyph target={o} />,
      badge: standing(o) && <FlagTag>{standing(o)}</FlagTag>,
      // The layer stands with the group: every hit in it has the same one.
      group: `${GROUP[o.kind]}, ${ORIGIN[o.origin].label.toLowerCase()}`,
      onSelect: () => {
        // After the search has closed and given the focus back, so that the inspector knows where to return it.
        requestAnimationFrame(() => inspector.open(o.id));
      },
    })),
  ];
  return (
    <CommandMenu
      items={views}
      open={open}
      onOpenChange={onOpenChange}
      search={search}
      count={(query, rows) => {
        const total = named(views, query).length + findObjects(objects, query).total;
        return total > rows ? `${rows} of ${total} results; type more to narrow them` : `${total} ${total === 1 ? "result" : "results"}`;
      }}
      maxRecents={0}
      placeholder="Search findings, challenges, objections and passages"
      aria-label="Search this bundle"
      empty={(query) => `Nothing in this bundle contains “${query}”. References such as F3 or claude.X1 work too.`}
    />
  );
}
