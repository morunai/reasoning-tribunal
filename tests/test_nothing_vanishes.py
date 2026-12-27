"""Findings of an independent review: ways in which an objection or a claim's history got lost."""

import json
import threading
import time

import pytest

from reasoning_tribunal import protocol
from reasoning_tribunal import validation as v
from reasoning_tribunal.contracts import Completion
from reasoning_tribunal.evidence import TribunalError, canonical
from reasoning_tribunal.jobs import JobManager
from reasoning_tribunal.mcp_server import inspect_run
from reasoning_tribunal.protocol import load_result, run_inquiry, verify_run

from .conftest import make_settings, tamper
from .test_protocol import ProviderError, Spy, events, fails, go, load
from .test_report import section
from .test_synthesis_audit import LOST, objecting, objection, roles, script, standing
from .test_validation import (  # noqa: F401 - fixtures
    base,
    ch,
    fi,
    rebuttal,
    record,
    rejected,
    review,
    st,
    synthesis,
)

NAME = "not repeated"


def attempts(role, *changes):
    """One change of the script's reply for each attempt of a role; the last one repeats."""

    def hook(spec, request, nth):
        if request.role == role:
            return changes[min(nth, len(changes)) - 1]
        return None

    return hook


def both(*hooks):
    def hook(spec, request, nth):
        return next((found for h in hooks if (found := h(spec, request, nth))), None)

    return hook


def objections(folder):
    return {x["id"]: x for x in load_result(folder)["audit"]["objections"]}


def verified(folder):
    return verify_run(folder)["status"] == "verified"


# ---------------------------------------------------------------- 1a: evidence


def test_whatever_the_program_hands_the_auditor_is_accepted_as_evidence(case, tmp_path):
    """bo withdraws its answer and a statement; ada withdraws a challenge."""

    def hook(spec, request, nth):
        if request.role == "review" and spec.id == "bo":
            return lambda value: value["challenges"].append(ch("X9", "ada.X1"))
        if request.role == "rebuttal" and spec.id == "ada":
            return lambda value: value["replies"][-1].update(action="retract")
        if request.role == "rebuttal" and spec.id == "bo":
            return lambda value: value.update(answer=None, inconclusive_reason="Taken back.")
        if request.role == "audit":
            handed = refs_in(json.loads(request.user))
            assert {"bo.answer", "bo.S3", "ada.X1", "ada.C1", "bo.r1.X9"} <= handed
            return objecting(
                *(objection(f"O{n}", evidence=[ref]) for n, ref in enumerate(sorted(handed), 1))
            )
        return None

    folder, spy = go(case, tmp_path, hook)
    assert [r.role for _, r in spy.calls].count("audit") == 1  # accepted as it was
    assert len(objections(folder)) > 20 and verified(folder)


def refs_in(data) -> set:
    """Every reference to the record in a payload; F1 and the like belong to the synthesis."""
    found, stack = set(), [data]
    while stack:
        item = stack.pop()
        if isinstance(item, dict):
            for key, value in item.items():
                if key in {"ref", "target"}:
                    found.add(value)
                if key in {"basis", "derived_from"}:
                    found |= set(value)
                stack.append(value)
        elif isinstance(item, list):
            stack.extend(item)
    return {ref for ref in found if not ref.startswith("F")}


# ---------------------------------------------------------------- 1b: rejected audits

BAD = objection("O1", "F9")  # there is no F9: the reply is rejected
REAL = objection("O2", "answer", "critical")


def test_an_objection_lost_to_a_formal_error_still_stands(case, tmp_path):
    folder, spy = go(case, tmp_path, attempts("audit", objecting(BAD, REAL), None))
    assert roles(spy) == ["synthesis", "audit", "audit"]
    result = load_result(folder)
    assert result["synthesis_status"] == "contested" and result["audit"]["answer_contested"]
    [(name, kept)] = objections(folder).items()
    assert (name, kept["outcome"], kept["standing"]) == ("audit1.attempt1.O2", NAME, True)
    answer = section((folder / "report.md").read_text(), "Contested answer")
    assert REAL["text"] in answer and "raised in a rejected reply and not repeated" in answer
    assert verified(folder)


