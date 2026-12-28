"""The structured result: everything the report shows, derived from the sealed record."""

from dataclasses import dataclass, field

from . import validation
from .contracts import REMOTE_PROVIDERS, SCHEMA_VERSION, UNQUOTED_KINDS, ParticipantSpec
from .evidence import digest
from .validation import Record

LIMITATIONS = [
    "Labels are assigned by models. The program checked that quotes occur in the input and that references exist, not that any statement is true or follows from its quote.",
    "The program cannot tell whether a statement follows from its quote, not even when the quote drops a negation. That is why the whole sentence is shown whenever a quote leaves part of it out.",
    "What counts as an event, a belief or an assumption in your input was decided by the participants, which are models, unless a ledger was supplied. Where two of them quoted the same passage the weaker reading counts; a passage that all of them read too firmly, or that only one of them quoted, has no such check.",
    "Agreement is reported only where a participant said so outright. Where nobody objected, nothing is reported; it does not mean that they agree.",
    'Numbers are not a reason to reject a reply. The program lists numbers written in digits that it could not find in the input. It does not detect numbers written as words ("ninety percent") or in other numeral systems, does not check challenges and replies, and cannot tell whether a number that does occur is attached to the right thing.',
    "Requests were isolated in this process. Shared training data, provider-side state and prompt injection remain possible; agreement between participants is not confirmation.",
    "The synthesizer is a fallible model. The answer, the findings, the dissents and the suggestions are its own prose.",
    "The auditor is another fallible model. It can miss a claim that was taken back and returns in other words, and it can object wrongly. That it raised nothing is its opinion, not proof that the synthesis is faithful.",
    "Participant programs on this machine run as you, and the engine does not sandbox them. Replies of a stage are written only when all of its calls have ended, but a local program is trusted not to read other files, such as earlier runs.",
    "Artifacts are access-controlled local files. They are not encrypted or signed.",
]
CACHE_KEYS = ("cache_creation_input_tokens", "cache_read_input_tokens")
# These report cached input apart from input_tokens; others already include it there.
CACHE_APART = frozenset({"claude_cli", "anthropic"})


def build(run, record: Record, synthesis, trace, audit: dict) -> dict:
    case = run.case
    ledger = validation.canonical_ledger(record)
    return {
        "schema_version": SCHEMA_VERSION,
        "run_id": run.run_id,
        "status": "complete",
        "simulated": run.simulated,
        "synthetic_input": case.synthetic,
        "degraded": bool(run.failures),
        "failures": run.failures,
        "synthesis_status": audit["status"],
        "mode": case.mode,
        "rounds": run.settings.rounds,
        "input": {
            "question": case.question,
            "context_bytes": len(case.context.encode()),
            "context_sha256": digest(case.context.encode()),
            "documents": [
                {
                    "name": doc.name,
                    "bytes": len(doc.text.encode()),
                    "sha256": digest(doc.text.encode()),
                }
                for doc in case.documents
            ],
            "packet": {"name": run.packet[0], "sha256": digest(run.packet[1])}
            if run.packet
            else None,
        },
        "ledger": {
            **ledger,
            "items": [
                {
                    **shown,
                    "quotes": validation.locations(
                        record,
                        item.quotes,
                        {"document_statement": True, "implied_assumption": None}.get(
                            item.kind, False
                        ),
                    ),
                    "numbers": record.odd_numbers(
                        item.text, None if item.kind in UNQUOTED_KINDS else item.quotes
                    ),
                }
                for shown, item in zip(ledger["items"], record.ledger.values(), strict=True)
            ],
        },
        "calculations": record.calculations,
        "participants": [_participant(run, record, spec) for spec in run.settings.participants],
        "digest": record_digest(run, record, ledger),
        "shared_roles": _shared_roles(run),
        "model_notes": _model_notes(run),
        "challenges": [
            {
                **entry.challenge.model_dump(mode="json"),
                "quotes": validation.locations(record, entry.challenge.quotes),
                "ref": entry.ref,
                "target": entry.target,
                "raised_by": entry.author,
                "round": entry.round,
                "self_directed": entry.self_directed,
                "action": entry.action,
                "reply": entry.reply,
                "resolution": record.resolution(entry),
                "standing": record.standing(entry),
                "moved_to": record.moved_to(entry),
            }
            for entry in record.entries.values()
        ],
        "shared_blind_spots": run.blind_spots,
        "synthesis": _in_the_sources_words(synthesis, trace),
        "audit": audit | {"independent": _independent(run)},
        "trace": trace,
        "calls": [_call(outcome) for outcome in run.outcomes],
        "totals": _totals(run),
        "data_egress": _egress(run),
        "limitations": LIMITATIONS,
    }


