/** The entries that something reads as conflicting, side by side. */
import { useEffect, useRef } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { isStill } from "@/app/settings";
import { OriginBlock } from "@/components/shared/origin";
import { RefLink } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/knowns/button";
import { ChallengeOutcomeText } from "@/inspector/details";
import type { Entry } from "@/lib/bundle-types";
import { sentTime } from "@/lib/format";
import { CONFLICT_NOTE, REVIEW } from "@/lib/labels";
import type { Tension, TensionSide } from "./model";

/** One entry as an exhibit: where it is from, then the words. */
function Exhibit({ entry, via, review }: { entry: Entry; via: string | null; review: string | null }) {
  return (
    <figure className="border border-border bg-background">
      <figcaption className="label flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-border px-2.5 py-1.5 text-muted-foreground">
        <span className="normal-case">
          <RefLink to={entry.id} />
        </span>
        <span className="text-foreground">{sentTime(entry.sent)}</span>
        {entry.thread && <span>{entry.thread}</span>}
        <span>
          {entry.document}, {entry.first_line === entry.last_line ? `line ${entry.first_line}` : `lines ${entry.first_line} to ${entry.last_line}`}
        </span>
        {entry.flags.map((flag) => (
          <span key={flag}>{flag}</span>
        ))}
      </figcaption>
      <blockquote className="measure px-3 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-line">{entry.text}</blockquote>
      {(via || review) && (
        <p className="border-t border-border px-2.5 py-1.5 text-[12px] text-muted-foreground">
          {via && (
            <>
              Quoted by <RefLink to={via} />, which it rests on
            </>
          )}
          {review && `This link: ${review}`}
        </p>
      )}
    </figure>
  );
}

function Side({ side, entries, reviews }: { side: TensionSide; entries: ReadonlyMap<string, Entry>; reviews: ReadonlyMap<string, string> }) {
  return (
    <div className="min-w-0">
      <h3 className="label mb-2 text-muted-foreground">{side.label}</h3>
      <div className="space-y-3">
        {side.marks.map((mark) => (
          <Exhibit key={mark.entry} entry={entries.get(mark.entry)!} via={mark.via} review={reviews.get(mark.entry) ?? null} />
        ))}
      </div>
    </div>
  );
}

export function Compare({ tension, arm, entries, onClose }: { tension: Tension; arm: string | null; entries: ReadonlyMap<string, Entry>; onClose: () => void }) {
  const { bundle, resolver } = useBundle();
  const target = resolver.resolveRef(tension.id);
  const [a, b] = tension.sides;
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    // The comparison opens below the lanes, often out of sight.
    box.current?.scrollIntoView({ block: "nearest", behavior: isStill() ? "auto" : "smooth" });
  }, [tension.id]);
  const reviews = new Map(
    target?.kind === "hypothesis" ? [...target.data.supporting, ...target.data.counter].filter((l) => l.review.status !== "rejected").map((l) => [l.ref, REVIEW[l.review.status]]) : [],
  );
  return (
    <section key={tension.id} ref={box} aria-labelledby="compare" className="brackets mt-5 bg-panel p-4 sm:p-5">
      <ArmScope arm={target?.kind === "hypothesis" ? bundle.bundle.primary_arm : arm}>
        <OriginBlock origin={tension.origin} className="resolve">
          <div className="flex items-start justify-between gap-4">
            <h2 id="compare" className="text-[17px] font-semibold tracking-[-0.01em]">
              {tension.says === "cited for and against" ? "Cited for and against" : "Read as conflicting by"} <RefLink to={tension.ref} className="text-[14px]" />
            </h2>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close comparison
            </Button>
          </div>
          {tension.says === "cited for and against" && (
            <p className="measure mt-1 text-[13px] text-muted-foreground">The author of {tension.ref} cites one side in support of it and the other against it. Nobody said that the passages conflict with each other.</p>
          )}
          <p className="measure mt-2">{tension.text}</p>
          {target?.kind === "challenge" && (
            <p className="mt-1 text-[12px] text-muted-foreground">
              <ChallengeOutcomeText challenge={target.data} />
            </p>
          )}
          <div className="mt-4 grid gap-4 @xl:grid-cols-2">
            <Side side={a} entries={entries} reviews={reviews} />
            <Side side={b} entries={entries} reviews={reviews} />
          </div>
          {a.marks.length * b.marks.length > 1 && (
            <p className="mt-3 text-[12px] text-muted-foreground">The record names two sides here. It does not say which passage of one side stands against which of the other.</p>
          )}
          <p className="measure mt-4 border-t border-border pt-3 font-medium">{CONFLICT_NOTE}</p>
        </OriginBlock>
      </ArmScope>
    </section>
  );
}
