import json
import os
import shlex
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import pytest

from reasoning_tribunal import cli_providers, registry
from reasoning_tribunal.cli_providers import (
    ClaudeCLIProvider,
    CodexCLIProvider,
    GeminiCLIProvider,
)
from reasoning_tribunal.contracts import ROLE_SCHEMAS, ParticipantSpec, ProviderError, Request
from reasoning_tribunal.registry import provider_for

ADAPTERS = {
    "claude": ("claude_cli", ClaudeCLIProvider),
    "codex": ("codex_cli", CodexCLIProvider),
    "gemini": ("gemini_cli", GeminiCLIProvider),
}
SCHEMA = {
    "type": "object",
    "properties": {"ok": {"type": "boolean"}},
    "required": ["ok"],
    "additionalProperties": False,
}
every_cli = pytest.mark.parametrize("name", list(ADAPTERS))


@pytest.fixture
def home(monkeypatch, tmp_path):
    """The fake CLIs first on PATH, and an empty home so no real configuration is read."""
    fakes = Path(__file__).parent / "fake_clis"
    monkeypatch.setenv("PATH", f"{fakes}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("HOME", str(tmp_path))
    for name in list(os.environ):
        if name.startswith(("CLAUDE", "CODEX", "GEMINI", "ANTHROPIC", "OPENAI", "GOOGLE")):
            monkeypatch.delenv(name)
    # Everything temporary lands here, so that a test can see what was left behind.
    (tmp_path / "scratch").mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path / "scratch"))
    # The probe cache is keyed on the executable, and these tests vary what it answers.
    monkeypatch.setattr(cli_providers, "_probes", {})
    monkeypatch.setattr(cli_providers, "_closing", False)
    return tmp_path


def call(name, model=None, *, seconds=20, cancel=None, user="frozen input", effort=None):
    provider, adapter = ADAPTERS[name]
    if name == "claude" and model and model not in {"haiku", "opus", "opusplan", "--resume"}:
        model = "claude-" + model.removeprefix("claude-")
    spec = ParticipantSpec(id="p", provider=provider, model=model, effort=effort)
    request = Request("assessment", "SYSTEM RULES", user, SCHEMA)
    return adapter().complete(
        spec, request, deadline=time.monotonic() + seconds, cancel=cancel or threading.Event()
    )


def failure(*args, **kwargs) -> ProviderError:
    with pytest.raises(ProviderError) as error:
        call(*args, **kwargs)
    assert "private" not in str(error.value)
    assert "frozen input" not in str(error.value)
    return error.value


def record(home):
    return json.loads((home / "record.json").read_text())


def assert_gone(home):
    pid = int((home / "pid").read_text())
    for _ in range(100):
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return
        time.sleep(0.02)
    pytest.fail("a child process survived the call")


@every_cli
def test_success(home, name):
    result = call(name)
    assert json.loads(result.text) == {"ok": True}
    assert result.usage["input_tokens"] == 3
    assert result.usage["output_tokens"] == 4
    assert result.seconds > 0


@every_cli
def test_isolated_directory_and_environment(home, name, monkeypatch):
    secrets = ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "CLAUDECODE", "CLAUDE_CODE_SESSION_ID")
    for variable in (*secrets, "CCX_THREAD_ID", "UNRELATED_VARIABLE"):
        monkeypatch.setenv(variable, "parent-value")
    call(name)
    seen = record(home)
    assert seen["listing"] == []
    assert Path(seen["cwd"]) != Path.cwd()
    assert not Path(seen["cwd"]).exists()
    assert "parent-value" not in seen["env"].values()
    assert seen["env"]["REASONING_TRIBUNAL_DEPTH"] == "1"


@every_cli
def test_large_input_goes_over_stdin_only(home, name):
    text = "synthetic line\n" * 40_000
    call(name, user=text)
    seen = record(home)
    assert text in seen["stdin"]
    assert "synthetic line" not in " ".join(seen["argv"])


