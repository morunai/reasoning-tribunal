"""What the synthesizer may not decide: who holds what, and whether its own text is faithful."""

import json
import threading

import pytest

from reasoning_tribunal import validation as v
from reasoning_tribunal.contracts import Audit, Reaudit, Repair, Review
from reasoning_tribunal.evidence import TribunalError, canonical
from reasoning_tribunal.jobs import JobManager
from reasoning_tribunal.mcp_server import inspect_run, notice, summary
from reasoning_tribunal.protocol import load_result, read_status, validate_case, verify_run
from reasoning_tribunal.result import Heard, audit_outcome

from .conftest import make_settings, mock_spec, tamper
from .test_protocol import ProviderError, fails, go, load, three
from .test_report import section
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


def objection(name="O1", target="F2", severity="significant", evidence=("ada.S2",), **changes):
    return {
        "id": name,
        "target": target,
        "issue": "reintroduces_withdrawn_claim",
        "severity": severity,
        "text": f"Synthetic objection {name} to {target}.",
        "evidence": [*evidence],
        **changes,
    }


def objecting(*items):
    return lambda value: value.update(objections=[*items], faithful_reason=None)


def standing(*names, new=()):
    """A second audit in which the named objections stand and the others are resolved."""

    def change(value):
        for verdict in value["verdicts"]:
            if verdict["objection"] in names:
                verdict["verdict"] = "stands"
        value["objections"] = [*new]
        if names or new:
            value["faithful_reason"] = None

    return change


def script(**changes):
    """Alter or fail the replies of some roles, every time they are asked."""

    def hook(spec, request, nth):
        change = changes.get(request.role)
        if isinstance(change, Exception):
            raise change
        return change

    return hook


LOST = ProviderError("transport", "Connection lost")


def digest_of(record, case):  # noqa: F811
    from types import SimpleNamespace

    from reasoning_tribunal.result import record_digest

    people = [mock_spec("ada"), mock_spec("bo")]
    run = SimpleNamespace(
        settings=make_settings(participants=people), changes=[], unrepeated=[], own_agreements=[]
    )
    return record_digest(run, record, v.canonical_ledger(record))


# ---------------------------------------------------------------- agreement


@pytest.mark.parametrize(
    ("value", "problem"),
    [
        (review(agreements=["ada.C1"]), "only a statement or an answer"),
        (review(agreements=["ada.X1"]), "only a statement or an answer"),
        (review(agreements=["framing"]), "only a statement or an answer"),
        (review(agreements=["ada.S9"]), "not on the record"),
        (review(agreements=["ada.S1", "ada.S1"]), "listed twice"),
        (review(ch("X1", "ada.S2"), agreements=["ada.S2"]), "do not agree too"),
        (review(ch("X1", "ada.answer", "critical"), agreements=["ada.answer"]), "do not agree too"),
    ],
)
def test_what_cannot_be_agreed_with(record, value, problem):  # noqa: F811
    rejected(problem, v.check_review, record, value)


def test_only_agreements_with_ones_own_claims_are_taken_out(record):  # noqa: F811
    given = ["bo.S1", "ada.S1", "bo.answer", "bo.S1", "bo.C1", "bo.S99"]
    value, removed = v.without_own_agreements(record, "bo", review(agreements=given))
    assert removed == ["bo.S1", "bo.answer", "bo.S1"]
    # A premise or a name that is not on the record is an error, whoever it belongs to.
    assert [a.target for a in value.agreements] == ["ada.S1", "bo.C1", "bo.S99"]


def test_an_own_agreement_is_dropped_and_counted_not_rejected(case, tmp_path):
    def hook(spec, request, nth):
        if (request.role, spec.id) == ("review", "bo"):
            return lambda value: value.update(
                agreements=[{"target": t, "text": "It holds."} for t in ("bo.S1", "ada.S1")]
            )

    folder, spy = go(case, tmp_path, hook)
    assert spy.roles().count("review") == 2  # nobody was asked again
    result = load_result(folder)
    found = result["digest"]
    assert ("bo", "bo.S1") not in {(a["participant"], a["target"]) for a in found["agreements"]}
    assert ("bo", "ada.S1") in {(a["participant"], a["target"]) for a in found["agreements"]}
    assert found["own_agreements_removed"] == [
        {"participant": "bo", "round": 1, "count": 1, "targets": ["bo.S1"]}
    ]
    metas = {p.name: json.loads(p.read_text()) for p in (folder / "calls").glob("*.meta.json")}
    counts = {
        m["participant"]: m["own_agreements_removed"]
        for m in metas.values()
        if m["role"] == "review"
    }
    assert counts == {"ada": 0, "bo": 1}
    assert [a["target"] for a in load(folder, "rounds/1/bo.review.json")["agreements"]] == [
        "ada.S1"
    ]
    held = section((folder / "report.md").read_text(), "What the participants hold")
    assert "Agreements of a participant with its own claims, left out: bo 1 (round 1)." in held
    assert verify_run(folder)["status"] == "verified"


