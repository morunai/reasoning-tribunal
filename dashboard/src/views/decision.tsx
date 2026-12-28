/** The Decision view: a brief that is read in seconds, and behind it, on demand, everything the brief rests on. */
import { Scale } from "lucide-react";
import { useMemo, useState } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { focusAfter } from "@/app/focus";
import { useMedia } from "@/app/use-media";
import { DisclosureLine, DisclosureSection, openDisclosure } from "@/components/shared/disclosure";
import { ViewHeader } from "@/components/shared/layout";
import { splitLead } from "@/components/shared/long-text";
import { Button } from "@/components/ui/knowns/button";
import { Empty } from "@/components/ui/knowns/empty";
import type { AnalysisProvenance, Decision } from "@/lib/bundle-types";
import { utc } from "@/lib/format";
import { METHOD } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Assumptions, Criteria } from "./decision/assumptions";
import { reversals } from "./decision/brief";
import { DecisionMap } from "./decision/map";
import { None, Reasons } from "./decision/marks";
import { Methods } from "./decision/methods";
import { compareWithVerdict, conditionsOf, defaultToggles, evaluate, verdictColumns, type Toggles } from "./decision/model";
import { OptionList, type OptionsState } from "./decision/options";
import { favouredText, unusedText, VerdictPanel, type Names } from "./decision/verdict";

const QUALITATIVE = "Qualitative decision logic: no probabilities or expected values were estimated.";

/** The reader's settings outlive a visit to another view, but not the open bundle. Memory only. */
const kept = new WeakMap<Decision, Toggles>();

export function DecisionView() {
  const { bundle } = useBundle();
  const decision = bundle.analysis?.decision;
  if (!decision) {
    return (
      <>
        <ViewHeader title="Decision" />
        <Empty
          bordered
          icon={<Scale />}
          title={bundle.analysis ? "The analysis of this bundle has no decision" : "This bundle has no analysis"}
          description="The run itself recommends nothing in this form. Options, conditions and a verdict are written by a model after the run and added with the option --analysis of scripts/export_bundle.py."
          actions={
            <a className="text-primary underline underline-offset-2" href={bundle.decision_study ? href("benchmark", { tab: "study" }) : href("overview")}>
              {bundle.decision_study ? "See the decision study in the benchmark lab" : "See the answer of the run in the overview"}
            </a>
          }
        />
      </>
    );
  }
  return (
    <ArmScope arm={bundle.bundle.primary_arm}>
      <Content decision={decision} provenance={bundle.analysis!.provenance} />
    </ArmScope>
  );
}

