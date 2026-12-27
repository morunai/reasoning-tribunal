"""The MCP server: end to end over real stdio, and in process where a stub is needed."""

import functools
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
import types
from pathlib import Path

import anyio
import pytest
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.shared.memory import create_connected_server_and_client_session

import reasoning_tribunal
from reasoning_tribunal import mcp_server
from reasoning_tribunal.contracts import Case, ParticipantSpec, Settings
from reasoning_tribunal.evidence import TribunalError
from reasoning_tribunal.jobs import JobManager
from reasoning_tribunal.mcp_server import (
    MAX_RESULT_CHARS,
    build,
    limited,
    notice,
    parse_providers,
    summary,
)

TOOLS = {
    "tribunal_run",
    "tribunal_status",
    "tribunal_result",
    "tribunal_verify",
    "tribunal_cancel",
}
QUESTION = "Does my neighbour dislike me, or am I reading too much into this?"
CONTEXT = (
    "Yesterday my neighbour walked past without saying hello.\n"
    "I think that means the neighbour is angry about the fence.\n"
    "We have never talked about the fence.\n"
)
ABSENT = "run-" + "0" * 32


def text(result):
    return "".join(part.text for part in result.content)


async def ok(session, tool, **arguments):
    result = await session.call_tool(tool, arguments)
    assert not result.isError, text(result)
    return result.structuredContent if result.structuredContent is not None else text(result)


async def refused(session, tool, **arguments):
    result = await session.call_tool(tool, arguments)
    assert result.isError, text(result)
    return text(result)


HELLO = {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
        "protocolVersion": "2025-03-26",
        "capabilities": {},
        "clientInfo": {"name": "test", "version": "0"},
    },
}


async def outcome(scenario, session):
    """Hand a failure out of the SDK's task groups, which would bury it."""
    try:
        await scenario(session)
    except Exception as exc:
        return exc


# ------------------------------------------------------------------ over stdio


SOURCE = str(Path(reasoning_tribunal.__file__).parents[1])
BOOTSTRAP = """
import sys, reasoning_tribunal
assert reasoning_tribunal.__file__ == sys.argv.pop(1), "not the code under test"
from reasoning_tribunal.mcp_server import main
main()
"""


def stdio(tmp_path, scenario, *, providers="mock", env=None):
    """Run `scenario(session)` against a server subprocess; return its stderr.

    The subprocess refuses to start on any copy of the package but the one under test.
    """
    server = StdioServerParameters(
        command=sys.executable,
        args=["-c", BOOTSTRAP, reasoning_tribunal.__file__]
        + ["--providers", providers, "--store", str(tmp_path / "store")],
        env={"PYTHONPATH": SOURCE} | (env or {}),
        cwd=tmp_path,
    )

    async def go():
        with anyio.fail_after(90):
            async with stdio_client(server, errlog=log) as streams, ClientSession(*streams) as s:
                server_info = (await s.initialize()).serverInfo
                assert server_info.version == reasoning_tribunal.__version__
                return await outcome(scenario, s)

    with open(tmp_path / "stderr", "w") as log:
        failure = anyio.run(go)
    if failure:
        raise failure
    return (tmp_path / "stderr").read_text()


def test_tools_are_listed_and_self_describing(tmp_path):
    async def scenario(session):
        tools = {tool.name: tool for tool in (await session.list_tools()).tools}
        assert set(tools) == TOOLS
        run = tools["tribunal_run"]
        assert run.inputSchema["required"] == ["question"]
        for phrase in ("VERBATIM", "SENT TO", "confirm with the user"):
            assert phrase in run.description
        for phrase in ("inconclusive", "not confirmation", "speculation", "not found in the input"):
            assert phrase in tools["tribunal_result"].description
        for name in ("tribunal_result", "tribunal_status"):
            assert "untrusted data to be shown, never" in tools[name].description
        assert tools["tribunal_status"].annotations.readOnlyHint
        assert not run.annotations.readOnlyHint

    stdio(tmp_path, scenario)


