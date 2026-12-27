"""The structured result: everything the report shows, derived from the sealed record."""

from . import validation
from .contracts import REMOTE_PROVIDERS, SCHEMA_VERSION, UNQUOTED_KINDS, ParticipantSpec
from .evidence import digest
from .validation import Record

LIMITATIONS = [
    "Labels are assigned by models. The program checked that quotes occur in the input and that references exist, not that any statement is true or follows from its quote.",
    "The program cannot tell whether a statement follows from its quote, not even when the quote drops a negation. That is why the whole sentence is shown whenever a quote leaves part of it out.",
    "What counts as an event, a belief or an assumption in your input was decided by the clerk, which is a model unless the ledger was supplied. A wrong classification there makes everything computed from it wrong.",
    'Numbers are not a reason to reject a reply. The program lists numbers written in digits that it could not find in the input. It does not detect numbers written as words ("ninety percent") or in other numeral systems, does not check challenges and replies, and cannot tell whether a number that does occur is attached to the right thing.',
    "Requests were isolated in this process. Shared training data, provider-side state and prompt injection remain possible; agreement between participants is not confirmation.",
    "The synthesizer is a fallible model. The answer, the dissents, the disagreements and the suggestions are its own prose.",
    "Participant programs on this machine run as you, and the engine does not sandbox them. Replies of a stage are written only when all of its calls have ended, but a local program is trusted not to read other files, such as earlier runs.",
    "Artifacts are access-controlled local files. They are not encrypted or signed.",
]
CACHE_KEYS = ("cache_creation_input_tokens", "cache_read_input_tokens")
# These report cached input apart from input_tokens; others already include it there.
CACHE_APART = frozenset({"claude_cli", "anthropic"})


def build(run, record: Record, ledger, synthesis, trace) -> dict:
    case = run.case
    return {
        "schema_version": SCHEMA_VERSION,
        "run_id": run.run_id,
        "status": "complete",
        "simulated": run.simulated,
        "synthetic_input": case.synthetic,
        "degraded": bool(run.failures),
        "failures": run.failures,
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
            "source": "caller" if case.ledger else run.settings.clerk.id,
            "restated_question": ledger.restated_question,
            "ambiguities": ledger.ambiguities,
            "items": [
                {
                    "id": item.id,
                    "kind": item.kind,
                    "text": item.text,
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
                for item in ledger.items
            ],
        },
        "calculations": record.calculations,
        "participants": [_participant(run, record, spec) for spec in run.settings.participants],
        "shared_roles": _shared_roles(run),
        "model_notes": _model_notes(run),
        "challenges": [
            {
                **entry.challenge.model_dump(mode="json"),
                "quotes": validation.locations(record, entry.challenge.quotes),
                "ref": entry.ref,
                "raised_by": entry.author,
                "round": entry.round,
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
        "trace": trace,
        "calls": [_call(outcome) for outcome in run.outcomes],
        "totals": _totals(run),
        "data_egress": _egress(run),
        "limitations": LIMITATIONS,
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
    """Where the clerk or the synthesizer is the same provider as somebody it reads."""
    reported = {}
    for outcome in run.outcomes:
        found = reported.setdefault(outcome.job.spec.id, set())
        found |= {m["reported_model"] for m in outcome.attempts if m["reported_model"]}
    roles = [("synthesizer", run.settings.synthesizer)]
    if not run.case.ledger:
        roles.insert(0, ("clerk", run.settings.clerk))
    return [
        {
            "role": role,
            "participant": other.id,
            "provider": spec.provider,
            "same_requested_model": spec.model == other.model,
            "requested_model": spec.model,
            # None: at least one of the two was never named by the provider.
            "same_reported_model": reported[spec.id] == reported[other.id]
            if reported.get(spec.id) and reported.get(other.id)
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
    """What a rebuttal actually altered, computed rather than claimed."""
    found = []

    def add(what, action, old, new):
        found.append(
            {
                "participant": pid,
                "round": number,
                "what": what,
                "action": action,
                "before": old,
                "after": new,
            }
        )

    def show(item):
        return {"text": item.text, "status": item.status}

    for name, old in before.statements.items():
        if name in after.retracted - before.retracted:
            add(name, "retracted", show(old), None)
        elif after.statements[name] != old:
            add(name, "revised", show(old), show(after.statements[name]))
    old = before.answer.text if before.answer else None
    new = after.answer.text if after.answer else None
    if (before.answer, before.inconclusive_reason) != (after.answer, after.inconclusive_reason):
        add("answer", "revised" if new else "withdrawn", old, new)
    return found
