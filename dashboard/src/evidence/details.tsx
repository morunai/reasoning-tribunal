/**
 * What the evidence panel shows for each kind of object: the claim, what it rests on in words, the exact quotations, and
 * then what became of it in parts that open on demand. Identifiers come last.
 */
import type { ReactNode } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { DisclosureSection } from "@/components/shared/disclosure";
import { Facts } from "@/components/shared/layout";
import { LongText, splitLead } from "@/components/shared/long-text";
import { ClassWord } from "@/components/shared/layer-mark";
import { participantName } from "@/components/shared/participant";
import { lineText, Passage, QuoteList } from "@/components/shared/quote";
import { RefLink, RefList } from "@/components/shared/ref-link";
import { ReviewMark } from "@/components/shared/review-mark";
import { StatusWord } from "@/components/shared/status";
import type { Challenge, Change, ChangeValue, Finding, Floor, Hypothesis, Objection, Quote, Ref, ReviewedLink } from "@/lib/bundle-types";
import { NONE, plural, sentTime } from "@/lib/format";
import {
  AUDIT_ISSUE,
  CONCESSION,
  CONFLICT_NOTE,
  FLOOR,
  ISSUE,
  LEDGER,
  OBJECTION_OUTCOME,
  OUTCOME,
  REPLY,
  SEVERITY,
  SOURCE_KIND,
  STATUS,
} from "@/lib/labels";
import type { Resolved, RunObject } from "@/lib/resolver";
import { findingStatus, tallyLinks, tallyText } from "@/lib/selectors";
import { cn } from "@/lib/utils";
import { challengesOf, changesBeneath, changesInReply, historyOf, objectionsOf, standingText } from "./dossier";

type Fact = [name: string, value: ReactNode];

const Part = ({ title, hint, open = false, children }: { title: string; hint?: ReactNode; open?: boolean; children: ReactNode }) => (
  <DisclosureSection level={3} title={title} hint={hint} defaultOpen={open}>
    {children}
  </DisclosureSection>
);

const Note = ({ children }: { children: ReactNode }) => <p className="type-note measure text-muted-foreground">{children}</p>;

/** The words as they were recorded, whole. */
const Wording = ({ children }: { children: ReactNode }) => <p className="type-small measure whitespace-pre-line">{children}</p>;

const standing = (challenge: Challenge) =>
  !challenge.standing ? "no" : challenge.outcome === "answered_by_revision" ? "yes: nobody checked the new wording" : "yes";

/** Outcome and standing are two facts: a challenge can be answered by a revision and still stand. */
export function ChallengeOutcomeText({ challenge }: { challenge: Challenge }) {
  return (
    <>
      {OUTCOME[challenge.outcome].label}
      {challenge.outcome === "answered_by_revision" && challenge.standing
        ? ". It still stands: nobody checked whether the new wording meets the point."
        : challenge.standing
          ? ". It still stands."
          : ". It no longer stands."}
    </>
  );
}

function floorText(floor: Floor | null, source: Ref | null) {
  if (!floor) return NONE;
  return (
    <>
      {FLOOR[floor]} {source && <RefLink to={source} />}
    </>
  );
}

const numbers = (found: string[]): [string, ReactNode][] => (found.length ? [["Numbers not in the input", found.join(", ")]] : []);

const Standing = ({ yes }: { yes: boolean }) => (yes ? <StatusWord status="contested">Still stands</StatusWord> : <span className="label text-muted-foreground">No longer stands</span>);

/** `aim`: names what it is aimed at, where that is not the object of the dossier. */
function ChallengeList({ items, aim = false }: { items: readonly Challenge[]; aim?: boolean }) {
  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <li key={item.ref}>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <RefLink to={item.ref} />
            <Standing yes={item.standing} />
          </div>
          <LongText text={item.text} rest="The rest of this challenge" className="mt-1.5" />
          <p className="type-note mt-1 text-muted-foreground">
            {aim && (
              <>
                Aimed at <RefLink to={item.target} />.{" "}
              </>
            )}
            Severity: {SEVERITY[item.severity]}. About: {ISSUE[item.issue]}. <ChallengeOutcomeText challenge={item} />
          </p>
        </li>
      ))}
    </ul>
  );
}