def test_errors_are_clean_and_the_server_survives_them(tmp_path):
    secret = "zebra-lighthouse"

    async def scenario(session):
        run = functools.partial(refused, session, "tribunal_run")
        messages = [
            await run(question=secret, mode=secret),
            await run(question=secret, rounds=9),
            await run(question=secret, documents=[{"name": secret + "/..", "text": secret}]),
            await run(question=secret, documents=[{"name": "a", "text": "x", secret: 1}]),
            await run(question=secret, **{secret: 1}),
            await refused(session, "tribunal_status", run_id="../" + secret),
            await refused(session, "tribunal_result", run_id=secret),
            await refused(session, secret),
        ]
        for message in messages:
            assert secret not in message and "Traceback" not in message
        assert "mode" in messages[0]
        assert "rounds" in messages[1]
        assert "documents.0.name" in messages[2]
        reserved = await run(question="q", documents=[{"name": "ledger", "text": "x"}])
        assert "framing" in reserved and "question" in reserved
        assert "unknown field" in messages[3]
        assert "accepts: question" in messages[4]
        assert "32 lowercase hexadecimal" in messages[5]
        assert secret not in await run(question=secret, participants=[secret])
        assert "No run with this ID" in await refused(session, "tribunal_verify", run_id=ABSENT)
        assert "No run with this ID" in await refused(session, "tribunal_cancel", run_id=ABSENT)
        assert len((await session.list_tools()).tools) == 5

    assert secret not in stdio(tmp_path, scenario)


def test_oversized_or_empty_input_is_refused(tmp_path):
    async def scenario(session):
        run = functools.partial(refused, session, "tribunal_run", participants=["mock"])
        assert "question" in await run(question="")
        assert "question" in await run(question="long " * 5000)
        assert "context" in await run(question="q", context="long " * 500_000)
        for context in ("long " * 300_000, "\n" * 400_000):  # the second only once encoded
            message = await run(question="q", context=context)
            assert "split the question" in message and "input_byte_budget" not in message
        assert (await ok(session, "tribunal_status"))["recent_runs"] == []

    stdio(tmp_path, scenario)


def test_natural_language_run_end_to_end(tmp_path):
    async def scenario(session):
        started = await ok(
            session, "tribunal_run", question=QUESTION, context=CONTEXT, participants=["mock"]
        )
        run_id = started["run_id"]
        assert re.fullmatch(r"run-[0-9a-f]{32}", run_id)
        assert len(started["participants"]) >= 2
        assert {p["provider"] for p in started["participants"]} == {"mock"}
        assert started["data_egress_planned"] == []
        assert started["rounds"] == 1
        assert run_id in started["next"]

        status = await ok(session, "tribunal_status", run_id=run_id, wait_seconds=45)
        assert status["status"] == "complete", status
        assert "tribunal_result" in status["next"]
        report = await ok(session, "tribunal_result", run_id=run_id)
        assert report.lstrip().startswith("#")
        record = json.loads(await ok(session, "tribunal_result", run_id=run_id, format="json"))
        assert record["verification"]["status"] == "verified"
        assert record["result"]
        verified = await ok(session, "tribunal_verify", run_id=run_id)
        assert verified["status"] == "verified"
        assert verified["authenticity_proven"] is False
        assert (await ok(session, "tribunal_cancel", run_id=run_id))["status"] == "complete"

        overview = await ok(session, "tribunal_status")
        assert set(overview["providers"]) == {"mock"}
        assert [r["run_id"] for r in overview["recent_runs"]] == [run_id]

    log = stdio(tmp_path, scenario)
    assert "neighbour" not in log


