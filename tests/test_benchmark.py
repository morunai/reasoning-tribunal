"""The benchmark harness, with scripted participants only. All case text is synthetic."""

import json
import os
import re
import signal
import stat
import sys
import threading
from pathlib import Path

import pytest
from typer.testing import CliRunner

from reasoning_tribunal import benchmark
from reasoning_tribunal.cli import app
from reasoning_tribunal.contracts import Completion, ParticipantSpec, ProviderError
from reasoning_tribunal.evidence import canonical, digest
from reasoning_tribunal.jobs import build_case

ROOT = Path(__file__).resolve().parents[1]
QUESTION = "Synthetic: should Orla leave the invented choir because Teodric dislikes her?\r\n"
CONTEXT = "  Synthetic context. Teodric left rehearsal early on Friday.\n\tHe can’t stand me.\n\n"
MINUTES = "Synthetic minutes.\nThe choir has 1,500 members – and 12 altos."
SCORES = {
    "scores": [
        {"criterion": n, "score": 3, "reason": "Scripted.", "instances": []} for n in range(1, 14)
    ]
}
REAL = [
    ParticipantSpec(id="claude", provider="claude_cli", model="claude-stub-1"),
    ParticipantSpec(id="codex", provider="codex_cli"),
]


@pytest.fixture
def folder(tmp_path):
    path = tmp_path / "case"
    (path / "documents").mkdir(parents=True)
    (path / "question.txt").write_bytes(QUESTION.encode())
    (path / "context.md").write_bytes(CONTEXT.encode())
    (path / "documents" / "minutes.md").write_bytes(MINUTES.encode())
    return path


class Stub:
    """Plays claude and codex. Every reply carries a token of its own."""

    def __init__(self, fail=()):
        self.fail, self.seen = set(fail), []

    def complete(self, spec, request, *, deadline, cancel):
        self.seen.append((spec, request))
        if spec.id in self.fail:
            raise ProviderError("auth", "Not logged in")
        if request.role == "judge":
            return Completion(canonical(SCORES), None, None, 0.1)
        usage = {"input_tokens": 10, "cache_read_input_tokens": 5, "output_tokens": 7}
        if spec.id == "claude":
            usage["cost_usd"] = 0.25
        text = canonical({"report": f"TOKEN-{len(self.seen)}-END"})
        return Completion(text, "claude-stub-1" if spec.id == "claude" else None, usage, 0.1)


@pytest.fixture
def stub(monkeypatch):
    """No test here can reach a real CLI: names resolve to specs without looking for one."""
    made = Stub()
    monkeypatch.setattr(benchmark, "provider_for", lambda spec: made)
    monkeypatch.setattr(
        benchmark,
        "participants_from_names",
        lambda names, allowed: [
            spec
            for name in dict.fromkeys(names)
            for spec in REAL
            if spec.id == name.partition(":")[0]
        ],
    )
    return made


def cli(command, *args):
    result = CliRunner().invoke(app, ["benchmark", command, *map(str, args)])
    for private in ("Orla", "Teodric", "altos", "stand me", "TOKEN-"):
        assert private not in result.output
    return result


def go(folder, out, *args):
    result = cli("run", folder, "--out", out, *args)
    assert result.exit_code == 0, result.output
    return result


def load(path):
    return json.loads(path.read_text())


def tokens(text):
    return set(re.findall(r"TOKEN-\d+-END|SCRIPTED|SIMULATED", text))


# --------------------------------------------------------------------- consent


def test_the_plan_sends_nothing_and_writes_nothing(folder, stub, tmp_path):
    result = go(folder, tmp_path / "out")
    assert not stub.seen and not (tmp_path / "out").exists()
    for phrase in (
        "--approve claude,codex",
        "NOTHING HAS BEEN SENT",
        "not sandboxed",
        "email address and the date",
        "inference is not local",
        "MCP host agent",
        "Rejected raw replies",
        "Together: 28 calls normally, at most 80",
        "claude: A (sole author); C (participant",
    ):
        assert phrase in result.output


@pytest.mark.parametrize("given", ["claude", "claude,codex,gemini", "Claude,codex", "", "all"])
def test_anything_but_the_exact_approval_is_refused(folder, stub, tmp_path, given):
    result = cli("run", folder, "--out", tmp_path / "out", "--approve", given)
    assert result.exit_code == 1 and "exactly the providers" in result.output
    assert "Who receives the text" in result.output
    assert not stub.seen and not (tmp_path / "out").exists()