@pytest.mark.parametrize(
    ("second", "kept"),
    [
        ([REAL], []),
        ([REAL | {"text": REAL["text"].upper() + "!", "id": "O7"}], []),  # the same words
        ([REAL | {"text": "Said in other words."}], ["audit1.attempt1.O2"]),  # shown twice
        ([REAL | {"severity": "note"}], ["audit1.attempt1.O2"]),  # played down
        ([REAL | {"issue": "other"}], ["audit1.attempt1.O2"]),
        ([REAL | {"target": "synthesis"}], ["audit1.attempt1.O2"]),
    ],
)
def test_what_counts_as_repeating_an_objection(case, tmp_path, second, kept):
    hook = attempts("audit", objecting(BAD, REAL), objecting(*second))
    folder, _ = go(case, tmp_path, hook)
    assert [name for name in objections(folder) if "attempt" in name] == kept
    assert verified(folder)


def test_another_objection_to_the_same_target_does_not_replace_one(case, tmp_path):
    """The acceptance tester's case: a stray key costs a reply, and with it a critical objection."""
    same = {"target": "answer", "issue": "misrepresents_record"}
    denied = objection(
        severity="critical",
        evidence=["ada.S1"],
        text="The keeper denied issuing clearance.",
        **same,
    )
    lamp = objection(evidence=["bo.S2"], text="The lamp test is missing.", **same)

    def stray(value):
        objecting(denied)(value)
        value["comment"] = "An extra key."

    folder, spy = go(case, tmp_path, attempts("audit", stray, objecting(lamp)))
    assert roles(spy) == ["synthesis", "audit", "audit", "repair", "reaudit"]
    result, kept = load_result(folder), objections(folder)
    assert kept["audit1.O1"]["outcome"] == "resolved"  # the lamp test
    lost = kept["audit1.attempt1.O1"]
    assert (lost["text"], lost["outcome"], lost["standing"]) == (denied["text"], NAME, True)
    assert result["synthesis_status"] == "contested" and result["audit"]["answer_contested"]
    assert denied["text"] in section((folder / "report.md").read_text(), "Contested answer")
    assert verified(folder)


def test_another_challenge_to_the_same_target_does_not_replace_one(case, tmp_path):
    first = ch("X1", "ada.S2", "critical") | {"text": "It rests on mind reading."}
    second = ch("X1", "ada.S2") | {"text": "It ignores the Friday event."}

    def stray(value):
        value.update(challenges=[first, second | {"id": "X2"}], comment="An extra key.")

    def hook(spec, request, nth):
        if (request.role, spec.id) == ("review", "bo"):
            return stray if nth == 1 else lambda value: value.update(challenges=[second])
        return None

    folder, _ = go(case, tmp_path, hook)
    listed = load_result(folder)["digest"]["unrepeated_challenges"]
    assert [(x["target"], x["text"]) for x in listed] == [("ada.S2", first["text"])]
    assert verified(folder)


def test_objections_survive_when_every_attempt_is_rejected(case, tmp_path):
    first = objecting(BAD, REAL, objection("O3", "F1", evidence=["ada.S99"]))
    folder, spy = go(case, tmp_path, attempts("audit", first, objecting(BAD, REAL), "{}"))
    assert roles(spy).count("audit") == 3 and "repair" not in roles(spy)
    result = load_result(folder)
    assert result["synthesis_status"] == "unaudited" and result["degraded"]
    # Once, from the last attempt that said it; O3 was not valid by itself.
    assert list(objections(folder)) == ["audit1.attempt2.O2"]
    report = (folder / "report.md").read_text()
    assert REAL["text"] in section(report, "Contested answer")
    assert "obody checked" not in report
    status = inspect_run(JobManager(folder.parent, frozenset()), folder.name)
    assert "obody checked" not in status["next"] and "1 critical" in status["next"]
    assert verified(folder)


