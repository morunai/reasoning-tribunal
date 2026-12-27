"""A scripted participant for offline demonstrations and tests. It does not reason.

It follows every rule of the protocol on any input, so a run exercises the whole machine.
Its behaviour depends on `spec.model`:

- contains "against", or ends in "b": leans against, reads the context as a belief, concedes
  challenges;
- contains "abstain", or ends in "c": gives no answer, qualifies challenges;
- anything else: leans in favour, defends its statements.

Its synthesis never answers and never counts votes. Its audit never objects: a test that needs an
objection puts one in, and the scripted repair and second audit then follow the protocol.
"""

import json
import re

from .contracts import Completion, ProviderError
from .evidence import canonical
from .quoting import Source, normalize

TAG = "SIMULATED: "


def _stance(model: str | None) -> str:
    model = model or ""
    if "against" in model or model.endswith("b"):
        return "against"
    if "abstain" in model or model.endswith("c"):
        return "abstain"
    return "for"


def _passage(text: str) -> str | None:
    """A verbatim passage that can be quoted, preferring one without a heading mark."""
    source, fallback = Source("", False, text), None
    for line in text.split("\n"):
        line = line.strip()
        for quote in (re.split(r"(?<=[.!?])\s+", line)[0], line):
            if len(quote) > 2000:
                quote = (quote[:2000].rsplit(maxsplit=1) or [""])[0]
            if 10 <= len(quote) <= 2000 and source.spans(normalize(quote)):
                if not quote.startswith("#"):
                    return quote
                fallback = fallback or quote
                break
    return fallback


