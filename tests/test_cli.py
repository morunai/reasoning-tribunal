"""Command line, end to end with scripted participants."""

import json
import os
import shutil
import signal
import subprocess
import sys
import threading
from pathlib import Path

import pytest
from typer.testing import CliRunner

import reasoning_tribunal
from reasoning_tribunal.cli import app

PACKET = Path(__file__).parents[1] / "examples" / "queue-migration"
QUESTION = "Should the synthetic team move the standup to the afternoon?"


@pytest.fixture
def tribunal(tmp_path, monkeypatch):
    monkeypatch.setenv("TRIBUNAL_HOME", str(tmp_path / "home"))
    monkeypatch.delenv("REASONING_TRIBUNAL_DEPTH", raising=False)

    def call(*args, code=0):
        result = CliRunner().invoke(app, [str(a) for a in args])
        assert result.exit_code == code, result.output
        return result

    return call


def error(result):
    lines = [json.loads(line) for line in result.stderr.splitlines()]
    assert lines[-1]["level"] == "error"
    assert result.stdout == ""
    return lines[-1]["message"]


def test_ask_then_inspect(tribunal, tmp_path):
    notes = tmp_path / "meeting notes (2).txt"
    notes.write_text("Attendance was four of nine people last week.\n")
    context = tmp_path / "context.txt"
    context.write_text("Two people said that mornings are hard for them.\n")
    result = tribunal(
        *("ask", QUESTION, "--context-file", context, "--doc", notes),
        *("--participants", "mock", "--mode", "decision_review", "--depth", "quick"),
    )
    done = json.loads(result.stdout)
    started = json.loads(result.stderr.splitlines()[0])
    assert started["event"] == "run_started" and started["providers"] == ["mock"]
    run_id = done["run_id"]
    assert done["status"] == "complete"
    assert Path(done["report"]) == tmp_path / "home" / "runs" / run_id / "report.md"
    folder = Path(done["report"]).parent
    assert (folder / "inputs" / "question.txt").read_text() == QUESTION
    assert (folder / "inputs" / "documents" / "meeting_notes_2_.txt").exists()

    verified = json.loads(tribunal("verify", run_id).stdout)
    assert verified["status"] == "verified" and verified["authenticity_proven"] is False
    assert tribunal("report", run_id).stdout == (folder / "report.md").read_text()
    assert json.loads(tribunal("report", run_id, "--as-json").stdout)
    assert json.loads(tribunal("status", run_id).stdout)["status"] == "complete"
    recent = json.loads(tribunal("status").stdout)["recent_runs"]
    assert [row["run_id"] for row in recent] == [run_id]


def test_packet_validates_and_runs_offline_by_default(tribunal, tmp_path):
    assert json.loads(tribunal("validate", PACKET).stdout)
    store = tmp_path / "elsewhere"
    run_id = json.loads(tribunal("run", PACKET, "--store", store).stdout)["run_id"]
    assert (store / run_id / "report.md").exists()
    assert json.loads(tribunal("verify", run_id, "--store", store).stdout)["status"] == "verified"
    assert "No run" in error(tribunal("verify", run_id, code=1))


def test_tampered_run_is_not_reported(tribunal, tmp_path):
    result = tribunal("ask", QUESTION, "--participants", "mock", "--depth", "quick")
    report = Path(json.loads(result.stdout)["report"])
    report.chmod(0o600)
    report.write_text(report.read_text() + "One more conclusion.\n")
    error(tribunal("report", report.parent.name, code=1))
    error(tribunal("verify", report.parent.name, code=1))
    status = json.loads(tribunal("status", report.parent.name).stdout)
    assert status["verification"] == "failed" and "summary" not in status


def test_text_leaves_the_machine_only_on_an_explicit_flag(tribunal, tmp_path):
    for names in ("codex", "mock,claude", "openai:some-model"):
        message = error(tribunal("ask", QUESTION, "--participants", names, code=1))
        assert "--allow-remote" in message
        message = error(tribunal("run", PACKET, "--participants", names, code=1))
        assert "--allow-remote" in message
    message = error(tribunal("ask", QUESTION, code=1))
    assert "--allow-remote" in message and "--participants mock" in message
    for flags in ([], ["--allow-remote"]):  # an unset shell variable is not "everybody"
        for command in (("ask", QUESTION), ("run", PACKET)):
            for empty in ("", " , "):
                call = tribunal(*command, "--participants", empty, *flags, code=1)
                assert "--participants is empty" in error(call)
    assert not (tmp_path / "home").exists()


def test_participant_names_ignore_case(tribunal):
    result = tribunal("ask", QUESTION, "--participants", "MOCK", "--depth", "quick")
    assert json.loads(result.stdout)["status"] == "complete"
    message = error(tribunal("ask", QUESTION, "--participants", "Codex", code=1))
    assert "--allow-remote" in message
    message = error(tribunal("ask", QUESTION, "--participants", "gpt", code=1))
    assert "not a known provider" in message


def test_no_tribunal_inside_a_tribunal(tribunal, monkeypatch):
    monkeypatch.setenv("REASONING_TRIBUNAL_DEPTH", "1")
    for command in (("ask", QUESTION), ("run", PACKET)):
        message = error(tribunal(*command, "--participants", "mock", code=1))
        assert "may not start another tribunal" in message


