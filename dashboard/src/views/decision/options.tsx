/** The options in words: the same content as the map, for reading in order, for small screens and for screen readers. */
import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { RefList } from "@/components/shared/ref-link";
import type { DecisionOption } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { facetsOf, REVERSIBILITY, type Facet } from "./layout";
import { Id, OptionStamps } from "./marks";

export interface OptionsState {
  options: DecisionOption[];
  /** Id of the option that the verdict chose. */
  chosen: string;
  /** Rules that favour an option now. */
  rulesFor: (option: string) => readonly string[];
  open: ReadonlySet<string>;
  toggle: (option: string) => void;
}

export function FacetBody({ facet }: { facet: Facet }) {
  if (facet.id === "refs") return <RefList refs={facet.refs} />;
  return (
    <>
      {facet.id === "failure_scenarios" && <p className="mb-1 type-note text-muted-foreground">Possibilities the analysis names, not predictions.</p>}
      <ul className="space-y-1">
        {facet.items.map((text, i) => (
          <li key={i} className={cn(facet.items.length > 1 && "grid grid-cols-[0.75rem_minmax(0,1fr)]")}>
            {facet.items.length > 1 && <span aria-hidden className="mt-[0.65em] h-px w-1.5 bg-border-strong" />}
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export const unstatedText = (titles: readonly string[]) => `The analysis says nothing under: ${titles.join(", ").toLowerCase()}.`;

function OptionItem({ option, chosen, rules, open, toggle }: { option: DecisionOption; chosen: boolean; rules: readonly string[]; open: boolean; toggle: () => void }) {
  const id = useId();
  const { facets, unstated } = facetsOf(option);
  return (
    <li className={cn("overflow-hidden rounded-panel border bg-panel", rules.length ? "border-primary-fill" : "border-border")}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={toggle} className="flex w-full items-start gap-3 p-4 text-left hover:bg-muted">
          <span className="min-w-0 flex-1 space-y-2">
            <span className="block text-[17px] leading-snug tracking-[-0.018em] text-strong font-semibold">
              <Id>{option.id}</Id> {option.label}
            </span>
            <OptionStamps option={option} chosen={chosen} rules={rules} />
          </span>
          <ChevronDown aria-hidden className={cn("mt-0.5 size-4 flex-none text-muted-foreground", open && "rotate-180")} />
        </button>
      </h3>
      <div className="px-4 pb-4">
        {option.description && <p className="measure">{option.description}</p>}
        <p className="mt-1 type-note text-muted-foreground">{REVERSIBILITY[option.reversibility.level]}</p>
      </div>
      <div id={id} hidden={!open} className="border-t border-border p-4">
        <dl className="grid gap-x-10 gap-y-4 @3xl:grid-cols-2">
          {facets.map((facet) => (
            <div key={facet.id} className="min-w-0">
              <dt className="label mb-1 text-muted-foreground">{facet.title}</dt>
              <dd>
                <FacetBody facet={facet} />
              </dd>
            </div>
          ))}
        </dl>
        {unstated.length > 0 && <p className="mt-4 type-note text-muted-foreground">{unstatedText(unstated)}</p>}
      </div>
    </li>
  );
}

export function OptionList({ options, chosen, rulesFor, open, toggle }: OptionsState) {
  return (
    <ul aria-label="Options" className="space-y-3">
      {options.map((option) => (
        <OptionItem key={option.id} option={option} chosen={option.id === chosen} rules={rulesFor(option.id)} open={open.has(option.id)} toggle={() => toggle(option.id)} />
      ))}
    </ul>
  );
}
