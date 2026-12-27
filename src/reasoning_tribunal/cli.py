"""Command line. Text leaves this machine only with --allow-remote (or a server that allows it)."""

import contextlib
import json
import re
import sys
from pathlib import Path
from typing import Annotated, Literal

import typer

from .contracts import Document, Mode
from .evidence import TribunalError, read_bounded
from .jobs import (
    KNOWN,
    JobManager,
    admit,
    build_case,
    choose_participants,
    describe_error,
    existing_folder,
    public_name,
    signals_to,
    specs,
)
from .mcp_server import DEFAULT_ALLOWED, DEPTH_ROUNDS, inspect_run, parse_providers

app = typer.Typer(
    no_args_is_help=True,
    help="Reasoning Tribunal: independent models examine a question, attack each other's "
    "reasoning, and say what survives.",
)
NAMES = "Comma-separated: claude, codex, gemini, mock, or name:model. "
INSTALLED = "with --allow-remote, every installed CLI (claude, codex, gemini) takes part"
AskParticipants = Annotated[
    str | None,
    typer.Option(help=f"{NAMES}If omitted: {INSTALLED}; without it, nothing runs."),
]
RunParticipants = Annotated[
    str | None,
    typer.Option(help=f"{NAMES}If omitted: the offline mock; {INSTALLED}."),
]
Store = Annotated[
    Path | None,
    typer.Option(
        help="Run folder store. Default: $TRIBUNAL_HOME/runs or ~/.reasoning-tribunal/runs."
    ),
]
ModeOption = Annotated[Mode, typer.Option(help="Emphasis of the examination.")]
Depth = Annotated[
    Literal["quick", "standard", "deep"], typer.Option(help="0, 1 or 2 review rounds.")
]
Rounds = Annotated[int | None, typer.Option(help="Exact review rounds (0-3); overrides --depth.")]
AllowRemote = Annotated[
    bool,
    typer.Option(
        "--allow-remote", help="Permit sending the text to the participating model providers."
    ),
]


def emit(value, err=False):
    typer.echo(json.dumps(value, ensure_ascii=False), err=err)


def guard(action):
    try:
        return action()
    except typer.Exit:
        raise
    except Exception as exc:
        event = {"level": "error", "event": "command_failed", "message": describe_error(exc)}
        if not isinstance(exc, TribunalError):
            event["type"] = type(exc).__name__
        emit(event, err=True)
    raise typer.Exit(1)


def store_path(store):
    if store is None:
        from .protocol import default_store

        store = default_store()
    return store.expanduser().absolute()


def configure(participants, allow_remote, depth, rounds):
    from .registry import default_settings

    allowed = frozenset(KNOWN if allow_remote else {"mock"})
    names = None
    if participants is not None:  # an empty value is an unset shell variable, not a default
        names = [n.strip() for n in participants.split(",") if n.strip()]
        if not names:
            raise TribunalError("--participants is empty; name some, or leave the option out")
    if not allow_remote:
        if names is None:
            raise TribunalError(
                "No participants. Add --allow-remote to send this text to the installed model CLIs "
                "(choose them with --participants claude,codex), or --participants mock for an "
                "offline dry run with scripted answers"
            )
        kinds = {name.split(":")[0].strip().lower() for name in names}
        if kinds & set(KNOWN) - {"mock"}:
            raise TribunalError(
                "These participants send the text to a model provider. "
                "Add --allow-remote to permit that"
            )
    chosen = choose_participants(names, allowed)
    return allowed, default_settings(
        chosen, rounds=DEPTH_ROUNDS[depth] if rounds is None else rounds
    )


def execute(case, allowed, settings, store):
    admit(case, settings)
    manager = JobManager(store, allowed)
    caught = []
    with signals_to(lambda number, _frame: caught.append(number)):
        try:
            run_id = manager.start(case, settings)
            used = sorted({public_name(spec.provider) for spec in specs(settings)})
            started = {"level": "info", "event": "run_started", "run_id": run_id}
            emit(started | {"providers": used}, err=True)
            while not caught and manager.wait(run_id, 0.2)["status"] == "running":
                pass
        finally:
            # Participants run in process groups of their own and would outlive this process.
            manager.shutdown(10, exiting=bool(caught))
    status = manager.status(run_id)
    if caught and status["status"] != "complete":
        message = f"Cancelled; partial record kept as {run_id}"
        with contextlib.suppress(OSError):  # the terminal may be gone
            emit({"level": "error", "event": "cancelled", "message": message}, err=True)
        raise typer.Exit(128 + caught[0])
    if status["status"] != "complete":
        raise TribunalError(f"{run_id} failed: {status['error']['message']}")
    checked = manager.checked(run_id)
    if checked["verification"] != "verified":
        raise TribunalError(f"{run_id} failed verification: {checked['error']}")
    done = {"status": "complete", "run_id": run_id, "report": str(store / run_id / "report.md")}
    emit(done | checked)