def record_digest(run, record: Record, ledger: dict) -> dict:
    """Who holds what, taken from the record. No model writes or summarizes any of it."""
    disputes = _disputes(record)
    return {
        "positions": [_position(record, spec.id) for spec in run.settings.participants],
        "concessions": run.changes,
        "agreements": [
            {
                "participant": item.author,
                "round": item.round,
                "target": item.target,
                "text": item.text,
                "state": record.agreement_state(item),
            }
            for item in record.agreements
        ],
        # Agreements of a participant with itself, dropped from its review by the program.
        "own_agreements_removed": run.own_agreements,
        # Standing serious challenges of one participant against something another one said or read
        # in the input. Where the point was taken up in a new wording that still asserts something,
        # nobody has checked whether that meets it: it stands, but it is not a disagreement.
        # Self-directed challenges are in neither list.
        "disagreements": [d for d in disputes if d["resolution"] != validation.UNEXAMINED],
        "conceded_and_reworded": [d for d in disputes if d["resolution"] == validation.UNEXAMINED],
        # Lost to a formal correction. Nobody was asked to answer these, and they settle nothing.
        "unrepeated_challenges": run.unrepeated,
        "classification_conflicts": [group for group in ledger["overlaps"] if group["conflict"]],
    }


def _disputes(record: Record) -> list[dict]:
    return [
        {
            "ref": entry.ref,
            "round": entry.round,
            "raised_by": entry.author,
            "target": entry.target,
            "moved_to": record.moved_to(entry),
            "severity": entry.challenge.severity,
            "issue": entry.challenge.issue,
            "text": entry.challenge.text,
            "reply": entry.reply,
            "reply_action": entry.action,
            "resolution": record.resolution(entry),
        }
        for entry in record.entries.values()
        if entry.serious
        and record.standing(entry)
        and (owner := entry.target.split(".")[0]) in record.members
        and owner != entry.author
    ]


def _position(record: Record, pid: str) -> dict:
    member = record.members.get(pid)
    if member is None:
        return {"participant": pid, "status": "dropped"}

    def said(value) -> tuple:
        return value.answer and value.answer.text, value.inconclusive_reason

    return {
        "participant": pid,
        "status": "complete",
        "answer": member.answer and member.answer.text,
        "inconclusive_reason": member.inconclusive_reason,
        # Stated once, with the first reading.
        "confidence": member.initial.confidence,
        "changed": said(member) != said(member.initial),
    }


# ---------------------------------------------------------------- the audit of the synthesis


def _part(synthesis, target: str) -> str | None:
    """The text an objection is about. None: the synthesis as a whole."""
    if target == "answer":
        return synthesis.answer.text if synthesis.answer else synthesis.inconclusive_reason
    if target.startswith("step:"):
        return synthesis.next_steps[int(target[5:]) - 1].text
    return next((f.text for f in synthesis.findings if f.id == target), None)


@dataclass(frozen=True)
class Heard:
    """What came of one call of the auditor, rejected attempts included."""

    value: object = None  # the accepted reply, if there was one
    # (attempt, objection) for what a rejected attempt said and no later one repeated
    unrepeated: tuple = ()
    # objection -> the verdict "stands" of a rejected attempt
    stood: dict = field(default_factory=dict)


def audit_outcome(original, first: Heard, repair=None, second: Heard | None = None) -> dict:
    """What became of every objection ever raised.

    `second` is None when no second audit was asked for, and has no value when it was lost.
    """
    responses = {x.objection: x for x in repair.responses} if repair else {}
    verdicts = {x.objection: x for x in second.value.verdicts} if second and second.value else {}
    stood = second.stood if second else {}
    shown = []

    def show(number, about, item, name, outcome, **more):
        cited = about.answer.basis if about.answer else []
        shown.append(
            {
                **item.model_dump(mode="json"),
                "id": f"audit{number}.{name}",
                # What it is about, in the version it is about.
                "version": "first" if number == 1 else "repaired",
                "target_text": _part(about, item.target),
                "response": None,
                "verdict": None,
                "earlier_verdict": None,
                **more,
                "outcome": outcome,
                "standing": outcome != "resolved",
                "contests_answer": item.severity == "critical"
                and outcome != "resolved"
                and item.target in {"answer", "synthesis", *cited},
            }
        )

    def said(value, key) -> dict | None:
        return value and {key: getattr(value, key), "text": value.text}

    for number, about, heard in ((1, original, first), (2, repair and repair.synthesis, second)):
        for item in heard.value.objections if heard and heard.value else []:
            if number == 2:
                show(2, about, item, item.id, "noted" if item.severity == "note" else "stands")
                continue
            verdict, before = verdicts.get(item.id), stood.get(item.id)
            if item.severity == "note":
                outcome = "noted"
            elif verdict:
                changed = verdict.verdict == "resolved" and before
                outcome = "verdict changed" if changed else verdict.verdict
            else:
                # Repaired, but no usable reply says that this settled it.
                outcome = "stands" if before or not repair else "not re-examined"
            show(
                1,
                about,
                item,
                item.id,
                outcome,
                response=said(responses.get(item.id), "action"),
                verdict=said(verdict, "verdict"),
                earlier_verdict=said(before, "verdict"),
            )
        for attempt, item in heard.unrepeated if heard else []:
            show(number, about, item, f"attempt{attempt}.{item.id}", "not repeated")
    contested = any(x["standing"] and x["severity"] != "note" for x in shown)
    if first.value is None or (second and second.value is None):
        status = "unaudited"
    else:
        status = "contested" if contested else "audited"
    last = second.value if second else first.value
    return {
        "status": status,
        "objections": shown,
        "standing": [x["id"] for x in shown if x["standing"]],
        "answer_contested": any(x["contests_answer"] for x in shown),
        "faithful_reason": last and last.faithful_reason,
        "repaired": repair is not None,
        # What the first objections were about, when that text has been replaced. Without what the
        # model typed as quotes, which stays in audit/1.synthesis.json.
        "first_synthesis": original.model_dump(
            mode="json", exclude={"findings": {"__all__": {"quotes"}}}
        )
        if repair
        else None,
    }


