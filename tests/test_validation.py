"""Adversarial fixtures for the rules that stop speculation from being passed off as fact."""

import json
import time

import pytest

from reasoning_tribunal import validation as v
from reasoning_tribunal.contracts import (
    Answer,
    Assessment,
    Case,
    Document,
    Ledger,
    Quantity,
    Rebuttal,
    Review,
    Synthesis,
)
from reasoning_tribunal.models import Calculation
from reasoning_tribunal.prompts import synthesis_request
from reasoning_tribunal.protocol import _record

EVENT = "Teodric left rehearsal early"
BELIEF = "He obviously can't stand me"


def st(name, status="speculation", quotes=(), basis=(), text=None):
    # Every statement says something else: the same words count as the same claim.
    text = text or f"Synthetic statement {name}."
    return {"id": name, "text": text, "status": status, "quotes": [*quotes], "basis": [*basis]}


def ch(name, target, severity="significant", quotes=()):
    return {
        "id": name,
        "target": target,
        "issue": "mind_reading",
        "severity": severity,
        "text": "A synthetic challenge.",
        "quotes": [*quotes],
    }


def assessment(statements, basis=("S1",), challenges=(), claims=()):
    return Assessment.model_validate(
        {
            "statements": statements,
            "challenges": [*challenges],
            "alternative_readings": ["Another reading."],
            "answer": {"text": "An answer.", "basis": [*basis]} if basis else None,
            "inconclusive_reason": None if basis else "Not enough.",
            "change_conditions": ["New information."],
            "confidence": "low",
            "numeric_claims": [*claims],
        }
    )


def review(*challenges):
    return Review.model_validate(
        {
            "challenges": challenges,
            "shared_blind_spots": [],
            "no_challenge_reason": None if challenges else "Nothing.",
        }
    )


def rebuttal(replies=(), revised=(), retracted=(), basis=("S1",), answer="An answer."):
    return Rebuttal.model_validate(
        {
            "replies": [{"challenge": r, "action": a, "text": "A reply."} for r, a in replies],
            "revised_statements": [*revised],
            "retracted": [*retracted],
            "answer": {"text": answer, "basis": [*basis]} if basis else None,
            "inconclusive_reason": None if basis else "Not enough.",
        }
    )


def fi(name, status, refs, quotes=(), contested=False, text="A synthetic finding."):
    return {
        "id": name,
        "text": text,
        "status": status,
        "quotes": [*quotes],
        "derived_from": [*refs],
        "contested": contested,
        "dissent": "Someone disagrees." if contested else None,
    }


def synthesis(*findings, **changes):
    return Synthesis.model_validate(
        {
            "findings": findings,
            "answer": None,
            "inconclusive_reason": "Not settled.",
            "disagreements": [],
            "open_questions": [],
            "change_conditions": ["New information."],
            "next_steps": [],
            **changes,
        }
    )


LEDGER = Ledger.model_validate(
    {
        "restated_question": "Should she leave?",
        "ambiguities": [],
        "items": [
            {"id": "C1", "kind": "reported_event", "text": "He left.", "quotes": [EVENT]},
            {"id": "C2", "kind": "stated_belief", "text": "Dislike.", "quotes": [BELIEF]},
            {
                "id": "C3",
                "kind": "implied_assumption",
                "text": "Leaving early shows dislike.",
                "quotes": [],
            },
            {
                "id": "C4",
                "kind": "document_statement",
                "text": "Members.",
                "quotes": ["The choir has 1,500 members"],
            },
        ],
    }
)


@pytest.fixture
def base(case):
    case = case.model_copy(
        update={
            "quantities": [
                Quantity(
                    id="N_altos",
                    statement="Altos",
                    value="12",
                    unit="person",
                    kind="quoted",
                    quote="and 12 altos.",
                ),
                Quantity(id="N_guess", statement="Guess", value="3", unit="1", kind="assumption"),
            ],
            "calculations": [
                Calculation(
                    id="K_total",
                    description="Synthetic",
                    operation="multiply",
                    inputs=["N_altos", "N_guess"],
                    unit="person",
                )
            ],
        }
    )
    record = _record(case)
    v.check_ledger(record, LEDGER)
    return record.with_ledger(LEDGER)


@pytest.fixture
def record(base):
    """ada: S1 user-reported, S2 inference on S1, S3 speculation. bo: S1 inference, S2 on it."""
    ada = assessment(
        [
            st("S1", "user_reported", [EVENT]),
            st("S2", "inference", basis=["S1", "C3"]),
            st("S3"),
            st("S4", "value_judgment", basis=["framing"]),
        ],
        basis=["S2"],
        challenges=[ch("X1", "C2", "critical")],
    )
    bo = assessment([st("S1", "inference", basis=["C1"]), st("S2", "inference", basis=["S1"])])
    v.check_assessment(base, "ada", ada)
    v.check_assessment(base, "bo", bo)
    return base.with_assessment("ada", ada).with_assessment("bo", bo)


def rejected(match, check, *args, **kwargs):
    with pytest.raises(v.Rejected, match=match):
        check(*args, **kwargs)


# ---------------------------------------------------------------- V1 quotes


def test_quotes_match_across_typography_case_and_lines_and_report_where(base):
    [place] = base.sources.locate("EARLY on friday.  he obviously can't")
    assert (place["source"], place["document"]) == ("context", False)
    assert (place["first_line"], place["last_line"]) == (1, 3)
    [place] = base.sources.locate("1,500 members - and")
    assert (place["source"], place["document"], place["first_line"]) == ("minutes.md", True, 2)


@pytest.mark.parametrize(
    "quote",
    [
        "Teodric said he hates Orla",  # invented
        "Teodric left ... on Friday",  # stitched
        "happy with the current schedule",  # cut out of "unhappy"
        "500 members – and 12 altos",  # cut out of 1,500
        "members – and 1",  # cut out of 12
        "because Teodric dislikes her? Teodric left",  # spans question and context
    ],
)
def test_quotes_that_are_not_in_the_input_do_not_bind(base, quote):
    assert base.sources.locate(quote) == []
    for status in ("user_reported", "documented", "inference"):
        value = assessment([st("S1", status, [quote.ljust(10)])])
        rejected(
            "S1: quote 1 (does not occur|was not found)", v.check_assessment, base, "ada", value
        )


def test_quotes_in_scripts_without_spaces_can_start_anywhere():
    record = _record(Case(question="她昨天很早就离开了排练厅然后没有说再见"))
    assert record.sources.locate("很早就离开了排练厅然后")


def test_documented_needs_a_document_not_the_users_own_story(base):
    value = assessment([st("S1", "documented", [EVENT])])
    rejected(
        "documented needs a quote from a supplied document", v.check_assessment, base, "ada", value
    )
    value = assessment([st("S1", "user_reported", ["The choir has 1,500 members"])])
    rejected(
        "user_reported needs a quote from the question", v.check_assessment, base, "ada", value
    )