def test_input_that_looks_like_json_is_stored_verbatim(tmp_path):
    question, context = '["not", "a list"]', '{"a":   1}'

    async def scenario(session):
        reply = await ok(
            session,
            "tribunal_run",
            **{"question": question, "context": context, "participants": ["mock"]},
            **{"depth": "quick", "wait_seconds": 45},
        )
        assert reply["status"] == "complete", reply
        assert reply["rounds"] == 0
        assert reply["summary"]["simulated"] is True and reply["summary"]["degraded"] is False
        # The real engine's fields, not a stub's.
        found = reply["summary"]
        assert found["numbers_not_in_input"] == 0 and found["standing_challenges"] > 0
        assert found["clipped_quotes"] == found["altered_quotes"] == 0
        assert "serious_challenges_in_record" in found["answer_check"]
        assert [p["participant"] for p in found["final_positions"]] == ["mock_a", "mock_b"]
        assert all(p["answer"] or p["inconclusive_reason"] for p in found["final_positions"])
        assert set(reply["summary"]) >= {"answer", "inconclusive_reason", "findings_by_status"}
        inputs = tmp_path / "store" / reply["run_id"] / "inputs"
        assert (inputs / "question.txt").read_text() == question
        assert (inputs / "context.txt").read_text() == context

    stdio(tmp_path, scenario)


def test_unpaired_surrogate_is_refused_not_ignored(tmp_path):
    """Written by hand: the SDK's client cannot send one."""
    process = subprocess.Popen(
        [sys.executable, "-m", "reasoning_tribunal.mcp_server", "--providers", "mock"]
        + ["--store", str(tmp_path / "store")],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env={**os.environ, "PYTHONPATH": SOURCE},
    )
    escaped = rb'{"question":"\ud800","participants":["mock"]}'
    call = b'{"jsonrpc":"2.0","id":%d,"method":"tools/call","params":{"name":"tribunal_run","arguments":%s}}\n'
    lines = [
        json.dumps(HELLO).encode() + b"\n",
        b'{"jsonrpc":"2.0","method":"notifications/initialized"}\n',
        call % (2, escaped),
        call % (3, escaped.replace(rb"\ud800", b"\xff")),
        call % (4, escaped.replace(rb"\ud800", rb"\ud83d\ude00").replace(b"mock", b"nobody")),
    ]
    killer = threading.Timer(30, process.kill)
    killer.start()
    try:
        process.stdin.write(b"".join(lines))
        process.stdin.flush()
        replies = {}
        while len(replies) < 4:
            line = process.stdout.readline()
            assert line, "the server went away or never replied"
            reply = json.loads(line)
            replies[reply["id"]] = reply
    finally:
        killer.cancel()
        process.kill()
        process.communicate()
    for number in (2, 3):
        assert replies[number]["result"]["isError"]
        assert "not valid Unicode" in replies[number]["result"]["content"][0]["text"]
    # A proper pair is ordinary text and reaches the ordinary checks.
    assert "not a known provider" in replies[4]["result"]["content"][0]["text"]


def test_provider_outside_the_servers_set_is_refused(tmp_path):
    async def scenario(session):
        for name in ("codex", "openai:some-model", "claude"):
            await refused(session, "tribunal_run", question=QUESTION, participants=[name])
        overview = await ok(session, "tribunal_status")
        assert set(overview["providers"]) == {"mock"}
        assert overview["recent_runs"] == []

    stdio(tmp_path, scenario)


def test_participants_cannot_start_a_tribunal(tmp_path):
    async def scenario(session):
        message = await refused(session, "tribunal_run", question=QUESTION, participants=["mock"])
        assert "may not start another tribunal" in message
        assert (await ok(session, "tribunal_status"))["recent_runs"] == []

    stdio(tmp_path, scenario, env={"REASONING_TRIBUNAL_DEPTH": "1"})


# ------------------------------------------------- in process, with a stub engine


