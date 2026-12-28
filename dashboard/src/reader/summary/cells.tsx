/** The cells below the first screen. Three answer a question, three lead further down the page. */
import { ArrowRight } from "lucide-react";
import { href } from "@/app/router";
import { UnitStrip } from "@/components/shared/charts";
import { Cite } from "@/components/shared/citation";
import { DiffLines, DiffText } from "@/components/shared/diff";
import { splitLead } from "@/components/shared/long-text";
import { Participant } from "@/components/shared/participant";
import { StatusGlyph } from "@/components/shared/status";
import { Panel } from "@/components/ui/panel";
import type { Bundle, Digest, TribunalRun } from "@/lib/bundle-types";
import { compact, duration, integer, plural } from "@/lib/format";
import { uncertainty, type ReviewChange } from "@/lib/narrative";
import { cn } from "@/lib/utils";
import { statementType, Told } from "../told";
import { Disputed } from "../disputed";
import { challengeGroups, clock, costRows, costWords, excerpt, supportGroups, supportSentence, type ChangePreview } from "./model";

interface Place {
  span: number;
  spanMd: number;
}

const SUPPORT = 120;

/** In the words of the digest, or as a plain count. On phones the hero shows it, so that it is seen without scrolling. */
export function SupportLine({ digest, run, type: typeClass, className }: { digest: Digest | null; run: TribunalRun | null; type?: string; className?: string }) {
  if (digest) {
    return (
      <div className={className}>
        <Told text={digest.support.statement} refs={digest.support.refs} lang={digest.lang} limit={SUPPORT} className={typeClass ?? statementType(digest.support.statement, SUPPORT)} />
        <Disputed review={digest.support.review} />
      </div>
    );
  }
  return run && <p className={cn(typeClass ?? "type-section", className)}>{supportSentence(run.findings)}</p>;
}

export function SupportCell({ digest, run, ...place }: Place & { digest: Digest | null; run: TribunalRun | null }) {
  return (
    <Panel {...place} title={<h2>How strong is the support?</h2>} origin={digest ? "post_hoc_analysis" : undefined} className="flex flex-col">
      <SupportLine digest={digest} run={run} className="mb-4 max-sm:hidden" />
      {run && run.findings.length > 0 && (
        <div className="mt-auto">
          <p className="type-note mb-2.5 text-muted-foreground">{run.findings.length === 1 ? "The one finding, by what it rests on" : `The ${run.findings.length} findings, by what they rest on`}</p>
          <UnitStrip groups={supportGroups(run.findings)} />
        </div>
      )}
    </Panel>
  );
}

const QUESTIONS = 3;