@pytest.mark.parametrize("status", ["documented", "user_reported"])
def test_evidence_without_a_quote_is_rejected(base, status):
    value = assessment([st("S1", status, basis=["C1"])])
    rejected("needs a quote", v.check_assessment, base, "ada", value)


def test_clerk_cannot_pass_the_narrative_off_as_a_document(base):
    item = {"id": "C1", "kind": "document_statement", "text": "He left.", "quotes": [EVENT]}
    ledger = Ledger.model_validate({"restated_question": "Q", "items": [item], "ambiguities": []})
    rejected("needs a quote from a supplied document", v.check_ledger, base, ledger)


# ---------------------------------------------------------------- V2 numbers


@pytest.mark.parametrize(
    ("text", "foreign", "unquoted"),
    [
        ("The choir has 1500 members.", [], []),
        ("The choir (C4, ada.S1) has 1,500 members.", [], []),
        ("The choir has 1.5 members.", ["1.5"], []),
        ("The choir has -1500 members, USD1600.", ["-1500", "1600"], []),
        ("Dues are .5 per head for 1500.", [".5"], []),
        ("The choir has 1500 members and 12 altos.", [], ["12"]),  # in the input, not quoted
        ("The choir has 1500 members, 36 all told.", [], ["36"]),  # a result nobody cited
    ],
)
def test_numbers_in_evidence_are_reported_not_rejected(base, text, foreign, unquoted):
    value = assessment([st("S1", "documented", ["The choir has 1,500 members"], text=text)])
    v.check_assessment(base, "ada", value)
    found = base.item_numbers(value.statements[0])
    assert found == {"not_in_input": foreign, "not_in_quotes": unquoted}


def test_a_cited_result_explains_its_number(base):
    quote = ["The choir has 1,500 members"]
    value = assessment([st("S1", "documented", quote, ["calc:K_total"], text="Tripled, 36 altos.")])
    assert base.item_numbers(value.statements[0], ["calc:K_total"], "ada") == {
        "not_in_input": [],
        "not_in_quotes": [],
    }


def test_the_clerks_numbers_do_not_fail_the_run(base):
    item = {"id": "C1", "kind": "reported_event", "text": "He left 3 times.", "quotes": [EVENT]}
    ledger = Ledger.model_validate({"restated_question": "Q", "items": [item], "ambiguities": []})
    v.check_ledger(base, ledger)
    assert base.odd_numbers("He left 97 times.", [EVENT])["not_in_input"] == ["97"]


# ---------------------------------------------------------------- V3 references, V4 support, V5


@pytest.mark.parametrize("ref", ["C99", "calc:K_none", "S9", "bo.S1", "ada.X1", "Zed"])
def test_blind_readings_cannot_cite_what_they_were_not_given(record, base, ref):
    value = assessment([st("S1", "speculation", basis=[ref])])
    rejected("not on the record", v.check_assessment, base, "ada", value)
    value = assessment([st("S1")], basis=[ref])
    rejected("answer: reference", v.check_assessment, base, "ada", value)


def test_blind_challenges_target_the_input_only(base):
    value = assessment([st("S1")], challenges=[ch("X1", "S1")])
    rejected("target must be a ledger item or framing", v.check_assessment, base, "ada", value)


def test_inference_needs_support_and_cannot_support_itself(base):
    rejected(
        "needs a quote or a reference",
        v.check_assessment,
        base,
        "ada",
        assessment([st("S1", "inference")]),
    )
    circle = assessment([st("S1", "inference", basis=["S2"]), st("S2", "inference", basis=["S1"])])
    rejected("leads back to itself", v.check_assessment, base, "ada", circle)


@pytest.mark.parametrize(
    ("claim", "ok"),
    [
        ({"calculation_id": "K_total", "value": "36", "unit": "person"}, True),
        ({"calculation_id": "K_total", "value": "36.1", "unit": "person"}, False),
        ({"calculation_id": "K_total", "value": "36", "unit": "choir"}, False),
        ({"calculation_id": "K_total", "value": "36", "unit": "?!"}, False),
        ({"calculation_id": "K_other", "value": "36", "unit": "person"}, False),
    ],
)
def test_numeric_claims_match_exactly(base, claim, ok):
    value = assessment([st("S1")], claims=[claim])
    if ok:
        v.check_assessment(base, "ada", value)
    else:
        rejected("does not match a calculation", v.check_assessment, base, "ada", value)


@pytest.mark.parametrize("target", ["ada.S9", "zed.S1", "S1", "ada.r1.X1", "F1"])
def test_reviews_cannot_target_what_does_not_exist(record, target):
    rejected("not on the record", v.check_review, record, review(ch("X1", target)))


def test_reviews_can_target_everything_on_the_record(record):
    targets = ["ada.S1", "bo.answer", "C3", "framing", "calc:K_total", "ada.X1"]
    v.check_review(record, review(*(ch(f"X{i}", t) for i, t in enumerate(targets))))


# ---------------------------------------------------------------- V6 rebuttals


@pytest.fixture
def challenged(record):
    value = review(
        ch("X1", "ada.S2"), ch("X2", "ada.S3", "note"), ch("X3", "ada.answer", "critical")
    )
    return record.with_review("bo", 1, value)


def test_serious_challenges_need_replies_and_notes_do_not(challenged):
    rejected(
        "No reply to significant challenge bo.r1.X1; No reply to critical challenge bo.r1.X3",
        v.check_rebuttal,
        challenged,
        "ada",
        1,
        rebuttal(basis=["S2"]),
    )
    replies = [("bo.r1.X1", "defend"), ("bo.r1.X3", "defend")]
    v.check_rebuttal(challenged, "ada", 1, rebuttal(replies, basis=["S2"]))


@pytest.mark.parametrize(
    ("action", "changes"),
    [
        ("revise", {}),
        ("retract", {}),
        ("retract", {"revised": [st("S2", basis=["C3"])]}),
        (
            "revise",
            {
                "revised": [
                    st("S2", "inference", basis=["S1", "C3"], text="synthetic  STATEMENT s2!")
                ]
            },
        ),
    ],
)
def test_a_concession_must_be_real(challenged, action, changes):
    value = rebuttal([("bo.r1.X1", action), ("bo.r1.X3", "defend")], basis=["S1"], **changes)
    rejected("unchanged", v.check_rebuttal, challenged, "ada", 1, value)


@pytest.mark.parametrize("action", ["revise", "retract"])
def test_an_answer_concession_must_be_real(challenged, action):
    value = rebuttal([("bo.r1.X1", "defend"), ("bo.r1.X3", action)], basis=["S2"])
    rejected("the answer is unchanged", v.check_rebuttal, challenged, "ada", 1, value)


