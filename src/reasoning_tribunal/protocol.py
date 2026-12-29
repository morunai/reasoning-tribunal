"""The staged protocol: freeze, blind assessment, seal, review, rebuttal, synthesis, audit.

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
from pathlib import Path, PurePosixPath

from . import __version__, prompts, validation
from .artifacts import (
    CLOSING,
    MANIFEST,
    PROGRESS,
    RUN_ID,
    checked_manifest,
    code_fingerprint,
    encode,
    inventory,
    load,
    manifest_of,
    moment,
    private_dir,
    read,
    replace_file,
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
from .evidence import TribunalError, canonical, digest, excerpt_numbers, structured
from .packet import check_packet
from .quoting import Sources
from .report import render
from .result import Heard, audit_outcome, build, changes, withdrawals
from .status import read_status  # noqa: F401 - part of the public API here
from .validation import Record, Rejected, known_emails, redacted

MAX_REPLY_BYTES = 2_000_000
# How long a provider may take to clean up after its deadline before it is abandoned.
GRACE_SECONDS = 2.0
# How far a duration reported by a provider may exceed what was measured here.
MARGIN_SECONDS = 5.0
# Written when the deadline of the run cut the audit short, so that replay stops there as well.
CUT = "audit/deadline.json"
PACKET_NAMES = ("packet.json", "packet.yaml", "packet.yml", "packet.md")
LEFTOVER = re.compile(
    r"calls/(?P<call>.+?)(?:-a[2-9])?\.(?:request\.json|response\.txt|meta\.json)"
)
# A run that stopped for one of these reasons may have stopped anywhere.
INTERRUPTED = frozenset({"cancelled", "deadline", "internal"})


class InquiryError(TribunalError):
    """A run failed. The folder stays on disk; `kind` is recorded in its manifest."""

    def __init__(self, kind: str, message: str):
        super().__init__(message)
        self.kind = kind


class _Exhausted(TribunalError):
    """Replay came to the point where an unfinished run stopped."""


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

    def __init__(self, folder: Path, settings: Settings, providers, cancel, begun):
        self.folder, self.settings, self.providers = folder, settings, providers
        self.cancel = cancel
        self.deadline = time.monotonic() + settings.run_deadline_seconds
        self.held: dict[str, bytes] | None = None
        self.calls: dict[str, dict] = {}
        self.lock = threading.Lock()
        self.latest = begun

    def now(self) -> datetime.datetime:
        """The time of day, never earlier than before: clocks are set back, runs do not go back."""
        with self.lock:
            self.latest = max(self.latest, datetime.datetime.now(datetime.UTC))
            return self.latest

    def put(self, name: str, data: bytes):
        with self.lock:
            if self.held is None:
                write_new(self.folder / name, data)
            else:
                self.held[name] = data

    def hold(self):
        """Keep artifacts in memory: a participant's program could read them from the disk."""
        self.held = {}

    def release(self):
        held, self.held = self.held or {}, None
        for name, data in held.items():
            self.put(name, data)

    def progress(self, job: "_Job", attempt: int, state: str, problem: str | None = None):
        """Who is where, and nothing about what anybody wrote."""
        with self.lock:
            self.calls[job.name] = {
                "name": job.name,
                "role": job.role,
                "participant": job.spec.id,
                "round": job.round,
                "attempts": attempt,
                "state": state,
                "last_problem": problem,
            }
            replace_file(self.folder / PROGRESS, encode({"calls": list(self.calls.values())}))

    def stopped(self, name: str | None = None) -> InquiryError | None:
        if self.cancel.is_set():
            return InquiryError("cancelled", "The run was cancelled")
        if time.monotonic() >= self.deadline:
            return InquiryError("deadline", "The run passed its deadline")
        return None

    def may_retry(self, name: str) -> bool:
        return self.stopped() is None

    def ask(self, name: str, spec: ParticipantSpec, request: Request) -> _Reply:
        started_at = self.now().isoformat()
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
        measured = time.monotonic() - start
        if not _plain_number(seconds) or not 0 <= seconds <= measured + MARGIN_SECONDS:
            seconds = measured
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

    def __init__(self, folder: Path, manifest: dict, terminal: str | None, interrupted: bool):
        self.folder, self.manifest, self.seen = folder, manifest, set()
        self.terminal, self.interrupted = terminal, interrupted
        self.cut = load(folder / CUT) if CUT in manifest["artifacts"] else None

    def _read(self, name: str) -> bytes:
        if name == self.terminal:
            raise _Exhausted("The run ended here")
        try:
            data = read(self.folder / name)
        except OSError as exc:
            raise _Exhausted(f"Replay needs {name}, which is not in the run") from exc
        self.seen.add(name)
        return data

    def put(self, name: str, data: bytes):
        if self._read(name) != data:
            raise TribunalError(f"Replay mismatch: {name} is not what the protocol produces")

    def hold(self):
        pass

    def release(self):
        pass

    def progress(self, *_):
        pass

    def stopped(self, name: str | None = None) -> InquiryError | None:
        if self.cut and name and self.cut == {"call": name, "sent": False}:
            return InquiryError("deadline", "The run passed its deadline")
        return None

    def may_retry(self, name: str) -> bool:
        if self.cut == {"call": name, "sent": True}:
            return False
        # Only a run that was being stopped gave up on a call it could have retried.
        return not self.interrupted or self._meta(name)["next"] == "retry"

    def _meta(self, name: str) -> dict:
        return structured(self._read(f"calls/{name}.meta.json").decode(), ".json")

    def ask(self, name: str, spec: ParticipantSpec, request: Request) -> _Reply:
        meta = self._meta(name)
        failure = meta["failure"]
        text = None if failure else self._read(f"calls/{name}.response.txt").decode()
        facts = {k: meta[k] for k in ("started_at", "reported_model", "usage", "seconds")}
        # The parser reads fractions as Decimal; these were written as plain JSON numbers.
        facts["seconds"] = float(facts["seconds"])
        begun, ended = (moment(self.manifest[key]) for key in ("started_at", "finished_at"))
        longest = float(self.manifest["wall_seconds"]) + MARGIN_SECONDS
        if (
            not begun <= moment(facts["started_at"]) <= ended
            or not 0 <= facts["seconds"] <= longest
        ):
            raise TribunalError(f"Call {name} did not take place within the run it belongs to")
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
    # The run already has a result without this call: a deadline loses the call, not the run.
    optional: bool = False
    # Takes out of a parsed reply what is dropped rather than rejected: (reply, what was removed).
    trim: Callable | None = None