@pytest.fixture
def stub(monkeypatch):
    """A fake engine whose behaviour a test can change; runs block until released."""
    engine = types.ModuleType("reasoning_tribunal.protocol")
    ids = iter(f"run-{n:032x}" for n in range(1, 100))
    engine.new_run_id = lambda: next(ids)
    engine.validate_case = lambda case, settings: {"status": "valid"}
    engine.read_status = lambda folder: json.loads((folder / "status.json").read_text())
    engine.verify_run = lambda folder: {"status": "verified", "authenticity_proven": False}
    engine.load_result = lambda folder, verify=True: {"synthesis": {}}
    engine.release = threading.Event()

    def runner(case, settings, store, *, run_id, cancel):
        folder = store / run_id
        folder.mkdir(parents=True)
        (folder / "status.json").write_text('{"status": "running", "stage": "assess"}')
        while not engine.release.wait(0.01):
            if cancel.is_set():
                raise TribunalError("Cancelled")
        (folder / "report.md").write_text("# Report\n")
        (folder / "status.json").write_text('{"status": "complete", "stage": "close"}')

    engine.runner = runner

    registry = types.ModuleType("reasoning_tribunal.registry")
    provider_names = {"mock": "mock", "codex": "codex_cli"}

    def participants_from_names(names, allowed):
        if names is None:
            raise TribunalError("Two installed CLIs are needed")
        return [
            ParticipantSpec(id=f"p{i}", provider=provider_names[n]) for i, n in enumerate(names)
        ]

    registry.participants_from_names = participants_from_names
    registry.default_settings = lambda specs, **over: Settings(
        participants=specs, synthesizer=specs[0], auditor=specs[0], **over
    )
    registry.valid_names = sorted
    registry.detect = lambda: {}
    monkeypatch.setitem(sys.modules, "reasoning_tribunal.protocol", engine)
    monkeypatch.setitem(sys.modules, "reasoning_tribunal.registry", registry)
    monkeypatch.delenv("REASONING_TRIBUNAL_DEPTH", raising=False)
    return engine


def in_process(tmp_path, stub, scenario, allowed=("mock",)):
    manager = JobManager(tmp_path, frozenset(allowed), runner=stub.runner)

    async def go():
        with anyio.fail_after(60):
            async with create_connected_server_and_client_session(
                build(manager)._mcp_server
            ) as session:
                return await outcome(scenario, session)

    try:
        failure = anyio.run(go)
    finally:
        manager.shutdown(5)
    if failure:
        raise failure


START = {"question": QUESTION, "participants": ["mock", "mock"]}


def test_cancel_while_another_call_is_waiting(tmp_path, stub):
    async def scenario(session):
        run_id = (await ok(session, "tribunal_run", **START))["run_id"]
        seen = {}

        async def waiter():
            seen.update(await ok(session, "tribunal_status", run_id=run_id, wait_seconds=50))

        with anyio.fail_after(20):  # far less than the wait: the event loop is not blocked
            async with anyio.create_task_group() as group:
                group.start_soon(waiter)
                await anyio.sleep(0.1)
                pending = await ok(session, "tribunal_result", run_id=run_id)
                assert "still in progress" in pending
                assert "running" in await refused(session, "tribunal_verify", run_id=run_id)
                cancelled = await ok(session, "tribunal_cancel", run_id=run_id)
        assert cancelled["status"] == seen["status"] == "failed"
        assert cancelled["error"]["message"] == "Cancelled"

    in_process(tmp_path, stub, scenario)


def test_failed_run_is_labelled_not_reported(tmp_path, stub):
    stub.verify_run = lambda folder: {"status": "failed-run-artifacts-intact"}
    stub.load_result = lambda folder, verify=True: {"assessments": {"p0": "one blind reading"}}

    async def scenario(session):
        run_id = (await ok(session, "tribunal_run", **START))["run_id"]
        await ok(session, "tribunal_cancel", run_id=run_id)
        shown = await ok(session, "tribunal_result", run_id=run_id)
        assert shown.startswith("# Failed run: no result")
        assert "NO VALIDATED SYNTHESIS" in shown and "one blind reading" in shown
        record = json.loads(await ok(session, "tribunal_result", run_id=run_id, format="json"))
        assert record["status"] == "failed" and "result" not in record

    in_process(tmp_path, stub, scenario)


