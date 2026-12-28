/** The frame of a section of the Reader: its layer, its title in two tones, one line of introduction, its content. */
import type { ReactNode } from "react";
import { LayerMark } from "@/components/shared/layer-mark";
import type { Origin } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { sectionLabel, type SectionId } from "./parts";

/** The layer of a section that speaks in the words of a digest: what was recorded, but not the recorded words. */
export const RETOLD = "Retold in plain words, written after the run";

export function ReaderSection({
  id,
  origin,
  layer,
  title,
  aside,
  lead,
  lang,
  children,
  className,
}: {
  id: Exclude<SectionId, "summary">;
  /** The layer of what the section says. Leave it out only where the section says nothing of its own ("Go deeper"). */
  origin?: Origin;
  /** A fuller wording of the layer: "Recorded by the run, word for word", or `RETOLD` for a digest. */
  layer?: string;
  /** Default: the label of the section in `parts.ts`, with a full stop when an aside follows. */
  title?: string;
  /** The dimmed second line of the title. From the bundle, or a plain count with its noun. */
  aside?: string;
  lead?: ReactNode;
  /** The language of `aside`, when it comes from a digest. */
  lang?: string;
  children: ReactNode;
  className?: string;
}) {
  const name = title ?? sectionLabel(id);
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-title`} className={cn("reader-section", className)}>
      <header className="mb-(--space-head)">
        {origin && (
          <LayerMark origin={origin} className="mb-3">
            {layer}
          </LayerMark>
        )}
        <h2 id={`${id}-title`} className="type-display">
          {aside && !/[.?!]$/.test(name) ? `${name}.` : name}
          {aside && (
            <span lang={lang} className="dimmed block">
              {aside}
            </span>
          )}
        </h2>
        {lead && <div className="type-lead measure mt-4 text-muted-foreground">{lead}</div>}
      </header>
      {children}
    </section>
  );
}

/** Under a list that shows the first few: how many there are in all, and where the others are. */
export const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <p className="type-small mt-5">
    <a className="link" href={href}>
      {children}
    </a>
  </p>
);
