/** What the inspector shows for each kind of object. */
import type { ReactNode } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { ClassTag, FlagTag, OriginTag } from "@/components/shared/origin";
import { QuoteList } from "@/components/shared/quote";
import { RefLink, RefList } from "@/components/shared/ref-link";
import { Facts } from "@/components/shared/layout";
import { ReviewMark } from "@/components/shared/review-mark";
import type { Challenge, ChangeValue, Floor, Hypothesis, Objection, Ref, ReviewedLink } from "@/lib/bundle-types";
import { NONE, sentTime } from "@/lib/format";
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
import { tallyLinks, tallyText } from "@/lib/selectors";
import { cn } from "@/lib/utils";

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 border-t border-border pt-3">
      <h3 className="label mb-2.5 text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

export const Wording = ({ children }: { children: ReactNode }) => (
  <p className="measure text-[15px] leading-relaxed whitespace-pre-line">{children}</p>
);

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

function ChallengeLine({ item }: { item: Challenge }) {
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground">
        <RefLink to={item.ref} />
        <span>
          {SEVERITY[item.severity]}, {ISSUE[item.issue]}
        </span>
      </div>
      <p className="mt-1">{item.text}</p>
      <p className="mt-1 text-[12px] text-muted-foreground">
        <ChallengeOutcomeText challenge={item} />
      </p>
    </li>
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

const wording = (value: ChangeValue | string | null) =>
  value === null ? "(nothing)" : typeof value === "string" ? value : `${value.text} (${STATUS[value.status]})`;

function RunDetails({ target }: { target: RunObject }) {
  const { resolver } = useBundle();
  const { run, arm, ref } = target;
  const back = resolver.backlinks(ref, arm);
  const challenges = run.challenges.filter((c) => c.target === ref);
  const objections = run.objections.filter((o) => o.target_ref === ref);
  const changes = run.changes.filter((c) => c.ref === ref);
  const usedBy: [string, ReactNode][] = (
    [
      ["Findings", back.findings],
      ["Statements", back.statements],
      ["Participants' answers", back.participantAnswers],
      ["Suggested steps", back.nextSteps],
      ["Answer", back.answer ? ["answer"] : []],
    ] as const
  ).flatMap(([name, refs]) => (refs.length ? [[name, <RefList refs={refs} />] as [string, ReactNode]] : []));

  return (
    <>
      <OwnDetails target={target} />
      {usedBy.length > 0 && (
        <Group title="Used by">
          <Facts items={usedBy} />
        </Group>
      )}
      {challenges.length > 0 && (
        <Group title={`Challenges to this (${challenges.length})`}>
          <ul className="space-y-3">
            {challenges.map((c) => (
              <ChallengeLine key={c.ref} item={c} />
            ))}
          </ul>
        </Group>
      )}
      {changes.length > 0 && (
        <Group title="Changes during the run">
          <ul className="space-y-3">
            {changes.map((change, i) => (
              <li key={i}>
                <p className="text-[12px] text-muted-foreground">
                  Round {change.round}, by {change.participant}: {CONCESSION[change.concession]}
                </p>
                <p className="mt-1">
                  <span className="text-muted-foreground">Before: </span>
                  {wording(change.before)}
                </p>
                <p className="mt-1">
                  <span className="text-muted-foreground">After: </span>
                  {wording(change.after)}
                </p>
              </li>
            ))}
          </ul>
        </Group>
      )}
      {back.agreements.length > 0 && (
        <Group title="Agreement stated outright">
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
        </Group>
      )}
      {objections.length > 0 && target.kind !== "objection" && (
        <Group title="Objections of the auditor">
          <ul className="space-y-2">
            {objections.map((o) => (
              <li key={o.id}>
                <RefLink to={o.id} /> {o.text}
              </li>
            ))}
          </ul>
        </Group>
      )}
    </>
  );
}

function OwnDetails({ target }: { target: RunObject }) {
  switch (target.kind) {
    case "finding": {
      const f = target.data;
      return (
        <>
          <div className="mb-2 flex flex-wrap gap-1.5">
            <ClassTag value={f.epistemic_class} />
            {f.contested && <FlagTag>Contested</FlagTag>}
          </div>
          <Wording>{f.text}</Wording>
          <Facts
            className="mt-4"
            items={[
              ["Label of the model", STATUS[f.status]],
              ["Contested", f.contested ? "yes" : "no"],
              ["Rests at weakest on", floorText(f.floor, f.floor_source)],
              ["Derived from", <RefList refs={f.derived_from} />],
              ...numbers(f.numbers_not_in_input),
            ]}
          />
          {f.dissent && (
            <Group title="Dissent">
              <p className="measure">{f.dissent}</p>
            </Group>
          )}
          {f.quotes.length > 0 && (
            <Group title="Exhibits: quotes from the input">
              <QuoteList quotes={f.quotes} />
              <p className="mt-3">
                <a className="text-primary underline underline-offset-2" href={href("evidence", { cited: target.id })}>
                  Show the quoted passages in Evidence
                </a>
              </p>
            </Group>
          )}
          <Group title="Everything beneath it, as traced by the run">
            <Facts
              items={[
                ["Statements", <RefList refs={f.trace.statements} />],
                ["Premises", <RefList refs={f.trace.ledger} />],
                ["Challenges", <RefList refs={f.trace.challenges} />],
                ["Serious and standing", <RefList refs={f.trace.serious_challenges} />],
                ...(f.trace.other.length ? ([["Other", <RefList refs={f.trace.other} />]] as [string, ReactNode][]) : []),
              ]}
            />
          </Group>
        </>
      );
    }
    case "statement": {
      const s = target.data;
      return (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <ClassTag value={s.epistemic_class} />
            {s.retracted && <span className="text-[12px] text-critical">Taken back by its author</span>}
          </div>
          <Wording>{s.retracted ? <s>{s.text}</s> : s.text}</Wording>
          <Facts
            className="mt-4"
            items={[
              ["Participant", <RefLink to={s.participant} />],
              ["Label of the model", STATUS[s.status]],
              ["Rests on", <RefList refs={s.basis} />],
              ...numbers(s.numbers_not_in_input),
            ]}
          />
          {s.quotes.length > 0 && (
            <Group title="Exhibits: quotes from the input">
              <QuoteList quotes={s.quotes} />
            </Group>
          )}
        </>
      );
    }
    case "ledger_item": {
      const l = target.data;
      return (
        <>
          <div className="mb-2">
            <ClassTag value={l.epistemic_class} />
          </div>
          {l.text && <Wording>{l.text}</Wording>}
          <Facts
            className="mt-4"
            items={[
              ["Read as", LEDGER[l.kind]],
              ["Read by", l.author],
            ]}
          />
          {l.quotes.length > 0 && (
            <Group title="Exhibits: quotes from the input">
              <QuoteList quotes={l.quotes} />
            </Group>
          )}
        </>
      );
    }
    case "challenge": {
      const c = target.data;
      return (
        <>
          {c.standing && (
            <div className="mb-2">
              <FlagTag>Still stands</FlagTag>
            </div>
          )}
          <Wording>{c.text}</Wording>
          <Facts
            className="mt-4"
            items={[
              ["Aimed at", <RefLink to={c.target} />],
              ["Raised by", `${c.raised_by}, ${c.round === 0 ? "first reading" : `review round ${c.round}`}`],
              ["About", ISSUE[c.issue]],
              ["Severity", `${SEVERITY[c.severity]}, as stated by the challenger`],
              ["Outcome", OUTCOME[c.outcome].label],
              ["Run's own word", c.resolution],
              ["Still stands", standing(c)],
              ...(c.moved_to.length ? ([["Claim lives on in", <RefList refs={c.moved_to} />]] as [string, ReactNode][]) : []),
            ]}
          />
          <p className="measure mt-3 text-[13px] text-muted-foreground">
            {OUTCOME[c.outcome].counts} <span>This does not show: {lowerFirst(OUTCOME[c.outcome].not)}</span>
          </p>
          {c.issue === "contradictory_evidence" && <p className="measure mt-2 text-[13px] text-muted-foreground">{CONFLICT_NOTE}</p>}
          {c.reply && (
            <Group title={c.reply_action ? `Reply: the participant ${REPLY[c.reply_action]}` : "Reply"}>
              <p className="measure whitespace-pre-line">{c.reply}</p>
            </Group>
          )}
          {c.quotes.length > 0 && (
            <Group title="Exhibits: quotes from the input">
              <QuoteList quotes={c.quotes} />
              <p className="mt-3">
                <a className="text-primary underline underline-offset-2" href={href("evidence", { cited: target.id })}>
                  Show the quoted passages in Evidence
                </a>
              </p>
            </Group>
          )}
        </>
      );
    }
    case "objection":
      return <ObjectionDetails objection={target.data} />;
    case "answer": {
      const a = target.data;
      return (
        <>
          {a.text ? (
            <Wording>{a.text}</Wording>
          ) : (
            <>
              <p className="font-medium">The run gave no answer.</p>
              <p className="measure mt-1">{a.inconclusive_reason}</p>
            </>
          )}
          <Facts
            className="mt-4"
            items={[
              ["Contested", target.run.answer_contested ? "yes, by a critical audit objection" : "no"],
              ["Rests at weakest on", floorText(a.floor, a.floor_source)],
              ["Built on", <RefList refs={a.basis} />],
              ["Serious challenges beneath it", <RefList refs={a.serious_challenges} />],
              ...numbers(a.numbers_not_in_input),
            ]}
          />
        </>
      );
    }
    case "participant":
    case "participant_answer": {
      const p = target.data;
      return (
        <>
          {p.final_answer ? <Wording>{p.final_answer}</Wording> : <p className="measure">{p.inconclusive_reason ?? "No answer."}</p>}
          <Facts
            className="mt-4"
            items={[
              ["Participant", p.id],
              ["Model", p.reported_models.join(", ") || `${p.requested_model ?? "unknown"} (requested, not reported back)`],
              ["Own confidence", p.confidence ? `${p.confidence}, not calibrated` : NONE],
              ["Rests on", <RefList refs={p.answer_basis} />],
            ]}
          />
          {p.initial_answer && p.initial_answer !== p.final_answer && (
            <Group title="Its first answer, before the exchange">
              <p className="measure whitespace-pre-line">{p.initial_answer}</p>
            </Group>
          )}
        </>
      );
    }
    case "next_step":
      return (
        <>
          <Wording>{target.data.text}</Wording>
          <Facts className="mt-4" items={[["Rests on", <RefList refs={target.data.basis} />]]} />
        </>
      );
    case "framing":
      return <Wording>The way the question is posed. Challenges to it are aimed at the question itself, not at a statement.</Wording>;
    default:
      return <Wording>{target.text}</Wording>;
  }
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function ObjectionDetails({ objection: o }: { objection: Objection }) {
  return (
    <>
      <Wording>{o.text}</Wording>
      <Facts
        className="mt-4"
        items={[
          ["Aimed at", o.target_ref ? <RefLink to={o.target_ref} /> : `${o.target}, in an earlier wording that is gone`],
          ["About", AUDIT_ISSUE[o.issue]],
          ["Severity", `${SEVERITY[o.severity]}, as stated by the auditor`],
          ["Raised against", o.version === "first" ? "the first synthesis" : "the corrected synthesis"],
          ["Outcome", OBJECTION_OUTCOME[o.outcome]],
          ["Still on record", o.standing ? "yes" : "no"],
          ["Contests the answer", o.contests_answer ? "yes" : "no"],
          ["Points to", <RefList refs={o.evidence} />],
        ]}
      />
      {o.target_text && (
        <Group title="The words objected to">
          <p className="measure whitespace-pre-line">{o.target_text}</p>
        </Group>
      )}
      {o.response && (
        <Group title={`Reply of the synthesizer: ${o.response.action === "accept" ? "accepted" : "rejected"}`}>
          <p className="measure">{o.response.text}</p>
        </Group>
      )}
      {o.verdict && (
        <Group title={`Second look of the auditor: ${o.verdict.verdict}`}>
          <p className="measure">{o.verdict.text}</p>
        </Group>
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
      <Wording>{e.text}</Wording>
      <Facts
        className="mt-4"
        items={[
          ["From", SOURCE_KIND[e.source_kind]],
          ...(e.source_kind === "document" ? ([["Document", e.document]] as [string, ReactNode][]) : []),
          ["Lines", e.first_line === e.last_line ? String(e.first_line) : `${e.first_line} to ${e.last_line}`],
          ...(e.sent ? ([["Sent", `${sentTime(e.sent)}, local time as written`]] as [string, ReactNode][]) : []),
          ...(e.thread ? ([["Thread", e.thread]] as [string, ReactNode][]) : []),
          ...(e.flags.length ? ([["Flags", e.flags.join(", ")]] as [string, ReactNode][]) : []),
          ...(e.header_id && e.header_id !== e.id ? ([["Original id", e.header_id]] as [string, ReactNode][]) : []),
        ]}
      />
      {e.sent && <p className="mt-2 text-[12px] text-muted-foreground">Sent is when it was sent, not when anything in it happened.</p>}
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
          <Group key={arm.id} title={`Quoted in run ${arm.id}`}>
            {rows.length ? (
              <Facts items={rows.map(([name, refs]) => [name, <RefList refs={refs} arm={arm.id} />])} />
            ) : (
              <p className="text-muted-foreground">Nothing in this run quotes it.</p>
            )}
          </Group>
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
      <Group title={`${title} (${tallyText(tally)}${rejected ? `, and ${rejected} rejected by a reviewer` : ""})`}>
        {items.length ? (
          <ul className="space-y-3">
            {items.map((link, i) => (
              <ReviewedLinkItem key={i} link={link} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">None named.</p>
        )}
      </Group>
    );
  };
  return (
    <>
      <p className="mb-2 font-semibold">{h.title}</p>
      <Wording>{h.statement}</Wording>
      <Facts
        className="mt-4"
        items={[
          ["Status given", h.epistemic_status.replaceAll("_", " ")],
          ["Alternatives", <RefList refs={h.alternatives} />],
        ]}
      />
      {links("Cited in support", h.supporting)}
      {links("Cited against", h.counter)}
      {h.unknowns.length > 0 && (
        <Group title="What remains unknown">
          <ul className="list-disc space-y-1 pl-4">
            {h.unknowns.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        </Group>
      )}
    </>
  );
}

export function Details({ target }: { target: Resolved }) {
  return (
    <div data-origin={target.origin} className="origin resolve text-[13.5px]">
      <OriginTag origin={target.origin} className="mb-3 block" />
      {target.kind === "entry" ? (
        <EntryDetails target={target} />
      ) : target.kind === "hypothesis" ? (
        <HypothesisDetails hypothesis={target.data} />
      ) : (
        <RunDetails target={target} />
      )}
    </div>
  );
}