def test_a_self_directed_challenge_is_marked_and_is_no_disagreement(case, tmp_path):
    def criticise(value):
        value["challenges"] = [
            ch("X1", "bo.S2"),
            ch("X2", "ada.S2"),
            ch("X3", "bo.C1"),
            ch("X4", "framing"),
        ]

    def hook(spec, request, nth):
        return criticise if (request.role, spec.id) == ("review", "bo") else None

    folder, spy = go(case, tmp_path, hook)
    result = load_result(folder)
    marked = {c["ref"]: c["self_directed"] for c in result["challenges"]}
    # Nor is a challenge of a first reading: it can only be aimed at the user's premises.
    assert {ref for ref, own in marked.items() if own} == {"bo.r1.X1", "bo.r1.X3"}
    assert set(marked.values()) == {True, False} and {"bo.X1", "bo.r1.X4"} <= set(marked)
    found = result["digest"]
    between = [d["ref"] for d in found["disagreements"] + found["conceded_and_reworded"]]
    assert "bo.r1.X2" in between and not {"bo.r1.X1", "bo.r1.X3"} & set(between)
    # It is still valid: its author answers it like any other.
    asked = next(json.loads(r.user) for s, r in spy.calls if (r.role, s.id) == ("rebuttal", "bo"))
    assert "bo.r1.X1" in {c["ref"] for c in asked["challenges_to_answer"]}
    report = (folder / "report.md").read_text()
    assert "- **bo.r1.X1** against bo.S2 (significant, mind reading, self-directed)" in report
    assert "- **bo.r1.X2** against ada.S2 (significant, mind reading)" in report
    assert verify_run(folder)["status"] == "verified"


def test_a_note_does_not_rule_out_agreement(record):  # noqa: F811
    value = review(ch("X1", "ada.S2", "note"), agreements=["ada.S2", "ada.answer"])
    v.check_review(record, value)


def test_a_retracted_claim_cannot_be_agreed_with(record):  # noqa: F811
    record = record.with_rebuttal("ada", rebuttal(retracted=["S3"], basis=None))
    for target in ("ada.S3", "ada.answer"):
        rejected("retracted|not on the", v.check_review, record, review(agreements=[target]))


@pytest.mark.parametrize(
    ("change", "state"),
    [
        ({}, "current"),
        ({"revised": [st("S1", basis=["C1"], text="Something else.")]}, "current"),
        ({"revised": [st("S2", "inference", basis=["C1"], text="Reworded.")]}, "earlier wording"),
        ({"revised": [st("S2", basis=["C1"])]}, "earlier wording"),  # same words, now a guess
        ({"retracted": ["S2"]}, "retracted"),
    ],
)
def test_agreement_is_current_only_while_the_words_stand(record, case, change, state):  # noqa: F811
    record = record.with_review("bo", 1, review(agreements=["ada.S2"]))
    record = record.with_rebuttal("ada", rebuttal(**change))
    [agreed] = digest_of(record, case)["agreements"]
    assert (agreed["participant"], agreed["target"]) == ("bo", "ada.S2")
    assert agreed["state"] == state


def test_agreement_with_an_answer_that_changes_or_goes(record, case):  # noqa: F811
    record = record.with_review("bo", 1, review(agreements=["ada.answer"]))
    for change, state in (
        ({"answer": "Another."}, "earlier wording"),
        ({"basis": None}, "retracted"),
    ):
        after = record.with_rebuttal("ada", rebuttal(**change))
        assert digest_of(after, case)["agreements"][0]["state"] == state


