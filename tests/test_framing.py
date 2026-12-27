"""Nobody frames the input for anybody else: raw first readings, kept apart afterwards."""

import json

import pytest

from reasoning_tribunal import protocol
from reasoning_tribunal import validation as v
from reasoning_tribunal.contracts import Case, Rebuttal
from reasoning_tribunal.packet import load_case
from reasoning_tribunal.protocol import _record, load_result, verify_run

from .conftest import make_settings
from .test_protocol import events, go, load, three
from .test_validation import (
    BELIEF,
    EVENT,
    assessment,
    ch,
    fi,
    ledger,
    rebuttal,
    rejected,
    review,
    st,
    synthesis,
)

WHOLE = "Teodric left rehearsal early on Friday."


def premise(name, kind, *quotes, text="A premise."):
    return {"id": name, "kind": kind, "text": text, "quotes": [*quotes]}


def read(case, **readings):
    """A record in which each participant read the input in its own way."""
    record = _record(case)
    for pid, premises in readings.items():
        value = assessment([st("S1", "speculation", basis=["framing"])], premises=premises)
        v.check_assessment(_record(case), pid, value)
        record = record.with_assessment(pid, value)
    return record


# ---------------------------------------------------------------- before the seal


def test_first_requests_are_identical_and_hold_nothing_a_model_wrote(case, tmp_path):
    folder, spy = go(case, tmp_path, settings=three(parallel=False))
    # They are also the very first calls: no model has been asked anything before.
    assert spy.roles()[:3] == ["assessment"] * 3
    first = [request for _, request in spy.calls[:3]]
    assert first[0].payload() == first[1].payload() == first[2].payload()
    data = json.loads(first[0].user)
    assert data == {
        "input": {
            "question": case.question,
            "context": case.context,
            "documents": [d.model_dump() for d in case.documents],
        },
        "calculations": {
            "note": data["calculations"]["note"],
            "inputs": [],
            "results": [],
        },
    }
    assert "SIMULATED" not in first[0].user  # every scripted reply carries this word
    assert not list((folder / "calls").glob("*ledger*"))


def test_a_repair_in_the_blind_stage_shows_only_the_authors_own_reply(case, tmp_path):
    def hook(spec, request, nth):
        if request.role == "assessment" and nth == 1:
            return lambda value: value.update(premises=[], alternative_readings=[f"By {spec.id}."])

    folder, spy = go(case, tmp_path, hook)
    for pid, other in (("ada", "bo"), ("bo", "ada")):
        [again] = [r for s, r in spy.calls if s.id == pid and '"repair"' in r.user]
        assert "premises: list at least one thing" in again.user
        assert f"By {pid}." in again.user and f"By {other}." not in again.user
    assert verify_run(folder)["status"] == "verified"


def test_no_request_that_shows_a_premise_exists_before_the_seal(case, tmp_path, monkeypatch):
    built, original = [], protocol.prompts._request

    def spying(role, case_, payload):
        [folder] = (tmp_path / "runs").iterdir()
        sealed = any(e["stage"] == "seal" for e in events(folder))
        built.append((role, "premises" in json.dumps(payload), sealed))
        return original(role, case_, payload)

    checked, prepare = [], protocol._prepare

    def prepared(*args):  # the size check builds a request before there is a folder
        with monkeypatch.context() as patch:
            patch.setattr(protocol.prompts, "_request", original)
            checked.append(prepare(*args))
        return checked[-1]

    monkeypatch.setattr(protocol, "_prepare", prepared)
    monkeypatch.setattr(protocol.prompts, "_request", spying)
    go(case, tmp_path)
    assert built[0] == ("assessment", False, False)
    assert len(built) > 4 and all(shows and sealed for _, shows, sealed in built[1:])


def test_a_raw_case_needs_a_premise_and_a_packet_does_not(case, example):
    bare = assessment([st("S1")], premises=[])
    rejected("premises: list at least one", v.check_assessment, _record(case), "ada", bare)
    v.check_assessment(_record(load_case(example)), "ada", bare)


