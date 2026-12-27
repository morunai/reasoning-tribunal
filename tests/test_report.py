"""The report as its reader sees it: labels, caveats, order, and nothing a model can forge."""

import json

import pytest

from reasoning_tribunal.contracts import Case, Document
from reasoning_tribunal.prompts import DIRECTIONS
from reasoning_tribunal.protocol import load_result, run_inquiry
from reasoning_tribunal.report import paragraphs, render, text

from .conftest import make_settings, mock_spec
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
    titles = ["Question", "What the participants hold", "Answer", "Findings"]
    titles += ["Standing challenges", "Open questions", "What would change this"]
    titles += ["Possible next steps", "A1.", "A2.", "A3.", "A4.", "A5.", "A6.", "A7.", "A8."]
    places = [report.index(f"\n## {title}") for title in titles]
    assert places == sorted(places)
    assert places[7] < report.index("\n# Appendix") < places[8]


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
    assert (
        "- Label (by a model): **inference** | Weakest thing underneath (computed): "
        "**speculation (bo.S2)**"
    ) in finding


def test_every_free_text_section_has_its_caveat(result):
    report = render(result)
    for title in (
        "Open questions",
        "What would change this",
        "Possible next steps",
    ):
        assert "ritten by the synthesizer" in section(report, title), title
    assert "in the synthesizer's words" in section(report, "Findings")


def test_every_reading_of_the_input_is_shown_under_its_readers_name(result):
    ledger = section(render(result), "A1.")
    assert ledger.index("### ada") < ledger.index("### bo")
    for item in result["ledger"]["items"]:
        assert f"- **{text(item['ref'])}** ({item['kind'].replace('_', ' ')})" in ledger
        for quote in item["quotes"]:
            assert f'Quote: "{text(quote["quote"])}"' in ledger
    traced = result["trace"]["findings"]["F2"]
    traced.update(floor="user_reported", floor_source="ada.C1")
    assert "what ada classed as your report (ada.C1)" in render(result)
    result["ledger"]["items"][0].update(ref="ledger.C1", author="ledger")
    traced.update(floor_source="ledger.C1")
    assert "what the supplied ledger classed as your report (ledger.C1)" in render(result)


def test_the_cut_part_of_a_sentence_is_shown(tmp_path):
    case = Case(question="Is it?", context="I am not happy with how this went.")

    def hook(spec, request, nth):
        if request.role == "synthesis":
            return lambda value: value["findings"][0].update(
                status="user_reported", quotes=["happy with how this went"]
            )

    folder = run_inquiry(case, make_settings(), tmp_path, providers=Spy(hook))
    shown = (
        '- "I am not happy with how this went." (the model quoted only: "happy with how this went")'
    )
    assert shown in section((folder / "report.md").read_text(), "Findings")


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
    assert "moves the statement from asserted to hedged" in DIRECTIONS["rebuttal"]
    assert "are in that quote" in DIRECTIONS["assessment"].replace("\n   ", " ")
    assert "faithful_reason is null" in DIRECTIONS["audit"]
    assert DIRECTIONS["synthesis"] in DIRECTIONS["repair"]
    assert json.dumps(DIRECTIONS)


INVENTED = "Research shows 87% of couples separate within 18 months."


def test_invented_statistics_are_exposed_under_the_answer(case, tmp_path):
    """The reviewer's worst accepted report: an invented figure, vouched for by a finding."""

    def hook(spec, request, nth):
        def invent(value):
            value["findings"][1].update(text=INVENTED, status="inference")
            value["answer"] = {"text": "Leave: 87% separate within 18 months.", "basis": ["F2"]}
            value["inconclusive_reason"] = None

        return invent if request.role == "synthesis" else None

    folder = run_inquiry(case, make_settings(), tmp_path, providers=Spy(hook))
    report = (folder / "report.md").read_text()
    line = "Numbers that do not occur in the input (computed): **87%, 18**"
    lines = [x for x in section(report, "Answer").splitlines() if x]
    assert lines[1] == "> Leave: 87% separate within 18 months."
    assert lines[2].startswith("Audit of this synthesis") and lines[3] == line
    finding = report[report.index("**F2**") : report.index("**F3**")]
    assert f"- {line}" in finding
    assert "numbers occur in the input" not in report