def test_a_later_challenge_ends_an_agreement(record, case):  # noqa: F811
    record = record.with_review("bo", 1, review(agreements=["ada.S2"]))
    record = record.with_review("bo", 2, review(ch("X1", "ada.S2")))
    found = digest_of(record, case)
    assert found["agreements"][0]["state"] == "challenged later"
    assert [d["ref"] for d in found["disagreements"]] == ["bo.r2.X1"]


def test_agreement_is_never_inferred(case, tmp_path):
    """The same answer in the same words, and no challenges at all."""

    def silent(value):
        value.update(challenges=[], agreements=[], no_challenge_reason="Nothing to raise.")

    settings = make_settings(participants=[mock_spec("ada"), mock_spec("bo")])
    folder, _ = go(case, tmp_path, script(review=silent), settings)
    found = load_result(folder)["digest"]
    first, second = found["positions"]
    assert first["answer"] == second["answer"]
    assert found["agreements"] == [] and found["disagreements"] == []
    held = section((folder / "report.md").read_text(), "What the participants hold")
    assert "- None stated." in held and "- None standing. That is not agreement." in held


# ---------------------------------------------------------------- the digest


def test_the_digest_is_in_the_participants_words_and_ahead_of_the_synthesis(case, tmp_path):
    long = "It rests on a guess. " * 40 + "END-OF-CHALLENGE"

    def wordy(value):
        value["challenges"][0]["text"] = long

    folder, _ = go(case, tmp_path, script(review=wordy))
    result, report = load_result(folder), (folder / "report.md").read_text()
    found = result["digest"]
    [dispute] = found["disagreements"]
    assert dispute["ref"] == "bo.r1.X1" and dispute["text"] == long.strip()
    assert dispute["reply"] == "SIMULATED: a scripted reply (defend)."
    assert [(c["what"], c["concession"]) for c in found["concessions"]] == [
        ("S2", "hedged"),
        ("S3", "retracted"),
    ]
    assert [p["changed"] for p in found["positions"]] == [False, False]
    held = section(report, "What the participants hold")
    assert "END-OF-CHALLENGE" in held and "Last reply (defend)" in held
    assert report.index("## What the participants hold") < report.index("\n## Answer")


def test_a_contested_finding_shows_the_challenges_next_to_the_dissent(case, tmp_path):
    folder, _ = go(case, tmp_path)
    finding = section((folder / "report.md").read_text(), "Findings").split("**F2**")[1]
    finding = finding.split("**F3**")[0]
    assert finding.index("in the synthesizer's words") < finding.index(
        "  - **bo.r1.X1**, bo against"
    )
    assert "Last reply (defend)" in finding


# ---------------------------------------------------------------- rules for the audit


SYNTHESIS = synthesis(
    fi("F1", "speculation", ["ada.C2"]), next_steps=[{"text": "Ask him.", "basis": ["F1"]}]
)


def audit(*items):
    return Audit.model_validate(
        {"objections": items, "faithful_reason": None if items else "Compared."}
    )


@pytest.mark.parametrize("target", ["F1", "answer", "step:1", "synthesis"])
def test_objections_name_a_part_of_the_synthesis(record, target):  # noqa: F811
    v.check_audit(record, SYNTHESIS, audit(objection(target=target)))


@pytest.mark.parametrize("target", ["F9", "step:0", "step:2"])
def test_objections_to_what_is_not_there_are_rejected(record, target):  # noqa: F811
    value = audit(objection(target=target))
    rejected(f"target {target} is not in the", v.check_audit, record, SYNTHESIS, value)


@pytest.mark.parametrize("ref", ["F1", "ada.S9", "S1", "synthesis"])
def test_evidence_has_to_be_on_the_record(record, ref):  # noqa: F811
    value = audit(objection(target="F1", evidence=["ada.S1", ref]))
    rejected("O1 evidence: reference", v.check_audit, record, SYNTHESIS, value)


@pytest.mark.parametrize(
    "data",
    [
        {"objections": [], "faithful_reason": None},
        {"objections": [objection()], "faithful_reason": "Fine."},
        {"objections": [objection(evidence=[])], "faithful_reason": None},
        {"objections": [objection(), objection()], "faithful_reason": None},
        {"objections": [objection(target="ada.S1")], "faithful_reason": None},
    ],
)
def test_malformed_audits_are_rejected(data):
    with pytest.raises(v.Rejected):
        v.parse_reply(json.dumps(data), Audit)