# ---------------------------------------------------------------- the canonical ledger


def test_the_ledger_is_the_untouched_union_of_all_premises(case, tmp_path):
    folder, _ = go(case, tmp_path)
    stored = load(folder, "ledger.json")
    expected = []
    for pid in ("ada", "bo"):
        sealed = load(folder, f"sealed/{pid}.assessment.json")["assessment"]
        for item in sealed["premises"]:
            name = item.pop("id")
            expected.append({"ref": f"{pid}.{name}", "author": pid, **item})
    assert stored["items"] == expected and stored["source"] == "participants"
    assert [r["participant"] for r in stored["readings"]] == ["ada", "bo"]
    order = [e["stage"] for e in events(folder)]
    assert order.index("seal") < order.index("ledger") < order.index("review")
    # No model was asked: there is no call between the seal and the ledger.
    assert not any("ledger" in p.name for p in (folder / "calls").iterdir())


def test_a_conflict_survives_from_the_reading_to_the_report(case, tmp_path):
    folder, spy = go(case, tmp_path)  # bo's script reads the context as a belief
    [conflict] = [g for g in load(folder, "ledger.json")["overlaps"] if g["conflict"]]
    assert conflict["premises"] == [
        {"ref": "ada.C1", "kind": "reported_event"},
        {"ref": "bo.C1", "kind": "stated_belief"},
    ]
    assert conflict["passages"] == [{"source": "context", "line": 1, "text": WHOLE}]
    result = load_result(folder)
    assert result["digest"]["classification_conflicts"] == [conflict]
    for role in ("review", "rebuttal", "synthesis", "audit"):
        shown = next(json.loads(r.user) for _, r in spy.calls if r.role == role)
        assert shown["read_differently"] == [conflict], role
    report = (folder / "report.md").read_text()
    lines = f'- "{WHOLE}" (context, line 1)\n  - ada.C1: your report\n  - bo.C1: your belief'
    assert report.count(lines) == 2  # in the digest and next to the premises
    assert report.index(lines) < report.index("\n## Answer")


def test_only_overlapping_quotes_are_grouped(case):
    record = read(
        case,
        ada=[
            premise("C1", "reported_event", EVENT, text="He left."),
            premise("C2", "implied_assumption", text="Leaving shows dislike."),
        ],
        bo=[
            premise("C1", "stated_belief", BELIEF, text="He left."),  # same words, other passage
            premise("C2", "implied_assumption", text="Leaving shows dislike."),
            premise("C3", "stated_belief", "left rehearsal early on Friday"),
            premise("C4", "constraint", "I am unhappy with the current schedule."),
        ],
    )
    [group] = v.overlaps(record)
    assert [p["ref"] for p in group["premises"]] == ["ada.C1", "bo.C3"] and group["conflict"]
    assert group["passages"][0]["text"] == "left rehearsal early"


def test_every_member_of_a_group_shares_one_passage(case):
    """ada and cy each overlap bo, but not each other: two groups, not one."""
    record = read(
        case,
        ada=[premise("C1", "reported_event", "Teodric left rehearsal")],
        bo=[premise("C1", "reported_event", WHOLE)],
        cy=[premise("C1", "stated_belief", "early on Friday.")],
    )
    groups = [([p["ref"] for p in g["premises"]], g["conflict"]) for g in v.overlaps(record)]
    assert groups == [(["ada.C1", "bo.C1"], False), (["bo.C1", "cy.C1"], True)]


def test_a_smaller_group_inside_a_larger_one_keeps_its_own_passage(case):
    record = read(
        case,
        ada=[premise("C1", "reported_event", "Teodric left rehearsal")],
        bo=[premise("C1", "reported_event", WHOLE)],
        cy=[premise("C1", "stated_belief", "left rehearsal early")],
    )
    groups = {tuple(p["ref"] for p in g["premises"]): g for g in v.overlaps(record)}
    assert groups["ada.C1", "bo.C1", "cy.C1"]["passages"][0]["text"] == "left rehearsal"
    assert groups["ada.C1", "bo.C1"]["passages"][0]["text"] == "Teodric left rehearsal"
    # Seen only from its end: bo and cy go on together after ada stops.
    assert groups["bo.C1", "cy.C1"]["passages"][0]["text"] == "left rehearsal early"


