"""One-way phase barrier: freeze -> all initial assessments -> challenge -> synthesis."""

import datetime
import json
import os
import platform
import uuid
from decimal import Decimal
from pathlib import Path, PurePosixPath

from . import __version__
from .calculations import calculate, units
from .evidence import TribunalError, canonical, digest, load_packet, structured
from .models import Assessment, Review, RunConfig, Synthesis, default_config
from .prompts import budget_check, request_for
from .providers import Router, validate_endpoint
from .report import render

LIMITATIONS = [
    "Matching excerpts and hashes establish byte provenance, not external truth or neutral selection.",
    "Stateless request isolation is enforced in this process; shared training, provider-side state and prompt injection remain risks.",
    "The context admission check is a conservative byte heuristic, not a model-specific token guarantee.",
    "Numeric-claim validation covers structured claims only; unsupported numbers or causal claims in prose need human review.",
    "A synthesizer can misunderstand evidence or privilege consensus despite instructions; no objective correctness proof is provided.",
    "Artifacts are access-controlled local files, not encrypted, signed or protected from their owner.",
]


def build_evidence(packet, files, sources, packet_name):
    return {
        "packet": packet.model_dump(mode="json"),
        "sources": sources,
        "source_texts": {name: data.decode("utf-8") for name, data in sorted(files.items())},
        "original_packet_name": packet_name,
    }


def write_new(path: Path, data: bytes):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with path.open("xb") as handle:
        os.chmod(path, 0o600)
        handle.write(data)
    os.chmod(path, 0o400)


def save_json(path: Path, data):
    write_new(path, (canonical(data) + "\n").encode())


def code_fingerprint():
    base = Path(__file__).parent
    return {file.name: digest(file.read_bytes()) for file in sorted(base.glob("*.py"))}


def validate_assessment(value: Assessment, packet, calculations):
    evidence = {e.id: e for e in packet.evidence}
    options = {a.id for a in packet.alternatives}
    if value.recommended_alternative is not None and value.recommended_alternative not in options:
        raise TribunalError("Assessment names an unknown alternative")
    for key in value.supporting_evidence_ids:
        if key not in evidence or evidence[key].kind == "unknown":
            raise TribunalError("Assessment has unsupported evidence IDs")
    for key in value.assumption_ids:
        if key not in evidence or evidence[key].kind != "assumption":
            raise TribunalError("Assessment misclassifies an assumption")
    results = {item["id"]: item for item in calculations}
    relied_on = {k for k in value.supporting_evidence_ids if evidence[k].kind == "assumption"}
    for claim in value.numeric_claims:
        result = results.get(claim.calculation_id)
        if (
            result is None
            or Decimal(result["value"]) != claim.value
            or units(result["unit"]) != units(claim.unit)
        ):
            raise TribunalError("Assessment contains an unsupported numeric claim")
        relied_on |= {k for k, kind in result["input_statuses"].items() if kind == "assumption"}
    # Citing an assumption as support, or a result computed from one, must not hide it.
    if relied_on - set(value.assumption_ids):
        raise TribunalError("Assessment relies on undeclared assumptions")


def validate_review(value: Review, packet, assessor_ids):
    ids = {e.id for e in packet.evidence}
    for finding in value.findings:
        if finding.target_assessor is not None and finding.target_assessor not in assessor_ids:
            raise TribunalError("Review names an unknown assessor")
        if any(key not in ids for key in finding.evidence_ids):
            raise TribunalError("Review names unknown evidence")


def validate_synthesis(value: Synthesis, packet):
    if value.recommendation is not None and value.recommendation not in {
        a.id for a in packet.alternatives
    }:
        raise TribunalError("Synthesis names an unknown alternative")


def prepare(path: Path, config: RunConfig):
    packet, files, sources = load_packet(path)
    packet_name = next(iter(files))
    evidence = build_evidence(packet, files, sources, packet_name)
    calculations = calculate(packet)
    initial = request_for("assessment", evidence, calculations)
    budget_check(initial, config)
    return packet, files, evidence, calculations, initial


def seal_manifest(folder: Path, metadata: dict):
    files = {}
    for path in sorted(folder.rglob("*")):
        if path.is_file() and path != folder / "manifest.json":
            files[path.relative_to(folder).as_posix()] = digest(path.read_bytes())
    save_json(folder / "manifest.json", {**metadata, "artifacts": files})


