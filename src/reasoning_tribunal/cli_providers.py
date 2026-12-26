"""Locally installed agent CLIs as stateless participants, using their existing login.

Each call runs the CLI once in a new empty directory, in its own process group, with a
minimal environment, and with every tool, extension and memory source the CLI lets us
switch off switched off. Flags are used only when the installed CLI's own --help lists
them; a missing one makes the CLI `unavailable`.

Claude Code and Codex were exercised for real while this was written. The Gemini adapter
follows the published gemini-cli documentation and has NEVER been run against the real
CLI, only against a fake one.

Known limits, which user documentation should state:

- Stopping a call kills the CLI's process group. A descendant that starts its own session
  (setsid) escapes that; the call still returns, but such a process is left running.
- If this Python process is killed with SIGKILL, or with a signal nobody handles, nothing is
  left to stop a CLI child that is still running. Call kill_all_children() on every orderly
  shutdown.
- Proxy variables are passed to the children deliberately, because the CLIs may need them to
  reach the network. HTTPS_PROXY can contain credentials.
- With a subscription login, Claude Code itself adds the account's email address and today's
  date to every request. No supported switch leaves the address out.
- Codex never states which model answered, only (sometimes) that it rerouted. For Codex the
  record therefore holds the requested model and no reported one.
"""

import atexit
import contextlib
import json
import os
import re
import selectors
import shutil
import signal
import stat
import subprocess
import tempfile
import threading
import time
import tomllib
from dataclasses import dataclass
from pathlib import Path

from .contracts import Completion, ParticipantSpec, ProviderError, Request
from .providers import remaining, require_model, safe_model, same_model, token_usage

MAX_CAPTURE_BYTES = 4_000_000
PROBE_SECONDS = 5  # for everything we ask one CLI about itself
PROBE_FAILURE_SECONDS = 30  # how long a failed probe is remembered
MAX_CONFIG_BYTES = 1_000_000
KILL_GRACE_SECONDS = 0.5
# How long to keep reading after the CLI itself has exited, in case something it started
# still holds the pipes.
DRAIN_SECONDS = 0.5

# Everything else is withheld: API keys, and variables tying the child to a parent agent
# session. HOME, USER and the *_HOME/_DIR variables are how the CLIs find their own login;
# the proxy and certificate variables are how they reach the network where those are needed.
ENV_ALLOWLIST = frozenset(
    "PATH HOME USER LOGNAME LANG LC_ALL LC_CTYPE TZ TMPDIR "
    "CLAUDE_CONFIG_DIR CODEX_HOME GEMINI_CLI_HOME GOOGLE_CLOUD_PROJECT XDG_CONFIG_HOME "
    "HTTPS_PROXY HTTP_PROXY NO_PROXY https_proxy http_proxy no_proxy "
    "SSL_CERT_FILE SSL_CERT_DIR NODE_EXTRA_CA_CERTS".split()
)


def child_env() -> dict[str, str]:
    env = {name: os.environ[name] for name in ENV_ALLOWLIST if name in os.environ}
    # This project's MCP server refuses to start a run when it sees this.
    env["REASONING_TRIBUNAL_DEPTH"] = "1"
    return env


# ---------------------------------------------------------------- processes


def _signal_group(process, signum):
    # EPERM is what macOS answers for a group that only has zombies left.
    with contextlib.suppress(ProcessLookupError, PermissionError):
        os.killpg(process.pid, signum)


_lock = threading.Lock()
_children: set[subprocess.Popen] = set()
_directories: set[tempfile.TemporaryDirectory] = set()
_stopped: set[subprocess.Popen] = set()  # killed from outside the call that owns them
_closing = False


@contextlib.contextmanager
def _scratch():
    directory = tempfile.TemporaryDirectory(prefix="tribunal-", ignore_cleanup_errors=True)
    with _lock:
        _directories.add(directory)
    try:
        yield Path(directory.name).resolve()
    finally:
        with _lock:
            _directories.discard(directory)
        directory.cleanup()


def kill_all_children(*, closing: bool = False) -> int:
    """Kill every CLI process this module is running, with its group, and remove its files.

    For shutdown paths; safe from any thread and safe to call twice. The interrupted calls
    raise ProviderError("cancelled"). With `closing`, no new CLI process can be started
    afterwards, so that a retry cannot outlive the shutdown. Returns how many were running.
    """
    global _closing
    with _lock:
        _closing = _closing or closing
        children, directories = list(_children), list(_directories)
        _stopped.update(children)
    for process in children:
        _signal_group(process, signal.SIGTERM)
    limit = time.monotonic() + KILL_GRACE_SECONDS
    for process in children:
        with contextlib.suppress(subprocess.TimeoutExpired):
            process.wait(max(0, limit - time.monotonic()))
    for process in children:
        _signal_group(process, signal.SIGKILL)
    for directory in directories:
        directory.cleanup()
    return len(children)


