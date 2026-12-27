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
        self.script = {}  # by call number: an exception to raise or a raw reply to give

    def complete(self, spec, request, *, deadline, cancel):
        self.seen.append((spec, request))
        if spec.id in self.fail:
            raise ProviderError("auth", "Not logged in")
        planned = self.script.get(len(self.seen))
        if isinstance(planned, Exception):
            raise planned
        if planned is not None:
            return Completion(planned, None, None, 0.1)
        if request.role == "judge":
            return Completion(canonical(SCORES), None, None, 0.1)
        usage = {"input_tokens": 10, "cache_read_input_tokens": 5, "output_tokens": 7}
        if spec.id == "claude":
            usage["cost_usd"] = 0.25
        text = canonical({"report": f"TOKEN-{len(self.seen)}-END"})
        return Completion(text, "claude-stub-1" if spec.id == "claude" else None, usage, 0.1)


@pytest.fixture
def stub(monkeypatch, tmp_path):
    """No test here can reach a real CLI or its configuration: names resolve to specs."""
    made = Stub()
    for name in ("HOME", "CODEX_HOME", "CLAUDE_CONFIG_DIR"):
        monkeypatch.setenv(name, str(tmp_path / "nobody"))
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


def fingerprint(output):
    return re.search(r"^PLAN ([0-9a-f]{12})$", output, re.MULTILINE)[1]


def approved(command, *args):
    """Read the plan, then approve exactly that one."""
    args = list(args)
    place = args.index("--approve")
    plan = cli(command, *args[:place], *args[place + 2 :])
    return cli(command, *args, "--plan", fingerprint(plan.output))


def cli(command, *args):
    result = CliRunner().invoke(app, ["benchmark", command, *map(str, args)])
    for private in ("Orla", "Teodric", "altos", "stand me", "TOKEN-"):
        assert private not in result.output
    return result


def go(folder, out, *args):
    call = approved if "--approve" in args else cli
    result = call("run", folder, "--out", out, *args)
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
        "--approve claude,codex --plan " + fingerprint(result.output),
        "NOTHING HAS BEEN SENT",
        "not sandboxed",
        "email address and the date",
        "inference is not local",
        "MCP host agent",
        "Rejected raw replies",
        "HTTPS_PROXY",
    ):
        assert phrase in result.output


@pytest.mark.parametrize("given", ["claude", "claude,codex,gemini", "Claude,codex", "", "all"])
def test_anything_but_the_exact_approval_is_refused(folder, stub, tmp_path, given):
    result = cli("run", folder, "--out", tmp_path / "out", "--approve", given)
    assert result.exit_code == 1 and "exactly the providers" in result.output
    assert "PLAN " in result.output and "Who receives the text" in result.output
    assert not stub.seen and not (tmp_path / "out").exists()


def test_the_mcp_server_may_use_only_the_approved_providers(tmp_path):
    arm = benchmark.plan_arms(REAL, ["D"], 1)[0]
    command = benchmark.server_command(arm, tmp_path)
    assert command[command.index("--providers") + 1] == "claude,codex"
    assert [benchmark.participant_name(s) for s in arm.specs] == ["claude:claude-stub-1", "codex"]


def test_the_plan_names_every_role_and_the_engines_own_call_numbers(folder, stub, tmp_path):
    output = go(folder, tmp_path / "out").output
    tribunal = output.split("  C: ")[1].split("  D: ")
    for part in tribunal:
        assert "participant: claude:claude-stub-1\n     participant: codex (the CLI" in part
        assert "synthesizer: claude:claude-stub-1\n     auditor: codex (the CLI" in part
    assert "4 calls, at most 6" in tribunal[0] and "8 calls, at most 10" in tribunal[1]
    assert "Together: 28 calls normally, at most 32." in output
    assert "at most 128 requests" in output and "up to three times" in output
    assert "D (participant, synthesizer)" in output and "D (participant, auditor)" in output
    assert "synthesizer and the auditor also receive the whole record" in output


