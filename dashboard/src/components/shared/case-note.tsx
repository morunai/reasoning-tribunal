import type { Finding } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { useInspector } from "@/inspector/inspector-context";
import { FlagGlyph } from "./glyph";
import { ClassTag, FlagTag, LayerObject, OriginTag } from "./origin";
import { RefLink } from "./ref-link";

const SHOWN = 3;

/** One finding as a note of the case: its stamp, its wording, its exhibits, and the flags planted beneath it. */
export function CaseNote({ finding, arm }: { finding: Finding; arm: string }) {
  const { current } = useInspector();
  const selected = current?.id === `${arm}:${finding.id}`;
  // One line per passage, with the first words quoted from it.
  const exhibits = new Map<string, string>();
  for (const quote of finding.quotes) for (const id of quote.entry_ids) if (!exhibits.has(id)) exhibits.set(id, quote.text);
  const rows = [...exhibits].slice(0, SHOWN);
  const serious = finding.trace.serious_challenges.length;
  return (
    <LayerObject origin={finding.origin} selected={selected} label={false} className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 pr-3">
        <RefLink to={finding.id} arm={arm} />
        <ClassTag value={finding.epistemic_class} />
        {finding.contested && <FlagTag>Contested</FlagTag>}
      </div>
      <p className="mt-2.5 flex-1">{finding.text}</p>
      {rows.length > 0 && (
        <ul className="wire mt-3 space-y-1.5 pt-1" data-live={selected || undefined} aria-label="Exhibits">
          {rows.map(([id, text]) => (
            <li key={id} className="flex min-w-0 items-baseline gap-2">
              <span className="wire-trunk" aria-hidden />
              <RefLink to={id} />
              <span className="min-w-0 truncate text-[12.5px] text-muted-foreground">{text}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
        {exhibits.size === 0 && <span>Quotes nothing directly</span>}
        {exhibits.size > SHOWN && <span>and {plural(exhibits.size - SHOWN, "more exhibit")}</span>}
        {serious > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <FlagGlyph standing className="size-2.5" />
            {plural(serious, "serious challenge")} beneath it
          </span>
        )}
        <OriginTag origin={finding.origin} className="ml-auto" />
      </p>
    </LayerObject>
  );
}