def test_the_mcp_server_may_use_only_the_approved_providers(tmp_path):
    arm = benchmark.plan_arms(REAL, ["D"], 1)[0]
    command = benchmark.server_command(arm, tmp_path)
    assert command[command.index("--providers") + 1] == "claude,codex"
    assert [benchmark.participant_name(s) for s in arm.specs] == ["claude:claude-stub-1", "codex"]


def test_a_tribunal_participant_cannot_start_a_benchmark(folder, stub, tmp_path, monkeypatch):
    monkeypatch.setenv("REASONING_TRIBUNAL_DEPTH", "1")
    assert cli("run", folder, "--out", tmp_path / "out").exit_code == 1


# ----------------------------------------------------------------------- files


def test_git_work_trees_are_refused(folder, stub, tmp_path):
    repo = tmp_path / "repo"
    (repo / "deep").mkdir(parents=True)
    (repo / ".git").write_text("gitdir: elsewhere")  # a linked work tree has a file here
    (tmp_path / "link").symlink_to(repo / "deep")
    for out in (repo / "out", repo / "deep" / "out", tmp_path / "link" / "out"):
        result = cli("run", folder, "--out", out, "--approve", "claude,codex")
        assert result.exit_code == 1 and "Git work tree" in result.output
    folder.rename(repo / "case")
    result = cli("run", repo / "case", "--out", tmp_path / "out", "--approve", "claude,codex")
    assert result.exit_code == 1 and "CASE_DIR is inside a Git work tree" in result.output
    assert not stub.seen


def test_the_output_folder_must_be_new_and_apart(folder, stub, tmp_path):
    (tmp_path / "used").mkdir()
    for out in (tmp_path / "used", tmp_path / "no" / "parent", folder / "out"):
        assert cli("run", folder, "--out", out, "--approve", "claude,codex").exit_code == 1
    assert not stub.seen


@pytest.mark.parametrize("name", ["context.txt", "contxt.md", "question"])
def test_a_misnamed_or_doubled_file_is_not_ignored(folder, stub, tmp_path, name):
    (folder / name).write_text("Synthetic.")
    assert cli("run", folder, "--out", tmp_path / "out").exit_code == 1


# ------------------------------------------------------------------- redaction


def redactions(folder, *lines):
    (folder / "redactions.txt").write_text("\n".join(lines), encoding="utf-8")


def test_redaction_reaches_every_text_and_file_name(folder, stub, tmp_path):
    (folder / "documents" / "minutes.md").rename(folder / "documents" / "Orla_Vane notes.md")
    (folder / "documents" / "Orla_Vane notes.md").write_text("Synthetic. Orla Vane met Orla.")
    # The second replacement contains the first term's replacement; nothing is replaced twice.
    redactions(folder, "Orla => PERSON-A", "Orla Vane => PERSON-B", "", "Teodric => PERSON-C")
    out = tmp_path / "out"
    result = go(folder, out, "--arms", "A", "--approve", "claude")
    assert "Redaction: 3 entries, 6 replacements" in result.output
    assert (out / "frozen/documents/PERSON-A_Vane_notes.md").read_text() == (
        "Synthetic. PERSON-B met PERSON-A."
    )
    assert load(out / "benchmark.json")["redaction"] == {"entries": 3, "replacements": 6}
    for path in out.rglob("*"):
        assert "Orla" not in path.name and path.name != "redactions.txt"
        if path.is_file():
            assert not re.search("orla|teodric", path.read_text(), re.IGNORECASE), path


@pytest.mark.parametrize(
    "left", ["TEODRIC came", "Teo\u00addric came", "Jose\u0301 came", "Mira\nSol came"]
)
def test_a_leftover_in_another_spelling_stops_everything(folder, stub, tmp_path, left):
    (folder / "context.md").write_text("Synthetic. " + left, encoding="utf-8")
    redactions(folder, "Teodric => P1", "Jos\u00e9 => P2", "Mira Sol => P3")
    result = cli("run", folder, "--out", tmp_path / "out", "--approve", "claude,codex")
    assert result.exit_code == 1 and "still occurs in the context" in result.output
    assert not stub.seen and not (tmp_path / "out").exists()


