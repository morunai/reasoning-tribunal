"""Verify the offline demonstrations against committed, explicitly synthetic expectations."""

import argparse
import json
import tempfile
from pathlib import Path

from reasoning_tribunal.contracts import Case, Document, ParticipantSpec, Settings
from reasoning_tribunal.evidence import canonical
from reasoning_tribunal.mock import MockProvider
from reasoning_tribunal.packet import load_case
from reasoning_tribunal.protocol import load_result, run_inquiry, verify_run

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


def mock(pid, model):
    return ParticipantSpec(id=pid, provider="mock", model=model)


SETTINGS = Settings(
    participants=[mock("mock_a", "mock-for"), mock("mock_b", "mock-against")],
    synthesizer=mock("synthesizer", "mock"),
    auditor=mock("auditor", "mock-auditor"),
)


def crossroads() -> Case:
    folder = EXAMPLES / "crossroads"
    return Case(
        question=(folder / "question.md").read_text(encoding="utf-8"),
        context=(folder / "context.md").read_text(encoding="utf-8"),
        documents=[
            Document(name=path.name, text=path.read_text(encoding="utf-8"))
            for path in sorted((folder / "documents").iterdir())
        ],
        synthetic=True,
    )


def examine(case: Case, store: Path) -> tuple[dict, str]:
    folder = run_inquiry(case, SETTINGS, store, providers=lambda spec: MockProvider())
    if verify_run(folder)["status"] != "verified":
        raise SystemExit("The demonstration run does not verify")
    report = (folder / "report.md").read_text(encoding="utf-8")
    return load_result(folder), report.replace(folder.name, "run-SYNTHETIC-EXAMPLE")


def summary(result: dict) -> dict:
    return {
        "synthetic": result["synthetic_input"],
        "simulated": result["simulated"],
        "degraded": result["degraded"],
        "premises": {item["ref"]: item["kind"] for item in result["ledger"]["items"]},
        "calculations": {
            c["id"]: {"value": c["value"], "unit": c["unit"]} for c in result["calculations"]
        },
        "positions": {p["id"]: p["answer"] and p["answer"]["text"] for p in result["participants"]},
        "findings": {
            key: {"status": item["status"], "floor": item["floor"]}
            for key, item in result["trace"]["findings"].items()
        },
        "standing_challenges": result["trace"]["standing_challenges"],
        "agreements": [
            [a["participant"], a["target"], a["state"]] for a in result["digest"]["agreements"]
        ],
        "classification_conflicts": [
            [p["ref"] for p in group["premises"]]
            for group in result["digest"]["classification_conflicts"]
        ],
        "synthesis_status": result["synthesis_status"],
        "answer": result["synthesis"]["answer"],
    }


def check(update=False):
    cases = {"queue-migration": load_case(EXAMPLES / "queue-migration"), "crossroads": crossroads()}
    for name, case in cases.items():
        with tempfile.TemporaryDirectory() as temporary:
            result, report = examine(case, Path(temporary) / "runs")
        produced = {
            "expected.json": canonical(summary(result)) + "\n",
            "expected-report.md": report,
        }
        for file, content in produced.items():
            path = EXAMPLES / name / file
            if update:
                path.write_text(content, encoding="utf-8")
            elif path.read_text(encoding="utf-8") != content:
                raise SystemExit(f"{name}/{file} differs from what the demo now produces")
        if result["synthesis"]["answer"] is not None:
            raise SystemExit("Scripted participants must never produce an answer")
        print(
            f"{name}: offline run verified, {len(result['ledger']['items'])} premises, "
            f"{len(result['calculations'])} calculations, "
            f"{len(json.loads(produced['expected.json'])['standing_challenges'])} standing challenges, "
            "inconclusive."
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update", action="store_true")
    check(parser.parse_args().update)