def test_text_around_a_reply_does_not_silence_it(case, tmp_path):
    wrapped = (
        "My audit:\n" + json.dumps({"objections": [REAL], "faithful_reason": None}) + "\nDone."
    )
    folder, _ = go(case, tmp_path, attempts("audit", wrapped, None))
    assert list(objections(folder)) == ["audit1.attempt1.O2"] and verified(folder)


def test_an_unknown_address_is_not_carried_over(case, tmp_path):
    leak = objection("O3", "F1", text="Written by owner@leak.example.")
    folder, _ = go(case, tmp_path, attempts("audit", objecting(REAL, leak), None))
    assert list(objections(folder)) == ["audit1.attempt1.O2"]
    assert "leak.example" not in (folder / "result.json").read_text()


def test_a_verdict_that_flips_after_a_formal_rejection_does_not_count(case, tmp_path):
    hook = both(
        script(audit=objecting(REAL)),
        attempts("reaudit", standing("O2", new=[objection("O1", "F9")]), None),
    )
    folder, _ = go(case, tmp_path, hook)
    result = load_result(folder)
    [kept] = result["audit"]["objections"]
    assert kept["outcome"] == "verdict changed" and kept["standing"]
    assert kept["verdict"]["verdict"] == "resolved"
    assert kept["earlier_verdict"]["verdict"] == "stands"
    assert result["synthesis_status"] == "contested"
    answer = section((folder / "report.md").read_text(), "Contested answer")
    assert "the verdict changed only after that rejection" in answer
    assert verified(folder)


def test_a_second_audit_that_is_never_usable_keeps_what_it_said(case, tmp_path):
    late = objection("O3", "F1")
    reply = standing("O2", new=[objection("O1", "F9"), late])
    folder, _ = go(case, tmp_path, script(audit=objecting(REAL), reaudit=reply))
    result = load_result(folder)
    assert result["synthesis_status"] == "unaudited"
    kept = {name: x["outcome"] for name, x in objections(folder).items()}
    assert kept == {"audit1.O2": "stands", "audit2.attempt3.O3": NAME}
    assert verified(folder)


def test_what_a_rejected_audit_said_cannot_be_edited_out(case, tmp_path):
    folder, _ = go(case, tmp_path, attempts("audit", objecting(BAD, REAL), None))
    result = load(folder, "result.json")
    result["audit"]["objections"] = []
    tamper(folder, "result.json", (canonical(result) + "\n").encode())
    with pytest.raises(TribunalError, match="Replay mismatch: result.json"):
        verify_run(folder)


# ---------------------------------------------------------------- 1c, 1d: reviews and repairs


def test_a_challenge_lost_to_a_formal_error_is_listed(case, tmp_path):
    lost = ch("X1", "ada.answer", "critical") | {"text": "It rests on mind reading."}
    invented = ch("X2", "ada.S1", quotes=["He slammed the door"])
    said = "SIMULATED: a scripted objection to a statement held as inference."
    kept = ch("X3", "ada.S2") | {"text": said}  # what the corrected review says as well

    def first(value):
        value["challenges"] = [lost, invented, kept, ch("X4", "ada.S4", "note")]

    def hook(spec, request, nth):
        return first if (request.role, spec.id, nth) == ("review", "bo", 1) else None

    folder, spy = go(case, tmp_path, hook)  # the corrected review challenges S2 and S3
    result = load_result(folder)
    assert result["digest"]["unrepeated_challenges"] == [
        {
            "raised_by": "bo",
            "round": 1,
            "attempt": 1,
            "target": "ada.answer",
            "severity": "critical",
            "issue": "mind_reading",
            "text": "It rests on mind reading.",
        }
    ]
    held = section((folder / "report.md").read_text(), "What the participants hold")
    heading = "### Raised in a rejected reply and not repeated"
    assert held.index(heading) < held.index("It rests on mind reading.")
    # No obligation, no entry, no effect on any count.
    assert not any(c["target"] == "ada.answer" for c in result["challenges"])
    asked = next(json.loads(r.user) for s, r in spy.calls if (s.id, r.role) == ("ada", "rebuttal"))
    assert {c["target"] for c in asked["challenges_to_answer"]} == {"ada.S2", "ada.S3"}
    assert verified(folder)


