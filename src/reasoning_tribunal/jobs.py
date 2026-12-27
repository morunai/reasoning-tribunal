"""Background runs: one daemon thread per run, observed and cancelled by run ID.

The run folder is the record; this module only knows which runs are alive right now.
"""

import contextlib
import errno
import os
import re
import signal
import sys
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from pydantic import ValidationError

from .contracts import REMOTE_PROVIDERS, RESERVED_IDS, Case, Settings
from .evidence import TribunalError

try:
    import fcntl
except ImportError:  # pragma: no cover - no advisory locks: other processes are not detected
    fcntl = None

RUN_ID = re.compile(r"run-[0-9a-f]{32}")
# The names people type, for provider names used by the contracts.
LISTING_SECONDS = 5  # spent on verifying runs for a list; the rest are marked
NOT_CHECKED = {
    "verification": "not checked",
    "note": "May be degraded or damaged; ask for the status of this run to find out",
}
MAX_BUDGET = 8_000_000  # the most Settings accepts
GUARD = "REASONING_TRIBUNAL_DEPTH"
KNOWN = ("claude", "codex", "gemini", "mock", "openai", "anthropic")
PUBLIC_NAMES = {"claude_cli": "claude", "codex_cli": "codex", "gemini_cli": "gemini"}


def public_name(provider: str) -> str:
    return PUBLIC_NAMES.get(provider, provider)


def specs(settings: Settings):
    return [*settings.participants, settings.synthesizer, settings.auditor]


def describe_error(exc: BaseException) -> str:
    """A message that never contains the caller's text.

    TribunalError messages are written by this project for users; every other exception
    may quote what it choked on.
    """
    if isinstance(exc, TribunalError):
        return str(exc)
    if isinstance(exc, OSError) and isinstance(exc.errno, int):
        return f"A file could not be used: {os.strerror(exc.errno)}"
    if isinstance(exc, ValidationError):
        parts = []
        # Everything but the location and the rule could repeat the rejected input. A
        # location can too, when an unexpected key is what was rejected.
        for error in exc.errors(include_url=False, include_context=False, include_input=False)[:5]:
            extra = error["type"] in {"extra_forbidden", "unexpected_keyword_argument"}
            loc = error["loc"][:-1] if extra else error["loc"]
            where = ".".join(
                str(p) if re.fullmatch(r"[A-Za-z0-9_]{1,40}", str(p)) else "?" for p in loc
            )
            what = "contains an unknown field" if extra else error["msg"]
            if error["type"].startswith(("union_tag", "json_")):  # these quote the input
                what = "is not valid"
            parts.append(f"{where}: {what}" if where else what)
        return "Invalid input. " + "; ".join(parts)
    return f"Unexpected {type(exc).__name__}; details withheld because they may contain input text"


# -------------------------------------------------- from what was typed to a request


def choose_participants(names: list[str] | None, allowed: frozenset[str]):
    """None means the default. An empty list is a mistake, never the default."""
    from .registry import participants_from_names

    if names is None:
        return participants_from_names(None, allowed)
    if not names:
        raise TribunalError(f"The participant list is empty; name some of: {listing(allowed)}")
    cleaned = []
    for position, entry in enumerate(names, 1):
        name, colon, model = entry.strip().partition(":")
        name = name.strip().lower()
        if name not in KNOWN:
            raise TribunalError(
                f"Participant {position} is not a known provider; use: {listing(allowed)}"
            )
        cleaned.append(name + colon + model)
    return participants_from_names(cleaned, allowed)


def listing(names) -> str:
    return ", ".join(name for name in KNOWN if name in names) or "none"


def build_case(**fields) -> Case:
    names = [doc.name.casefold() for doc in fields.get("documents", [])]
    if len(names) != len(set(names)) or RESERVED_IDS & set(names):
        raise TribunalError(
            "Document names must be unique (ignoring case) and none of these reserved names: "
            + ", ".join(sorted(RESERVED_IDS))
        )
    return Case(**fields)


def admit(case: Case, settings: Settings) -> dict:
    """The engine's checks that need no model, with a size error the caller can act on."""
    from .protocol import validate_case

    limit = settings.input_byte_budget
    texts = [case.question, case.context, *(doc.text for doc in case.documents)]
    size = sum(len(text.encode("utf-8", "replace")) for text in texts)
    if size <= limit:
        roomy = settings.model_copy(update={"input_byte_budget": MAX_BUDGET})
        facts = validate_case(case, roomy) | {"input_byte_budget": limit}
        size = max(size, facts.get("first_request_bytes", 0))
    if size > limit:
        raise TribunalError(
            f"The material is too long: {size:,} bytes, and one run takes {limit:,}. Nothing was "
            "sent. Leave out documents that do not bear on the question, pass only the relevant "
            "passages, or split the question into several runs"
        )
    return facts