const Before = ({ name, value }: { name: string; value: ChangeValue | string | null }) => (
  <div className="border-l border-border-strong pl-3">
    <p className="label text-muted-foreground">
      {name}
      {value !== null && typeof value !== "string" && <span className="font-normal"> ({STATUS[value.status]})</span>}
    </p>
    {value === null ? (
      <p className="text-muted-foreground">nothing</p>
    ) : typeof value === "string" ? (
      <LongText text={value} by="paragraph" rest="The rest of this wording" className="whitespace-pre-line" />
    ) : (
      // Whole: what was changed can stand in the last words.
      <p className="whitespace-pre-line">{value.text}</p>
    )}
  </div>
);

function ChangeList({ changes, name = false }: { changes: readonly Change[]; name?: boolean }) {
  return (
    <ul className="space-y-5">
      {changes.map((change, i) => (
        <li key={i} className="space-y-2">
          <p className="type-note text-muted-foreground">
            {name && (
              <>
                <RefLink to={change.ref} />{" "}
              </>
            )}
            Round {change.round}, by <span className="machine">{change.participant}</span>: {CONCESSION[change.concession]}
          </p>
          <Before name="Before" value={change.before} />
          <Before name="After" value={change.after} />
        </li>
      ))}
    </ul>
  );
}

function ObjectionList({ items }: { items: readonly Objection[] }) {
  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <li key={item.id}>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <RefLink to={item.id} />
            <span className="label text-muted-foreground">{SEVERITY[item.severity]}</span>
          </div>
          <LongText text={item.text} rest="The rest of this objection" className="mt-1.5" />
          <p className="type-note mt-1 text-muted-foreground">Outcome: {OBJECTION_OUTCOME[item.outcome]}.</p>
        </li>
      ))}
    </ul>
  );
}

/** Words of the input, each inside its whole passage, with the source and the lines. Always open: this is what the panel is for. */
function Passages({ quotes, id, none }: { quotes: readonly Quote[]; id: string; none: string }) {
  return (
    <section className="mb-5">
      <h3 className="label mb-2.5 text-muted-foreground">{quotes.length > 1 ? "The passages it quotes" : "The passage it quotes"}</h3>
      {quotes.length ? (
        <>
          <QuoteList quotes={quotes} whole />
          <p className="type-note mt-2.5">
            <a className="link" href={href("research/evidence", { cited: id })}>
              See {quotes.length > 1 ? "them" : "it"} among the others in Evidence
            </a>
          </p>
        </>
      ) : (
        <Note>{none}</Note>
      )}
    </section>
  );
}

function FindingParts({ target, data: f }: { target: RunObject; data: Finding }) {
  const { run } = target;
  const { own, beneath } = challengesOf(run, f);
  const history = historyOf(run, f);
  const changes = changesBeneath(run, f);
  return (
    <>
      <Passages quotes={f.quotes} id={target.id} none="The finding quotes nothing itself. What it rests on is listed below." />
      {f.dissent && (
        <section className="mb-5 border-l-2 border-foreground pl-4">
          <h3 className="label mb-1 text-muted-foreground">Who disagrees, and why</h3>
          <Wording>{f.dissent}</Wording>
        </section>
      )}
      <Part title="Challenges" hint={standingText([...own, ...beneath])}>
        {own.length > 0 && <ChallengeList items={own} />}
        {beneath.length > 0 ? (
          <>
            <div className={cn("mb-3", own.length > 0 && "mt-5")}>
              <Note>Aimed at what the finding rests on, not at its own words. That one stands does not mean that it is right.</Note>
            </div>
            <ChallengeList items={beneath} aim />
          </>
        ) : (
          !own.length && <Note>The run records no challenge to the finding or to anything beneath it.</Note>
        )}
      </Part>
      <Part title="Revisions" hint={changes.length ? `${plural(changes.length, "change")} beneath it` : "none beneath it"}>
        <Note>
          {history.kind === "single"
            ? "The finding itself has one wording: the synthesis was not corrected after the audit."
            : history.kind === "unchanged"
              ? `The finding itself reads the same in the first synthesis${history.id === f.id ? "" : `, as ${history.id}`} and after the audit.`
              : "The finding's words are new since the audit. The record does not say which earlier finding they replace."}
        </Note>
        {history.kind === "corrected" && history.sameId && (
          <div className="mt-3 border-l border-border-strong pl-3">
            <p className="label text-muted-foreground">
              Number <span className="machine">{f.id}</span> in the first synthesis, which can be another finding
            </p>
            <LongText text={history.sameId.text} rest="The rest of this wording" />
          </div>
        )}
        {changes.length > 0 && (
          <div className="mt-4">
            <ChangeList changes={changes} name />
          </div>
        )}
      </Part>
      <Objections refId={f.id} target={target} always />
      <Part title="What it rests on" hint="as traced by the run">
        <Facts
          items={[
            ["Derived from", <RefList refs={f.derived_from} />],
            ["Statements", <RefList refs={f.trace.statements} />],
            ["Premises", <RefList refs={f.trace.ledger} />],
            ...(f.trace.other.length ? ([["Other", <RefList refs={f.trace.other} />]] as Fact[]) : []),
            ["Weakest thing beneath", floorText(f.floor, f.floor_source)],
            ["Label of the model", STATUS[f.status]],
            ["Contested", f.contested ? "yes" : "no"],
            ...numbers(f.numbers_not_in_input),
          ]}
        />
      </Part>
    </>
  );
}