@pytest.mark.parametrize("role", ["assessment", "review", "synthesis", "audit", "reaudit"])
def test_critics_are_not_told_to_drop_anything(case, tmp_path, role):
    first = attempts(role, "{}", None)
    folder, spy = go(case, tmp_path, both(first, script(audit=objecting(REAL))))
    [told, *_] = [
        json.loads(r.user)["repair"]["instruction"]
        for _, r in spy.calls
        if r.role == role and '"repair"' in r.user
    ]
    critic = role in {"review", "audit", "reaudit"}
    assert ("keep every challenge or objection you still hold" in told) == critic
    assert ("drop a claim" in told) != critic


# ---------------------------------------------------------------- 2: withdrawn challenges


@pytest.fixture
def withdrawn(record):  # noqa: F811
    """bo challenged ada's own challenge, and ada took it back."""
    after = record.with_review("bo", 1, review(ch("X1", "ada.X1", "critical")))
    value = rebuttal([("bo.r1.X1", "retract")], basis=["S2"])
    v.check_rebuttal(after, "ada", 1, value)
    return after.with_rebuttal("ada", value)


def test_a_challenge_to_a_withdrawn_challenge_is_settled(withdrawn):
    raised, against = (withdrawn.entries[ref] for ref in ("ada.X1", "bo.r1.X1"))
    assert withdrawn.resolution(raised) == "withdrawn"
    assert withdrawn.resolution(against) == "target withdrawn"
    assert not withdrawn.standing(raised) and not withdrawn.standing(against)
    # Nor does anybody have to answer for it later.
    later = withdrawn.with_review("bo", 2, review(ch("X1", "ada.X1")))
    assert later.aimed_at("ada", 2) == []
    assert later.resolution(later.entries["bo.r2.X1"]) == "target withdrawn"


def test_a_withdrawn_challenge_is_listed_as_taken_back(case, tmp_path):
    def hook(spec, request, nth):
        if request.role == "review" and spec.id == "bo":
            return lambda value: value["challenges"].append(ch("X9", "ada.X1", "critical"))
        if request.role == "rebuttal" and spec.id == "ada":
            return lambda value: value["replies"][-1].update(action="retract")
        return None

    folder, spy = go(case, tmp_path, hook)
    result = load_result(folder)
    [change] = [c for c in result["digest"]["concessions"] if c["concession"] == "challenge"]
    assert (change["participant"], change["what"]) == ("ada", "X1")
    assert not {"ada.X1", "bo.r1.X9"} & set(result["trace"]["standing_challenges"])
    held = section((folder / "report.md").read_text(), "What the participants hold")
    assert "- **ada** withdrew its challenge X1 (round 1)" in held
    assert "reinstated" not in json.dumps(result["challenges"])
    told = next(json.loads(r.user) for _, r in spy.calls if r.role == "audit")
    assert "ada.X1" in {x["ref"] for x in told["withdrawn_or_hedged"]}
    assert verified(folder)


# ---------------------------------------------------------------- 3, 4: which list


def test_a_challenge_to_a_peers_premise_is_a_disagreement(case, tmp_path):
    def raise_(value):
        value["challenges"] = [ch("X1", "ada.C1"), ch("X2", "bo.C1"), ch("X3", "framing")]

    def hook(spec, request, nth):
        return raise_ if (request.role, spec.id) == ("review", "bo") else None

    folder, spy = go(case, tmp_path, hook)
    result = load_result(folder)
    assert [d["ref"] for d in result["digest"]["disagreements"]] == ["bo.r1.X1"]
    report = (folder / "report.md").read_text()
    disagreements = section(report, "What the participants hold").split("### Open disagreements")[1]
    assert "**bo.r1.X1**, bo against ada.C1" in disagreements
    against = section(report, "Standing challenges")
    assert "- **bo.r1.X1** against" not in against
    assert "- **bo.r1.X2** against bo.C1" in against and "- **bo.r1.X3** against" in against
    assert not any(s.id == "ada" and r.role == "rebuttal" for s, r in spy.calls)


