/** The brief of the verdict, or what the rules say once the reader has changed what the verdict depends on. */
import type { ReactNode } from "react";
import { useBundle } from "@/app/bundle-context";
import { LayerMark } from "@/components/shared/layer-mark";
import { splitHeadline, splitLead } from "@/components/shared/long-text";
import { Conditions, RecommendationPart, Steps, type ConditionItem } from "@/components/shared/recommendation";
import { RecordedText } from "@/components/shared/recorded";
import { RefList } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import type { Decision, NextAction } from "@/lib/bundle-types";
import { NO_LISTED_CONDITIONS } from "@/lib/labels";
import { conditionState } from "@/lib/selectors";
import { capital, undoWord } from "@/reader/rest/model";
import { Fold, Lines } from "@/reader/rest/parts";
import { openPoints } from "./brief";
import { Id, None } from "./marks";
import { conditionsOf, type Comparison, type Evaluation } from "./model";

export interface Names {
  option: (id: string) => string;
  condition: (id: string) => string;
}

/** So many steps, reasons and open points are read at once; the rest and the full wording open under them. */
const [STEPS, WHY, OPEN] = [5, 4, 4];

const timing = ({ by_when, reversible }: NextAction) => `${by_when ? `${capital(by_when)}. ` : ""}${undoWord({ reversible } as NextAction)}.`;

/** Lines with a hairline between them, word for word, each with the references it rests on. */
const Points = ({ items, className }: { items: readonly { text: string; refs: readonly string[]; aside?: ReactNode }[]; className?: string }) => (
  <Lines className={className}>
    {items.map(({ text, refs, aside }, i) => (
      <li key={i} className="type-small py-3">
        <RecordedText text={text} refs={refs} />
        {aside && <span className="mt-1 block">{aside}</span>}
      </li>
    ))}
  </Lines>
);

