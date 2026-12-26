import json

import pytest
from pydantic import ValidationError

from reasoning_tribunal.evidence import TribunalError, digest, load_packet, structured
from reasoning_tribunal.models import Packet

from .conftest import save_packet


def test_source_hash_and_locators_preserved(example):
    packet, files, sources = load_packet(example)
    assert packet.synthetic
    assert sources[0]["sha256"] == digest(files["sources/operations.md"])
    assert packet.evidence[0].locators[0].start_line == 3
    assert packet.evidence[0].kind == "source_fact"


@pytest.mark.parametrize(
    "mutation",
    [
        "duplicate",
        "missing_locator",
        "missing_source",
        "source_cycle",
        "nonfinite",
        "unknown_numeric",
        "extra",
    ],
)
def test_schema_rejects_ambiguity(data, mutation):
    if mutation == "duplicate":
        data["evidence"][1]["id"] = data["evidence"][0]["id"]
    elif mutation == "missing_locator":
        data["evidence"][0]["locators"] = []
    elif mutation == "missing_source":
        data["evidence"][0]["locators"][0]["source_id"] = "missing"
    elif mutation == "source_cycle":
        data["sources"][0]["parent_ids"] = ["S2"]
        data["sources"][1]["parent_ids"] = ["S1"]
    elif mutation == "nonfinite":
        data["evidence"][0]["value"] = "NaN"
    elif mutation == "unknown_numeric":
        data["evidence"][0]["kind"] = "unknown"
    else:
        data["invented_field"] = True
    with pytest.raises(ValidationError):
        Packet.model_validate(data)


@pytest.mark.parametrize("mutation", ["excerpt", "range", "traversal", "symlink", "oversized"])
def test_ingestion_fails_closed(example, data, mutation):
    if mutation == "excerpt":
        data["evidence"][0]["locators"][0]["excerpt"] = "not in this source"
    elif mutation == "range":
        data["evidence"][0]["locators"][0]["end_line"] = 900
    elif mutation == "traversal":
        data["sources"][0]["path"] = "../outside.md"
    elif mutation == "symlink":
        source = example / "sources/operations.md"
        target = example / "other.md"
        source.rename(target)
        source.symlink_to(target)
    else:
        (example / "sources/operations.md").write_bytes(b"x" * 1000001)
    save_packet(example, data)
    with pytest.raises(TribunalError):
        load_packet(example)


@pytest.mark.parametrize("suffix", [".json", ".yaml"])
def test_duplicate_keys_rejected(suffix):
    raw = '{"a": 1, "a": 2}' if suffix == ".json" else "a: 1\na: 2"
    with pytest.raises(TribunalError, match="Duplicate"):
        structured(raw, suffix)


@pytest.mark.parametrize("suffix", [".yaml", ".md"])
def test_json_yaml_markdown_equivalence(example, data, suffix):
    import yaml

    (example / "packet.json").unlink()
    document = yaml.safe_dump(data)
    if suffix == ".md":
        document = (
            "---\n" + document + "---\n# Synthetic notes\nThis body remains in the context.\n"
        )
    (example / ("packet" + suffix)).write_text(document)
    packet, files, _ = load_packet(example)
    assert packet == Packet.model_validate(data)
    if suffix == ".md":
        assert b"This body remains" in files["packet.md"]


def test_ambiguous_packet_files_rejected(example):
    (example / "packet.yaml").write_text("{}")
    with pytest.raises(TribunalError):
        load_packet(example)


def test_assumptions_not_promoted(example):
    packet, _, _ = load_packet(example)
    assert next(e for e in packet.evidence if e.id == "E_rate").kind == "assumption"


def test_decimal_json_inputs_do_not_round_through_float(example, data):
    # E_stress is an unlocated assumption, so its value is not bound to an excerpt.
    index = next(i for i, e in enumerate(data["evidence"]) if e["id"] == "E_stress")
    data["evidence"][index]["value"] = "0.123456789012345678"
    raw = json.dumps(data).replace('"0.123456789012345678"', "0.123456789012345678")
    (example / "packet.json").write_text(raw)
    packet, _, _ = load_packet(example)
    assert str(packet.evidence[index].value) == "0.123456789012345678"


def test_nested_manifest_source_is_in_hash_inventory(example, data, tmp_path):
    from reasoning_tribunal.engine import run, verify

    data["sources"].append(
        {"id": "S3", "path": "sources/manifest.json", "description": "Synthetic JSON source"}
    )
    (example / "sources/manifest.json").write_text('{"synthetic":true}')
    save_packet(example, data)
    folder = run(example, tmp_path / "runs")
    manifest = json.loads((folder / "manifest.json").read_text())
    assert "inputs/sources/manifest.json" in manifest["artifacts"]
    assert verify(folder)["status"] == "verified"


def test_shared_lineage_dag_is_valid_without_exponential_retraversal(data):
    # A dense but acyclic provenance graph: each source derives from earlier sources.
    # Shared origins must stay visible without recursively expanding every path.
    for i in range(3, 43):
        data["sources"].append(
            {
                "id": f"S{i}",
                "path": f"sources/synthetic-{i}.md",
                "description": "Synthetic shared-lineage fixture",
                "parent_ids": [f"S{j}" for j in range(1, i)],
            }
        )
    assert len(Packet.model_validate(data).sources) == 42


@pytest.mark.parametrize("value", ["9000", "90", "901"])
def test_source_fact_value_must_appear_in_excerpt(example, data, value):
    # The excerpt reads "Legacy hosting costs 900 USD per month."; a different number
    # must not inherit source-backed status just because the quote itself matches.
    next(e for e in data["evidence"] if e["id"] == "E_legacy_host")["value"] = value
    save_packet(example, data)
    with pytest.raises(TribunalError, match="not found in its excerpts"):
        load_packet(example)


def test_source_fact_value_accepts_digit_grouping(example):
    # E_jobs is 4000000 while the excerpt writes 4,000,000.
    packet, _, _ = load_packet(example)
    assert next(e for e in packet.evidence if e.id == "E_jobs").value == 4000000