def test_a_leftover_in_a_file_name_stops_everything(folder, stub, tmp_path):
    (folder / "documents" / "orla-vane.md").write_text("Synthetic.")
    redactions(folder, "Orla Vane => P1")
    result = cli("run", folder, "--out", tmp_path / "out")
    assert result.exit_code == 1 and "file name of document 2" in result.output


@pytest.mark.parametrize("line", ["Teodric", "Teodric =>", "=> P1", "a => b => c"])
def test_malformed_redactions_name_the_line_only(folder, stub, tmp_path, line):
    redactions(folder, "Orla => P1", line)
    result = cli("run", folder, "--out", tmp_path / "out")
    assert result.exit_code == 1 and "redactions.txt line 2" in result.output


# ------------------------------------------------------------------------ arms


def test_all_arms_offline_end_to_end(folder, tmp_path):
    """The tribunal arms go through a real MCP server process."""
    out = tmp_path / "out"
    go(folder, out, "--participants", "mock", "--mode", "decision_review")
    arms = ["A", "B", "C", "D", "E-mock_a", "E-mock_b"]
    record, metrics = load(out / "benchmark.json"), load(out / "metrics.json")
    assert record["status"] == "complete" and record["arms"] == arms
    assert [(a["arm"], a["status"], a["error"]) for a in metrics["arms"]] == [
        (arm, "complete", None) for arm in arms
    ]

    # The same bytes everywhere.
    texts = {"question.txt": QUESTION, "context.txt": CONTEXT, "documents/minutes.md": MINUTES}
    for name, text in texts.items():
        assert (out / "frozen" / name).read_bytes() == text.encode()
        assert record["frozen_sha256"][name] == digest(text.encode())
    given = {
        "question": QUESTION,
        "context": CONTEXT,
        "documents": [{"name": "minutes.md", "text": MINUTES}],
    }
    requests = [*out.glob("arms/*/calls/*.request.json"), *out.glob("runs/*/calls/*.request.json")]
    assert len(requests) > 20
    from reasoning_tribunal.prompts import MODES

    for path in requests:
        asked = load(path)
        assert json.loads(asked["user"])["input"] == given
        assert "KIND OF EXAMINATION: " + MODES["decision_review"] in asked["system"]

    # Two runs, C without a review; neither saw a baseline, no baseline saw them.
    runs = {a["arm"]: out / "runs" / a["run_id"] for a in metrics["arms"] if "run_id" in a}
    assert set(runs) == {"C", "D"} and runs["C"] != runs["D"]
    assert not list(runs["C"].glob("calls/*review*")) and list(runs["D"].glob("calls/*review*"))
    for arm, run in runs.items():
        assert (out / "arms" / arm / "output.md").read_text() == (run / "report.md").read_text()
        assert runs["D" if arm == "C" else "C"].name not in (run / "report.md").read_text()
    for path in requests:
        assert not tokens(path.read_text()) & (
            {"SCRIPTED"} if "runs" in path.parts else {"SIMULATED"}
        )

    # Private.
    assert stat.S_IMODE(out.stat().st_mode) == 0o700
    for path in out.rglob("*"):
        assert stat.S_IMODE(path.stat().st_mode) & 0o077 == 0, path
    summary = (out / "summary.md").read_text()
    assert "measurements only" in summary and "not reported" in summary