/** Why, what to do, what it holds on, and what is not known: laid out as in the Reader, with everything the Reader leaves to Research. */
function Body({ decision, conditions }: { decision: Decision; conditions: ReactNode }) {
  const { resolver } = useBundle();
  const { because, next_actions: actions } = decision.verdict;
  const open = openPoints(decision, (ref) => resolver.resolveRef(ref));
  const point = ({ text, refs, from }: (typeof open)[number]) => ({ text, refs, aside: from === "run" && <LayerMark origin="experiment">An open question of the run</LayerMark> });
  const final = actions.filter((a) => !a.reversible).length;
  const cut = actions.length > STEPS || actions.some((a) => splitLead(a.text)[1] !== null);
  return (
    <>
      <RecommendationPart title="Why" className="mt-9">
        {because.length ? <Points className="@4xl:grid @4xl:grid-cols-2 @4xl:gap-x-14 @4xl:divide-y-0 @4xl:[&>li]:border-b @4xl:[&>li]:border-border" items={because.slice(0, WHY).map(({ text, refs }) => ({ text: splitLead(text)[0], refs }))} /> : <None>The verdict lists no reason.</None>}
        {(because.length > WHY || because.some(({ text }) => splitLead(text)[1] !== null)) && (
          <Fold label={because.length === 1 ? "The reason in full" : `All ${because.length} reasons in full`} className="mt-1">
            <Points items={because} className="measure" />
          </Fold>
        )}
      </RecommendationPart>
      <div className="mt-10 grid gap-x-14 gap-y-10 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <RecommendationPart title="What to do, in order">
          {actions.length ? <Steps steps={actions.slice(0, STEPS).map((action) => ({ text: <RecordedText text={splitLead(action.text)[0]} />, meta: timing(action) }))} /> : <None>The verdict lists no step.</None>}
          {cut && (
            <Fold label={`${actions.length === 1 ? "The step in full" : `All ${actions.length} steps in full`}${final ? `; ${final} cannot be undone` : ""}`} className="mt-4">
              <Steps steps={actions.map((action) => ({ text: <RecordedText text={action.text} />, meta: timing(action) }))} />
            </Fold>
          )}
        </RecommendationPart>
        <div className="min-w-0 space-y-10">
          {conditions}
          <RecommendationPart title="What is not known">
            {open.length ? <Points items={open.slice(0, OPEN).map(point)} /> : <None>The analysis lists nothing here. That does not mean that everything is known.</None>}
            {open.length > OPEN && (
              <Fold label={`${open.length - OPEN} more`}>
                <Points items={open.slice(OPEN).map(point)} />
              </Fold>
            )}
          </RecommendationPart>
        </div>
      </div>
    </>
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
    ...(unmet.length ? [`The analysis contradicts itself: the verdict depends on “${unmet.map(names.condition).join("”, “")}”, which it does not assume itself.`] : []),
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
  told,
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
  /** The plain headline of the account, where the bundle has one. */
  told: { headline: string; lang: string } | null;
  onReset: () => void;
}) {
  const { verdict } = decision;
  const { resolver } = useBundle();
  const { unmet, unused, banner } = comparison;
  const reader = banner === "reader";
  const known = new Map(conditionsOf(decision).map((c) => [c.id, c]));
  const items = verdict.conditional_on.map((id): ConditionItem => {
    const condition = known.get(id);
    if (!condition) return { id, text: <Id>{id}</Id>, state: null };
    const on = isOn(id);
    return { id, text: <RecordedText text={splitLead(condition.label)[0]} />, state: on ? conditionState(condition, resolver.resolveRef) : "off", aside: on !== condition.default && <span className="label text-muted-foreground">Changed by you</span> };
  });
  const conditions = (
    <RecommendationPart title="It holds only if">
      <Conditions items={items} empty={`${capital(NO_LISTED_CONDITIONS)}.`} />
      <div className="mt-4 flex flex-wrap gap-2">{adjust}</div>
    </RecommendationPart>
  );
  const [first, second] = splitHeadline(told?.headline ?? names.option(verdict.chosen_option));
  return (
    <Panel as="section" origin="decision_recommendation" aria-labelledby="verdict" className="p-5 @2xl:p-9">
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
            <RecommendationPart title="Why this changed">
              {unmet.length ? (
                <>
                  <p>The recorded verdict depends on something that you no longer assume:</p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 marker:text-faint">
                    {unmet.map((id) => (
                      <li key={id}>
                        <RecordedText text={names.condition(id)} />
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>The conditions of the recorded verdict still hold, but with your changes the rules no longer favour its option.</p>
              )}
            </RecommendationPart>
            <RecommendationPart title="Rules that apply">
              {evaluation.applying.length ? <ApplyingRules evaluation={evaluation} names={names} /> : <None>None applies.</None>}
            </RecommendationPart>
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
            <div className="mt-2">{about}</div>
            <Body decision={decision} conditions={conditions} />
          </details>
        </div>
      ) : (
        <div key="recorded">
          <LayerMark origin="decision_recommendation" className="mb-4">
            Recommendation, written by a model after the run
          </LayerMark>
          <h2 id="verdict" tabIndex={-1} lang={told?.lang} className="type-display max-w-[22em] outline-none">
            {first}
            {second && <> <span className="dimmed block">{second}</span></>}
          </h2>
          <p data-verdict-lead className="type-lead measure mt-4 text-muted-foreground">
            {splitLead(verdict.statement)[0]}
          </p>
          <div className="mt-3 space-y-1">
            {about}
            {told && (
              <p className="type-note text-muted-foreground">
                On record as the option “{names.option(verdict.chosen_option)}” <Id className="ml-1 text-faint">{verdict.chosen_option}</Id>
              </p>
            )}
          </div>
          {notices(comparison, evaluation, verdict.chosen_option, names).map((text, i) => (
            <p key={i} className="measure type-note mt-3 border-l border-border-strong pl-3">
              {text}
            </p>
          ))}
          <Body decision={decision} conditions={conditions} />
        </div>
      )}
    </Panel>
  );
}
