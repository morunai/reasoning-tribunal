"""The staged protocol: freeze, ledger, blind assessment, seal, review, rebuttal, synthesis.

One driver (`_Inquiry`) runs the stages against a port. The live port calls providers and
writes artifacts once. The replay port feeds the same driver the stored replies and compares
every artifact it derives with the stored bytes, so verification re-runs the protocol itself.
"""

import copy
import datetime
import json
import os
import platform
import re
import threading
import time
import unicodedata
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from itertools import count
from pathlib import Path

from . import __version__, prompts, validation
from .artifacts import (
    MANIFEST_KEYS,
    code_fingerprint,
    encode,
    inventory,
    load,
    manifest_of,
    private_dir,
    read,
    require_run,
    write_new,
)
from .calculations import calculate
from .contracts import (
    REMOTE_PROVIDERS,
    ROLE_SCHEMAS,
    SCHEMA_VERSION,
    Case,
    ParticipantSpec,
    Provider,
    ProviderError,
    Request,
    Settings,
)
from .evidence import TribunalError, canonical, digest, excerpt_numbers
from .quoting import Sources
from .report import render
from .result import build, changes
from .status import read_status  # noqa: F401 - part of the public API here
from .validation import Record, Rejected, known_emails, redacted

MAX_REPLY_BYTES = 2_000_000
# How long a provider may take to clean up after its deadline before it is abandoned.
GRACE_SECONDS = 2.0
RUN_ID = re.compile(r"run-[0-9a-f]{32}")


class InquiryError(TribunalError):
    """A run failed. The folder stays on disk; `kind` is recorded in its manifest."""

    def __init__(self, kind: str, message: str):
        super().__init__(message)
        self.kind = kind


# ---------------------------------------------------------------- small helpers


def new_run_id() -> str:
    return "run-" + uuid.uuid4().hex


def default_store() -> Path:
    home = os.environ.get("TRIBUNAL_HOME")
    return (Path(home).expanduser() if home else Path.home() / ".reasoning-tribunal") / "runs"


def _clean(value, limit: int) -> str:
    text = str(value)[:limit].encode("utf-8", "replace").decode()
    return "".join(char if unicodedata.category(char)[0] != "C" else " " for char in text)


def _plain_number(value) -> bool:
    return type(value) in {int, float} and abs(value) < 10**15  # false for NaN and infinity


def _clean_usage(usage) -> dict | None:
    """Keep plain numbers only; a provider's usage block is not ours to trust."""
    if not isinstance(usage, dict):
        return None
    kept = {_clean(key, 60): value for key, value in usage.items() if _plain_number(value)}
    return kept or None


# ---------------------------------------------------------------- ports


@dataclass(frozen=True)
class _Reply:
    text: str | None
    failure: dict | None  # {"kind", "message", "retryable"}
    facts: dict  # what only the live call can know: model, usage, timing