def test_no_baseline_sees_anothers_output(folder, stub, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B,E", "--self-critique-rounds", 2, "--approve", "claude,codex")
    assert [spec.id for spec, _ in stub.seen] == ["claude", "codex"] + ["claude"] * 5 + [
        "codex"
    ] * 5
    # What each call may contain: the arm's own current draft and critique.
    own = [[], [], [], [3], [3, 4], [5], [5, 6], [], [8], [8, 9], [10], [10, 11]]
    for (_, request), numbers in zip(stub.seen, own, strict=True):
        assert tokens(request.user) == {f"TOKEN-{n}-END" for n in numbers}
        assert not tokens(request.system)
        assert set(json.loads(request.user)) <= {"input", "draft", "critique"}
    first = stub.seen[0][1]
    for place in (1, 2, 7):  # B and both drafts of E ask exactly what A asks
        assert stub.seen[place][1] == first
    for name, token in (("A", 1), ("B", 2), ("E-claude", 7), ("E-codex", 12)):
        assert (out / "arms" / name / "output.md").read_text() == f"TOKEN-{token}-END"
    assert (out / "arms/E-claude/critique-2.md").read_text() == "TOKEN-6-END"


def test_the_prompts_are_generic():
    for text in (benchmark.BASELINE_PROMPT, benchmark.CRITIQUE_PROMPT, benchmark.REVISE_PROMPT):
        assert not re.search(r"tribunal|\barms?\b|other models?|benchmark", text, re.IGNORECASE)


def test_a_failing_arm_does_not_stop_the_rest(folder, stub, tmp_path):
    stub.fail = {"codex"}
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B,E", "--approve", "claude,codex")
    arms = {a["arm"]: a for a in load(out / "metrics.json")["arms"]}
    assert {k for k, a in arms.items() if a["status"] == "complete"} == {"A", "E-claude"}
    assert arms["B"]["error"]["kind"] == arms["E-codex"]["error"]["kind"] == "auth"
    assert arms["B"]["attempts"] == arms["E-codex"]["attempts"] == 1  # nothing is retried
    assert not (out / "arms/B/output.md").exists()
    assert set(load(out / "eval/key.json")["outputs"].values()) == {"A", "E-claude"}
    assert load(out / "benchmark.json")["status"] == "complete_with_failed_arms"
    assert "- B: failed (auth)" in (out / "summary.md").read_text()


@pytest.mark.parametrize(
    ("script", "kind"), [("exit 1", "mcp_server"), ("exec sleep 30", "timeout")]
)
def test_a_broken_server_costs_one_arm(folder, tmp_path, monkeypatch, script, kind):
    monkeypatch.setattr(benchmark, "START_SECONDS", 1)
    monkeypatch.setattr(benchmark, "server_command", lambda arm, out: ["/bin/sh", "-c", script])
    out = tmp_path / "out"
    go(folder, out, "--participants", "mock", "--arms", "A,C")
    arms = load(out / "metrics.json")["arms"]
    assert [a["status"] for a in arms] == ["complete", "failed"]
    assert arms[1]["error"]["kind"] == kind


def test_an_interruption_lets_the_server_stop_its_model_clis(folder, tmp_path, monkeypatch):
    # Like the real server, this one needs a moment after its input closes.
    marker = tmp_path / "stopped-in-order"
    script = f"import sys, time; sys.stdin.read(); time.sleep(0.5); open({str(marker)!r}, 'w')"
    monkeypatch.setattr(benchmark, "server_command", lambda *_: [sys.executable, "-c", script])
    timer = threading.Timer(1.5, os.kill, (os.getpid(), signal.SIGTERM))
    timer.start()
    out = tmp_path / "out"
    result = cli("run", folder, "--out", out, "--participants", "mock", "--arms", "A,C")
    timer.cancel()
    assert result.exit_code == 130 and marker.exists()
    assert load(out / "benchmark.json")["status"] == "interrupted"
    assert [a["arm"] for a in load(out / "metrics.json")["arms"]] == ["A"]


def test_a_benchmark_without_any_output_is_an_error(folder, stub, tmp_path):
    stub.fail = {"claude"}
    result = cli("run", folder, "--out", tmp_path / "out", "--arms", "A", "--approve", "claude")
    assert result.exit_code == 1 and "No arm produced an output" in result.output
    assert not (tmp_path / "out/eval").exists()


def test_a_changed_frozen_copy_is_not_sent(folder, stub, tmp_path):
    out = tmp_path / "out"
    complete = stub.complete

    def tampering(*args, **kwargs):
        (out / "frozen/question.txt").write_text("Another synthetic question")
        return complete(*args, **kwargs)

    stub.complete = tampering
    go(folder, out, "--arms", "A,B", "--approve", "claude,codex")
    assert len(stub.seen) == 1
    assert load(out / "metrics.json")["arms"][1]["error"]["kind"] == "frozen_changed"


def test_measurements_say_what_was_not_reported(folder, stub, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B", "--approve", "claude,codex")
    a, b = load(out / "metrics.json")["arms"]
    # Claude Code counts cached input separately; Codex includes it.
    assert a["input_tokens"]["sum"] == 15 and b["input_tokens"]["sum"] == 10
    assert a["cost_usd"] == {"sum": 0.25, "from": "1 of 1 calls"} and b["cost_usd"]["sum"] is None
    assert a["roles"]["claude"]["reported_models"] == ["claude-stub-1"]
    assert b["roles"]["codex"]["reported_models"] == "not reported"
    assert b["roles"]["codex"]["requested_model"] == "not set"


def test_an_address_the_provider_added_is_removed():
    case = build_case(question="Synthetic: is kim@choir.test right?", documents=[], mode="auto")
    text, removed = benchmark.without_addresses("kim@choir.test and me@account.test.", case)
    assert text == "kim@choir.test and [address removed]." and removed == 1


# ------------------------------------------------------------------ evaluation


def test_the_key_alone_maps_the_shuffled_outputs(folder, stub, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B,E", "--approve", "claude,codex")
    key = load(out / "eval/key.json")
    order = ["A", "B", "E-claude", "E-codex"]
    benchmark.random.Random(key["seed"]).shuffle(order)
    assert list(key["outputs"].values()) == order
    for name, arm in key["outputs"].items():
        text = (out / "eval" / f"{name}.md").read_text()
        assert text == (out / "arms" / arm / "output.md").read_text()
    assert str(key["seed"]) not in (out / "benchmark.json").read_text()
    sheet = (out / "eval/scoresheet.md").read_text()
    assert benchmark.RUBRIC in sheet and "Blinding is imperfect" in sheet
    assert not re.search(r"E-claude|E-codex|claude|codex", sheet)
    orders = set()
    for seed in range(20):
        names = [str(n) for n in range(5)]
        benchmark.random.Random(seed).shuffle(names)
        orders.add(tuple(names))
    assert len(orders) > 10


def test_the_rubric_is_frozen_and_printed_in_the_documentation(folder, stub, tmp_path):
    go(folder, tmp_path / "out", "--arms", "A", "--approve", "claude")
    recorded = load(tmp_path / "out/benchmark.json")["rubric_sha256"]
    assert recorded == digest(benchmark.RUBRIC.encode())
    page = (ROOT / "docs/benchmark.md").read_text(encoding="utf-8")
    printed = page.split("<!-- rubric: begin -->\n")[1].split("\n<!-- rubric: end -->")[0]
    assert printed == benchmark.RUBRIC and recorded in page
    assert len(benchmark.CRITERIA) == 14


def test_a_judge_sees_one_output_and_no_key(folder, stub, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B", "--approve", "claude,codex")
    stub.seen.clear()
    plan = cli("judge", out)
    assert plan.exit_code == 0 and "--approve claude,codex" in plan.output and not stub.seen
    assert "not ground truth" in plan.output
    assert cli("judge", out, "--approve", "claude").exit_code == 1 and not stub.seen

    assert cli("judge", out, "--approve", "claude,codex").exit_code == 0
    assert len(stub.seen) == 4
    for _, request in stub.seen:
        payload = json.loads(request.user)
        assert set(payload) == {"input", "report"} and len(tokens(request.user)) == 1
        assert payload["input"]["question"] == QUESTION
        everything = request.system + request.user
        assert not re.search(r"seed|output-\d|\barms?\b|baseline|\b14\b|tribunal", everything)
        assert "13. Readability" in request.system
    for name in ("claude", "codex"):
        stored = load(out / "eval" / f"judge-{name}.json")
        assert set(stored["outputs"]) == {"output-1.md", "output-2.md"}
        assert len(stored["outputs"]["output-1.md"]["scores"]) == 13
        assert "supplementary" in stored["note"]
    # Never overwritten, and never run on an output that was edited.
    assert "exists" in cli("judge", out, "--approve", "claude,codex").output
    (out / "eval/judge-claude.json").unlink()
    (out / "eval/output-1.md").write_text("Edited.")
    assert "has changed" in cli("judge", out, "--judges", "claude", "--approve", "claude").output
    assert len(stub.seen) == 4


def test_an_incomplete_judgement_is_recorded_not_repaired(folder, stub, tmp_path, monkeypatch):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A", "--approve", "claude")
    twice = {"scores": [SCORES["scores"][0]] * 13}
    monkeypatch.setitem(globals(), "SCORES", twice)
    stub.seen.clear()
    assert cli("judge", out, "--judges", "claude", "--approve", "claude").exit_code == 1
    stored = load(out / "eval/judge-claude.json")
    assert stored["outputs"]["output-1.md"]["error"]["kind"] == "invalid_reply"
    assert len(stub.seen) == 1


def test_judging_needs_a_benchmark_folder(tmp_path, stub):
    (tmp_path / "empty").mkdir()
    assert "not a finished benchmark" in cli("judge", tmp_path / "empty").output