@every_cli
def test_never_asks_for_a_fallback_model(home, name):
    call(name, "some-model")
    argv = record(home)["argv"]
    assert argv[argv.index("--model") + 1].endswith("some-model")
    assert "--fallback-model" not in argv


@every_cli
def test_no_configured_model_means_no_model_flag(home, name):
    call(name)
    assert "--model" not in record(home)["argv"]


def test_configured_model_is_passed_explicitly(home):
    (home / ".claude").mkdir()
    (home / ".claude" / "settings.json").write_text('{"model": "haiku"}')
    (home / ".codex").mkdir()
    (home / ".codex" / "config.toml").write_text('model = "configured"\n')
    assert call("claude").reported_model == "claude-haiku-5-5"
    call("codex")
    argv = record(home)["argv"]
    assert argv[argv.index("--model") + 1] == "configured"


def test_claude_invocation(home):
    call("claude", effort="low")
    argv = record(home)["argv"]
    assert argv[argv.index("--tools") + 1] == ""
    assert argv[argv.index("--setting-sources") + 1] == ""
    assert argv[argv.index("--system-prompt") + 1] == "SYSTEM RULES"
    assert json.loads(argv[argv.index("--json-schema") + 1]) == SCHEMA
    assert argv[argv.index("--effort") + 1] == "low"
    assert {"--restricted", "--safe-mode", "--strict-mcp-config"} <= set(argv)
    assert {"--no-session-persistence", "--disable-slash-commands"} <= set(argv)
    assert argv[argv.index("--permission-prompts") + 1] == "none"
    env = record(home)["env"]
    assert env["CLAUDE_CODE_DISABLE_ENVIRONMENT_INFO"] == "1"
    assert env["CLAUDE_CODE_DISABLE_ATTACHMENTS"] == "1"


def test_codex_invocation(home):
    call("codex", effort="low")
    seen = record(home)
    argv = seen["argv"]
    assert argv[argv.index("--sandbox") + 1] == "read-only"
    assert {"--ephemeral", "--ignore-user-config", "--ignore-rules", "--strict-config"} <= set(argv)
    assert "--skip-git-repo-check" in argv
    assert {
        'approval_policy="never"',
        'web_search="disabled"',
        "agents.enabled=false",
        "project_doc_max_bytes=0",
        "skills.include_instructions=false",
        "include_permissions_instructions=false",
        "include_environment_context=false",
        "include_apps_instructions=false",
        "include_collaboration_mode_instructions=false",
        "tools.experimental_request_user_input.enabled=false",
        "tools.update_plan.enabled=false",
    } <= {argv[i + 1] for i, arg in enumerate(argv) if arg == "--config"}
    disabled = {argv[i + 1] for i, arg in enumerate(argv) if arg == "--disable"}
    # Only features this build has, and none of the ones it merely remembers.
    assert disabled == {"shell_tool", "apps", "plugins", "hooks", "goals"}
    assert 'model_reasoning_effort="low"' in argv
    assert "SYSTEM RULES" in seen["files"].values()
    assert json.loads(seen["files"][argv[argv.index("--output-schema") + 1]]) == SCHEMA


def test_codex_schema_loses_only_item_counts():
    _without_item_counts = cli_providers._without_item_counts
    names = {"type": "array", "minItems": 1, "maxItems": 2, "items": {"minLength": 1}}
    schema = {"properties": {"minItems": names}, "$defs": {"properties": {"properties": {}}}}
    assert _without_item_counts(schema) == {
        "properties": {"minItems": {"type": "array", "items": {"minLength": 1}}},
        "$defs": {"properties": {"properties": {}}},
    }


