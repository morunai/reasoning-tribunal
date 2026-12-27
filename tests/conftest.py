import json
import os
import shutil
from pathlib import Path

import pytest

from reasoning_tribunal.contracts import Case, Document, ParticipantSpec, Settings
from reasoning_tribunal.evidence import canonical, digest

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def example(tmp_path):
    target = tmp_path / "example"
    shutil.copytree(ROOT / "examples/queue-migration", target)
    return target


@pytest.fixture
def data(example):
    return json.loads((example / "packet.json").read_text())


def save_packet(example, data):
    (example / "packet.json").write_text(json.dumps(data))


@pytest.fixture
def case():
    """Synthetic: invented people, one reported event, one belief, one document with numbers."""
    return Case(
        question="Should Orla leave the fictional choir because Teodric dislikes her?",
        context="Teodric left rehearsal early on Friday.\n\nHe obviously can’t stand me.\nI am unhappy with the current schedule.",
        documents=[
            Document(
                name="minutes.md",
                text="Synthetic minutes.\nThe choir has 1,500 members – and 12 altos.",
            )
        ],
        synthetic=True,
    )


def mock_spec(pid, model="mock-for", provider="mock"):
    return ParticipantSpec(id=pid, provider=provider, model=model)


def make_settings(**changes):
    values = {
        "participants": [mock_spec("ada", "mock-for"), mock_spec("bo", "mock-against")],
        "synthesizer": mock_spec("synth_x", "mock"),
        "auditor": mock_spec("audit_x", "mock-auditor"),
    }
    return Settings(**{**values, **changes})


def tamper(folder, name, data: bytes):
    """Rewrite an artifact and its hash, as someone covering their tracks would."""
    path = folder / name
    os.chmod(path, 0o600)
    path.write_bytes(data)
    manifest_path = folder / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["artifacts"][name] = digest(data)
    os.chmod(manifest_path, 0o600)
    manifest_path.write_text(canonical(manifest))
