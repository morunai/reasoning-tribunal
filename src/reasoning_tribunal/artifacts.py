"""Run folders on disk: written once, read-only, hashed, and read back with suspicion."""

import os
import stat
from pathlib import Path

from .evidence import TribunalError, canonical, digest, structured

MANIFEST = "manifest.json"
MANIFEST_KEYS = frozenset(
    "schema_version run_id version python started_at code_fingerprint status failure simulated "
    "failures dropped finished_at wall_seconds artifacts".split()
)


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
