"""Background run manager, with the engine replaced by a stub."""

import errno
import json
import shutil
import subprocess
import sys
import threading
import time
import types
import uuid

import pytest

from reasoning_tribunal.contracts import Case, Document, ParticipantSpec, Settings
from reasoning_tribunal.evidence import TribunalError
from reasoning_tribunal.jobs import JobManager, choose_participants, describe_error

CASE = Case(question="Is the synthetic bridge safe?")


def settings(provider="mock"):
    a, b = (ParticipantSpec(id=i, provider=provider) for i in ("a", "b"))
    return Settings(participants=[a, b], synthesizer=a, auditor=a)


def read_status(folder):
    return json.loads((folder / "status.json").read_text())


@pytest.fixture(autouse=True)
def engine(monkeypatch):
    monkeypatch.delenv("REASONING_TRIBUNAL_DEPTH", raising=False)
    stub = types.ModuleType("reasoning_tribunal.protocol")
    stub.new_run_id = lambda: "run-" + uuid.uuid4().hex
    stub.read_status = read_status
    stub.load_result = lambda folder: {}
    monkeypatch.setitem(sys.modules, "reasoning_tribunal.protocol", stub)
    return stub


def write(store, run_id, **status):
    folder = store / run_id
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "status.json").write_text(json.dumps({"stage": "assess", **status}))
    return folder


class Runner:
    """Writes a running folder, then blocks until released or cancelled."""

    def __init__(self, error=None):
        self.release = threading.Event()
        self.error = error

    def __call__(self, case, settings, store, *, run_id, cancel):
        write(store, run_id, status="running")
        while not self.release.wait(0.01):
            if cancel.is_set():
                write(store, run_id, status="failed")
                raise TribunalError("Cancelled")
        if self.error:
            raise self.error
        write(store, run_id, status="complete", stage="close")


def manager(tmp_path, runner, **kwargs):
    return JobManager(tmp_path, frozenset({"mock"}), runner=runner, **kwargs)


def test_start_wait_and_finish(tmp_path):
    runner = Runner()
    jobs = manager(tmp_path, runner)
    run_id = jobs.start(CASE, settings())
    before = time.monotonic()
    assert jobs.wait(run_id, 0.1)["status"] == "running"
    assert time.monotonic() - before >= 0.1
    threading.Timer(0.05, runner.release.set).start()
    before = time.monotonic()
    done = jobs.wait(run_id, 30)
    assert time.monotonic() - before < 5  # returns when it ends, not at the timeout
    assert (done["status"], done["stage"], done["run_id"]) == ("complete", "close", run_id)
    # A manager that never owned the run reads the same thing from the folder.
    assert manager(tmp_path, runner).status(run_id)["status"] == "complete"
    assert [r["run_id"] for r in jobs.recent(5)] == [run_id]


def test_cancel(tmp_path):
    jobs = manager(tmp_path, Runner())
    run_id = jobs.start(CASE, settings())
    assert jobs.cancel(run_id)["cancel_requested"]
    status = jobs.wait(run_id, 10)
    assert status["status"] == "failed"
    assert status["error"] == {"type": "TribunalError", "message": "Cancelled"}


def test_concurrency_limit_is_an_error_and_frees_up(tmp_path):
    runner = Runner()
    jobs = manager(tmp_path, runner, max_concurrent=1)
    first = jobs.start(CASE, settings())
    with pytest.raises(TribunalError, match="already in progress"):
        jobs.start(CASE, settings())
    runner.release.set()
    jobs.wait(first, 10)
    assert jobs.wait(jobs.start(CASE, settings()), 10)["status"] == "complete"


