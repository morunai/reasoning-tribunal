"""Run folders on disk: written once, read-only, hashed, and read back with suspicion."""

import datetime
import os
import re
import stat
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .contracts import SCHEMA_VERSION
from .evidence import TribunalError, canonical, digest, structured

MANIFEST = "manifest.json"
PROGRESS = "progress.json"  # rewritten while a run goes on, removed when it ends
RUN_ID = re.compile(r"run-[0-9a-f]{32}")
# Written last, and only by a run that completed.
CLOSING = ("synthesis.json", "trace.json", "result.json", "report.md")
Digest = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
Words = Annotated[str, Field(min_length=1)]


class _Shape(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class RunInfo(_Shape):
    """run.json: written before anything else."""

    schema_version: Literal[SCHEMA_VERSION]
    run_id: Annotated[str, Field(pattern=f"^{RUN_ID.pattern}$")]
    version: Words
    python: Words
    started_at: str
    code_fingerprint: dict[str, Digest] = Field(min_length=1)


class Failure(_Shape):
    kind: Words
    message: Words
    stage: Words


class Loss(Failure):
    round: int | None
    participant: Words
    provider: Words
    call: Words
    effect: Words


class Manifest(RunInfo):
    status: Literal["complete", "failed"]
    failure: Failure | None
    simulated: bool
    failures: list[Loss]
    dropped: list[str]
    finished_at: str
    wall_seconds: float = Field(ge=0, allow_inf_nan=False)
    artifacts: dict[str, Digest]

    @model_validator(mode="after")
    def coherent(self):
        moments = [datetime.datetime.fromisoformat(t) for t in (self.started_at, self.finished_at)]
        if any(moment.tzinfo is None for moment in moments) or moments[1] < moments[0]:
            raise ValueError("Timestamps need a zone, and a run cannot finish before it starts")
        if (self.status == "failed") != (self.failure is not None):
            raise ValueError("A failure is recorded for, and only for, a failed run")
        return self


def moment(value) -> datetime.datetime:
    """A timestamp with a zone, or a ValueError."""
    parsed = datetime.datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        raise ValueError("A timestamp needs a zone")
    return parsed


def checked_manifest(folder: Path) -> dict:
    """The manifest and run.json, in exactly their shapes and in agreement with each other."""
    try:
        Manifest.model_validate_json(read(folder / MANIFEST))
        started = RunInfo.model_validate_json(read(folder / "run.json"))
    except OSError as exc:
        raise TribunalError("The run has no manifest or no run.json") from exc
    except ValidationError as exc:
        error = exc.errors()[0]
        unknown = error["type"] == "extra_forbidden"  # then the name is not ours to repeat
        where = "unknown key" if unknown else str((error["loc"] or ("contents",))[0])
        raise TribunalError(f"{exc.title}: the audit metadata is malformed ({where})") from None
    manifest = load(folder / MANIFEST)  # unlike the shapes above, this rejects duplicate keys
    load(folder / "run.json")
    if any(manifest[key] != value for key, value in started.model_dump().items()):
        raise TribunalError("The manifest does not match run.json")
    if manifest["run_id"] != folder.resolve().name:
        raise TribunalError("The manifest names a different run than its folder")
    lost = [f["participant"] for f in manifest["failures"] if f["stage"] == "assess"]
    if manifest["dropped"] != lost:
        raise TribunalError("The manifest does not match its own list of failures")
    return manifest


def code_fingerprint() -> dict:
    return {p.name: digest(p.read_bytes()) for p in sorted(Path(__file__).parent.glob("*.py"))}


def encode(value) -> bytes:
    return (canonical(value) + "\n").encode()


def read(path: Path) -> bytes:
    # Opening a FIFO would block for ever, and a link could point anywhere.
    if not stat.S_ISREG(path.lstat().st_mode):
        raise TribunalError(f"{path.name} is not a regular file")
    return path.read_bytes()


def load(path: Path):
    return structured(read(path).decode("utf-8"), ".json")


def private_dir(path: Path):
    if not path.exists():
        private_dir(path.parent)
        path.mkdir(mode=0o700, exist_ok=True)


def write_new(path: Path, data: bytes):
    private_dir(path.parent)
    handle = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(handle, "wb") as stream:
        stream.write(data)
    os.chmod(path, 0o400)


def inventory(folder: Path) -> dict:
    files = {}
    for path in sorted(folder.rglob("*")):
        mode = path.lstat().st_mode
        if stat.S_ISDIR(mode):
            continue
        if not stat.S_ISREG(mode):
            raise TribunalError("Symlink or special file in run artifacts")
        if path != folder / MANIFEST:
            files[path.relative_to(folder).as_posix()] = digest(path.read_bytes())
    return files


def manifest_of(folder: Path) -> dict | None:
    """The manifest, or None while the run has not written a complete one."""
    try:
        value = load(folder / MANIFEST)
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) and "status" in value else None


def require_run(folder: Path):
    if folder.is_symlink() or not folder.is_dir():
        raise TribunalError("No such run: expected a regular directory")


def replace_file(path: Path, data: bytes):
    """For the progress file only: readers see the old or the new content, never half of it."""
    draft = path.with_name(path.name + ".tmp")
    draft.write_bytes(data)
    os.replace(draft, path)
