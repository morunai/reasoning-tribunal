/** Plain words of a digest at a glance: whole sentences up to a length, and the rest one step away. Nothing is cut or left out. */
import { Cite } from "@/components/shared/citation";
import { splitWithin } from "@/components/shared/long-text";

export function Told({ text, refs = [], lang, limit, more = "Read on", className }: { text: string; refs?: readonly string[]; lang?: string; limit: number; more?: string; className?: string }) {
  const [lead, rest] = splitWithin(text, limit);
  return (
    <>
      <p lang={lang} className={className}>
        {lead}
        <Cite refs={refs} />
      </p>
      {rest && (
        <details className="disclosure mt-1.5">
          <summary className="type-note w-fit text-muted-foreground hover:text-foreground">{more}</summary>
          <p lang={lang} className="type-small measure mt-1 text-muted-foreground">
            {rest}
          </p>
        </details>
      )}
    </>
  );
}

/** The type of a statement in a cell: large while it is short. */
export const statementType = (text: string, limit: number) => (splitWithin(text, limit)[0].length > 90 ? "type-statement" : "type-section");