def run(
    path: Path, runs: Path, config: RunConfig | None = None, online: bool = False, provider=None
):
    # Pydantic does not re-validate on attribute assignment; never trust a mutated object.
    config = RunConfig.model_validate((config or default_config()).model_dump())
    specs = [*config.assessors, config.reviewer, config.synthesizer]
    live = any(s.provider != "mock" for s in specs)
    if live and not online:
        raise TribunalError(
            "Live providers require --online; selected evidence will be sent to configured endpoints"
        )
    if live and any(s.provider == "mock" for s in specs):
        raise TribunalError(
            "Mixed mock/live runs are rejected to avoid misleading assessment labels"
        )
    for spec in specs:
        if spec.base_url:
            validate_endpoint(spec.base_url)
    packet, files, evidence, calculations, initial = prepare(path, config)
    provider = provider or Router()
    runs.mkdir(parents=True, exist_ok=True, mode=0o700)
    # Unique, exclusive directory; never resume or overwrite an existing run.
    run_id = "run-" + uuid.uuid4().hex
    folder = runs / run_id
    folder.mkdir(mode=0o700)
    metadata = {
        "schema_version": "1",
        "run_id": run_id,
        "status": "running",
        "version": __version__,
        "python": platform.python_version(),
        "started_at": datetime.datetime.now(datetime.UTC).isoformat(),
        "mock": not live,
        "code_fingerprint": code_fingerprint(),
        "calls": [],
    }
    sequence = 0

    def event(phase, status):
        nonlocal sequence
        sequence += 1
        save_json(
            folder / "events" / f"{sequence:03}.json",
            {"sequence": sequence, "phase": phase, "status": status},
        )

    def invoke(spec, request, name, schema):
        admission = budget_check(request, config)
        save_json(folder / f"{name}.request.json", request.payload())
        call = {
            "name": name,
            "spec": spec.model_dump(mode="json"),
            "admission": admission,
            "request_sha256": digest(canonical(request.payload()).encode()),
            "status": "started",
        }
        metadata["calls"].append(call)
        event(name, "started")
        raw = provider.complete(spec, request, config)
        if not isinstance(raw, str) or len(raw.encode()) > 2_000_000:
            raise TribunalError("Provider output exceeds supported size/type")
        write_new(folder / f"{name}.response.txt", raw.encode())
        parsed = schema.model_validate(structured(raw, ".json"))
        call["status"] = "received"
        return parsed

    try:
        for name, data in files.items():
            write_new(folder / "inputs" / name, data)
        save_json(folder / "config.json", config.model_dump(mode="json"))
        save_json(folder / "evidence.json", evidence)
        save_json(folder / "calculations.json", calculations)
        event("freeze", "complete")
        assessments = []
        for spec in config.assessors:
            name = "assessment-" + spec.id
            value = invoke(spec, initial, name, Assessment)
            validate_assessment(value, packet, calculations)
            assessment = {"assessor_id": spec.id, "assessment": value.model_dump(mode="json")}
            save_json(folder / f"{name}.json", assessment)
            assessments.append(assessment)
            metadata["calls"][-1]["status"] = "sealed"
            event(name, "sealed")
        # No review/synthesis request is constructed before every initial response is sealed.
        event("initial-barrier", "complete")
        review = invoke(
            config.reviewer,
            request_for("review", evidence, calculations, assessments),
            "review",
            Review,
        )
        validate_review(review, packet, {s.id for s in config.assessors})
        save_json(folder / "review.json", review.model_dump(mode="json"))
        metadata["calls"][-1]["status"] = "sealed"
        event("review", "sealed")
        synthesis = invoke(
            config.synthesizer,
            request_for(
                "synthesis", evidence, calculations, assessments, review.model_dump(mode="json")
            ),
            "synthesis",
            Synthesis,
        )
        validate_synthesis(synthesis, packet)
        save_json(folder / "synthesis.json", synthesis.model_dump(mode="json"))
        metadata["calls"][-1]["status"] = "sealed"
        event("synthesis", "sealed")
        report = {
            "run_id": run_id,
            "mock": not live,
            "evidence": evidence,
            "evidence_sha256": digest((folder / "evidence.json").read_bytes()),
            "calculations": calculations,
            "assessments": assessments,
            "review": review.model_dump(mode="json"),
            "synthesis": synthesis.model_dump(mode="json"),
            "limitations": LIMITATIONS,
        }
        save_json(folder / "report.json", report)
        write_new(folder / "report.md", render(report).encode())
        metadata["status"] = "complete"
        event("run", "complete")
    except Exception as exc:
        # Preserve failed attempts. Do not expose arbitrary provider exception text, keys or payloads.
        metadata["status"] = "failed"
        metadata["failure_type"] = type(exc).__name__
        event("run", "failed")
        seal_manifest(folder, metadata)
        if isinstance(exc, TribunalError):
            raise TribunalError(f"{exc}; failed run: {run_id}") from exc
        raise TribunalError(f"Run failed ({type(exc).__name__}); retained as {run_id}") from exc
    seal_manifest(folder, metadata)
    return folder