def test_no_conflicting_passage_is_hidden(case, tmp_path):
    belief, schedule = "He obviously can’t stand me.", "I am unhappy with the current schedule."
    readings = {
        "ada": [premise("C1", "reported_event", WHOLE, schedule, belief)],
        "bo": [
            premise("C1", "stated_belief", WHOLE, schedule, belief),
            premise("C2", "stated_value", belief),
        ],
    }

    def hook(spec, request, nth):
        def reread(value):
            value.update(premises=readings[spec.id], challenges=[])
            value["statements"][1]["basis"] = ["S1"]

        return reread if request.role == "assessment" else None

    folder, spy = go(case, tmp_path, hook, make_settings(rounds=0))
    conflicts = load(folder, "ledger.json")["overlaps"]
    assert [[p["ref"] for p in g["premises"]] for g in conflicts] == [
        ["ada.C1", "bo.C1"],
        ["ada.C1", "bo.C1", "bo.C2"],
    ]
    assert [p["text"] for p in conflicts[0]["passages"]] == [WHOLE, schedule]
    assert load_result(folder)["digest"]["classification_conflicts"] == conflicts
    shown = next(json.loads(r.user) for _, r in spy.calls if r.role == "synthesis")
    assert shown["read_differently"] == conflicts
    report = (folder / "report.md").read_text()
    line = f'- "{WHOLE}" (context, line 1); "{schedule}" (context, line 4)\n'
    assert report.count(line) == 2 and report.count(f'- "{belief}" (context, line 3)\n') == 2


def test_a_reader_does_not_conflict_with_itself(case):
    own = [premise("C1", "reported_event", EVENT), premise("C2", "stated_belief", WHOLE)]
    assert v.overlaps(read(case, ada=own)) == []


def test_the_supplied_ledger_takes_part_under_its_own_name(case):
    supplied = ledger(premise("C1", "reported_event", EVENT))
    case = case.model_copy(update={"ledger": supplied})
    record = read(case, ada=[premise("C1", "stated_belief", EVENT)], bo=[])
    [group] = v.overlaps(record)
    assert [p["ref"] for p in group["premises"]] == ["ledger.C1", "ada.C1"] and group["conflict"]
    v.check_synthesis(record, synthesis(fi("F1", "inference", ["ledger.C1"])))
    v.check_review(record, "bo", review(ch("X1", "ledger.C1")))


# ---------------------------------------------------------------- the weaker reading counts


@pytest.fixture
def split(case):
    return read(
        case,
        ada=[premise("C1", "reported_event", EVENT)],
        bo=[premise("C1", "stated_belief", WHOLE)],
    )


@pytest.mark.parametrize(
    "finding",
    [
        fi("F1", "inference", ["ada.C1"]),  # the premise, as its author classed it
        fi("F1", "user_reported", ["framing"], [EVENT]),  # the passage itself
    ],
)
def test_the_weaker_reading_of_a_passage_is_the_floor(split, finding):
    value = synthesis(finding | {"derived_from": [*finding["derived_from"]]})
    v.check_synthesis(split, value)
    traced = v.trace(split, value)["findings"]["F1"]
    refs = {item["ref"]: item for item in traced["ledger"]}
    assert refs["bo.C1"]["kind"] == "stated_belief"
    if "ada.C1" in refs:
        assert (traced["floor"], traced["floor_source"]) == ("belief", "bo.C1")
        assert refs["ada.C1"]["weakened_by"] == [{"ref": "bo.C1", "kind": "stated_belief"}]