SLOW = """
import subprocess, sys
from reasoning_tribunal import contracts, registry
class Slow:
    def complete(self, spec, request, *, deadline, cancel):
        child = subprocess.Popen(["sleep", "60"], start_new_session=True)
        print("child", child.pid, file=sys.stderr, flush=True)
        try:
            cancel.wait(60)
        finally:
            child.kill(); child.wait()
        raise contracts.ProviderError("cancelled", "Cancelled")
registry.provider_for = lambda spec: Slow()
from reasoning_tribunal.cli import app
app(sys.argv[1:])
"""


@pytest.mark.parametrize("name", ["SIGINT", "SIGTERM", "SIGHUP"])
def test_a_stopped_command_takes_its_participants_with_it(tmp_path, name):
    env = {k: v for k, v in os.environ.items() if k != "REASONING_TRIBUNAL_DEPTH"}
    source = str(Path(reasoning_tribunal.__file__).parents[1])
    process = subprocess.Popen(
        [sys.executable, "-c", SLOW, "ask", QUESTION, "--participants", "mock"],
        env={**env, "PYTHONPATH": source, "TRIBUNAL_HOME": str(tmp_path)},
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    killer = threading.Timer(30, process.kill)
    killer.start()
    try:
        lines = [process.stderr.readline(), process.stderr.readline()]
        child = int(next(line for line in lines if line.startswith("child")).split()[1])
        run_id = json.loads(next(line for line in lines if "run_started" in line))["run_id"]
        process.send_signal(getattr(signal, name))
        out, err = process.communicate(timeout=20)
    finally:
        killer.cancel()
        process.kill()
    assert process.returncode == 128 + getattr(signal, name)
    assert out == "" and json.loads(err.splitlines()[-1])["event"] == "cancelled"
    with pytest.raises(ProcessLookupError):
        os.kill(child, 0)
    manifest = json.loads((tmp_path / "runs" / run_id / "manifest.json").read_text())
    assert manifest["status"] == "failed"


@pytest.mark.parametrize("command", ["verify", "report", "status"])
@pytest.mark.parametrize("bad", ["../invalid", "/etc/passwd", "run-" + "G" * 32])
def test_path_like_run_ids_are_rejected(tribunal, command, bad):
    assert "32 lowercase hexadecimal" in error(tribunal(command, bad, code=1))


def test_bad_input_gives_a_message_without_the_text(tribunal, tmp_path):
    binary = tmp_path / "binary"
    binary.write_bytes(b"\xff\xfe private-words")
    link = tmp_path / "link"
    link.symlink_to(binary)
    ask = ("ask", QUESTION, "--participants", "mock")
    assert "UTF-8" in error(tribunal(*ask, "--context-file", binary, code=1))
    assert "symlink" in error(tribunal(*ask, "--doc", link, code=1))
    assert "not both" in error(tribunal(*ask, "--context", "x", "--context-file", binary, code=1))
    assert "rounds" in error(tribunal(*ask, "--rounds", 7, code=1))
    message = error(tribunal("ask", "private-words " * 2000, "--participants", "mock", code=1))
    assert "question" in message and "private-words" not in message

    packet = tmp_path / "packet"
    shutil.copytree(PACKET, packet)
    next(packet.glob("packet.*")).write_text("private-words: [")
    assert "private-words" not in error(tribunal("validate", packet, code=1))


def test_unusable_store_is_named(tribunal, tmp_path):
    store = tmp_path / "a file"
    store.write_text("")
    ask = ("ask", QUESTION, "--participants", "mock", "--store", store)
    message = error(tribunal(*ask, code=1))
    assert "run store" in message and str(store) in message


def test_providers(tribunal):
    assert "mock" in json.loads(tribunal("providers").stdout)


def test_mcp_refuses_unknown_providers_before_serving(tribunal):
    assert "--providers" in error(tribunal("mcp", "--providers", "gpt", code=1))


DEGRADED = """
import sys
from reasoning_tribunal import contracts, mock, registry
class Partly(mock.MockProvider):
    def complete(self, spec, request, **kwargs):
        if spec.id == "mock_c":
            raise contracts.ProviderError("auth", "Not logged in")
        done = super().complete(spec, request, **kwargs)
        name = "another-name" if spec.id == "mock_b" else None
        return contracts.Completion(done.text, name, done.usage, done.seconds)
registry.provider_for = lambda spec: Partly()
from reasoning_tribunal.cli import app
app(sys.argv[1:])
"""


def test_a_degraded_run_says_so_everywhere(tribunal, tmp_path):
    source = str(Path(reasoning_tribunal.__file__).parents[1])
    done = subprocess.run(
        [sys.executable, "-c", DEGRADED, "ask", QUESTION, "--participants", "mock,mock,mock"],
        env={**os.environ, "PYTHONPATH": source},
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.returncode == 0, done.stderr
    shown = json.loads(done.stdout)
    status = json.loads(tribunal("status", shown["run_id"]).stdout)
    row = json.loads(tribunal("status").stdout)["recent_runs"][0]
    for record in (shown, status["summary"], row):
        assert record["degraded"] is True
        assert [x["participant"] for x in record["lost"]] == ["mock_c"]
        assert record["lost"][0]["message"] == "Not logged in"
        assert {"mock_a", "synthesizer"} <= set(record["unconfirmed_models"])
        assert "mock_b" not in record["unconfirmed_models"]
        assert record["model_name_differences"] == [
            {"participant": "mock_b", "requested": "mock-b", "reported": "another-name"}
        ]


def test_store_help_names_the_real_default(tribunal, monkeypatch):
    from reasoning_tribunal import cli, protocol

    monkeypatch.delenv("TRIBUNAL_HOME")
    default = protocol.default_store().relative_to(Path.home()).as_posix()
    assert f"~/{default}." in cli.Store.__metadata__[0].help