def repair(value, *responses):
    data = {
        "responses": [{"objection": o, "action": a, "text": "Said."} for o, a in responses],
        "synthesis": value.model_dump(mode="json"),
    }
    return v.parse_reply(json.dumps(data), Repair)


def test_every_serious_objection_needs_a_response(record):  # noqa: F811
    raised = audit(objection(target="F1"), objection("O2", "F1"), objection("O3", "F1", "note"))
    changed = SYNTHESIS.model_copy(update={"open_questions": ["Why?"]})
    check = (v.check_repair, record, SYNTHESIS, raised)
    rejected("No response for significant objection O2", *check, repair(changed, ("O1", "accept")))
    both = [("O1", "accept"), ("O2", "reject")]
    rejected("O2 has more than one", *check, repair(changed, *both, ("O2", "accept")))
    rejected("O7 is not an objection", *check, repair(changed, *both, ("O7", "accept")))
    rejected("the synthesis is unchanged", *check, repair(SYNTHESIS, *both))
    v.check_repair(record, SYNTHESIS, raised, repair(changed, *both))
    v.check_repair(record, SYNTHESIS, raised, repair(SYNTHESIS, ("O1", "reject"), ("O2", "reject")))


def test_a_repaired_synthesis_obeys_every_rule_of_a_synthesis(record):  # noqa: F811
    raised = audit(objection(target="F1"))
    broken = synthesis(fi("F1", "inference", ["ada.S3"]))
    value = repair(broken, ("O1", "accept"))
    rejected("nothing it is derived", v.check_repair, record, SYNTHESIS, raised, value)
    data = value.model_dump(mode="json")
    data["synthesis"]["findings"][0]["contested"] = "no"
    with pytest.raises(v.Rejected, match="contested: must be true or false"):
        v.parse_reply(json.dumps(data), Repair)


def test_the_second_audit_decides_on_every_serious_objection(record):  # noqa: F811
    raised = audit(objection(target="F1"), objection("O2", "F1", "note"))

    def second(*verdicts, objections=(), reason="Compared."):
        data = {
            "verdicts": [{"objection": o, "verdict": x, "text": "Seen."} for o, x in verdicts],
            "objections": [*objections],
            "faithful_reason": reason,
        }
        return v.parse_reply(json.dumps(data), Reaudit)

    check = (v.check_reaudit, record, SYNTHESIS, raised)
    v.check_reaudit(record, SYNTHESIS, raised, second(("O1", "resolved")))
    rejected("O2 is not an objection you were given", *check, second(("O2", "resolved")))
    rejected("No verdict for significant objection O1", *check, second(("O2", "resolved")))
    late = second(("O1", "resolved"), objections=[objection(target="F9")], reason=None)
    rejected("target F9", *check, late)
    for wrong in (
        {"verdicts": [("O1", "stands")]},
        {"verdicts": [("O1", "resolved")], "reason": None},
        {"verdicts": [("O1", "resolved")], "objections": [objection()]},
    ):
        with pytest.raises(v.Rejected, match="faithful_reason"):
            second(*wrong.pop("verdicts"), **wrong)


# ---------------------------------------------------------------- the stages


def roles(spy):
    return [role for role in spy.roles() if role in {"synthesis", "audit", "repair", "reaudit"}]


def test_a_clean_audit_ends_the_run(case, tmp_path):
    folder, spy = go(case, tmp_path)
    assert roles(spy) == ["synthesis", "audit"] and len(spy.calls) == 8
    planned = validate_case(case, make_settings())
    assert (planned["planned_calls"], planned["most_calls"]) == (8, 10)
    result = load_result(folder)
    assert result["synthesis_status"] == "audited" and not result["degraded"]
    assert result["audit"]["objections"] == [] and result["audit"]["first_synthesis"] is None


def test_the_auditor_sees_what_a_paraphrase_could_hide(case, tmp_path):
    _, spy = go(case, tmp_path)
    [request] = [r for _, r in spy.calls if r.role == "audit"]
    assert "restate IN OTHER WORDS a claim that was retracted, hedged" in request.system
    data = json.loads(request.user)
    assert data["input"]["context"] == case.context
    assert [(w["ref"], w["what_happened"]) for w in data["withdrawn_or_hedged"]] == [
        ("bo.S2", "hedged"),
        ("bo.S3", "retracted"),
    ]
    assert data["withdrawn_or_hedged"][0]["claimed_before"] == {
        "text": "SIMULATED: a scripted step from the input (against).",
        "status": "inference",
    }
    assert [c["ref"] for c in data["standing_challenges"]] == ["ada.X1", "bo.X1", "bo.r1.X1"]
    assert [p["participant"] for p in data["final_positions"]] == ["ada", "bo"]
    assert data["synthesis"]["findings"] and data["agreements"]