def test_a_statement_written_before_the_seal_is_levelled_by_a_peers_reading(case):
    record = _record(case)
    ada = assessment(
        [st("S1", "user_reported", [EVENT])], premises=[premise("C1", "reported_event", EVENT)]
    )
    bo = assessment([st("S1")], premises=[premise("C1", "stated_belief", WHOLE)])
    alone = record.with_assessment("ada", ada)
    value = synthesis(fi("F1", "inference", ["ada.S1"]))
    assert v.trace(alone, value)["findings"]["F1"]["floor"] == "user_reported"
    both = alone.with_assessment("bo", bo)
    traced = v.trace(both, value)["findings"]["F1"]
    assert (traced["floor"], traced["floor_source"]) == ("belief", "bo.C1")
    # The other way round nothing gets firmer.
    value = synthesis(fi("F1", "inference", ["bo.C1"]))
    assert v.trace(both, value)["findings"]["F1"]["floor"] == "belief"


# ---------------------------------------------------------------- premises after the seal


def test_premises_cannot_be_changed_or_retracted():
    data = rebuttal().model_dump(mode="json")
    for change in ({"premises": []}, {"revised_premises": []}, {"retracted": ["C1"]}):
        with pytest.raises(v.Rejected):
            v.parse_reply(json.dumps(data | change), Rebuttal)


def test_anybody_may_challenge_any_premise_and_nobody_has_to_answer(split):
    value = review(ch("X1", "ada.C1", "critical"), ch("X2", "bo.C1"))
    v.check_review(split, "bo", value)
    record = split.with_review("bo", 1, value)
    assert record.aimed_at("ada", 1) == record.aimed_at("bo", 1) == []
    v.check_rebuttal(record, "ada", 1, rebuttal())
    for entry in record.entries.values():
        assert record.resolution(entry) == "open" and record.standing(entry)
    answered = rebuttal([("bo.r1.X1", "defend")])
    rejected("not a challenge aimed at you", v.check_rebuttal, record, "ada", 1, answered)


def test_a_rebuttal_cannot_lean_on_a_peers_premise(split):
    for basis in (["bo.C1"], ["C1", "bo.C1"]):
        value = rebuttal(revised=[st("S1", basis=basis, text="Else.")])
        rejected("not on the record you may cite", v.check_rebuttal, split, "ada", 1, value)
    v.check_rebuttal(split, "ada", 1, rebuttal(revised=[st("S1", basis=["ada.C1"], text="Else.")]))


def test_a_fuller_name_for_the_same_reference_is_not_a_revision(split):
    first = assessment([st("S1", basis=["C1"])], premises=[premise("C1", "reported_event", EVENT)])
    record = split.with_assessment("ada", first)
    value = rebuttal(revised=[st("S1", basis=["ada.C1"])])
    rejected("listed as revised but is unchanged", v.check_rebuttal, record, "ada", 1, value)


def test_requests_after_the_seal_name_every_premise_in_full(case, tmp_path):
    _, spy = go(case, tmp_path)
    shown = next(json.loads(r.user) for _, r in spy.calls if r.role == "review")
    for reading in shown["assessments"]:
        pid = reading["participant"]
        assert [p["ref"] for p in reading["premises"]][:2] == [f"{pid}.C1", f"{pid}.C2"]
        assert reading["statements"][1]["basis"][0] == f"{pid}.S1"
        assert reading["challenges"][0]["target"].startswith(f"{pid}.C")


def test_a_run_with_changed_ledger_file_does_not_replay(case, tmp_path):
    from reasoning_tribunal.evidence import TribunalError, canonical

    from .conftest import tamper

    folder, _ = go(case, tmp_path)
    stored = load(folder, "ledger.json")
    for group in stored["overlaps"]:
        group["conflict"] = False
    tamper(folder, "ledger.json", (canonical(stored) + "\n").encode())
    with pytest.raises(TribunalError, match="Replay mismatch: ledger.json"):
        verify_run(folder)


def test_scripts_without_spaces_overlap_too(tmp_path):
    case = Case(question="她为什么昨天很早就离开了排练厅？", context="我觉得她不喜欢我们的合唱团。")
    folder, _ = go(case, tmp_path, settings=make_settings(rounds=2))
    assert any(g["conflict"] for g in load(folder, "ledger.json")["overlaps"])
    assert verify_run(folder)["status"] == "verified"