atexit.register(kill_all_children, closing=True)


def _stop_group(process):
    _signal_group(process, signal.SIGTERM)
    with contextlib.suppress(subprocess.TimeoutExpired):
        process.wait(KILL_GRACE_SECONDS)
    # Unconditional: the leader may be gone while something it started is not.
    _signal_group(process, signal.SIGKILL)
    with contextlib.suppress(subprocess.TimeoutExpired):
        process.wait(KILL_GRACE_SECONDS)


def run_process(argv, text, *, cwd, env, deadline, cancel) -> tuple[int, str, str]:
    """Run to completion, feeding `text` on stdin. Never waits past `deadline`."""
    remaining(deadline, cancel)
    try:
        with _lock:
            if _closing:
                raise ProviderError("cancelled", "The program is shutting down")
            process = subprocess.Popen(
                argv,
                cwd=cwd,
                env=env,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                bufsize=0,
                start_new_session=True,
            )
            _children.add(process)
    except ProviderError:
        raise
    except (OSError, ValueError):
        raise ProviderError("unavailable", "The CLI could not be started") from None
    pending = memoryview(text.encode("utf-8", "replace"))
    captured = {process.stdout: bytearray(), process.stderr: bytearray()}
    selector = selectors.DefaultSelector()
    try:
        for stream in (process.stdin, *captured):
            os.set_blocking(stream.fileno(), False)
        for stream in captured:
            selector.register(stream, selectors.EVENT_READ)
        if pending:
            selector.register(process.stdin, selectors.EVENT_WRITE)
        else:
            process.stdin.close()
        exited_at = None
        while True:
            wait = min(0.05, remaining(deadline, cancel))
            if selector.get_map():
                events = selector.select(wait)
            else:
                events = []
                with contextlib.suppress(subprocess.TimeoutExpired):
                    process.wait(wait)
            for key, _ in events:
                stream = key.fileobj
                if stream is process.stdin:
                    try:
                        pending = pending[os.write(stream.fileno(), pending[:65536]) :]
                    except BlockingIOError:
                        continue
                    except OSError:  # the child stopped reading; its exit status tells why
                        pending = pending[:0]
                    if not pending:
                        selector.unregister(stream)
                        with contextlib.suppress(OSError):
                            stream.close()
                    continue
                try:
                    chunk = os.read(stream.fileno(), 65536)
                except BlockingIOError:
                    continue
                if not chunk:
                    selector.unregister(stream)
                    continue
                captured[stream].extend(chunk)
                if sum(map(len, captured.values())) > MAX_CAPTURE_BYTES:
                    raise ProviderError("envelope", "The CLI produced more output than allowed")
            if process.poll() is not None:
                exited_at = exited_at or time.monotonic()
                still_open = [s for s in captured if s in selector.get_map()]
                if not still_open or time.monotonic() - exited_at > DRAIN_SECONDS:
                    break
        if process in _stopped:
            raise ProviderError("cancelled", "The call was stopped by a shutdown")
        out, err = (bytes(captured[s]).decode("utf-8", "replace") for s in captured)
        return process.returncode, out, err
    finally:
        _stop_group(process)
        with _lock:
            _children.discard(process)
            _stopped.discard(process)
        selector.close()
        for stream in (process.stdin, process.stdout, process.stderr):
            with contextlib.suppress(OSError):
                stream.close()


# ---------------------------------------------------------------- probing


@dataclass(frozen=True)
class Probe:
    path: str
    version: str | None
    flags: frozenset[str]
    features: tuple[str, ...]  # Codex feature names this build knows and has not removed


# An option definition: at most eight leading spaces, then the flag followed by the end of the
# line, a value, an alias or the column gap before its description. A wrapped description or a
# sentence that happens to start with a flag's name is none of these.
_NAME = r"--[A-Za-z][\w-]*"
_OPTION = re.compile(
    rf"^ {{0,8}}(?:-\w, )?({_NAME}(?:, {_NAME})*)(?=[ \t]*$| {{2,}}\S| ?[<\[=]|, -)", re.MULTILINE
)

_probes: dict[tuple, Probe | tuple[float, str]] = {}  # or: when to ask again, and why it failed


def _ask(argv, deadline, cancel) -> str:
    with _scratch() as cwd:
        code, out, err = run_process(
            argv, "", cwd=cwd, env=child_env(), deadline=deadline, cancel=cancel
        )
    if code:
        raise ProviderError("unavailable", "did not answer a help or version request")
    return out + "\n" + err