class _Live:
    replaying = False

    def __init__(self, folder: Path, settings: Settings, providers, cancel: threading.Event):
        self.folder, self.settings, self.providers = folder, settings, providers
        self.cancel = cancel
        self.deadline = time.monotonic() + settings.run_deadline_seconds

    def put(self, name: str, data: bytes):
        write_new(self.folder / name, data)

    def stopped(self) -> InquiryError | None:
        if self.cancel.is_set():
            return InquiryError("cancelled", "The run was cancelled")
        if time.monotonic() >= self.deadline:
            return InquiryError("deadline", "The run passed its deadline")
        return None

    def ask(self, name: str, spec: ParticipantSpec, request: Request) -> _Reply:
        started_at = datetime.datetime.now(datetime.UTC).isoformat()
        start = time.monotonic()
        text, failure, done = None, None, None
        try:
            done = self.supervised(spec, request, start)
            if not isinstance(done.text, str):
                raise ProviderError("envelope", "The provider returned no text")
            data = done.text.encode("utf-8", "replace")
            if len(data) > MAX_REPLY_BYTES:
                raise ProviderError("envelope", "The reply exceeds the supported size")
            text = data.decode()
        except ProviderError as exc:
            failure = {
                "kind": exc.kind,
                "message": _clean(exc, 500),
                "retryable": bool(exc.retryable),
            }
        except Exception as exc:
            # Arbitrary exception text can carry keys or payloads: keep the class name only.
            failure = {
                "kind": "unexpected",
                "message": f"The provider raised {type(exc).__name__}",
                "retryable": False,
            }
        # Metadata is decoration. Whatever a provider puts there, a good reply stays good.
        reported = getattr(done, "reported_model", None)
        seconds = getattr(done, "seconds", None)
        if not _plain_number(seconds) or seconds < 0:
            seconds = time.monotonic() - start
        facts = {
            "started_at": started_at,
            "reported_model": (_clean(reported, 200) or None) if type(reported) is str else None,
            "usage": _clean_usage(getattr(done, "usage", None)),
            "seconds": round(float(seconds), 3),
        }
        if text is not None:
            self.put(f"calls/{name}.response.txt", text.encode())
        return _Reply(text, failure, facts)

    def supervised(self, spec: ParticipantSpec, request: Request, start: float):
        """Run a provider in a thread that can be abandoned, so that no provider can hang a run."""
        deadline = min(start + self.settings.call_timeout_seconds, self.deadline)
        stop, finished, box = threading.Event(), threading.Event(), {}
        private = replace(request, schema=copy.deepcopy(request.schema))

        def work():
            try:
                box["done"] = self.providers(spec).complete(
                    spec, private, deadline=deadline, cancel=stop
                )
            except ProviderError as exc:
                box["error"] = exc
            except BaseException as exc:  # SystemExit included; its text may be anything
                box["error"] = ProviderError(
                    "unexpected", f"The provider raised {type(exc).__name__}"
                )
            box["at"] = time.monotonic()
            finished.set()

        threading.Thread(target=work, daemon=True, name=f"call-{spec.id}").start()
        limit = deadline + GRACE_SECONDS
        while not finished.wait(0.02):
            now = time.monotonic()
            if not stop.is_set() and (self.cancel.is_set() or now >= deadline):
                stop.set()
                limit = min(limit, now + GRACE_SECONDS)
            if now >= limit:
                break
        if not finished.is_set():
            if self.cancel.is_set():
                raise ProviderError("cancelled", "The call was cancelled and abandoned")
            raise ProviderError("timeout", "The provider did not stop at its deadline", True)
        error = box.get("error")
        if box["at"] > deadline and not self.cancel.is_set():
            # Told to stop at the deadline, a provider may call that a cancellation. It is not.
            if error is None or error.kind == "cancelled":
                said = "The reply arrived after its deadline" if error is None else "Out of time"
                raise ProviderError("timeout", said, True)
        if error is not None:
            raise error
        return box["done"]


class _Replay:
    replaying = True

    def __init__(self, folder: Path):
        self.folder, self.seen = folder, set()

    def _read(self, name: str) -> bytes:
        self.seen.add(name)
        try:
            return read(self.folder / name)
        except OSError as exc:
            raise TribunalError(f"Replay needs {name}, which is not in the run") from exc

    def put(self, name: str, data: bytes):
        if self._read(name) != data:
            raise TribunalError(f"Replay mismatch: {name} is not what the protocol produces")

    def stopped(self):
        return None

    def ask(self, name: str, spec: ParticipantSpec, request: Request) -> _Reply:
        meta = load(self.folder / f"calls/{name}.meta.json")
        failure = meta["failure"]
        text = None if failure else self._read(f"calls/{name}.response.txt").decode()
        facts = {k: meta[k] for k in ("started_at", "reported_model", "usage", "seconds")}
        # The parser reads fractions as Decimal; these were written as plain JSON numbers.
        facts["seconds"] = float(facts["seconds"])
        if facts["usage"]:
            facts["usage"] = {
                k: v if isinstance(v, int) else float(v) for k, v in facts["usage"].items()
            }
        return _Reply(text, failure, facts)