def _independent(run) -> bool:
    """False when the synthesizer's own provider and model checked its text."""
    one, two = run.settings.synthesizer, run.settings.auditor
    if (one.provider, one.base_url) != (two.provider, two.base_url):
        return True
    names = [_reported(run, spec.id) for spec in (one, two)]
    return one.model != two.model and not names[0] & names[1]


def _reported(run, pid: str) -> set:
    return {
        m["reported_model"]
        for o in run.outcomes
        if o.job.spec.id == pid
        for m in o.attempts
        if m["reported_model"]
    }


def _participant(run, record: Record, spec: ParticipantSpec) -> dict:
    calls = [o for o in run.outcomes if o.job.spec == spec]
    base = {
        "id": spec.id,
        "provider": spec.provider,
        "requested_model": spec.model,
        "reported_models": sorted(
            {m["reported_model"] for o in calls for m in o.attempts if m["reported_model"]}
        ),
        "status": "complete" if spec.id in record.members else "dropped",
    }
    if spec.id not in record.members:
        return base
    member = record.members[spec.id]
    return {
        **base,
        "confidence": member.initial.confidence,
        "initial_answer": member.initial.answer and member.initial.answer.text,
        "answer": member.answer and member.answer.model_dump(mode="json"),
        "inconclusive_reason": member.inconclusive_reason,
        "answer_numbers": record.odd_numbers(
            member.answer.text if member.answer else member.inconclusive_reason
        ),
        "statements": [
            {
                **item.model_dump(mode="json"),
                "quotes": validation.locations(
                    record, item.quotes, validation.ORIGIN.get(item.status)
                ),
                "retracted": item.id in member.retracted,
                "numbers": record.item_numbers(item, item.basis, spec.id),
            }
            for item in member.statements.values()
        ],
        "alternative_readings": member.initial.alternative_readings,
        "change_conditions": member.initial.change_conditions,
        "changes": [c for c in run.changes if c["participant"] == spec.id],
    }


def _in_the_sources_words(synthesis, trace) -> dict:
    """The synthesis for display. What the model typed as quotes stays in synthesis.json."""
    shown = synthesis.model_dump(mode="json")
    for item in shown["findings"]:
        item["quotes"] = [quote["quote"] for quote in trace["findings"][item["id"]]["quotes"]]
    return shown


def _model_notes(run) -> list[dict]:
    """Calls answered under another name than requested. Whether that is an alias is not ours to say.

    A short family name inside the reported one ("fable" for "claude-fable-5-2") is the normal
    way a CLI resolves an alias and is not noted; both names stay in the call records.
    """
    notes = {}
    for outcome in run.outcomes:
        spec = outcome.job.spec
        for item in outcome.attempts:
            reported = item["reported_model"]
            if not spec.model or reported in {None, spec.model}:
                continue
            if spec.model.casefold() in reported.casefold().split("-"):
                continue
            notes[spec.id, spec.model, reported] = None
    return [
        {"participant": pid, "requested": requested, "reported": reported}
        for pid, requested, reported in notes
    ]


