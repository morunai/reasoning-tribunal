import runpy
from pathlib import Path


def test_committed_demo_expectations():
    script = Path(__file__).resolve().parents[1] / "scripts/check_demo.py"
    runpy.run_path(str(script))["check"]()


def test_release_hygiene():
    script = Path(__file__).resolve().parents[1] / "scripts/audit_release.py"
    runpy.run_path(str(script))["audit"]()
