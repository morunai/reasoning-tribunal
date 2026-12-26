import json
import shutil
from pathlib import Path

import pytest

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
