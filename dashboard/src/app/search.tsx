/** Global search over findings, challenges, objections, input passages and everything else that can be opened. */
import { useMemo } from "react";
import { CommandMenu, type CommandItem } from "@/components/ui/knowns/command-menu/command-menu";
import { useInspector } from "@/inspector/inspector-context";
import { KIND } from "@/lib/labels";
import type { ObjectKind, Resolved } from "@/lib/resolver";
import { useBundle } from "./bundle-context";
import { navigate } from "./router";
import { ROUTES } from "./routes";

const LIMIT = 60;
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
GROUP.change_condition = "What would change the answer";

/** Some words around the first match, so that the reason for the hit is visible. */
export function excerpt(text: string, term: string, length = 110): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = term ? flat.toLowerCase().indexOf(term.toLowerCase()) : -1;
  const from = at > length * 0.6 ? flat.lastIndexOf(" ", at - 30) + 1 : 0;
  return `${from ? "… " : ""}${flat.slice(from, from + length).trimEnd()}${from + length < flat.length ? " …" : ""}`;
}

/** Every word must occur in the reference or the text. A reference typed exactly comes first. */
export function findObjects(objects: Resolved[], query: string, limit = LIMIT): Resolved[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const order = new Map(SHOWN.map((kind, i) => [kind, i]));
  const exact = (o: Resolved) => Number(o.ref.toLowerCase() === query.trim().toLowerCase());
  return objects
    .filter((o) => order.has(o.kind))
    .filter((o) => {
      const text = `${o.id} ${o.text}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => exact(b) - exact(a) || order.get(a.kind)! - order.get(b.kind)!)
    .slice(0, limit);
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
  const search = (items: CommandItem[], query: string): CommandItem[] => [
    ...items.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase())),
    ...findObjects(objects, query).map((o) => ({
      id: o.id,
      label: excerpt(o.text, query.trim().split(/\s+/)[0] ?? ""),
      meta: <span className="font-mono">{o.id}</span>,
      group: GROUP[o.kind],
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
      maxRecents={0}
      placeholder="Search findings, challenges, objections and passages"
      aria-label="Search this bundle"
      empty={(query) => `Nothing in this bundle contains “${query}”. References such as F3 or claude.X1 work too.`}
    />
  );
}