def test_a_conceded_and_reworded_claim_is_not_an_open_disagreement(case, tmp_path):
    def reworded(value):
        value["replies"][0]["action"] = "revise"
        value["revised_statements"] = [st("S2", "inference", basis=["C1"], text="More carefully.")]

    def hook(spec, request, nth):
        return reworded if (request.role, spec.id) == ("rebuttal", "ada") else None

    folder, _ = go(case, tmp_path, hook)
    result = load_result(folder)
    found = result["digest"]
    assert found["disagreements"] == []
    assert [d["ref"] for d in found["conceded_and_reworded"]] == ["bo.r1.X1"]
    held = section((folder / "report.md").read_text(), "What the participants hold")
    assert "- None standing." in held.split("### Open disagreements")[1].split("###")[0]
    assert "bo.r1.X1" in held.split("### Conceded and reworded, not re-examined")[1]
    # It stands for every count and rule, as before.
    assert "bo.r1.X1" in result["trace"]["answer"]["serious_challenges_in_record"]
    assert result["synthesis"]["findings"][1]["contested"]


# ---------------------------------------------------------------- 5: claims that come back

CLAIM = "Synthetic statement S2."  # ada's


@pytest.fixture
def disputed(record):  # noqa: F811
    after = record.with_review("bo", 1, review(ch("X1", "ada.S2", "critical")))
    return after.with_rebuttal("ada", rebuttal([("bo.r1.X1", "defend")], basis=["S2"]))


@pytest.fixture
def retracted(record):  # noqa: F811
    after = record.with_review("bo", 1, review(ch("X1", "ada.S2", "critical")))
    return after.with_rebuttal(
        "ada", rebuttal([("bo.r1.X1", "retract")], retracted=["S2"], basis=["S1"])
    )


def test_a_retracted_claim_cannot_return_as_a_finding(retracted):
    for words in (CLAIM, "synthetic STATEMENT s2"):
        value = synthesis(fi("F1", "inference", ["ada.C2"], text=words, contested=True))
        rejected(
            "F1 is word for word the text of ada.S2, which was taken back",
            v.check_synthesis,
            retracted,
            value,
        )
    # Only the whole text is compared. The rest is the auditor's.
    longer = synthesis(fi("F1", "inference", ["ada.C2"], text=CLAIM + " Leave."))
    v.check_synthesis(retracted, longer)


def test_a_disputed_claim_returns_only_as_contested(disputed):
    plain = synthesis(fi("F1", "inference", ["ada.C2"], text=CLAIM))
    rejected(
        "F1 must be contested: standing challenge bo.r1.X1", v.check_synthesis, disputed, plain
    )
    marked = synthesis(fi("F1", "inference", ["ada.C2"], text=CLAIM, contested=True))
    v.check_synthesis(disputed, marked)
    traced = v.trace(disputed, marked)["findings"]["F1"]
    assert "bo.r1.X1" in traced["serious_challenges"]
    assert "ada.S2" in {x["ref"] for x in traced["statements"]}


def test_the_wording_that_was_challenged_counts_after_a_rewording(record):  # noqa: F811
    after = record.with_review("bo", 1, review(ch("X1", "ada.S2")))
    revised = [st("S2", "inference", basis=["C1"], text="Reworded.")]
    after = after.with_rebuttal("ada", rebuttal([("bo.r1.X1", "revise")], revised=revised))
    for words in (CLAIM, "Reworded."):
        value = synthesis(fi("F1", "inference", ["ada.C2"], text=words))
        rejected("F1 must be contested", v.check_synthesis, after, value)


def test_a_hedged_claim_brings_its_hedge_along(record):  # noqa: F811
    after = record.with_rebuttal("ada", rebuttal(revised=[st("S2", text="Perhaps.")]))
    value = synthesis(fi("F1", "inference", ["ada.C1"], text=CLAIM))
    v.check_synthesis(after, value)
    traced = v.trace(after, value)["findings"]["F1"]
    assert (traced["floor"], traced["floor_source"]) == ("speculation", "ada.S2")
    rejected(
        "open question 1 is word for word the text of ada.S2, which was hedged",
        v.check_synthesis,
        after,
        synthesis(fi("F1", "speculation", ["ada.C1"]), open_questions=[CLAIM]),
    )


