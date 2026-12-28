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
import { METHOD, NO_LISTED_CONDITIONS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Id, None, Pip, Reasons } from "./marks";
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
  if (!ids.length) return <None>{NO_LISTED_CONDITIONS}</None>;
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
                <Id>{id}</Id> {names.condition(id)}
                <span className="label ml-2 text-muted-foreground">{isOn(id) ? "on" : "off"}</span>
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The parts of a verdict below its statement and its reasons. */
function VerdictBody({ verdict }: { verdict: Verdict }) {
  return (
    <>
      <Part title="Next actions">
        <Actions items={verdict.next_actions} />
      </Part>
      <Part title="Would reverse if" className="mt-7">
        <Reasons items={verdict.would_reverse_if} className="measure" />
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
  const list = ids.map((id) => `${id} “${names.condition(id)}”`).join(", ");
  const it = ids.length === 1 ? "it" : "them";
  return `You switched ${list}. No rule of the analysis uses ${it}, and the verdict does not list ${it} as a condition, so the rules cannot say whether the verdict still holds. Compare “Would reverse if”.`;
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
  source,
  onSource,
  onAdjust,
  onReset,
}: {
  decision: Decision;
  evaluation: Evaluation;
  comparison: Comparison;
  isOn: (id: string) => boolean;
  names: Names;
  /** Whose verdict it is, when it is that of one of several methods. */
  source: string | null;
  /** Goes to the author's note, which says how that one was selected. */
  onSource: () => void;
  onAdjust: () => void;
  onReset: () => void;
}) {
  const { verdict } = decision;
  const { unmet, unknown, unused, banner } = comparison;
  const reader = banner === "reader";
  const title = "text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-balance outline-none @3xl:text-[32px]";
  return (
    <section aria-labelledby="verdict" className={cn("chamfer border bg-panel", reader ? "border-primary" : "border-border-strong")}>
      {reader ? (
        <div key="reader" className="resolve p-5 @3xl:p-7">
          <p className="label mb-3 text-primary">{evaluation.favoured.length === 1 ? "Under your assumptions the rules favour" : "Under your assumptions"}</p>
          <h2 id="verdict" tabIndex={-1} className={title}>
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
          {unused.length > 0 && <p className="measure mt-3 border-l border-border-strong pl-3 text-[13px]">{unusedText(unused, names)}</p>}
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
            <Button size="sm" variant="secondary" onClick={onAdjust}>
              Change the assumptions
            </Button>
          </div>
          <details className="mt-6 border-t border-border pt-4">
            <summary className="w-fit">
              Recorded verdict: <strong className="font-semibold">{names.option(verdict.chosen_option)}</strong>
            </summary>
            <p className="measure mt-3 mb-6 text-[15px] leading-relaxed">{verdict.statement}</p>
            <Part title="Because" className="mb-7">
              <Reasons items={verdict.because} className="measure" />
            </Part>
            <VerdictBody verdict={verdict} />
          </details>
        </div>
      ) : (
        <div key="recorded" className="p-5 @3xl:p-7">
          <div className="grid gap-x-12 gap-y-7 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div>
              <p className="label mb-3 text-(--origin-decision_recommendation)">Verdict, a conditional recommendation: option <span className="normal-case">{verdict.chosen_option}</span></p>
              <h2 id="verdict" tabIndex={-1} className={title}>
                {names.option(verdict.chosen_option)}
              </h2>
              {source && (
                <p className="measure mt-2 text-[13px] text-muted-foreground">
                  This is the verdict of {source}.{" "}
                  {decision.note && (
                    <button type="button" className="text-primary underline underline-offset-2" onClick={onSource}>
                      How it was selected: see the author's note
                    </button>
                  )}
                </p>
              )}
              <LongText className="measure mt-4 text-[17px] leading-relaxed" text={verdict.statement} rest="The rest of the statement" />
              <Part title="Because" className="mt-7">
                <Reasons items={verdict.because} className="measure" />
              </Part>
            </div>
            <Part title="Holds only while">
              <Conditions ids={verdict.conditional_on} unknown={unknown} isOn={isOn} names={names} />
              <Button size="sm" variant="secondary" className="mt-4" onClick={onAdjust}>
                Change the assumptions
              </Button>
            </Part>
          </div>
          {notices(comparison, evaluation, verdict.chosen_option, names).map((text, i) => (
            <p key={i} className="measure mt-5 border-l border-border-strong pl-3 text-[13px]">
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

/** Rows that are always open: what each method chose, and what that depends on. */
const BRIEF = 2;

/** The verdicts of several methods in a fixed order. It says where they agree and names no winner. */
export function Methods({ decision, names }: { decision: Decision; names: Names }) {
  const { bundle, resolver } = useBundle();
  const wide = useMedia("(min-width: 900px)");
  const columns = verdictColumns(decision.verdict, decision.verdicts_by_source);
  if (columns.length < 2) return null;
  const arms = new Map<string, StudyArm>((bundle.decision_study?.arms ?? []).map((arm) => [arm.id, arm]));
  const short = (i: number) => columns[i]!.source ?? "the analysis";
  const who = (list: readonly number[]) => list.map(short).join(", ");
  const { choices, conditions, unlisted, refs } = compareVerdicts(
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
          {source === null ? "the verdict above" : [arm && METHOD[arm.method], adopted && "shown above as the headline; how it was selected is in the author's note"].filter(Boolean).join("; ")}
        </span>
      </>
    );
  };
  const rows: [string, (verdict: Verdict) => ReactNode][] = [
    [
      "Verdict",
      (v) => (
        <>
          <p className="text-[15px] leading-snug font-semibold">
            <Id>{v.chosen_option}</Id> {names.option(v.chosen_option)}
          </p>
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
              <li key={id}>
                <Id>{id}</Id> {names.condition(id)}
              </li>
            ))}
          </ul>
        ) : (
          <None>{NO_LISTED_CONDITIONS}</None>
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

  /** One column per method on wide screens, one article per method on narrow ones. */
  const side = (label: string, parts: typeof rows) =>
    wide ? (
      <div role="region" aria-label={label} tabIndex={0} className="mt-5 overflow-x-auto">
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
            {parts.map(([name, cell]) => (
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
          {parts.map(([name, cell]) => (
            <div key={name} className="mt-3">
              <h4 className="label mb-1 text-muted-foreground">{name}</h4>
              <div>{cell(column.verdict)}</div>
            </div>
          ))}
        </article>
      ))
    );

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
              {same && <li>All are recorded under the same option: {names.option(choices[0]!.option)}</li>}
              {conditions.all.map((id) => (
                <li key={id}>
                  {unlisted.length ? "All that list conditions depend on" : "All depend on"}: <Id>{id}</Id> {names.condition(id)}
                </li>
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
                    Only {who(by)} {by.length === 1 ? "is" : "are"} recorded under: <Id>{option}</Id> {names.option(option)}
                  </li>
                ))}
              {conditions.some.map(({ id, columns: by }) => (
                <li key={id}>
                  Only {who(by)} {by.length === 1 ? "lists" : "list"} the condition: <Id>{id}</Id> {names.condition(id)}
                </li>
              ))}
              {unlisted.length > 0 && (
                <li>
                  {who(unlisted)} {unlisted.length === 1 ? "lists" : "list"} no condition separately, so {columns.length - unlisted.length > 1 ? "only the others are compared by condition" : "the conditions cannot be compared here"}. Read the statements for what each depends on.
                </li>
              )}
              {same && !conditions.some.length && !unlisted.length && <li>Not in the option or the conditions. Compare the reasons below.</li>}
            </ul>
          </div>
        </div>
        {side("Verdicts by method", rows.slice(0, BRIEF))}
        <details className="mt-4">
          <summary className="w-fit text-primary">Reasons, reversal triggers and next actions of each method</summary>
          {side("Reasons and next actions by method", rows.slice(BRIEF))}
        </details>
      </OriginBlock>
    </Section>
  );
}