def test_an_approval_holds_only_for_the_plan_that_was_read(folder, stub, tmp_path):
    (folder / "redactions.txt").write_text("Orla => P1\nTeodric => P2\n")
    command = ["run", folder, "--out", tmp_path / "out", "--arms", "A"]
    shown = fingerprint(cli(*command).output)
    yes = ["--approve", "claude", "--plan"]
    assert "needs the fingerprint" in cli(*command, "--approve", "claude").output
    assert cli(*command, "--plan", shown).exit_code == 1

    # The reviewer's case: the redactions vanish between the plan and the approval.
    (folder / "redactions.txt").rename(tmp_path / "kept")
    result = cli(*command, *yes, shown)
    assert result.exit_code == 1 and "not the plan you approved" in result.output
    assert fingerprint(result.output) != shown
    (tmp_path / "kept").rename(folder / "redactions.txt")
    for change in (["--mode", "causal_analysis"], ["--self-critique-rounds", 2], ["--arms", "E"]):
        assert cli(*command, *change, *yes, shown).exit_code == 1
    (folder / "documents/minutes.md").rename(folder / "documents/other.md")
    assert cli(*command, *yes, shown).exit_code == 1
    (folder / "documents/other.md").rename(folder / "documents/minutes.md")
    assert not stub.seen and not (tmp_path / "out").exists()
    assert cli(*command, *yes, shown).exit_code == 0 and len(stub.seen) == 1


def test_documents_have_one_order_everywhere_and_the_approval_covers_it(folder, stub, tmp_path):
    out = tmp_path / "out"
    (folder / "documents/minutes.md").rename(folder / "documents/Teodric.md")
    (folder / "documents/Reed.md").write_text("Synthetic second.")
    redactions(folder, "Teodric => ZONE")
    command = ["run", folder, "--out", out, "--arms", "A"]
    shown = fingerprint(cli(*command).output)
    # Renamed to what redaction makes of it: before, this changed the order but not the approval.
    (folder / "documents/Teodric.md").rename(folder / "documents/ZONE.md")
    assert cli(*command, "--approve", "claude", "--plan", shown).exit_code == 0
    assert approved("judge", out, "--judges", "claude", "--approve", "claude").exit_code == 0
    orders = [
        [doc["name"] for doc in json.loads(asked.user)["input"]["documents"]]
        for _, asked in stub.seen
    ]
    assert orders == [["Reed.md", "ZONE.md"]] * 2

    case = benchmark.load_material(folder, "auto").case
    turned = case.model_copy(update={"documents": case.documents[::-1]})
    arms = benchmark.plan_arms(REAL, ["A"], 1)
    assert len({benchmark.run_fingerprint(c, arms, 1) for c in (case, turned)}) == 2
    assert len({benchmark.judge_fingerprint(c, {}, REAL) for c in (case, turned)}) == 2


def test_another_resolved_model_voids_the_approval(folder):
    case = build_case(question="Synthetic?", documents=[], mode="auto")
    other = [REAL[0], REAL[1].model_copy(update={"model": "configured-since"})]
    plans = [benchmark.plan_arms(specs, ["C"], 1) for specs in (REAL, other)]
    assert len({benchmark.run_fingerprint(case, arms, 1) for arms in plans}) == 2


def test_the_frozen_input_can_be_read_before_approving(folder, stub, tmp_path):
    (folder / "redactions.txt").write_text("Teodric => P2")
    out = tmp_path / "out"
    command = ["run", folder, "--out", out, "--arms", "A"]
    planned = fingerprint(cli(*command).output)
    result = cli(*command, "--freeze-only")
    assert result.exit_code == 0 and fingerprint(result.output) == planned and not stub.seen
    assert [path.name for path in out.iterdir()] == ["frozen"]
    assert "P2 left rehearsal" in (out / "frozen/context.txt").read_text()
    assert stat.S_IMODE((out / "frozen/context.txt").stat().st_mode) == 0o600
    assert cli(*command, "--freeze-only", "--approve", "claude").exit_code == 1
    # The same folder then takes the run, unless what was read is not what would be sent.
    (out / "frozen/context.txt").write_text("Synthetic, edited.")
    assert cli(*command, "--approve", "claude", "--plan", planned).exit_code == 1 and not stub.seen
    (out / "frozen/context.txt").write_bytes((CONTEXT.replace("Teodric", "P2")).encode())
    (out / "frozen/context.txt").chmod(0o644)
    (out / "frozen/documents").chmod(0o755)
    assert cli(*command, "--approve", "claude", "--plan", planned).exit_code == 0
    assert all(stat.S_IMODE(path.stat().st_mode) & 0o077 == 0 for path in out.rglob("*"))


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
        result = cli("run", folder, "--out", out, "--approve", "claude,codex", "--plan", "0" * 12)
        assert result.exit_code == 1 and "Git work tree" in result.output
    folder.rename(repo / "case")
    result = cli("run", repo / "case", "--out", tmp_path / "out", "--approve", "claude,codex")
    assert result.exit_code == 1 and "CASE_DIR is inside a Git work tree" in result.output
    assert not stub.seen