def test_gemini_invocation(home):
    call("gemini")
    seen = record(home)
    argv = seen["argv"]
    assert 'decision = "deny"' in seen["files"][argv[argv.index("--admin-policy") + 1]]
    assert argv[argv.index("--approval-mode") + 1] == "plan"
    assert argv[argv.index("--extensions") + 1] == "none"
    assert seen["settings"]["hooksConfig"] == {"enabled": False}
    # A context file name nothing has, so GEMINI.md is not loaded.
    assert seen["settings"]["context"]["fileName"] == ["tribunal-none"]
    assert argv[argv.index("--allowed-mcp-server-names") + 1] == "tribunal-none"
    assert seen["stdin"].index("SYSTEM RULES") < seen["stdin"].index("<input>")
    assert failure("gemini", effort="high").kind == "unavailable"


@every_cli
@pytest.mark.parametrize(
    ("mode", "kind", "retryable"),
    [
        ("auth", "auth", False),
        ("garbage", "envelope", False),
        ("crash", "transport", True),
        ("flood", "envelope", False),
        ("tools", "unavailable", False),
        ("swap", "model_mismatch", False),
    ],
)
def test_failures(home, name, mode, kind, retryable):
    error = failure(name, mode)
    assert (error.kind, error.retryable) == (kind, retryable)


@pytest.mark.parametrize(
    ("name", "mode", "kind"),
    [
        ("claude", "mcp", "unavailable"),
        ("claude", "refuse", "refused"),
        ("claude", "opus", "model_mismatch"),
        ("claude", "two-models", "model_mismatch"),
        ("claude", "unknown-model", "unavailable"),
        ("codex", "incomplete", "refused"),
        ("codex", "schema", "transport"),
        ("codex", "expired", "auth"),
        ("codex", "old-config", "unavailable"),
        ("codex", "cut-off", "envelope"),
        ("gemini", "two-models", "model_mismatch"),
        ("claude", "--resume", "unavailable"),
        ("claude", "opusplan", "unavailable"),
        ("claude", "late-init", "unavailable"),
        ("claude", "other-tool", "unavailable"),
        ("claude", "odd-tool", "unavailable"),
        ("claude", "mcp-tool", "unavailable"),
        ("claude", "other-result", "unavailable"),
        ("claude", "searched", "unavailable"),
        ("claude", "denied", "unavailable"),
        ("claude", "broken-line", "envelope"),
        ("claude", "anonymous", "envelope"),
        ("claude", "nameless-message", "envelope"),
        ("claude", "no-bill", "envelope"),
        ("claude", "other-bill", "model_mismatch"),
        ("codex", "tools-u2028", "unavailable"),
        ("codex", "tools-updated", "unavailable"),
        ("codex", "tools-novel", "unavailable"),
        ("codex", "broken-line", "envelope"),
        ("codex", "swap-other-wording", "model_mismatch"),
        ("codex", "swap-structured", "model_mismatch"),
    ],
)
def test_specific_failures(home, name, mode, kind):
    assert failure(name, mode).kind == kind


COMMAND = '{"type":"item.completed","item":{"type":"command_execution","command":"ls"}}'
TOOL_USE = '{"type":"tool_use","name":"Bash","input":{}}'
both = pytest.mark.parametrize("name", ["claude", "codex"])


@both
@pytest.mark.parametrize(
    "line",
    [
        "2026-01-01T00:00:00Z " + COMMAND,
        "\ufeff" + COMMAND,
        "\x1b[0m" + COMMAND,
        "[" + COMMAND + "]",
        "plain log text",
        '"text"',
        '{"item":{"text":"no type"}}',
        '{"type":7}',
    ],
)
def test_every_line_must_be_an_event(home, name, line):
    (home / "extra-output").write_text(line + "\n", encoding="utf-8")
    assert failure(name).kind == "envelope"