# ---------------------------------------------------------------- the driver


@dataclass(frozen=True)
class _Job:
    name: str
    role: str
    spec: ParticipantSpec
    request: Request
    check: Callable
    round: int | None = None


@dataclass
class _Outcome:
    job: _Job
    value: object = None
    failure: dict | None = None
    attempts: list = field(default_factory=list)


class _Inquiry:
    def __init__(self, case: Case, settings: Settings, run_id: str, port):
        self.case, self.settings, self.run_id, self.port = case, settings, run_id, port
        self.simulated = all(s.provider == "mock" for s in _specs(settings))
        self.emails = known_emails(case)
        self.events = self.sequence = 0
        self.stage = "freeze"
        self.outcomes: list[_Outcome] = []
        self.failures: list[dict] = []
        self.changes: list[dict] = []
        self.blind_spots: list[dict] = []

    # ------------------------------------------------------------ plumbing

    def event(self, stage: str, status: str, **detail):
        self.stage = stage
        self.events += 1
        record = {"sequence": self.events, "stage": stage, "status": status, **detail}
        self.port.put(f"events/{self.events:03}.json", encode(record))

    def save(self, name: str, value):
        self.port.put(name, encode(value))

    def job(self, role, spec, request, check, round_=None) -> _Job:
        # Numbered here, in participant order, so arrival order leaves no trace.
        self.sequence += 1
        name = f"{self.sequence:03}-{role}-{spec.id}" + (f"-r{round_}" if round_ else "")
        return _Job(name, role, spec, request, check, round_)

    def batch(self, stage: str, jobs: list[_Job], round_: int | None = None) -> list[_Outcome]:
        detail = {"round": round_} if round_ else {}
        self.event(stage, "started", calls=[job.name for job in jobs], **detail)
        for job in jobs:
            prompts.budget_check(job.request, self.settings.input_byte_budget)
        if self.settings.parallel and len(jobs) > 1 and not self.port.replaying:
            with ThreadPoolExecutor(len(jobs)) as pool:
                futures = [pool.submit(self.call, job) for job in jobs]
                try:
                    outcomes = [future.result() for future in futures]
                except BaseException:
                    self.port.cancel.set()  # do not leave the other calls running
                    raise
        else:
            outcomes = [self.call(job) for job in jobs]
        self.outcomes += outcomes
        for outcome in outcomes:
            status = "failed" if outcome.failure else "sealed"
            self.event(stage, status, call=outcome.job.name, **detail)
        stop = self.port.stopped()
        if stop and (stop.kind == "cancelled" or any(o.failure for o in outcomes)):
            raise stop
        return outcomes

    def call(self, job: _Job) -> _Outcome:
        """One logical call: transport retries repeat it, repairs show it the rule it broke."""
        outcome, request = _Outcome(job), job.request
        retries, repairs = self.settings.transport_retries, self.settings.max_repairs
        for attempt in count(1):
            if stop := self.port.stopped():
                raise stop
            name = job.name + (f"-a{attempt}" if attempt > 1 else "")
            self.save(f"calls/{name}.request.json", request.payload())
            reply = self.port.ask(name, job.spec, request)
            problem, following, next_request = None, None, request
            outcome.failure = reply.failure
            if reply.failure:
                if reply.failure["retryable"] and retries and not self.port.stopped():
                    retries, following = retries - 1, "retry"
            else:
                try:
                    value = validation.parse_reply(reply.text, ROLE_SCHEMAS[job.role], self.emails)
                    job.check(value)
                    outcome.value = value
                except Rejected as exc:
                    problem = str(exc)
                    outcome.failure = {
                        "kind": "invalid_reply",
                        "message": "The reply broke the rules: " + problem,
                        "retryable": False,
                    }
                    if repairs:
                        next_request = prompts.repair_request(
                            request, redacted(reply.text, self.emails), problem
                        )
                        if prompts.request_bytes(next_request) <= self.settings.input_byte_budget:
                            repairs, following = repairs - 1, "repair"
            meta = {
                "name": name,
                "role": job.role,
                "participant": job.spec.id,
                "round": job.round,
                "attempt": attempt,
                "spec": job.spec.model_dump(mode="json"),
                "requested_model": job.spec.model,
                "request_sha256": digest(canonical(request.payload()).encode()),
                "request_bytes": prompts.request_bytes(request),
                "outcome": "failed" if reply.failure else "rejected" if problem else "accepted",
                "failure": reply.failure,
                "validation_error": problem,
                "next": following,
                **reply.facts,
            }
            self.save(f"calls/{name}.meta.json", meta)
            outcome.attempts.append(meta)
            if following is None:
                return outcome
            request = next_request

    def lost(self, outcome: _Outcome, stage: str, effect: str):
        self.failures.append(
            {
                "stage": stage,
                "round": outcome.job.round,
                "participant": outcome.job.spec.id,
                "provider": outcome.job.spec.provider,
                "call": outcome.job.name,
                "kind": outcome.failure["kind"],
                "message": outcome.failure["message"],
                "effect": effect,
            }
        )

    def required(self, stage: str, outcome: _Outcome):
        if outcome.failure:
            self.lost(outcome, stage, "the run cannot continue")
            raise InquiryError(
                outcome.failure["kind"], f"The {stage} stage failed: {outcome.failure['message']}"
            )
        return outcome.value

    # ------------------------------------------------------------ stages

    def execute(self) -> dict:
        case, settings = self.case, self.settings
        self.port.put("inputs/question.txt", case.question.encode())
        self.port.put("inputs/context.txt", case.context.encode())
        for doc in case.documents:
            self.port.put(f"inputs/documents/{doc.name}", doc.text.encode())
        self.save("case.json", case.model_dump(mode="json"))
        self.save("settings.json", settings.model_dump(mode="json"))
        record = _record(case)
        self.save("calculations.json", record.calculations)
        self.event("freeze", "complete", case_sha256=digest(encode(case.model_dump(mode="json"))))

        ledger = self.read_ledger(record)
        record = record.with_ledger(ledger)
        self.save("ledger.json", ledger.model_dump(mode="json"))

        record = self.assess(record, ledger)
        for number in range(1, settings.rounds + 1):
            record = self.review(record, ledger, number)
            record = self.rebut(record, ledger, number)

        request = prompts.synthesis_request(record, ledger)
        job = self.job(
            "synthesis",
            settings.synthesizer,
            request,
            lambda value: validation.check_synthesis(record, value),
        )
        synthesis = self.required("synthesis", self.batch("synthesis", [job])[0])
        self.save("synthesis.json", synthesis.model_dump(mode="json"))

        trace = validation.trace(record, synthesis)
        self.save("trace.json", trace)
        result = build(self, record, ledger, synthesis, trace)
        self.save("result.json", result)
        self.port.put("report.md", render(result).encode())
        self.event("close", "complete")
        return result

    def read_ledger(self, record: Record):
        if self.case.ledger:
            self.event("ledger", "supplied")
            return self.case.ledger
        job = self.job(
            "ledger",
            self.settings.clerk,
            prompts.ledger_request(self.case),
            lambda value: validation.check_ledger(record, value, from_clerk=True),
        )
        return self.required("ledger", self.batch("ledger", [job])[0])

    def assess(self, record: Record, ledger) -> Record:
        request = prompts.assessment_request(record, ledger)
        jobs = [
            self.job(
                "assessment",
                spec,
                request,
                lambda value, pid=spec.id: validation.check_assessment(record, pid, value),
            )
            for spec in self.settings.participants
        ]
        sealed, blind = {}, record
        for outcome in self.batch("assess", jobs):
            pid = outcome.job.spec.id
            if outcome.failure:
                self.lost(outcome, "assess", "participant dropped")
                continue
            data = encode({"participant": pid, "assessment": outcome.value.model_dump(mode="json")})
            self.port.put(f"sealed/{pid}.assessment.json", data)
            sealed[pid] = digest(data)
            blind = blind.with_assessment(pid, outcome.value)
        if len(sealed) < 2:
            raise InquiryError(
                "too_few_participants",
                f"Only {len(sealed)} of {len(jobs)} first readings could be sealed; two are needed ("
                + "; ".join(f"{f['participant']}: {f['message']}" for f in self.failures)[:1500]
                + ")",
            )
        # Nothing that shows one reading to anyone else is built before this line.
        self.event("seal", "complete", sealed=sealed)
        return blind

    def review(self, record: Record, ledger, number: int) -> Record:
        request = prompts.review_request(record, ledger)
        jobs = [
            self.job(
                "review",
                spec,
                request,
                lambda value: validation.check_review(record, value),
                number,
            )
            for spec in self.present(record)
        ]
        after = record
        for outcome in self.batch("review", jobs, number):
            pid = outcome.job.spec.id
            if outcome.failure:
                self.lost(outcome, "review", "review missing")
                continue
            self.save(f"rounds/{number}/{pid}.review.json", outcome.value.model_dump(mode="json"))
            after = after.with_review(pid, number, outcome.value)
            self.blind_spots += [
                {"participant": pid, "round": number, "text": text}
                for text in outcome.value.shared_blind_spots
            ]
        return after

    def rebut(self, record: Record, ledger, number: int) -> Record:
        jobs = [
            self.job(
                "rebuttal",
                spec,
                prompts.rebuttal_request(record, ledger, spec.id, number),
                lambda value, pid=spec.id: validation.check_rebuttal(record, pid, number, value),
                number,
            )
            for spec in self.present(record)
            if record.aimed_at(spec.id, number)
        ]
        if not jobs:
            self.event("rebut", "nothing to answer", round=number)
            return record
        after = record
        for outcome in self.batch("rebut", jobs, number):
            pid = outcome.job.spec.id
            if outcome.failure:
                self.lost(outcome, "rebut", "challenges left unanswered")
                continue
            value = outcome.value
            self.save(f"rounds/{number}/{pid}.rebuttal.json", value.model_dump(mode="json"))
            after = after.with_rebuttal(pid, value)
            self.changes += changes(pid, number, record.members[pid], after.members[pid])
        return after

    def present(self, record: Record):
        return [spec for spec in self.settings.participants if spec.id in record.members]