function Objections({ refId, target, always = false }: { refId: string; target: RunObject; always?: boolean }) {
  const { present, earlier } = objectionsOf(target.run, refId);
  if (!always && !present.length && !earlier.length) return null;
  return (
    <Part title="Objections" hint={present.length + earlier.length ? `${present.length + earlier.length}, by the auditor` : "none recorded"}>
      {present.length > 0 && <ObjectionList items={present} />}
      {earlier.length > 0 && (
        <>
          <div className={cn("mb-3", present.length > 0 && "mt-5")}>
            <Note>
              Aimed at <span className="machine">{refId}</span> of an earlier version, whose words have changed since. The number can mean something else now.
            </Note>
          </div>
          <ObjectionList items={earlier} />
        </>
      )}
      {!present.length && !earlier.length && <Note>The auditor recorded no objection to it. That does not mean that it is right.</Note>}
    </Part>
  );
}

function RunDetails({ target }: { target: RunObject }) {
  const { resolver } = useBundle();
  const { run, arm, ref } = target;
  const back = resolver.backlinks(ref, arm);
  const challenges = run.challenges.filter((c) => c.target === ref);
  const changes = run.changes.filter((c) => c.ref === ref);
  const usedBy: Fact[] = (
    [
      ["Findings", back.findings],
      ["Statements", back.statements],
      ["Participants' answers", back.participantAnswers],
      ["Suggested steps", back.nextSteps],
      ["Answer", back.answer ? ["answer"] : []],
    ] as const
  ).flatMap(([name, refs]) => (refs.length ? [[name, <RefList refs={refs} />] as Fact] : []));
  // The dossier of a finding has these parts itself, together with what lies beneath the finding.
  const own = target.kind === "finding";
  return (
    <>
      <OwnParts target={target} />
      {!own && (challenges.length > 0 || target.kind === "statement") && (
        <Part title="Challenges" hint={standingText(challenges)}>
          {challenges.length ? <ChallengeList items={challenges} /> : <Note>The run records no challenge to it.</Note>}
        </Part>
      )}
      {!own && changes.length > 0 && (
        <Part title="Revisions" hint={plural(changes.length, "change")}>
          <ChangeList changes={changes} />
        </Part>
      )}
      {!own && target.kind !== "objection" && <Objections refId={ref} target={target} />}
      {back.agreements.length > 0 && (
        <Part title="Agreement stated outright" hint={String(back.agreements.length)}>
          <ul className="space-y-2">
            {back.agreements.map((a, i) => (
              <li key={i}>
                <span className="text-muted-foreground">
                  {a.participant}, round {a.round} ({a.state === "current" ? "still applies" : `applies to: ${a.state}`}):{" "}
                </span>
                {a.text}
              </li>
            ))}
          </ul>
        </Part>
      )}
      {usedBy.length > 0 && (
        <Part title="Used by">
          <Facts items={usedBy} />
        </Part>
      )}
    </>
  );
}

/** Status words at the head of a dossier. Only what the record says; no word is given where none fits. */
function Marks({ target }: { target: Resolved }) {
  switch (target.kind) {
    case "finding": {
      const status = findingStatus(target.data);
      return (
        <>
          <ClassWord value={target.data.epistemic_class} plain />
          {status && status !== target.data.epistemic_class && <StatusWord status={status} />}
        </>
      );
    }
    case "statement":
      return (
        <>
          <ClassWord value={target.data.epistemic_class} plain />
          {target.data.retracted && <StatusWord status="rejected">Taken back by its author</StatusWord>}
        </>
      );
    case "ledger_item":
      return <ClassWord value={target.data.epistemic_class} plain />;
    case "challenge":
      return <Standing yes={target.data.standing} />;
    case "objection":
      return target.data.standing ? <StatusWord status="contested">Still on record</StatusWord> : <span className="label text-muted-foreground">No longer on record</span>;
    case "answer":
      return target.run.answer_contested ? <StatusWord status="contested" /> : null;
    default:
      return null;
  }
}