def test_answer_cannot_rest_on_a_retracted_statement_even_indirectly(challenged):
    replies = [("bo.r1.X1", "defend"), ("bo.r1.X3", "defend")]
    value = rebuttal(replies, retracted=["S1"], basis=["S2"])
    rejected("rests on retracted statement ada.S1", v.check_rebuttal, challenged, "ada", 1, value)


def test_rebuttal_cannot_touch_other_or_unknown_things(challenged):
    replies = [("bo.r1.X1", "defend"), ("bo.r1.X3", "defend"), ("ada.X1", "defend")]
    value = rebuttal(replies, retracted=["S7"], basis=["S1"])
    rejected(
        "not a challenge aimed at you.*S7 is not one of your",
        v.check_rebuttal,
        challenged,
        "ada",
        1,
        value,
    )


def test_revised_statements_obey_the_same_rules(challenged):
    replies = [("bo.r1.X1", "revise"), ("bo.r1.X3", "defend")]
    value = rebuttal(replies, revised=[st("S2", "speculation", ["He never came"])], basis=["S2"])
    rejected("S2: quote 1 was not found", v.check_rebuttal, challenged, "ada", 1, value)


# ---------------------------------------------------------------- V7 the synthesis ceiling


@pytest.mark.parametrize(
    "refs", [["ada.S3"], ["ada.X1"], ["bo.S9"], ["bo.answer"], ["ada.S3", "bo.S9"]]
)
def test_the_models_own_guesses_cannot_become_an_inference(record, refs):
    guess = assessment([st("S9"), st("S8", "value_judgment", basis=["S9"])], basis=["S8"])
    record = record.with_assessment("bo", guess)
    rejected(
        "nothing it is derived from leads to the input",
        v.check_synthesis,
        record,
        synthesis(fi("F1", "inference", refs)),
    )
    v.check_synthesis(record, synthesis(fi("F1", "speculation", refs)))


@pytest.mark.parametrize(
    ("refs", "floor", "source"),
    [
        (["C2"], "belief", "C2"),
        (["C3"], "assumption", "C3"),
        (["framing"], "assumption", "framing"),
        (["ada.S4"], "assumption", "framing"),
    ],
)
def test_reasoning_about_beliefs_is_an_inference_with_its_floor(record, refs, floor, source):
    value = synthesis(
        fi("F1", "inference", refs, text="The certainty that he dislikes her is not supported.")
    )
    v.check_synthesis(record, value)
    traced = v.trace(record, value)["findings"]["F1"]
    assert (traced["status"], traced["floor"], traced["floor_source"]) == (
        "inference",
        floor,
        source,
    )


@pytest.mark.parametrize(
    "refs", [["C1"], ["C4"], ["calc:K_total"], ["ada.S1"], ["bo.S1"], ["C2", "C1"]]
)
def test_grounded_inference_is_accepted(record, refs):
    v.check_synthesis(record, synthesis(fi("F1", "inference", refs)))


def test_laundering_through_another_finding_is_rejected(record):
    value = synthesis(fi("F1", "speculation", ["ada.S3"]), fi("F2", "inference", ["F1"]))
    rejected("F2: nothing it is derived from", v.check_synthesis, record, value)


def test_findings_cannot_support_each_other_in_a_circle(record):
    value = synthesis(
        fi("F1", "inference", ["F2"]), fi("F2", "inference", ["F1"]), fi("F3", "inference", ["F1"])
    )
    rejected("F1: derived_from leads back", v.check_synthesis, record, value)


def test_evidence_findings_need_their_own_quote(record):
    rejected(
        "user_reported needs a quote",
        v.check_synthesis,
        record,
        synthesis(fi("F1", "user_reported", ["ada.S1"])),
    )


@pytest.mark.parametrize("ref", ["C77", "ada.S9", "gemini.S1", "F9", "S1"])
def test_invented_references_are_rejected(record, ref):
    rejected(
        "not on the record", v.check_synthesis, record, synthesis(fi("F1", "speculation", [ref]))
    )


def test_answers_and_next_steps_cite_findings_only(record):
    answer = {"text": "Leave.", "basis": ["ada.S1"]}
    value = synthesis(
        fi("F1", "speculation", ["C2"]),
        answer=answer,
        inconclusive_reason=None,
        next_steps=[{"text": "Ask him.", "basis": ["F4"]}],
    )
    rejected("ada.S1 is not a finding.*F4 is not a finding", v.check_synthesis, record, value)


def test_retracted_statements_are_out_directly_and_underneath(record):
    record = record.with_rebuttal("bo", rebuttal(retracted=["S1"], basis=None))
    for ref in ("bo.S1", "bo.S2"):  # S2 rests on S1
        value = synthesis(fi("F1", "speculation", [ref]))
        rejected("rests on retracted statement bo.S1", v.check_synthesis, record, value)


@pytest.mark.parametrize("action", ["defend", "qualify", None])
@pytest.mark.parametrize("ref", ["ada.S2", "ada.answer"])
def test_disputed_material_must_be_marked_contested(record, action, ref):
    record = record.with_review("bo", 1, review(ch("X1", "ada.S2")))
    if action:
        record = record.with_rebuttal("ada", rebuttal([("bo.r1.X1", action)], basis=["S2"]))
    hidden = synthesis(fi("F1", "speculation", [ref]))
    rejected("F1 must be contested: standing challenge bo.r1.X1", v.check_synthesis, record, hidden)
    v.check_synthesis(record, synthesis(fi("F1", "speculation", [ref], contested=True)))


def test_a_dispute_cannot_be_dropped_by_citing_a_finding(record):
    record = record.with_review("bo", 1, review(ch("X1", "ada.S2")))
    value = synthesis(
        fi("F1", "speculation", ["ada.S2"], contested=True), fi("F2", "speculation", ["F1"])
    )
    rejected("F2 must be contested", v.check_synthesis, record, value)


def test_conceded_and_minor_challenges_do_not_force_contested(record):
    record = record.with_review("bo", 1, review(ch("X1", "ada.S2"), ch("X2", "ada.S1", "note")))
    value = rebuttal([("bo.r1.X1", "revise")], revised=[st("S2", basis=["C3"])], basis=["S2"])
    v.check_rebuttal(record, "ada", 1, value)
    record = record.with_rebuttal("ada", value)
    v.check_synthesis(record, synthesis(fi("F1", "speculation", ["ada.S2", "ada.S1"])))


def test_disagreements_name_real_and_distinct_participants(record):
    for names in (["ada", "ada"], ["ada", "gemini"]):
        positions = [{"participant": name, "text": "A view."} for name in names]
        item = {"topic": "T", "kind": "values", "positions": positions}
        value = synthesis(fi("F1", "speculation", ["C2"]), disagreements=[item])
        rejected("distinct participants", v.check_synthesis, record, value)


# ---------------------------------------------------------------- trace and floor


