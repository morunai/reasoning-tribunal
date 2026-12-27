"""Progress of a run, read from the files it has written so far."""

import datetime
import re
import time
from pathlib import Path

from .artifacts import PROGRESS, load, manifest_of, require_run

_CALL_FILE = re.compile(
    r"(?P<name>\d+-(?P<role>[a-z]+)-(?P<pid>[a-z0-9_]+)(?:-r(?P<round>\d+))?)"
    r"(?:-a(?P<attempt>\d+))?\.(?P<part>request|meta)\.json"
)


def read_status(folder: Path) -> dict:
    """Progress of a run, readable from another thread or process while it is going on."""
    require_run(folder)

    def peek(path: Path) -> dict:
        try:
            value = load(path)
        except (OSError, ValueError):
            return {}  # not there yet, or half written
        return value if isinstance(value, dict) else {}

    manifest = manifest_of(folder)
    started = peek(folder / "run.json")
    settings = peek(folder / "settings.json")
    specs = [
        *settings.get("participants", []),
        settings.get("synthesizer"),
        settings.get("auditor"),
    ]
    providers = {spec["id"]: spec["provider"] for spec in reversed(specs) if spec}
    # While a stage runs its calls are only listed in the progress file, without their content.
    calls = {
        call["name"]: {**call, "provider": providers.get(call["participant"])}
        for call in peek(folder / PROGRESS).get("calls", [])
    }
    on_disk = {}
    for path in sorted((folder / "calls").glob("*.json")):
        if not (match := _CALL_FILE.fullmatch(path.name)):
            continue
        call = on_disk.setdefault(
            match["name"],
            {
                "name": match["name"],
                "role": match["role"],
                "participant": match["pid"],
                "provider": providers.get(match["pid"]),
                "round": int(match["round"]) if match["round"] else None,
                "attempts": 0,
                "state": "running",
                "last_problem": None,
            },
        )
        attempt = int(match["attempt"] or 1)
        call["attempts"] = max(call["attempts"], attempt)
        meta = peek(path) if match["part"] == "meta" else {}
        if meta:
            if problem := meta["validation_error"] or (meta["failure"] or {}).get("message"):
                call["last_problem"] = problem
            if meta["next"] is None:
                call["state"] = "accepted" if meta["outcome"] == "accepted" else "failed"
    calls = dict(sorted((calls | on_disk).items()))
    events = [e for p in sorted((folder / "events").glob("*.json")) if (e := peek(p))]
    status = manifest["status"] if manifest else "running"
    if manifest:
        elapsed, idle = float(manifest["wall_seconds"]), None
        for call in calls.values():
            if call["state"] == "running":
                call["state"] = "stopped"
    else:
        elapsed, idle = None, None
        if started:
            begun = datetime.datetime.fromisoformat(started["started_at"])
            elapsed = (datetime.datetime.now(datetime.UTC) - begun).total_seconds()
            elapsed = round(max(elapsed, 0), 3)
        newest = max(
            (
                p.stat().st_mtime
                for p in [folder, folder / "calls", folder / "events"]
                if p.exists()
            ),
        )
        idle = round(max(time.time() - newest, 0), 3)
    current = events[-1] if events else {}
    if current.get("status") == "failed" and "during" in current:
        stage = current["during"]
    else:
        stage = current.get("stage", "freeze")
    return {
        "run_id": folder.name,
        "status": status,
        "stage": stage,
        "round": current.get("round"),
        "started_at": started.get("started_at"),
        "elapsed_seconds": elapsed,
        # A run whose process died looks "running" for ever; this tells the two apart.
        "idle_seconds": idle,
        "calls": list(calls.values()),
        "failures": [
            {k: call[k] for k in ("name", "role", "participant", "provider", "round")}
            | {"message": call["last_problem"]}
            for call in calls.values()
            if call["state"] == "failed"
        ],
        "failure": manifest["failure"] if manifest else None,
    }
