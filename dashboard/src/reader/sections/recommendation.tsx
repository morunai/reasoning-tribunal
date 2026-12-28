/** Only where the bundle has a decision. The one panel with a double edge: a recommendation is no finding. */
import { href } from "@/app/router";
import { Cite } from "@/components/shared/citation";
import { LayerMark } from "@/components/shared/layer-mark";
import { splitHeadline, splitLead } from "@/components/shared/long-text";
import { Panel } from "@/components/ui/panel";
import type { NextAction } from "@/lib/bundle-types";
import { NO_LISTED_CONDITIONS } from "@/lib/labels";
import { conditionLabels } from "@/lib/selectors";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { capital, methodsLine, optionLabels, undoWord } from "../rest/model";
import { Disputed } from "../disputed";
import { Fold, Lines, Onward, Prose } from "../rest/parts";

const WHY = 3;
const STEPS = 5;
const TURNS = 3;

const Part = ({ title, children, className }: { title: string; children: ReactNode; className?: string }) => (
  <div className={cn("min-w-0", className)}>
    <h3 className="label mb-3 text-strong">{title}</h3>
    {children}
  </div>
);

/** Numbered, with a line from each to the next. */
function Steps({ steps, lang, start = 1 }: { steps: readonly { text: ReactNode; meta?: string }[]; lang?: string; start?: number }) {
  return (
    <ol lang={lang} start={start}>
      {steps.map(({ text, meta }, i) => (
        <li key={i} className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-4 pb-6 last:pb-0 not-last:before:absolute not-last:before:top-9 not-last:before:bottom-2 not-last:before:left-3.5 not-last:before:w-px not-last:before:bg-border-strong">
          <span aria-hidden className="machine grid size-7 place-items-center rounded-control border border-border-strong bg-raise text-[12.5px] text-strong">
            {start + i}
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-foreground">{text}</p>
            {meta && <p className="type-note mt-1 text-muted-foreground">{meta}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

const recorded = (actions: readonly NextAction[], whole: boolean) =>
  actions.map((action) => ({
    text: <Prose text={whole ? action.text : splitLead(action.text)[0]} />,
    meta: `${action.by_when ? `${capital(action.by_when)}. ` : ""}${undoWord(action)}.`,
  }));

export function Recommendation({ sources }: SectionProps) {
  const { bundle, digest } = useReader();
  const decision = bundle.analysis?.decision;
  if (!decision) return null;
  const { verdict } = decision;
  const told = sources[0] === "digest" ? digest!.recommendation : null;
  const lang = told ? digest!.lang : undefined;
  const [first, second] = splitHeadline(told?.headline ?? optionLabels(bundle).get(verdict.chosen_option) ?? splitLead(verdict.statement)[0]);
  const labels = conditionLabels(bundle);
  const conditions = told ? told.conditions : verdict.conditional_on.map((id) => labels.get(id) ?? id);
  const actions = verdict.next_actions;
  const final = actions.filter((a) => !a.reversible).length;
  const methods = methodsLine(decision, bundle.decision_study);
  const reasons = verdict.because;
  const turns = verdict.would_reverse_if;
  const line = (text: ReactNode, key: number) => (
    <li key={key} className="type-small py-2.5 text-muted-foreground">
      {text}
    </li>
  );
  return (
    <section id="recommendation" tabIndex={-1} aria-labelledby="recommendation-title" className="reader-section">
      <Panel origin="decision_recommendation" className="p-6 min-[700px]:p-10 min-[1100px]:p-12">
        <LayerMark origin="decision_recommendation" className="mb-4">
          Recommendation, written by a model after the run
        </LayerMark>
        <h2 id="recommendation-title" lang={lang} className="type-display max-w-[22em]">
          {first}
          {second && <span className="dimmed block">{second}</span>}
        </h2>

        {told && (
          <Part title="Why" className="mt-9">
            {/* The account cites its sources once for all of its reasons. */}
            <ul lang={lang} className="grid gap-x-14 border-t border-border min-[900px]:grid-cols-2 max-[899px]:divide-y max-[899px]:divide-border">
              {told.why.map((text, i) => (
                <li key={i} className="type-small py-3 text-foreground min-[900px]:border-b min-[900px]:border-border">
                  {text}
                  {i === told.why.length - 1 && <Cite refs={told.refs} max={5} />}
                </li>
              ))}
            </ul>
          </Part>
        )}
        <div className="type-lead measure mt-6 space-y-3 text-muted-foreground empty:hidden">
          {told
            ? null
            : reasons.slice(0, WHY).map(({ text, refs }, i) => (
                <p key={i}>
                  <Prose text={splitLead(text)[0]} refs={refs} />
                </p>
              ))}
        </div>
        <Disputed review={told?.review} />
        {!told && reasons.length > WHY && (
          <Fold label={`${reasons.length - WHY} more reasons`} className="mt-2">
            <Lines className="measure">{reasons.slice(WHY).map(({ text, refs }, i) => line(<Prose text={splitLead(text)[0]} refs={refs} />, i))}</Lines>
          </Fold>
        )}

        <div className="mt-10 grid gap-x-14 gap-y-10 min-[900px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Part title="What to do, in order">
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
          </Part>
          <div className="min-w-0 space-y-10">
            <Part title="It holds only if">
              <Lines lang={lang}>{conditions.length ? conditions.map((text, i) => line(told ? text : <Prose text={text} />, i)) : line(capital(NO_LISTED_CONDITIONS), 0)}</Lines>
            </Part>
            {turns.length > 0 && (
              <Part title="What would reverse it">
                <Lines>{turns.slice(0, TURNS).map(({ text, refs }, i) => line(<Prose text={splitLead(text)[0]} refs={refs} />, i))}</Lines>
                {turns.length > TURNS && (
                  <Fold label={`${turns.length - TURNS} more`}>
                    <Lines>{turns.slice(TURNS).map(({ text, refs }, i) => line(<Prose text={splitLead(text)[0]} refs={refs} />, i))}</Lines>
                  </Fold>
                )}
              </Part>
            )}
          </div>
        </div>

        <footer className="mt-10 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-t border-border pt-5">
          <p className="type-small text-muted-foreground">
            {methods ?? "One verdict is on record."}
            {bundle.decision_study?.assessment?.negative_result && " By its own rule, the study counts this as a negative result for the extra effort."}
          </p>
          <Onward href={href("research/decision-study", methods ? { tab: "study" } : {})}>{methods ? "Compare the methods in Research" : "Read the full verdict in Research"}</Onward>
        </footer>
      </Panel>
    </section>
  );
}