@pytest.mark.parametrize(
    ("refs", "floor"),
    [
        (["C1"], "user_reported"),
        (["C4"], "documented"),
        (["ada.S1"], "user_reported"),
        (["ada.S2"], "assumption"),  # an "inference" that leans on C3
        (["bo.S2"], "inference"),
        (["C1", "C2"], "belief"),
        (["C1", "ada.S3"], "speculation"),
        (["calc:K_total"], "assumption"),  # exact arithmetic on a guess
        (["C1", "ada.X1"], "argument"),
        (["framing", "C1"], "assumption"),
    ],
)
def test_floor_is_the_weakest_thing_underneath(record, refs, floor):
    traced = v.trace(record, synthesis(fi("F1", "speculation", refs)))
    assert traced["findings"]["F1"]["floor"] == floor


def test_trace_exposes_what_an_inference_leans_on(record):
    record = record.with_review("bo", 1, review(ch("X1", "ada.S2")))
    value = synthesis(
        fi("F1", "inference", ["ada.S2"], [EVENT], contested=True),
        answer={"text": "Leave.", "basis": ["F1"]},
        inconclusive_reason=None,
    )
    v.check_synthesis(record, value)
    traced = v.trace(record, value)
    finding = traced["findings"]["F1"]
    assert (finding["status"], finding["floor"]) == ("inference", "assumption")
    assert {"ref": "C3", "kind": "implied_assumption"} in finding["ledger"]
    assert [x["ref"] for x in finding["challenges"] if x["standing"]] == ["bo.r1.X1"]
    assert finding["quotes"][0]["found"][0]["first_line"] == 1
    assert traced["answer"] == {
        "given": True,
        "basis": ["F1"],
        "floor": "assumption",
        "floor_source": "C3",
        "serious_challenges": ["bo.r1.X1"],
        "serious_challenges_in_record": ["ada.X1", "bo.r1.X1"],
        "clipped_quotes": 2,  # its own, and the one ada's S1 gave below it
        "altered_quotes": 0,
        "numbers_not_in_input": [],
        "numbers_in_its_own_text": [],
    }
    # The critical premise attack is listed even though no finding mentions it.
    assert traced["standing_challenges"] == ["ada.X1", "bo.r1.X1"]


def test_a_reviewer_can_withdraw_a_challenge(record):
    record = record.with_review("ada", 1, review(ch("X1", "bo.S1")))
    record = record.with_review("bo", 2, review(ch("X1", "ada.r1.X1")))
    value = rebuttal([("bo.r2.X1", "retract")], basis=["S2"])
    v.check_rebuttal(record, "ada", 2, value)
    record = record.with_rebuttal("ada", value)
    assert record.resolution(record.entries["ada.r1.X1"]) == "withdrawn"


# ---------------------------------------------------------------- parsing


def reply_text():
    return json.dumps(review(ch("X1", "C1")).model_dump(mode="json"))


@pytest.mark.parametrize("wrap", ["{}", "```json\n{}\n```", "```\n{}\n```", "\n {} \n"])
def test_one_object_or_one_fence_is_accepted(wrap):
    assert v.parse_reply(wrap.replace("{}", reply_text()), Review)


@pytest.mark.parametrize(
    "raw",
    [
        "Here you go: {}",
        "{} {}",
        "```json\n{}\n```\nHope this helps",
        "[{}]",
        "",
        '{"a": 1, "a": 2}',
        "[" * 100_000,
        '{"a": ' + "9" * 5000 + "}",
    ],
)
def test_anything_else_is_rejected(raw):
    with pytest.raises(v.Rejected):
        v.parse_reply(raw.replace("{}", reply_text()), Review)


def test_shape_errors_name_the_field_and_never_echo_values():
    data = json.loads(reply_text())
    data["challenges"][0]["severity"] = "PRIVATE-VALUE"
    data["\x1b[31m PRIVATE-VALUE"] = data["challenges"][0]["IGNORE-RULES"] = "x"
    with pytest.raises(v.Rejected) as error:
        v.parse_reply(json.dumps(data), Review)
    message = str(error.value)
    assert "challenges.0.severity: Input should be" in message
    assert "challenges.0: unknown key" in message and "reply: unknown key" in message
    assert not any(leak in message for leak in ("PRIVATE-VALUE", "IGNORE-RULES", "\x1b"))


def test_lone_surrogates_are_rejected():
    data = json.loads(reply_text())
    data["challenges"][0]["text"] = "bad \ud800 text"
    with pytest.raises(v.Rejected):
        v.parse_reply(json.dumps(data), Review)


def test_document_names_do_not_leak_between_sources():
    record = _record(
        Case(
            question="Is it so?",
            documents=[
                Document(name="a.md", text="ends with these"),
                Document(name="b.md", text="words begin here"),
            ],
        )
    )
    assert record.sources.locate("these words begin") == []


# ---------------------------------------------------------------- A: own material only


@pytest.mark.parametrize("ref", ["bo.S1", "bo.answer", "ada.answer", "bo.r1.X1", "ada.X1"])
@pytest.mark.parametrize("where", ["statement", "answer"])
def test_rebuttals_cite_their_own_material_only(challenged, ref, where):
    replies = [("bo.r1.X1", "revise"), ("bo.r1.X3", "defend")]
    basis = [ref] if where == "statement" else ["C1"]
    value = rebuttal(
        replies,
        revised=[st("S2", basis=basis, text="Now a mere guess.")],
        basis=[ref] if where == "answer" else ["S1"],
    )
    rejected("not on the record you may cite", v.check_rebuttal, challenged, "ada", 1, value)


def test_walks_survive_cycles_and_long_chains(record):
    # Built past the checks: the walks themselves must terminate whatever the record holds.
    for pid, other in (("ada", "bo"), ("bo", "ada")):
        record = record.with_rebuttal(pid, rebuttal(basis=[f"{other}.answer"]))
    assert record.dispute([("answer", "ada.answer")]) == []
    assert record.closure([("answer", "ada.answer")])

    record = record.with_review("bo", 1, review(ch("X1", "ada.S2")))
    chain = [fi("F1", "speculation", ["ada.S2"], contested=True)]
    chain += [
        fi(f"F{n}", "speculation", [f"F{m}" for m in range(max(1, n - 15), n)], contested=True)
        for n in range(2, 41)
    ]
    started = time.monotonic()
    v.check_synthesis(record, synthesis(*chain))
    assert time.monotonic() - started < 2


# ---------------------------------------------------------------- B: revisions


def revised_record(record, status, severity="significant", target="ada.S2"):
    record = record.with_review("bo", 1, review(ch("X1", target, severity)))
    revised = [st("S2", status, basis=["S1"], text="A differently worded claim.")]
    value = rebuttal([("bo.r1.X1", "revise")], revised=revised, basis=["S1"], answer="Changed.")
    v.check_rebuttal(record, "ada", 1, value)
    return record.with_rebuttal("ada", value)