@both
@pytest.mark.parametrize(
    "line",
    [
        '{"type":"exec_command.begin","call_id":"1"}',
        '{"type":"ExecCommandBegin"}',
        '{"type":"response_item","payload":{"type":"function_call","name":"x"}}',
        '{"type":"response_item","item":{"type":"command_execution"}}',
        '{"type":"stream_event","event":{"content_block":' + TOOL_USE + "}}",
        '{"type":"notice","detail":[[{"kind":"mcpToolCall"}]]}',
        '{"type":"notice","command":["ls"]}',
        '{"type":"notice","command":"ls"}',
        '{"type":"notice","web_search_begin":{"query":"x"}}',
        '{"type":"patch_apply_end"}',
        '{"type":"web_search.completed"}',
        '{"type":"file_change"}',
        '{"type":"system","subtype":"hook_event","tool_input":{"a":1}}',
    ],
)
def test_tool_activity_is_found_in_any_event(home, name, line):
    (home / "extra-output").write_text(line + "\n")
    assert failure(name).kind == "unavailable"


@both
@pytest.mark.parametrize(
    "line",
    [
        '{"type":"warning","message":"model rerouted: a -> b"}',
        '{"type":"warning","message":"Request REROUTED"}',
        '{"type":"notice","data":{"text":"The model you chose is busy; falling back to b"}}',
        '{"type":"model_fallback","to":"b"}',
        '{"type":"notice","ModelReroute":{"to":"b"}}',
        '{"type":"system","subtype":"model_refusal_fallback"}',
    ],
)
def test_model_change_is_found_in_any_event(home, name, line):
    (home / "extra-output").write_text(line + "\n")
    assert failure(name).kind == "model_mismatch"


@both
@pytest.mark.parametrize(
    "line",
    [
        "",
        '{"type":"rate_limit_event","rate_limit_info":{"status":"allowed"}}',
        '{"type":"warning","message":"This notice mentions the exec tool and a shell command"}',
        '{"type":"warning","message":"Model metadata not found; using fallback metadata"}',
        '{"type":"brand.new","payload":{"type":"token_count","tools":[],"command":null}}',
    ],
)
def test_harmless_new_events_do_not_break_a_run(home, name, line):
    (home / "extra-output").write_text(line + "\n")
    assert json.loads(call(name).text) == {"ok": True}


@pytest.mark.parametrize("kind", ["tool_use", "server_tool_use", "web_search_tool_result"])
def test_claude_tool_use_is_found_without_its_result(home, kind):
    block = {"type": kind, "name": "Bash", "input": {}}
    event = {"type": "assistant", "message": {"model": "claude-default-9", "content": [block]}}
    (home / "extra-output").write_text(json.dumps(event) + "\n")
    assert failure("claude").kind == "unavailable"


def test_claude_may_repeat_that_it_has_no_tools(home):
    line = '{"type":"system","subtype":"status","tools":["StructuredOutput"],"mcp_servers":[]}\n'
    (home / "extra-output").write_text(line)
    call("claude")


def test_what_the_model_writes_is_not_a_notice(home):
    text = "The model rerouted: a -> b, after an exec_command tool call"
    events = [
        {"type": "item.completed", "item": {"type": kind, "text": text}}
        for kind in ("reasoning", "agent_message")
    ]
    (home / "extra-output").write_text("".join(json.dumps(e) + "\n" for e in events))
    call("codex")
    block = {"type": "text", "text": text}
    event = {"type": "assistant", "message": {"model": "claude-default-9", "content": [block]}}
    (home / "extra-output").write_text(json.dumps(event) + "\n")
    call("claude")


def test_codex_reply_is_the_last_final_message(home):
    assert json.loads(call("codex", "reply-u2028").text) == {"ok": "a\u2028b\x85c"}
    assert json.loads(call("codex", "late-commentary").text) == {"ok": True}


def test_reported_models(home):
    assert call("claude", "haiku").reported_model == "claude-haiku-5-5"
    assert call("claude", "dated").reported_model == "claude-dated-20260101"
    assert call("gemini", "gemini-x").reported_model == "gemini-x"
    # Codex only speaks up when it reroutes; the requested name is not evidence of an answer.
    assert call("codex", "gpt-x").reported_model is None