def told(record_, finding, **changes):
    v.check_synthesis(record_, synthesis(finding, **changes))


ANSWER = {"answer": {"text": CLAIM, "basis": ["F1"]}, "inconclusive_reason": None}
STEP = {"next_steps": [{"text": CLAIM, "basis": ["F1"]}]}


@pytest.mark.parametrize(("change", "where"), [(ANSWER, "answer"), (STEP, "next step 1")])
def test_answers_and_steps_need_a_contested_finding_beneath(disputed, retracted, change, where):
    unrelated = fi("F1", "inference", ["ada.C1"])
    rejected(f"{where} is word for word", told, retracted, unrelated, **change)
    rejected(f"{where} is word for word.*bo.r1.X1", told, disputed, unrelated, **change)
    told(disputed, fi("F1", "inference", ["ada.S2"], contested=True), **change)


def test_a_missing_answer_cannot_be_explained_by_such_a_claim(record, disputed, retracted):  # noqa: F811
    finding = fi("F1", "inference", ["ada.C1"])
    hedged = record.with_rebuttal("ada", rebuttal(revised=[st("S2", text="Perhaps.")]))
    for state, how in ((disputed, "disputed"), (retracted, "retracted"), (hedged, "hedged")):
        match = f"inconclusive_reason is word for word the text of ada.S2, which was {how}"
        rejected(match, told, state, finding, inconclusive_reason=CLAIM)
        told(state, finding, inconclusive_reason="It is open whether that is so.")


@pytest.mark.parametrize("key", ["open_questions", "change_conditions"])
def test_fields_without_a_basis_cannot_carry_such_a_claim(disputed, retracted, key):
    finding = fi("F1", "inference", ["ada.C1"])
    rejected("word for word.*which was disputed", told, disputed, finding, **{key: [CLAIM]})
    rejected("word for word.*which was retracted", told, retracted, finding, **{key: [CLAIM]})
    told(disputed, finding, **{key: ["Whether that is so."]})


def test_a_withdrawn_answer_cannot_return_as_the_answer(record):  # noqa: F811
    after = record.with_rebuttal("ada", rebuttal(basis=None))
    after = after.with_rebuttal("bo", rebuttal(basis=["S1"], answer="Something else."))
    change = {"answer": {"text": "An answer.", "basis": ["F1"]}, "inconclusive_reason": None}
    finding = fi("F1", "inference", ["ada.C1"])
    rejected("answer is word for word the text of ada.answer", told, after, finding, **change)


def test_a_claim_somebody_else_still_makes_may_be_repeated_from_them(retracted):
    bo = retracted.members["bo"]
    same = rebuttal(revised=[st("S1", "inference", basis=["C1"], text=CLAIM)])
    both_ = retracted.with_rebuttal("bo", same)
    told(both_, fi("F1", "inference", ["bo.S1"], text=CLAIM))
    rejected("taken back", told, both_, fi("F1", "inference", ["bo.C1"], text=CLAIM))
    assert bo.statements["S1"].text != CLAIM


def test_the_auditor_is_told_exactly_what_the_program_checks(case, tmp_path):
    _, spy = go(case, tmp_path)
    system = " ".join(next(r.system for _, r in spy.calls if r.role == "audit").split())
    assert "recognizes such a claim only by identical words" not in system
    assert "is not, word for word, the whole text of such a claim" in system
    assert "the reason for having none" in system
    assert "reworded, or that is copied into a longer text, is yours to find" in system


# ---------------------------------------------------------------- 7: limits


def sizes(case, tmp_path, hook):
    _, spy = go(case, tmp_path / "probe", hook)
    return {r.role: protocol.prompts.request_bytes(r) for _, r in spy.calls}


