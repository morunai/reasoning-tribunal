/** The Decision view: the verdict first, then the options, what they depend on, and what would turn the verdict round. */
import { Scale } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { focusAfter } from "@/app/focus";
import { useMedia } from "@/app/use-media";
import { Section, ViewHeader } from "@/components/shared/layout";
import { LongText } from "@/components/shared/long-text";
import { OriginBlock } from "@/components/shared/origin";
import { Button } from "@/components/ui/knowns/button";
import { Empty } from "@/components/ui/knowns/empty";
import type { AnalysisProvenance, Decision } from "@/lib/bundle-types";
import { utc } from "@/lib/format";
import { METHOD } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Assumptions } from "./decision/assumptions";
import { DecisionMap } from "./decision/map";
import { Reasons } from "./decision/marks";
import { compareWithVerdict, conditionsOf, defaultToggles, evaluate, verdictColumns, type Toggles } from "./decision/model";
import { OptionList, type OptionsState } from "./decision/options";
import { Methods, VerdictPanel, type Names } from "./decision/verdict";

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

  const assumptions = useRef<HTMLDivElement>(null);
  const adjust = () => {
    assumptions.current?.scrollIntoView();
    assumptions.current?.focus({ preventScroll: true });
  };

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
  const note = useRef<HTMLElement>(null);
  const showNote = () => {
    note.current?.scrollIntoView({ block: "center" });
    note.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <ViewHeader title="Decision" lead={decision.question}>
        <p className="mt-2 text-[13px] font-medium">{QUALITATIVE}</p>
      </ViewHeader>

      <OriginBlock origin="decision_recommendation">
        <VerdictPanel decision={decision} evaluation={evaluation} comparison={comparison} isOn={isOn} names={names} source={source} onSource={showNote} onAdjust={adjust} onReset={resetFromBanner} />
        <aside ref={note} tabIndex={-1} aria-label="About this decision" className="mt-4 text-[13px] text-muted-foreground outline-none">
          {decision.note && (
            <>
              <h2 className="label mb-1">Author's note</h2>
              <LongText by="paragraph" className="max-w-[95ch]" text={decision.note} rest="The rest of the author's note" />
            </>
          )}
          <p className="mt-2 max-w-[95ch]">
            Written by {provenance.author_model} after the run, {utc(provenance.written_utc)}. A reference shows what a sentence names as its support; it does not show that the support is sound.
          </p>
        </aside>
      </OriginBlock>

      <Methods decision={decision} names={names} />

      <Section
        title="The options"
        lead="What each option needs, costs and leaves open. Open an option to see its parts."
        actions={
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
        }
      >
        <OriginBlock origin="decision_recommendation">{form === "map" ? <DecisionMap decision={decision} state={state} /> : <OptionList {...state} />}</OriginBlock>
      </Section>

      <div ref={assumptions} tabIndex={-1} role="group" aria-label="Assumptions and preferences" className="outline-none">
        <Section
          title="What if something else holds?"
          lead="Switch what is assumed and what is wanted. The rules are those of the analysis, applied as written; the switches are kept until the bundle is closed and are never stored."
        >
          <OriginBlock origin="decision_recommendation">
            <Assumptions decision={decision} evaluation={evaluation} comparison={comparison} isOn={isOn} set={(id, on) => change({ ...toggles, [id]: on })} reset={reset} names={names} />
          </OriginBlock>
        </Section>
      </div>

      <Section title="What would reverse the decision" lead="Events or facts that should make you reopen the decision, whichever option you chose.">
        <OriginBlock origin="decision_recommendation">
          <Reasons items={decision.reversal_conditions} className="measure" />
        </OriginBlock>
      </Section>
    </>
  );
}
