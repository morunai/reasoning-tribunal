/** The verdict of the analysis, or what its rules say once the reader has changed what the verdict depends on. */
import type { ReactNode } from "react";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { Section } from "@/components/shared/layout";
import { LongText } from "@/components/shared/long-text";
import { OriginBlock } from "@/components/shared/origin";
import { RefList } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/knowns/button";
import type { Decision, NextAction, StudyArm, Verdict } from "@/lib/bundle-types";
import { METHOD } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { None, Pip, Reasons } from "./marks";
import { compareVerdicts, verdictColumns, type Comparison, type Evaluation, type NamedVerdict } from "./model";

export interface Names {
  option: (id: string) => string;
  condition: (id: string) => string;
}

function Part({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0", className)}>
      <h3 className="label mb-2.5 text-primary">{title}</h3>
      {children}
    </section>
  );
}

function Actions({ items }: { items: readonly NextAction[] }) {
  if (!items.length) return <None />;
  return (
    <ol className="divide-y divide-border border-y border-border">
      {items.map((action, i) => (
        <li key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-y-1.5 py-3 @3xl:grid-cols-[1.75rem_minmax(0,1fr)_13rem_9rem] @3xl:gap-x-5">
          <span aria-hidden className="font-mono text-[12px] leading-[1.75] text-primary">
            {i + 1}
          </span>
          <span className="measure">{action.text}</span>
          <span className="text-[13px] @max-3xl:col-start-2">
            <span className="label mr-2 text-muted-foreground">When</span>
            {action.by_when ?? <None>no date given</None>}
          </span>
          <span className="text-[13px] @max-3xl:col-start-2">{action.reversible ? "Can be undone" : <strong className="font-semibold">Cannot be undone</strong>}</span>
        </li>
      ))}
    </ol>
  );
}