@pytest.mark.parametrize("role", ["audit", "repair", "reaudit"])
def test_an_audit_that_does_not_fit_costs_the_audit_not_the_run(case, tmp_path, role):
    # A long objection makes only the calls after it large; a long response only the last.
    long = "word " * 700

    def respond(value):
        value["responses"][0]["text"] = long
        value["synthesis"]["change_conditions"] = [long, long]

    def many(value):
        value["change_conditions"] = [long] * 3

    wordy = {
        "audit": script(synthesis=many),
        "repair": script(
            audit=objecting(*(REAL | {"id": f"O{n}", "text": long} for n in range(3)))
        ),
        "reaudit": script(audit=objecting(REAL), repair=respond),
    }[role]
    found = sizes(case, tmp_path, wordy)
    settings = make_settings(input_byte_budget=found[role] - 1)
    assert all(size < found[role] for name, size in found.items() if name in EARLIER[role])
    folder, spy = go(case, tmp_path / "real", wordy, settings)
    assert role not in roles(spy)
    result = load_result(folder)
    assert result["degraded"] and result["failures"][-1]["kind"] == "too_large"
    assert result["synthesis_status"] == ("unaudited" if role == "audit" else "contested")
    assert load(folder, "synthesis.json") == load(folder, "audit/1.synthesis.json")
    assert len(objections(folder)) == {"audit": 0, "repair": 3, "reaudit": 1}[role]
    assert verified(folder)


EARLIER = {
    "audit": ["assessment", "review", "rebuttal", "synthesis"],
    "repair": ["assessment", "review", "rebuttal", "synthesis", "audit"],
    "reaudit": ["assessment", "review", "rebuttal", "synthesis", "audit", "repair"],
}


class Late(Spy):
    """Lets the deadline of the run pass at a chosen call."""

    def __init__(self, hook, at, how):
        super().__init__(hook)
        self.at, self.how = at, how

    def complete(self, spec, request, *, deadline, cancel):
        nth = self.roles().count(request.role) + 1
        done = super().complete(spec, request, deadline=deadline, cancel=cancel)
        if (request.role, nth) != self.at:
            return done
        if self.how == "in flight":
            cancel.wait(10)
            raise ProviderError("cancelled", "Stopped")
        # Stop just short of the deadline, so that the reply counts and the next call does not.
        time.sleep(max(0, deadline - time.monotonic() - 0.08))
        self.waiting()
        return Completion("{}", None, None, 0.0) if self.how == "rejected" else done

    waiting = staticmethod(lambda: None)


@pytest.mark.parametrize("how", ["in flight", "rejected"])
@pytest.mark.parametrize("role", ["audit", "repair", "reaudit"])
def test_a_deadline_during_the_audit_keeps_the_synthesis(case, tmp_path, monkeypatch, role, how):
    original = protocol._Live.stopped

    def stopped(port, name=None):
        # Wait out the last moments, so that a call after the late one always finds it is late.
        if late.roles()[-1:] == [role] and how == "rejected" and name and name.endswith("-a2"):
            time.sleep(max(0, port.deadline - time.monotonic()) + 0.01)
        return original(port, name)

    monkeypatch.setattr(protocol._Live, "stopped", stopped)
    late = Late(script(audit=objecting(REAL)) if role != "audit" else None, (role, 1), how)
    settings = make_settings(run_deadline_seconds=2)
    folder = run_inquiry(case, settings, tmp_path / "runs", providers=late)
    assert late.roles().count(role) == 1
    result = load_result(folder)
    assert result["degraded"] and result["synthesis"]["findings"]
    status = "contested" if role == "repair" else "unaudited"
    assert result["synthesis_status"] == status
    assert result["failures"][-1]["stage"] == role
    assert len(objections(folder)) == (role != "audit")
    cut = load(folder, "audit/deadline.json")
    assert cut["sent"] == (how == "in flight") and f"-{role}-" in cut["call"]
    monkeypatch.undo()
    assert verified(folder)
    # The excuse has to fit the run, and cannot be removed.
    tamper(
        folder, "audit/deadline.json", (canonical({**cut, "sent": not cut["sent"]}) + "\n").encode()
    )
    with pytest.raises(TribunalError):
        verify_run(folder)