def test_a_revision_settles_a_challenge_only_by_weakening(record):
    same = revised_record(record, "inference")
    entry = same.entries["bo.r1.X1"]
    assert same.resolution(entry) == "revised, not re-examined" and same.standing(entry)
    hidden = synthesis(fi("F1", "inference", ["ada.S2"]))
    rejected("must be contested", v.check_synthesis, same, hidden)
    assert v.trace(same, hidden)["standing_challenges"] == ["ada.X1", "bo.r1.X1"]

    weaker = revised_record(record, "speculation")
    assert weaker.resolution(weaker.entries["bo.r1.X1"]) == "revised"
    v.check_synthesis(weaker, synthesis(fi("F1", "speculation", ["ada.S2"])))

    minor = revised_record(record, "inference", severity="note")
    assert minor.resolution(minor.entries["bo.r1.X1"]) == "revised"


def test_a_reworded_answer_leaves_the_challenge_standing(record):
    changed = revised_record(record, "speculation", target="ada.answer")
    assert changed.standing(changed.entries["bo.r1.X1"])
    withdrawn = record.with_review("bo", 1, review(ch("X1", "ada.answer")))
    value = rebuttal([("bo.r1.X1", "retract")], basis=None)
    v.check_rebuttal(withdrawn, "ada", 1, value)
    withdrawn = withdrawn.with_rebuttal("ada", value)
    assert withdrawn.resolution(withdrawn.entries["bo.r1.X1"]) == "retracted"


def test_a_revision_cannot_turn_a_hedge_into_an_assertion(challenged):
    replies = [("bo.r1.X1", "defend"), ("bo.r1.X2", "revise"), ("bo.r1.X3", "defend")]
    value = rebuttal(replies, revised=[st("S3", "user_reported", [EVENT])], basis=["S1"])
    rejected(
        "cannot turn speculation into user_reported", v.check_rebuttal, challenged, "ada", 1, value
    )


def test_punctuation_is_not_a_change(challenged):
    replies = [("bo.r1.X1", "revise"), ("bo.r1.X3", "defend")]
    same = st("S2", "inference", basis=["C3", "S1"], text="synthetic, statement s2")
    value = rebuttal(replies, revised=[same], basis=["S1"])
    rejected(
        "S2 is listed as revised but is unchanged", v.check_rebuttal, challenged, "ada", 1, value
    )
    replies = [("bo.r1.X1", "defend"), ("bo.r1.X3", "revise")]
    value = rebuttal(replies, basis=["S2"], answer="an ANSWER!")
    rejected("the answer is unchanged", v.check_rebuttal, challenged, "ada", 1, value)


# ---------------------------------------------------------------- C: quoting a belief


def test_quoting_a_belief_brings_the_belief_along(record):
    value = synthesis(fi("F1", "user_reported", ["C1"], ["obviously can't stand me"]))
    v.check_synthesis(record, value)
    traced = v.trace(record, value)["findings"]["F1"]
    assert (traced["floor"], traced["floor_source"]) == ("belief", "C2")
    assert {"ref": "C2", "kind": "stated_belief"} in traced["ledger"]


def test_a_participants_quote_of_a_belief_is_levelled_too(base):
    value = assessment([st("S1", "user_reported", [BELIEF])])
    v.check_assessment(base, "ada", value)
    record = base.with_assessment("ada", value)
    traced = v.trace(record, synthesis(fi("F1", "speculation", ["ada.S1"])))
    assert traced["findings"]["F1"]["floor"] == "belief"
    alone = assessment([st("S1", "inference", [BELIEF])])
    v.check_assessment(base, "ada", alone)
    traced = v.trace(
        base.with_assessment("ada", alone), synthesis(fi("F1", "inference", ["ada.S1"]))
    )
    assert traced["findings"]["F1"]["floor"] == "belief"


def test_a_quoted_quantity_inside_a_belief_is_a_belief():
    case = Case(
        question="Is it so?",
        context="I am sure that 12 people hate me.",
        quantities=[
            Quantity(
                id="N",
                statement="n",
                value="12",
                unit="1",
                kind="quoted",
                quote="sure that 12 people hate me",
            )
        ],
        calculations=[
            Calculation(id="K", description="k", operation="add", inputs=["N", "N"], unit="1")
        ],
    )
    item = {"id": "C1", "kind": "stated_belief", "text": "b", "quotes": ["12 people hate me"]}
    ledger = Ledger.model_validate({"restated_question": "Q", "items": [item], "ambiguities": []})
    assert _record(case).with_ledger(ledger).level("calculation", "calc:K") == "belief"


# ---------------------------------------------------------------- D: the whole chain


def test_a_chain_of_inferences_needs_ground(base):
    chain = [st("S1"), st("S2", "inference", basis=["S1"]), st("S3", "inference", basis=["S2"])]
    rejected(
        "S2: an inference needs.*S3: an inference needs",
        v.check_assessment,
        base,
        "ada",
        assessment(chain),
    )
    for ground in ("C1", "C2", "C3", "framing", "calc:K_total"):
        chain[0]["basis"] = [ground]
        v.check_assessment(base, "ada", assessment(chain))


def test_the_ceiling_looks_through_upstream_inferences(base):
    # As if an ungrounded inference had got onto the record some other way.
    chain = [st("S1", "inference", basis=["S2"]), st("S2")]
    record = base.with_assessment("ada", assessment(chain)).with_assessment(
        "bo", assessment([st("S1")])
    )
    value = synthesis(fi("F1", "inference", ["ada.S1"]))
    rejected("nothing it is derived from", v.check_synthesis, record, value)
    assert json.loads(synthesis_request(record, LEDGER).user)["groundable_refs"] == []


def test_the_synthesizer_is_told_what_it_may_cite(record):
    record = record.with_review("bo", 1, review(ch("X1", "ada.S2")))
    record = record.with_rebuttal("bo", rebuttal(retracted=["S1"], basis=None))
    request = json.loads(synthesis_request(record, LEDGER).user)
    assert request["unusable_refs"] == ["bo.S1", "bo.S2"]
    assert request["groundable_refs"] == ["ada.S1", "ada.S2", "ada.S4", "ada.answer"]
    assert request["disputed_refs"] == {"ada.S2": ["bo.r1.X1"], "ada.answer": ["bo.r1.X1"]}


# ---------------------------------------------------------------- E: free text