@every_cli
@pytest.mark.parametrize("mode", ["hang", "grandchild-hang"])
def test_deadline_kills_the_whole_group(home, name, mode):
    call(name)  # probe outside the timed part
    started = time.monotonic()
    error = failure(name, mode, seconds=1.5)
    assert (error.kind, error.retryable) == ("timeout", True)
    assert time.monotonic() - started < 4
    assert_gone(home)


@every_cli
def test_cancel_is_prompt(home, name):
    call(name)
    cancel = threading.Event()
    timer = threading.Timer(1, cancel.set)
    timer.start()
    started = time.monotonic()
    assert failure(name, "hang", cancel=cancel).kind == "cancelled"
    assert time.monotonic() - started < 4
    assert_gone(home)


@every_cli
def test_grandchild_holding_the_pipes_does_not_hang_the_call(home, name):
    started = time.monotonic()
    assert json.loads(call(name, "grandchild").text) == {"ok": True}
    assert time.monotonic() - started < 8
    assert_gone(home)


@every_cli
def test_already_cancelled_or_late_never_starts(home, name):
    cancel = threading.Event()
    cancel.set()
    assert failure(name, cancel=cancel).kind == "cancelled"
    assert failure(name, seconds=-1).kind == "timeout"
    assert not (home / "record.json").exists()


@every_cli
def test_missing_flag_or_cli_is_unavailable(home, name, monkeypatch):
    (home / "omit-flag").write_text("--model")
    error = failure(name)
    assert error.kind == "unavailable"
    assert "--model" in str(error)
    # Leftover mentions of the flag in prose, at any indentation, are not support for it.
    assert "--model" not in cli_providers._OPTION.findall("  --model was removed in 3.0\n")
    monkeypatch.setenv("PATH", str(home))
    error = failure(name)
    assert error.kind == "unavailable"
    assert "not installed" in str(error)


def test_codex_refuses_what_it_cannot_isolate(home):
    codex = home / ".codex"
    codex.mkdir()
    (codex / "AGENTS.md").write_text("personal instructions")
    assert "AGENTS.md" in str(failure("codex"))
    (codex / "AGENTS.md").write_text("\n")
    call("codex")
    (codex / "AGENTS.override.md").write_text("personal instructions")
    assert "AGENTS.override.md" in str(failure("codex"))
    (codex / "AGENTS.override.md").unlink()
    (codex / "AGENTS.md").unlink()
    (home / "omit-feature").write_text("shell_tool")
    cli_providers._probes.clear()
    assert "shell_tool" in str(failure("codex"))


@pytest.mark.skipif(os.geteuid() == 0, reason="root can read everything")
def test_unreadable_agents_file_is_not_treated_as_absent(home):
    (home / ".codex").mkdir()
    agents = home / ".codex" / "AGENTS.md"
    agents.write_text("personal instructions")
    agents.chmod(0)
    assert failure("codex").kind == "unavailable"
    assert not (home / "record.json").exists()


CLAUDE_SETTINGS = Path(".claude") / "settings.json"
CODEX_CONFIG = Path(".codex") / "config.toml"
GEMINI_SETTINGS = Path(".gemini") / "settings.json"