def test_minor_points_are_kept_without_a_repair(case, tmp_path):
    folder, spy = go(case, tmp_path, script(audit=objecting(objection(severity="note"))))
    assert roles(spy) == ["synthesis", "audit"]
    result = load_result(folder)
    [kept] = result["audit"]["objections"]
    assert result["synthesis_status"] == "audited" and kept["outcome"] == "noted"
    report = (folder / "report.md").read_text()
    assert kept["text"] in section(report, "Answer") and kept["text"] in section(report, "A5.")


def test_one_repair_and_one_more_audit_can_settle_it(case, tmp_path):
    hook = script(audit=objecting(objection(), objection("O2", "synthesis", "note")))
    folder, spy = go(case, tmp_path, hook)
    assert roles(spy) == ["synthesis", "audit", "repair", "reaudit"] and len(spy.calls) == 10
    result = load_result(folder)
    assert result["synthesis_status"] == "audited" and not result["degraded"]
    first, second = result["audit"]["objections"]
    assert (first["id"], first["outcome"], first["standing"]) == ("audit1.O1", "resolved", False)
    assert first["response"]["action"] == "accept" and first["verdict"]["verdict"] == "resolved"
    assert second["outcome"] == "noted"
    # The published text is the repaired one; the first stays on the record.
    line = "SIMULATED: a scripted repair touched only this line."
    assert result["synthesis"]["open_questions"][-1] == line
    assert line not in load(folder, "audit/1.synthesis.json")["open_questions"]
    assert load(folder, "synthesis.json")["open_questions"][-1] == line
    assert "The first synthesis, which the repair replaced" in (folder / "report.md").read_text()
    data = {r.role: json.loads(r.user) for _, r in spy.calls}
    assert [o["must_respond"] for o in data["repair"]["objections"]] == [True, False]
    assert [o["id"] for o in data["reaudit"]["earlier_objections"]] == ["O1"]
    assert data["reaudit"]["synthesis"] != data["reaudit"]["first_synthesis"]
    assert verify_run(folder)["status"] == "verified"


@pytest.mark.parametrize("new", [False, True])
def test_a_standing_objection_contests_the_synthesis_and_nothing_goes_on(case, tmp_path, new):
    second = standing(new=[objection("O1", "F1", "critical")]) if new else standing("O1")
    hook = script(audit=objecting(objection()), reaudit=second)
    folder, spy = go(case, tmp_path, hook)
    assert roles(spy) == ["synthesis", "audit", "repair", "reaudit"]  # and never a second repair
    result = load_result(folder)
    assert result["synthesis_status"] == "contested" and not result["degraded"]
    expected = ["audit2.O1"] if new else ["audit1.O1"]
    assert result["audit"]["standing"] == expected
    assert len(result["audit"]["objections"]) == 1 + new
    answer = section((folder / "report.md").read_text(), "Answer")
    assert "**Contested: serious objections of the auditor stand.**" in answer
    assert f"- **{expected[0]}** about" in answer
    assert not result["audit"]["answer_contested"]
    assert verify_run(folder)["status"] == "verified"


@pytest.mark.parametrize("severity", ["critical", "significant"])
def test_a_standing_critical_objection_heads_the_answer(case, tmp_path, severity):
    hook = script(
        audit=objecting(objection(target="answer", severity=severity)), reaudit=standing("O1")
    )
    folder, _ = go(case, tmp_path, hook)
    report = (folder / "report.md").read_text()
    contested = severity == "critical"
    assert ("\n## Contested answer\n" in report) == contested
    assert ("\n## Answer\n" in report) != contested
    assert load_result(folder)["audit"]["answer_contested"] == contested


@pytest.mark.parametrize("failure", [LOST, "{}"])
def test_a_failed_repair_keeps_the_original_and_every_objection(case, tmp_path, failure):
    hook = script(audit=objecting(objection(), objection("O2", "F1")), repair=failure)
    folder, spy = go(case, tmp_path, hook)
    assert "reaudit" not in roles(spy)
    result = load_result(folder)
    assert result["synthesis_status"] == "contested"
    assert result["audit"]["standing"] == ["audit1.O1", "audit1.O2"]
    assert load(folder, "synthesis.json") == load(folder, "audit/1.synthesis.json")
    assert [(f["stage"], f["participant"]) for f in result["failures"]] == [("repair", "synth_x")]
    assert verify_run(folder)["status"] == "verified"