function Content({ decision, provenance }: { decision: Decision; provenance: AnalysisProvenance }) {
  const [toggles, setToggles] = useState<Toggles>(() => kept.get(decision) ?? defaultToggles(decision));
  const change = (next: Toggles) => {
    kept.set(decision, next);
    setToggles(next);
  };
  const evaluation = useMemo(() => evaluate(decision, toggles), [decision, toggles]);
  const comparison = useMemo(() => compareWithVerdict(decision, toggles, evaluation), [decision, toggles, evaluation]);
  const isOn = (id: string) => toggles[id] === true;
  const reset = () => change(defaultToggles(decision));
  const resetFromBanner = () => {
    reset();
    // The button goes with the banner.
    focusAfter(() => document.getElementById("verdict"));
  };

  const names = useMemo((): Names => {
    const options = new Map(decision.options.map((o) => [o.id, o.label]));
    const conditions = new Map(conditionsOf(decision).map((c) => [c.id, c.label]));
    return { option: (id) => options.get(id) ?? `${id} (not an option of the analysis)`, condition: (id) => conditions.get(id) ?? `${id} (not defined)` };
  }, [decision]);

  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([decision.verdict.chosen_option]));
  const state = useMemo((): OptionsState => {
    const rules = new Map(evaluation.favoured.map((f) => [f.option.id, f.rules]));
    return {
      options: decision.options,
      chosen: decision.verdict.chosen_option,
      rulesFor: (id) => rules.get(id) ?? [],
      open,
      toggle: (id) => setOpen((now) => (now.has(id) ? new Set([...now].filter((x) => x !== id)) : new Set([...now, id]))),
    };
  }, [decision, evaluation, open]);
  const allOpen = decision.options.every((o) => open.has(o.id));

  const canMap = useMedia("(min-width: 760px)");
  const roomy = useMedia("(min-width: 1000px)");
  const [chosenForm, setForm] = useState<"map" | "list" | null>(null);
  const form = !canMap ? "list" : (chosenForm ?? (roomy ? "map" : "list"));

  /** Whose verdict the headline repeats. The rule by which it was picked is in the author's note, not in the bundle's fields. */
  const { bundle } = useBundle();
  const source = useMemo(() => {
    const adopted = verdictColumns(decision.verdict, decision.verdicts_by_source).filter((c) => c.adopted);
    if (!adopted.length) return null;
    const names = adopted.map(({ source: id }) => {
      const arm = bundle.decision_study?.arms.find((a) => a.id === id);
      return arm ? `${id} (${METHOD[arm.method]})` : id;
    });
    return `${names.join(" and ")}, one of ${decision.verdicts_by_source.length} methods`;
  }, [decision, bundle]);

  const about = (
    <DisclosureLine id="about-decision" line={`${source ? `This is the verdict of ${source}. ` : ""}${decision.note ? "How it was selected: see the author's note" : "Who wrote it"}`}>
      {decision.note && (
        <>
          <p className="label mb-1">Author's note</p>
          <p className="whitespace-pre-line">{decision.note}</p>
        </>
      )}
      <p className="mt-2">
        Written by <span className="machine">{provenance.author_model}</span> after the run, {utc(provenance.written_utc)}. A reference shows what a sentence names as its support; it does not show that the support is sound.
      </p>
    </DisclosureLine>
  );
  const { assumptions, preferences, verdict } = decision;
  const wants = verdict.conditional_on.some((id) => preferences.some((p) => p.id === id));
  const adjust = (
    <>
      <Button size="sm" variant="secondary" onClick={() => openDisclosure("assumptions")}>
        Change the assumptions
      </Button>
      {wants && (
        <Button size="sm" variant="secondary" onClick={() => openDisclosure("criteria")}>
          Change your criteria
        </Button>
      )}
    </>
  );
  const [question, more] = splitLead(decision.question);
  const turn = reversals(decision);
  const switches = { decision, evaluation, comparison, isOn, set: (id: string, on: boolean) => change({ ...toggles, [id]: on }), reset, names };
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const changedIn = (items: readonly { id: string }[]) => {
    const n = items.filter((item) => comparison.changed.includes(item.id)).length;
    return n ? `, ${n} changed by you` : "";
  };

  return (
    <>
      <ViewHeader title="Decision">
        {more ? (
          <DisclosureLine className="mt-1" line={question}>
            {more}
          </DisclosureLine>
        ) : (
          <p className="type-note measure mt-1 text-muted-foreground">{question}</p>
        )}
      </ViewHeader>

      {/* One live region for the switches, whichever part is open. The same words stand beside the switches. */}
      <div className="relative">
        <p role="status" className="sr-only">
          {favouredText(evaluation, names)}
        </p>
        <p role="status" className="sr-only">
          {comparison.unused.length > 0 && unusedText(comparison.unused, names)}
        </p>
      </div>

      <VerdictPanel decision={decision} evaluation={evaluation} comparison={comparison} isOn={isOn} names={names} about={about} adjust={adjust} onReset={resetFromBanner} />
      <p className="type-note mt-3 mb-6 text-muted-foreground">{QUALITATIVE}</p>

      <DisclosureSection id="statement" title="The full statement" hint={`${comparison.banner === "reader" ? "of the recorded verdict, " : ""}and the model's own note on how sure it is`} origin="decision_recommendation">
        <p className="measure whitespace-pre-line">{verdict.statement}</p>
        <h3 className="label mt-5 mb-1">The model's note on how sure it is</h3>
        <p className="measure">{verdict.confidence_note || <None />}</p>
      </DisclosureSection>

      <DisclosureSection id="reversal" title="What would reverse the decision" hint={count(turn.verdict.length + turn.others.length, "condition")} origin="decision_recommendation">
        <h3 className="label mb-2">The verdict would reverse if</h3>
        <Reasons items={turn.verdict} className="measure" />
        {turn.others.length > 0 && (
          <>
            <h3 className="label mt-6 mb-2">Reopen the decision, whichever option you chose, if</h3>
            <Reasons items={turn.others} className="measure" />
          </>
        )}
      </DisclosureSection>

      <DisclosureSection id="criteria" title="Criteria that are yours" hint={`${count(preferences.length, "criterion", "criteria")}${changedIn(preferences)}`}>
        <Criteria {...switches} />
      </DisclosureSection>

      <DisclosureSection id="assumptions" title="Assumptions and rules" hint={`${count(assumptions.length, "assumption")}, ${count(decision.rules.length, "rule")}${changedIn(assumptions)}`} origin="decision_recommendation">
        <p className="measure type-note mb-4 text-muted-foreground">
          Switch what is assumed. The rules are those of the analysis, applied as written; the switches are kept until the bundle is closed and are never stored.
        </p>
        <Assumptions {...switches} />
      </DisclosureSection>

      <Methods decision={decision} names={names} />

      <DisclosureSection id="options" title="The options" hint={count(decision.options.length, "option")} origin="decision_recommendation" lazy>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="type-note text-muted-foreground">What each option needs, costs and leaves open. Open an option to see its parts.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(allOpen ? new Set() : new Set(decision.options.map((o) => o.id)))}>
              {allOpen ? "Close all" : "Open all"}
            </Button>
            {canMap && (
              <div role="group" aria-label="Show the options as" className="flex border border-border">
                {(["map", "list"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={form === value}
                    onClick={() => setForm(value)}
                    className={cn("label h-7 px-3 text-muted-foreground not-first:border-l not-first:border-border hover:text-foreground pointer-coarse:h-10", "aria-pressed:bg-accent aria-pressed:text-accent-foreground")}
                  >
                    {value}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {form === "map" ? <DecisionMap decision={decision} state={state} /> : <OptionList {...state} />}
      </DisclosureSection>
    </>
  );
}
