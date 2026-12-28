/** The verdicts of several methods in a fixed order. It says where they agree and names no winner. */
import type { ReactNode } from "react";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { DisclosureSection } from "@/components/shared/disclosure";
import { splitLead } from "@/components/shared/long-text";
import { RefList } from "@/components/shared/ref-link";
import type { Decision, StudyArm, Verdict } from "@/lib/bundle-types";
import { METHOD, NO_LISTED_CONDITIONS } from "@/lib/labels";
import { Id, None, Reasons, UndoMark } from "./marks";
import { compareVerdicts, verdictColumns, type NamedVerdict } from "./model";
import type { Names } from "./verdict";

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
          {source === null ? "The analysis" : <span className="machine">{source}</span>} {arm?.label}
        </span>
        <span className="block text-[12px] font-normal text-muted-foreground">
          {source === null ? "the verdict above" : [arm && METHOD[arm.method], adopted && "shown above as the headline; how it was selected is in the author's note"].filter(Boolean).join("; ")}
        </span>
      </>
    );
  };
  type Row = [string, (verdict: Verdict) => ReactNode];
  const option: Row = [
    "Recommends",
    (v) => (
      <p className="font-semibold">
        <Id>{v.chosen_option}</Id> {names.option(v.chosen_option)}
      </p>
    ),
  ];
  const brief: Row[] = [
    option,
    ["First sentence of its statement", (v) => splitLead(v.statement)[0]],
    ["Holds only while", (v) => (v.conditional_on.length ? v.conditional_on.map((id) => <Id key={id} className="mr-2">{id}</Id>) : <None>{NO_LISTED_CONDITIONS}</None>)],
  ];
  const rows: Row[] = [
    option,
    ["Statement", (v) => <p className="whitespace-pre-line">{v.statement}</p>],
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
                  {action.by_when ?? "no date given"} <UndoMark reversible={action.reversible} className="ml-2" />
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
  const side = (label: string, parts: Row[]) =>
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
    <DisclosureSection id="methods" title="What each method recommends" hint={`${columns.length} verdicts, ${same ? "the same option" : `${choices.length} different options`}`} origin="decision_recommendation">
      <p className="measure type-note text-muted-foreground">
        The order is fixed and is not a ranking. Methods that agree can share the same mistake, so agreement is not confirmation.{" "}
        {bundle.decision_study && (
          <a className="text-primary underline underline-offset-2" href={href("benchmark", { tab: "study" })}>
            See the decision study
          </a>
        )}
      </p>
      {side("Verdicts by method", brief)}
      <details className="disclosure mt-4">
        <summary className="w-fit text-primary">Where they agree and differ, and each verdict in full</summary>
        <div className="mt-3 grid border border-border bg-panel @3xl:grid-cols-2">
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
        {side("Full verdicts by method", rows)}
      </details>
    </DisclosureSection>
  );
}