def text_of(path):
    try:
        return read_bounded(path).decode("utf-8")
    except UnicodeDecodeError:
        raise TribunalError("Input files must be UTF-8 text") from None


def document(path):
    # File names are free-form, document names are not.
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", path.name).lstrip("._-")[:64] or "document"
    return Document(name=name, text=text_of(path))


@app.command()
def ask(
    question: str,
    context: Annotated[str | None, typer.Option(help="Background, as text.")] = None,
    context_file: Annotated[Path | None, typer.Option(help="Background, from a file.")] = None,
    doc: Annotated[list[Path] | None, typer.Option(help="A document; repeatable.")] = None,
    participants: AskParticipants = None,
    mode: ModeOption = "auto",
    depth: Depth = "standard",
    rounds: Rounds = None,
    store: Store = None,
    allow_remote: AllowRemote = False,
):
    """Examine a question in plain language. Runs in the foreground."""

    def action():
        if context is not None and context_file is not None:
            raise TribunalError("Use either --context or --context-file, not both")
        allowed, settings = configure(participants, allow_remote, depth, rounds)
        background = text_of(context_file) if context_file else context or ""
        case = build_case(
            question=question,
            context=background,
            documents=[document(path) for path in doc or []],
            mode=mode,
        )
        execute(case, allowed, settings, store_path(store))

    guard(action)


@app.command()
def run(
    packet: Path,
    participants: RunParticipants = None,
    mode: Annotated[Mode | None, typer.Option(help="Override the packet's mode.")] = None,
    depth: Depth = "standard",
    rounds: Rounds = None,
    store: Store = None,
    allow_remote: AllowRemote = False,
):
    """Examine an evidence packet directory. Offline with scripted participants by default."""

    def action():
        from .packet import load_case

        names = "mock" if participants is None and not allow_remote else participants
        allowed, settings = configure(names, allow_remote, depth, rounds)
        case = load_case(packet)
        if mode is not None:
            case = case.model_copy(update={"mode": mode})
        execute(case, allowed, settings, store_path(store))

    guard(action)


@app.command()
def validate(packet: Path):
    """Check an evidence packet, its quotes and its arithmetic. No model calls."""

    def action():
        from .packet import load_case

        _, settings = configure("mock", False, "standard", None)
        emit(admit(load_case(packet), settings))

    guard(action)


@app.command()
def verify(run_id: str, store: Store = None):
    """Replay a stored run and compare. Never calls a model."""

    def action():
        from .protocol import verify_run

        emit(verify_run(existing_folder(store_path(store), run_id)))

    guard(action)


@app.command()
def report(run_id: str, store: Store = None, as_json: bool = False):
    """Verify a run, then print its report."""

    def action():
        from .protocol import verify_run

        folder = existing_folder(store_path(store), run_id)
        if verify_run(folder)["status"] != "verified":
            raise TribunalError("Failed runs have no report; see tribunal status")
        name = "result.json" if as_json else "report.md"
        sys.stdout.write((folder / name).read_text(encoding="utf-8"))

    guard(action)


@app.command()
def status(run_id: Annotated[str | None, typer.Argument()] = None, store: Store = None):
    """Progress of one run, or a list of recent runs."""

    def action():
        manager = JobManager(store_path(store), frozenset())
        emit(inspect_run(manager, run_id) if run_id else {"recent_runs": manager.recent(20)})

    guard(action)


@app.command()
def providers():
    """Which model CLIs are installed."""

    def action():
        from .registry import detect

        emit(detect())

    guard(action)


@app.command()
def mcp(
    providers: Annotated[
        str, typer.Option(help="Providers this server may ever send text to.")
    ] = ",".join(sorted(DEFAULT_ALLOWED)),
    store: Store = None,
):
    """Serve the MCP tools on stdio, for Claude Code, Codex and other agents."""

    def action():
        from .mcp_server import serve

        allowed = parse_providers(providers)
        serve(store_path(store), allowed)

    guard(action)


# --- benchmark harness: begin ---
from .benchmark import app as benchmark_app  # noqa: E402

app.add_typer(benchmark_app, name="benchmark")
# --- benchmark harness: end ---


if __name__ == "__main__":
    app()