def test_a_lost_audit_leaves_an_unaudited_degraded_run(case, tmp_path):
    folder, spy = go(case, tmp_path, script(audit=LOST))
    assert "repair" not in roles(spy)
    result = load_result(folder)
    assert result["synthesis_status"] == "unaudited" and result["degraded"]
    report = (folder / "report.md").read_text()
    assert "**Not audited: no usable reply of the auditor covers" in section(report, "Answer")
    assert "the synthesis was not audited" in report[: report.index("## Question")]
    checked = verify_run(folder)
    assert checked["status"] == "verified" and checked["degraded"]


def test_a_lost_second_audit_does_not_settle_the_first(case, tmp_path):
    raised = objecting(objection(target="answer", severity="critical"))
    folder, _ = go(case, tmp_path, script(audit=raised, reaudit=LOST))
    result = load_result(folder)
    assert result["synthesis_status"] == "unaudited" and result["degraded"]
    [kept] = result["audit"]["objections"]
    assert kept["outcome"] == "not re-examined" and kept["standing"]
    report = (folder / "report.md").read_text()
    assert kept["text"] in section(report, "Contested answer")
    assert verify_run(folder)["status"] == "verified"


def test_no_objection_is_ever_dropped():
    first = audit(*(objection(f"O{n}", severity=s) for n, s in enumerate(("note", "critical"), 1)))
    original = SYNTHESIS
    fixed = repair(original, ("O2", "reject"))
    second = Reaudit.model_validate(
        {
            "verdicts": [{"objection": "O2", "verdict": "resolved", "text": "Fine."}],
            "objections": [objection("O2"), objection("O3", severity="note")],
            "faithful_reason": None,
        }
    )
    kept = {
        "lost": audit_outcome(original, Heard()),
        "once": audit_outcome(original, Heard(first)),
        "half": audit_outcome(original, Heard(first), fixed, Heard()),
        "full": audit_outcome(original, Heard(first), fixed, Heard(second)),
    }
    assert {name: [x["id"] for x in out["objections"]] for name, out in kept.items()} == {
        "lost": [],
        "once": ["audit1.O1", "audit1.O2"],
        "half": ["audit1.O1", "audit1.O2"],
        "full": ["audit1.O1", "audit1.O2", "audit2.O2", "audit2.O3"],
    }
    assert {name: (out["status"], out["standing"]) for name, out in kept.items()} == {
        "lost": ("unaudited", []),
        "once": ("contested", ["audit1.O1", "audit1.O2"]),
        "half": ("unaudited", ["audit1.O1", "audit1.O2"]),
        "full": ("contested", ["audit1.O1", "audit2.O2", "audit2.O3"]),
    }
    with pytest.raises(TribunalError):
        v.parse_reply(json.dumps({"objections": []}), Review)


@pytest.mark.parametrize("name", ["1.synthesis", "1.audit", "2.repair", "2.audit"])
def test_every_file_of_the_audit_has_to_replay(case, tmp_path, name):
    folder, _ = go(case, tmp_path, script(audit=objecting(objection())))
    path = f"audit/{name}.json"
    content = (folder / path).read_text()
    changed = content.replace("SIMULATED", "GENUINE").replace("Synthetic objection", "Praise")
    assert changed != content
    tamper(folder, path, changed.encode())
    with pytest.raises(TribunalError, match=f"Replay mismatch: {path}"):
        verify_run(folder)


def test_an_objection_cannot_be_edited_out_of_the_result(case, tmp_path):
    folder, _ = go(case, tmp_path, script(audit=objecting(objection()), reaudit=standing("O1")))
    result = load(folder, "result.json")
    result["audit"].update(objections=[], standing=[], status="audited")
    result["synthesis_status"] = "audited"
    tamper(folder, "result.json", (canonical(result) + "\n").encode())
    with pytest.raises(TribunalError, match="Replay mismatch: result.json"):
        verify_run(folder)


