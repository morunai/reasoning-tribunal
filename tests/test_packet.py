import json

import pytest
import yaml

from reasoning_tribunal.contracts import GROUNDING_KINDS
from reasoning_tribunal.evidence import TribunalError
from reasoning_tribunal.mock import MockProvider
from reasoning_tribunal.packet import load_case
from reasoning_tribunal.protocol import run_inquiry, validate_case, verify_run

from .conftest import make_settings, save_packet, tamper


def items(case):
    return {item.text.split(" ")[0]: item for item in case.ledger.items}


def test_packet_becomes_a_case(example):
    case = load_case(example)
    assert case.synthetic and case.mode == "decision_review"
    assert [d.name for d in case.documents] == ["sources-operations.md", "sources-review.md"]
    assert case.documents[0].text == (example / "sources/operations.md").read_text()
    assert "- B: Migrate to a managed queue" in case.question
    assert "All numbers and reports are synthetic." in case.context
    kinds = {key: item.kind for key, item in items(case).items()}
    assert kinds["E_jobs"] == kinds["E_burden"] == "document_statement"
    assert kinds["E_rate"] == "implied_assumption" and kinds["E_rate"] not in GROUNDING_KINDS
    assert kinds["E_reliability"] == "open_question"
    assert kinds["E_preferences"] == "stated_value"
    assert kinds["E_deadline"] == "constraint"
    assert {q.id: q.kind for q in case.quantities}["E_legacy_hours"] == "supplied"
    checked = validate_case(case, make_settings())
    results = {c["id"]: c for c in checked["calculations"]}
    assert results["K_managed_first_year"]["value"] == "25200"
    assert results["K_managed_first_year"]["input_statuses"]["E_rate"] == "assumption"


def test_packet_checks_still_run_first(example, data):
    data["evidence"][0]["locators"][0]["excerpt"] = "not in this source"
    save_packet(example, data)
    with pytest.raises(TribunalError, match="excerpt not found"):
        load_case(example)
    data["evidence"][0]["locators"][0]["excerpt"] = data["evidence"][0]["statement"]
    data["evidence"][1]["value"] = "901"
    save_packet(example, data)
    with pytest.raises(TribunalError, match="not found in its excerpts"):
        load_case(example)


def test_excerpts_that_cannot_stand_as_quotes_fall_back_to_their_lines(example, data):
    data["evidence"][1]["locators"][0]["excerpt"] = "900 USD"  # too short
    data["evidence"][2]["locators"][0]["excerpt"] = "gacy operations require 18"  # cuts a word
    save_packet(example, data)
    case = load_case(example)
    assert items(case)["E_legacy_host"].quotes == ["Legacy hosting costs 900 USD per month."]
    validate_case(case, make_settings())


def test_unsourced_claims_are_beliefs_and_lineage_is_kept(example, data):
    data["evidence"].append(
        {"id": "E_bare", "kind": "supplied_claim", "statement": "Someone said it was fine."}
    )
    data["sources"][1]["parent_ids"] = ["S1"]
    save_packet(example, data)
    case = load_case(example)
    assert items(case)["E_bare"].kind == "stated_belief"
    assert "derived from sources-operations.md; not independent" in case.context
    validate_case(case, make_settings())


def test_markdown_body_is_kept_as_a_document(example, data):
    (example / "packet.json").unlink()
    body = "\n# Synthetic notes\nThis body remains in the input.\n"
    (example / "packet.md").write_text("---\n" + yaml.safe_dump(data) + "---\n" + body)
    assert load_case(example).documents[-1].text == body


def test_source_names_never_collide_or_become_paths(example, data):
    for number, path in enumerate(
        ("sources/a b.md", "sources/a-b.md", "question", "manifest.json")
    ):
        (example / path).write_text("Synthetic text for a name test.")
        data["sources"].append({"id": f"N{number}", "path": path, "description": "Synthetic"})
    save_packet(example, data)
    case = load_case(example)
    names = [d.name for d in case.documents]
    assert len({n.casefold() for n in names}) == len(names) == 6
    assert not any("/" in n for n in names)


