import json
import os

import pytest
from typer.testing import CliRunner

from reasoning_tribunal.cli import app
from reasoning_tribunal.engine import prepare, run, verify
from reasoning_tribunal.evidence import TribunalError, canonical, digest
from reasoning_tribunal.models import default_config
from reasoning_tribunal.providers import MockProvider


class RecordingProvider(MockProvider):
    def __init__(self, fail_at=None, mutate=None):
        self.requests = []
        self.fail_at = fail_at
        self.mutate = mutate

    def complete(self, spec, request, config):
        self.requests.append((spec, request))
        if len(self.requests) == self.fail_at:
            raise RuntimeError("secret-value-that-must-not-be-logged")
        result = super().complete(spec, request, config)
        if self.mutate and request.role == "assessment":
            data = json.loads(result)
            self.mutate(data)
            return json.dumps(data)
        return result


def test_context_budget_fails_before_provider_call(example, tmp_path):
    config = default_config().model_copy(update={"input_token_budget": 1024})
    provider = RecordingProvider()
    with pytest.raises(TribunalError, match="Context budget"):
        run(example, tmp_path / "runs", config, provider=provider)
    assert not provider.requests
    assert not (tmp_path / "runs").exists()


def test_independent_request_barrier_and_readonly_artifacts(example, tmp_path):
    provider = RecordingProvider()
    folder = run(example, tmp_path / "runs", provider=provider)
    requests = [request for _, request in provider.requests]
    assert [r.role for r in requests] == ["assessment", "assessment", "review", "synthesis"]
    assert requests[0].payload() == requests[1].payload()
    assert "sealed_assessments" not in json.loads(requests[0].user)
    assert "sealed_assessments" in json.loads(requests[2].user)
    assert "adversarial_review" in json.loads(requests[3].user)
    events = [json.loads(p.read_text()) for p in sorted((folder / "events").glob("*"))]
    barrier = next(i for i, e in enumerate(events) if e["phase"] == "initial-barrier")
    assert all(
        e["status"] == "sealed"
        for e in events[:barrier]
        if e["phase"].startswith("assessment") and e["status"] != "started"
    )
    assert next(i for i, e in enumerate(events) if e["phase"] == "review") > barrier
    assert (folder / "report.md").stat().st_mode & 0o777 == 0o400
    assert folder.stat().st_mode & 0o777 == 0o700
    assert verify(folder)["status"] == "verified"


@pytest.mark.parametrize("fail_at", [1, 2, 3, 4])
def test_provider_failure_retained_without_final_report(example, tmp_path, fail_at):
    provider = RecordingProvider(fail_at=fail_at)
    with pytest.raises(TribunalError) as error:
        run(example, tmp_path / "runs", provider=provider)
    assert "secret-value" not in str(error.value)
    folder = next((tmp_path / "runs").iterdir())
    assert not (folder / "report.md").exists()
    assert verify(folder)["status"] == "failed-run-artifacts-intact"
    assert "secret-value" not in (folder / "manifest.json").read_text()
    assert len(provider.requests) == fail_at


@pytest.mark.parametrize("mutation", ["option", "evidence", "assumption", "number", "field"])
def test_invalid_assessment_fails_before_next_assessor(example, tmp_path, mutation):
    def mutate(value):
        if mutation == "option":
            value["recommended_alternative"] = "NO_SUCH_OPTION"
        elif mutation == "evidence":
            value["supporting_evidence_ids"] = ["E_reliability"]
        elif mutation == "assumption":
            value["assumption_ids"] = ["E_jobs"]
        elif mutation == "number":
            value["numeric_claims"][0]["value"] = "999999"
        else:
            value["chain_of_thought"] = "not allowed by schema"

    provider = RecordingProvider(mutate=mutate)
    with pytest.raises(TribunalError):
        run(example, tmp_path / "runs", provider=provider)
    assert len(provider.requests) == 1


def test_mock_conflict_and_inconclusive_result(example, tmp_path):
    folder = run(example, tmp_path / "runs")
    result = json.loads((folder / "report.json").read_text())
    assert [a["assessment"]["recommended_alternative"] for a in result["assessments"]] == ["B", "C"]
    assert result["synthesis"]["recommendation"] is None
    assert "SIMULATED OFFLINE OUTPUT" in (folder / "report.md").read_text()
    assert result["mock"] is True
    assert (folder / "inputs/sources/operations.md").read_bytes() == (
        example / "sources/operations.md"
    ).read_bytes()


def test_hash_tampering_detected(example, tmp_path):
    folder = run(example, tmp_path / "runs")
    report = folder / "report.md"
    os.chmod(report, 0o600)
    report.write_text("changed")
    with pytest.raises(TribunalError, match="hash inventory"):
        verify(folder)


def test_semantic_replay_rejects_refingerprinted_context(example, tmp_path):
    folder = run(example, tmp_path / "runs")
    request = folder / "assessment-cost.request.json"
    os.chmod(request, 0o600)
    request.write_text('{"role":"assessment","system":"altered","user":"{}"}')
    manifest_path = folder / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["artifacts"][request.name] = digest(request.read_bytes())
    os.chmod(manifest_path, 0o600)
    manifest_path.write_text(canonical(manifest))
    with pytest.raises(TribunalError, match="isolation/context"):
        verify(folder)


def test_original_changes_do_not_change_frozen_run(example, tmp_path):
    folder = run(example, tmp_path / "runs")
    (example / "sources/operations.md").write_text("changed after run")
    assert verify(folder)["status"] == "verified"