# ------------------------------------------------------------------------- store


def run_folder(store: Path, run_id: str) -> Path:
    """The only way caller text becomes a path."""
    if not isinstance(run_id, str) or not RUN_ID.fullmatch(run_id):
        raise TribunalError("Run ID must be run- followed by 32 lowercase hexadecimal characters")
    return store / run_id


def existing_folder(store: Path, run_id: str) -> Path:
    folder = run_folder(store, run_id)
    if folder.is_symlink() or not folder.is_dir():
        raise TribunalError("No run with this ID in this store")
    return folder


def _run_inquiry(case, settings, store, *, run_id, cancel):
    from .protocol import run_inquiry

    return run_inquiry(case, settings, store, run_id=run_id, cancel=cancel)


def unusable(store: Path, exc: OSError) -> TribunalError:
    reason = os.strerror(exc.errno) if isinstance(exc.errno, int) else type(exc).__name__
    return TribunalError(
        f"The run store {store} is not a usable, writable directory ({reason}). "
        "Set another with --store or TRIBUNAL_HOME"
    )


# ---------------------------------------------------------------- what was completed


def unconfirmed(result: dict) -> list[str]:
    """Participants (synthesizer and auditor included) that answered as an unnamed model."""
    found = set()
    for call in result.get("calls") or []:
        if call.get("outcome") == "accepted" and not call.get("reported_model"):
            found.add((call.get("spec") or {}).get("id") or "unknown")
    return sorted(found)


def sent_to(calls: list[dict] | None) -> list[str]:
    """Providers off this machine that were handed a request, whatever came back.

    Conservative: a call that failed before anything left is counted too.
    """
    names = set()
    for call in calls or []:
        provider = call.get("provider") or (call.get("spec") or {}).get("provider")
        if provider in REMOTE_PROVIDERS:
            names.add(public_name(provider))
    return sorted(names)


def audit_state(result: dict) -> dict:
    """How the synthesis fared when another model compared it with the record.

    None: this record does not say, which is neither good nor bad news.
    """
    audit = result.get("audit") or {}
    standing = [o for o in audit.get("objections") or [] if o.get("standing")]
    return {
        "synthesis_status": result.get("synthesis_status"),
        "answer_contested": audit.get("answer_contested"),
        "standing_objections": {
            severity: sum(o.get("severity") == severity for o in standing)
            for severity in ("critical", "significant", "note")
        }
        if audit
        else None,
        "audit_independent": audit.get("independent"),
    }


def shortfalls(result: dict) -> dict:
    """What "complete" hides. Goes with that word wherever a run is shown."""
    keys = ("participant", "provider", "stage", "round", "effect", "kind", "message")
    return {
        "degraded": result.get("degraded"),
        "lost": [{k: f[k] for k in keys if k in f} for f in result.get("failures") or []],
        "unconfirmed_models": unconfirmed(result),
        # A name was reported, but not the requested one: an alias, or another model.
        "model_name_differences": result.get("model_notes") or [],
        **audit_state(result),
    }


# -------------------------------------------------------------------------- runs


STOP_SIGNALS = [getattr(signal, n) for n in ("SIGTERM", "SIGINT", "SIGHUP") if hasattr(signal, n)]


@contextlib.contextmanager
def signals_to(handler):
    """Route the signals that ask a process to stop; main thread only."""
    before = {number: signal.signal(number, handler) for number in STOP_SIGNALS}
    try:
        yield
    finally:
        for number, previous in before.items():
            signal.signal(number, previous)


def stop_children() -> None:
    """Kill every provider subprocess and let no new one start: only for a dying process.

    Includes those no run is waiting for, such as version probes.
    """
    module = sys.modules.get(f"{__package__}.cli_providers")  # not loaded: nothing to kill
    kill = getattr(module, "kill_all_children", None)
    if kill:
        with contextlib.suppress(Exception):
            kill(closing=True)


