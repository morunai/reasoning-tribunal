/** What was run, what it took, and what it cannot show. */
import { useState } from "react";
import { href } from "@/app/router";
import { BarSet } from "@/components/shared/charts";
import { Cite } from "@/components/shared/citation";
import { DisclosureSection } from "@/components/shared/disclosure";
import { LayerMark } from "@/components/shared/layer-mark";
import { Facts } from "@/components/shared/layout";
import { splitLead } from "@/components/shared/long-text";
import { Bento, Panel } from "@/components/ui/panel";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { duration, integer, plural, utc } from "@/lib/format";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { effortBars, effortOf, list, MEASURE, methodText, modelRows, wayNames, type Measure } from "../rest/model";
import { Disputed } from "../disputed";
import { Fold, Lines, Onward } from "../rest/parts";
import { ReaderSection, RETOLD } from "../section";

const LIMITS = 4;

export function Method(_: SectionProps) {
  const { bundle, digest, run, arm } = useReader();
  const [measure, setMeasure] = useState<Measure>("time");
  const names = wayNames(bundle.arms);
  const recorded = run?.limitations ?? [];
  const limits = digest ? digest.method.limits : recorded.slice(0, LIMITS).map((text) => splitLead(text)[0]);
  const limit = (text: string) => (
    <li key={text} className="type-small py-3 text-muted-foreground">
      {text}
    </li>
  );
  const analysis = bundle.analysis?.provenance;
  const lost = arm ? arm.rejected + arm.failed : 0;
  return (
    <ReaderSection
      id="method"
      origin={digest ? "post_hoc_analysis" : "experiment"}
      layer={digest ? RETOLD : undefined}
      aside="And what it cannot show."
      lead={
        <>
          <p lang={digest?.lang}>
            {digest ? digest.method.text : methodText(bundle, arm)}
            {digest && <Cite refs={digest.method.refs} />}
          </p>
          <Disputed review={digest?.method.review} />
        </>
      }
    >
      <Bento>
        <Panel span={limits.length ? 7 : 12} spanMd={12}>
          <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div>
              <h3 className="type-section">{bundle.arms.length > 1 ? `The same question, asked ${integer(bundle.arms.length)} ways` : "What it took"}</h3>
              {digest && <LayerMark origin="experiment" className="mt-1" />}
            </div>
            <SegmentedControl
              size="sm"
              label="What the bars show"
              value={measure}
              onChange={setMeasure}
              segments={(Object.keys(MEASURE) as Measure[]).map((value) => ({ value, label: MEASURE[value] }))}
            />
          </div>
          <BarSet label={`${MEASURE[measure]}, for each way of asking`} nameWidth="13rem" bars={effortBars(effortOf(bundle), names, measure, arm?.id ?? null)} />
          <p className="type-note mt-5 text-muted-foreground">
            {arm && bundle.arms.length > 1 && "The marked one is told on this page. "}A longer bar means more effort, not a better answer.
          </p>
        </Panel>
        {limits.length > 0 && (
          <Panel span={5} spanMd={12}>
            <h3 className="type-section mb-4">What to keep in mind</h3>
            <Lines lang={digest?.lang}>{limits.slice(0, LIMITS).map(limit)}</Lines>
            {limits.length > LIMITS && (
              <Fold label={`${limits.length - LIMITS} more`}>
                <Lines lang={digest?.lang}>{limits.slice(LIMITS).map(limit)}</Lines>
              </Fold>
            )}
          </Panel>
        )}
      </Bento>

      <div className="mt-8 border-b border-border">
        <DisclosureSection level={3} title="Models, calls and checks" hint={arm ? `${plural(arm.calls, "call")}, ${duration(arm.wall_seconds)}` : undefined}>
          {arm && run ? (
            <Facts
              items={[
                ...modelRows(arm),
                ["Rounds of review", integer(run.rounds)],
                ["Calls", `${integer(arm.calls)}${lost ? `; ${plural(lost, "reply", "replies")} rejected or lost on the way` : ""}`],
                ["Last check", `${plural(run.objections.length, "objection")} to the combined text${run.audit.repaired ? ", which was then corrected" : ""}. ${integer(run.objections.filter((o) => o.standing).length)} still on record`],
                ...(run.failures.length ? [["Lost for good", list(run.failures.map((f) => f.message))] as [string, string]] : []),
                ...(digest ? [["This account", `Written by ${digest.provenance.author_model}, ${utc(digest.provenance.written_utc)}`] as [string, string]] : []),
                ...(analysis ? [["Explanations and advice", `Written by ${analysis.author_model}, ${utc(analysis.written_utc)}`] as [string, string]] : []),
              ]}
            />
          ) : (
            <Facts items={bundle.arms.map((a) => [names.get(a.id)!, `${plural(a.calls, "call")}, ${a.wall_seconds === null ? "time not reported" : duration(a.wall_seconds)}`])} />
          )}
        </DisclosureSection>
        {recorded.length > 0 && (
          <DisclosureSection level={3} title="Every limit the run states" hint={`${integer(recorded.length)}, word for word`}>
            <Lines className="measure">
              {recorded.map(limit)}
            </Lines>
          </DisclosureSection>
        )}
      </div>
      <Onward href={href("research/benchmark")} className="mt-4">
        {bundle.arms.length > 1 ? "Compare what each way led to" : "See the measurements in Research"}
      </Onward>
    </ReaderSection>
  );
}