def test_repeated_runs_new_ids_same_reasoning_payload(example, tmp_path):
    first = run(example, tmp_path / "runs")
    second = run(example, tmp_path / "runs")
    assert first != second
    a = json.loads((first / "report.json").read_text())
    b = json.loads((second / "report.json").read_text())
    for key in ("assessments", "review", "synthesis", "calculations", "evidence"):
        assert a[key] == b[key]


def test_remote_requires_explicit_opt_in(example, tmp_path):
    config = default_config()
    config.assessors[0].provider = "openai"
    with pytest.raises(TribunalError, match="--online"):
        run(example, tmp_path / "runs", config)
    with pytest.raises(TribunalError, match="Mixed"):
        run(example, tmp_path / "runs", config, online=True)


def test_cli_end_to_end(example, tmp_path):
    runner = CliRunner()
    runs = str(tmp_path / "runs")
    assert runner.invoke(app, ["validate", str(example)]).exit_code == 0
    result = runner.invoke(app, ["run", str(example), "--runs", runs])
    assert result.exit_code == 0, result.output
    run_id = json.loads(result.stdout)["run_id"]
    assert runner.invoke(app, ["verify", run_id, "--runs", runs]).exit_code == 0
    report = runner.invoke(app, ["report", run_id, "--runs", runs, "--as-json"])
    assert json.loads(report.stdout)["synthesis"]["recommendation"] is None
    assert runner.invoke(app, ["report", "../invalid", "--runs", runs]).exit_code == 1


def test_later_context_overflow_preserves_initials_without_review_call(example, tmp_path):
    from reasoning_tribunal.prompts import budget_check

    config = default_config()
    *_, initial = prepare(example, config)
    config.input_token_budget = budget_check(initial, config)["estimated_input_tokens"] + 500
    provider = RecordingProvider()
    with pytest.raises(TribunalError, match="Context budget exceeded"):
        run(example, tmp_path / "runs", config, provider=provider)
    assert len(provider.requests) == 2
    folder = next((tmp_path / "runs").iterdir())
    assert (folder / "assessment-cost.json").exists()
    assert (folder / "assessment-control.json").exists()
    assert not (folder / "review.request.json").exists()
    assert verify(folder)["status"] == "failed-run-artifacts-intact"


def test_metadata_mode_cannot_be_relabeled_as_live(example, tmp_path):
    folder = run(example, tmp_path / "runs")
    path = folder / "manifest.json"
    manifest = json.loads(path.read_text())
    manifest["mock"] = False
    os.chmod(path, 0o600)
    path.write_text(canonical(manifest))
    with pytest.raises(TribunalError, match="Provider mode"):
        verify(folder)


def test_report_escapes_untrusted_html_and_links(example, data, tmp_path):
    from .conftest import save_packet

    data["question"] = "<script>alert(1)</script> [link](https://example.invalid)"
    save_packet(example, data)
    folder = run(example, tmp_path / "runs")
    text = (folder / "report.md").read_text()
    assert "<script>" not in text
    assert "\\[link\\]" in text


def test_unanimous_fixture_choices_do_not_force_a_recommendation(example, tmp_path):
    config = default_config()
    config.assessors[1].model = config.assessors[0].model
    folder = run(example, tmp_path / "runs", config)
    report = json.loads((folder / "report.json").read_text())
    assert [a["assessment"]["recommended_alternative"] for a in report["assessments"]] == ["B", "B"]
    assert report["synthesis"]["recommendation"] is None
    assert "No choice disagreement" in report["synthesis"]["disagreements"][0]
    assert "conflict" not in report["synthesis"]["rationale"]


def test_report_renders_terminal_control_characters_as_text():
    from reasoning_tribunal.report import text

    assert "\x1b" not in text("synthetic \x1b[31m control")
    assert r"U\+001B" in text("synthetic \x1b[31m control")


@pytest.mark.parametrize("route", ["support", "numeric_claim"])
def test_assessment_cannot_hide_assumptions(example, tmp_path, route):
    def mutate(value):
        value["assumption_ids"] = []
        if route == "support":
            value["supporting_evidence_ids"] = ["E_managed_migration"]
            value["numeric_claims"] = []

    provider = RecordingProvider(mutate=mutate)
    with pytest.raises(TribunalError, match="undeclared assumptions"):
        run(example, tmp_path / "runs", provider=provider)
    assert len(provider.requests) == 1


def test_assessor_ids_unique_ignoring_case():
    from pydantic import ValidationError

    config = default_config().model_dump()
    config["assessors"][0]["id"] = "Control"
    with pytest.raises(ValidationError, match="ignoring case"):
        type(default_config()).model_validate(config)


def test_verify_rejects_path_like_stored_packet_name(example, tmp_path):
    folder = run(example, tmp_path / "runs")
    path = folder / "evidence.json"
    stored = json.loads(path.read_text())
    stored["original_packet_name"] = "../../outside.json"
    os.chmod(path, 0o600)
    path.write_text(canonical(stored) + "\n")
    manifest_path = folder / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["artifacts"]["evidence.json"] = digest(path.read_bytes())
    os.chmod(manifest_path, 0o600)
    manifest_path.write_text(canonical(manifest))
    with pytest.raises(TribunalError, match="plain file name"):
        verify(folder)


def test_report_lists_calculation_input_classifications_readably(example, tmp_path):
    text = (run(example, tmp_path / "runs") / "report.md").read_text()
    assert "inputs: E\\_managed\\_migration \\(assumption\\), E\\_rate \\(assumption\\)" in text
    assert "\\{'" not in text