/** Conditions with their present setting. */
function Conditions({ ids, unknown, isOn, names }: { ids: readonly string[]; unknown: readonly string[]; isOn: (id: string) => boolean; names: Names }) {
  if (!ids.length) return <None>The verdict names no condition.</None>;
  return (
    <ul className="space-y-1.5">
      {ids.map((id) => (
        <li key={id} className="flex items-baseline gap-2.5">
          {unknown.includes(id) ? (
            <span className="text-critical">
              <span className="font-mono text-[12px]">{id}</span> (the analysis does not define this condition)
            </span>
          ) : (
            <>
              <Pip on={isOn(id)} />
              <span>
                {names.condition(id)}
                <span className="label ml-2 text-muted-foreground">{isOn(id) ? "on" : "off"}</span>
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The parts of a verdict below its statement. */
function VerdictBody({ verdict }: { verdict: Verdict }) {
  return (
    <>
      <div className="grid gap-x-12 gap-y-7 @4xl:grid-cols-2">
        <Part title="Because">
          <Reasons items={verdict.because} />
        </Part>
        <Part title="Would reverse if">
          <Reasons items={verdict.would_reverse_if} />
        </Part>
      </div>
      <Part title="Next actions" className="mt-7">
        <Actions items={verdict.next_actions} />
      </Part>
      <Part title="The model's note on how sure it is" className="mt-7">
        <p className="measure">{verdict.confidence_note || <None />}</p>
      </Part>
    </>
  );
}

/** Rules that apply now, with their reason. */
export function ApplyingRules({ evaluation, names }: { evaluation: Evaluation; names: Names }) {
  return (
    <ul className="space-y-3">
      {evaluation.applying.map(({ rule, favours }) => (
        <li key={rule.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          <span className="font-mono text-[12px] leading-[1.75] text-primary">{rule.id}</span>
          <span>
            favours {favours.length ? <strong className="font-semibold">{favours.map(names.option).join(" or ")}</strong> : "no option that exists"}: {rule.rationale}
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

/** What does not fit in the recorded verdict, said without blaming the reader for it. */
function notices({ changed, unmet, rules }: Comparison, evaluation: Evaluation, chosen: string, names: Names): string[] {
  const others = evaluation.favoured.filter((f) => f.option.id !== chosen).map((f) => names.option(f.option.id));
  return [
    ...(unmet.length ? [`The analysis contradicts itself: the verdict depends on “${unmet.map(names.condition).join("”, “")}”, which its own starting assumptions leave off.`] : []),
    ...(rules === "none" ? ["None of the analysis' own rules applies under its starting assumptions. The verdict rests on its reasons alone."] : []),
    ...(rules === "others" ? [`Under its starting assumptions the analysis' own rules favour something else: ${others.join("; ")}.`] : []),
    ...(rules === "chosen_and_others" ? [`The rules that apply also favour: ${others.join("; ")}.`] : []),
    ...(changed.length ? ["You changed what is assumed. The verdict's conditions still hold, and the rules still favour its option."] : []),
  ];
}

export function VerdictPanel({
  decision,
  evaluation,
  comparison,
  isOn,
  names,
  onAdjust,
  onReset,
}: {
  decision: Decision;
  evaluation: Evaluation;
  comparison: Comparison;
  isOn: (id: string) => boolean;
  names: Names;
  onAdjust: () => void;
  onReset: () => void;
}) {
  const { verdict } = decision;
  const { unmet, unknown, banner } = comparison;
  const reader = banner === "reader";
  const title = "text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-balance @3xl:text-[32px]";
  return (
    <section aria-labelledby="verdict" className={cn("chamfer border bg-panel", reader ? "border-primary" : "border-border-strong")}>
      {reader ? (
        <div key="reader" className="resolve p-5 @3xl:p-7">
          <p className="label mb-3 text-primary">{evaluation.favoured.length === 1 ? "Under your assumptions the rules favour" : "Under your assumptions"}</p>
          <h2 id="verdict" className={title}>
            {headline(evaluation, names)}
          </h2>
          {evaluation.favoured.length > 1 && (
            <ul className="mt-3 space-y-1 text-[17px]">
              {evaluation.favoured.map(({ option, rules }) => (
                <li key={option.id}>
                  {option.label} <span className="font-mono text-[12px] text-muted-foreground">{rules.join(", ")}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="measure mt-3 text-[15px] leading-relaxed">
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
          <div className="mt-6 grid gap-x-12 gap-y-7 @4xl:grid-cols-2">
            <Part title="Why this changed">
              {unmet.length ? (
                <>
                  <p>The recorded verdict depends on something that is now off:</p>
                  <ul className="mt-2 space-y-1.5">
                    {unmet.map((id) => (
                      <li key={id} className="flex items-baseline gap-2.5">
                        <Pip on={false} />
                        {names.condition(id)}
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
            <Button size="sm" variant="secondary" onClick={onAdjust}>
              Change the assumptions
            </Button>
          </div>
          <details className="mt-6 border-t border-border pt-4">
            <summary className="w-fit">
              Recorded verdict: <strong className="font-semibold">{names.option(verdict.chosen_option)}</strong>
            </summary>
            <p className="measure mt-3 mb-6 text-[15px] leading-relaxed">{verdict.statement}</p>
            <VerdictBody verdict={verdict} />
          </details>
        </div>
      ) : (
        <div key="recorded" className="p-5 @3xl:p-7">
          <div className="grid gap-x-12 gap-y-7 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div>
              <p className="label mb-3 text-(--origin-decision_recommendation)">Verdict, a conditional recommendation</p>
              <h2 id="verdict" className={title}>
                {names.option(verdict.chosen_option)}
              </h2>
              <p className="measure mt-4 text-[17px] leading-relaxed">{verdict.statement}</p>
            </div>
            <Part title="Holds only while">
              <Conditions ids={verdict.conditional_on} unknown={unknown} isOn={isOn} names={names} />
              <Button size="sm" variant="secondary" className="mt-4" onClick={onAdjust}>
                Change the assumptions
              </Button>
            </Part>
          </div>
          {notices(comparison, evaluation, verdict.chosen_option, names).map((text) => (
            <p key={text} className="measure mt-5 border-l border-border-strong pl-3 text-[13px]">
              {text}
            </p>
          ))}
          <div className="mt-7 border-t border-border pt-6">
            <VerdictBody verdict={verdict} />
          </div>
        </div>
      )}
    </section>
  );
}

/** The verdicts of several methods in a fixed order. It says where they agree and names no winner. */
export function Methods({ decision, names }: { decision: Decision; names: Names }) {
  const { bundle, resolver } = useBundle();
  const wide = useMedia("(min-width: 900px)");
  const columns = verdictColumns(decision.verdict, decision.verdicts_by_source);
  if (columns.length < 2) return null;
  const arms = new Map<string, StudyArm>((bundle.decision_study?.arms ?? []).map((arm) => [arm.id, arm]));
  const short = (i: number) => columns[i]!.source ?? "the analysis";
  const who = (list: readonly number[]) => list.map(short).join(", ");
  const { choices, conditions, refs } = compareVerdicts(
    columns.map((c) => c.verdict),
    (ref) => resolver.resolveRef(ref)?.id ?? ref,
  );
  const same = choices.length === 1;

  const heading = ({ source, adopted }: NamedVerdict) => {
    const arm = source === null ? undefined : arms.get(source);
    return (
      <>
        <span className="block font-semibold">
          {source === null ? "The analysis" : <span className="font-mono text-[13px]">{source}</span>} {arm?.label}
        </span>
        <span className="block text-[12px] font-normal text-muted-foreground">
          {source === null ? "the verdict above" : [arm && METHOD[arm.method], adopted && "recorded as the verdict above"].filter(Boolean).join("; ")}
        </span>
      </>
    );
  };
  const rows: [string, (verdict: Verdict) => ReactNode][] = [
    [
      "Recommends",
      (v) => (
        <>
          <p className="text-[15px] leading-snug font-semibold">{names.option(v.chosen_option)}</p>
          <LongText className="mt-1.5" text={v.statement} rest="The rest of the statement" />
        </>
      ),
    ],
    [
      "Holds only while",
      (v) =>
        v.conditional_on.length ? (
          <ul className="space-y-1">
            {v.conditional_on.map((id) => (
              <li key={id}>{names.condition(id)}</li>
            ))}
          </ul>
        ) : (
          <None />
        ),
    ],
    ["Because", (v) => <Reasons items={v.because} />],
    ["Would reverse if", (v) => <Reasons items={v.would_reverse_if} />],
    [
      "Next actions",
      (v) =>
        v.next_actions.length ? (
          <ol className="list-decimal space-y-1.5 pl-4">
            {v.next_actions.map((action, i) => (
              <li key={i}>
                {action.text}
                <span className="block text-[12px] text-muted-foreground">
                  {action.by_when ?? "no date given"}; {action.reversible ? "can be undone" : "cannot be undone"}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <None />
        ),
    ],
    ["Own note on how sure", (v) => v.confidence_note || <None />],
  ];

  return (
    <Section
      title="What each method recommends"
      lead="The order is fixed and is not a ranking. Methods that agree can share the same mistake, so agreement is not confirmation."
      actions={
        bundle.decision_study && (
          <a className="text-[13px] text-primary underline underline-offset-2" href={href("benchmark", { tab: "study" })}>
            See the decision study
          </a>
        )
      }
    >
      <OriginBlock origin="decision_recommendation">
        <div className="grid border border-border bg-panel @3xl:grid-cols-2">
          <div className="p-4">
            <h3 className="label mb-2 text-primary">Where they agree</h3>
            <ul className="space-y-2">
              {same && <li>All recommend: {names.option(choices[0]!.option)}</li>}
              {conditions.all.map((id) => (
                <li key={id}>All depend on: {names.condition(id)}</li>
              ))}
              {refs.all.length > 0 && (
                <li>
                  All name among their reasons: <RefList refs={refs.all} />
                </li>
              )}
              {!same && !conditions.all.length && !refs.all.length && <li>On no option, condition or reference.</li>}
            </ul>
          </div>
          <div className="border-border p-4 @max-3xl:border-t @3xl:border-l">
            <h3 className="label mb-2 text-primary">Where they differ</h3>
            <ul className="space-y-2">
              {!same &&
                choices.map(({ option, columns: by }) => (
                  <li key={option}>
                    Only {who(by)} {by.length === 1 ? "recommends" : "recommend"}: {names.option(option)}
                  </li>
                ))}
              {conditions.some.map(({ id, columns: by }) => (
                <li key={id}>
                  Only {who(by)} {by.length === 1 ? "depends on" : "depend on"}: {names.condition(id)}
                </li>
              ))}
              {same && !conditions.some.length && <li>Not in the option or the conditions. Compare the reasons below.</li>}
            </ul>
          </div>
        </div>
        {wide ? (
          <div role="region" aria-label="Verdicts by method" tabIndex={0} className="mt-5 overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-[13px]" style={{ minWidth: `${8 + columns.length * 16}rem` }}>
              <thead>
                <tr className="border-b border-border-strong">
                  <th scope="col" className="w-32 py-2">
                    <span className="sr-only">Part of the verdict</span>
                  </th>
                  {columns.map((column, i) => (
                    <th key={i} scope="col" className="py-2 pr-6 text-left align-top">
                      {heading(column)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([name, cell]) => (
                  <tr key={name} className="border-b border-border">
                    <th scope="row" className="label py-3 pr-4 text-left align-top text-muted-foreground">
                      {name}
                    </th>
                    {columns.map(({ verdict }, i) => (
                      <td key={i} className="py-3 pr-6 align-top leading-relaxed">
                        {cell(verdict)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          columns.map((column, i) => (
            <article key={i} className="mt-5 border-t border-border-strong pt-3">
              <h3>{heading(column)}</h3>
              {rows.map(([name, cell]) => (
                <div key={name} className="mt-3">
                  <h4 className="label mb-1 text-muted-foreground">{name}</h4>
                  <div>{cell(column.verdict)}</div>
                </div>
              ))}
            </article>
          ))
        )}
      </OriginBlock>
    </Section>
  );
}