@pytest.mark.parametrize(
    ("change", "where"),
    [
        (
            {
                "answer": {"text": "Leave within 97 days.", "basis": ["F1"]},
                "inconclusive_reason": None,
            },
            "answer",
        ),
        ({"inconclusive_reason": "Only 97 days."}, "inconclusive_reason"),
        ({"open_questions": ["Why?", "Why 97?"]}, "open question 2"),
        ({"change_conditions": ["97 more reports."]}, "change condition 1"),
        ({"next_steps": [{"text": "Wait 97 days.", "basis": ["F1"]}]}, "next step 1"),
        (
            {
                "disagreements": [
                    {
                        "topic": "97",
                        "kind": "values",
                        "positions": [
                            {"participant": "ada", "text": "a"},
                            {"participant": "bo", "text": "b"},
                        ],
                    }
                ]
            },
            "disagreement 1",
        ),
        (
            {
                "disagreements": [
                    {
                        "topic": "t",
                        "kind": "values",
                        "positions": [
                            {"participant": "ada", "text": "97"},
                            {"participant": "bo", "text": "b"},
                        ],
                    }
                ]
            },
            "disagreement 1, ada",
        ),
        (
            {
                "findings": [
                    fi("F1", "speculation", ["C1"], contested=True) | {"dissent": "It was 97."}
                ]
            },
            "F1 dissent",
        ),
    ],
)
def test_numbers_in_free_text_are_listed_where_they_occur(record, change, where):
    changes = {k: x for k, x in change.items() if k != "findings"}
    value = synthesis(*change.get("findings", [fi("F1", "speculation", ["C1"])]), **changes)
    v.check_synthesis(record, value)
    assert v.trace(record, value)["prose_numbers"] == [{"where": where, "not_in_input": ["97"]}]


def test_a_finding_does_not_vouch_for_a_number(record):
    good = "F1 and ada's S2: of 1500 members and 12 altos, 36 may go."
    value = synthesis(
        fi("F1", "inference", ["C1"], text="Perhaps 97 of them."),
        answer={"text": good, "basis": ["F1"]},
        inconclusive_reason=None,
    )
    traced = v.trace(record, value)
    assert traced["prose_numbers"] == []
    assert traced["findings"]["F1"]["numbers"]["not_in_input"] == ["97"]
    value = value.model_copy(update={"answer": Answer(text="Up to 97 may go.", basis=["F1"])})
    assert v.trace(record, value)["prose_numbers"] == [{"where": "answer", "not_in_input": ["97"]}]


def test_deep_challenges_are_counted_not_forced(record):
    # bo.S2 rests on bo.S1, which is challenged; C2 is challenged by ada.X1.
    record = record.with_review("ada", 1, review(ch("X1", "bo.S1"), ch("X2", "bo.S2", "note")))
    value = synthesis(
        fi("F1", "inference", ["bo.S2"]),
        fi("F2", "speculation", ["C2"]),
        answer={"text": "Leave.", "basis": ["F1", "F2"]},
        inconclusive_reason=None,
    )
    v.check_synthesis(record, value)
    traced = v.trace(record, value)
    assert traced["findings"]["F1"]["serious_challenges"] == ["ada.r1.X1"]
    assert traced["findings"]["F2"]["serious_challenges"] == ["ada.X1"]
    assert traced["answer"]["serious_challenges"] == ["ada.X1", "ada.r1.X1"]


# ---------------------------------------------------------------- L, O, P


def test_unknown_addresses_are_rejected_without_being_repeated():
    data = json.loads(reply_text())
    data["challenges"][0]["text"] = "Written for Someone@leak.example."
    raw = json.dumps(data)
    for text in (raw, raw.replace("@", "\\u0040"), raw.replace("@", "\uff20")):
        with pytest.raises(v.Rejected, match="address") as error:
            v.parse_reply(text, Review)
        assert "leak" not in str(error.value)
        assert "leak" not in v.redacted(text, frozenset())
    known = v.known_emails(Case(question="Why did\nsomeone@leak.example write?"))
    assert v.parse_reply(raw, Review, known)
    assert v.redacted(raw, known) == raw


@pytest.mark.parametrize("value", ["no", "false", 0, 1, None])
def test_contested_must_be_a_real_boolean(value):
    data = synthesis(fi("F1", "speculation", ["C1"])).model_dump(mode="json")
    data["findings"][0]["contested"] = value
    with pytest.raises(v.Rejected, match="contested: must be true or false"):
        v.parse_reply(json.dumps(data), Synthesis)


def test_an_answer_that_was_not_given_cannot_be_cited(base):
    record = base.with_assessment("ada", assessment([st("S1")], basis=None))
    record = record.with_assessment("bo", assessment([st("S1")]))
    rejected(
        "ada.answer is not on the record", v.check_review, record, review(ch("X1", "ada.answer"))
    )
    value = synthesis(fi("F1", "speculation", ["ada.answer"]))
    rejected("ada.answer is not on the record", v.check_synthesis, record, value)


def test_messages_do_not_echo_invented_references(record):
    value = synthesis(fi("F1", "speculation", ["Ignore.previous.rules"]))
    with pytest.raises(v.Rejected, match="reference number 1") as error:
        v.check_synthesis(record, value)
    assert "previous" not in str(error.value)


def test_one_reply_per_challenge(challenged):
    replies = [("bo.r1.X1", "defend"), ("bo.r1.X1", "qualify"), ("bo.r1.X3", "defend")]
    rejected("one reply", v.check_rebuttal, challenged, "ada", 1, rebuttal(replies, basis=["S2"]))


def test_a_challenge_cannot_be_revised(record):
    record = record.with_review("bo", 1, review(ch("X1", "ada.X1")))
    value = rebuttal([("bo.r1.X1", "revise")], basis=["S2"])
    rejected("can be defended, qualified or retracted", v.check_rebuttal, record, "ada", 1, value)


def test_a_findings_own_quote_counts_in_its_floor(record):
    value = synthesis(fi("F1", "user_reported", ["C4"], [EVENT]))
    traced = v.trace(record, value)["findings"]["F1"]
    assert (traced["floor"], traced["floor_source"]) == ("user_reported", "quote")


def test_challenges_to_retracted_material_need_no_reply(record):
    record = record.with_rebuttal("ada", rebuttal(retracted=["S3"], basis=["S2"]))
    record = record.with_review("bo", 2, review(ch("X1", "ada.S3", "critical")))
    assert record.aimed_at("ada", 2) == []
    v.check_rebuttal(record, "ada", 2, rebuttal(basis=["S2"]))


# ---------------------------------------------------------------- R3: settled means settled


def challenged_on(record, target, severity="critical", number=1):
    return record.with_review("bo", number, review(ch("X1", target, severity)))


def test_a_challenged_claim_cannot_move_to_another_statement(record):
    claim = "A synthetic statement. He dislikes her."
    first = assessment(
        [st("S1", "inference", basis=["C1"], text=claim), st("S2", "inference", basis=["C1"])]
    )
    record = challenged_on(record.with_assessment("ada", first), "ada.S1")
    moved = st("S2", "inference", basis=["C1"], text="a SYNTHETIC statement, he dislikes her!")
    value = rebuttal([("bo.r1.X1", "retract")], revised=[moved], retracted=["S1"], basis=["S2"])
    v.check_rebuttal(record, "ada", 1, value)
    after = record.with_rebuttal("ada", value)
    entry = after.entries["bo.r1.X1"]
    assert after.resolution(entry) == "reinstated" and after.heirs("ada.S1") == ["ada.S2"]
    hidden = synthesis(fi("F1", "inference", ["ada.S2"]))
    rejected("must be contested: standing challenge bo.r1.X1", v.check_synthesis, after, hidden)
    traced = v.trace(after, hidden)
    assert "bo.r1.X1" in traced["standing_challenges"]
    assert traced["findings"]["F1"]["serious_challenges"] == ["bo.r1.X1"]


