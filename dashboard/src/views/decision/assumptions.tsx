/** What the reader can switch, and what the rules of the analysis make of it. */
import { LayerMark } from "@/components/shared/layer-mark";
import { RefList } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/button";
import type { Condition, Decision } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import { Id, None } from "./marks";
import { usedConditions, type Comparison, type Evaluation, type RuleResult } from "./model";
import { favouredText, unusedText, type Names } from "./verdict";

function Switches({
  title,
  explain,
  items,
  isOn,
  set,
  needed,
  used,
}: {
  title: string;
  explain: string;
  items: Condition[];
  isOn: (id: string) => boolean;
  set: (id: string, on: boolean) => void;
  needed: readonly string[];
  used: ReadonlySet<string>;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="label mb-1">{title}</legend>
      <p className="measure type-note mb-2 text-muted-foreground">{explain}</p>
      {items.length ? (
        <ul className="divide-y divide-border border-t border-border">
          {items.map((item) => {
            const on = isOn(item.id);
            return (
              <li key={item.id} className="py-3">
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" role="switch" className="check mt-1" checked={on} onChange={(event) => set(item.id, event.target.checked)} />
                  <span className="min-w-0 flex-1">
                    <Id>{item.id}</Id> {item.label}
                  </span>
                  <span aria-hidden className={cn("label mt-0.5 w-24 flex-none text-right", on ? "text-foreground" : "text-muted-foreground")}>
                    {on ? "assumed" : "not assumed"}
                  </span>
                </label>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 pl-[26px] type-note text-muted-foreground">
                  {item.refs.length > 0 && <RefList refs={item.refs} />}
                  {needed.includes(item.id) && <span>The verdict depends on it</span>}
                  {!used.has(item.id) && <span>No rule uses this</span>}
                  {on !== item.default && <span className="font-medium text-foreground">Changed by you; the analysis {item.default ? "assumes" : "does not assume"} it</span>}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <None>The analysis names none.</None>
      )}
    </fieldset>
  );
}

const STATE: Record<RuleResult["state"], string> = { applies: "applies", does_not_apply: "does not apply", unusable: "cannot be used" };

function Rule({ result, isOn, names }: { result: RuleResult; isOn: (id: string) => boolean; names: Names }) {
  const { rule, state, unknownConditions, favours, unknownOptions } = result;
  const applies = state === "applies";
  const condition = (id: string, wanted: boolean) => {
    const unknown = unknownConditions.includes(id);
    const met = !unknown && isOn(id) === wanted;
    return (
      <li key={`${id}-${wanted}`} className="flex items-baseline gap-2.5">
        <span className={cn("label w-14 flex-none", met ? "text-foreground" : "text-muted-foreground")}>{met ? "met" : "not met"}</span>
        <span>
          <span className="text-muted-foreground">{wanted ? "assumed: " : "not assumed: "}</span>
          {unknown ? <span className="text-critical">{id} (not defined in the analysis)</span> : (
            <>
              <Id>{id}</Id> {names.condition(id)}
            </>
          )}
        </span>
      </li>
    );
  };
  return (
    <li className={cn("type-small rounded-panel border bg-panel p-5", applies ? "border-primary-fill" : "border-border")}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="machine text-foreground">{rule.id}</span>
        <span className={cn("label", applies ? "text-foreground" : "text-muted-foreground")}>{STATE[state]}</span>
      </p>
      <p className="label mt-2 mb-1 text-muted-foreground">When all of this is so</p>
      {rule.when.all.length + rule.when.none.length > 0 ? (
        <ul className="space-y-1">
          {rule.when.all.map((id) => condition(id, true))}
          {rule.when.none.map((id) => condition(id, false))}
        </ul>
      ) : (
        <p className="text-critical">The rule names no condition.</p>
      )}
      <p className="label mt-3 mb-1 text-muted-foreground">Favours</p>
      <p>
        {favours.map((id, i) => (
          <span key={id}>
            {i > 0 && " or "}
            <Id>{id}</Id> <strong className="font-semibold">{names.option(id)}</strong>
          </span>
        ))}
        {!favours.length && "nothing"}
        {unknownOptions.length > 0 && <span className="text-critical"> {unknownOptions.join(", ")} (not an option of the analysis)</span>}
      </p>
      <p className="label mt-3 mb-1 text-muted-foreground">Because</p>
      <p>{rule.rationale}</p>
      {rule.refs.length > 0 && (
        <p className="mt-1.5">
          <RefList refs={rule.refs} />
        </p>
      )}
    </li>
  );
}

interface SwitchProps {
  decision: Decision;
  evaluation: Evaluation;
  comparison: Comparison;
  isOn: (id: string) => boolean;
  set: (id: string, on: boolean) => void;
  reset: () => void;
  names: Names;
}

/** Stays focusable when there is nothing to reset, so that the keyboard does not lose its place after use. */
const Reset = ({ changed, reset }: { changed: boolean; reset: () => void }) => (
  <Button size="sm" variant="secondary" className="mt-5 aria-disabled:cursor-default aria-disabled:opacity-60" aria-disabled={!changed} onClick={() => changed && reset()}>
    Reset to the analysis' assumptions
  </Button>
);

/** What the rules favour now. Not announced here: the view has one live region for it, whichever part is open. */
function Outcome({ evaluation, comparison: { unused }, names }: Pick<SwitchProps, "evaluation" | "comparison" | "names">) {
  return (
    <>
      <h3 className="label mb-1">What the rules make of it</h3>
      <p className="mb-2 font-medium">{favouredText(evaluation, names)}</p>
      {unused.length > 0 && <p className="type-note mb-2">{unusedText(unused, names)}</p>}
    </>
  );
}

/** The preferences of the bundle: they belong to the person who decides. */
export function Criteria({ decision, evaluation, comparison, isOn, set, reset, names }: SwitchProps) {
  return (
    // The label is for the wording only: what somebody wants is not a recommendation.
    <div className="grid gap-x-12 gap-y-6 panel @5xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Switches
        title="What you want"
        explain="Yours to set. A model can check a recommendation against them, but it does not set them. The wording is the analysis' reading of what was said; switch off what is not so."
        items={decision.preferences}
        isOn={isOn}
        set={set}
        needed={decision.verdict.conditional_on}
        used={usedConditions(decision)}
      />
      <div>
        <Outcome evaluation={evaluation} comparison={comparison} names={names} />
        <p className="type-note text-muted-foreground">
          Whether they hold is for you to say. Their wording, and the rules: <LayerMark origin="decision_recommendation" />
        </p>
        <Reset changed={comparison.changed.length > 0} reset={reset} />
      </div>
    </div>
  );
}

export function Assumptions({ decision, evaluation, comparison, isOn, set, reset, names }: SwitchProps) {
  return (
    <div className="grid gap-x-12 gap-y-8 @5xl:grid-cols-2">
      <div className="self-start @5xl:sticky @5xl:top-(--bar-height)">
        <Switches title="Suppose this holds" explain="A switch says what to take as given, not what is true." items={decision.assumptions} isOn={isOn} set={set} needed={decision.verdict.conditional_on} used={usedConditions(decision)} />
        <Reset changed={comparison.changed.length > 0} reset={reset} />
      </div>
      <div>
        {/* Stays in sight beside the switches, which are taller than the screen. */}
        <div className="z-10 bg-background pb-1 @5xl:sticky @5xl:top-(--bar-height) @5xl:pt-2">
          <Outcome evaluation={evaluation} comparison={comparison} names={names} />
        </div>
        <p className="type-note mb-4 text-muted-foreground">
          The rules are part of the same analysis as the verdict. A rule that favours the verdict's option is not independent support for it.
        </p>
        {evaluation.rules.length ? (
          <ul aria-label="Rules" className="space-y-3">
            {evaluation.rules.map((result) => (
              <Rule key={result.rule.id} result={result} isOn={isOn} names={names} />
            ))}
          </ul>
        ) : (
          <None>The analysis has no rules, so the switches change nothing.</None>
        )}
      </div>
    </div>
  );
}