# ---------------------------------------------------------------- input checks


def _specs(settings: Settings) -> list[ParticipantSpec]:
    return [*settings.participants, settings.clerk, settings.synthesizer]


def _record(case: Case) -> Record:
    return Record(case, calculate(case.quantities, case.calculations), Sources(case))


def _prepare(case: Case, settings: Settings) -> tuple[Case, Settings, Record, Request]:
    # Pydantic does not re-validate on assignment; never trust an object someone mutated.
    case = Case.model_validate(case.model_dump())
    settings = Settings.model_validate(settings.model_dump())
    if not case.question.strip():
        raise TribunalError("The question is blank")
    simulated = {spec.provider == "mock" for spec in _specs(settings)}
    if len(simulated) > 1:
        raise TribunalError("Mock and real participants cannot be mixed in one run")
    try:
        canonical(case.model_dump(mode="json")).encode()
    except UnicodeEncodeError as exc:
        raise TribunalError("The input contains text that is not valid Unicode") from exc
    record = _record(case)
    for item in case.quantities:
        if item.kind == "quoted" and (
            not record.sources.locate(item.quote) or item.value not in excerpt_numbers(item.quote)
        ):
            raise TribunalError(
                f"Quantity {item.id}: quote not in the input, or value not in quote"
            )
    if case.ledger:
        validation.check_ledger(record, case.ledger, from_clerk=False)
        first = prompts.assessment_request(record.with_ledger(case.ledger), case.ledger)
    else:
        first = prompts.ledger_request(case)
    prompts.budget_check(first, settings.input_byte_budget)
    return case, settings, record, first