@pytest.mark.parametrize("role", ["audit", "repair", "reaudit"])
def test_a_run_cancelled_during_the_audit_fails_and_replays(case, tmp_path, role):
    cancel, raised = threading.Event(), objecting(objection())

    def hook(spec, request, nth):
        if request.role == role:
            cancel.set()
        return raised if request.role == "audit" else None

    folder, _ = fails(case, tmp_path, "cancelled", hook, cancel=cancel)
    assert read_status(folder)["stage"] == role


# ---------------------------------------------------------------- who audits


def shared(case, tmp_path, name, synthesizer, auditor):
    settings = make_settings(
        synthesizer=mock_spec("synth_x", synthesizer), auditor=mock_spec("audit_x", auditor)
    )
    folder, _ = go(case, tmp_path / name, settings=settings)
    return load_result(folder), (folder / "report.md").read_text()


def test_a_model_that_audits_itself_is_named_as_such(case, tmp_path):
    result, report = shared(case, tmp_path, "same", "mock-m", "mock-m")
    assert result["audit"]["independent"] is False
    assert "**The audit is not independent:**" in report[: report.index("## Question")]
    assert "It is the synthesizer's own model." in section(report, "Answer")
    assert "The audit is not independent" in notice(result)
    assert summary(result)["audit_independent"] is False

    result, report = shared(case, tmp_path, "two", "mock-m", "mock-n")
    assert result["audit"]["independent"] and "not independent:" not in report
    roles_ = {(s["role"], s["participant"]) for s in result["shared_roles"]}
    assert roles_ == {(r, p) for r in ("synthesizer", "auditor") for p in ("ada", "bo")}


def test_two_names_for_one_reported_model_are_not_independent(case, tmp_path):
    from reasoning_tribunal.contracts import Completion
    from reasoning_tribunal.protocol import run_inquiry

    from .test_protocol import Spy

    class Same(Spy):
        def complete(self, spec, request, *, deadline, cancel):
            done = super().complete(spec, request, deadline=deadline, cancel=cancel)
            return Completion(done.text, "one-model", None, 0.0)

    folder = run_inquiry(case, make_settings(), tmp_path / "runs", providers=Same())
    result = load_result(folder)
    assert result["audit"]["independent"] is False
    assert verify_run(folder)["status"] == "verified"


# ---------------------------------------------------------------- what a host is told


def test_a_host_is_told_to_present_the_objections_with_the_answer(case, tmp_path):
    raised = objecting(objection(target="answer", severity="critical"), objection("O2"))
    folder, _ = go(case, tmp_path, script(audit=raised, reaudit=standing("O1", "O2")))
    status = inspect_run(JobManager(folder.parent, frozenset({"mock"})), folder.name)
    found = status["summary"]
    assert found["synthesis_status"] == "contested" and found["answer_contested"] is True
    assert found["standing_objections"] == {"critical": 1, "significant": 1, "note": 0}
    assert status["next"].startswith("CONTESTED SYNTHESIS.")
    assert "1 critical, 1 significant. Present them together with the answer." in status["next"]
    assert "tribunal_result" in status["next"]
    assert "CONTESTED SYNTHESIS" in notice(load_result(folder))
    row = JobManager(folder.parent, frozenset()).recent(1)[0]
    assert row["synthesis_status"] == "contested"


def test_an_unaudited_result_says_so_and_a_clean_one_does_not(case, tmp_path):
    folder, _ = go(case, tmp_path / "1", script(audit=LOST))
    status = inspect_run(JobManager(folder.parent, frozenset()), folder.name)
    assert status["next"].startswith("UNAUDITED SYNTHESIS")
    assert status["summary"]["degraded"] is True
    folder, _ = go(case, tmp_path / "2")
    status = inspect_run(JobManager(folder.parent, frozenset()), folder.name)
    assert status["next"].startswith("Call tribunal_result")
    assert status["summary"]["standing_objections"] == {"critical": 0, "significant": 0, "note": 0}
    # An older or partial record says nothing, and that is not a clean audit.
    assert summary({})["synthesis_status"] is summary({})["standing_objections"] is None


def test_three_rounds_and_participants_still_replay(case, tmp_path):
    hook = script(audit=objecting(objection()), reaudit=standing("O1"))
    folder, spy = go(case, tmp_path, hook, three(rounds=3))
    assert len(spy.calls) <= validate_case(case, three(rounds=3))["most_calls"]
    assert verify_run(folder)["status"] == "verified"
