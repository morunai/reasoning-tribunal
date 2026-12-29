/** The cells below the first screen. Three answer a question, three lead further down the page. */
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { href } from "@/app/router";
import { UnitStrip, type UnitGroup } from "@/components/shared/charts";
import { Cite } from "@/components/shared/citation";
import { Clamp, Statement } from "@/components/shared/clamp";
import { DiffLines, DiffText } from "@/components/shared/diff";
import { splitLead } from "@/components/shared/long-text";
import { Participant } from "@/components/shared/participant";
import { StatusGlyph } from "@/components/shared/status";
import { Panel } from "@/components/ui/panel";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { Bundle, Digest, TribunalRun } from "@/lib/bundle-types";
import { compact, duration, integer, plural } from "@/lib/format";
import { uncertainty, type ReviewChange } from "@/lib/narrative";
import { cn } from "@/lib/utils";
import { Disputed } from "../disputed";
import { countDisputes, disputeWords, kindOf, RESOLVED } from "../review/model";
import { costRows, costWords, disputeSummary, excerpt, supportGroups, supportSentence, type ChangePreview } from "./model";

interface Place {
  span: number;
  spanMd: number;
}

/** What the conclusion rests on: one sentence and what qualifies it. Under a line of its own, the kinds of findings: a count, no strength. */
export function SupportCell({ digest, run, className, ...place }: Place & { digest: Digest | null; run: TribunalRun | null; className?: string }) {
  return (
    <Panel {...place} title={<h2>What it rests on</h2>} origin={digest ? "post_hoc_analysis" : undefined} className={cn("flex flex-col", className)}>
      {digest ? (
        <>
          <Statement text={digest.support.statement} lang={digest.lang} after={<Cite refs={digest.support.refs} />} />
          <Disputed review={digest.support.review} />
        </>
      ) : (
        run && <p className="type-section">{supportSentence(run.findings)}</p>
      )}
      {run && run.findings.length > 0 && (
        <div data-kinds className="-mx-(--space-panel) mt-auto border-t border-border px-(--space-panel) pt-3.5 not-first:mt-4">
          <h3 className="type-note mb-2 text-muted-foreground">{run.findings.length === 1 ? "The one finding, by what it rests on" : `The ${run.findings.length} findings, by what they rest on`}</h3>
          <UnitStrip groups={supportGroups(run.findings)} height={20} className="[&>ul]:mt-2.5 [&>ul]:gap-x-3.5" />
        </div>
      )}
    </Panel>
  );
}

/** So many questions are named: retold ones are short, those of the run are not. */
const [QUESTIONS, RECORDED] = [4, 3];