def validate_case(case: Case, settings: Settings) -> dict:
    """Everything that can be checked without calling a model."""
    case, settings, record, first = _prepare(case, settings)
    people = len(settings.participants)
    return {
        "status": "valid",
        "synthetic": case.synthetic,
        "simulated": all(s.provider == "mock" for s in _specs(settings)),
        "mode": case.mode,
        "documents": len(case.documents),
        "ledger_items": len(case.ledger.items) if case.ledger else None,
        "calculations": record.calculations,
        "first_request_bytes": prompts.request_bytes(first),
        "input_byte_budget": settings.input_byte_budget,
        "planned_calls": (not case.ledger) + people + 2 * people * settings.rounds + 1,
        "sends_input_to": sorted({s.provider for s in _specs(settings)} & REMOTE_PROVIDERS),
    }


# ---------------------------------------------------------------- public API


def run_inquiry(
    case: Case,
    settings: Settings,
    store: Path,
    *,
    run_id: str | None = None,
    cancel: threading.Event | None = None,
    providers: Callable[[ParticipantSpec], Provider] | None = None,
) -> Path:
    """Run every stage and return the run folder, or raise with the failed run retained.

    Input that fails `validate_case` is refused before any folder is created.
    """
    run_id = new_run_id() if run_id is None else run_id
    if not RUN_ID.fullmatch(run_id):
        raise TribunalError("Run ID must be run- followed by 32 hexadecimal characters")
    case, settings, _, _ = _prepare(case, settings)
    if providers is None:
        from .registry import provider_for as providers
    cancel = cancel or threading.Event()
    private_dir(store)
    folder = store / run_id
    try:
        folder.mkdir(mode=0o700)
    except FileExistsError as exc:
        raise TribunalError(f"Run {run_id} already exists; runs are never resumed") from exc
    start = time.monotonic()
    started = {
        "schema_version": SCHEMA_VERSION,
        "run_id": run_id,
        "version": __version__,
        "python": platform.python_version(),
        "started_at": datetime.datetime.now(datetime.UTC).isoformat(),
        "code_fingerprint": code_fingerprint(),
    }
    write_new(folder / "run.json", encode(started))
    inquiry = _Inquiry(case, settings, run_id, _Live(folder, settings, providers, cancel))

    def close(status: str, failure: dict | None):
        manifest = {
            **started,
            "status": status,
            "failure": failure,
            "simulated": inquiry.simulated,
            "failures": inquiry.failures,
            "dropped": [f["participant"] for f in inquiry.failures if f["stage"] == "assess"],
            "finished_at": datetime.datetime.now(datetime.UTC).isoformat(),
            "wall_seconds": round(time.monotonic() - start, 3),
            "artifacts": inventory(folder),
        }
        write_new(folder / "manifest.json", encode(manifest))

    try:
        inquiry.execute()
    except BaseException as exc:
        cancel.set()
        stage = inquiry.stage
        if isinstance(exc, InquiryError):
            kind, message = exc.kind, str(exc)
        elif isinstance(exc, TribunalError):
            kind, message = "rejected", str(exc)
        elif isinstance(exc, Exception):
            # Unplanned: the text could contain input, so keep the class name only.
            kind, message = "internal", f"The run stopped on {type(exc).__name__}"
        else:
            kind, message = "cancelled", "The run was interrupted"
        inquiry.event("close", "failed", kind=kind, during=stage)
        close("failed", {"kind": kind, "message": message, "stage": stage})
        if not isinstance(exc, Exception):
            raise
        # "from None": the cause may carry input or provider text.
        raise InquiryError(kind, f"{message}; failed run: {run_id}") from None
    close("complete", None)
    return folder