def verify(folder: Path) -> dict:
    if folder.is_symlink() or not folder.is_dir():
        raise TribunalError("Run must be a regular directory")
    manifest = json.loads((folder / "manifest.json").read_text())
    actual = {}
    for path in folder.rglob("*"):
        if path.is_symlink():
            raise TribunalError("Symlink in run artifacts")
        if path.is_file() and path != folder / "manifest.json":
            actual[path.relative_to(folder).as_posix()] = digest(path.read_bytes())
    if actual != manifest["artifacts"]:
        raise TribunalError("Artifact hash inventory mismatch")
    if manifest["status"] == "failed":
        return {"status": "failed-run-artifacts-intact", "logical_replay": False}
    if manifest["status"] != "complete":
        raise TribunalError("Run is incomplete")
    config = RunConfig.model_validate_json((folder / "config.json").read_text())
    specs = [*config.assessors, config.reviewer, config.synthesizer]
    if manifest["mock"] != all(spec.provider == "mock" for spec in specs):
        raise TribunalError("Provider mode metadata mismatch")
    stored = json.loads((folder / "evidence.json").read_text())
    name = stored["original_packet_name"]
    if not isinstance(name, str) or PurePosixPath(name).name != name or name in {"", ".", ".."}:
        raise TribunalError("Stored packet name must be a plain file name")
    packet, files, sources = load_packet(folder / "inputs" / name)
    evidence = build_evidence(packet, files, sources, stored["original_packet_name"])
    calculations = calculate(packet)
    if evidence != stored or calculations != json.loads((folder / "calculations.json").read_text()):
        raise TribunalError("Evidence/calculation replay mismatch")
    assessments = []
    requests = []
    initial = request_for("assessment", evidence, calculations)
    for spec in config.assessors:
        name = "assessment-" + spec.id
        value = Assessment.model_validate(
            structured((folder / f"{name}.response.txt").read_text(), ".json")
        )
        validate_assessment(value, packet, calculations)
        record = {"assessor_id": spec.id, "assessment": value.model_dump(mode="json")}
        if record != json.loads((folder / f"{name}.json").read_text()):
            raise TribunalError("Sealed assessment does not match raw response")
        requests.append((name, initial))
        assessments.append(record)
    review = Review.model_validate(
        structured((folder / "review.response.txt").read_text(), ".json")
    )
    validate_review(review, packet, {s.id for s in config.assessors})
    if review.model_dump(mode="json") != json.loads((folder / "review.json").read_text()):
        raise TribunalError("Sealed review mismatch")
    requests.append(("review", request_for("review", evidence, calculations, assessments)))
    synthesis = Synthesis.model_validate(
        structured((folder / "synthesis.response.txt").read_text(), ".json")
    )
    validate_synthesis(synthesis, packet)
    if synthesis.model_dump(mode="json") != json.loads((folder / "synthesis.json").read_text()):
        raise TribunalError("Sealed synthesis mismatch")
    requests.append(
        (
            "synthesis",
            request_for(
                "synthesis", evidence, calculations, assessments, review.model_dump(mode="json")
            ),
        )
    )
    if len(manifest["calls"]) != len(requests):
        raise TribunalError("Call metadata mismatch")
    for (name, request), call, spec in zip(requests, manifest["calls"], specs, strict=True):
        if json.loads((folder / f"{name}.request.json").read_text()) != request.payload():
            raise TribunalError("Request isolation/context replay mismatch")
        admission = budget_check(request, config)
        if call != {
            "name": name,
            "spec": spec.model_dump(mode="json"),
            "admission": admission,
            "request_sha256": digest(canonical(request.payload()).encode()),
            "status": "sealed",
        }:
            raise TribunalError("Call metadata mismatch")
    expected_events = [("freeze", "complete")]
    for spec in config.assessors:
        expected_events.extend(
            [("assessment-" + spec.id, "started"), ("assessment-" + spec.id, "sealed")]
        )
    expected_events += [
        ("initial-barrier", "complete"),
        ("review", "started"),
        ("review", "sealed"),
        ("synthesis", "started"),
        ("synthesis", "sealed"),
        ("run", "complete"),
    ]
    events = [json.loads(path.read_text()) for path in sorted((folder / "events").glob("*.json"))]
    if events != [
        {"sequence": i, "phase": phase, "status": status}
        for i, (phase, status) in enumerate(expected_events, 1)
    ]:
        raise TribunalError("Phase barrier event replay mismatch")
    report = json.loads((folder / "report.json").read_text())
    expected = {
        "run_id": manifest["run_id"],
        "mock": manifest["mock"],
        "evidence": evidence,
        "evidence_sha256": digest((folder / "evidence.json").read_bytes()),
        "calculations": calculations,
        "assessments": assessments,
        "review": review.model_dump(mode="json"),
        "synthesis": synthesis.model_dump(mode="json"),
        "limitations": LIMITATIONS,
    }
    if report != expected or render(report) != (folder / "report.md").read_text():
        raise TribunalError("Rendered/structured report replay mismatch")
    return {
        "status": "verified",
        "logical_replay": True,
        "same_code": manifest["code_fingerprint"] == code_fingerprint(),
        "authenticity_proven": False,
    }
