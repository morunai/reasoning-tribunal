"""The report as its reader sees it: labels, caveats, order, and nothing a model can forge."""

import json

import pytest

from reasoning_tribunal.contracts import Case
from reasoning_tribunal.prompts import DIRECTIONS
from reasoning_tribunal.protocol import load_result, run_inquiry
from reasoning_tribunal.report import paragraphs, render, text

from .conftest import make_settings
from .test_protocol import Spy


@pytest.fixture
def result(case, tmp_path):
    def answering(value):
        value["answer"] = {
            "text": "First paragraph.\n\n# Not a heading\n- not a bullet",
            "basis": ["F2"],
        }
        value["inconclusive_reason"] = None

    spy = Spy(lambda spec, request, nth: answering if request.role == "synthesis" else None)
    return load_result(run_inquiry(case, make_settings(), tmp_path / "runs", providers=spy))


def section(report, title):
    start = report.index(f"## {title}")
    return report[start : report.find("\n## ", start + 5)]


def test_the_part_to_read_comes_first_and_is_short(result):
    report = render(result)
    titles = ["Question", "Answer", "Findings", "Disagreements", "Standing challenges"]
    titles += ["What each participant changed", "Open questions", "What would change this"]
    titles += ["Possible next steps", "A1.", "A2.", "A3.", "A4.", "A5.", "A6.", "A7."]
    places = [report.index(f"\n## {title}") for title in titles]
    assert places == sorted(places)
    assert places[8] < report.index("\n# Appendix") < places[9]


def test_answer_is_paragraphs_with_a_caveat_and_computed_lines(result):
    answer = section(render(result), "Answer")
    assert "> First paragraph.\n>\n> \\# Not a heading\n>\n> \\- not a bullet" in answer
    assert "Written by a model. The program checked only which findings it cites" in answer
    assert "Weakest thing among what it cites (computed): speculation" in answer
    found = result["trace"]["answer"]["serious_challenges"]
    assert found and f"Standing serious challenges anywhere underneath: {len(found)} (" in answer
    assert "contested finding" not in answer


def test_labels_say_quoted_never_said(result):
    report = render(result)
    assert "quotes a supplied document" in report
    assert "says it" not in report and "said it" not in report
    finding = section(report, "Findings")
    assert "Label: **inference**" in finding
    assert "Weakest thing underneath (computed): **speculation (bo.S2)**" in finding


def test_every_free_text_section_has_its_caveat(result):
    report = render(result)
    for title in (
        "Disagreements",
        "Open questions",
        "What would change this",
        "Possible next steps",
    ):
        assert "ritten by the synthesizer" in section(report, title), title
    assert "in the synthesizer's words" in section(report, "Findings")


def test_clerk_output_is_shown_and_blamed_on_the_clerk(result):
    report = render(result)
    ledger = section(report, "A1.")
    for item in result["ledger"]["items"]:
        for quote in item["quotes"]:
            assert f'Quote: "{text(quote["quote"])}"' in ledger
    traced = result["trace"]["findings"]["F2"]
    traced.update(floor="user_reported", floor_source="C1")
    assert "what the clerk classed as your report (C1)" in render(result)
    result["ledger"]["source"] = "caller"
    assert "what the supplied ledger classed as your report (C1)" in render(result)


def test_the_cut_part_of_a_sentence_is_shown(tmp_path):
    case = Case(question="Is it?", context="I am not happy with how this went.")

    def hook(spec, request, nth):
        if request.role == "synthesis":
            return lambda value: value["findings"][0].update(
                status="user_reported", quotes=["happy with how this went"]
            )

    folder = run_inquiry(case, make_settings(), tmp_path, providers=Spy(hook))
    assert (
        'Only part of: "I am not happy with how this went."' in (folder / "report.md").read_text()
    )


def test_all_challenges_are_listed_and_the_audit_does_not_overclaim(result):
    report = render(result)
    everything = section(report, "A4.")
    for item in result["challenges"]:
        assert f"- **{text(item['ref'])}** against" in everything
    assert "does not detect a rewrite of the whole folder" in report


@pytest.mark.parametrize(
    ("raw", "shown"),
    [
        ("- Label: fake", "\\- Label: fake"),
        ("1. fake", "1\\. fake"),
        ("23) fake", "23\\) fake"),
        ("---", "\\---"),
        ("===", "\\==="),
        ("# fake", "\\# fake"),
        ("> fake", "&gt; fake"),
        ("+ fake", "\\+ fake"),
        ("    code", "code"),
        ("a\n- b\r\nc\u2028d", "a - b c d"),
        ("see https://x.example and www.x.example", "see https\\://x.example and www\\.x.example"),
        ("[a](b) <i> `c` &#58;", "\\[a\\](b) &lt;i&gt; \\`c\\` &amp;\\#58;"),
        ("2.5 percent", "2.5 percent"),
    ],
)
def test_text_is_inert(raw, shown):
    assert text(raw) == shown


@pytest.mark.parametrize(
    "code",
    [
        0x1B,
        0x9B,
        0xAD,
        0x200B,
        0x200D,
        0x202E,
        0x2060,
        0x2066,
        0xFEFF,
        0x61C,
        0xE0041,
        0xE0101,
        0x3164,
        0xE000,
    ],
)
def test_invisible_characters_are_spelled_out(code):
    assert text(f"a{chr(code)}b") == f"aU\\+{code:04X}b"


def test_paragraphs_stay_inside_the_quotation():
    lines = paragraphs("one\n\n\ntwo\n**Label**: x")
    assert lines == ["> one", ">", "> two", ">", "> \\*\\*Label\\*\\*: x"]


def test_every_role_is_told_the_either_or_rules():
    for role in ("assessment", "rebuttal", "synthesis"):
        assert "then answer is an object and inconclusive_reason is null" in DIRECTIONS[role]
        assert "then answer is null and inconclusive_reason is a text" in DIRECTIONS[role]
    assert "no_challenge_reason is null" in DIRECTIONS["review"]
    assert "and then dissent is null" in DIRECTIONS["synthesis"]
    assert "change_conditions: at least one" in DIRECTIONS["synthesis"]
    assert "strictly WEAKER" in DIRECTIONS["rebuttal"]
    assert "own quotes" in DIRECTIONS["ledger"]
    assert json.dumps(DIRECTIONS)