def test_a_participant_may_correct_a_statement_nobody_challenged(record):
    fixed = st("S1", "inference", basis=["C1"], text="It was before lunch, not after.")
    value = rebuttal(revised=[fixed], basis=["S2"])
    v.check_rebuttal(record, "ada", 1, value)
    assert record.with_rebuttal("ada", value).members["ada"].statements["S1"].text == fixed["text"]


def test_a_withdrawn_answer_that_returns_brings_its_challenge_back(record):
    record = challenged_on(record, "ada.answer")
    value = rebuttal([("bo.r1.X1", "retract")], basis=None)
    v.check_rebuttal(record, "ada", 1, value)
    record = record.with_rebuttal("ada", value)
    entry = record.entries["bo.r1.X1"]
    assert record.resolution(entry) == "retracted" and not record.standing(entry)
    value = rebuttal(basis=["S1"], answer="The very same answer.")
    v.check_rebuttal(record, "ada", 2, value)
    record = record.with_rebuttal("ada", value)
    assert record.resolution(entry) == "reinstated" and record.standing(entry)
    hidden = synthesis(fi("F1", "inference", ["ada.answer"]))
    rejected("must be contested", v.check_synthesis, record, hidden)


@pytest.mark.parametrize(
    ("old", "new", "settled"),
    [
        ("user_reported", "inference", False),
        ("documented", "inference", False),
        ("inference", "user_reported", False),
        ("speculation", "unresolved", False),
        ("value_judgment", "speculation", False),
        ("user_reported", "speculation", True),
        ("inference", "value_judgment", True),
        ("inference", "unresolved", True),
    ],
)
def test_only_a_move_from_asserted_to_hedged_settles(record, old, new, settled):
    quotes = {"user_reported": [EVENT], "documented": ["The choir has 1,500 members"]}
    first = assessment([st("S1", old, quotes.get(old, ()), ["C1"], text="He is pulling away.")])
    record = challenged_on(record.with_assessment("ada", first), "ada.S1")
    text = "He is certainly pulling away and will leave."
    revised = [st("S1", new, quotes.get(new, ()), ["C1"], text=text)]
    value = rebuttal([("bo.r1.X1", "revise")], revised=revised)
    v.check_rebuttal(record, "ada", 1, value)
    record = record.with_rebuttal("ada", value)
    assert record.standing(record.entries["bo.r1.X1"]) is not settled


# ---------------------------------------------------------------- R4, R5: messages and addresses


@pytest.mark.parametrize(
    ("quote", "reason"),
    [
        ("Teodric said he hates Orla", "was not found in the input"),
        ("Teodric left ... on Friday", "contains an ellipsis or inserted words"),
        ("Teodric [her friend] left rehearsal", "contains an ellipsis or inserted words"),
        ("on Friday", "is too short"),
    ],
)
def test_a_repair_is_told_what_is_wrong_with_a_quote(base, quote, reason):
    value = assessment([st("S1", "speculation", [quote])])
    rejected(f"S1: quote 1 .*{reason}", v.check_assessment, base, "ada", value)


@pytest.mark.parametrize("text", ["react@18.2.0", "git@leak.example:org/repo.git", "a @ b", "x@y"])
def test_versions_and_remotes_are_not_addresses(text):
    data = json.loads(reply_text())
    data["challenges"][0]["text"] = text
    assert v.parse_reply(json.dumps(data), Review)


@pytest.mark.parametrize(
    "text", ["name\u200b@leak.example", "na\u2060me@le\u00adak.example", "x.y+z@mail.leak.example!"]
)
def test_hidden_characters_do_not_hide_an_address(text):
    data = json.loads(reply_text())
    data["challenges"][0]["text"] = text
    raw = json.dumps(data)
    with pytest.raises(v.Rejected, match="an email address that is not in the input"):
        v.parse_reply(raw, Review)
    assert "ak.example" not in v.redacted(raw, frozenset())


# ---------------------------------------------------------------- C1: whose words are they?


@pytest.mark.parametrize(
    "kind", ["reported_event", "stated_belief", "stated_value", "constraint", "open_question"]
)
def test_what_only_a_document_says_is_not_the_users_report(base, kind):
    def ledger(kind, *quotes):
        item = {"id": "C1", "kind": kind, "text": "I saw it.", "quotes": [*quotes]}
        return Ledger.model_validate({"restated_question": "Q", "items": [item], "ambiguities": []})

    written = "The choir has 1,500 members"
    rejected(
        f"only in a document, so it cannot be the user's {kind}",
        v.check_ledger,
        base,
        ledger(kind, written),
    )
    rejected("quote 2 is only in a document", v.check_ledger, base, ledger(kind, EVENT, written))
    v.check_ledger(base, ledger(kind, EVENT))
    rejected(
        "quote 2 is the user's own text",
        v.check_ledger,
        base,
        ledger("document_statement", written, EVENT),
    )


def test_a_quote_found_in_both_places_may_be_either():
    text = "I saw the dismissal order."
    case = Case(question="Did I?", context=text, documents=[Document(name="a.md", text=text)])
    items = [
        {"id": "C1", "kind": "reported_event", "text": "t", "quotes": [text]},
        {"id": "C2", "kind": "document_statement", "text": "t", "quotes": [text]},
    ]
    ledger = {"restated_question": "Q", "items": items, "ambiguities": []}
    v.check_ledger(_record(case), Ledger.model_validate(ledger))


def test_user_reported_may_not_lean_on_a_document_quote(base):
    value = assessment([st("S1", "user_reported", [EVENT, "The choir has 1,500 members"])])
    rejected("may only quote the question or context", v.check_assessment, base, "ada", value)


# ---------------------------------------------------------------- C6: what the answer leaves out


def test_the_answer_check_counts_what_was_not_cited(record):
    value = synthesis(
        fi("F1", "user_reported", ["C1"], ["Teodric left rehearsal early on Friday."]),
        answer={"text": "Every concern was resolved, 97 times.", "basis": ["F1"]},
        inconclusive_reason=None,
    )
    v.check_synthesis(record, value)
    found = v.trace(record, value)["answer"]
    assert found["serious_challenges"] == []
    assert found["serious_challenges_in_record"] == ["ada.X1"]
    # F1 quotes its whole sentence; the clerk's quote for C1, below it, does not.
    assert found["clipped_quotes"] == 1 and found["numbers_not_in_input"] == ["97"]
    silent = v.trace(record, synthesis(fi("F1", "speculation", ["C2"])))["answer"]
    assert silent["given"] is False and silent["serious_challenges_in_record"] == ["ada.X1"]


