/** What the command palette finds: parts of the Reader, tools of Research, the plain-language account, and every recorded object. */
import { ArrowRight, Contrast } from "lucide-react";
import { useCallback, useMemo } from "react";
import { FlagGlyph } from "@/components/shared/glyph";
import { KindGlyph } from "@/components/shared/ref-link";
import { CommandPalette, type Command, type CommandGroup } from "@/components/ui/command-palette";
import { useEvidence } from "@/evidence/evidence-context";
import { excerpt, findObjects, FOUND_GROUP, FOUND_KINDS, matches } from "@/lib/find";
import { EPISTEMIC, ORIGIN } from "@/lib/labels";
import { keyFindings } from "@/lib/narrative";
import type { Resolved } from "@/lib/resolver";
import type { SectionId } from "@/reader/parts";
import { useReader } from "@/reader/reader-context";
import { changeHref, showChanges } from "@/reader/review/address";
import { reviewItems } from "@/reader/review/model";
import { useBundle } from "./bundle-context";
import { navigate } from "./router";
import { APPEARANCES, useAppearance } from "./settings";
import { goToPart } from "./scroll";
import { TOOLS } from "./tools";

/** What has to be known before a hit is used: that it is disputed. Otherwise what a finding rests on. */
function note(o: Resolved): Command["meta"] {
  if ((o.kind === "finding" && o.data.contested) || ((o.kind === "challenge" || o.kind === "objection") && o.data.standing)) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <FlagGlyph standing className="size-2.5" />
        {o.kind === "finding" ? "Contested" : "Still stands"}
      </span>
    );
  }
  return o.kind === "finding" ? EPISTEMIC[o.data.epistemic_class].plain : null;
}

export function Palette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { resolver } = useBundle();
  const { digest, run, arm, sections } = useReader();
  const evidence = useEvidence();
  const objects = useMemo(() => resolver.all(), [resolver]);
  const show = evidence.open;
  const [appearance, setAppearance] = useAppearance();
  const looks = useMemo(
    () =>
      APPEARANCES.filter(({ value }) => value !== appearance).map(
        ({ value, label }): Command => ({ id: `appearance:${value}`, label: `Switch to ${label}`, meta: "Appearance", icon: <Contrast strokeWidth={1.75} />, onSelect: () => setAppearance(value) }),
      ),
    [appearance, setAppearance],
  );

  const fixed = useMemo(() => {
    const parts = sections.map(({ id, label }): Command => ({ id: `part:${id}`, label, meta: "Go to", icon: <ArrowRight />, onSelect: () => goToPart(id) }));
    const tools = TOOLS.map(({ id, label, hint, icon: Icon }): Command => ({ id: `tool:${id}`, label, meta: hint, icon: <Icon strokeWidth={1.75} />, onSelect: () => navigate(`research/${id}`) }));
    const told = (part: SectionId, items: readonly { title: string; text: string; go?: () => void }[]) =>
      items.map(({ title, text, go }, i) => ({ part, text: `${title} ${text}`, command: { id: `told:${part}${i}`, label: title, lang: digest?.lang, icon: <ArrowRight />, onSelect: go ?? (() => goToPart(part)) } satisfies Command }));
    // The one change, not only the section that has it.
    const openChange = (ref: string) => {
      const key = run && reviewItems(run, digest, arm?.id ?? null).find((item) => item.told?.change_ref === ref)?.key;
      if (!key) return goToPart("changes");
      window.location.hash = changeHref(key);
      showChanges();
    };
    const account = digest
      ? [
          ...told("changes", digest.changed.map((c) => ({ title: c.title, text: `${c.plain_before} ${c.plain_after} ${c.why}`, go: () => openChange(c.change_ref) }))),
          ...told("findings", digest.key_findings),
          ...told("revealed", digest.revealed),
          ...told("disagreements", digest.disagreements.map((d) => ({ title: d.topic, text: d.how }))),
          ...told("uncertainty", digest.uncertain.map((u) => ({ title: u.text, text: u.who_could_answer ?? "" }))),
        ]
      : [];
    return { parts, tools, account };
  }, [digest, run, arm, sections]);

  const object = useCallback(
    (o: Resolved, query: string): Command => ({
      id: o.id,
      label: excerpt(o.text, query.trim().split(/\s+/)[0] ?? ""),
      meta: note(o),
      icon: <KindGlyph target={o} />,
      onSelect: () => void show(o.id),
    }),
    // `show` is new in every render, but only reads what `resolver` has.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resolver],
  );

  const search = useCallback(
    (query: string): { groups: CommandGroup[]; total?: number } => {
      const { parts, tools, account } = fixed;
      if (!query.trim()) {
        const first = run ? keyFindings(run).slice(0, 4).flatMap((f) => resolver.resolveRef(f.ref) ?? []) : [];
        return {
          groups: [
            { name: "On this page", commands: parts },
            { name: "Key findings", commands: first.map((o) => object(o, "")) },
            { name: "Research tools", commands: tools },
            { name: "Settings", commands: looks },
          ],
        };
      }
      const named = (commands: Command[]) => commands.filter((c) => matches(`${c.label} ${typeof c.meta === "string" ? c.meta : ""}`, query));
      const [toParts, toTools, toLooks] = [named(parts), named(tools), named(looks)];
      const inAccount = account.filter((a) => matches(a.text, query)).map((a) => a.command);
      const { shown, total } = findObjects(objects, query);
      const recorded = FOUND_KINDS.flatMap((kind) => {
        const hits = shown.filter((o) => o.kind === kind);
        // The layer stands with the group: every hit in it has the same one.
        return hits.length ? [{ name: `${FOUND_GROUP[kind]}, ${ORIGIN[hits[0]!.origin].label.toLowerCase()}`, commands: hits.map((o) => object(o, query)) }] : [];
      });
      // A reference that was typed exactly is what was looked for.
      const exact = shown[0]?.ref.toLowerCase() === query.trim().toLowerCase() ? shown[0].kind : null;
      const kindOf = (group: CommandGroup) => (exact ? Number(group.name.startsWith(FOUND_GROUP[exact]!)) : 0);
      const pages: CommandGroup[] = [
        { name: "On this page", commands: toParts },
        { name: "Research tools", commands: toTools },
        { name: "Settings", commands: toLooks },
        { name: "In plain words, written after the run", commands: inAccount },
      ];
      return {
        groups: exact ? [...recorded.sort((a, b) => kindOf(b) - kindOf(a)), ...pages] : [...pages, ...recorded],
        total: total + toParts.length + toTools.length + toLooks.length + inAccount.length,
      };
    },
    [fixed, looks, objects, object, resolver, run],
  );

  return (
    <CommandPalette
      open={open}
      onOpenChange={onOpenChange}
      label="Find"
      placeholder="Find a claim, a passage or a tool"
      search={search}
      empty={(query) => `Nothing in this bundle contains “${query.trim()}”.`}
    />
  );
}