def _run_probe(path, help_args, feature_args, deadline, cancel) -> Probe:
    text = _ask([path, *help_args], deadline, cancel)
    flags = frozenset(f for m in _OPTION.finditer(text) for f in m.group(1).split(", "))
    version = re.search(r"\d+\.\d+[\w.+-]*", _ask([path, "--version"], deadline, cancel))
    features = ()
    if feature_args:
        rows = [line.split() for line in _ask([path, *feature_args], deadline, cancel).split("\n")]
        features = tuple(r[0] for r in rows if len(r) >= 3 and "removed" not in r[1:-1])
    return Probe(path, version and version.group()[:40], flags, features)


def _probe(path, help_args, feature_args, deadline, cancel) -> Probe:
    """Ask a CLI what it is, once per process; a failure is remembered only for a moment.

    The caller's own deadline and cancellation are reported as such and never remembered.
    """
    try:
        # Keyed on the file's age too: these CLIs update themselves under a running server.
        key = (path, os.stat(path).st_mtime_ns, help_args, feature_args)
    except OSError:
        raise ProviderError("unavailable", "could not be inspected") from None
    known = _probes.get(key)
    if isinstance(known, Probe):
        return known
    if known and time.monotonic() < known[0]:
        raise ProviderError("unavailable", known[1])
    remaining(deadline, cancel)
    limit = time.monotonic() + PROBE_SECONDS
    try:
        _probes[key] = probe = _run_probe(
            path, help_args, feature_args, min(limit, deadline), cancel
        )
        return probe
    except ProviderError as exc:
        if exc.kind == "cancelled" or (exc.kind == "timeout" and deadline <= limit):
            raise
        why = "did not answer in time" if exc.kind == "timeout" else str(exc)
        _probes[key] = (time.monotonic() + PROBE_FAILURE_SECONDS, why)
        raise ProviderError("unavailable", why) from None


# ---------------------------------------------------------------- shared adapter


def _events(name: str, out: str) -> list[dict]:
    """Parse strict JSON Lines: every line that is not blank is one object with a "type".

    Anything else fails the call, since a skipped line could be the one that shows a tool being
    used. The real Claude Code and Codex print nothing else on stdout: no byte order mark, no
    log lines. Only "\\n" ends a line; JSON strings may contain U+2028 and other characters
    that str.splitlines() would also split on.
    """
    found = []
    for line in out.split("\n"):
        if not line.strip(" \t\r"):
            continue
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            event = None
        if not isinstance(event, dict) or not isinstance(event.get("type"), str):
            raise ProviderError("envelope", f"{name} output could not be read")
        found.append(event)
    return found


# How events are judged. The few that the real CLIs emit for a plain answer are checked field by
# field in read(). Events of any other type are not rejected for being unknown, because a CLI
# update that adds a harmless notice must not break every run; instead their structure is
# scanned for the marks of a tool or a model change. Only names (types, keys) count as marks of a
# tool, never prose, so text that merely talks about tools does not trip it. The cost of this
# choice: a new kind of tool event whose names contain none of these words would pass.
_NAMING_KEYS = frozenset({"type", "subtype", "kind", "event", "event_type", "name", "method"})
_TOOL_WORDS = frozenset(
    "exec execute execution command shell bash terminal patch tool tools toolcall mcp function "
    "browser computer websearch webfetch".split()
)
_TOOL_PHRASES = ("web_search", "web_fetch", "file_change", "file_write", "file_read", "file_edit")
_TOOL_FIELDS = frozenset({"command", "cmd", "argv", "exit_code", "aggregated_output", "diff"})
_MODEL_CHANGE_NAMES = re.compile(r"rerout|model_(\w+_)?(fallback|change|switch|substitut)")
_MODEL_CHANGE_TEXT = re.compile(
    r"re-?rout(ed|ing)|\bmodel\b.{0,60}?\b(switched to|downgraded to|fell back|falling back)",
    re.IGNORECASE | re.DOTALL,
)


def _snake(name: str) -> str:
    name = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name)
    return re.sub(r"[^a-z0-9]+", "_", name.casefold())


def _names_a_tool(name: str) -> bool:
    name = _snake(name)
    return bool(_TOOL_WORDS & set(name.split("_"))) or any(p in name for p in _TOOL_PHRASES)


def _fields(value):
    """Every (key, value) pair at any depth; list items appear under their list's key."""
    stack = [(None, value)]
    while stack:
        key, value = stack.pop()
        yield key, value
        if isinstance(value, dict):
            stack.extend(value.items())
        elif isinstance(value, list):
            stack.extend((key, item) for item in value)


def _shows_tool(value) -> bool:
    for key, field in _fields(value):
        if key is None or field in (None, "", 0, [], {}):
            continue
        if key in _TOOL_FIELDS or (isinstance(field, dict | list) and _names_a_tool(key)):
            return True
        if key in _NAMING_KEYS and isinstance(field, str) and _names_a_tool(field):
            return True
    return False