def test_the_output_folder_must_be_new_and_apart(folder, stub, tmp_path):
    (tmp_path / "used").mkdir()
    assert "contain each other" in cli("run", folder, "--out", folder / "out").output
    for out in (tmp_path / "used", tmp_path / "no" / "parent"):
        assert approved("run", folder, "--out", out, "--approve", "claude,codex").exit_code == 1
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
    "left",
    ["TEODRIC came", "Teo\u00addric came", "Jose\u0301 came", "Mira\nSol came"]
    # Without the accent, and with other separators.
    + ["Jose came", "JOSE's friend", "Hoang Duc came", "Jos\u034f\u00e9 came"]
    + ["mira.sol wrote", "@mira_sol", "Mira-Sol", "Mira \u00a0 Sol"],
)
def test_a_leftover_in_another_spelling_stops_everything(folder, stub, tmp_path, left):
    (folder / "context.md").write_text("Synthetic. " + left, encoding="utf-8")
    redactions(folder, "Teodric => P1", "Jos\u00e9 => P2", "Mira Sol => P3", "Hoàng Đức => P4")
    result = cli("run", folder, "--out", tmp_path / "out", "--approve", "claude,codex")
    assert result.exit_code == 1 and "still occurs in the context" in result.output
    assert not stub.seen and not (tmp_path / "out").exists()


def test_an_unaccented_leftover_is_a_whole_word(folder, stub, tmp_path):
    (folder / "context.md").write_text("Synthetic. Vól turned the volume up.", encoding="utf-8")
    redactions(folder, "Vól => P1")
    go(folder, tmp_path / "out")


def test_a_leftover_in_a_file_name_stops_everything(folder, stub, tmp_path):
    (folder / "documents" / "orla-vane.md").write_text("Synthetic.")
    redactions(folder, "Orla Vane => P1")
    result = cli("run", folder, "--out", tmp_path / "out")
    assert result.exit_code == 1 and "file name of document 2" in result.output


def test_a_term_recreated_by_tidying_a_file_name_stops_everything(folder, stub, tmp_path):
    (folder / "documents" / "Blue#Shell.txt").write_text("Synthetic.")
    redactions(folder, "Blue_Shell => Hidden")
    result = cli("run", folder, "--out", tmp_path / "out")
    assert result.exit_code == 1 and "the name of document 1 as it would be sent" in result.output
    assert not stub.seen and "PLAN" not in result.output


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
    arms = ["A", "B", "E-mock_a", "E-mock_b", "C", "D"]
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
        assert run.name not in "".join(p.read_text() for p in out.glob("eval/output-*.md"))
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


def test_the_report_is_taken_whole_from_the_run_folder(folder, tmp_path, monkeypatch):
    """The MCP tool shortens a long report and names the folder it lies in; it only confirms."""
    script = (
        "import sys; from reasoning_tribunal import mcp_server as m; "
        "m.MAX_RESULT_CHARS = 2000; m.main(sys.argv[1:])"
    )
    monkeypatch.setattr(
        benchmark,
        "server_command",
        lambda arm, out: (
            [sys.executable, "-c", script] + ["--providers", "mock", "--store", str(out / "runs")]
        ),
    )
    out = tmp_path / "out"
    go(folder, out, "--participants", "mock", "--arms", "C")
    text = (out / "arms/C/output.md").read_text()
    assert text == next(out.glob("runs/*/report.md")).read_text()
    assert "REPORT CUT" not in text and str(tmp_path) not in text and "## A8." in text


