"""Verify the full offline demonstration against committed, explicitly synthetic expectations."""

import argparse
import json
import tempfile
from pathlib import Path

from reasoning_tribunal.engine import run, verify
from reasoning_tribunal.evidence import canonical

ROOT = Path(__file__).resolve().parents[1]


def check(update=False):
    example = ROOT / "examples/queue-migration"
    with tempfile.TemporaryDirectory() as temporary:
        folder = run(example, Path(temporary) / "runs")
        assert verify(folder)["status"] == "verified"
        report = json.loads((folder / "report.json").read_text())
        expected = {
            "synthetic": report["evidence"]["packet"]["synthetic"],
            "mock": report["mock"],
            "evidence_count": len(report["evidence"]["packet"]["evidence"]),
            "calculations": {
                c["id"]: {"value": c["value"], "unit": c["unit"]} for c in report["calculations"]
            },
            "fixture_choices": [
                a["assessment"]["recommended_alternative"] for a in report["assessments"]
            ],
            "recommendation": report["synthesis"]["recommendation"],
        }
        normalized = (
            (folder / "report.md").read_text().replace(folder.name, "run-SYNTHETIC-EXAMPLE")
        )
        # The evidence hash is stable for a fixed source packet and source bytes.
        if update:
            (example / "expected.json").write_text(canonical(expected) + "\n")
            (example / "expected-report.md").write_text(normalized)
        else:
            assert expected == json.loads((example / "expected.json").read_text())
            assert normalized == (example / "expected-report.md").read_text()
        print(
            f"Offline demo verified: {expected['evidence_count']} evidence entries, "
            f"{len(expected['calculations'])} calculations, fixture choices "
            f"{'/'.join(map(str, expected['fixture_choices']))}, "
            f"recommendation {expected['recommendation'] or 'inconclusive'}."
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update", action="store_true")
    check(parser.parse_args().update)