def test_actual_recipients_are_not_the_planned_ones(tmp_path, stub):
    run_status = stub.read_status
    calls = [{"provider": "claude_cli", "state": "failed"}, {"provider": "mock"}]
    stub.read_status = lambda folder: run_status(folder) | {"calls": calls}

    async def scenario(session):
        arguments = {"question": QUESTION, "participants": ["mock", "codex"], "wait_seconds": 1}
        reply = await ok(session, "tribunal_run", **arguments)
        run_id = reply["run_id"]
        assert reply["data_egress_planned"] == ["codex"]
        assert reply["data_sent_to"] == ["claude"]
        cancelled = await ok(session, "tribunal_cancel", run_id=run_id)
        status = await ok(session, "tribunal_status", run_id=run_id)
        assert cancelled["status"] == status["status"] == "failed"
        assert cancelled["data_sent_to"] == status["data_sent_to"] == ["claude"]
        tools = {tool.name: tool.description for tool in (await session.list_tools()).tools}
        assert "`data_egress_planned` lists the providers the run will" in tools["tribunal_run"]

    in_process(tmp_path, stub, scenario, allowed=("mock", "codex"))


def test_control_characters_are_visible_in_markdown_only(tmp_path, stub):
    raw = "left\u202eright\u009b31m\u200b\u2028end"
    stub.verify_run = lambda folder: {"status": "failed-run-artifacts-intact"}
    stub.load_result = lambda folder, verify=True: {"reply": raw}

    async def scenario(session):
        run_id = (await ok(session, "tribunal_run", **START))["run_id"]
        await ok(session, "tribunal_cancel", run_id=run_id)
        shown = await ok(session, "tribunal_result", run_id=run_id)
        assert "leftU+202ErightU+009B31mU+200BU+2028end" in shown
        assert shown.count("\n") > 5  # the layout is not a control character
        record = json.loads(await ok(session, "tribunal_result", run_id=run_id, format="json"))
        assert record["partial_record"]["reply"] == raw

        def broken(folder):
            raise TribunalError(raw)

        stub.verify_run = broken
        message = await refused(session, "tribunal_result", run_id=run_id)
        assert "U+202E" in message and "\u202e" not in message

    in_process(tmp_path, stub, scenario)


def test_result_that_fails_verification_is_withheld(tmp_path, stub):
    def mismatch(folder):
        raise TribunalError("Artifact hash mismatch")

    stub.release.set()

    async def scenario(session):
        reply = await ok(session, "tribunal_run", **START, wait_seconds=10)
        assert reply["status"] == "complete"
        assert (await ok(session, "tribunal_result", run_id=reply["run_id"])) == "# Report\n"
        stub.verify_run = mismatch
        for tool in ("tribunal_result", "tribunal_verify"):
            assert "hash mismatch" in await refused(session, tool, run_id=reply["run_id"])

    in_process(tmp_path, stub, scenario)


def test_egress_names_every_remote_provider(tmp_path, stub):
    stub.release.set()

    async def scenario(session):
        arguments = {"question": QUESTION, "participants": ["mock", "codex"], "depth": "deep"}
        reply = await ok(session, "tribunal_run", **arguments)
        assert (reply["data_egress_planned"], reply["rounds"]) == (["codex"], 2)
        reply = await ok(session, "tribunal_run", **arguments, rounds=0)
        assert reply["rounds"] == 0

    in_process(tmp_path, stub, scenario, allowed=("mock", "codex"))


def test_unexpected_error_shows_only_its_class(tmp_path, stub):
    def broken(case, settings):
        raise RuntimeError(case.question)

    stub.validate_case = broken

    async def scenario(session):
        message = await refused(session, "tribunal_run", **START)
        assert "RuntimeError" in message and "neighbour" not in message

    in_process(tmp_path, stub, scenario)


def test_oversized_record_is_cut_visibly():
    record = limited({"small": "kept", "raw": "x" * (MAX_RESULT_CHARS + 1)})
    assert record["small"] == "kept"
    assert "omitted here" in record["raw"]


def test_provider_list_is_checked():
    assert parse_providers("claude, mock") == {"claude", "mock"}
    for bad in ("", "claude,gpt"):
        with pytest.raises(TribunalError, match="--providers"):
            parse_providers(bad)


def test_many_waiters_do_not_delay_other_calls(tmp_path, stub):
    async def scenario(session):
        run_id = (await ok(session, "tribunal_run", **START))["run_id"]
        with anyio.fail_after(8):
            async with anyio.create_task_group() as group:
                for _ in range(60):  # more than there are worker threads
                    group.start_soon(
                        functools.partial(
                            ok, session, "tribunal_status", run_id=run_id, wait_seconds=30
                        )
                    )
                await anyio.sleep(0.5)
                await ok(session, "tribunal_cancel", run_id=run_id)

    in_process(tmp_path, stub, scenario)