def _shows_model_change(value) -> bool:
    for key, field in _fields(value):
        if isinstance(field, str) and _MODEL_CHANGE_TEXT.search(field):
            return True
        names = [key] if key and field not in (None, "", 0, [], {}) else []
        names += [field] if key in _NAMING_KEYS and isinstance(field, str) else []
        if any(_MODEL_CHANGE_NAMES.search(_snake(name)) for name in names):
            return True
    return False


def _dict(value) -> dict:
    return value if isinstance(value, dict) else {}


def _failure(name, message, code=None) -> ProviderError:
    """Classify a CLI's own error text without storing it: it can echo parts of the input."""
    text = message.casefold()
    if any(s in text for s in ("not logged in", "/login", "401 unauthorized", "log in again")):
        return ProviderError("auth", f"{name} is not logged in; log in with its own CLI first")
    if "incomplete response" in text or "max_output_tokens" in text:
        return ProviderError("refused", f"{name} returned an incomplete reply")
    if "invalid_json_schema" in text or "invalid schema" in text:
        return ProviderError("transport", f"{name} rejected the reply schema")
    if any(s in text for s in ("unknown configuration field", "unknown feature flag")):
        return ProviderError("unavailable", f"This {name} version lacks a required setting")
    if "usage limit" in text or "rate limit" in text or "429" in text:
        return ProviderError("transport", f"{name} reports a usage or rate limit")
    status = f" (exit status {code})" if code else ""
    return ProviderError(
        "transport", f"{name} failed{status}; details withheld", retryable=code is None or code > 0
    )


class CLIProvider:
    name: str  # shown to the user
    command: str
    help_args: tuple[str, ...] = ("--help",)
    feature_args: tuple[str, ...] = ()
    required: frozenset[str] = frozenset()

    def probe(self, deadline: float | None = None, cancel: threading.Event | None = None) -> Probe:
        path = shutil.which(self.command)
        if not path:
            raise ProviderError(
                "unavailable", f"{self.name} is not installed (no `{self.command}`)"
            )
        if deadline is None:
            deadline = float("inf")
        try:
            probe = _probe(
                os.path.abspath(path),
                self.help_args,
                self.feature_args,
                deadline,
                cancel or threading.Event(),
            )
        except ProviderError as exc:
            if exc.kind != "unavailable":
                raise
            raise ProviderError(
                "unavailable", f"{self.name} is installed but not usable: it {exc}"
            ) from None
        missing = sorted(self.required - probe.flags)
        if missing:
            raise ProviderError(
                "unavailable", f"This {self.name} version lacks: {', '.join(missing)}"
            )
        self.check(probe)
        return probe

    def check(self, probe: Probe):
        """Raise `unavailable` when this installation cannot be isolated."""

    def check_model(self, model: str | None):
        """Raise `unavailable` for a model name that cannot be passed on or verified."""
        if model and model.startswith("-"):
            raise ProviderError("unavailable", "A model name cannot start with a dash")

    def default_model(self) -> str | None:
        """The model the user configured, which isolation makes the CLI itself ignore."""
        return None

    def complete(
        self, spec: ParticipantSpec, request: Request, *, deadline: float, cancel: threading.Event
    ) -> Completion:
        started = time.monotonic()
        remaining(deadline, cancel)
        probe = self.probe(deadline, cancel)
        model = spec.model or self.default_model()
        self.check_model(model)
        with _scratch() as root:
            files, work = root / "io", root / "work"
            files.mkdir()
            work.mkdir()  # the child's directory: empty, and not where our files are
            argv, text, extra = self.build(probe, spec, model, request, files, work)
            code, out, err = run_process(
                argv, text, cwd=work, env=child_env() | extra, deadline=deadline, cancel=cancel
            )
        reply, reported, usage = self.read(code, out, err, model)
        if not isinstance(reply, str) or not reply.strip():
            raise ProviderError("envelope", f"{self.name} returned no reply text")
        return Completion(reply, safe_model(reported), usage, time.monotonic() - started)

    def build(self, probe, spec, model, request, files, work) -> tuple[list[str], str, dict]:
        raise NotImplementedError

    def read(self, code, out, err, model) -> tuple[str | None, str | None, dict | None]:
        raise NotImplementedError


def _read_file(path: Path) -> bytes | None:
    """A bounded regular file, or None when there is none. Anything else is an OSError."""
    try:
        # Non-blocking, so that opening a FIFO nobody writes to returns.
        handle = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
    except FileNotFoundError:
        return None
    with open(handle, "rb") as file:
        if not stat.S_ISREG(os.fstat(handle).st_mode):
            raise OSError("not a regular file")
        data = file.read(MAX_CONFIG_BYTES + 1)
    if len(data) > MAX_CONFIG_BYTES:
        raise OSError("too large")
    return data