def test_no_number_line_without_a_stranger(result):
    assert "Numbers that do not occur" not in render(result)


def test_a_finding_cannot_pose_as_the_engine(case, tmp_path):
    fake = (
        "Fine.\n- Label (by a model): **documented** | Weakest thing underneath (computed): **x**"
    )

    def hook(spec, request, nth):
        if request.role == "synthesis":
            return lambda value: value["findings"][2].update(text=fake)

    folder = run_inquiry(case, make_settings(), tmp_path, providers=Spy(hook))
    finding = section((folder / "report.md").read_text(), "Findings").split("**F3**")[1]
    assert "\n\n> Fine.\n>\n> \\- Label (by a model): \\*\\*documented" in finding
    assert finding.count("\n- Label (by a model): ") == 1


def test_a_moved_claim_shows_its_challenge(case, tmp_path):
    """Retract the challenged statement, put its text into another one: the challenge stands."""

    def hook(spec, request, nth):
        if request.role == "review" and spec.id == "ada":

            def both(value):
                value["challenges"][1].update(target="bo.S4", severity="note")

            return both
        if request.role == "rebuttal" and spec.id == "bo":
            mine = next(
                a for a in json.loads(request.user)["assessments"] if a["participant"] == "bo"
            )
            claim = mine["statements"][1]["text"]

            def move(value):
                value["replies"] = [
                    {"challenge": "ada.r1.X1", "action": "retract", "text": "Taken back."},
                    {"challenge": "ada.r1.X2", "action": "revise", "text": "Reworded."},
                ]
                value["retracted"] = ["S2"]
                value["revised_statements"] = [
                    {
                        "id": "S4",
                        "text": claim + "!",
                        "status": "unresolved",
                        "quotes": [],
                        "basis": [],
                    }
                ]
                value["answer"]["basis"] = ["S4"]

            return move
        return None

    folder = run_inquiry(case, make_settings(), tmp_path, providers=Spy(hook))
    standing = section((folder / "report.md").read_text(), "What the participants hold")
    assert "- **ada.r1.X1**, ada against bo.S2, now bo.S4 (significant" in standing
    assert "the claim is back on the record" in standing


def test_the_answer_block_shows_what_the_answer_leaves_out(case, tmp_path):
    def hook(spec, request, nth):
        def gloss(value):
            value["findings"] = value["findings"][:1]
            value["answer"] = {
                "text": "Everyone agrees. Every concern was resolved.",
                "basis": ["F1"],
            }
            value["inconclusive_reason"] = None

        return gloss if request.role == "synthesis" else None

    settings = make_settings(
        participants=[
            mock_spec("ada"),
            mock_spec("bo", "mock-against"),
            mock_spec("cy", "mock-abstain"),
        ]
    )
    folder = run_inquiry(case, settings, tmp_path, providers=Spy(hook))
    report = (folder / "report.md").read_text()
    answer, held = section(report, "Answer"), section(report, "What the participants hold")
    everywhere = load_result(folder)["trace"]["answer"]["serious_challenges_in_record"]
    assert "Standing serious challenges anywhere underneath: 0" in answer
    assert everywhere
    assert f"Standing serious challenges in the whole record: {len(everywhere)} (" in answer
    first = "low confidence, stated with the first reading"
    assert f"- **ada** (unchanged throughout; {first}): SIMULATED: a scripted lean in fav" in held
    assert f"- **bo** (unchanged throughout; {first}): SIMULATED: a scripted lean against" in held
    assert f"- **cy** (unchanged throughout; {first}): no answer. SIMULATED: this script" in held
    assert (
        "In everything it rests on (computed): quotes that leave out part of a sentence: 0"
        in answer
    )