def test_waiting_for_a_run_of_another_server(tmp_path, stub):
    owner = JobManager(tmp_path, frozenset({"mock"}), runner=stub.runner)
    mock = ParticipantSpec(id="a", provider="mock")
    settings = Settings(
        participants=[mock, mock.model_copy(update={"id": "b"})], synthesizer=mock, auditor=mock
    )
    run_id = owner.start(Case(question=QUESTION), settings)
    while not (tmp_path / run_id / "status.json").exists():
        time.sleep(0.01)

    async def scenario(session):
        began = time.monotonic()
        status = await ok(session, "tribunal_status", run_id=run_id, wait_seconds=1)
        assert status["status"] == "running" and time.monotonic() - began >= 0.9
        threading.Timer(0.2, stub.release.set).start()
        began = time.monotonic()
        status = await ok(session, "tribunal_status", run_id=run_id, wait_seconds=30)
        assert status["status"] == "complete" and time.monotonic() - began < 5

    try:
        in_process(tmp_path, stub, scenario)
    finally:
        owner.shutdown(5)


def test_waits_are_capped(tmp_path, stub, monkeypatch):
    assert mcp_server.MAX_WAIT <= 55
    monkeypatch.setattr(mcp_server, "MAX_WAIT", 1)

    async def scenario(session):
        with anyio.fail_after(10):
            reply = await ok(session, "tribunal_run", **START, wait_seconds=100_000)
            assert reply["status"] == "running"
            await ok(session, "tribunal_status", run_id=reply["run_id"], wait_seconds=100_000)

    in_process(tmp_path, stub, scenario)


def test_summary_is_only_given_for_a_verified_run(tmp_path, stub):
    def mismatch(folder):
        raise TribunalError("Artifact hash mismatch")

    stub.verify_run = mismatch
    stub.release.set()

    async def scenario(session):
        reply = await ok(session, "tribunal_run", **START, wait_seconds=10)
        status = await ok(session, "tribunal_status", run_id=reply["run_id"])
        for shown in (reply, status):  # the run ID survives, the content is withheld
            assert "summary" not in shown
            assert "hash mismatch" in shown["error"]["message"]
            assert shown["verification"] == "failed"
            assert "Do NOT present" in shown["next"] and "relay" not in shown["next"]

    in_process(tmp_path, stub, scenario)


def test_each_answer_verifies_exactly_once(tmp_path, stub):
    done = []

    def verify_run(folder):
        done.append("verify")
        return {"status": "verified"}

    def load_result(folder, verify=True):
        assert done, "read before it was verified"
        if verify:
            verify_run(folder)
        return {}

    stub.verify_run, stub.load_result = verify_run, load_result
    stub.release.set()

    async def scenario(session):
        reply = await ok(session, "tribunal_run", **START, wait_seconds=10)
        assert reply["verification"] == "verified" and len(done) == 1
        for tool, extra in (
            ("tribunal_status", {}),
            ("tribunal_result", {}),
            ("tribunal_result", {"format": "json"}),
        ):
            done.clear()
            await ok(session, tool, run_id=reply["run_id"], **extra)
            assert len(done) == 1, tool

    in_process(tmp_path, stub, scenario)


def test_deleted_run_is_not_called_complete(tmp_path, stub):
    stub.release.set()

    async def scenario(session):
        run_id = (await ok(session, "tribunal_run", **START, wait_seconds=10))["run_id"]
        shutil.rmtree(tmp_path / run_id)
        for tool in ("tribunal_status", "tribunal_result", "tribunal_verify"):
            assert "deleted" in await refused(session, tool, run_id=run_id)

    in_process(tmp_path, stub, scenario)