function OwnParts({ target }: { target: RunObject }) {
  switch (target.kind) {
    case "finding":
      return <FindingParts target={target} data={target.data} />;
    case "statement": {
      const s = target.data;
      const reworded = target.run.changes.some((c) => c.ref === s.ref);
      return (
        <>
          <Passages quotes={s.quotes} id={target.id} none="The statement quotes nothing itself. See what it rests on." />
          <Part title="What it rests on" hint={reworded ? "this is its last wording" : undefined}>
            <Facts
              items={[
                ["Participant", <RefLink to={s.participant} />],
                ["Label of the model", STATUS[s.status]],
                ["Rests on", <RefList refs={s.basis} />],
                ...numbers(s.numbers_not_in_input),
              ]}
            />
          </Part>
        </>
      );
    }
    case "ledger_item": {
      const l = target.data;
      return (
        <>
          <Passages quotes={l.quotes} id={target.id} none="The premise quotes nothing." />
          <Part title="How it was read" hint={LEDGER[l.kind]}>
            {!l.text && (
              <div className="mb-3">
                <Note>The participant only quoted the passage and added no words.</Note>
              </div>
            )}
            <Facts
              items={[
                ["Read as", LEDGER[l.kind]],
                ["Read by", <span className="machine">{l.author}</span>],
              ]}
            />
          </Part>
        </>
      );
    }
    case "challenge":
      return <ChallengeParts target={target} data={target.data} />;
    case "objection":
      return <ObjectionParts objection={target.data} />;
    case "answer": {
      const a = target.data;
      return (
        <>
          {!a.text && <Note>The run gave no answer. The words above are the reason it gave.</Note>}
          <Part title="What it rests on" hint={plural(a.basis.length, "reference")} open>
            <Facts
              items={[
                ["Built on", <RefList refs={a.basis} />],
                ["Weakest thing beneath", floorText(a.floor, a.floor_source)],
                ["Serious challenges beneath it", <RefList refs={a.serious_challenges} />],
                ["Contested", target.run.answer_contested ? "yes, by a critical audit objection" : "no"],
                ...numbers(a.numbers_not_in_input),
              ]}
            />
          </Part>
        </>
      );
    }
    case "participant":
    case "participant_answer": {
      const p = target.data;
      return (
        <>
          <Part title="Who answered" open>
            <Facts
              items={[
                ["Participant", <span className="machine">{p.id}</span>],
                ["Model", p.reported_models.join(", ") || `${p.requested_model ?? "unknown"} (requested, not reported back)`],
                ["Own confidence", p.confidence ? `${p.confidence}, not calibrated` : NONE],
                ["Rests on", <RefList refs={p.answer_basis} />],
              ]}
            />
          </Part>
          {p.initial_answer && p.initial_answer !== p.final_answer && (
            <Part title="Its first answer, before the exchange">
              <p className="measure whitespace-pre-line">{p.initial_answer}</p>
            </Part>
          )}
        </>
      );
    }
    case "next_step":
      return (
        <Part title="What it rests on" open>
          <Facts items={[["Rests on", <RefList refs={target.data.basis} />]]} />
        </Part>
      );
    case "framing":
      return <Note>Challenges to it are aimed at the question itself, not at a statement.</Note>;
    default:
      return null;
  }
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function ChallengeParts({ target, data: c }: { target: RunObject; data: Challenge }) {
  const { resolver } = useBundle();
  const disputed = resolver.resolveRef(c.target, target.arm);
  const changes = changesInReply(target.run, c);
  return (
    <>
      {c.issue === "contradictory_evidence" && (
        <div className="mb-5">
          <Note>{CONFLICT_NOTE}</Note>
        </div>
      )}
      <Passages quotes={c.quotes} id={target.id} none="The challenge quotes nothing." />
      <Part title="What it disputes" open>
        <p>
          <RefLink to={c.target} />
          {disputed && c.target !== "framing" && <> {splitLead(disputed.text)[0]}</>}
        </p>
        {changes.length > 0 && <Note>Shown in its last wording. The challenge was aimed at the one before the change.</Note>}
      </Part>
      <Part title="Outcome" hint={OUTCOME[c.outcome].label} open>
        <Facts
          items={[
            ["Still stands", standing(c)],
            ["Run's own word", c.resolution],
            ["Raised by", `${c.raised_by}, ${c.round === 0 ? "first reading" : `review round ${c.round}`}`],
            ["About", ISSUE[c.issue]],
            ["Severity", `${SEVERITY[c.severity]}, as stated by the challenger`],
            ...(c.moved_to.length ? ([["Claim lives on in", <RefList refs={c.moved_to} />]] as Fact[]) : []),
          ]}
        />
        <p className="type-note measure mt-3 text-muted-foreground">
          {OUTCOME[c.outcome].counts} <span>This does not show: {lowerFirst(OUTCOME[c.outcome].not)}</span>
        </p>
        {c.reply && (
          <div className="mt-4 border-l border-border-strong pl-3">
            <p className="label text-muted-foreground">{c.reply_action ? `Reply: the participant ${REPLY[c.reply_action]}` : "Reply"}</p>
            <p className="measure whitespace-pre-line">{c.reply}</p>
          </div>
        )}
      </Part>
      {changes.length > 0 && (
        <Part title="Revisions" hint="made in the same round">
          <div className="mb-3">
            <Note>The record does not say which words answer which challenge.</Note>
          </div>
          <ChangeList changes={changes} name />
        </Part>
      )}
    </>
  );
}

function ObjectionParts({ objection: o }: { objection: Objection }) {
  return (
    <>
      <Part title="What it objects to" open>
        <p>{o.target_ref ? <RefLink to={o.target_ref} /> : `${o.target}, in an earlier wording that is gone`}</p>
        {o.target_text && <blockquote className="measure mt-2 border-l border-border-strong pl-3 whitespace-pre-line">{o.target_text}</blockquote>}
      </Part>
      <Part title="Outcome" hint={OBJECTION_OUTCOME[o.outcome].split(":")[0]} open>
        <Facts
          items={[
            ["Outcome", OBJECTION_OUTCOME[o.outcome]],
            ["Still on record", o.standing ? "yes" : "no"],
            ["Contests the answer", o.contests_answer ? "yes" : "no"],
            ["About", AUDIT_ISSUE[o.issue]],
            ["Severity", `${SEVERITY[o.severity]}, as stated by the auditor`],
            ["Raised against", o.version === "first" ? "the first synthesis" : "the corrected synthesis"],
            ["Points to", <RefList refs={o.evidence} />],
          ]}
        />
      </Part>
      {(o.response || o.verdict) && (
        <Part title="Replies">
          <div className="space-y-4">
            {o.response && (
              <div className="border-l border-border-strong pl-3">
                <p className="label text-muted-foreground">Reply of the synthesizer: {o.response.action === "accept" ? "accepted" : "rejected"}</p>
                <p className="measure">{o.response.text}</p>
              </div>
            )}
            {o.verdict && (
              <div className="border-l border-border-strong pl-3">
                <p className="label text-muted-foreground">Second look of the auditor: {o.verdict.verdict}</p>
                <p className="measure">{o.verdict.text}</p>
              </div>
            )}
          </div>
        </Part>
      )}
    </>
  );
}

function EntryDetails({ target }: { target: Extract<Resolved, { kind: "entry" }> }) {
  const { resolver } = useBundle();
  const { arms } = useArms();
  const e = target.data;
  return (
    <>
      <figure className="mb-5 overflow-hidden rounded-[10px] border border-border bg-raise">
        <Passage source={e.source_kind === "document" ? (e.document ?? "document") : e.source_kind} lines={lineText(e.first_line, e.last_line)} text={e.text} />
      </figure>
      <Part title="Where it is from">
        <Facts
          items={[
            ["From", SOURCE_KIND[e.source_kind]],
            ...(e.source_kind === "document" ? ([["Document", <span className="machine">{e.document}</span>]] as Fact[]) : []),
            ["Lines", e.first_line === e.last_line ? String(e.first_line) : `${e.first_line} to ${e.last_line}`],
            ...(e.sent ? ([["Sent", `${sentTime(e.sent)}, local time as written`]] as Fact[]) : []),
            ...(e.thread ? ([["Thread", e.thread]] as Fact[]) : []),
            ...(e.flags.length ? ([["Flags", e.flags.join(", ")]] as Fact[]) : []),
            ...(e.header_id && e.header_id !== e.id ? ([["Original id", <span className="machine">{e.header_id}</span>]] as Fact[]) : []),
          ]}
        />
        {e.sent && (
          <div className="mt-2">
            <Note>Sent is when it was sent, not when anything in it happened.</Note>
          </div>
        )}
      </Part>
      {arms.map((arm) => {
        const cited = resolver.citations(e.id, arm.id);
        const rows = (
          [
            ["Findings", cited.findings],
            ["Statements", cited.statements],
            ["Premises", cited.ledger],
            ["Challenges", cited.challenges],
          ] as const
        ).filter(([, refs]) => refs.length);
        return (
          <Part key={arm.id} title={`Quoted in run ${arm.id}`} open={arm.id === arms[0]?.id}>
            {rows.length ? <Facts items={rows.map(([name, refs]) => [name, <RefList refs={refs} arm={arm.id} />])} /> : <Note>Nothing in this run quotes it.</Note>}
          </Part>
        );
      })}
    </>
  );
}

/** One link of a hypothesis. A link that resolves shows that its target exists, not that it supports the claim. */
export function ReviewedLinkItem({ link }: { link: ReviewedLink }) {
  const rejected = link.review.status === "rejected";
  return (
    <li className="border-l border-dashed border-border-strong pl-3">
      <div className="flex flex-wrap items-center gap-2">
        <RefLink to={link.ref} />
        <span className="flex flex-wrap items-center gap-x-1.5 text-[12px]">
          <ReviewMark status={link.review.status} />
          {link.review.reviewer_model && <span className="text-muted-foreground">by {link.review.reviewer_model}</span>}
        </span>
      </div>
      {link.note && <p className={cn("mt-1", rejected && "text-muted-foreground line-through")}>{link.note}</p>}
      {link.review.note && <p className="mt-1 text-[12px] text-muted-foreground">Reviewer: {link.review.note}</p>}
    </li>
  );
}

function HypothesisDetails({ hypothesis: h }: { hypothesis: Hypothesis }) {
  const links = (title: string, items: ReviewedLink[]) => {
    const tally = tallyLinks(items);
    const rejected = items.length - tally.total;
    return (
      <Part title={title} open hint={`${tallyText(tally)}${rejected ? `, and ${rejected} rejected by a reviewer` : ""}`}>
        {items.length ? (
          <ul className="space-y-4">
            {items.map((link, i) => (
              <ReviewedLinkItem key={i} link={link} />
            ))}
          </ul>
        ) : (
          <Note>None named.</Note>
        )}
      </Part>
    );
  };
  return (
    <>
      <div className="mb-5">
        <Facts
          items={[
            ["Status given", h.epistemic_status.replaceAll("_", " ")],
            ["Alternatives", <RefList refs={h.alternatives} />],
          ]}
        />
      </div>
      {links("Cited in support", h.supporting)}
      {links("Cited against", h.counter)}
      <Note>That a second model confirmed a link does not verify the event it speaks of. The number of links is no vote.</Note>
      <div className="mt-4">
        <Part title="What remains unknown" hint={h.unknowns.length ? undefined : "none listed"}>
          {h.unknowns.length ? (
            <ul className="list-disc space-y-1 pl-4">
              {h.unknowns.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          ) : (
            <Note>The analysis lists nothing here.</Note>
          )}
        </Part>
      </div>
      {h.model_disagreement.length > 0 && (
        <Part title="Where the models differed">
          <ul className="space-y-3">
            {h.model_disagreement.map((item, i) => (
              <li key={i}>
                {item.note} <RefList refs={item.refs} none="" />
              </li>
            ))}
          </ul>
        </Part>
      )}
    </>
  );
}

/** The claim as the title of the panel, and the rest of the recorded words. A whole sentence, never a text that is cut. */
export function claimOf(target: Resolved): [title: string, rest: string | null] {
  switch (target.kind) {
    case "entry":
      return [target.data.source_kind === "document" ? "A passage of a document" : target.data.source_kind === "question" ? "A passage of the question" : "A passage of the context", null];
    case "hypothesis":
      return [target.data.title, target.data.statement];
    case "participant":
      return [participantName(target.ref), target.data.final_answer || target.data.inconclusive_reason];
    case "ledger_item":
      return target.data.text ? splitLead(target.data.text) : ["A passage read as a premise", null];
    default:
      return splitLead(target.text);
  }
}

export const Status = ({ target }: { target: Resolved }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 empty:hidden">
    <Marks target={target} />
  </div>
);

/** Everything below the claim. */
export function Details({ target }: { target: Resolved }) {
  return target.kind === "entry" ? <EntryDetails target={target} /> : target.kind === "hypothesis" ? <HypothesisDetails hypothesis={target.data} /> : <RunDetails target={target} />;
}
