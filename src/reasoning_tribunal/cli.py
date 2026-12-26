"""Typed CLI. No environment loading, account discovery, telemetry or implicit network."""

import json
import re
import sys
from pathlib import Path
from typing import Annotated

import typer
from pydantic import ValidationError

from .engine import prepare, run, verify
from .evidence import TribunalError, read_bounded, structured
from .models import RunConfig, default_config

app = typer.Typer(
    no_args_is_help=True, help="Reasoning Tribunal: evidence integrity over model agreement."
)
Runs = Annotated[
    Path, typer.Option(help="Local artifact store, never sent as a filesystem path to models.")
]


def load_config(path):
    return (
        RunConfig.model_validate(structured(read_bounded(path).decode(), path.suffix))
        if path
        else default_config()
    )


def guard(action):
    try:
        return action()
    except TribunalError as exc:
        typer.echo(
            json.dumps({"level": "error", "event": "command_failed", "message": str(exc)}), err=True
        )
    except (OSError, ValueError, TypeError, KeyError, RecursionError, ValidationError) as exc:
        # Validation errors can contain entire inputs: expose the class, not their values.
        typer.echo(
            json.dumps(
                {
                    "level": "error",
                    "event": "command_failed",
                    "type": type(exc).__name__,
                    "message": "Invalid input or inaccessible artifact; inspect input locally.",
                }
            ),
            err=True,
        )
    raise typer.Exit(1)


def run_folder(runs, run_id):
    if not re.fullmatch(r"run-[0-9a-f]{32}", run_id):
        raise TribunalError("Run ID must be run- followed by 32 hexadecimal characters")
    return runs / run_id


@app.command()
def validate(packet: Path, config: Path | None = None):
    """Validate evidence, locators, arithmetic and initial context admission without model calls."""

    def action():
        evidence, _, _, calculations, _ = prepare(packet, load_config(config))
        typer.echo(
            json.dumps(
                {
                    "status": "valid",
                    "synthetic": evidence.synthetic,
                    "evidence_count": len(evidence.evidence),
                    "calculation_count": len(calculations),
                }
            )
        )

    guard(action)


@app.command("run")
def run_command(
    packet: Path,
    config: Path | None = None,
    runs: Runs = Path(".tribunal/runs"),
    online: bool = False,
):
    """Run all phases. Default is a deterministic mock; --online explicitly permits network."""

    def action():
        folder = run(packet, runs, load_config(config), online=online)
        typer.echo(
            json.dumps(
                {"status": "complete", "run_id": folder.name, "report": str(folder / "report.md")}
            )
        )

    guard(action)


@app.command()
def report(run_id: str, runs: Runs = Path(".tribunal/runs"), as_json: bool = False):
    """Verify retained artifacts before displaying the existing report (no new inference)."""

    def action():
        folder = run_folder(runs, run_id)
        result = verify(folder)
        if result["status"] != "verified":
            raise TribunalError("Failed runs have no final report")
        sys.stdout.write((folder / ("report.json" if as_json else "report.md")).read_text())

    guard(action)


@app.command("verify")
def verify_command(run_id: str, runs: Runs = Path(".tribunal/runs")):
    """Replay local provenance, calculations, requests and rendering; never call models."""
    guard(lambda: typer.echo(json.dumps(verify(run_folder(runs, run_id)))))