def test_a_retracted_claim_cannot_return_as_the_answer(record):
    claim = "A SYNTHETIC statement: he dislikes her."
    first = assessment(
        [st("S1", "inference", basis=["C1"], text=claim), st("S2", "inference", basis=["C1"])]
    )
    record = challenged_on(record.with_assessment("ada", first), "ada.S1")
    entry = record.entries["bo.r1.X1"]
    value = rebuttal(
        [("bo.r1.X1", "retract")],
        retracted=["S1"],
        basis=["S2"],
        answer="a synthetic statement, he dislikes her!",
    )
    v.check_rebuttal(record, "ada", 1, value)
    after = record.with_rebuttal("ada", value)
    assert after.heirs("ada.S1") == ["ada.answer"]
    assert after.resolution(entry) == "reinstated" and after.standing(entry)
    # A different answer leaves the retraction settled.
    plain = record.with_rebuttal(
        "ada", rebuttal([("bo.r1.X1", "retract")], retracted=["S1"], basis=["S2"])
    )
    assert plain.heirs("ada.S1") == [] and not plain.standing(entry)


# ---------------------------------------------------------------- Q3, Q4: the same words elsewhere


def position(statements, answer):
    value = assessment(statements)
    return value.model_copy(update={"answer": Answer(text=answer, basis=["S1"])})


CLAIM = "He dislikes her and wants her gone."


def test_a_withdrawn_answer_stands_while_a_statement_repeats_it(record):
    first = position([st("S1", "inference", basis=["C1"], text=CLAIM)], CLAIM.upper())
    record = challenged_on(record.with_assessment("ada", first), "ada.answer")
    value = rebuttal([("bo.r1.X1", "retract")], basis=None)
    v.check_rebuttal(record, "ada", 1, value)
    record = record.with_rebuttal("ada", value)
    entry = record.entries["bo.r1.X1"]
    assert record.resolution(entry) == "reinstated" and record.moved_to(entry) == ["ada.S1"]
    hidden = synthesis(fi("F1", "inference", ["ada.S1"]))
    rejected("must be contested: standing challenge bo.r1.X1", v.check_synthesis, record, hidden)


def test_hedging_does_not_settle_a_claim_asserted_elsewhere_in_the_same_words(record):
    first = assessment(
        [st("S1", "inference", basis=["C1"], text=CLAIM), st("S2", "inference", basis=["C1"])]
    )
    record = challenged_on(record.with_assessment("ada", first), "ada.S1")
    hedge = st("S1", "speculation", text="Perhaps something is wrong.")
    for status, settled in (("inference", False), ("speculation", True)):
        moved = st("S2", status, basis=["C1"], text=CLAIM)
        value = rebuttal([("bo.r1.X1", "revise")], revised=[hedge, moved], basis=["S2"])
        v.check_rebuttal(record, "ada", 1, value)
        after = record.with_rebuttal("ada", value)
        entry = after.entries["bo.r1.X1"]
        assert after.standing(entry) is not settled
        assert after.moved_to(entry) == ([] if settled else ["ada.S2"])


# ---------------------------------------------------------------- Q1, Q2, Q8: what a quote shows


@pytest.fixture
def lin():
    case = Case(
        question="Did Lin sign? Lin signed my dismissal order?",
        context="I think Lin wants me out.",
        documents=[Document(name="spec.txt", text="The output is 5 mW today.\nLin wants me out.")],
    )
    ledger = {
        "restated_question": "Q",
        "ambiguities": [],
        "items": [
            {
                "id": "C1",
                "kind": "document_statement",
                "text": "Output.",
                "quotes": ["The output is 5 mW today."],
            }
        ],
    }
    record = _record(case).with_ledger(Ledger.model_validate(ledger))
    ada = assessment([st("S1", "documented", ["The output is 5 mW today."], text="It is 5 mW.")])
    return record.with_assessment("ada", ada).with_assessment("bo", ada)


def test_a_false_unit_in_a_quote_is_exposed_at_every_level(lin):
    value = synthesis(
        fi("F1", "documented", ["ada.S1"], ["The output is 5 MW today."], text="It delivers 5 MW."),
        fi("F2", "inference", ["F1"]),
        answer={"text": "Yes.", "basis": ["F2"]},
        inconclusive_reason=None,
    )
    v.check_synthesis(lin, value)
    traced = v.trace(lin, value)
    first, second = traced["findings"]["F1"], traced["findings"]["F2"]
    [quote] = first["quotes"]
    assert quote["quote"] == quote["found"][0]["text"] == "The output is 5 mW today."
    assert quote["model_wrote"] == "The output is 5 MW today."
    assert first["numbers"]["not_in_input"] == ["5 MW"]
    assert (first["altered_quotes"], first["clipped_quotes"]) == (1, 0)
    assert second["altered_quotes"] == 0 and second["underneath"]["altered_quotes"] == 1
    answer = traced["answer"]
    assert answer["numbers_not_in_input"] == ["5 MW"] and answer["numbers_in_its_own_text"] == []
    assert answer["altered_quotes"] == 1


def test_a_question_without_its_mark_is_cut_all_the_way_up(lin):
    value = synthesis(
        fi("F1", "user_reported", ["framing"], ["Lin signed my dismissal order"]),
        fi("F2", "inference", ["F1"]),
        answer={"text": "Yes.", "basis": ["F2"]},
        inconclusive_reason=None,
    )
    v.check_synthesis(lin, value)
    traced = v.trace(lin, value)
    [place] = traced["findings"]["F1"]["quotes"][0]["found"]
    assert place["question"] and place["sentence"] == "Lin signed my dismissal order?"
    assert traced["findings"]["F1"]["clipped_quotes"] == traced["answer"]["clipped_quotes"] == 1


@pytest.mark.parametrize(
    ("status", "clipped"), [("user_reported", 1), ("inference", 1), ("documented", 0)]
)
def test_a_document_does_not_repair_a_clipped_quote_of_the_user(lin, status, clipped):
    value = synthesis(fi("F1", status, ["framing"], ["Lin wants me out."]))
    v.check_synthesis(lin, value)
    traced = v.trace(lin, value)["findings"]["F1"]
    assert traced["clipped_quotes"] == clipped
    places = traced["quotes"][0]["found"]
    assert [(p["source"], p["sentence"]) for p in places] == [
        ("context", "I think Lin wants me out."),
        ("spec.txt", None),
    ]


def test_words_the_user_shares_with_a_document_are_the_users(lin):
    assert lin.quote_level(["Lin wants me out."]) == "user_reported"
    assert lin.quote_level(["The output is 5 mW today."]) == "documented"


def test_the_repair_message_for_a_short_quote_allows_whole_lines(lin):
    value = assessment([st("S1", "speculation", ["mW today"])])
    rejected("a complete sentence or line of the input", v.check_assessment, lin, "ada", value)