export function UncertainCell({ digest, run, ...place }: Place & { digest: Digest | null; run: TribunalRun | null }) {
  const open = run && uncertainty(run);
  const told = digest?.uncertain.length ? digest.uncertain : null;
  const items = told ?? (open?.openQuestions ?? []).map((q) => ({ text: q.text, who_could_answer: null, refs: [q.ref], review: null }));
  const shown = items.slice(0, QUESTIONS);
  return (
    <Panel
      {...place}
      title={
        <>
          <h2>What is still uncertain?</h2>
          {items.length > shown.length && (
            <a href={href("reader", { part: "uncertainty" })} aria-label={`All ${items.length} open questions`} className="flex items-center gap-1 text-primary underline-offset-4 hover:underline">
              All {items.length} <ArrowRight aria-hidden className="size-3.5" strokeWidth={1.75} />
            </a>
          )}
        </>
      }
      origin={told ? "post_hoc_analysis" : undefined}
    >
      <ul className="-mt-1 divide-y divide-border">
        {shown.map((item, i) => (
          <li key={i} className="flex gap-3 py-2">
            <StatusGlyph status="unresolved" className="mt-1 size-3.5 text-muted-foreground" />
            <div className="type-small min-w-0">
              <p lang={told ? digest!.lang : undefined}>
                {told ? splitLead(item.text)[0] : item.text}
                <Cite refs={item.refs} max={2} />
              </p>
              {item.who_could_answer && (
                <p className="type-note text-muted-foreground">
                  Could answer: <span lang={digest!.lang}>{item.who_could_answer}</span>
                </p>
              )}
              <Disputed review={item.review} />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Why it matters, or what would change the answer when nobody has said why it matters. */
export function StakesCell({ digest, run, ...place }: Place & { digest: Digest | null; run: TribunalRun | null }) {
  if (digest) {
    return (
      <Panel {...place} title={<h2>Why does it matter?</h2>} origin="post_hoc_analysis">
        <Told text={digest.why_it_matters.text} refs={digest.why_it_matters.refs} lang={digest.lang} limit={120} className={statementType(digest.why_it_matters.text, 120)} />
        <Disputed review={digest.why_it_matters.review} />
      </Panel>
    );
  }
  return (
    <Panel {...place} title={<h2>What would change the answer?</h2>}>
      <ul className="-mt-1 divide-y divide-border">
        {run!.change_conditions.slice(0, 2).map((text, i) => (
          <li key={i} className="type-small py-2.5">
            {splitLead(text)[0]}
            <Cite refs={[`CC${i + 1}`]} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Who objected and who rewrote. Nothing where the record links the change to no objection. */
function Who({ change, first }: { change: ReviewChange; first: string | undefined }) {
  const motive = change.motives.find((m) => !m.own) ?? change.motives[0];
  const by = change.by.kind === "participant" ? change.by.id : "synthesizer";
  if (motive?.own) {
    return (
      <Participant id={by} first={by === first}>
        challenged itself and rewrote it
      </Participant>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      {motive && (
        <>
          <Participant id={motive.raisedBy} first={motive.raisedBy === first}>
            objected
          </Participant>
          <ArrowRight aria-hidden className="size-3.5 text-faint" strokeWidth={1.75} />
        </>
      )}
      <Participant id={by} first={by === first}>
        rewrote it
      </Participant>
    </span>
  );
}

export function ChangeCell({ preview, digest, run, ...place }: Place & { preview: ChangePreview; digest: Digest | null; run: TribunalRun }) {
  const { told, change, count } = preview;
  return (
    <Panel {...place} title={<h2>What changed after review</h2>} href={href("reader", { part: "changes" })} origin={told ? "post_hoc_analysis" : undefined} className="flex flex-col">
      <p lang={told ? digest!.lang : undefined} className="type-section mb-3.5">
        {told ? told.title : `${plural(count, "text")} had to be reworded`}
      </p>
      {told ? (
        <DiffLines before={told.plain_before} after={told.plain_after} lang={digest!.lang} />
      ) : (
        change && (
          <p className="type-small rounded-[10px] border border-border px-4 py-3 leading-[1.7]">
            {change.diff.inline ? <DiffText segments={excerpt(change.diff.segments)} /> : splitLead(change.after.text)[0]}
          </p>
        )
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-4">
        {change && <Who change={change} first={run.participants[0]?.id} />}
        {told && count > 0 && <span className="type-note text-muted-foreground">{plural(count, "rewrite")} in all</span>}
      </div>
    </Panel>
  );
}

export function DisputeCell({ run, ...place }: Place & { run: TribunalRun }) {
  const count = run.challenges.length;
  return (
    <Panel {...place} title={<h2>Where the models disagreed</h2>} href={href("reader", { part: "disagreements" })}>
      <p className="type-section mb-3.5">{plural(count, "challenge")} on record</p>
      <UnitStrip groups={challengeGroups(run)} height={64} className="[&_ul]:mt-5 [&_ul]:grid [&_ul]:gap-y-1.5" />
    </Panel>
  );
}

/** Time and tokens of every way of asking. Two thin bars to a row, each measured against the longest of its kind. */
export function CostCell({ bundle, arm, linked, ...place }: Place & { bundle: Bundle; arm: string | null; linked: boolean }) {
  const rows = costRows(bundle);
  const own = rows.find((r) => r.arm === arm);
  const most = (values: (number | null)[]) => Math.max(0, ...values.map((v) => v ?? 0));
  const [longest, largest] = [most(rows.map((r) => r.seconds)), most(rows.map((r) => r.tokens))];
  const width = (value: number | null, of: number) => ({ width: `${value && of ? (value / of) * 100 : 0}%` });
  return (
    <Panel {...place} title={<h2>What it cost</h2>} href={linked ? href("reader", { part: "method" }) : undefined}>
      {own && own.seconds !== null && (
        <p className="type-section mb-3.5">
          {duration(own.seconds)}
          {own.tokens !== null && <span className="type-small block font-normal tracking-normal text-muted-foreground">and {integer(own.tokens)} tokens written</span>}
        </p>
      )}
      <div className="type-note grid grid-cols-[auto_minmax(2.5rem,1fr)_auto_auto] items-center gap-x-3.5">
        <div aria-hidden className="contents text-faint">
          <span className="col-span-2 pb-1.5" />
          <span className="flex items-center justify-end gap-1.5 pb-1.5">
            <span className="h-1 w-2.5 rounded-full bg-chart" />
            Time
          </span>
          <span className="flex items-center justify-end gap-1.5 pb-1.5">
            <span className="h-1 w-2.5 rounded-full bg-chart-soft" />
            Tokens
          </span>
        </div>
        <ul aria-label="Time and tokens of each way of asking" className="contents">
          {rows.map((row) => (
            <li key={row.arm} className={cn("col-span-4 grid grid-cols-subgrid items-center py-1", row.arm === arm ? "font-medium text-strong" : "text-muted-foreground")}>
              <span className="min-w-0">{row.name}</span>
              <span aria-hidden className="grid gap-[3px]">
                <span className={cn("h-1.5 rounded-r-[3px]", row.arm === arm ? "bg-strong" : "bg-chart")} style={width(row.seconds, longest)} />
                <span className="h-1 rounded-r-[3px] bg-chart-soft" style={width(row.tokens, largest)} />
              </span>
              <span aria-hidden className="num text-foreground">
                {row.seconds === null ? "–" : clock(row.seconds)}
              </span>
              <span aria-hidden className="num text-foreground">
                {row.tokens === null ? "–" : compact(row.tokens)}
              </span>
              <span className="sr-only">: {costWords(row)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