@pytest.mark.parametrize(
    ("name", "file", "content", "message"),
    [
        ("codex", CODEX_CONFIG, 'model_provider = "elsewhere"', "custom endpoint"),
        ("codex", CODEX_CONFIG, 'openai_base_url = "https://private.example"', "custom endpoint"),
        ("codex", CODEX_CONFIG, 'chatgpt_base_url = "https://private.example"', "custom endpoint"),
        (
            "codex",
            CODEX_CONFIG,
            'profile = "p"\n[profiles.p]\nmodel_provider = "elsewhere"',
            "custom endpoint",
        ),
        ("codex", CODEX_CONFIG, "not toml [", "cannot be read"),
        ("codex", CODEX_CONFIG, "x = " + "[" * 20_000, "cannot be read"),
        ("codex", CODEX_CONFIG, "model = 7", "not a name"),
        ("claude", CLAUDE_SETTINGS, '{"apiKeyHelper": "private"}', "custom endpoint"),
        (
            "claude",
            CLAUDE_SETTINGS,
            '{"env": {"ANTHROPIC_BASE_URL": "https://private.example"}}',
            "custom endpoint",
        ),
        ("claude", CLAUDE_SETTINGS, '{"env": {"CLAUDE_CODE_USE_VERTEX": 1}}', "custom endpoint"),
        ("claude", CLAUDE_SETTINGS, '{"env": []}', "cannot be read"),
        ("claude", CLAUDE_SETTINGS, "[]", "cannot be read"),
        ("claude", CLAUDE_SETTINGS, "[" * 200_000, "cannot be read"),
        ("claude", CLAUDE_SETTINGS, "{}" + " " * 1_000_000, "cannot be read"),
        ("claude", CLAUDE_SETTINGS, '{"model": ["opus"]}', "not a name"),
        ("claude", CLAUDE_SETTINGS, '{"model": "opusplan"}', "could not be verified"),
        ("gemini", GEMINI_SETTINGS, '{"model": "x"}', "no name"),
    ],
)
def test_unusable_configuration_is_refused(home, name, file, content, message):
    (home / file).parent.mkdir()
    (home / file).write_text(content)
    error = failure(name)
    assert error.kind == "unavailable"
    assert message in str(error)
    assert not (home / "record.json").exists()


@pytest.mark.parametrize(
    ("name", "file"), [("claude", CLAUDE_SETTINGS), ("codex", Path(".codex") / "AGENTS.md")]
)
def test_a_fifo_instead_of_a_file_does_not_hang(home, name, file):
    fifo = home / file
    fifo.parent.mkdir()
    os.mkfifo(fifo)
    errors = []
    thread = threading.Thread(target=lambda: errors.append(failure(name)), daemon=True)
    thread.start()
    thread.join(5)
    hung = thread.is_alive()
    if hung:  # let the blocked reader go, so that this test fails instead of hanging too
        os.close(os.open(fifo, os.O_WRONLY | os.O_NONBLOCK))
        thread.join(5)
    assert not hung
    assert "cannot be read" in str(errors[0])


@pytest.mark.parametrize(
    ("name", "variable", "value"),
    [
        ("claude", "ANTHROPIC_BASE_URL", "https://private.example"),
        ("claude", "CLAUDE_CODE_USE_BEDROCK", "1"),
        ("codex", "OPENAI_BASE_URL", "https://private.example"),
        ("gemini", "GOOGLE_GEMINI_BASE_URL", "https://private.example"),
        ("gemini", "GOOGLE_VERTEX_BASE_URL", "https://private.example"),
    ],
)
def test_custom_endpoint_variables_are_refused(home, monkeypatch, name, variable, value):
    monkeypatch.setenv(variable, value)
    assert "custom endpoint" in str(failure(name))


@pytest.mark.parametrize("value", ["", "0", "false", "False"])
def test_disabled_switches_and_default_endpoints_are_fine(home, monkeypatch, value):
    monkeypatch.setenv("CLAUDE_CODE_USE_BEDROCK", value)
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "https://api.anthropic.com/")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
    call("claude")
    call("codex")


def test_model_variables_are_honoured(home, monkeypatch):
    (home / ".claude").mkdir()
    settings = home / CLAUDE_SETTINGS
    settings.write_text('{"model": "opus", "env": {"ANTHROPIC_MODEL": "haiku"}}')
    assert ClaudeCLIProvider().default_model() == "haiku"
    monkeypatch.setenv("ANTHROPIC_MODEL", "haiku")
    assert call("claude").reported_model == "claude-haiku-5-5"
    assert "haiku" in record(home)["argv"]
    monkeypatch.setenv("ANTHROPIC_MODEL", "claude-other-1")
    assert "differs" in str(failure("claude"))
    settings.write_text('{"model": "opus"}')
    assert ClaudeCLIProvider().default_model() == "claude-other-1"
    (home / ".gemini").mkdir()
    (home / GEMINI_SETTINGS).write_text('{"model": {"name": "gemini-a"}}')
    assert GeminiCLIProvider().default_model() == "gemini-a"
    monkeypatch.setenv("GEMINI_MODEL", "gemini-b")
    assert GeminiCLIProvider().default_model() == "gemini-b"