@dataclass
class Job:
    cancel: threading.Event = field(default_factory=threading.Event)
    done: threading.Event = field(default_factory=threading.Event)
    started: float = field(default_factory=time.monotonic)
    seconds: float | None = None
    # Cleared by success, so that no way of dying can look like it.
    error: dict | None = field(
        default_factory=lambda: {"type": "Unknown", "message": "The run stopped unexpectedly"}
    )


class JobManager:
    def __init__(
        self,
        store: Path,
        allowed: frozenset[str],
        max_concurrent: int = 2,
        runner: Callable = _run_inquiry,
    ):
        self.store = Path(store)
        self.allowed = frozenset(allowed)
        self.max_concurrent = max_concurrent
        self._runner = runner
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    # ------------------------------------------------------------ running

    def start(self, case: Case, settings: Settings) -> str:
        from .protocol import new_run_id

        # Participant CLIs are launched with this set.
        if GUARD in os.environ:
            raise TribunalError(
                "This was started from inside a tribunal participant. "
                "A participant may not start another tribunal"
            )
        # Name parsing already enforces this. Checked again on what will really be called,
        # because this is the boundary at which text may leave the machine.
        refused = {public_name(s.provider) for s in specs(settings)} - self.allowed
        if refused:
            raise TribunalError(f"Provider not allowed here: {', '.join(sorted(refused))}")
        with self._lock:
            active = sum(not job.done.is_set() for job in self._jobs.values())
            if active >= self.max_concurrent:
                raise TribunalError(
                    f"{active} runs are already in progress (limit {self.max_concurrent}). "
                    "Wait for one to finish or cancel it, then try again"
                )
            run_id = new_run_id()
            run_folder(self.store, run_id)
            job = Job()
            alive = self._mark_alive(run_id)
            self._jobs[run_id] = job
            thread = threading.Thread(
                target=self._work, args=(run_id, job, alive, case, settings), name=run_id
            )
            thread.daemon = True
            try:
                thread.start()
            except BaseException:
                job.cancel.set()
                if thread.ident is None:  # it never ran and will not clean up after itself
                    del self._jobs[run_id]
                    self._unmark(run_id, alive)
                raise
        return run_id

    def _work(self, run_id, job, alive, case, settings):
        # Nothing may prevent `done`: the job would hold a slot and look alive for ever.
        try:
            try:
                self._runner(case, settings, self.store, run_id=run_id, cancel=job.cancel)
                job.error = None
            except BaseException as exc:
                job.error = {"type": type(exc).__name__, "message": describe_error(exc)}
            finally:
                job.seconds = time.monotonic() - job.started
                self._unmark(run_id, alive)
        finally:
            job.done.set()

    # Two servers (one per host agent) normally share the default store. An advisory lock,
    # released by the OS however its owner dies, tells a run that is alive in another
    # process from one that was abandoned.

    def _alive_path(self, run_id):
        return self.store / ".alive" / run_id

    def _mark_alive(self, run_id):
        path = self._alive_path(run_id)
        try:
            # Input is stored here in the clear: owner only.
            self.store.mkdir(mode=0o700, parents=True, exist_ok=True)
            if not os.access(self.store, os.W_OK | os.X_OK):
                raise PermissionError(errno.EACCES, "")
            path.parent.mkdir(mode=0o700, exist_ok=True)
            handle = os.open(path, os.O_CREAT | os.O_RDWR, 0o600)
        except OSError as exc:
            raise unusable(self.store, exc) from None
        with contextlib.suppress(OSError):  # no locks here: only cross-process display suffers
            if fcntl:
                fcntl.flock(handle, fcntl.LOCK_EX)
        return handle

    def _unmark(self, run_id, handle):
        with contextlib.suppress(OSError):
            os.close(handle)
        with contextlib.suppress(OSError):
            self._alive_path(run_id).unlink()

    def _alive_elsewhere(self, run_id) -> bool:
        if not fcntl:  # pragma: no cover
            return False
        try:
            handle = os.open(self._alive_path(run_id), os.O_RDWR)
        except OSError:
            return False
        try:
            fcntl.flock(handle, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except BlockingIOError:
            return True
        except OSError:
            return False
        finally:
            os.close(handle)
        return False

    # ----------------------------------------------------------- observing

    def status(self, run_id: str) -> dict:
        """`status` is one of running, complete, failed, interrupted."""
        from .protocol import read_status

        folder = run_folder(self.store, run_id)
        job = self._jobs.get(run_id)
        if job is None:
            existing_folder(self.store, run_id)
            record = read_status(folder)
            if record.get("status") == "running":
                if self._alive_elsewhere(run_id):
                    return {
                        **record,
                        "run_id": run_id,
                        "note": "This run belongs to another process on this machine",
                    }
                record = read_status(folder)  # it may have finished between the two looks
            if record.get("status") == "running":
                record = {
                    **record,
                    "status": "interrupted",
                    "note": "The process running this stopped before it finished. "
                    "It will never finish; start a new run",
                }
            elif record.get("status") == "failed":
                record = {**record, "error": record.get("failure")}
            return {**record, "run_id": run_id}

        # Taken before reading the folder, so that a run is never called finished while its
        # thread can still fail.
        done = job.done.is_set()
        try:
            record = read_status(folder) if folder.is_dir() else {}
        except Exception:  # half-created folder: the thread's own state still holds
            record = {}
        record = {"stage": "starting", **record, "run_id": run_id}
        if job.cancel.is_set():
            record["cancel_requested"] = True
        if not done:
            record["status"] = "running"
        elif job.error:
            record |= {"status": "failed", "error": job.error}
        elif not folder.is_dir():
            raise TribunalError("This run finished, but its folder has since been deleted")
        else:
            record["status"] = "complete"
        elapsed = job.seconds if job.seconds is not None else time.monotonic() - job.started
        record["elapsed_seconds"] = round(elapsed, 1)
        return record

    def ended(self, run_id: str) -> bool:
        """Cheap enough to poll. Says nothing about how it ended, or whether it existed."""
        run_folder(self.store, run_id)
        job = self._jobs.get(run_id)
        return job.done.is_set() if job else not self._alive_elsewhere(run_id)

    def wait(self, run_id: str, seconds: float) -> dict:
        """Status as soon as the run ends, or after `seconds`. Blocks its thread."""
        run_folder(self.store, run_id)
        job = self._jobs.get(run_id)
        if job is not None:
            job.done.wait(max(0, seconds))
        else:
            deadline = time.monotonic() + seconds
            while not self.ended(run_id) and (left := deadline - time.monotonic()) > 0:
                time.sleep(min(left, 0.2))
        return self.status(run_id)

    def cancel(self, run_id: str) -> dict:
        run_folder(self.store, run_id)
        job = self._jobs.get(run_id)
        if job is None:
            status = self.status(run_id)
            if status["status"] == "running":
                raise TribunalError(
                    "This run belongs to another process and can only be cancelled there"
                )
            return status
        if not job.done.is_set():
            job.cancel.set()
        return self.status(run_id)

    def recent(self, limit: int = 10) -> list[dict]:
        """Newest first. An unreadable folder is listed as such, not hidden."""
        found = []
        try:
            entries = list(self.store.iterdir())
        except OSError as exc:
            if not isinstance(exc, FileNotFoundError) or self.store.is_symlink():
                raise unusable(self.store, exc) from None
            entries = []  # nothing has been run yet
        for path in entries:
            try:
                if RUN_ID.fullmatch(path.name) and path.is_dir() and not path.is_symlink():
                    found.append((path.stat().st_mtime, path.name))
            except OSError:
                continue
        rows, began = [], time.monotonic()
        for modified, run_id in sorted(found, reverse=True)[:limit]:
            try:
                status = self.status(run_id)
                row = {k: status[k] for k in ("status", "stage") if k in status}
                if row.get("status") == "complete":
                    # Replaying a run with a long input takes about a second.
                    late = time.monotonic() - began > LISTING_SECONDS
                    row |= NOT_CHECKED if late else self.checked(run_id)
            except Exception as exc:
                row = {"status": "unreadable", "error": describe_error(exc)}
            when = datetime.fromtimestamp(modified, UTC).isoformat(timespec="seconds")
            rows.append({"run_id": run_id, **row, "last_activity": when})
        return rows

    def checked(self, run_id: str) -> dict:
        from .protocol import load_result

        try:
            result = load_result(existing_folder(self.store, run_id))
        except TribunalError as exc:
            return {"verification": "failed", "error": str(exc)}
        return {"verification": "verified"} | shortfalls(result)

    def shutdown(self, seconds: float, *, exiting: bool = False) -> None:
        """Cancel everything and give the runs `seconds` to seal their records.

        Takes no lock of this object: it is called from a signal handler.
        """
        jobs = list(self._jobs.values())
        for job in jobs:
            job.cancel.set()
        if exiting:
            stop_children()
        deadline = time.monotonic() + seconds
        for job in jobs:
            job.done.wait(max(0, deadline - time.monotonic()))