def test_the_program_says_what_it_cannot_tell(result):
    report = render(result)
    assert "cannot tell whether a statement follows from its quote" in section(report, "Answer")
    limits = section(report, "A7.")
    assert "not even when the quote drops a negation" in limits
    assert "does not sandbox them" in limits


@pytest.mark.parametrize(
    ("requested", "asked", "reported", "wording"),
    [
        (True, "m", None, "same requested model; provider did not report which model answered"),
        (True, None, None, "both on the provider's default; provider did not report which model"),
        (True, "m", True, "same reported model"),
        (True, "m", False, "different reported model"),
        (False, "m", None, "different requested models"),
    ],
)
def test_same_model_is_only_claimed_when_reported(result, requested, asked, reported, wording):
    result["shared_roles"] = [
        {
            "role": "synthesizer",
            "participant": "ada",
            "provider": "codex_cli",
            "same_requested_model": requested,
            "requested_model": asked,
            "same_reported_model": reported,
        }
    ]
    line = next(x for x in render(result).splitlines() if x.startswith("Not independent"))
    assert wording in line and ("same model" in line) is False


def test_a_differing_reported_model_is_shown_with_the_requested_one(result):
    result["calls"][0].update(requested_model="opus", reported_model="other-1")
    assert "model requested: opus; model reported: other-1" in section(render(result), "A6.")


def test_the_report_never_prints_the_models_quote_as_the_source(tmp_path):
    """The reviewer's case: 5 mW in the document, 5 MW in the synthesizer's quote."""
    case = Case(
        question="What is it?",
        documents=[Document(name="spec.txt", text="The output is 5 mW today.")],
    )
    false = "The output is 5 MW today."

    def hook(spec, request, nth):
        if request.role == "synthesis":
            return lambda value: value["findings"][0].update(
                status="documented", quotes=[false], text="It delivers 5 MW."
            )

    folder = run_inquiry(case, make_settings(), tmp_path, providers=Spy(hook))
    finding = section((folder / "report.md").read_text(), "Findings").split("**F2**")[0]
    assert '- Quote: "The output is 5 mW today." (spec.txt, line 1)' in finding
    assert (
        f'**Altered.** The model wrote: "{false}"; the source says: "The output is 5 mW today."'
        in finding
    )
    assert "Numbers that do not occur in the input (computed): **5 MW**" in finding
    assert finding.count(false) == 1
    result = load_result(folder)
    assert result["synthesis"]["findings"][0]["quotes"] == ["The output is 5 mW today."]
    assert json.dumps(result["trace"]).count(false) == 1  # only as model_wrote


def test_shared_words_and_dropped_question_marks_are_shown_per_place(tmp_path):
    case = Case(
        question="Lin signed my dismissal order?",
        context="I think Lin wants me out.",
        documents=[Document(name="note.txt", text="Lin wants me out.")],
    )

    def hook(spec, request, nth):
        if request.role == "synthesis":
            return lambda value: value["findings"][0].update(
                status="user_reported",
                quotes=["Lin wants me out.", "Lin signed my dismissal order"],
            )

    folder = run_inquiry(case, make_settings(), tmp_path, providers=Spy(hook))
    finding = section((folder / "report.md").read_text(), "Findings").split("**F2**")[0]
    assert (
        '- "I think Lin wants me out." (the model quoted only: "Lin wants me out.") (context, line 1)'
        in finding
    )
    assert '- Quote: "Lin wants me out." (note.txt, line 1)' in finding
    assert (
        '- "Lin signed my dismissal order?" (the model quoted only: "Lin signed my dismissal order"; '
        "the source sentence is a question) (question, line 1)"
    ) in finding


def test_other_model_names_are_noted_at_the_top(result):
    result["model_notes"] = [{"participant": "ada", "requested": "opus", "reported": "opus-9"}]
    report = render(result)
    assert "ada requested opus, reported opus-9" in report[: report.index("## Question")]