# ---------------------------------------------------------------- probing and processes


@pytest.mark.parametrize(
    ("line", "flag"),
    [
        ("  -c, --config <key=value>", "--config"),
        ("      --json", "--json"),
        ("  --allowedTools, --allowed-tools <tools...>", "--allowed-tools"),
        ("  --chrome                   Turn on", "--chrome"),
        ("  --image=<FILE>", "--image"),
        ("  -d, --debug [filter]  Enable", "--debug"),
        ("  --version, -v  Show", "--version"),
        ("  --safe-mode was removed in 3.0", None),
        ("    --safe-mode is implied by this one", None),
        ("  --safe-mode, which was removed", None),
        ("  --safe-mode. See below", None),
        ("                                        --safe-mode  <x> wrapped", None),
        ("  see --safe-mode  for this", None),
    ],
)
def test_only_option_definitions_count_as_flags(line, flag):
    found = {f for m in cli_providers._OPTION.finditer(line) for f in m.group(1).split(", ")}
    assert (flag in found) if flag else not found


def leftovers(home):
    return list((home / "scratch").iterdir())


@every_cli
def test_hanging_probe_obeys_deadline_and_cancel(home, name):
    (home / "hang-probe").touch()
    started = time.monotonic()
    assert failure(name, seconds=1).kind == "timeout"
    assert time.monotonic() - started < 3
    assert_gone(home)
    cancel = threading.Event()
    threading.Timer(0.5, cancel.set).start()
    started = time.monotonic()
    assert failure(name, cancel=cancel).kind == "cancelled"
    assert time.monotonic() - started < 2.5
    assert_gone(home)
    assert leftovers(home) == []
    # Neither was the CLI's fault, so neither is held against it.
    (home / "hang-probe").unlink()
    call(name)


def test_probe_has_its_own_limit_and_remembers_failure(home, monkeypatch):
    monkeypatch.setattr(cli_providers, "PROBE_SECONDS", 1)
    (home / "hang-probe").touch()
    error = failure("claude")
    assert error.kind == "unavailable"
    assert "in time" in str(error)
    assert_gone(home)
    probes = (home / "probes").read_text()
    started = time.monotonic()
    assert failure("claude").kind == "unavailable"
    assert time.monotonic() - started < 0.5
    assert (home / "probes").read_text() == probes
    (home / "hang-probe").unlink()
    monkeypatch.setattr(cli_providers, "PROBE_FAILURE_SECONDS", 0)
    cli_providers._probes.clear()
    (home / "fail-probe").touch()
    assert failure("claude").kind == "unavailable"
    (home / "fail-probe").unlink()
    call("claude")  # forgotten once the time is up


def test_detect_probes_in_parallel(home, monkeypatch):
    monkeypatch.setattr(cli_providers, "PROBE_SECONDS", 2)
    (home / "hang-probe").touch()
    started = time.monotonic()
    found = registry.detect()
    assert time.monotonic() - started < 4.5
    assert not any(found[name]["available"] for name in ADAPTERS)
    assert leftovers(home) == []


@every_cli
def test_nothing_is_left_after_a_timeout(home, name):
    call(name)
    failure(name, "hang", seconds=1)
    assert leftovers(home) == []