def _shared_roles(run) -> list[dict]:
    """Where the synthesizer or the auditor is the same provider as somebody it reads."""
    roles = [("synthesizer", run.settings.synthesizer), ("auditor", run.settings.auditor)]
    return [
        {
            "role": role,
            "participant": other.id,
            "provider": spec.provider,
            "same_requested_model": spec.model == other.model,
            "requested_model": spec.model,
            # None: at least one of the two was never named by the provider.
            "same_reported_model": names == others
            if (names := _reported(run, spec.id)) and (others := _reported(run, other.id))
            else None,
        }
        for role, spec in roles
        for other in run.settings.participants
        if (other.provider, other.base_url) == (spec.provider, spec.base_url)
    ]


def _call(outcome) -> dict:
    last = outcome.attempts[-1]
    return {
        "name": outcome.job.name,
        "role": outcome.job.role,
        "round": outcome.job.round,
        "spec": last["spec"],
        "requested_model": last["requested_model"],
        "reported_model": last["reported_model"],
        "outcome": last["outcome"],
        "seconds": round(sum(m["seconds"] for m in outcome.attempts), 3),
        "attempts": [
            {
                k: m[k]
                for k in (
                    "attempt",
                    "outcome",
                    "failure",
                    "validation_error",
                    "usage",
                    "seconds",
                )
            }
            for m in outcome.attempts
        ],
    }


def _totals(run) -> dict:
    attempts = [m for o in run.outcomes for m in o.attempts]

    def tokens(key):
        known = []
        for item in attempts:
            usage = item["usage"] or {}
            keys = [key]
            if key == "input_tokens" and item["spec"]["provider"] in CACHE_APART:
                keys += CACHE_KEYS
            known += [usage[k] for k in keys if k in usage]
        return sum(known) if known else None

    return {
        "calls": len(run.outcomes),
        "attempts": len(attempts),
        "call_seconds": round(sum(m["seconds"] for m in attempts), 3),
        "input_tokens": tokens("input_tokens"),
        "output_tokens": tokens("output_tokens"),
        "attempts_without_usage": sum(m["usage"] is None for m in attempts),
    }


def _egress(run) -> list[dict]:
    """Who was sent the input, counting calls that failed after they may have been sent."""
    sent = {}
    for outcome in run.outcomes:
        spec = outcome.job.spec
        if spec.provider in REMOTE_PROVIDERS:
            roles = sent.setdefault((spec.provider, spec.base_url), set())
            roles.add((spec.id, outcome.job.role))
    return [
        {
            "provider": provider,
            "base_url": base_url,
            "participants": sorted({pid for pid, _ in pairs}),
            "roles": sorted({role for _, role in pairs}),
        }
        for (provider, base_url), pairs in sorted(
            sent.items(), key=lambda item: (item[0][0], item[0][1] or "")
        )
    ]


def changes(pid: str, number: int, before, after) -> list[dict]:
    """What a rebuttal actually altered, computed rather than claimed.

    `concession` says what kind of change it was: a hedge (from asserted to hedged) is not a mere
    rewording, and neither is a claim that stays as it was and only cites something else.
    """
    found = []

    def add(what, action, concession, old, new):
        found.append(
            {
                "participant": pid,
                "round": number,
                "what": what,
                "action": action,
                "concession": concession,
                "before": old,
                "after": new,
            }
        )

    def show(item):
        return {"text": item.text, "status": item.status}

    def cited(item):
        return item and item.model_copy(
            update={"basis": [validation.qualified(ref, pid) for ref in item.basis]}
        )

    for name, old in before.statements.items():
        new = after.statements[name]
        if name in after.retracted - before.retracted:
            add(name, "retracted", "retracted", show(old), None)
        elif cited(new) != cited(old):
            hedged = old.status in validation.ASSERTED and new.status not in validation.ASSERTED
            kind = "hedged" if hedged else "support" if show(old) == show(new) else "revised"
            add(name, "revised", kind, show(old), show(new))
    old, new = before.answer, after.answer
    if (cited(old), before.inconclusive_reason) != (cited(new), after.inconclusive_reason):
        if old and new:
            kind = "support" if old.text == new.text else "revised"
        else:
            kind = "withdrawn" if old else "given" if new else "reason"
        add("answer", "revised" if new else "withdrawn", kind, old and old.text, new and new.text)
    return found


def withdrawals(pid: str, number: int, record: Record, value) -> list[dict]:
    """Challenges that a participant took back when they were challenged themselves."""
    taken = dict.fromkeys(
        record.entries[reply.challenge].target
        for reply in value.replies
        if reply.action == "retract" and record.entries[reply.challenge].target in record.entries
    )
    return [
        {
            "participant": pid,
            "round": number,
            "what": ref.removeprefix(f"{pid}."),
            "action": "withdrawn",
            "concession": "challenge",
            "before": record.entries[ref].challenge.text,
            "after": None,
        }
        for ref in taken
    ]
