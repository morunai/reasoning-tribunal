"""The result bundle: scripted benchmark runs, exported and checked. All text is invented."""

import copy
import hashlib
import importlib.util
import json
import shutil
import stat
import subprocess
import sys
from pathlib import Path
from typing import get_args

import pytest

from reasoning_tribunal import contracts, validation

ROOT = Path(__file__).resolve().parents[1]
DASHBOARD = ROOT / "dashboard"
SCHEMA = json.loads((DASHBOARD / "schema" / "bundle.schema.json").read_text())
DEFS = SCHEMA["$defs"]


def script(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


export = script("export_bundle")
bundle_types = script("bundle_types")

HEADED = """Synthetic letters of an invented gardener.

[E0001] sent 2020-03-01 18:05 | thread garden | first | edited
The beans came up early.

I did not water them.
[E0002] sent 2020-03-09 07:30 | thread kitchen
[E0001] is the letter I mean.

[E0003] sent 2020-13-45 07:30 | thread garden
No such day.
"""


def benchmark(base: Path, name: str, arms: str, question: str = "") -> Path:
    case = base / f"case-{name}"
    (case / "documents").mkdir(parents=True)
    example = ROOT / "examples" / "crossroads"
    (case / "question.txt").write_text(question or (example / "question.md").read_text())
    shutil.copy(example / "context.md", case / "context.md")
    shutil.copy(example / "documents" / "offer-letter.md", case / "documents")
    (case / "documents" / "letters.txt").write_text(HEADED)
    out = base / name
    command = [sys.executable, "-m", "reasoning_tribunal.cli", "benchmark", "run", str(case)]
    command += ["--out", str(out), "--participants", "mock", "--arms", arms]
    done = subprocess.run(command, capture_output=True, text=True, timeout=300)
    assert done.returncode == 0, done.stdout + done.stderr
    return out


@pytest.fixture(scope="module")
def runs(tmp_path_factory):
    """One case in two folders, outside every repository."""
    base = tmp_path_factory.mktemp("bundle")
    return benchmark(base, "first", "A,E,C"), benchmark(base, "second", "D")


@pytest.fixture(scope="module")
def built(runs):
    return export.build_bundle(list(runs), "Invented", synthetic=True)


@pytest.fixture
def bundle(built):
    return copy.deepcopy(built)


def tribunal(bundle, arm="D"):
    return next(a["tribunal"] for a in bundle["arms"] if a["id"] == arm)


def an_analysis(**changes):
    link = {"ref": "F1", "note": "Bears on it."}
    verdict = {
        "chosen_option": "ask",
        "conditional_on": ["has_time"],
        "statement": "Ask first.",
        "because": [{"text": "It costs little.", "refs": ["F1"]}],
        "would_reverse_if": [{"text": "The date passes.", "refs": ["CC1"]}],
        "next_actions": [{"text": "Write a letter.", "by_when": None, "reversible": True}],
        "confidence_note": "Rests on one account.",
    }
    option = {
        "id": "ask",
        "label": "Ask for time",
        "status_quo": False,
        "information_gathering": True,
        "description": "",
        **{k: [] for k in ("requires", "constraints", "uncertainties", "opportunity_costs")},
        "reversibility": {"level": "easily_reversible", "basis": "Nothing is signed."},
        "failure_scenarios": [],
        "refs": ["E0002", "offer-letter:3"],
    }
    return {
        "provenance": {
            "author_model": "invented-model",
            "written_utc": "2020-01-01T00:00:00Z",
            "inputs": ["bundle"],
            "note": "",
        },
        "hypotheses": [
            {
                "id": "H1",
                "title": "One",
                "statement": "A candidate.",
                "epistemic_status": "unresolved",
                "supporting": [link],
                "counter": [{"ref": "C:F1", "note": "", "review": {"status": "disputed"}}],
                "alternatives": [],
                "model_disagreement": [],
                "unknowns": [],
            }
        ],
        "decision": {
            "question": "What now?",
            "kind": "qualitative",
            "note": "",
            "options": [option],
            "assumptions": [{"id": "has_time", "label": "Time", "default": True, "refs": []}],
            "preferences": [],
            "rules": [
                {
                    "id": "r1",
                    "when": {"all": ["has_time"]},
                    "favours": ["ask"],
                    "rationale": "There is time.",
                    "refs": [],
                }
            ],
            "reversal_conditions": [],
            "verdict": verdict,
        },
        **changes,
    }


def a_study():
    return {
        "input": {"description": "Frozen findings", "sha256": "0" * 64},
        "question": "What now?",
        "preferences_stated": [{"id": "p1", "text": "Wants the post.", "refs": ["context:13"]}],
        "arms": [
            {
                "id": "S1",
                "label": "Alone",
                "method": "standalone",
                "models": ["invented-model"],
                "calls": 1,
                "wall_seconds": 2.5,
                "input_tokens": 100,
                "output_tokens": None,
                "verdict": an_analysis()["decision"]["verdict"] | {"conditional_on": ["p1"]},
                "objections_raised": [{"text": "Too slow.", "refs": ["F1"]}],
            }
        ],
    }


# ---------------------------------------------------------------- the fixed tables


def test_every_label_of_the_engine_is_mapped():
    assert set(export.STATUS_CLASS) == set(get_args(contracts.Status))
    assert set(export.LEDGER_CLASS) == set(get_args(contracts.LedgerKind))
    classes = set(DEFS["EpistemicClass"]["enum"])
    assert {*export.STATUS_CLASS.values(), *export.LEDGER_CLASS.values()} == classes
    for kind, epistemic in export.LEDGER_CLASS.items():
        # Only what the engine counts as firm ground may look like evidence or an observation.
        firm = kind in contracts.GROUNDING_KINDS
        assert firm == (epistemic in {"direct_evidence", "self_report"}), kind
    text = DEFS["EpistemicClass"]["description"]
    for label, epistemic in {**export.STATUS_CLASS, **export.LEDGER_CLASS}.items():
        assert f"{label} -> {epistemic}" in text
    with pytest.raises(export.ExportError, match="Unmapped status"):
        export.look_up(export.STATUS_CLASS, "proven", "status")


@pytest.mark.parametrize(
    "name, words",
    [
        ("Status", contracts.Status),
        ("LedgerKind", contracts.LedgerKind),
        ("IssueType", contracts.IssueType),
        ("AuditIssue", contracts.AuditIssue),
        ("Severity", contracts.Severity),
        ("Confidence", contracts.Confidence),
    ],
)
def test_the_schema_knows_the_words_of_the_engine(name, words):
    assert set(DEFS[name]["enum"]) == set(get_args(words))


def test_floors_and_resolutions_are_the_engines():
    assert tuple(DEFS["Floor"]["enum"]) == validation.FLOOR_ORDER
    settled = {"withdrawn", "target withdrawn", "retracted", "revised"}
    assert set(export.OUTCOMES) == validation.STANDING | settled
    assert set(DEFS["Resolution"]["enum"]) == set(export.OUTCOMES)
    assert set(DEFS["ChallengeOutcome"]["enum"]) == set(export.OUTCOMES.values())


def test_types_are_generated_from_the_schema():
    assert bundle_types.TYPES.read_text() == bundle_types.generate(SCHEMA)


def test_every_object_of_the_schema_is_closed_and_complete():
    def walk(item, where):
        if isinstance(item, dict):
            if "properties" in item and item.get("type") == "object":
                assert item["additionalProperties"] is False, where
                # Version 1.0 had no digests, so that key may be missing.
                # Runs from before the engine marked self-directed challenges do not say.
                optional = {"$": {"digests"}, "$.$defs.Challenge": {"self_directed"}}.get(
                    where, set()
                )
                assert set(item["required"]) == set(item["properties"]) - optional, where
            for key, value in item.items():
                walk(value, f"{where}.{key}")
        elif isinstance(item, list):
            for value in item:
                walk(value, where)

    walk(SCHEMA, "$")


def test_nothing_causal_and_no_grades():
    relations = set(DEFS["Relation"]["enum"])
    assert relations == {
        *("cites", "derived_from", "rests_on", "challenges", "objects_to", "in_answer"),
        *("agrees_with", "answered_by_revision", "answered_by_withdrawal"),
    }
    names = {
        key
        for name in ("Analysis", "Hypothesis", "ReviewedLink", "Decision", "Verdict", "StudyArm")
        + tuple(name for name in DEFS if name.startswith("Digest"))
        for key in DEFS[name].get("properties", {})
    }
    assert not names & {"probability", "weight", "score", "likelihood", "percentage"}


# ---------------------------------------------------------------- the input


def test_entries_with_headers():
    first, one, two, three = export.split_entries(HEADED)
    assert first["header_id"] is None and first["text"].startswith("Synthetic letters")
    assert (one["header_id"], one["sent"], one["thread"]) == ("E0001", "2020-03-01T18:05", "garden")
    assert one["flags"] == ["first", "edited"]
    assert (one["first_line"], one["last_line"]) == (3, 6)
    assert one["text"] == "The beans came up early.\n\nI did not water them."
    # A mention at the start of a line is text, not another entry.
    assert two["text"] == "[E0001] is the letter I mean."
    # An impossible date is kept as it was written, not guessed and not dropped.
    assert three["sent"] is None and three["flags"] == ["sent 2020-13-45 07:30"]


def test_entries_by_paragraph():
    entries = export.split_entries("One\r\nstill one\r\n\r\n\r\nTwo [E0001] | not a header\n")
    assert [(e["first_line"], e["last_line"], e["text"]) for e in entries] == [
        (1, 2, "One\nstill one"),
        (5, 5, "Two [E0001] | not a header"),
    ]
    assert export.split_entries("\n \n") == []


def test_ids_that_would_be_ambiguous_keep_their_place():
    text = "[F1] sent 2020-01-01 10:00\na\n[E01] thread x\nb\n[E01] thread y\nc\n[E02] thread z\nd"
    files = {"question.txt": b"Synthetic?", "context.txt": b"", "documents/n.txt": text.encode()}
    files["documents/n.md"] = b"Same stem."
    entries = export.build_case(files)["entries"]
    assert [e["id"] for e in entries] == [
        *("question:1", "n.md:1", "n.txt:1", "n.txt:3", "n.txt:5", "E02"),
    ]
    assert [e["header_id"] for e in entries][2:] == ["F1", "E01", "E01", "E02"]


# ---------------------------------------------------------------- the export


def test_the_bundle_is_valid_and_repeatable(built, runs):
    assert export.schema_errors(built, SCHEMA, SCHEMA) == []
    again = export.build_bundle(list(runs), "Invented", synthetic=True)
    assert json.dumps(again) == json.dumps(built)
    assert [a["id"] for a in built["arms"]] == ["A", "E-mock_a", "E-mock_b", "C", "D"]
    assert {a["kind"] for a in built["arms"]} == set(DEFS["ArmKind"]["enum"])
    assert built["bundle"]["primary_arm"] == "D"
    assert built["schema_version"] == "1.1"
    assert built["analysis"] is None and built["decision_study"] is None
    assert built["digests"] == []
    for arm in built["arms"]:
        assert arm["origin"] == "experiment"
        single = not arm["kind"].startswith("tribunal")
        assert bool(arm["output_markdown"]) == single and (arm["tribunal"] is None) == single


def test_the_validator_notices_what_is_wrong(bundle):
    def errors(change):
        broken = copy.deepcopy(bundle)
        change(broken)
        return export.schema_errors(broken, SCHEMA, SCHEMA)

    assert errors(lambda b: b.update(extra=1)) == ["$.extra: unknown field"]
    assert errors(lambda b: b.pop("arms")) == ["$.arms: missing"]
    assert errors(lambda b: tribunal(b)["findings"][0].update(status="proven"))
    assert errors(lambda b: tribunal(b)["findings"][0].update(origin="post_hoc_analysis"))
    assert errors(lambda b: b["arms"][0].update(calls=True))
    assert errors(lambda b: b["arms"][0].update(calls=-1))
    assert errors(lambda b: b["bundle"].update(synthetic=None))
    with pytest.raises(export.ExportError, match="unsupported keywords"):
        export.schema_errors(1, {"maximum": 3}, SCHEMA)


@pytest.mark.parametrize("arm", ["C", "D"])
def test_all_references_resolve(built, arm):
    run, entries = tribunal(built, arm), {e["id"]: e for e in built["case"]["entries"]}
    assert export.dangling_in_run(run, set(entries)) == []
    nodes = {n["id"]: n for n in run["graph"]["nodes"]}
    assert len(nodes) == len(run["graph"]["nodes"])
    for edge in run["graph"]["edges"]:
        assert edge["source"] in nodes and edge["target"] in nodes
    ends = {}
    for edge in run["graph"]["edges"]:
        kinds = nodes[edge["source"]]["type"], nodes[edge["target"]]["type"]
        ends.setdefault(edge["relation"], set()).add(kinds)
    assert set(ends) <= set(DEFS["Relation"]["enum"])
    assert {target for _, target in ends["cites"]} == {"entry"}
    # The scripted answer is "inconclusive" and cites nothing; the demo below has a real one.
    assert ends.get("in_answer", set()) <= {("finding", "answer")}
    assert {source for source, _ in ends["challenges"]} == {"challenge"}
    for item in run["findings"] + run["statements"] + run["ledger"] + run["challenges"]:
        for quote in item["quotes"]:
            assert quote["found"] and quote["entry_ids"]
            for place in quote["places"]:
                for name in place["entry_ids"]:
                    entry = entries[name]
                    assert entry["document"] == place["source"]
                    assert entry["first_line"] <= place["last_line"]
                    assert place["first_line"] <= entry["last_line"]


def test_a_broken_link_is_found(bundle):
    run = tribunal(bundle)
    run["findings"][0]["derived_from"].append("mock.S99")
    assert any("mock.S99" in x for x in export.dangling_in_run(run, set()))


def test_the_record_is_carried_over(built, runs):
    source = next((runs[1] / "runs").glob("run-*/result.json"))
    result, run = json.loads(source.read_text()), tribunal(built)
    assert len(run["findings"]) == len(result["synthesis"]["findings"])
    assert len(run["challenges"]) == len(result["challenges"])
    assert len(run["ledger"]) == len(result["ledger"]["items"])
    assert len(run["objections"]) == len(result["audit"]["objections"])
    assert [c["standing"] for c in run["challenges"]] == [
        c["standing"] for c in result["challenges"]
    ]
    folder = source.parent / "calls"
    for call in run["calls"]:
        assert call["request_bytes"] == max(
            p.stat().st_size for p in folder.glob(f"{call['name']}*.request.json")
        )
    arm = next(a for a in built["arms"] if a["id"] == "D")
    sizes = [p.stat().st_size for p in folder.glob("*.request.json")]
    assert arm["largest_request_bytes"] == max(sizes) and len(arm["requests"]) == len(sizes)


def objection(target, text):
    return {"target": target, "target_text": text}


def test_an_objection_is_not_tied_to_a_finding_that_was_replaced(built, runs):
    result = json.loads(next((runs[1] / "runs").glob("run-*/result.json")).read_text())
    run = export.Run(result, built["case"], runs[1])
    first = result["synthesis"]["findings"][0]
    assert run.current_target(objection(first["id"], first["text"])) == first["id"]
    assert run.current_target(objection(first["id"], "An earlier wording")) is None
    assert run.current_target(objection("F99", "Gone")) is None
    assert run.current_target(objection("synthesis", None)) == "synthesis"
    step = result["synthesis"]["next_steps"]
    if step:
        assert run.current_target(objection("step:1", step[0]["text"])) == "NS1"


def test_different_input_is_refused(runs, tmp_path):
    other = benchmark(tmp_path, "other", "A", question="Synthetic: another question?")
    with pytest.raises(export.ExportError, match=r"differs from first in question\.txt"):
        export.build_bundle([runs[0], other], "x")
    with pytest.raises(export.ExportError, match="given twice"):
        export.build_bundle([runs[0], runs[0]], "x")


def test_changed_input_and_unfinished_runs_are_refused(runs, tmp_path):
    folder = tmp_path / "copy"
    shutil.copytree(runs[0], folder)
    record = json.loads((folder / "benchmark.json").read_text())
    rewrite(folder / "benchmark.json", json.dumps(record | {"status": "running"}))
    with pytest.raises(export.ExportError, match="not finished"):
        export.build_bundle([folder], "x")
    rewrite(folder / "benchmark.json", json.dumps(record))
    rewrite(folder / "frozen" / "question.txt", "Something else")
    with pytest.raises(export.ExportError, match="recorded hash"):
        export.build_bundle([folder], "x")


def rewrite(path, text):
    path.chmod(0o600)
    path.write_text(text)


def test_failed_and_missing_arms_are_kept(runs, tmp_path):
    folder = tmp_path / "copy"
    shutil.copytree(runs[1], folder)
    metrics = json.loads((folder / "metrics.json").read_text())
    metrics["arms"][0] |= {
        "status": "failed",
        "run_id": None,
        "error": {"kind": "timeout", "message": "Took too long"},
    }
    rewrite(folder / "metrics.json", json.dumps(metrics))
    record = json.loads((folder / "benchmark.json").read_text())
    rewrite(folder / "benchmark.json", json.dumps(record | {"arms": ["D", "E-mock"]}))
    bundle = export.build_bundle([folder, runs[1]], "x")
    failed, missing, good = bundle["arms"]
    assert (failed["id"], failed["status"], failed["error"]["kind"]) == ("D", "failed", "timeout")
    assert failed["tribunal"] is None
    assert (missing["id"], missing["status"], missing["calls"]) == ("E-mock", "not_run", 0)
    assert (good["id"], good["base_id"], good["source"]) == ("D.2", "D", 1)
    # References without an arm mean the run that has a result.
    assert bundle["bundle"]["primary_arm"] == "D.2"


# ---------------------------------------------------------------- model-written parts


def test_an_analysis_is_merged(runs):
    bundle = export.build_bundle(
        list(runs), "x", analysis=an_analysis(), study=a_study(), synthetic=True
    )
    assert export.schema_errors(bundle, SCHEMA, SCHEMA) == []
    hypothesis, decision = bundle["analysis"]["hypotheses"][0], bundle["analysis"]["decision"]
    assert hypothesis["origin"] == "post_hoc_analysis"
    assert decision["origin"] == decision["verdict"]["origin"] == "decision_recommendation"
    unreviewed = {"status": "unreviewed", "reviewer_model": None, "note": None}
    assert hypothesis["supporting"][0]["review"] == unreviewed
    assert hypothesis["counter"][0]["review"]["status"] == "disputed"
    assert decision["verdicts_by_source"] == []
    assert decision["rules"][0]["when"] == {"all": ["has_time"], "none": []}
    study = bundle["decision_study"]
    assert study["origin"] == study["arms"][0]["origin"] == "decision_recommendation"
    assert study["arms"][0]["objections_raised"][0]["decision_relevant"] is None
    without = export.build_bundle(list(runs), "x", synthetic=True)
    assert without["bundle"]["id"] == bundle["bundle"]["id"]


def replaced(whole, path, value):
    """`whole` with one value replaced; path as in 'hypotheses.0.title'."""
    *steps, last = path.split(".")
    item = whole
    for step in steps:
        item = item[int(step)] if isinstance(item, list) else item[step]
    item[last] = value
    return whole


def changed(path, value):
    return replaced(an_analysis(), path, value)


@pytest.mark.parametrize(
    "path, value, message",
    [
        ("hypotheses.0.supporting", [{"ref": "F99", "note": ""}], r"supporting\[0\].ref: F99"),
        ("hypotheses.0.supporting", [{"ref": "A:F1", "note": ""}], "A:F1"),
        ("hypotheses.0.model_disagreement", [{"refs": ["OQ99"], "note": ""}], "OQ99"),
        ("hypotheses.0.alternatives", ["H2"], "H1.alternatives: H2"),
        ("decision.options.0.refs", ["E9999"], "E9999"),
        ("decision.rules.0.favours", ["leave"], "favours: leave"),
        ("decision.rules.0.when", {"all": ["wind"]}, "when: wind"),
        ("decision.rules.0.when", {}, "no condition"),
        ("decision.verdict.chosen_option", "leave", "chosen_option: leave"),
        ("decision.verdict.conditional_on", ["wind"], "conditional_on: wind"),
        ("hypotheses.0.weight", 0.7, "weight: unknown field"),
        ("hypotheses.0.probability", "high", "probability: unknown field"),
        ("decision.options.0.score", 3, "score: unknown field"),
        ("decision.verdict.confidence_note", 0.8, "confidence_note: expected string"),
        ("hypotheses.0.statement", "This is 70% likely.", "percentage"),
        ("decision.note", "The probability is about 0.4 here.", "probability"),
        ("hypotheses.0.origin", "experiment", "origin: must be post_hoc_analysis"),
        ("decision.verdict.origin", "experiment", "must be decision_recommendation"),
        ("hypotheses.0.epistemic_status", "proven", "allowed values"),
        ("decision.verdict", None, "decision"),
    ],
)
def test_a_bad_analysis_is_refused(runs, path, value, message):
    with pytest.raises(export.ExportError, match=message):
        export.build_bundle(list(runs), "x", analysis=changed(path, value))


def test_a_bad_decision_study_is_refused(runs):
    def refused(message, change):
        study = a_study()
        change(study)
        with pytest.raises(export.ExportError, match=message):
            export.build_bundle(list(runs), "x", analysis=an_analysis(), study=study)

    refused("F99", lambda s: s["preferences_stated"][0].update(refs=["F99"]))
    refused("chosen_option: leave", lambda s: s["arms"][0]["verdict"].update(chosen_option="leave"))
    refused("probability: unknown", lambda s: s["arms"][0].update(probability=0.5))
    refused("percentage", lambda s: s["arms"][0]["verdict"].update(statement="60 % sure"))
    refused("used twice", lambda s: s["arms"].append(s["arms"][0]))


def a_digest(bundle, **changes):
    """A digest that agrees with the scripted run of arm D and with `an_analysis`."""
    change = tribunal(bundle)["changes"][0]["ref"]
    item = {"text": "Plain words.", "refs": ["F1"]}
    return {
        "provenance": an_analysis()["provenance"],
        "lang": "en",
        "title": "The offer",
        "question": "Should she take the post?",
        "conclusion": {"headline": "Ask first.", "body": "It is not settled.", "refs": ["answer"]},
        "support": {"statement": "One person's account.", "refs": ["context:13"]},
        "pivot": {
            "claim": "He will leave her if she goes.",
            "claim_kind": "prediction",
            "sources": [
                {
                    "label": "Her question",
                    "quote_ref": "question:3",
                    "quote": "will leave me if I go",
                }
            ],
            "missing": {"label": "His own words", "note": "Nobody asked him."},
            "refs": ["F1"],
        },
        "uncertain": [item | {"refs": ["OQ1", "H1"]}],
        "why_it_matters": item,
        "key_findings": [{"title": "One", "text": "Plain.", "finding_refs": ["F1", "C:F1"]}],
        "revealed": [{"title": "Two", **item, "review": {"status": "disputed"}}],
        "changed": [
            {
                "title": "Three",
                "change_ref": change,
                "plain_before": "Sure.",
                "plain_after": "Less sure.",
                "why": "It went too far.",
                "refs": [change],
            }
        ],
        "disagreements": [
            {
                "topic": "Time",
                "sides": [
                    {"who": "One model", "position": "Wait.", "refs": ["F1"]},
                    {"who": "The other", "position": "Go.", "refs": ["F1"]},
                ],
                "resolved": "no",
                "how": "It was left open.",
                "refs": ["F1"],
            }
        ],
        "recommendation": {
            "chosen_option": "ask",
            "headline": "Ask for time.",
            "why": ["It costs little."],
            "conditions": ["There is time."],
            "next_steps": ["Write a letter."],
            "refs": ["F1"],
        },
        "method": {"text": "Several models read the same case.", "limits": ["One case."]}
        | {"refs": []},
        **changes,
    }


def with_digest(runs, *digests, analysis=None):
    return export.build_bundle(
        list(runs), "x", synthetic=True, analysis=analysis or an_analysis(), digests=digests
    )


def test_a_digest_is_merged(runs, built):
    bundle = with_digest(runs, a_digest(built))
    assert export.schema_errors(bundle, SCHEMA, SCHEMA) == []
    assert bundle["bundle"]["id"] == built["bundle"]["id"]
    (digest,) = bundle["digests"]
    items = [digest[key] for key in export.DIGEST_ITEMS]
    items += [item for key in export.DIGEST_LISTS for item in digest[key]]
    assert len(items) == 11
    assert {item["origin"] for item in [digest, *items]} == {"post_hoc_analysis"}
    unreviewed = {"status": "unreviewed", "reviewer_model": None, "note": None}
    assert [i["review"]["status"] for i in items].count("disputed") == 1
    assert digest["conclusion"]["review"] == unreviewed
    # Not in the file: read from the findings.
    recorded = {tribunal(built, arm)["findings"][0]["status"] for arm in "CD"}
    assert digest["key_findings"][0]["status_word"] in recorded
    # Without a decision there is nothing to recommend, and that is no error.
    plain = a_digest(built)
    del plain["recommendation"]
    bundle = with_digest(runs, plain, analysis=an_analysis(decision=None))
    assert bundle["digests"][0]["recommendation"] is None


def test_what_a_digest_leaves_out_is_null(runs, built):
    assert "who_could_answer" not in a_digest(built)["uncertain"][0]
    plain = a_digest(built)
    del plain["pivot"]["missing"]
    (digest,) = with_digest(runs, plain)["digests"]
    assert digest["uncertain"][0]["who_could_answer"] is None
    assert digest["pivot"]["missing"] is None
    del plain["pivot"]
    plain["uncertain"][0]["who_could_answer"] = "The man himself."
    (digest,) = with_digest(runs, plain)["digests"]
    assert digest["pivot"] is None
    assert digest["uncertain"][0]["who_could_answer"] == "The man himself."


def test_a_claim_may_have_120_characters(runs, built):
    # Characters, not bytes: Vietnamese has more bytes than letters.
    for claim in ("x" * 120, "ế" * 120):
        (digest,) = with_digest(runs, replaced(a_digest(built), "pivot.claim", claim))["digests"]
        assert digest["pivot"]["claim"] == claim


def test_a_long_first_screen_is_named_but_not_refused(runs, built):
    assert export.first_screen_notes([a_digest(built)]) == []
    long = "One sentence that goes on and on, " * 5 + "until it ends."
    plain = replaced(a_digest(built), "support.statement", long)
    (note,) = export.first_screen_notes(with_digest(runs, plain)["digests"])
    assert note.startswith("digests[0].support.statement: ")
    # Short first, then more than there is room for.
    plain = replaced(a_digest(built), "conclusion.body", "Not settled. " + "It is open. " * 30)
    (note,) = export.first_screen_notes(with_digest(runs, plain)["digests"])
    assert "conclusion.body: 12 characters in the first sentence" in note


def test_one_digest_per_language(runs, built):
    en, vi = a_digest(built), a_digest(built, lang="vi", title="Lời mời")
    bundle = with_digest(runs, en, vi)
    assert export.schema_errors(bundle, SCHEMA, SCHEMA) == []
    assert [d["lang"] for d in bundle["digests"]] == ["en", "vi"]
    with pytest.raises(export.ExportError, match=r"digests\[2\]\.lang: there is already"):
        with_digest(runs, en, vi, a_digest(built, lang="EN"))
    # A problem names the digest it is in.
    with pytest.raises(export.ExportError, match=r"digests\[1\]\.support\.refs: F99"):
        with_digest(runs, en, replaced(vi, "support.refs", ["F99"]))


def test_a_quote_may_hold_what_prose_may_not(tmp_path):
    question = 'Synthetic. "The chance", he wrote, "is 3 in\n10, or 30\n% of 48,613."'
    folder = benchmark(tmp_path, "quoted", "D", question=question)
    whole = export.build_bundle([folder], "x")
    text = next(e["text"] for e in whole["case"]["entries"] if e["id"] == "question:1")
    source = {"label": "The note", "quote_ref": "question:1", "quote": text[11:-3]}
    plain = a_digest(whole, recommendation=None, changed=[], uncertain=[])
    plain["key_findings"][0]["finding_refs"] = ["F1"]
    plain["support"]["refs"] = ["F1"]
    plain["pivot"]["sources"] = [source]
    bundle = export.build_bundle([folder], "x", digests=[plain])
    assert bundle["digests"][0]["pivot"]["sources"] == [source]


def test_the_weakest_status_is_shown(bundle):
    findings = tribunal(bundle)["findings"]
    findings[:] = [
        findings[0] | {"id": f"F{n}", "status": status}
        for n, status in enumerate(("documented", "inference", "unresolved"), 1)
    ]
    resolver = export.Resolver(bundle)

    def status(*refs):
        return export.recorded_status({"finding_refs": list(refs)}, resolver)

    assert status("F1") == "documented"
    assert status("F1", "D:F2") == "inference"
    assert status("F3", "F1") == "unresolved"
    assert status("F99") is None


@pytest.mark.parametrize(
    "path, value, message",
    [
        ("conclusion.refs", ["F99"], r"digests\[0\]\.conclusion\.refs: F99"),
        ("pivot.refs", ["F99"], r"pivot\.refs: F99"),
        ("pivot.refs", [], "needs at least 1"),
        ("pivot.claim", "It would cost 48,613 a year.", r"pivot\.claim.*not in the bundle"),
        ("pivot.claim", "x" * 121, r"pivot\.claim: 121 characters.*one short sentence"),
        ("pivot.claim_kind", "fact", "allowed values"),
        ("pivot.origin", "experiment", "must be post_hoc_analysis"),
        ("pivot.sources", [], "needs at least 1"),
        ("pivot.sources", [{"label": "a", "quote_ref": "a", "quote": "a"}] * 5, "at most 4"),
        (
            "pivot.sources.0.quote",
            "will leave me if I  go",
            "not found word for word in question:3",
        ),
        ("pivot.sources.0.quote", "Will leave me if I go", "not found word for word"),
        ("pivot.sources.0.quote", " ", "not found word for word"),
        ("pivot.sources.0.quote_ref", "context:3", "not found word for word in context:3"),
        ("pivot.sources.0.quote_ref", "F1", "F1 is not an entry"),
        ("pivot.missing", {"label": "His own words"}, "note: missing"),
        ("uncertain.0.who_could_answer", "", "must not be empty"),
        ("why_it_matters.who_could_answer", "He could.", "unknown field"),
        ("conclusion.refs", [], "needs at least 1"),
        ("disagreements.0.sides.0.refs", ["OQ99"], "OQ99"),
        ("key_findings.0.finding_refs", ["F99"], "F99 is not a finding"),
        ("key_findings.0.finding_refs", ["OQ1"], "OQ1 is not a finding"),
        ("key_findings.0.status_word", "speculation", "recorded status is"),
        ("key_findings.0.status_word", "proven", "allowed values"),
        ("changed.0.change_ref", "framing", "framing was not changed"),
        ("recommendation.chosen_option", "leave", "chose another option"),
        ("recommendation.weight", 3, "weight: unknown field"),
        ("support.score", 3, "score: unknown field"),
        ("support.statement", "This is 70% likely.", "percentage"),
        ("support.statement", "The probability is 0.4.", "probability"),
        ("why_it_matters.text", "It would cost 48,613 a year.", "not in the bundle"),
        ("recommendation.next_steps", ["Wait 977 days."], r"next_steps\[0\].*not in the bundle"),
        ("conclusion.origin", "experiment", "must be post_hoc_analysis"),
        ("recommendation.origin", "experiment", "must be post_hoc_analysis"),
        ("conclusion.review", {"status": "rejected"}, "allowed values"),
        ("conclusion", None, "conclusion"),
        ("disagreements.0.resolved", "maybe", "allowed values"),
    ],
)
def test_a_bad_digest_is_refused(runs, built, path, value, message):
    plain = replaced(a_digest(built), path, value)
    with pytest.raises(export.ExportError, match=message):
        with_digest(runs, plain)


def test_a_recommendation_needs_a_decision(runs, built):
    with pytest.raises(export.ExportError, match="no decision to retell"):
        with_digest(runs, a_digest(built), analysis=an_analysis(decision=None))
    with pytest.raises(export.ExportError, match="no decision to retell"):
        plain = a_digest(built, uncertain=[])
        export.build_bundle(list(runs), "x", synthetic=True, digests=[plain])


def test_numbers_of_a_digest_come_from_the_bundle(bundle):
    assert export.numbers_in("On 2020-03-01T18:05, 1,200 or 1.200; 2,50 F3 context:13 3x") == {
        *("2020", "18:05", "1200", "2.5", "3"),
    } | {"03", "01"}
    recorded = export.recorded_numbers(bundle)
    run = tribunal(bundle)
    assert str(len(run["challenges"])) in recorded and str(len(run["findings"])) in recorded
    bundle["arms"][0]["wall_seconds"] = 7531.26
    assert {"7531", "7531.3", "7531.26"} <= export.recorded_numbers(bundle)


def test_a_self_directed_challenge_keeps_its_mark(runs, built):
    source = next((runs[1] / "runs").glob("run-*/result.json"))
    result = json.loads(source.read_text())
    flags = [c["self_directed"] for c in result["challenges"]]
    assert [c["self_directed"] for c in tribunal(built)["challenges"]] == flags
    item = result["challenges"][0]
    run = export.Run(result, built["case"], source.parent)
    assert run.challenge(item | {"self_directed": True})["self_directed"] is True
    # A run from before the mark: the key is missing, which is not the same as false.
    del item["self_directed"]
    old = run.challenge(item)
    assert "self_directed" not in old
    assert export.schema_errors(old, DEFS["Challenge"], SCHEMA) == []


def test_version_1_0_is_still_valid(built):
    old = {k: v for k, v in built.items() if k != "digests"} | {"schema_version": "1.0"}
    assert export.schema_errors(old, SCHEMA, SCHEMA) == []
    assert export.schema_errors(old | {"digests": []}, SCHEMA, SCHEMA) == []
    assert export.schema_errors(old | {"schema_version": "1.2"}, SCHEMA, SCHEMA)


def run_export(*arguments):
    return export.main([str(a) for a in arguments])


def test_the_command(runs, built, tmp_path, capsys):
    (tmp_path / "analysis.json").write_text(json.dumps(an_analysis()))
    report = "---\nauthor_model: invented-model\nwritten_utc: 2020-01-01\n---\n# R\n[[F1]] [[H1]] [[E0002]]\n"
    (tmp_path / "en.md").write_text(report)
    (tmp_path / "vi.md").write_text("# Báo cáo\n")
    out = tmp_path / "bundle.json"
    (tmp_path / "digest.en.json").write_text(json.dumps(a_digest(built)))
    (tmp_path / "digest.vi.json").write_text(json.dumps(a_digest(built, lang="vi")))
    common = ["--title", "T", "--out", out, *runs, "--analysis", tmp_path / "analysis.json"]
    for lang in ("en", "vi"):
        common += ["--digest", tmp_path / f"digest.{lang}.json"]
    readers = ["--reader", tmp_path / "en.md", "--reader-lang", "en"]
    readers += ["--reader", tmp_path / "vi.md", "--reader-lang", "vi", "--reader-edition", "plain"]
    assert run_export(*common, *readers) == 0
    bundle = json.loads(out.read_text())
    assert bundle["bundle"]["synthetic"] is False
    assert [(d["lang"], d["title"]) for d in bundle["digests"]] == [
        ("en", "The offer"),
        ("vi", "The offer"),
    ]
    assert stat.S_IMODE(out.stat().st_mode) == 0o600
    one, two = bundle["reader_reports"]
    assert one["author"] == {"model": "invented-model", "written_utc": "2020-01-01"}
    assert one["markdown"].startswith("# R") and one["edition"] == "standard"
    assert (two["lang"], two["edition"], two["author"]["model"]) == ("vi", "plain", None)

    (tmp_path / "en.md").write_text("[[F98]]")
    out.unlink()
    assert run_export(*common, *readers) == 1
    assert "F98" in capsys.readouterr().err and not out.exists()


def test_a_private_bundle_stays_out_of_repositories(runs, tmp_path):
    (tmp_path / ".git").mkdir()
    out = tmp_path / "deep" / "bundle.json"
    out.parent.mkdir()
    assert run_export("--title", "T", "--out", out, runs[0]) == 1 and not out.exists()
    assert run_export("--title", "T", "--out", out, runs[0], "--synthetic") == 0


@pytest.mark.parametrize(
    "text", ["someone" + "@mail.example.org", "/Use" + "rs/someone/x", "sk-" + "a1" * 12]
)
def test_a_public_bundle_is_scanned(runs, text):
    with pytest.raises(export.ExportError, match=r"Not fit to be public:\s+\$\.bundle\.title") as e:
        export.build_bundle([runs[0]], text, synthetic=True)
    assert text not in str(e.value)


def test_only_an_invented_case_can_be_marked_synthetic(tmp_path):
    question = "Should Orla leave?"
    folder = benchmark(tmp_path, "plain", "A", question=question)
    frozen = {name: b"" for name in ("question.txt", "context.txt")}
    frozen["question.txt"] = question.encode()
    record = json.loads((folder / "benchmark.json").read_text())
    for name, data in frozen.items():
        rewrite(folder / "frozen" / name, data.decode())
    record["frozen_sha256"] |= {n: hashlib.sha256(d).hexdigest() for n, d in frozen.items()}
    rewrite(folder / "benchmark.json", json.dumps(record))
    with pytest.raises(export.ExportError, match="says 'synthetic'"):
        export.build_bundle([folder], "x", synthetic=True)


# ---------------------------------------------------------------- the published demo


def test_the_demo_bundle_is_listed_valid_and_synthetic():
    listed = json.loads((DASHBOARD / "public-allowlist.json").read_text())["files"]
    for item in listed:
        assert set(item) == {"path", "sha256", "reviewed"} and item["reviewed"]
        data = (DASHBOARD / item["path"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == item["sha256"], item["path"]
    path = "public/demo/demo-bundle.json"
    assert path in [item["path"] for item in listed]
    demo = json.loads((DASHBOARD / path).read_text())
    assert export.schema_errors(demo, SCHEMA, SCHEMA) == []
    assert demo["bundle"]["synthetic"] is True and export.suspicious(demo) == []
    example = ROOT / "examples" / "crossroads"
    assert demo["case"]["question"] == (example / "question.md").read_text()
    assert demo["case"]["context"] == (example / "context.md").read_text()
    entries = {e["id"] for e in demo["case"]["entries"]}
    for arm in demo["arms"]:
        if arm["tribunal"]:
            run = arm["tribunal"]
            assert export.dangling_in_run(run, entries) == []
            answers = [e for e in run["graph"]["edges"] if e["relation"] == "in_answer"]
            assert [e["source"] for e in answers] == [
                f"finding:{f}" for f in run["answer"]["basis"]
            ]
            assert run["graph"] == export.build_graph(run, demo["case"])
    revised = [
        (e["source"], e["target"])
        for e in tribunal(demo)["graph"]["edges"]
        if e["relation"] == "answered_by_revision"
    ]
    assert len(revised) == 15 and all(s.startswith("challenge:") for s, _ in revised)