@dataclass
class _Outcome:
    job: _Job
    value: object = None
    failure: dict | None = None
    attempts: list = field(default_factory=list)
    rejected: list = field(default_factory=list)  # (attempt, reply) that broke a rule
    removed: list = field(default_factory=list)  # own claims the accepted review agreed with


class _Inquiry:
    def __init__(self, case: Case, settings: Settings, run_id: str, port, packet=None):
        self.packet = packet  # (name, bytes) when the case was converted from one
        self.case, self.settings, self.run_id, self.port = case, settings, run_id, port
        self.simulated = all(s.provider == "mock" for s in _specs(settings))
        self.emails = known_emails(case)
        self.events = self.sequence = 0
        self.stage = "freeze"
        self.outcomes: list[_Outcome] = []
        self.planned: set[str] = set()
        self.failures: list[dict] = []
        self.changes: list[dict] = []
        self.blind_spots: list[dict] = []
        self.unrepeated: list[dict] = []
        self.own_agreements: list[dict] = []
        self.cut: dict | None = None

    # ------------------------------------------------------------ plumbing

    def event(self, stage: str, status: str, **detail):
        self.events += 1
        record = {"sequence": self.events, "stage": stage, "status": status, **detail}
        self.port.put(f"events/{self.events:03}.json", encode(record))
        self.stage = stage

    def save(self, name: str, value):
        self.port.put(name, encode(value))

    def job(self, role, spec, request, check, round_=None, optional=False, trim=None) -> _Job:
        # Numbered here, in participant order, so arrival order leaves no trace.
        self.sequence += 1
        name = f"{self.sequence:03}-{role}-{spec.id}" + (f"-r{round_}" if round_ else "")
        self.planned.add(name)
        return _Job(name, role, spec, request, check, round_, optional, trim)

    def batch(self, stage: str, jobs: list[_Job], round_: int | None = None) -> list[_Outcome]:
        detail = {"round": round_} if round_ else {}
        self.event(stage, "started", calls=[job.name for job in jobs], **detail)
        for job in jobs:
            try:
                prompts.budget_check(job.request, self.settings.input_byte_budget)
            except TribunalError as exc:
                raise InquiryError("too_large", f"{exc}. {self.already_sent(stage)}") from None
        # The blind stage stays off the disk until the seal; `assess` releases it.
        if stage == "assess" or len(jobs) > 1:
            self.port.hold()
        if self.settings.parallel and len(jobs) > 1 and not self.port.replaying:
            with ThreadPoolExecutor(len(jobs)) as pool:
                futures = [pool.submit(self.call, job) for job in jobs]
                try:
                    outcomes = [future.result() for future in futures]
                except BaseException:
                    self.port.cancel.set()  # do not leave the other calls running
                    raise
        elif self.port.replaying:
            outcomes = self.replay_calls(jobs)
        else:
            outcomes = [self.call(job) for job in jobs]
        self.outcomes += [outcome for outcome in outcomes if outcome.attempts]
        for outcome in outcomes:
            status = "failed" if outcome.failure else "sealed"
            self.event(stage, status, call=outcome.job.name, **detail)
        if stage != "assess":
            self.port.release()
        stop = self.port.stopped()
        if stop and (
            stop.kind == "cancelled" or any(o.failure and not o.job.optional for o in outcomes)
        ):
            raise stop
        return outcomes

    def replay_calls(self, jobs: list[_Job]) -> list[_Outcome]:
        """Follow every call as far as it got, also when an earlier one was cut short."""
        outcomes, ended = [], None
        for job in jobs:
            try:
                outcomes.append(self.call(job))
            except _Exhausted as exc:
                ended = exc
        if ended:
            raise ended
        return outcomes

    def already_sent(self, stage: str) -> str:
        providers = sorted({o.job.spec.provider for o in self.outcomes} & REMOTE_PROVIDERS)
        if not providers:
            return f"The {stage} stage was not sent, and nothing had left this machine before it"
        return (
            f"The {stage} stage was not sent, but earlier stages had already been sent to: "
            + ", ".join(providers)
        )

    def call(self, job: _Job) -> _Outcome:
        """One logical call: transport retries repeat it, repairs show it the rule it broke."""
        outcome, request = _Outcome(job), job.request
        retries, repairs = self.settings.transport_retries, self.settings.max_repairs
        for attempt in count(1):
            name = job.name + (f"-a{attempt}" if attempt > 1 else "")
            if stop := self.port.stopped(name):
                if not job.optional or stop.kind != "deadline":
                    raise stop
                self.cut = {"call": name, "sent": False}
                outcome.failure = {"kind": stop.kind, "message": str(stop), "retryable": False}
                self.port.progress(job, attempt, "failed", stop.kind)
                return outcome
            self.port.progress(job, attempt, "running")
            self.save(f"calls/{name}.request.json", request.payload())
            reply = self.port.ask(name, job.spec, request)
            problem, following, next_request = None, None, request
            outcome.failure = reply.failure
            if reply.failure:
                if reply.failure["retryable"] and retries:
                    if self.port.may_retry(name):
                        retries, following = retries - 1, "retry"
                    elif job.optional:
                        self.cut = {"call": name, "sent": True}
            else:
                try:
                    value = validation.parse_reply(reply.text, ROLE_SCHEMAS[job.role], self.emails)
                    value, removed = job.trim(value) if job.trim else (value, [])
                    job.check(value)
                    outcome.value, outcome.removed = value, removed
                except Rejected as exc:
                    problem = str(exc)
                    outcome.rejected.append((attempt, reply.text))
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
            if job.trim:
                meta["own_agreements_removed"] = len(outcome.removed)
            self.save(f"calls/{name}.meta.json", meta)
            outcome.attempts.append(meta)
            state = "running" if following else "failed" if outcome.failure else "accepted"
            self.port.progress(job, attempt, state, outcome.failure and outcome.failure["kind"])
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
        if self.packet:
            self.port.put(f"inputs/{self.packet[0]}", self.packet[1])
        self.save("case.json", case.model_dump(mode="json"))
        self.save("settings.json", settings.model_dump(mode="json"))
        record = _record(case)
        self.save("calculations.json", record.calculations)
        self.event(
            "freeze",
            "complete",
            case_sha256=digest(encode(case.model_dump(mode="json"))),
            # Says that there was a packet, so that it cannot quietly go missing.
            packet_sha256=digest(self.packet[1]) if self.packet else None,
        )

        record = self.assess(record)
        for number in range(1, settings.rounds + 1):
            record = self.review(record, number)
            record = self.rebut(record, number)

        job = self.job(
            "synthesis",
            settings.synthesizer,
            prompts.synthesis_request(record),
            lambda value: validation.check_synthesis(record, value),
        )
        synthesis = self.required("synthesis", self.batch("synthesis", [job])[0])
        synthesis, audit = self.audit(record, synthesis)
        trace = validation.trace(record, synthesis)
        result = build(self, record, synthesis, trace, audit)
        report = render(result).encode()
        # Everything that could fail has run: a failed run never holds a closing artifact.
        self.save("synthesis.json", synthesis.model_dump(mode="json"))
        self.save("trace.json", trace)
        self.save("result.json", result)
        self.port.put("report.md", report)
        self.event("close", "complete")
        return result

    def audit(self, record: Record, first) -> tuple:
        """One audit; if it objects seriously, one repair and one more audit. Never further.

        Returns the synthesis to publish and what became of every objection.
        """
        self.save("audit/1.synthesis.json", first.model_dump(mode="json"))
        settings = self.settings

        def ask(role, spec, request, check, name, effect) -> _Outcome | None:
            """None: the request was too large and was not sent."""
            try:
                prompts.budget_check(request, settings.input_byte_budget)
            except TribunalError as exc:
                failure = {"kind": "too_large", "message": str(exc), "retryable": False}
                job = _Job(f"{role}-{spec.id}", role, spec, request, check)
                self.lost(_Outcome(job, failure=failure), role, effect)
                return None
            [outcome] = self.batch(role, [self.job(role, spec, request, check, optional=True)])
            if self.cut:
                self.save(CUT, self.cut)
            if outcome.failure:
                self.lost(outcome, role, effect)
            else:
                self.save(f"audit/{name}.json", outcome.value.model_dump(mode="json"))
            return outcome

        def heard(outcome: _Outcome, synthesis, audit=None) -> Heard:
            """An objection that was stated once is not lost to a formal correction."""
            stated = [
                (n, validation.stated_objections(raw, self.emails, record, synthesis))
                for n, raw in outcome.rejected
            ]
            accepted = None if outcome.failure else outcome.value
            stood = {}
            for _, raw in outcome.rejected if audit else []:
                stood |= validation.standing_verdicts(raw, self.emails, audit)
            unrepeated = validation.unrepeated(
                stated, accepted.objections if accepted else [], lambda x: (x.target, x.issue)
            )
            return Heard(accepted, tuple(unrepeated), stood)

        outcome = ask(
            "audit",
            settings.auditor,
            prompts.audit_request(record, self.changes, first),
            lambda value: validation.check_audit(record, first, value),
            "1.audit",
            "the synthesis was not audited",
        )
        one = heard(outcome, first) if outcome else Heard()
        audit = one.value
        if audit is None or not validation.serious(audit.objections):
            return first, audit_outcome(first, one)
        outcome = ask(
            "repair",
            settings.synthesizer,
            prompts.synthesis_repair_request(record, first, audit),
            lambda value: validation.check_repair(record, first, audit, value),
            "2.repair",
            "the synthesis was kept as it was, with every objection standing",
        )
        if outcome is None or outcome.failure:
            return first, audit_outcome(first, one)
        repair = outcome.value
        outcome = ask(
            "reaudit",
            settings.auditor,
            prompts.reaudit_request(record, self.changes, first, audit, repair),
            lambda value: validation.check_reaudit(record, repair.synthesis, audit, value),
            "2.audit",
            "the repaired synthesis was not audited",
        )
        if outcome is None:
            # Nobody could look at the new text, so the one that was looked at is published.
            return first, audit_outcome(first, one)
        two = heard(outcome, repair.synthesis, audit)
        return repair.synthesis, audit_outcome(first, one, repair, two)

    def assess(self, record: Record) -> Record:
        request = prompts.assessment_request(record)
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
        self.port.release()
        ledger = validation.canonical_ledger(blind)
        self.save("ledger.json", ledger)
        self.event("ledger", "built", overlaps=len(ledger["overlaps"]))
        return blind

    def review(self, record: Record, number: int) -> Record:
        jobs = [
            self.job(
                "review",
                spec,
                prompts.review_request(record, spec.id),
                lambda value: validation.check_review(record, value),
                number,
                trim=lambda value, pid=spec.id: validation.without_own_agreements(
                    record, pid, value
                ),
            )
            for spec in self.present(record)
        ]
        after = record
        for outcome in self.batch("review", jobs, number):
            pid = outcome.job.spec.id
            self.not_repeated(record, pid, number, outcome)
            if outcome.failure:
                self.lost(outcome, "review", "review missing")
                continue
            self.save(f"rounds/{number}/{pid}.review.json", outcome.value.model_dump(mode="json"))
            after = after.with_review(pid, number, outcome.value)
            if outcome.removed:
                self.own_agreements.append(
                    {
                        "participant": pid,
                        "round": number,
                        "count": len(outcome.removed),
                        "targets": outcome.removed,
                    }
                )
            self.blind_spots += [
                {"participant": pid, "round": number, "text": text}
                for text in outcome.value.shared_blind_spots
            ]
        return after

    def not_repeated(self, record: Record, pid: str, number: int, outcome: _Outcome):
        """Serious challenges that a rejected review made and the accepted one left out."""
        stated = [
            (n, validation.stated_challenges(raw, self.emails, record))
            for n, raw in outcome.rejected
        ]
        accepted = [] if outcome.failure else outcome.value.challenges
        self.unrepeated += [
            {
                "raised_by": pid,
                "round": number,
                "attempt": attempt,
                **item.model_dump(mode="json", include={"target", "severity", "issue", "text"}),
            }
            for attempt, item in validation.unrepeated(stated, accepted, lambda x: (x.target,))
        ]

    def rebut(self, record: Record, number: int) -> Record:
        jobs = [
            self.job(
                "rebuttal",
                spec,
                prompts.rebuttal_request(record, spec.id, number),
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
            self.changes += withdrawals(pid, number, record, value)
        return after

    def present(self, record: Record):
        return [spec for spec in self.settings.participants if spec.id in record.members]


# ---------------------------------------------------------------- input checks


def _specs(settings: Settings) -> list[ParticipantSpec]:
    return [*settings.participants, settings.synthesizer, settings.auditor]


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
        validation.check_ledger(record, case.ledger)
    first = prompts.assessment_request(record)
    prompts.budget_check(first, settings.input_byte_budget)
    return case, settings, record, first


def _fault(exc: Exception) -> str:
    return f"The run stopped on {type(exc).__name__}"


def _packet_of(case: Case) -> tuple[str, bytes] | None:
    name = getattr(case, "packet_name", None)
    if name is None:
        return None
    if name not in PACKET_NAMES:
        raise TribunalError("Unknown packet file name")
    check_packet(name, case.packet_bytes, case)
    return name, case.packet_bytes


def validate_case(case: Case, settings: Settings) -> dict:
    """Everything that can be checked without calling a model."""
    _packet_of(case)
    case, settings, record, first = _prepare(case, settings)
    people = len(settings.participants)
    planned = people + 2 * people * settings.rounds + 2  # and the synthesis and its audit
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
        "planned_calls": planned,
        "most_calls": planned + 2,  # one repair and a second audit; retries not counted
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
    packet = _packet_of(case)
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
    start, begun = time.monotonic(), datetime.datetime.now(datetime.UTC)
    started = {
        "schema_version": SCHEMA_VERSION,
        "run_id": run_id,
        "version": __version__,
        "python": platform.python_version(),
        "started_at": begun.isoformat(),
        "code_fingerprint": code_fingerprint(),
    }
    write_new(folder / "run.json", encode(started))
    port = _Live(folder, settings, providers, cancel, begun)
    inquiry = _Inquiry(case, settings, run_id, port, packet)

    def close(status: str, failure: dict | None):
        (folder / PROGRESS).unlink(missing_ok=True)
        manifest = {
            **started,
            "status": status,
            "failure": failure,
            "simulated": inquiry.simulated,
            "failures": inquiry.failures,
            "dropped": [f["participant"] for f in inquiry.failures if f["stage"] == "assess"],
            "finished_at": port.now().isoformat(),
            "wall_seconds": round(time.monotonic() - start, 3),
            "artifacts": inventory(folder),
        }
        write_new(folder / MANIFEST, encode(manifest))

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
            kind, message = "internal", _fault(exc)
        else:
            kind, message = "cancelled", "The run was interrupted"
        port.release()  # every call of the interrupted stage has returned or been abandoned
        if stage == "close":
            (folder / f"events/{inquiry.events:03}.json").unlink(missing_ok=True)
        for name in CLOSING:
            (folder / name).unlink(missing_ok=True)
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
    manifest = checked_manifest(folder)
    artifacts = manifest["artifacts"]
    if inventory(folder) != artifacts:
        raise TribunalError("Artifact hash inventory mismatch")
    parents = {p.as_posix() for name in artifacts for p in PurePosixPath(name).parents}
    if any(
        p.is_dir() and p.relative_to(folder).as_posix() not in parents for p in folder.rglob("*")
    ):
        raise TribunalError("The run contains a directory that holds no artifact")
    last = _last_event(folder, manifest)
    case = Case.model_validate(load(folder / "case.json"))
    settings = Settings.model_validate(load(folder / "settings.json"))
    _prepare(case, settings)
    packets = [name for name in PACKET_NAMES if f"inputs/{name}" in artifacts]
    packet = None
    if packets:
        packet = packets[0], read(folder / "inputs" / packets[0])
        check_packet(*packet, case)
    failed = manifest["status"] == "failed"
    interrupted = failed and manifest["failure"]["kind"] in INTERRUPTED
    port = _Replay(folder, manifest, last if failed else None, interrupted)
    port.seen.add("run.json")
    if port.cut and float(manifest["wall_seconds"]) < settings.run_deadline_seconds - 1:
        raise TribunalError("The run did not last until the deadline it says it passed")
    inquiry = _Inquiry(case, settings, manifest["run_id"], port, packet)
    if manifest["simulated"] != inquiry.simulated:
        raise TribunalError("The manifest does not match the run")
    if failed:
        _replay_failed(inquiry, manifest, last)
        return {
            "status": "failed-run-artifacts-intact",
            "run_id": manifest["run_id"],
            "failure": manifest["failure"],
            "logical_replay": False,
            # The partial record was derived again from the raw replies, as far as the run got.
            "partial_replay": True,
            "authenticity_proven": False,
        }
    inquiry.execute()
    if extra := artifacts.keys() - port.seen:
        raise TribunalError(f"Artifact the protocol does not produce: {min(extra)}")
    if manifest["failures"] != inquiry.failures:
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


def _last_event(folder: Path, manifest: dict) -> str:
    """The closing event has to tell the same story as the manifest."""
    names = sorted(name for name in manifest["artifacts"] if name.startswith("events/"))
    if not names:
        raise TribunalError("The run has no events")
    closing = [
        name
        for name in names
        if (event := load(folder / name)).get("stage") == "close"
        and event.get("status") == "complete"
    ]
    event, failure = load(folder / names[-1]), manifest["failure"]
    if failure is None:
        if closing != names[-1:]:
            raise TribunalError("The manifest says the run completed, its events do not")
        return names[-1]
    if closing or set(CLOSING) & manifest["artifacts"].keys():
        raise TribunalError("The manifest says the run failed, but it holds a completed run")
    expected = {
        "sequence": int(Path(names[-1]).stem),
        "stage": "close",
        "status": "failed",
        "kind": failure["kind"],
        "during": failure["stage"],
    }
    if event != expected:
        raise TribunalError("The manifest and the last event disagree about the failure")
    return names[-1]


def _replay_failed(inquiry: _Inquiry, manifest: dict, last: str):
    """Re-derive what an unfinished run left behind; it must fail again, or stop where it stopped."""
    failure, ended = manifest["failure"], None
    try:
        inquiry.execute()
    except _Exhausted:
        pass
    except InquiryError as exc:
        ended = {"kind": exc.kind, "message": str(exc), "stage": inquiry.stage}
    except TribunalError:
        raise
    except Exception as exc:
        # A fault in this program that stopped the run stops its replay in the same way.
        if failure["message"] != _fault(exc):
            raise TribunalError("Replay stopped on a fault the run did not record") from None
    if failure["kind"] in INTERRUPTED:
        # Replay does not know when it was stopped and may see further losses in the last stage.
        known = inquiry.failures[: len(manifest["failures"])]
    else:
        known = inquiry.failures
        if ended is None or ended != failure:
            raise TribunalError("The recorded failure is not what the stored replies lead to")
    if known != manifest["failures"]:
        raise TribunalError("The manifest does not match the run")
    if inquiry.stage != failure["stage"]:
        raise TribunalError("The run did not stop in the stage its failure names")
    for name in manifest["artifacts"].keys() - inquiry.port.seen - {last}:
        # A call that was cut short may leave a file that replay did not get to. It is no part of any
        # record, but it has to belong to a call the protocol planned.
        match = LEFTOVER.fullmatch(name)
        if not match or match["call"] not in inquiry.planned:
            raise TribunalError(f"Artifact the protocol does not produce: {name}")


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
