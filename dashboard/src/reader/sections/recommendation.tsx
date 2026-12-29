/** Only where the bundle has a decision. What to do and under which conditions come first, the reasons after them. The one panel with a double edge: a recommendation is no finding. */
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { Cite } from "@/components/shared/citation";
import { LayerMark } from "@/components/shared/layer-mark";
import { splitHeadline, splitLead } from "@/components/shared/long-text";
import { Conditions, RecommendationPart, Steps } from "@/components/shared/recommendation";
import { Panel } from "@/components/ui/panel";
import type { NextAction } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { NO_LISTED_CONDITIONS } from "@/lib/labels";
import { conditionState } from "@/lib/selectors";
import type { ReactNode } from "react";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { capital, methodsLine, optionLabels, undoWord } from "../rest/model";
import { CheckNote, Disputed } from "../disputed";
import { Fold, Lines, Onward, Prose } from "../rest/parts";

/** So many reasons stand open under the advice; the others open in place. */
const WHY = 2;
const STEPS = 5;
const TURNS = 3;

const recorded = (actions: readonly NextAction[], whole: boolean) =>
  actions.map((action) => ({
    text: <Prose text={whole ? action.text : splitLead(action.text)[0]} />,
    meta: `${action.by_when ? `${capital(action.by_when)}. ` : ""}${undoWord(action)}.`,
  }));

export function Recommendation({ sources }: SectionProps) {
  const { bundle, digest, sections } = useReader();
  const { resolver } = useBundle();
  const decision = bundle.analysis?.decision;
  if (!decision) return null;
  const { verdict } = decision;
  const told = sources[0] === "digest" ? digest!.recommendation : null;
  const lang = told ? digest!.lang : undefined;
  const [first, second] = splitHeadline(told?.headline ?? optionLabels(bundle).get(verdict.chosen_option) ?? splitLead(verdict.statement)[0]);
  const open = sections.some((s) => s.id === "uncertainty") ? href("reader", { part: "uncertainty" }) : undefined;
  // The recorded ones, because only they have a state on record. How the account words them opens under them.
  const known = new Map([...decision.assumptions, ...decision.preferences].map((c) => [c.id, c]));
  const conditions = verdict.conditional_on.map((id) => {
    const condition = known.get(id);
    const state = condition ? conditionState(condition, resolver.resolveRef) : null;
    return { id, text: condition ? <Prose text={splitLead(condition.label)[0]} /> : id, state, href: state === "not_established" ? open : undefined };
  });
  const actions = verdict.next_actions;
  const final = actions.filter((a) => !a.reversible).length;
  const methods = methodsLine(decision, bundle.decision_study);
  const why: ReactNode[] = told ? told.why : verdict.because.map(({ text, refs }, i) => <Prose key={i} text={splitLead(text)[0]} refs={refs} />);
  const turns = verdict.would_reverse_if;
  const line = (text: ReactNode, key: number) => (
    <li key={key} className="type-small py-2.5 text-muted-foreground">
      {text}
    </li>
  );
  const list = (reasons: readonly ReactNode[]) => (
    <ul lang={lang} className="grid gap-x-14 min-[900px]:grid-cols-2 max-[899px]:divide-y max-[899px]:divide-border">
      {reasons.map((reason, i) => (
        <li key={i} className="type-small py-3 text-foreground">
          {reason}
        </li>
      ))}
    </ul>
  );
  return (
    <section id="recommendation" tabIndex={-1} aria-labelledby="recommendation-title" className="reader-section">
      <Panel origin="decision_recommendation" className="p-6 min-[700px]:p-10 min-[1100px]:p-12">
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
          <LayerMark origin="decision_recommendation">Recommendation, written by a model after the run</LayerMark>
          {told && <CheckNote review={told.review} />}
        </div>
        <h2 id="recommendation-title" lang={lang} className="type-display max-w-[22em]">
          {first}
          {second && <> <span className="dimmed block">{second}</span></>}
        </h2>

        <Disputed review={told?.review} />

        <div className="mt-10 grid gap-x-14 gap-y-10 min-[900px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <RecommendationPart title="What to do, in order">
            {told ? <Steps lang={lang} steps={told.next_steps.map((text) => ({ text }))} /> : <Steps steps={recorded(actions.slice(0, STEPS), false)} />}
            {!told && actions.length > STEPS && (
              <Fold label={`${actions.length - STEPS} more steps`} className="mt-3">
                <Steps start={STEPS + 1} steps={recorded(actions.slice(STEPS), false)} />
              </Fold>
            )}
            {/* The account words the steps anew and need not have one for each, so the dates stay with the recorded ones. */}
            {told && actions.length > 0 && (
              <Fold label={`By when, and what can be undone${final ? ` (${final} of ${actions.length} cannot)` : ""}`} className="mt-5">
                <p className="type-note mb-4 text-muted-foreground">The steps as the recommendation itself words them.</p>
                <Steps steps={recorded(actions, true)} />
              </Fold>
            )}
          </RecommendationPart>
          <div className="min-w-0 space-y-10">
            <RecommendationPart title="It holds only if">
              <Conditions items={conditions} empty={`${capital(NO_LISTED_CONDITIONS)}.`} />
              {told && told.conditions.length > 0 && (
                <Fold label="In the words of the account">
                  <Lines lang={lang}>{told.conditions.map(line)}</Lines>
                </Fold>
              )}
            </RecommendationPart>
            {turns.length > 0 && (
              <RecommendationPart title="What would reverse it">
                <Lines>{turns.slice(0, TURNS).map(({ text, refs }, i) => line(<Prose text={splitLead(text)[0]} refs={refs} />, i))}</Lines>
                {turns.length > TURNS && (
                  <Fold label={`${turns.length - TURNS} more`}>
                    <Lines>{turns.slice(TURNS).map(({ text, refs }, i) => line(<Prose text={splitLead(text)[0]} refs={refs} />, i))}</Lines>
                  </Fold>
                )}
              </RecommendationPart>
            )}
          </div>
        </div>

        {why.length > 0 && (
          <RecommendationPart title="Why" className="mt-12 border-t border-border pt-8">
            {list(why.slice(0, WHY))}
            {why.length > WHY && (
              <Fold label={plural(why.length - WHY, "more reason")} className="mt-1">
                {list(why.slice(WHY))}
              </Fold>
            )}
            {told && told.refs.length > 0 && (
              // The account cites its sources once for all of its reasons.
              <p className="type-note mt-3 text-muted-foreground">
                Sources of all these reasons
                <Cite refs={told.refs} />
              </p>
            )}
          </RecommendationPart>
        )}

        <footer className="mt-10 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-t border-border pt-5">
          <p className="type-small text-muted-foreground">
            {methods ?? "One verdict is on record."}
          </p>
          <Onward href={href("research/decision-study", methods ? { tab: "study" } : {})}>{methods ? "Compare the methods in Research" : "Read the full verdict in Research"}</Onward>
        </footer>
      </Panel>
    </section>
  );
}