@pytest.mark.parametrize("closing", [False, True])
def test_kill_all_children(home, closing):
    call("codex")
    result = []

    def work():
        with pytest.raises(ProviderError) as error:
            call("codex", "grandchild-hang")
        result.append(error.value.kind)

    thread = threading.Thread(target=work)
    (home / "pid").unlink(missing_ok=True)
    thread.start()
    while not (home / "pid").exists() or not (home / "pid").read_text():
        time.sleep(0.02)
    assert cli_providers.kill_all_children(closing=closing) == 1
    assert_gone(home)
    thread.join(5)
    assert result == ["cancelled"]
    assert leftovers(home) == []
    assert cli_providers.kill_all_children() == 0
    if closing:
        assert failure("codex").kind == "cancelled"
    else:
        call("codex")


def test_kill_all_children_removes_files_itself(home):
    """The process may exit without the interrupted call ever getting to clean up."""
    with cli_providers._scratch() as directory:
        assert directory.exists()
        cli_providers.kill_all_children()
        assert not directory.exists()


def test_interpreter_exit_kills_children(home):
    script = f"""
import threading, time
from pathlib import Path
from reasoning_tribunal.cli_providers import CodexCLIProvider
from reasoning_tribunal.contracts import ParticipantSpec, Request
def work():
    # The exit handler kills the CLI and this call raises. An uncaught error in a daemon
    # thread is printed during interpreter shutdown, which can abort the interpreter.
    try:
        CodexCLIProvider().complete(
            ParticipantSpec(id="p", provider="codex_cli", model="hang"),
            Request("r", "s", "u", {{}}), deadline=time.monotonic() + 60, cancel=threading.Event())
    except Exception:
        pass
threading.Thread(target=work, daemon=True).start()
pid = Path({str(home)!r}) / "pid"
while not pid.exists() or not pid.read_text():
    time.sleep(0.02)
"""
    env = os.environ | {"TMPDIR": str(home / "scratch")}
    subprocess.run([sys.executable, "-c", script], env=env, timeout=30, check=True)
    assert_gone(home)
    assert leftovers(home) == []


def test_drain_after_exit(tmp_path):
    """Output just after the CLI exits is kept; a process sitting on the pipe is not awaited."""
    late = f"{shlex.quote(sys.executable)} -c 'import time; time.sleep(0.15); print(2)'"
    started = time.monotonic()
    code, out, _ = cli_providers.run_process(
        ["/bin/sh", "-c", f"echo 1; ({late}; sleep 30) &"],
        "",
        cwd=tmp_path,
        env=dict(os.environ),
        deadline=started + 20,
        cancel=threading.Event(),
    )
    assert (code, out.split()) == (0, ["1", "2"])
    assert time.monotonic() - started < 2.5


@pytest.mark.skipif(os.environ.get("TRIBUNAL_LIVE") != "1", reason="uses real CLIs and accounts")
@pytest.mark.parametrize(("name", "model"), [("claude", "haiku"), ("codex", None)])
def test_live(name, model):
    """Every role schema is accepted by the real CLI, in one small synthetic call."""
    definitions, properties = {}, {}
    for role, contract in ROLE_SCHEMAS.items():
        schema = contract.model_json_schema()
        definitions |= schema.pop("$defs", {})
        properties[role] = schema
    schema = {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
        "$defs": definitions,
    }
    spec = ParticipantSpec(id="p", provider=ADAPTERS[name][0], model=model, effort="low")
    request = Request(
        "test",
        "Reply with JSON only.",
        "Synthetic schema test. The input is: 'The red bicycle was sold for 40 euros.' Return the "
        "smallest object that satisfies the schema: one item where a list needs one, otherwise "
        "empty lists. Quotes must be verbatim.",
        schema,
    )
    result = provider_for(spec).complete(
        spec, request, deadline=time.monotonic() + 240, cancel=threading.Event()
    )
    # Acceptance of the schema only. Rules a JSON Schema cannot state are the engine's to check.
    assert set(json.loads(result.text)) == set(ROLE_SCHEMAS)