def test_simultaneous_starts_respect_the_limit(tmp_path, engine):
    new_run_id = engine.new_run_id

    def slowly():
        time.sleep(0.05)  # between counting the live runs and adding one
        return new_run_id()

    engine.new_run_id = slowly
    jobs = manager(tmp_path, Runner(), max_concurrent=1)
    outcomes = []

    def start():
        try:
            outcomes.append(jobs.start(CASE, settings()))
        except TribunalError:
            outcomes.append(None)

    threads = [threading.Thread(target=start) for _ in range(6)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    jobs.shutdown(10)
    assert len(outcomes) == 6 and outcomes.count(None) == 5


def test_a_failing_cleanup_still_ends_the_run(tmp_path, monkeypatch):
    escaped = []
    monkeypatch.setattr(threading, "excepthook", escaped.append)
    runner = Runner()
    jobs = manager(tmp_path, runner, max_concurrent=1)
    run_id = jobs.start(CASE, settings())
    alive = tmp_path / ".alive"
    alive.chmod(0o500)
    try:
        runner.release.set()
        assert jobs.wait(run_id, 5)["status"] == "complete"
    finally:
        alive.chmod(0o700)
    assert not escaped  # expected trouble, not a traceback

    def broken(*_args):
        raise RuntimeError("anything at all")

    monkeypatch.setattr(jobs, "_unmark", broken)
    run_id = jobs.start(CASE, settings())  # the slot was given back
    assert jobs.wait(run_id, 5)["status"] == "complete"


def test_no_run_is_started_from_inside_a_participant(tmp_path, monkeypatch):
    monkeypatch.setenv("REASONING_TRIBUNAL_DEPTH", "1")
    with pytest.raises(TribunalError, match="may not start another"):
        manager(tmp_path, Runner()).start(CASE, settings())


def test_store_is_private_and_unusable_ones_are_named(tmp_path):
    runner = Runner()
    runner.release.set()
    store = tmp_path / "new" / "store"
    jobs = manager(store, runner)
    jobs.wait(jobs.start(CASE, settings()), 10)
    assert store.stat().st_mode & 0o777 == 0o700

    (tmp_path / "file").write_text("")
    (tmp_path / "dangling").symlink_to(tmp_path / "nowhere")
    (tmp_path / "locked").mkdir(mode=0o500)
    for name in ("file", "dangling", "locked"):
        jobs = manager(tmp_path / name, runner)
        with pytest.raises(TribunalError, match=f"run store .*{name} is not a usable, writable"):
            jobs.start(CASE, settings())
    for name in ("file", "dangling"):
        with pytest.raises(TribunalError, match="run store"):
            manager(tmp_path / name, runner).recent()


@pytest.mark.parametrize("error", [RuntimeError("the private text"), SystemExit("private text")])
def test_unexpected_exception_is_recorded_without_its_message(tmp_path, error):
    runner = Runner(error)
    runner.release.set()
    jobs = manager(tmp_path, runner)
    run_id = jobs.start(CASE, settings())
    status = jobs.wait(run_id, 10)
    # The folder still says "running"; the thread's fate wins.
    assert status["status"] == "failed"
    assert status["error"]["type"] == type(error).__name__
    assert "private" not in json.dumps(status)


def test_finished_run_without_its_folder(tmp_path):
    runner = Runner()
    runner.release.set()
    jobs = manager(tmp_path, runner)
    run_id = jobs.start(CASE, settings())
    jobs.wait(run_id, 10)
    shutil.rmtree(tmp_path / run_id)
    with pytest.raises(TribunalError, match="deleted"):
        jobs.status(run_id)


def test_failure_before_the_folder_exists(tmp_path):
    def runner(*_args, **_kwargs):
        raise TribunalError("Input too large")

    jobs = manager(tmp_path, runner)
    status = jobs.wait(jobs.start(CASE, settings()), 10)
    assert (status["status"], status["error"]["message"]) == ("failed", "Input too large")


def test_failure_is_still_explained_after_a_restart(tmp_path):
    run_id = "run-" + "3" * 32
    write(tmp_path, run_id, status="failed", failure={"kind": "timeout", "message": "Too slow"})
    assert manager(tmp_path, Runner()).status(run_id)["error"]["message"] == "Too slow"


def test_ownerless_running_folder_is_interrupted(tmp_path):
    run_id = "run-" + "0" * 32
    write(tmp_path, run_id, status="running")
    jobs = manager(tmp_path, Runner())
    assert jobs.status(run_id)["status"] == "interrupted"
    assert jobs.cancel(run_id)["status"] == "interrupted"
    assert jobs.recent(1)[0]["status"] == "interrupted"


def test_run_alive_in_another_process_is_not_called_interrupted(tmp_path):
    run_id = "run-" + "1" * 32
    write(tmp_path, run_id, status="running")
    code = (
        "import sys, pathlib; from reasoning_tribunal.jobs import JobManager\n"
        "m = JobManager(pathlib.Path(sys.argv[1]), frozenset())\n"
        "h = m._mark_alive(sys.argv[2]); print('held', flush=True); sys.stdin.read()"
    )
    owner = subprocess.Popen(
        [sys.executable, "-c", code, str(tmp_path), run_id],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
    )
    jobs = manager(tmp_path, Runner())
    try:
        assert owner.stdout.readline() == b"held\n"
        assert jobs.status(run_id)["status"] == "running"
        with pytest.raises(TribunalError, match="another process"):
            jobs.cancel(run_id)
    finally:
        owner.kill()  # without any cleanup, as in a crash
        owner.communicate()
    assert jobs.status(run_id)["status"] == "interrupted"


@pytest.mark.parametrize(
    "bad", ["", "../etc", "run-" + "A" * 32, "run-" + "a" * 32 + "\n", "/run-" + "a" * 32]
)
def test_only_well_formed_ids_reach_the_filesystem(tmp_path, bad):
    jobs = manager(tmp_path, Runner())
    for call in (jobs.status, jobs.cancel, lambda i: jobs.wait(i, 0)):
        with pytest.raises(TribunalError, match="32 lowercase hexadecimal"):
            call(bad)


def test_unknown_id_and_symlinked_folder(tmp_path):
    jobs = manager(tmp_path / "store", Runner())
    run_id = "run-" + "2" * 32
    with pytest.raises(TribunalError, match="No run"):
        jobs.status(run_id)
    assert jobs.recent() == []
    target = write(tmp_path, "elsewhere", status="complete")
    jobs.store.mkdir()
    (jobs.store / run_id).symlink_to(target)
    with pytest.raises(TribunalError, match="No run"):
        jobs.status(run_id)
    assert jobs.recent() == []


def test_provider_outside_the_allowed_set_never_starts(tmp_path):
    jobs = manager(tmp_path, Runner())
    with pytest.raises(TribunalError, match="not allowed here: codex"):
        jobs.start(CASE, settings("codex_cli"))
    assert not list(tmp_path.iterdir())


def test_shutdown_cancels_live_runs(tmp_path):
    jobs = manager(tmp_path, Runner())
    run_id = jobs.start(CASE, settings())
    jobs.shutdown(10)
    assert jobs.status(run_id)["status"] == "failed"


def test_describe_error_names_the_field_not_the_text():
    for make in (
        lambda: Case(question="", context="private text"),
        lambda: Case(question="q", mode="private text"),
        lambda: Document(name="private text!", text="private text"),
        lambda: Case.model_validate({"question": "q", "private text": 1}),
    ):
        with pytest.raises(ValueError) as caught:
            make()
        assert "private" not in describe_error(caught.value)
    assert "name" in describe_error(caught_name())
    error = PermissionError(errno.EACCES, "private text", "/private/text")
    assert describe_error(error) == "A file could not be used: Permission denied"
    with pytest.raises(TribunalError) as caught:
        choose_participants(["mock", "private text"], frozenset({"mock"}))
    assert describe_error(caught.value) == "Participant 2 is not a known provider; use: mock"


def caught_name():
    try:
        Document(name="bad name", text="x")
    except ValueError as exc:
        return exc


def test_a_long_listing_marks_what_it_did_not_check(tmp_path, engine, monkeypatch):
    monkeypatch.setattr("reasoning_tribunal.jobs.LISTING_SECONDS", 0.05)
    engine.load_result = lambda folder: time.sleep(0.1) or {}
    for digit in "678":
        write(tmp_path, "run-" + digit * 32, status="complete")
    rows = manager(tmp_path, Runner()).recent()
    assert [r["verification"] for r in rows] == ["verified", "not checked", "not checked"]
    assert "May be degraded" in rows[1]["note"]


def test_listing_shows_what_a_complete_run_lost(tmp_path, engine):
    good, bad = ("run-" + digit * 32 for digit in "45")
    for run_id in (good, bad):
        write(tmp_path, run_id, status="complete")
    failure = {"participant": "b", "stage": "assess", "message": "Too slow", "call": "003"}

    def load_result(folder):  # verifies, by default
        if folder.name == bad:
            raise TribunalError("Artifact hash mismatch")
        calls = [{"spec": {"id": "a"}, "outcome": "accepted", "reported_model": None}]
        return {"degraded": True, "failures": [failure], "calls": calls}

    engine.load_result = load_result
    rows = {row["run_id"]: row for row in manager(tmp_path, Runner()).recent()}
    assert rows[good]["verification"] == "verified" and rows[good]["degraded"] is True
    assert rows[good]["unconfirmed_models"] == ["a"]
    assert rows[good]["lost"] == [{"participant": "b", "stage": "assess", "message": "Too slow"}]
    assert rows[bad]["verification"] == "failed" and "degraded" not in rows[bad]