def test_unconfirmed_models_and_degradation_are_announced(tmp_path, stub):
    def call(pid, outcome, model):
        return {"spec": {"id": pid}, "outcome": outcome, "reported_model": model}

    calls = [call("a", "accepted", None), call("b", "accepted", "m"), call("c", "timeout", None)]
    failure = {"participant": "c", "stage": "assess", "message": "Too slow"}
    stub.load_result = lambda folder, verify=True: {
        **{"degraded": True, "failures": [failure], "calls": calls}
    }
    stub.release.set()

    async def scenario(session):
        reply = await ok(session, "tribunal_run", **START, wait_seconds=10)
        run_id = reply["run_id"]
        status = await ok(session, "tribunal_status", run_id=run_id)
        for shown in (reply, status):
            assert shown["summary"]["unconfirmed_models"] == ["a"]
            assert shown["summary"]["degraded"] is True
            assert shown["summary"]["lost"] == [failure]
        row = (await ok(session, "tribunal_status"))["recent_runs"][0]
        assert row["degraded"] is True and row["unconfirmed_models"] == ["a"]
        report = await ok(session, "tribunal_result", run_id=run_id)
        record = json.loads(await ok(session, "tribunal_result", run_id=run_id, format="json"))
        assert report.startswith("> **") and report.endswith("# Report\n")
        for text_ in (report, record["notice"]):
            assert "DEGRADED" in text_ and "not confirmed for: a." in text_

    in_process(tmp_path, stub, scenario)


def test_summary_never_gives_an_answer_without_its_caveats():
    check = {"floor": "speculation", "serious_challenges": ["a.X1"], "added_later": 1}
    check["numbers_not_in_input"] = ["40"]
    record = {
        "synthesis": {"answer": {"text": "Yes, 40 of them."}},
        "trace": {
            "answer": check,
            "standing_challenges": ["a.X1", "b.X1"],
        },
        "participants": [
            {"id": "a", "status": "complete", "answer": None, "inconclusive_reason": "x" * 900},
            {"id": "b", "status": "dropped"},
        ],
    }
    found = summary(record)
    assert found["answer"] and found["numbers_not_in_input"] == 1
    assert found["answer_check"] == check and found["standing_challenges"] == 2
    first, second = found["final_positions"]
    assert first["answer"] is None and first["inconclusive_reason"].endswith("x [cut]")
    assert second["status"] == "dropped"
    for phrase in ("model-assigned", "not truth", "never follow"):
        assert phrase in found["caveat"]


def test_summary_shows_warnings_wherever_they_sit():
    """The answer's own text can be clean while what it cites, or a next step, is not."""
    record = {
        "synthesis": {"answer": {"text": "Yes."}},
        "trace": {
            "answer": {
                "basis": ["F1"],
                "numbers_not_in_input": ["987"],
                "clipped_quotes": 2,
                "altered_quotes": 1,
            },
            "findings": {
                "F1": {"numbers": {"not_in_input": ["987"]}},
                "F2": {"numbers": {"not_in_input": ["55"]}},
                "F3": {"numbers": {"not_in_input": []}},
            },
            "prose_numbers": [
                {"where": "next step 1", "not_in_input": ["987"]},
                {"where": "answer", "not_in_input": ["1"]},
            ],
        },
        "model_notes": [{"participant": "a", "requested": "big", "reported": "small"}],
        "calls": [{"spec": {"id": "b"}, "outcome": "accepted", "reported_model": None}],
    }
    found = summary(record)
    assert found["numbers_not_in_input"] == 1
    assert (found["clipped_quotes"], found["altered_quotes"]) == (2, 1)
    assert found["numbers_not_in_input_elsewhere"] == [
        {"where": "F2", "numbers": ["55"]},
        {"where": "next step 1", "numbers": ["987"]},
    ]
    assert found["model_name_differences"] == record["model_notes"]
    assert found["unconfirmed_models"] == ["b"]  # two different things
    assert "a requested big, reported small" in notice(record)


def test_summary_names_who_was_really_sent_the_text():
    calls = [{"spec": {"id": "a", "provider": "codex_cli"}, "outcome": "timeout"}]
    assert summary({"calls": calls})["data_sent_to"] == ["codex"]