export function UncertainCell({ digest, run, ...place }: Place & { digest: Digest | null; run: TribunalRun | null }) {
  const open = run && uncertainty(run);
  const told = digest?.uncertain.length ? digest.uncertain : null;
  const items = told ?? (open?.openQuestions ?? []).map((q) => ({ text: q.text, refs: [q.ref], review: null }));
  const shown = items.slice(0, told ? QUESTIONS : RECORDED);
  return (
    <Panel
      {...place}
      title={
        <>
          <h2>What is still uncertain?</h2>
          {items.length > shown.length && (
            <a href={href("reader", { part: "uncertainty" })} aria-label={`All ${items.length} open questions`} className="no-print flex items-center gap-1 text-primary underline-offset-4 hover:underline">
              All {items.length} <ArrowRight aria-hidden className="size-3.5" strokeWidth={1.75} />
            </a>
          )}
        </>
      }
      origin={told ? "post_hoc_analysis" : undefined}
    >
      <ul className="-mt-1 divide-y divide-border">
        {shown.map((item, i) => (
          <li key={i} className="flex gap-3 py-1.5">
            <StatusGlyph status="unresolved" className="mt-1 size-3.5 text-muted-foreground" />
            <div className="type-small min-w-0">
              {told ? (
                <p lang={digest!.lang}>
                  {splitLead(item.text)[0]}
                  <Cite refs={item.refs} />
                </p>
              ) : (
                <Clamp lines={2} after={<Cite refs={item.refs} />}>
                  {item.text}
                </Clamp>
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
        <Statement text={digest.why_it_matters.text} lang={digest.lang} lines={3} after={<Cite refs={digest.why_it_matters.refs} />} />
        <Disputed review={digest.why_it_matters.review} />
      </Panel>
    );
  }
  return (
    <Panel {...place} title={<h2>What would change the answer?</h2>}>
      <ul className="-mt-1 divide-y divide-border">
        {run!.change_conditions.slice(0, 2).map((text, i) => (
          <li key={i} className="type-small py-1.5">
            <Clamp lines={3} after={<Cite refs={[`CC${i + 1}`]} />}>
              {text}
            </Clamp>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

type Question = "support" | "uncertain" | "why";

/** On phones the three answers share one place, and a switch goes through them. Paper has all three. */
export function PhoneCells({ digest, run, uncertain, stakes }: { digest: Digest | null; run: TribunalRun | null; uncertain: boolean; stakes: boolean }) {
  const [shown, setShown] = useState<Question>("support");
  const segments: { value: Question; label: string }[] = [
    { value: "support", label: "Support" },
    ...(uncertain ? [{ value: "uncertain" as const, label: "Uncertain" }] : []),
    ...(stakes ? [{ value: "why" as const, label: digest ? "Why it matters" : "What would change it" }] : []),
  ];
  const place = { digest, run, span: 12, spanMd: 12 };
  const cell = (value: Question) => (value === shown ? undefined : "not-print:hidden");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      {segments.length > 1 && <SegmentedControl fill className="no-print" label="About the conclusion" value={shown} onChange={setShown} segments={segments} />}
      <div className={cell("support")}>
        <SupportCell {...place} />
      </div>
      {uncertain && (
        <div className={cell("uncertain")}>
          <UncertainCell {...place} />
        </div>
      )}
      {stakes && (
        <div className={cell("why")}>
          <StakesCell {...place} />
        </div>
      )}
    </div>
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

const lengthOf = (segments: readonly { text: string }[]) => segments.reduce((sum, { text }) => sum + text.length, 0);

export function ChangeCell({ preview, digest, run, ...place }: Place & { preview: ChangePreview; digest: Digest | null; run: TribunalRun }) {
  const { told, change, count } = preview;
  const part = change ? excerpt(change.diff.segments) : [];
  const [first, rest] = splitLead(change?.after.text ?? "");
  return (
    <Panel {...place} title={<h2>What changed after review</h2>} href={href("reader", { part: "changes" })} origin={told ? "post_hoc_analysis" : undefined} className="flex flex-col">
      <p lang={told ? digest!.lang : undefined} className="type-section mb-3.5">
        {told ? told.title : `${plural(count, "text")} ${count === 1 ? "was" : "were"} reworded`}
      </p>
      {told ? (
        <>
          <DiffLines before={told.plain_before} after={told.plain_after} lang={digest!.lang} />
          <Disputed review={told.review} />
        </>
      ) : (
        change && (
          <p className="type-small rounded-[10px] border border-border px-4 py-3 leading-[1.7]">
            {change.diff.inline ? <DiffText segments={part} /> : first}
            {/* The panel is one link to the whole change. */}
            {(change.diff.inline ? lengthOf(part) < lengthOf(change.diff.segments) : rest) && <span className="type-note ml-1.5 font-medium text-muted-foreground underline decoration-border-strong underline-offset-4">More</span>}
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

/** The first topic between the models that is not settled, and under it how all topics ended. Without an account, their challenges. */
export function DisputeCell({ digest, run, arm, ...place }: Place & { digest: Digest | null; run: TribunalRun; arm: string | null }) {
  const topics = digest?.disagreements ?? [];
  const between = topics.filter((d) => kindOf(d, run, arm) === "between");
  const topic = between.find((d) => d.resolved !== "yes") ?? between[0];
  const count = countDisputes(topics, run, arm);
  const challenges = disputeSummary(run);
  const words = topics.length ? disputeWords(count) : challenges.between ? `${plural(challenges.between, "challenge")} between them` : "Neither challenged the other";
  const groups: UnitGroup[] = topics.length
    ? [
        { name: "settled", fill: "solid", count: count.yes },
        { name: "settled in part", fill: "half", count: count.partly },
        { name: "still open", fill: "marked", count: count.no },
      ]
    : challenges.groups;
  return (
    <Panel {...place} title={<h2>Where the models disagreed</h2>} href={href("reader", { part: "disagreements" })} origin={topics.length ? "post_hoc_analysis" : undefined} className="flex flex-col">
      {topic ? (
        <>
          <p lang={digest!.lang} className="type-section">
            {topic.topic}
          </p>
          <p className="type-small mt-1 text-muted-foreground">{RESOLVED[topic.resolved]}</p>
          <Disputed review={topic.review} />
        </>
      ) : (
        <p className="type-section">{words}</p>
      )}
      <div className="mt-auto pt-5">
        {topic && <p className="type-note mb-2 text-muted-foreground">{words}</p>}
        <UnitStrip groups={groups} height={28} className="[&>ul]:mt-2.5" />
      </div>
    </Panel>
  );
}

/** Time and tokens of every way of asking. Two thin bars to a row, each measured against the longest of its kind. */
export function CostCell({ bundle, arm, linked, ...place }: Place & { bundle: Bundle; arm: string | null; linked: boolean }) {
  const rows = costRows(bundle);
  const own = rows.find((r) => r.arm === arm);
  const read = bundle.arms.find((a) => a.id === arm)?.input_tokens.sum ?? null;
  const most = (values: (number | null)[]) => Math.max(0, ...values.map((v) => v ?? 0));
  // Only finished runs are compared by length. What a stopped one used is said in words.
  const finished = rows.filter((r) => r.stopped === null);
  const [longest, largest] = [most(finished.map((r) => r.seconds)), most(finished.map((r) => r.tokens))];
  /** Short enough to compare, never so short that it no longer looks like a bar. */
  const width = (value: number | null, of: number) => (value && of ? { width: `${(value / of) * 100}%`, minWidth: 8 } : { width: 0 });
  return (
    <Panel {...place} title={<h2>What it took</h2>} href={linked ? href("reader", { part: "method" }) : undefined}>
      {own && own.seconds !== null && (
        <p className="type-section mb-3">
          {own.stopped !== null && "Stopped after "}
          {duration(own.seconds)}
          {own.tokens !== null && (
            <span className="type-small block font-normal tracking-normal text-muted-foreground">
              {integer(own.tokens)} tokens written{own.covers && ` ${own.covers}`}{read !== null && `, ${integer(read)} read`}
            </span>
          )}
        </p>
      )}
      <div className="type-note grid grid-cols-[auto_minmax(2.5rem,1fr)_auto_auto] items-center gap-x-3.5 tabular-nums">
        <div aria-hidden className="contents text-faint">
          <span className="col-span-2 pb-1" />
          <span className="flex items-center justify-end gap-1.5 pb-1">
            <span className="h-1.5 w-2.5 bg-chart" />
            Time
          </span>
          <span className="flex items-center justify-end gap-1.5 pb-1">
            <span className="h-1 w-2.5 bg-chart-soft" />
            Written
          </span>
        </div>
        <ul aria-label="Time and tokens written, for each way of asking" className="contents">
          {rows.map((row) => row.stopped !== null ? (
            <li key={row.arm} data-stopped className={cn("col-span-4 py-1", row.arm === arm ? "text-strong" : "text-muted-foreground")}>
              <span className="flex flex-wrap items-center gap-x-2.5">
                {row.name}
                <span className="border border-dashed border-control px-1.5 text-[11px] font-medium text-foreground">Stopped</span>
              </span>
              <span className="block text-muted-foreground [overflow-wrap:anywhere]">
                {row.stopped} {costWords(row)}.
              </span>
            </li>
          ) : (
            <li key={row.arm} className={cn("col-span-4 grid grid-cols-subgrid items-center py-1", row.arm === arm ? "font-medium text-strong" : "text-muted-foreground")}>
              <span className="min-w-0">{row.name}</span>
              <span aria-hidden className="grid gap-[3px]">
                <span className={cn("h-1.5", row.arm === arm ? "bar-marked" : "bg-chart")} style={width(row.seconds, longest)} />
                <span className="h-1 bg-chart-soft" style={width(row.tokens, largest)} />
              </span>
              <span aria-hidden className="text-right whitespace-nowrap text-foreground">
                {row.seconds === null ? "–" : duration(row.seconds)}
              </span>
              <span aria-hidden className="text-right text-foreground">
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