class MockProvider:
    def complete(self, spec, request, *, deadline, cancel) -> Completion:
        if cancel.is_set():
            raise ProviderError("cancelled", "The call was cancelled")
        reply = getattr(self, "_" + request.role)(
            json.loads(request.user), _stance(spec.model), spec
        )
        return Completion(canonical(reply), spec.model or "mock", None, 0.0)

    def _premises(self, data, stance):
        if "ledger" in data:
            return []  # the user has classified the evidence
        items, given = [], data["input"]

        def add(kind, text, quote=None):
            quotes = [quote] if quote else []
            items.append(
                {"id": f"C{len(items) + 1}", "kind": kind, "text": TAG + text, "quotes": quotes}
            )

        if quote := _passage(given["context"]):
            kind = "stated_belief" if stance == "against" else "reported_event"
            add(kind, "a passage of the context, picked by position.", quote)
        if quote := _passage(given["question"]):
            add("stated_belief", "a passage of the question, picked by position.", quote)
        for doc in given["documents"]:
            if quote := _passage(doc["text"]):
                add("document_statement", "a passage of a document, picked by position.", quote)
        add("implied_assumption", "a placeholder for something the question takes for granted.")
        return items

    def _assessment(self, data, stance, spec):
        given, premises = data["input"], self._premises(data, stance)
        known = [(item["id"], item["kind"]) for item in premises] or [
            (item["ref"], item["kind"]) for item in data["ledger"]["items"]
        ]
        heard = _passage(given["context"]) or _passage(given["question"])
        written = next((q for doc in given["documents"] if (q := _passage(doc["text"]))), None)
        first = "documented" if written else "user_reported" if heard else "unresolved"
        quote = written or heard
        target = next(
            (ref for ref, kind in known if kind in {"implied_assumption", "stated_belief"}),
            known[0][0],
        )

        def statement(number, text, status, quotes, basis):
            return {
                "id": f"S{number}",
                "text": TAG + text,
                "status": status,
                "quotes": quotes,
                "basis": basis,
            }

        answers = {
            "for": "a scripted lean in favour of what the question proposes.",
            "against": "a scripted lean against what the question proposes.",
        }
        answer = answers.get(stance)
        return {
            "restated_question": TAG + "the question was not interpreted.",
            "premises": premises,
            "ambiguities": [TAG + "no ambiguity was looked for."],
            "statements": [
                statement(1, "a passage found in the input.", first, [quote] if quote else [], []),
                statement(
                    2,
                    f"a scripted step from the input ({stance}).",
                    "inference",
                    [],
                    ["S1", target],
                ),
                statement(3, "a scripted guess with nothing behind it.", "speculation", [], []),
                statement(
                    4, "the choice depends on priorities.", "value_judgment", [], ["framing"]
                ),
            ],
            "challenges": [
                {
                    "id": "X1",
                    "target": target,
                    "issue": "hidden_assumption",
                    "severity": "significant",
                    "text": TAG + "a scripted challenge to a premise.",
                    "quotes": [],
                },
                {
                    "id": "X2",
                    "target": "framing",
                    "issue": "scope_or_framing",
                    "severity": "note",
                    "text": TAG + "the question may leave out options.",
                    "quotes": [],
                },
            ],
            "alternative_readings": [TAG + "the opposite reading was not examined."],
            "answer": {"text": TAG + answer, "basis": ["S2"]} if answer else None,
            "inconclusive_reason": None if answer else TAG + "this script gives no answer.",
            "change_conditions": [TAG + "a real examination."],
            "confidence": "low",
            "numeric_claims": [
                {"calculation_id": c["id"], "value": c["value"], "unit": c["unit"]}
                for c in data["calculations"]["results"]
            ],
        }

    def _review(self, data, stance, spec):
        challenges, agreements = [], []
        already = {a["target"] for a in data["agreements"] if a["by"] == spec.id}
        for reading in data["assessments"]:
            if reading["participant"] == spec.id:
                continue
            live = [s for s in reading["statements"] if s["state"] != "retracted"]
            for status, severity in (("inference", "significant"), ("speculation", "note")):
                if target := next((s for s in live if s["status"] == status), None):
                    challenges.append(
                        {
                            "id": f"X{len(challenges) + 1}",
                            "target": target["ref"],
                            "issue": "status_inflation"
                            if status == "inference"
                            else "unsupported_premise",
                            "severity": severity,
                            "text": TAG + f"a scripted objection to a statement held as {status}.",
                            "quotes": [],
                        }
                    )
            agreements += [
                {"target": s["ref"], "text": TAG + "a scripted agreement with a quotation."}
                for s in live
                if s["id"] == "S1" and s["ref"] not in already
            ]
        return {
            "agreements": agreements,
            "challenges": challenges,
            "shared_blind_spots": [TAG + "every scripted reading used the same input."],
            "no_challenge_reason": None if challenges else TAG + "nothing left to object to.",
        }

    def _rebuttal(self, data, stance, spec):
        mine = next(a for a in data["assessments"] if a["participant"] == data["you_are"])
        statements = {s["ref"]: s for s in mine["statements"]}
        action = {"for": "defend", "against": "revise", "abstain": "qualify"}[stance]
        replies, revised, retracted = [], {}, set()
        for item in data["challenges_to_answer"]:
            target, now = statements.get(item["target"]), action
            if now == "revise":
                if target and target["status"] == "inference":
                    revised[target["id"]] = {
                        **{k: target[k] for k in ("id", "quotes", "basis")},
                        "text": TAG + "the inference, conceded to be a guess.",
                        "status": "speculation",
                    }
                elif target and target["id"] == "S3" and "S3" not in revised:
                    retracted.add("S3")
                    now = "retract"
                else:
                    now = "defend"
            replies.append(
                {
                    "challenge": item["ref"],
                    "action": now,
                    "text": TAG + f"a scripted reply ({now}).",
                }
            )
        return {
            "replies": replies,
            "revised_statements": list(revised.values()),
            "retracted": sorted(retracted),
            "answer": mine["answer"],
            "inconclusive_reason": mine["inconclusive_reason"],
        }

    def _synthesis(self, data, stance, spec):
        readings, disputed = data["assessments"], data["disputed_refs"]
        unusable, groundable = set(data["unusable_refs"]), data["groundable_refs"]
        findings = []

        def add(text, status, quotes, refs):
            dispute = any(ref in disputed for ref in refs)
            findings.append(
                {
                    "id": f"F{len(findings) + 1}",
                    "text": TAG + text,
                    "status": status,
                    "quotes": quotes,
                    "derived_from": refs,
                    "contested": dispute,
                    "dissent": TAG + "a scripted challenge to this still stands."
                    if dispute
                    else None,
                }
            )

        first = readings[0]["statements"][0]
        add("a passage found in the input.", first["status"], first["quotes"], [first["ref"]])
        inferred = [f"{r['participant']}.S2" for r in readings]
        inferred = [ref for ref in inferred if ref not in unusable]
        if inferred:
            grounded = any(ref in groundable for ref in inferred)
            add(
                "what the scripted readings inferred.",
                "inference" if grounded else "speculation",
                [],
                inferred,
            )
        add(
            "the choice depends on priorities.",
            "value_judgment",
            [],
            [readings[0]["statements"][3]["ref"]],
        )
        return {
            "findings": findings,
            "answer": None,
            "inconclusive_reason": TAG
            + "scripted text cannot support an answer, whether or not the scripts agree.",
            "open_questions": [TAG + "the question itself remains open."],
            "change_conditions": [TAG + "a run with real participants."],
            "next_steps": [{"text": TAG + "run it with real participants.", "basis": ["F1"]}],
        }

    def _audit(self, data, stance, spec):
        return {
            "objections": [],
            "faithful_reason": TAG + "a scripted audit; nothing was compared with the record.",
        }

    def _repair(self, data, stance, spec):
        synthesis = data["synthesis"]
        synthesis["open_questions"].append(TAG + "a scripted repair touched only this line.")
        return {
            "responses": [
                {"objection": o["id"], "action": "accept", "text": TAG + "a scripted response."}
                for o in data["objections"]
            ],
            "synthesis": synthesis,
        }

    def _reaudit(self, data, stance, spec):
        return {
            "verdicts": [
                {"objection": o["id"], "verdict": "resolved", "text": TAG + "a scripted verdict."}
                for o in data["earlier_objections"]
            ],
            "objections": [],
            "faithful_reason": TAG + "a scripted audit; nothing was compared with the record.",
        }