def test_a_deadline_between_the_synthesis_and_its_audit(case, tmp_path, monkeypatch):
    original = protocol._Live.stopped

    def stopped(port, name=None):
        if name and "-audit-" in name:
            port.deadline = time.monotonic()
        return original(port, name)

    monkeypatch.setattr(protocol._Live, "stopped", stopped)
    # The deadline is moved, so the recorded one has to be short enough for the run to have met it.
    settings = make_settings(run_deadline_seconds=1)
    folder, spy = go(case, tmp_path, settings=settings)
    monkeypatch.undo()
    assert "audit" not in roles(spy)
    result = load_result(folder)
    assert result["synthesis_status"] == "unaudited" and result["degraded"]
    assert not any(c["role"] == "audit" for c in result["calls"])
    assert load(folder, "audit/deadline.json")["sent"] is False
    assert events(folder)[-1]["status"] == "complete" and verified(folder)


def test_a_run_cannot_claim_a_deadline_it_never_reached(case, tmp_path, monkeypatch):
    original = protocol._Live.stopped

    def stopped(port, name=None):
        if name and "-audit-" in name:
            port.deadline = time.monotonic()
        return original(port, name)

    monkeypatch.setattr(protocol._Live, "stopped", stopped)
    folder, _ = go(case, tmp_path)  # its deadline is an hour
    monkeypatch.undo()
    with pytest.raises(TribunalError, match="did not last until the deadline"):
        verify_run(folder)


def test_cancelling_during_the_audit_is_still_a_failure(case, tmp_path):
    cancel = threading.Event()

    def hook(spec, request, nth):
        if request.role == "audit":
            cancel.set()
            raise LOST

    folder, _ = fails(case, tmp_path, "cancelled", hook, cancel=cancel)
    assert load(folder, "manifest.json")["failure"]["stage"] == "audit"


# ---------------------------------------------------------------- 8, 9, 10: what is shown


def answering(value):
    value["answer"] = {"text": "Leave.", "basis": ["F2"]}
    value["inconclusive_reason"] = None


@pytest.mark.parametrize(
    ("target", "severity", "contested"),
    [
        ("answer", "critical", True),
        ("synthesis", "critical", True),
        ("F2", "critical", True),
        ("F1", "critical", False),  # the answer does not cite it
        ("step:1", "critical", False),
        ("F2", "significant", False),
    ],
)
def test_what_contests_the_answer(case, tmp_path, target, severity, contested):
    raised = objecting(objection("O1", target, severity))
    folder, _ = go(
        case, tmp_path, script(synthesis=answering, audit=raised, reaudit=standing("O1"))
    )
    assert load_result(folder)["audit"]["answer_contested"] == contested
    assert ("\n## Contested answer\n" in (folder / "report.md").read_text()) == contested


def test_an_objection_is_shown_with_the_text_it_was_about(case, tmp_path):
    def renumber(value):
        findings = value["synthesis"]["findings"]
        findings[0].update(id="F2")
        findings[1].update(id="F1")
        value["synthesis"].update(answer={"text": "Leave.", "basis": ["F2"]})

    raised = objecting(objection("O1", "F2", "critical"))
    hook = script(synthesis=answering, audit=raised, repair=renumber, reaudit=standing("O1"))
    folder, _ = go(case, tmp_path, hook)
    result = load_result(folder)
    [kept] = result["audit"]["objections"]
    first = {f["id"]: f["text"] for f in load(folder, "audit/1.synthesis.json")["findings"]}
    now = {f["id"]: f["text"] for f in result["synthesis"]["findings"]}
    assert first["F2"] != now["F2"]
    assert (kept["version"], kept["target_text"]) == ("first", first["F2"])
    answer = section((folder / "report.md").read_text(), "Contested answer")
    assert "about F2 of the first version (critical" in answer
    assert f"  - F2 then said: {first['F2']}" in answer


def test_a_standing_note_is_printed_under_the_answer(case, tmp_path):
    note = objection("O1", "answer", "note", text="The answer inverts what ada said.")
    folder, _ = go(case, tmp_path, script(audit=objecting(note)))
    result = load_result(folder)
    assert result["synthesis_status"] == "audited" and result["audit"]["standing"] == ["audit1.O1"]
    assert note["text"] in section((folder / "report.md").read_text(), "Answer")
