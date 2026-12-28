/** Small parts that the last sections of the Reader share. */
import { ArrowRight } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useBundle } from "@/app/bundle-context";
import { Cite } from "@/components/shared/citation";
import { cn } from "@/lib/utils";
import { optionLabels, pieces } from "./model";

/** Text of the analysis with its identifiers as numbers. `refs` follow at its end, without those already in it. */
export function Prose({ text, refs = [] }: { text: string; refs?: readonly string[] }) {
  const { bundle, resolver } = useBundle();
  const options = useMemo(() => optionLabels(bundle), [bundle]);
  const parts = pieces(text, resolver.resolveRef, options);
  const inside = new Set(parts.flatMap((part) => ("refs" in part ? part.refs : "ref" in part ? [part.ref] : [])));
  return (
    <>
      {parts.map((part, i) =>
        "text" in part ? (
          part.text
        ) : "refs" in part ? (
          <Cite key={i} refs={part.refs} />
        ) : (
          <Cite key={i} refs={[part.ref]}>
            {part.noun}
          </Cite>
        ),
      )}
      <Cite refs={refs.filter((ref) => !inside.has(ref))} />
    </>
  );
}

/** What is left of a list, on demand. */
export function Fold({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <details className={cn("disclosure", className)}>
      <summary className="type-small w-fit items-center py-2 text-primary pointer-coarse:py-3">{label}</summary>
      <div className="pt-1">{children}</div>
    </details>
  );
}

/** The way on to a tool. An address inside a sentence is a plain `link`. */
export const Onward = ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
  <a href={href} className={cn("group type-small inline-flex w-fit items-center gap-2 py-1 font-medium text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11", className)}>
    {children}
    <ArrowRight aria-hidden className="size-3.5 flex-none transition-transform duration-(--dur-state) group-hover:translate-x-0.5" strokeWidth={2} />
  </a>
);

/** A list with a hairline above every item. */
export const Lines = ({ children, lang, className }: { children: ReactNode; lang?: string; className?: string }) => (
  <ul lang={lang} className={cn("divide-y divide-border border-t border-border", className)}>
    {children}
  </ul>
);
