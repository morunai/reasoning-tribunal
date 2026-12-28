/** The brief of the verdict, or what the rules say once the reader has changed what the verdict depends on. */
import type { ReactNode } from "react";
import { useBundle } from "@/app/bundle-context";
import { useMedia } from "@/app/use-media";
import { BriefBlock, BriefGrid } from "@/components/shared/brief-block";
import { DisclosureLine } from "@/components/shared/disclosure";
import { splitLead } from "@/components/shared/long-text";
import { LayerObject, LayerMark } from "@/components/shared/layer-mark";
import { RefList } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/button";
import type { Decision, NextAction } from "@/lib/bundle-types";
import { NO_LISTED_CONDITIONS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { leadActions, leadReasons, openPoints, SHOWN } from "./brief";
import { Id, None, Pip, Reasons, UndoMark } from "./marks";
import type { Comparison, Evaluation } from "./model";

export interface Names {
  option: (id: string) => string;
  condition: (id: string) => string;
}

function Part({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0", className)}>
      <h3 className="label mb-1.5">{title}</h3>
      {children}
    </section>
  );
}

/** Conditions with their present setting, each in its first sentence. The full wording stands beside its switch. */
function Conditions({ ids, unknown, isOn, names }: { ids: readonly string[]; unknown: readonly string[]; isOn: (id: string) => boolean; names: Names }) {
  if (!ids.length) return <None>{NO_LISTED_CONDITIONS}</None>;
  return (
    <ul className="type-note space-y-1.5">
      {ids.map((id) => (
        <li key={id} className="flex items-baseline gap-2">
          {unknown.includes(id) ? (
            <span className="text-critical">
              <span className="machine">{id}</span> (the analysis does not define this condition)
            </span>
          ) : (
            <>
              <Pip on={isOn(id)} />
              <span>
                <Id>{id}</Id> {splitLead(names.condition(id))[0]} <span className="label text-muted-foreground">{isOn(id) ? "on" : "off"}</span>
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

const When = ({ action }: { action: NextAction }) => (
  <span className="flex flex-wrap gap-x-3">
    <span>When: {action.by_when ?? "no date given"}</span>
    <UndoMark reversible={action.reversible} />
  </span>
);

/** Behind the lines of a block: every item, in full. */
function InFull({ line, children }: { line: string; children: ReactNode }) {
  return (
    <details className="disclosure">
      <summary className="w-fit text-primary">{line}</summary>
      <div className="mt-2 text-foreground">{children}</div>
    </details>
  );
}

/** Why, what is not known, what to do: three items each, in the order of the analysis, and the rest on demand. */
function Blocks({ decision }: { decision: Decision }) {
  const { resolver } = useBundle();
  const { because, next_actions: actions } = decision.verdict;
  const reasons = leadReasons(because);
  const steps = leadActions(actions);
  const open = openPoints(decision, (ref) => resolver.resolveRef(ref));
  const point = ({ text, refs, from }: (typeof open)[number]) => ({ text, refs, aside: from === "run" && <LayerMark origin="experiment" className="text-[length:inherit]" /> });
  const final = actions.filter((a) => !a.reversible).length;
  return (
    <BriefGrid>
      <BriefBlock
        title="Rationale"
        level={3}
        empty="The verdict lists no reason."
        items={reasons.shown.map(({ text, refs, hiddenRefs }) => ({ text, refs, aside: hiddenRefs > 0 && `${hiddenRefs} more ${hiddenRefs === 1 ? "reference" : "references"} in the full text` }))}
        more={
          reasons.partial && (
            <InFull line={because.length === 1 ? "The reason in full" : `All ${because.length} reasons in full`}>
              <Reasons items={because} />
            </InFull>
          )
        }
      />
      <BriefBlock
        title="Unresolved"
        level={3}
        empty="The analysis lists nothing here. That does not mean that everything is known."
        items={open.slice(0, SHOWN).map(point)}
        more={
          open.length > SHOWN && (
            <InFull line={`${open.length - SHOWN} more`}>
              {open.slice(SHOWN).some((p) => p.from === "run") && <p className="mb-2 text-muted-foreground">Open questions are those of the run that the reasons of the verdict cite.</p>}
              <ul className="space-y-2.5">
                {open.slice(SHOWN).map((item, i) => (
                  <li key={i}>
                    {item.text} <RefList refs={item.refs} none="" />
                    {point(item).aside && <span className="block">{point(item).aside}</span>}
                  </li>
                ))}
              </ul>
            </InFull>
          )
        }
      />
      <BriefBlock
        title="Next actions"
        level={3}
        numbered
        empty="The verdict lists no action."
        items={steps.shown.map((action) => ({ text: action.text, aside: <When action={action} /> }))}
        more={
          steps.partial && (
            <InFull line={`${actions.length === 1 ? "The action in full" : `All ${actions.length} actions in full`}${final ? `; ${final} cannot be undone` : ""}`}>
              <ol className="space-y-3">
                {actions.map((action, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span aria-hidden className="machine flex-none text-muted-foreground">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      {action.text}
                      <div className="text-muted-foreground">
                        <When action={action} />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </InFull>
          )
        }
      />
    </BriefGrid>
  );
}

/** Rules that apply now, with their reason. */
export function ApplyingRules({ evaluation, names }: { evaluation: Evaluation; names: Names }) {
  return (
    <ul className="space-y-3">
      {evaluation.applying.map(({ rule, favours }) => (
        <li key={rule.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          <span className="machine text-primary">{rule.id}</span>
          <span>
            favours {favours.length ? <strong className="font-semibold">{favours.map((id) => `${id} ${names.option(id)}`).join(" or ")}</strong> : "no option that exists"}: {rule.rationale}
            {rule.refs.length > 0 && (
              <span className="mt-1 block">
                <RefList refs={rule.refs} />
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One sentence on what the rules favour. */
export function favouredText({ favoured, applying, conflict }: Evaluation, names: Names): string {
  if (!applying.length) return "No option is favoured under these assumptions.";
  if (!favoured.length) return "The rules that apply name no option of this analysis.";
  const list = favoured.map((f) => names.option(f.option.id)).join("; ");
  if (favoured.length === 1) return `The rules favour: ${list}.`;
  return conflict
    ? `The rules that apply disagree: ${list}. The analysis does not say which rule goes first.`
    : `The rules favour more than one option: ${list}. The analysis does not order them.`;
}

function headline(evaluation: Evaluation, names: Names) {
  const { favoured, conflict } = evaluation;
  if (!favoured.length) return "No option is favoured under these assumptions";
  if (favoured.length === 1) return names.option(favoured[0]!.option.id);
  return conflict ? "The rules disagree" : "More than one option is favoured";
}

/** For switches that the logic of the analysis does not know. Silence about them would read as "it makes no difference". */
export function unusedText(ids: readonly string[], names: Names): string {
  const list = ids.map((id) => `${id} “${names.condition(id).replace(/\.$/, "")}”`).join(", ");
  const it = ids.length === 1 ? "it" : "them";
  return `You switched ${list}. No rule of the analysis uses ${it}, and the verdict does not list ${it} as a condition, so the rules cannot say whether the verdict still holds. Compare “What would reverse the decision”.`;
}

/** What does not fit in the recorded verdict, said without blaming the reader for it. */
function notices({ changed, unmet, unused, rules }: Comparison, evaluation: Evaluation, chosen: string, names: Names): string[] {
  const others = evaluation.favoured.filter((f) => f.option.id !== chosen).map((f) => names.option(f.option.id));
  return [
    ...(unmet.length ? [`The analysis contradicts itself: the verdict depends on “${unmet.map(names.condition).join("”, “")}”, which its own starting assumptions leave off.`] : []),
    ...(rules === "none" ? ["None of the analysis' own rules applies under its starting assumptions. The verdict rests on its reasons alone."] : []),
    ...(rules === "others" ? [`Under its starting assumptions the analysis' own rules favour something else: ${others.join("; ")}.`] : []),
    ...(rules === "chosen_and_others" ? [`The rules that apply also favour: ${others.join("; ")}.`] : []),
    ...(unused.length ? [unusedText(unused, names)] : []),
    ...(changed.length && !unused.length ? ["You changed what is assumed. The verdict's conditions still hold, and the rules still favour its option."] : []),
  ];
}

export function VerdictPanel({
  decision,
  evaluation,
  comparison,
  isOn,
  names,
  about,
  adjust,
  onReset,
}: {
  decision: Decision;
  evaluation: Evaluation;
  comparison: Comparison;
  isOn: (id: string) => boolean;
  names: Names;
  /** Whose verdict it is and how it was selected: one line that opens to the author's note. */
  about: ReactNode;
  /** The ways to the switches. */
  adjust: ReactNode;
  onReset: () => void;
}) {
  const { verdict } = decision;
  const { unmet, unknown, unused, banner } = comparison;
  const reader = banner === "reader";
  const wide = useMedia("(min-width: 900px)");
  const conditions = verdict.conditional_on;
  const holds = (
    <>
      <Conditions ids={conditions} unknown={unknown} isOn={isOn} names={names} />
      <div className="mt-3 flex flex-wrap gap-2">{adjust}</div>
    </>
  );
  return (
    <LayerObject as="section" label={false} origin="decision_recommendation" aria-labelledby="verdict" className="@3xl:p-5">
      {reader ? (
        <div key="reader" className="appear">
          <p className="label mb-3 text-muted-foreground">{evaluation.favoured.length === 1 ? "Under your assumptions the rules favour" : "Under your assumptions"}</p>
          <h2 id="verdict" tabIndex={-1} className="type-verdict outline-none">
            {headline(evaluation, names)}
          </h2>
          {evaluation.favoured.length > 1 && (
            <ul className="mt-3 space-y-1 type-lead">
              {evaluation.favoured.map(({ option, rules }) => (
                <li key={option.id}>
                  {option.label} <span className="machine text-muted-foreground">{rules.join(", ")}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="measure mt-3">
            {!evaluation.favoured.length
              ? "None of the rules in the analysis covers this combination. That is a gap in the analysis, not advice to do nothing."
              : evaluation.conflict
                ? "Rules that apply point to different options, and the analysis does not say which goes first."
                : evaluation.favoured.length > 1
                  ? "The analysis does not order these options."
                  : comparison.rules === "only_chosen"
                    ? "The rules still favour the option of the verdict, although a condition of the verdict no longer holds."
                    : "This is what the rules of the analysis say. No model has written a verdict for these assumptions."}
          </p>
          {unused.length > 0 && <p className="measure mt-3 border-l border-border-strong pl-3 type-small">{unusedText(unused, names)}</p>}
          <div className="mt-6 grid gap-x-12 gap-y-7 @4xl:grid-cols-2">
            <Part title="Why this changed">
              {unmet.length ? (
                <>
                  <p>The recorded verdict depends on something that is now off:</p>
                  <ul className="mt-2 space-y-1.5">
                    {unmet.map((id) => (
                      <li key={id} className="flex items-baseline gap-2.5">
                        <Pip on={false} />
                        <span>
                          <Id>{id}</Id> {names.condition(id)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>The conditions of the recorded verdict still hold, but with your changes the rules no longer favour its option.</p>
              )}
            </Part>
            <Part title="Rules that apply">
              {evaluation.applying.length ? <ApplyingRules evaluation={evaluation} names={names} /> : <None>None applies.</None>}
            </Part>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button size="sm" onClick={onReset}>
              Reset to the analysis' assumptions
            </Button>
            {adjust}
          </div>
          <details className="disclosure mt-6 border-t border-border pt-4">
            <summary className="w-fit">
              <span>
                Recorded verdict: <strong className="font-semibold">{names.option(verdict.chosen_option)}</strong>
              </span>
            </summary>
            <p className="measure mt-3">{splitLead(verdict.statement)[0]}</p>
            <div className="mt-2 mb-5">{about}</div>
            <Blocks decision={decision} />
          </details>
        </div>
      ) : (
        <div key="recorded">
          <div className="grid gap-x-8 gap-y-3 @4xl:grid-cols-3">
            <div className="min-w-0 @4xl:col-span-2">
              <p className="label mb-1.5 text-muted-foreground">
                Verdict, a conditional recommendation (model-written, not a finding): option <span className="machine">{verdict.chosen_option}</span>
              </p>
              <h2 id="verdict" tabIndex={-1} className="type-verdict outline-none">
                {names.option(verdict.chosen_option)}
              </h2>
              <p data-verdict-lead className="type-lead measure mt-2">
                {splitLead(verdict.statement)[0]}
              </p>
              <div className="mt-2">{about}</div>
            </div>
            {wide ? (
              <Part title="Holds only while">{holds}</Part>
            ) : (
              <DisclosureLine line={conditions.length ? `Holds only while ${conditions.length === 1 ? "one condition is" : `${conditions.length} conditions are`} met: ${conditions.join(", ")}` : "Holds only while: see the conditions"}>{holds}</DisclosureLine>
            )}
          </div>
          {notices(comparison, evaluation, verdict.chosen_option, names).map((text, i) => (
            <p key={i} className="measure type-note mt-3 border-l border-border-strong pl-3">
              {text}
            </p>
          ))}
          <div className="mt-4 @3xl:mt-5">
            <Blocks decision={decision} />
          </div>
        </div>
      )}
    </LayerObject>
  );
}