def test_no_baseline_sees_anothers_output(folder, stub, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B,E", "--self-critique-rounds", 2, "--approve", "claude,codex")
    assert [spec.id for spec, _ in stub.seen] == ["claude", "codex"] + ["claude"] * 5 + [
        "codex"
    ] * 5
    assert [arm.id for arm in benchmark.plan_arms(REAL, set("DECBA"), 1)] == [
        *("A", "B", "E-claude", "E-codex", "C", "D")
    ]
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
    # The critique asks for nothing that the draft was not asked for.
    for tilt in ("want to hear", "hard to use", "without\nreason", "readab"):
        assert tilt not in benchmark.CRITIQUE_PROMPT


def test_a_failing_arm_does_not_stop_the_rest(folder, stub, tmp_path):
    stub.fail = {"codex"}
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B,E", "--approve", "claude,codex")
    arms = {a["arm"]: a for a in load(out / "metrics.json")["arms"]}
    assert {k for k, a in arms.items() if a["status"] == "complete"} == {"A", "E-claude"}
    assert arms["B"]["error"]["kind"] == arms["E-codex"]["error"]["kind"] == "auth"
    assert arms["B"]["attempts"] == arms["E-codex"]["attempts"] == 1  # not logged in: no use
    assert not (out / "arms/B/output.md").exists()
    assert set(load(out / "eval/key.json")["outputs"].values()) == {"A", "E-claude"}
    assert load(out / "benchmark.json")["status"] == "complete_with_failed_or_partial_arms"
    assert "- B: failed (auth)" in (out / "summary.md").read_text()


def test_a_transient_failure_costs_one_attempt_not_the_arm(folder, stub, tmp_path):
    lost = ProviderError("transport", "Lost", retryable=True)
    stub.script = {1: lost, 3: lost, 4: lost}
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B", "--approve", "claude,codex")
    a, b = load(out / "metrics.json")["arms"]
    assert (a["status"], a["calls"], a["attempts"], a["failed"]) == ("complete", 1, 2, 1)
    assert (b["status"], b["attempts"], b["error"]["kind"]) == ("failed", 2, "transport")
    assert stub.seen[0][1] == stub.seen[1][1]  # the same request again


def test_an_unusable_reply_is_repaired_at_most_twice(folder, stub, tmp_path):
    bad = '{"report": "TOKEN-0-END", "extra": 1}'
    stub.script = {1: "no JSON", 2: bad, 4: bad, 5: bad, 6: bad}
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B", "--approve", "claude,codex")
    a, b = load(out / "metrics.json")["arms"]
    assert (a["status"], a["attempts"], a["rejected"]) == ("complete", 3, 2)
    assert (b["status"], b["attempts"], b["error"]["kind"]) == ("failed", 3, "invalid_reply")
    repair = json.loads(stub.seen[2][1].user)
    assert repair["repair"]["rejected_reply"] == bad and "input" in repair
    assert stub.seen[2][1].system == stub.seen[0][1].system
    settings = benchmark.Settings.model_fields
    assert benchmark.TRANSPORT_RETRIES == settings["transport_retries"].default
    assert benchmark.REPAIRS == settings["max_repairs"].default


@pytest.mark.parametrize(("broken", "status"), [(3, "failed"), (4, "partial"), (7, "partial")])
def test_a_self_critique_keeps_its_last_complete_revision(folder, stub, tmp_path, broken, status):
    stub.script = {broken: ProviderError("refused", "Refused")}
    out = tmp_path / "out"
    result = cli("run", folder, "--out", out, "--arms", "E", "--participants", "claude")
    args = ["--approve", "claude", "--plan", fingerprint(result.output)]
    result = cli("run", folder, "--out", out, "--arms", "E", "--participants", "claude", *args)
    [arm] = load(out / "metrics.json")["arms"]
    assert arm["status"] == status and arm["error"]["kind"] == "refused"
    if status == "failed":
        assert result.exit_code == 1 and not (out / "eval").exists()
        return
    rounds = (broken - 2) // 2
    assert arm["rounds_completed"] == rounds
    assert (out / "arms/E-claude/output.md").read_text() == f"TOKEN-{1 + 2 * rounds}-END"
    assert (out / "eval/output-1.md").exists()
    assert (
        f"E-claude: partial (refused); the output is the revision of round {rounds}"
        in (out / "summary.md").read_text()
    )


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
    result = approved(
        "run", folder, "--out", tmp_path / "out", "--arms", "A", "--approve", "claude"
    )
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
        assert text == (out / "arms" / arm / "output.md").read_text()  # nothing to neutralize
    assert str(key["seed"]) not in (out / "benchmark.json").read_text()
    sheet = (out / "eval/scoresheet.md").read_text()
    assert benchmark.RUBRIC in sheet and "Blinding is still imperfect" in sheet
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
    assert len(benchmark.CRITERIA) == 13


def test_insights_are_listed_not_scored(folder, stub, tmp_path):
    go(folder, tmp_path / "out", "--arms", "A,B", "--approve", "claude,codex")
    sheet = (tmp_path / "out/eval/scoresheet.md").read_text()
    form = sheet.split("## Step 14")[1]
    assert "Score" not in form and "no single-model arm" in form and "no tribunal arm" in form
    assert benchmark.INSIGHTS in benchmark.RUBRIC and "Give no score" in benchmark.INSIGHTS
    assert "14" not in benchmark.JUDGE_RUBRIC and sheet.count("Score (0-4)") == 26


def test_tribunal_copies_are_neutral(folder, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--participants", "mock", "--arms", "C,D")
    for name, arm in load(out / "eval/key.json")["outputs"].items():
        copy = (out / "eval" / f"{name}.md").read_text()
        full = (out / "arms" / arm / "output.md").read_text()
        assert "mock" in full and "## A6." in full and "Run ID: run-" in full
        assert "mock" not in copy.casefold() and "run-" not in copy
        for told in ("## A6.", "## A8.", "Tokens in", "model requested", "Reasoning Tribunal"):
            assert told not in copy
        for kept in (
            "Participant 1",
            "Participant 2.S2",
            "## A1.",
            "## A5.",
            "## A7.",
            "## Answer",
        ):
            assert kept in copy
        assert "Not independent" not in copy


def neutral(report, question="Synthetic?", letters="D", reported=("claude-stub-1-20260101",)):
    [arm] = benchmark.plan_arms(REAL, [letters], 1)[:1]
    calls = [benchmark.Call("claude", "claude", "claude-stub-1", None, reported_model=reported[0])]
    calls.append(benchmark.Call("codex", "codex", None, None))
    calls.append(benchmark.Call("auditor", "codex", None, None))
    result = {"run_id": "run-" + "a" * 32} | benchmark.measure(calls)
    case = build_case(question=question, documents=[], mode="auto")
    return benchmark.neutral(report, arm, result, case)


def test_names_are_replaced_as_the_report_writes_them():
    text, kept, count = neutral(
        "**claude.S1** against codex.r1.X1, codex.answer; claude-stub-1-20260101. Claude's view. "
        "codex_cli and codex\\_cli. Claudette, a codexical run-" + "a" * 32
    )
    assert text == (
        "**Participant 1.S1** against Participant 2.r1.X1, Participant 2.answer; Participant 1. "
        "Participant 1's view. Participant 2 and Participant 2. Claudette, a codexical (removed)"
    )
    assert (kept, count) == ([], 7)


def test_only_whole_names_of_the_arm_itself_are_replaced():
    # Not part of a longer word, escaped or not, and no guessing at other ways to name oneself.
    prose = "Codex_model, my_codex, codex\\_model and a\\_codex; signed OpenAI_model and GPT-5."
    assert neutral(prose) == (prose, [], 0)
    # Arm A is Claude alone.
    assert neutral("Codex and Claude.", letters="A") == ("Codex and Participant 1.", [], 1)


def test_an_alias_that_is_a_plain_word_does_not_rewrite_prose(folder, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--participants", "mock:opal,mock:against", "--arms", "C")
    full, copy = ((out / p).read_text() for p in ("arms/C/output.md", "eval/output-1.md"))
    assert "a scripted lean against what" in full and "a scripted lean against what" in copy
    assert "against Participant 2.C" in copy and "mock" not in copy
    key = load(out / "eval/key.json")
    assert key["names_kept_in_prose"] == {"output-1": ["against", "opal"]}
    assert key["names_replaced"]["output-1"] == copy.count("Participant 1") + copy.count(
        "Participant 2"
    )


def test_a_name_that_the_case_uses_stays_in_prose_only():
    report = '**claude.S1**: "Claude left early." Claude may be tired. Codex disagrees.'
    text, kept, count = neutral(report, question="Synthetic: is Claude, my cat, bored?")
    assert text == (
        '**Participant 1.S1**: "Claude left early." Claude may be tired. Participant 2 disagrees.'
    )
    assert (kept, count) == (["claude"], 2)


def test_an_unknown_appendix_is_dropped_whole():
    report = "# Reasoning Tribunal\n\nBody\n\n---\n\n# Appendix\n\n## Z9. Calls\n\n12 calls\n"
    assert neutral(report)[0] == "# Report\n\nBody\n\n---\n"


def test_a_judge_sees_one_output_and_no_key(folder, stub, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A,B", "--approve", "claude,codex")
    stub.seen.clear()
    plan = cli("judge", out)
    assert plan.exit_code == 0
    assert "--approve claude,codex --plan " + fingerprint(plan.output) in plan.output
    assert not stub.seen and "not ground truth" in plan.output
    assert cli("judge", out, "--approve", "claude").exit_code == 1 and not stub.seen

    assert cli("judge", out, "--approve", "claude,codex").exit_code == 1 and not stub.seen
    assert approved("judge", out, "--approve", "claude,codex").exit_code == 0
    assert len(stub.seen) == 4
    for _, request in stub.seen:
        payload = json.loads(request.user)
        assert set(payload) == {"input", "report"} and len(tokens(request.user)) == 1
        assert payload["input"]["question"] == QUESTION
        everything = request.system + request.user
        assert not re.search(r"seed|output-\d|\barms?\b|baseline|\b14\b|tribunal", everything)
        assert "produced is unknown" not in everything and "several participants" in everything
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


def test_a_judge_reads_and_writes_only_inside_the_folder(folder, stub, tmp_path):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A", "--approve", "claude")
    (tmp_path / "unrelated.txt").write_text("Synthetic secret.")
    stub.seen.clear()
    assert "\n  eval/output-1.md\n" in cli("judge", out).output
    index = load(out / "benchmark.json")
    changed = [
        ("eval_sha256", "key.json", out / "eval/key.json"),
        ("eval_sha256", "../../unrelated.txt", tmp_path / "unrelated.txt"),
        ("frozen_sha256", "documents/../../../unrelated.txt", tmp_path / "unrelated.txt"),
    ]
    for part, name, path in changed:
        listed = {**index[part], name: digest(path.read_bytes())}
        (out / "benchmark.json").write_text(json.dumps(index | {part: listed}))
        result = cli("judge", out)
        assert result.exit_code == 1 and "not an output or an input" in result.output
    (out / "benchmark.json").write_text(json.dumps(index))

    def refused(place):
        result = cli("judge", place)
        assert result.exit_code == 1 and "symbolic link" in result.output

    (tmp_path / "alias").symlink_to(out)
    refused(tmp_path / "alias")
    for name in ("eval", "frozen", "eval/output-1.md", "benchmark.json"):
        (out / name).rename(tmp_path / "elsewhere")
        (out / name).symlink_to(tmp_path / "elsewhere")
        refused(out)
        (out / name).unlink()
        (tmp_path / "elsewhere").rename(out / name)

    # Exchanged while the judge is thinking.
    complete = stub.complete

    def swapping(*args, **kwargs):
        (out / "eval").rename(tmp_path / "elsewhere")
        (out / "eval").symlink_to(tmp_path / "elsewhere")
        return complete(*args, **kwargs)

    stub.complete = swapping
    assert approved("judge", out, "--judges", "claude", "--approve", "claude").exit_code == 1
    assert not list((tmp_path / "elsewhere").glob("judge-*"))


def test_an_incomplete_judgement_is_recorded_not_repaired(folder, stub, tmp_path, monkeypatch):
    out = tmp_path / "out"
    go(folder, out, "--arms", "A", "--approve", "claude")
    twice = {"scores": [SCORES["scores"][0]] * 13}
    monkeypatch.setitem(globals(), "SCORES", twice)
    stub.seen.clear()
    result = approved("judge", out, "--judges", "claude", "--approve", "claude")
    assert result.exit_code == 1
    stored = load(out / "eval/judge-claude.json")
    assert stored["outputs"]["output-1.md"]["error"]["kind"] == "invalid_reply"
    assert len(stub.seen) == 1


def test_judging_needs_a_benchmark_folder(tmp_path, stub):
    (tmp_path / "empty").mkdir()
    assert "not a finished benchmark" in cli("judge", tmp_path / "empty").output