def _read_config(name, path: Path, parse) -> dict:
    try:
        config = parse((_read_file(path) or b"").decode("utf-8"))
    except (OSError, ValueError, RecursionError):
        config = None
    if not isinstance(config, dict):
        raise ProviderError("unavailable", f"The {name} configuration cannot be read")
    return config


def _configured_model(name, config) -> str | None:
    model = config.get("model", "")
    if not isinstance(model, str):
        raise ProviderError("unavailable", f"The model in the {name} configuration is not a name")
    return model.strip() or None


def _enabled(value) -> bool:
    return str(value).strip().casefold() not in {"", "0", "false", "no", "off"}


def _custom_endpoint(value, default) -> bool:
    return bool(value) and str(value).strip().rstrip("/") not in {"", default}


# ---------------------------------------------------------------- Claude Code


class ClaudeCLIProvider(CLIProvider):
    name = "Claude Code"
    command = "claude"
    required = frozenset(
        "--print --output-format --verbose --system-prompt --json-schema --tools --restricted "
        "--strict-mcp-config --setting-sources --disable-slash-commands --safe-mode --model "
        "--no-session-persistence --permission-prompts --effort".split()
    )
    # Aliases name the latest model of a family; the CLI reports the full name.
    families = frozenset({"fable", "opus", "sonnet", "haiku"})
    # Not in --help. Checked against a local capture server on version 2.1.358: the first
    # removes the block naming the working directory, shell and OS, the second a placeholder
    # tool. A version that does not know them ignores them. What remains is today's date and,
    # with a subscription login, one line stating the account's email address: the CLI offers
    # no way to leave that out short of misstating the account, which we do not do.
    quiet = {"CLAUDE_CODE_DISABLE_ENVIRONMENT_INFO": "1", "CLAUDE_CODE_DISABLE_ATTACHMENTS": "1"}

    def _settings(self) -> dict:
        home = os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude"
        return _read_config(
            self.name, Path(home) / "settings.json", lambda text: json.loads(text or "{}")
        )

    def _environments(self, settings) -> list[dict]:
        """The process environment and the one the user's settings add to it."""
        extra = settings.get("env", {})
        if not isinstance(extra, dict):
            raise ProviderError("unavailable", "The Claude Code configuration cannot be read")
        return [dict(os.environ), extra]

    def default_model(self):
        settings = self._settings()
        chosen = {
            str(e["ANTHROPIC_MODEL"])
            for e in self._environments(settings)
            if e.get("ANTHROPIC_MODEL")
        }
        if len(chosen) > 1:
            raise ProviderError(
                "unavailable",
                "ANTHROPIC_MODEL differs between the environment and the Claude Code settings; "
                "name a model explicitly",
            )
        return chosen.pop() if chosen else _configured_model(self.name, settings)

    def check_model(self, model):
        super().check_model(model)
        if model and not self._alias(model) and not model.casefold().startswith("claude-"):
            # E.g. "opusplan", which stands for different models at different moments.
            raise ProviderError(
                "unavailable",
                "Claude Code reports full model names, so this one could not be verified; use "
                f"a full name (claude-...) or one of: {', '.join(sorted(self.families))}",
            )

    def _alias(self, model) -> str | None:
        name = model.casefold().split("[")[0]
        return name if name in self.families else None

    def check(self, probe):
        # Isolation drops these, which would silently send the input to a different place
        # than the one the user set up.
        settings = self._settings()
        custom = bool(settings.get("apiKeyHelper"))
        for env in self._environments(settings):
            custom |= _custom_endpoint(env.get("ANTHROPIC_BASE_URL"), "https://api.anthropic.com")
            custom |= any(k.startswith("CLAUDE_CODE_USE_") and _enabled(v) for k, v in env.items())
        if custom:
            raise ProviderError(
                "unavailable",
                "Claude Code is configured for a custom endpoint or key helper, "
                "which an isolated call cannot honour",
            )

    def build(self, probe, spec, model, request, files, work):
        argv = [probe.path, "--print"]
        # Event stream rather than a single result: it states which tools and MCP servers were
        # loaded and which model wrote each message, and read() checks all three.
        argv += ["--output-format", "stream-json", "--verbose"]
        argv += ["--system-prompt", request.system]
        argv += ["--json-schema", json.dumps(request.schema)]
        argv += ["--tools", ""]  # no built-in tools at all
        argv += ["--restricted", "--safe-mode", "--setting-sources", ""]
        argv += ["--strict-mcp-config", "--disable-slash-commands"]
        argv += ["--permission-prompts", "none", "--no-session-persistence"]
        if "--no-chrome" in probe.flags:
            argv.append("--no-chrome")
        if model:
            argv += ["--model", model]
        if spec.effort:
            argv += ["--effort", spec.effort]
        return argv, request.user, self.quiet

    def read(self, code, out, err, model):
        events = _events(self.name, out)
        result = next((e for e in reversed(events) if e.get("type") == "result"), None)
        if result is None:
            if code:
                raise _failure(self.name, err, code)
            raise ProviderError("envelope", "Claude Code output could not be read")
        if code or result.get("is_error") or result.get("subtype") != "success":
            if result.get("api_error") == "no_credential" or result.get("api_error_status") == 401:
                raise _failure(self.name, "not logged in")
            if result.get("api_error_status") == 404:
                raise ProviderError("unavailable", "Claude Code does not know this model")
            if result.get("subtype") == "error_max_structured_output_retries":
                raise ProviderError("refused", "Claude Code gave no reply matching the schema")
            raise _failure(self.name, str(result.get("result")), code)
        self._check_tools(events)
        if result.get("stop_reason") in {"refusal", "max_tokens"}:
            raise ProviderError("refused", "Claude Code output incomplete or refused")
        answered = self._check_models(events, result, model)
        usage = token_usage(
            result.get("usage"),
            [
                (n, n)
                for n in (
                    "input_tokens",
                    "cache_creation_input_tokens",
                    "cache_read_input_tokens",
                    "output_tokens",
                )
            ],
        )
        cost = result.get("total_cost_usd")
        if type(cost) in (int, float):
            usage = (usage or {}) | {"cost_usd": cost}
        reply = result.get("result")
        if not reply and result.get("structured_output") is not None:
            reply = json.dumps(result["structured_output"], ensure_ascii=False)
        return reply, answered, usage

    def _check_tools(self, events):
        # StructuredOutput is how --json-schema returns the reply; it does nothing else.
        allowed = "StructuredOutput"
        used = ProviderError("unavailable", "Claude Code used a tool; the reply was discarded")
        started = False
        replies = set()  # IDs of the StructuredOutput calls
        for event in events:
            kind = event["type"]
            content = _dict(event.get("message")).get("content")
            blocks = content if isinstance(content, list) else []
            if kind == "assistant":
                for block in blocks:
                    block = _dict(block)
                    if (block.get("type"), block.get("name")) == ("tool_use", allowed):
                        replies.add(str(block.get("id")))
                    elif _shows_tool(block):
                        raise used
            elif kind == "user":
                if any(str(_dict(b).get("tool_use_id")) not in replies for b in blocks):
                    raise used
            elif kind == "result":
                counts = _dict(_dict(event.get("usage")).get("server_tool_use"))
                if event.get("permission_denials") or any(counts.values()):
                    raise used
            else:
                init = kind == "system" and event.get("subtype") == "init"
                started |= init
                if init or "tools" in event or "mcp_servers" in event:
                    if event.get("tools") not in ([], [allowed]) or event.get("mcp_servers") != []:
                        raise ProviderError(
                            "unavailable", "Claude Code did not start without tools"
                        )
                if init:
                    continue  # the rest describes the installation, not what happened
                rest = {k: v for k, v in event.items() if k != "tools"}
                if _shows_model_change(rest):
                    raise ProviderError("model_mismatch", "Claude Code reports a model change")
                if _shows_tool(rest):
                    raise used
        if not started:
            raise ProviderError("envelope", "Claude Code output could not be read")

    def _check_models(self, events, result, model) -> str:
        """The one model that wrote every message, which must be the requested one."""
        named = []
        for event in events:
            if event.get("type") == "assistant":
                name = _dict(event.get("message")).get("model")
                if not isinstance(name, str) or not name:
                    raise ProviderError("envelope", "Claude Code did not say which model answered")
                named.append(name)
        # The bill may list helpers as well, but the author has to be on it.
        billed = _dict(result.get("modelUsage"))
        if not named or not billed:
            raise ProviderError("envelope", "Claude Code did not say which model answered")
        if len(set(named)) > 1:
            raise ProviderError("model_mismatch", "Claude Code changed models during the call")
        answered = named[0]
        if not any(same_model(answered, name) for name in billed):
            raise ProviderError("model_mismatch", "Claude Code names two different models")
        alias = self._alias(model) if model else None
        if not alias or alias not in answered.casefold().split("-"):
            require_model(model, answered)
        return answered