def test_a_packet_that_does_not_fit_fails_clearly(example, data):
    data["evidence"] += [
        {"id": f"E_more{n}", "kind": "assumption", "statement": "Synthetic filler."}
        for n in range(80)
    ]
    save_packet(example, data)
    with pytest.raises(TribunalError, match="too large for a ledger"):
        load_case(example)


def test_a_packets_own_ledger_is_used_as_it_is(example, tmp_path):
    folder = run_inquiry(
        load_case(example),
        make_settings(),
        tmp_path / "runs",
        providers=lambda spec: MockProvider(),
    )
    result = json.loads((folder / "result.json").read_text())
    assert result["ledger"]["source"] == "caller"
    assert {item["ref"] for item in result["ledger"]["items"]} == {
        f"ledger.C{n}" for n in range(1, 17)
    }
    request = json.loads((folder / "calls/001-assessment-ada.request.json").read_text())
    given = json.loads(request["user"])["ledger"]["items"]
    assert [item["ref"] for item in given] == [f"ledger.C{n}" for n in range(1, 17)]
    # Premises are optional here, and required when nobody classified the evidence.
    sealed = json.loads((folder / "sealed/ada.assessment.json").read_text())
    assert sealed["assessment"]["premises"] == []
    assert result["synthesis"]["answer"] is None
    # The run is frozen: changing the packet afterwards changes nothing.
    (example / "sources/operations.md").write_text("changed after the run")
    assert verify_run(folder)["status"] == "verified"


@pytest.mark.parametrize("suffix", [".json", ".yaml", ".md"])
def test_the_original_packet_is_kept_and_its_conversion_replayed(example, data, tmp_path, suffix):
    (example / "packet.json").unlink()
    raw = yaml.safe_dump(data) if suffix != ".json" else json.dumps(data, indent=1) + "\n\n"
    if suffix == ".md":
        raw = "---\n" + raw + "---\n\nSynthetic body.\n"
    (example / ("packet" + suffix)).write_text(raw)
    case = load_case(example).model_copy(update={"mode": "premise_attack"})
    folder = run_inquiry(
        case, make_settings(), tmp_path / "runs", providers=lambda s: MockProvider()
    )
    name = "inputs/packet" + suffix
    assert (folder / name).read_text() == raw
    assert verify_run(folder)["status"] == "verified"
    tamper(folder, name, raw.replace("engineer-hour is valued", "engineer-hour is priced").encode())
    with pytest.raises(TribunalError):
        verify_run(folder)


def test_a_case_that_strayed_from_its_packet_is_refused(example, tmp_path):
    case = load_case(example).model_copy(update={"question": "Something else entirely?"})
    with pytest.raises(TribunalError, match="not what its packet converts to"):
        validate_case(case, make_settings())


def test_the_authors_own_classifications_are_quoted_from_the_notes(example):
    case = load_case(example)
    for key in ("E_preferences", "E_deadline", "E_reliability"):
        [quote] = items(case)[key].quotes
        assert quote.startswith(key + ": ") and quote in case.context


def test_a_missing_packet_file_is_noticed(example, tmp_path):
    folder = run_inquiry(
        load_case(example), make_settings(), tmp_path / "runs", providers=lambda s: MockProvider()
    )
    result = json.loads((folder / "result.json").read_text())
    assert result["input"]["packet"]["name"] == "packet.json"
    tamper(folder, "inputs/packet.json", b"")
    (folder / "inputs/packet.json").unlink()
    manifest = json.loads((folder / "manifest.json").read_text())
    del manifest["artifacts"]["inputs/packet.json"]
    (folder / "manifest.json").write_text(json.dumps(manifest))
    with pytest.raises(TribunalError, match="Replay mismatch: events/001.json"):
        verify_run(folder)