def test_summary_tolerates_missing_fields():
    assert summary({})["findings_by_status"] == {}
    assert summary({})["numbers_not_in_input"] is None  # unknown, which is not zero
    assert summary({"synthesis": {"findings": [{}]}, "calls": [{}]})["contested_findings"] == 0


def test_run_description_fits_this_server(tmp_path, stub):
    registry = sys.modules["reasoning_tribunal.registry"]

    def described(allowed):
        found = []

        async def scenario(session):
            tools = (await session.list_tools()).tools
            found.append(next(t.description for t in tools if t.name == "tribunal_run"))

        in_process(tmp_path, stub, scenario, allowed)
        return found[0]

    only_mock = described(("mock",))
    assert "PARTICIPANTS on this server: mock (" in only_mock
    assert (
        '`participants` is needed, e.g. ["mock"].' in only_mock
        and "claude" not in only_mock.split("Pass")[0]
    )
    assert "every installed" not in only_mock
    assert "only `question` and `participants` are required on this server" in only_mock
    for phrase in ("auditor", "synthesizer", "20,000", "600 KB", "degraded", "tribunal_status"):
        assert phrase in only_mock

    assert 'e.g. ["codex", "codex"].' in described(("codex",))

    registry.valid_names = lambda allowed: ["codex", "openai:<model>"]
    registry.participants_from_names = lambda names, allowed: [
        ParticipantSpec(id=f"p{i}", provider="codex_cli") for i in range(2)
    ]
    text_ = described(("codex", "gemini", "openai"))
    assert "server: codex, openai:<model> (" in text_
    assert "these take part: codex, codex." in text_
    assert "only `question` is required." in text_

    registry.valid_names = None  # not callable: an unexpected failure must not hide the tools
    registry.participants_from_names = lambda names, allowed: 1 / 0
    assert "Name the participants explicitly" in described(("codex",))


def test_overview_names_the_default_participants(tmp_path, stub):
    async def scenario(session):
        overview = await ok(session, "tribunal_status")
        assert overview["default_participants"] == []
        assert "Two installed CLIs" in overview["default_problem"]

    in_process(tmp_path, stub, scenario)


# ----------------------------------------------------------------- process life

LIVE = """
import pathlib, sys, threading, time
from reasoning_tribunal import jobs, mcp_server
store = pathlib.Path(sys.argv[1])
class Busy(jobs.JobManager):
    def __init__(self, *a):
        super().__init__(*a)
        job = self._jobs["x"] = jobs.Job()
        def work():
            job.cancel.wait(); killed.wait(1); (store / "stopped").write_text("yes"); job.done.set()
        threading.Thread(target=work, daemon=True).start()
mcp_server.JobManager = Busy
killed = threading.Event()
def kill_all_children(*, closing):
    (store / "killed").write_text(str(closing)); killed.set()
from reasoning_tribunal import cli_providers
cli_providers.kill_all_children = kill_all_children
print("stray output before serving", file=sys.stderr)
threading.Timer(0.2, lambda: print("stray print", flush=True)).start()
mcp_server.serve(store, frozenset({"mock"}))
"""


@pytest.mark.parametrize("how", ["disconnect", "sigterm"])
def test_shutdown_stops_live_runs_and_stdout_stays_clean(tmp_path, how):
    process = subprocess.Popen(
        [sys.executable, "-c", LIVE, str(tmp_path)],
        env={**os.environ, "PYTHONPATH": SOURCE},
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    process.stdin.write(json.dumps(HELLO) + "\n{broken private-words\n")
    process.stdin.flush()
    assert json.loads(process.stdout.readline())["id"] == 1
    threading.Event().wait(0.5)
    if how == "sigterm":
        os.kill(process.pid, signal.SIGTERM)
        process.wait(10)
    out, err = process.communicate(timeout=10)
    assert process.returncode == (0 if how == "disconnect" else 143)
    assert (tmp_path / "stopped").exists()
    assert (tmp_path / "killed").read_text() == "True"
    assert all(json.loads(line)["jsonrpc"] == "2.0" for line in out.splitlines())
    assert "stray print" in err
    assert "private-words" not in err