def verify_run(folder: Path) -> dict:
    """Check hashes, then re-run the protocol on the stored replies. Calls no model."""
    require_run(folder)
    manifest = manifest_of(folder)
    if manifest is None:
        raise TribunalError("The run has no readable manifest; it is unfinished or damaged")
    try:
        return _verify(folder, manifest)
    except TribunalError as exc:
        if manifest.get("code_fingerprint") == code_fingerprint():
            raise
        raise TribunalError(
            f"{exc} (the run was made by a different version of this code)"
        ) from exc
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError) as exc:
        raise TribunalError(f"The stored run cannot be replayed ({type(exc).__name__})") from exc


def _verify(folder: Path, manifest: dict) -> dict:
    if manifest.keys() != MANIFEST_KEYS:
        raise TribunalError("The manifest does not have exactly the expected keys")
    if manifest["run_id"] != folder.resolve().name:
        raise TribunalError("The manifest names a different run than its folder")
    if inventory(folder) != manifest["artifacts"]:
        raise TribunalError("Artifact hash inventory mismatch")
    if manifest["status"] == "failed":
        return {
            "status": "failed-run-artifacts-intact",
            "run_id": manifest["run_id"],
            "failure": manifest["failure"],
            "logical_replay": False,
            "authenticity_proven": False,
        }
    if manifest["status"] != "complete":
        raise TribunalError("The run is incomplete")
    case = Case.model_validate(load(folder / "case.json"))
    settings = Settings.model_validate(load(folder / "settings.json"))
    _prepare(case, settings)
    port = _Replay(folder)
    port.seen.add("run.json")
    inquiry = _Inquiry(case, settings, manifest["run_id"], port)
    inquiry.execute()
    if extra := manifest["artifacts"].keys() - port.seen:
        raise TribunalError(f"Artifact the protocol does not produce: {min(extra)}")
    started = load(folder / "run.json")
    if (
        any(manifest[key] != value for key, value in started.items())
        or manifest["simulated"] != inquiry.simulated
        or manifest["failures"] != inquiry.failures
        or manifest["dropped"]
        != [f["participant"] for f in inquiry.failures if f["stage"] == "assess"]
    ):
        raise TribunalError("The manifest does not match the run")
    return {
        "status": "verified",
        "run_id": manifest["run_id"],
        "simulated": inquiry.simulated,
        "degraded": bool(inquiry.failures),
        "logical_replay": True,
        "same_code": manifest["code_fingerprint"] == code_fingerprint(),
        "authenticity_proven": False,
    }


def load_result(folder: Path, *, verify: bool = True) -> dict:
    """The result of a complete run, or what a failed one left behind, labelled as partial.

    The run is verified first. Pass verify=False only right after verifying it yourself.
    """
    require_run(folder)
    manifest = manifest_of(folder)
    if manifest is None:
        raise TribunalError("The run has not finished; ask for its status instead")
    if verify:
        verify_run(folder)
    if manifest["status"] == "complete":
        return json.loads(read(folder / "result.json"))

    def collect(pattern: str) -> dict:
        return {
            path.relative_to(folder).as_posix(): json.loads(read(path))
            for path in sorted(folder.glob(pattern))
        }

    return {
        "schema_version": SCHEMA_VERSION,
        "run_id": manifest["run_id"],
        "status": "failed",
        "partial": True,
        "notice": "INCOMPLETE RUN. There is no result. These are intermediate records of a run that failed; "
        "nothing here was consolidated or should be presented as a conclusion.",
        "simulated": manifest["simulated"],
        "failure": manifest["failure"],
        "failures": manifest["failures"],
        "ledger": next(iter(collect("ledger.json").values()), None),
        "sealed_assessments": collect("sealed/*.json"),
        "rounds": collect("rounds/*/*.json"),
    }