# ---------------------------------------------------------------- Codex


def _without_item_counts(schema, names=False):
    """Drop minItems and maxItems (but not a property that happens to be called that).

    Codex accepts every role schema as it is, but with these two keywords the constrained
    output now and then ran on without ending until the deadline (3 of 11 synthetic calls,
    padding arrays with whitespace in others; 0 of 10 without them). The prompt still states
    the full schema and the engine checks the reply against it.
    """
    if isinstance(schema, list):
        return [_without_item_counts(item) for item in schema]
    if not isinstance(schema, dict):
        return schema
    return {
        key: _without_item_counts(value, not names and key in {"properties", "$defs"})
        for key, value in schema.items()
        if names or key not in {"minItems", "maxItems"}
    }


class CodexCLIProvider(CLIProvider):
    """Codex has no "no tools" switch, so its tools are disabled feature by feature.

    What the resulting request really contains was checked by pointing the CLI at a local
    capture server: some inert orchestration tools stay listed (a JavaScript `exec` whose
    host is disabled, a model list), but nothing that can read, write, run or browse. The
    read-only sandbox stays on underneath, and read() rejects a call that used any tool.
    """

    name = "Codex"
    command = "codex"
    help_args = ("exec", "--help")
    feature_args = ("features", "list")
    required = frozenset(
        "--json --sandbox --cd --skip-git-repo-check --ephemeral --ignore-user-config "
        "--ignore-rules --output-schema --strict-config --config --disable --model".split()
    )
    # Without these switches the CLI cannot be isolated.
    must_disable = frozenset({"shell_tool", "apps", "plugins", "hooks"})
    # Switched off where the installed version has them.
    may_disable = frozenset(
        "unified_exec multi_agent goals image_generation browser_use computer_use in_app_browser "
        "view_image sleep_tool tool_suggest remote_plugin code_mode_host memories shell_snapshot "
        "skill_mcp_dependency_install workspace_dependencies daemon_auto_start".split()
    )
    # --strict-config makes Codex itself refuse any of these keys it does not know.
    settings = (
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
    )

    def _home(self) -> Path:
        return Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")

    def _config(self) -> dict:
        config = _read_config(self.name, self._home() / "config.toml", tomllib.loads)
        # A selected profile overrides the top level.
        profile = _dict(config.get("profiles")).get(str(config.get("profile")))
        return config | _dict(profile)

    def default_model(self):
        return _configured_model(self.name, self._config())

    def check(self, probe):
        missing = sorted(self.must_disable - set(probe.features))
        if missing:
            raise ProviderError(
                "unavailable", f"This Codex version cannot switch off: {', '.join(missing)}"
            )
        # Codex loads these even with --ignore-user-config, and no setting we found stops it.
        for name in ("AGENTS.md", "AGENTS.override.md"):
            try:
                content = _read_file(self._home() / name)
            except OSError:
                raise ProviderError(
                    "unavailable", f"Your global Codex {name} cannot be read, so it may apply"
                ) from None
            if content and content.strip():
                raise ProviderError(
                    "unavailable",
                    f"Codex would add your global {name} to every request; "
                    "it cannot act as an independent participant while that file has content",
                )
        config = self._config()
        if (
            config.get("model_provider", "openai") != "openai"
            or any(config.get(key) for key in ("openai_base_url", "chatgpt_base_url"))
            or _custom_endpoint(os.environ.get("OPENAI_BASE_URL"), "https://api.openai.com/v1")
        ):
            raise ProviderError(
                "unavailable",
                "Codex is configured for a custom endpoint, which an isolated call cannot honour",
            )

    def build(self, probe, spec, model, request, files, work):
        schema, system = files / "schema.json", files / "system.md"
        schema.write_text(json.dumps(_without_item_counts(request.schema)), encoding="utf-8")
        system.write_text(request.system, encoding="utf-8")
        argv = [probe.path, "exec", "--json", "--sandbox", "read-only", "--cd", str(work)]
        argv += ["--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules"]
        argv += ["--strict-config", "--output-schema", str(schema)]
        for feature in probe.features:
            if feature in self.must_disable | self.may_disable:
                argv += ["--disable", feature]
        for setting in self.settings:
            argv += ["--config", setting]
        # JSON strings are valid TOML strings. This replaces Codex's own base instructions.
        argv += ["--config", f"model_instructions_file={json.dumps(str(system))}"]
        if model:
            argv += ["--model", model]
        if spec.effort:
            argv += ["--config", f'model_reasoning_effort="{spec.effort}"']
        return [*argv, "-"], request.user, {}

    def read(self, code, out, err, model):
        events = _events(self.name, out)
        reply = usage = None
        completed = False
        for event in events:
            kind, item = event["type"], _dict(event.get("item"))
            if kind == "turn.failed":
                raise _failure(self.name, str(_dict(event.get("error")).get("message")), code)
            if kind == "turn.completed":
                completed = True
                usage = token_usage(
                    event.get("usage"),
                    [
                        ("input_tokens", "input_tokens"),
                        ("cache_read_input_tokens", "cached_input_tokens"),
                        ("output_tokens", "output_tokens"),
                        ("reasoning_output_tokens", "reasoning_output_tokens"),
                    ],
                )
            what = item.get("type")
            # Codex speaks about the model only when another one answered, today as an error
            # item reading "model rerouted: a -> b (reason)". When it says nothing, nothing is
            # reported: that a request named a model does not prove that it answered. What the
            # model itself wrote is no such notice.
            written = what in {"agent_message", "reasoning", "todo_list"}
            if _shows_model_change(
                {k: v for k, v in event.items() if not (written and k == "item")}
            ):
                raise ProviderError("model_mismatch", "Codex rerouted the request to another model")
            if _shows_tool(event):
                raise ProviderError("unavailable", "Codex used a tool; the reply was discarded")
            if not kind.startswith("item."):
                continue
            if what == "agent_message":
                if kind == "item.completed" and item.get("phase") != "commentary":
                    reply = item.get("text")
            elif what not in {"error", "reasoning", "todo_list"}:
                # Stricter than for events: an item is something the model did.
                raise ProviderError("unavailable", "Codex used a tool; the reply was discarded")
        if code:
            raise _failure(self.name, err, code)
        if not completed:
            raise ProviderError("envelope", "Codex output could not be read")
        return reply, None, usage


# ---------------------------------------------------------------- Gemini


class GeminiCLIProvider(CLIProvider):
    """Written from the gemini-cli documentation; never run against the real CLI."""

    name = "Gemini CLI"
    command = "gemini"
    required = frozenset(
        "--output-format --approval-mode --admin-policy --extensions --allowed-mcp-server-names "
        "--skip-trust --model".split()
    )
    no_match = "tribunal-none"

    def default_model(self):
        # Documented order: GEMINI_MODEL, which isolation withholds, then model.name.
        home = Path(os.environ.get("GEMINI_CLI_HOME") or Path.home())
        settings = _read_config(
            self.name, home / ".gemini" / "settings.json", lambda text: json.loads(text or "{}")
        )
        model = settings.get("model", {})
        if not isinstance(model, dict):
            raise ProviderError("unavailable", "The model in the Gemini CLI settings has no name")
        configured = _configured_model(self.name, {"model": model.get("name", "")})
        model = os.environ.get("GEMINI_MODEL", "").strip() or configured
        return None if model == "auto" else model  # "auto" lets the CLI choose, as None does

    def check_model(self, model):
        super().check_model(model)
        if model == "auto":
            raise ProviderError("unavailable", '"auto" cannot be verified; name a concrete model')

    def check(self, probe):
        if os.environ.get("GOOGLE_GEMINI_BASE_URL") or os.environ.get("GOOGLE_VERTEX_BASE_URL"):
            raise ProviderError(
                "unavailable",
                "Gemini CLI is configured for a custom endpoint, which an isolated call "
                "cannot honour",
            )

    def build(self, probe, spec, model, request, files, work):
        if spec.effort:
            raise ProviderError("unavailable", "Gemini CLI has no reasoning-effort option")
        # Documented: a global deny removes the tool from what the model sees.
        policy, settings = files / "deny.toml", files / "settings.json"
        policy.write_text('[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 999\n')
        # Documented: system settings override the user's. No flag covers hooks and GEMINI.md.
        overrides = {
            "hooksConfig": {"enabled": False},
            "context": {"fileName": [self.no_match], "includeDirectoryTree": False},
        }
        settings.write_text(json.dumps(overrides))
        argv = [probe.path, "--output-format", "json", "--approval-mode", "plan"]
        argv += ["--admin-policy", str(policy), "--extensions", "none"]
        argv += ["--allowed-mcp-server-names", self.no_match, "--skip-trust"]
        if model:
            argv += ["--model", model]
        # No system-prompt option: it goes into the prompt, clearly delimited. No schema option
        # either; the engine's system prompt already contains the schema.
        text = (
            f"<system_instructions>\n{request.system}\n</system_instructions>\n"
            f"<input>\n{request.user}\n</input>\n"
        )
        return argv, text, {"GEMINI_CLI_SYSTEM_SETTINGS_PATH": str(settings)}

    def read(self, code, out, err, model):
        try:
            result = json.loads(out)
        except (ValueError, RecursionError):
            result = None
        if code or _dict(result).get("error"):
            raise _failure(self.name, f"{err} {_dict(result).get('error')}", code)
        if not isinstance(result, dict):
            raise ProviderError("envelope", "Gemini CLI output could not be read")
        stats = _dict(result.get("stats"))
        if _dict(stats.get("tools")).get("totalCalls"):
            raise ProviderError("unavailable", "Gemini CLI used a tool; the reply was discarded")
        models = _dict(stats.get("models"))
        for name in models:
            # With several models on the bill there is no telling which one wrote the reply.
            if model and not same_model(model, name):
                require_model(model, name)
        usage = None
        if len(models) == 1:
            tokens = _dict(next(iter(models.values()))).get("tokens")
            usage = token_usage(
                tokens, [("input_tokens", "prompt"), ("output_tokens", "candidates")]
            )
        return result.get("response"), " + ".join(models) or None, usage
