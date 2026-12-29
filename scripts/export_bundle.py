"""Build one result bundle from finished benchmark folders. Calls no model; stdlib only.

    python3 scripts/export_bundle.py --title T --out bundle.json RUN_DIR [RUN_DIR ...]
        [--synthetic] [--analysis analysis.json] [--decision-study study.json]
        [--digest digest.en.json]... [--reader report.md --reader-lang en --reader-edition standard]...

The format is described in docs/bundle.md and dashboard/schema/bundle.schema.json. The same
inputs always give the same bytes. Nothing is written when a check fails.
"""

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path

VERSION = "1.1.0"
SCHEMA = Path(__file__).resolve().parents[1] / "dashboard" / "schema" / "bundle.schema.json"

# ---------------------------------------------------------------- fixed tables

# The run's own labels, and the class each one is shown under. An unknown label is an error.
STATUS_CLASS = {
    "documented": "direct_evidence",
    "user_reported": "self_report",
    "inference": "inference",
    "speculation": "hypothesis",
    "value_judgment": "normative",
    "unresolved": "unresolved",
}
LEDGER_CLASS = {
    "document_statement": "direct_evidence",
    "reported_event": "self_report",
    "constraint": "self_report",
    # The person's own interpretation. The engine ranks it below an inference, so it is not
    # shown as an observation.
    "stated_belief": "hypothesis",
    "implied_assumption": "hypothesis",
    "stated_value": "normative",
    "open_question": "unresolved",
}
OUTCOMES = {
    "revised": "answered_by_revision",
    "revised, not re-examined": "answered_by_revision",
    "retracted": "answered_by_withdrawal",
    "target withdrawn": "answered_by_withdrawal",
    "withdrawn": "challenge_withdrawn",
    "defended": "defended",
    "qualified": "qualified",
    "reinstated": "reinstated",
    "unanswered": "unanswered",
    "open": "not_put_to_a_participant",
}
ARM_KINDS = {
    "A": "single",
    "B": "single",
    "C": "tribunal_no_review",
    "D": "tribunal",
    "E": "self_critique",
}
EXPERIMENT = {"origin": "experiment"}
POST_HOC = "post_hoc_analysis"
RECOMMENDATION = "decision_recommendation"
QUESTION, CONTEXT = "question", "context"


class ExportError(Exception):
    """Something that must not be exported. The message quotes no case text."""


def look_up(table: dict, value, what: str):
    try:
        return table[value]
    except KeyError:
        raise ExportError(f"Unmapped {what}: {value!r}") from None


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load(path: Path):
    try:
        return json.loads(path.read_bytes())
    except (OSError, ValueError) as exc:
        raise ExportError(f"Cannot read {path.name}: {type(exc).__name__}") from None


# ---------------------------------------------------------------- schema check


def schema_errors(value, schema: dict, root: dict, path: str = "$") -> list[str]:
    """The part of JSON Schema 2020-12 that the bundle schema uses. Other keywords are refused."""
    known = {
        *("$schema", "$id", "$defs", "$ref", "title", "description", "type", "enum", "const"),
        *("anyOf", "pattern", "minLength", "minimum", "minItems", "maxItems", "items"),
        *("properties", "required", "additionalProperties"),
    }
    if extra := set(schema) - known:
        raise ExportError(f"The schema uses unsupported keywords: {sorted(extra)}")
    errors = []
    if ref := schema.get("$ref"):
        return schema_errors(value, root["$defs"][ref.removeprefix("#/$defs/")], root, path)
    if options := schema.get("anyOf"):
        tried = [schema_errors(value, option, root, path) for option in options]
        if all(tried):
            wanted = [t for o, t in zip(options, tried, strict=True) if o != {"type": "null"}]
            return min(wanted, key=len)
        return []
    types = {
        "object": isinstance(value, dict),
        "array": isinstance(value, list),
        "string": isinstance(value, str),
        "boolean": isinstance(value, bool),
        "null": value is None,
        "integer": isinstance(value, int) and not isinstance(value, bool),
        "number": isinstance(value, int | float) and not isinstance(value, bool),
    }
    wanted = schema.get("type", [])
    wanted = [wanted] if isinstance(wanted, str) else wanted
    if wanted and not any(types[name] for name in wanted):
        return [f"{path}: expected {' or '.join(wanted)}"]
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: not one of the allowed values")
    if "const" in schema and value != schema["const"]:
        errors.append(f"{path}: must be {schema['const']!r}")
    if isinstance(value, str):
        if "pattern" in schema and not re.search(schema["pattern"], value):
            errors.append(f"{path}: does not have the expected form")
        if len(value) < schema.get("minLength", 0):
            errors.append(f"{path}: must not be empty")
    if types["number"] and value < schema.get("minimum", value):
        errors.append(f"{path}: too small")
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            errors.append(f"{path}: needs at least {schema['minItems']}")
        if len(value) > schema.get("maxItems", len(value)):
            errors.append(f"{path}: may have at most {schema['maxItems']}")
        for number, item in enumerate(value):
            errors += schema_errors(item, schema.get("items", {}), root, f"{path}[{number}]")
    if isinstance(value, dict):
        properties, rest = schema.get("properties", {}), schema.get("additionalProperties", True)
        errors += [f"{path}.{k}: missing" for k in schema.get("required", []) if k not in value]
        for key, item in value.items():
            if key in properties:
                errors += schema_errors(item, properties[key], root, f"{path}.{key}")
            elif rest is False:
                errors.append(f"{path}.{key}: unknown field")
            elif rest is not True:
                errors += schema_errors(item, rest, root, f"{path}.{key}")
    return errors


def refuse(errors: list[str], what: str) -> None:
    if errors:
        shown = "\n  ".join(errors[:40])
        more = f"\n  and {len(errors) - 40} more" if len(errors) > 40 else ""
        raise ExportError(f"{what}:\n  {shown}{more}")


# ---------------------------------------------------------------- the frozen input

HEADER = re.compile(r"\[([A-Za-z]{1,8}[-_]?[0-9]{1,8})\](?:\s+(.*?))?\s*")
SENT = re.compile(r"sent[:\s]\s*(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d(?::\d\d)?))?", re.IGNORECASE)
THREAD = re.compile(r"thread[:\s]\s*(.+)", re.IGNORECASE)
# These ids mean something else in a reference.
TAKEN_ID = re.compile(r"(?:F|S|C|X|O|H|OQ|CC|NS)[0-9]{1,3}")


def read_header(line: str) -> dict | None:
    """`[E0123] sent 2020-01-31 18:05 | thread garden | flag`. Unknown fields become flags."""
    if not (match := HEADER.fullmatch(line)):
        return None
    rest = match[2] or ""
    found = {"header_id": match[1], "sent": None, "thread": None, "flags": [], "inline": None}
    if rest and "|" not in rest and not SENT.fullmatch(rest) and not THREAD.fullmatch(rest):
        return found | {"inline": rest}  # text on the header line, not fields
    for field in filter(None, (part.strip() for part in rest.split("|"))):
        sent, thread = SENT.fullmatch(field), THREAD.fullmatch(field)
        if sent and found["sent"] is None and is_time(sent[1], sent[2]):
            found["sent"] = sent[1] + (f"T{sent[2]}" if sent[2] else "")
        elif thread and found["thread"] is None:
            found["thread"] = thread[1]
        else:
            found["flags"].append(field)
    return found


def is_time(day: str, clock: str | None) -> bool:
    try:
        datetime.fromisoformat(f"{day}T{clock}" if clock else day)
    except ValueError:
        return False
    return True


def paragraphs(lines: list[str], offset: int = 0) -> list[dict]:
    found, start = [], None
    for number, line in enumerate([*lines, ""]):
        if line.strip() and start is None:
            start = number
        elif not line.strip() and start is not None:
            found.append(
                {
                    "header_id": None,
                    "first_line": offset + start + 1,
                    "last_line": offset + number,
                    "sent": None,
                    "thread": None,
                    "flags": [],
                    "text": "\n".join(lines[start:number]),
                }
            )
            start = None
    return found


def split_entries(text: str) -> list[dict]:
    """Entries with a header where the text has any, otherwise paragraphs. Lines count from 1."""
    lines = [line.removesuffix("\r") for line in text.split("\n")]
    headers = {n: found for n, line in enumerate(lines) if (found := read_header(line))}
    if any(found["inline"] is None for found in headers.values()):
        # A line such as "[E0002] was the reply" inside an entry is text, not a header.
        headers = {n: found for n, found in headers.items() if found["inline"] is None}
    if not headers:
        return paragraphs(lines)
    starts = sorted(headers)
    entries = paragraphs(lines[: starts[0]])
    for start, stop in zip(starts, [*starts[1:], len(lines)], strict=True):
        head = headers[start]
        inline = head.pop("inline")
        while stop > start + 1 and not lines[stop - 1].strip():
            stop -= 1
        body = ([inline] if inline else []) + lines[start + 1 : stop]
        while body and not body[0].strip():
            body.pop(0)
        entries.append(head | {"first_line": start + 1, "last_line": stop, "text": "\n".join(body)})
    return entries


def read_frozen(folder: Path, record: dict) -> dict[str, bytes]:
    files = {}
    for name, expected in record["frozen_sha256"].items():
        try:
            files[name] = (folder / "frozen" / name).read_bytes()
        except OSError:
            raise ExportError(f"{folder.name}: frozen/{name} is missing") from None
        if digest(files[name]) != expected:
            raise ExportError(f"{folder.name}: frozen/{name} does not match its recorded hash")
    return files


def build_case(files: dict[str, bytes]) -> dict:
    texts = {name: data.decode("utf-8") for name, data in files.items()}
    context = texts.get("context.txt", "")
    sources = [(QUESTION, QUESTION, texts["question.txt"]), (CONTEXT, CONTEXT, context)]
    documents = []
    for name in sorted(n for n in texts if n.startswith("documents/")):
        short = name.removeprefix("documents/")
        sources.append((short, "document", texts[name]))
        documents.append(
            {
                "name": short,
                "source_kind": "document",
                "bytes": len(files[name]),
                "sha256": digest(files[name]),
            }
        )
    stems = [Path(name).stem.casefold() for name, _, _ in sources]
    entries = []
    for name, kind, text in sources:
        stem = Path(name).stem
        prefix = stem if stems.count(stem.casefold()) == 1 else name
        entries += [
            {
                **EXPERIMENT,
                "id": f"{prefix}:{item['first_line']}",
                "source_kind": kind,
                "document": name,
                **item,
            }
            for item in split_entries(text)
        ]
    original = [entry["header_id"] for entry in entries]
    for entry in entries:
        own = entry["header_id"]
        # An id used twice, or one that would read as a finding, keeps its place as its id.
        if own and original.count(own) == 1 and not TAKEN_ID.fullmatch(own):
            entry["id"] = own
    return {
        "question": texts["question.txt"],
        "context": context or None,
        "documents": documents,
        "entries": entries,
    }


# ---------------------------------------------------------------- one tribunal run


class Run:
    """Turns one result.json into a TribunalRun."""

    def __init__(self, result: dict, case: dict, folder: Path):
        self.result, self.case, self.folder = result, case, folder
        self.by_source: dict[str, list[dict]] = {}
        for entry in case["entries"]:
            self.by_source.setdefault(entry["document"], []).append(entry)

    # -------------------------------------------------------- quotes

    def entry_ids(self, source: str, first: int, last: int) -> list[str]:
        return [
            entry["id"]
            for entry in self.by_source.get(source, [])
            if entry["first_line"] <= last and first <= entry["last_line"]
        ]

    def quotes(self, quotes: list[dict], label: str | None = None) -> list[dict]:
        return [self.quote(quote, label) for quote in quotes]

    def quote(self, quote: dict, label: str | None) -> dict:
        places = [
            {
                "source": place["source"],
                "first_line": place["first_line"],
                "last_line": place["last_line"],
                "text": place["text"],
                "sentence": place["sentence"],
                "altered": place["altered"],
                "entry_ids": self.entry_ids(
                    place["source"], place["first_line"], place["last_line"]
                ),
            }
            for place in quote["found"]
        ]
        # The place the run itself shows: in the kind of source the label speaks of, unaltered,
        # and whole, in that order.
        document = {"documented": True, "document_statement": True}.get(label)
        if label in {"user_reported", "reported_event", "stated_belief", "stated_value"} | {
            "constraint",
            "open_question",
        }:
            document = False
        main = min(
            places,
            key=lambda p: (
                p["text"] != quote["quote"],
                document is not None and (p["source"] not in {QUESTION, CONTEXT}) is not document,
                p["altered"],
                p["sentence"] is not None,
            ),
            default=None,
        )
        return {
            **EXPERIMENT,
            "text": quote["quote"],
            "model_wrote": quote["model_wrote"],
            "found": bool(places),
            "altered": quote["altered"],
            "clipped": quote["clipped"],
            "ambiguous": len(places) > 1,
            "source": main and main["source"],
            "first_line": main and main["first_line"],
            "last_line": main and main["last_line"],
            "entry_ids": list(dict.fromkeys(i for p in places for i in p["entry_ids"])),
            "places": places,
        }

    # -------------------------------------------------------- the record

    def build(self) -> dict:
        r = self.result
        synthesis, trace, audit = r["synthesis"], r["trace"], r["audit"]
        findings = [self.finding(f, trace["findings"][f["id"]]) for f in synthesis["findings"]]
        given = synthesis["answer"] or {}
        run = {
            **EXPERIMENT,
            "run_id": r["run_id"],
            "status": r["status"],
            "synthesis_status": r["synthesis_status"],
            "degraded": r["degraded"],
            "rounds": r["rounds"],
            "answer": {
                **EXPERIMENT,
                "text": given.get("text"),
                "inconclusive_reason": synthesis["inconclusive_reason"],
                "basis": given.get("basis", []),
                "floor": trace["answer"]["floor"],
                "floor_source": trace["answer"]["floor_source"],
                "serious_challenges": trace["answer"]["serious_challenges"],
                "numbers_not_in_input": trace["answer"]["numbers_in_its_own_text"],
            },
            "answer_contested": audit["answer_contested"],
            "audit": {
                "independent": audit["independent"],
                "repaired": audit["repaired"],
                "standing": audit["standing"],
                "faithful_reason": audit["faithful_reason"],
            },
            "participants": [self.participant(p) for p in r["participants"]],
            "findings": findings,
            "statements": [
                self.statement(p["id"], s)
                for p in r["participants"]
                for s in p.get("statements", [])
            ],
            "ledger": [self.ledger_item(item) for item in r["ledger"]["items"]],
            "challenges": [self.challenge(c) for c in r["challenges"]],
            "changes": [
                {
                    **EXPERIMENT,
                    "participant": c["participant"],
                    "ref": f"{c['participant']}.{c['what']}",
                    **{k: c[k] for k in ("what", "action", "concession", "round")},
                    "before": c["before"],
                    "after": c["after"],
                }
                for c in r["digest"]["concessions"]
            ],
            "agreements": [
                EXPERIMENT | {k: a[k] for k in ("participant", "round", "target", "state", "text")}
                for a in r["digest"]["agreements"]
            ],
            "objections": [self.objection(o) for o in audit["objections"]],
            "open_questions": synthesis["open_questions"],
            "change_conditions": synthesis["change_conditions"],
            "next_steps": [
                EXPERIMENT | {"text": s["text"], "basis": s["basis"]}
                for s in synthesis["next_steps"]
            ],
            "blind_spots": [
                EXPERIMENT | {k: b[k] for k in ("participant", "round", "text")}
                for b in r["shared_blind_spots"]
            ],
            "earlier_synthesis": earlier(audit["first_synthesis"]),
            "unrepeated_challenges": [
                EXPERIMENT
                | {k: c[k] for k in ("raised_by", "round", "target", "issue", "severity", "text")}
                for c in r["digest"]["unrepeated_challenges"]
            ],
            "reading_conflicts": [
                EXPERIMENT
                | {
                    "passages": [
                        {k: p[k] for k in ("source", "line", "text")} for p in c["passages"]
                    ],
                    "premises": [{k: p[k] for k in ("ref", "kind")} for p in c["premises"]],
                }
                for c in r["digest"]["classification_conflicts"]
            ],
            "failures": [
                {
                    k: f.get(k)
                    for k in ("stage", "round", "participant", "kind", "message", "effect")
                }
                for f in r["failures"]
            ],
            "limitations": r["limitations"],
            "calls": [self.call(c) for c in r["calls"]],
        }
        run["graph"] = build_graph(run, self.case)
        return run

    def finding(self, item: dict, trace: dict) -> dict:
        return {
            **EXPERIMENT,
            "id": item["id"],
            "status": item["status"],
            "epistemic_class": look_up(STATUS_CLASS, item["status"], "status"),
            "text": item["text"],
            "contested": item["contested"],
            "dissent": item["dissent"],
            "derived_from": item["derived_from"],
            "quotes": self.quotes(trace["quotes"], item["status"]),
            "floor": trace["floor"],
            "floor_source": trace["floor_source"],
            "trace": {
                "statements": [x["ref"] for x in trace["statements"]],
                "ledger": [x["ref"] for x in trace["ledger"]],
                "challenges": [x["ref"] for x in trace["challenges"]],
                "serious_challenges": trace["serious_challenges"],
                "other": trace["other"] + trace["calculations"],
            },
            "numbers_not_in_input": trace["numbers"]["not_in_input"],
        }

    def statement(self, pid: str, item: dict) -> dict:
        return {
            **EXPERIMENT,
            "ref": f"{pid}.{item['id']}",
            "participant": pid,
            "status": item["status"],
            "epistemic_class": look_up(STATUS_CLASS, item["status"], "status"),
            "retracted": item["retracted"],
            "text": item["text"],
            "basis": [qualified(ref, pid) for ref in item["basis"]],
            "quotes": self.quotes(item["quotes"], item["status"]),
            "numbers_not_in_input": item["numbers"]["not_in_input"],
        }

    def ledger_item(self, item: dict) -> dict:
        return {
            **EXPERIMENT,
            **{key: item[key] for key in ("ref", "author", "kind")},
            "epistemic_class": look_up(LEDGER_CLASS, item["kind"], "ledger kind"),
            "text": item["text"],
            "quotes": self.quotes(item["quotes"], item["kind"]),
        }

    def challenge(self, item: dict) -> dict:
        return {
            **EXPERIMENT,
            **{k: item[k] for k in ("ref", "raised_by", "target", "issue", "severity", "round")},
            "text": item["text"],
            "quotes": self.quotes(item["quotes"]),
            "reply": item["reply"],
            "reply_action": item["action"],
            "resolution": item["resolution"],
            "outcome": look_up(OUTCOMES, item["resolution"], "challenge resolution"),
            "standing": item["standing"],
            "moved_to": item["moved_to"],
            # Runs made before the engine recorded this do not say; the key is then left out.
            **{k: item[k] for k in ("self_directed",) if k in item},
        }

    def participant(self, item: dict) -> dict:
        reading = next(
            (x for x in self.result["ledger"]["readings"] if x["participant"] == item["id"]), {}
        )
        answer = item.get("answer") or {}
        return {
            **EXPERIMENT,
            **{k: item[k] for k in ("id", "status", "provider", "requested_model")},
            "reported_models": item["reported_models"],
            "confidence": item.get("confidence"),
            "initial_answer": item.get("initial_answer"),
            "final_answer": answer.get("text"),
            "answer_basis": [qualified(ref, item["id"]) for ref in answer.get("basis", [])],
            "inconclusive_reason": item.get("inconclusive_reason"),
            "restated_question": reading.get("restated_question"),
            "ambiguities": reading.get("ambiguities", []),
            "alternative_readings": item.get("alternative_readings", []),
            "change_conditions": item.get("change_conditions", []),
        }

    def objection(self, item: dict) -> dict:
        return {
            **EXPERIMENT,
            **{k: item[k] for k in ("id", "target")},
            "target_ref": self.current_target(item),
            **{k: item[k] for k in ("target_text", "version", "issue", "severity", "text")},
            **{k: item[k] for k in ("evidence", "response", "verdict", "outcome", "standing")},
            "contests_answer": item["contests_answer"],
        }

    def current_target(self, item: dict) -> str | None:
        """The target as it stands now, or None when the words objected to are gone.

        After a correction F3 may be another finding than the F3 an objection was about.
        """
        synthesis, target = self.result["synthesis"], item["target"]
        now = {f["id"]: (f["id"], f["text"]) for f in synthesis["findings"]}
        for number, step in enumerate(synthesis["next_steps"], 1):
            now[f"step:{number}"] = (f"NS{number}", step["text"])
        answer = synthesis["answer"]
        now["answer"] = ("answer", answer["text"] if answer else synthesis["inconclusive_reason"])
        now["synthesis"] = ("synthesis", None)
        ref, text = now.get(target, (None, None))
        return ref if text == item["target_text"] else None

    def call(self, item: dict) -> dict:
        spec = item["spec"]
        pattern = re.compile(re.escape(item["name"]) + r"(?:-a\d+)?\.request\.json")
        sizes = [
            r["bytes"] for r in request_files(self.folder / "calls") if pattern.fullmatch(r["name"])
        ]
        return {
            **{k: item[k] for k in ("name", "role")},
            "actor": spec["id"],
            "participant": spec["id"]
            if spec["id"] in {p["id"] for p in self.result["participants"]}
            else None,
            "provider": spec["provider"],
            **{k: item[k] for k in ("requested_model", "reported_model", "round")},
            "attempts": len(item["attempts"]),
            "outcome": item["outcome"],
            "seconds": item["seconds"],
            "request_bytes": max(sizes, default=None),
        }


def qualified(ref: str, pid: str) -> str:
    """A participant's own premise or statement under its full name."""
    return f"{pid}.{ref}" if re.fullmatch(r"[CS][0-9]{1,3}", ref) else ref


def earlier(synthesis: dict | None) -> dict | None:
    return synthesis and {
        **EXPERIMENT,
        "answer": synthesis["answer"] and synthesis["answer"]["text"],
        "inconclusive_reason": synthesis["inconclusive_reason"],
        "findings": [
            {k: f[k] for k in ("id", "status", "text", "contested", "dissent")}
            for f in synthesis["findings"]
        ],
        "next_steps": [step["text"] for step in synthesis["next_steps"]],
    }


def request_files(folder: Path) -> list[dict]:
    return [
        {"name": path.name, "bytes": path.stat().st_size}
        for path in sorted(folder.glob("*.request.json"))
    ]


# ---------------------------------------------------------------- the graph


def run_refs(run: dict) -> dict[str, tuple[str, str]]:
    """Everything of one run that can be referred to: ref -> (node type, text)."""
    answer = run["answer"]
    refs = {
        "answer": ("answer", answer["text"] or answer["inconclusive_reason"] or ""),
        "synthesis": ("synthesis", "The synthesis as a whole"),
        "framing": ("framing", "The way the question is posed"),
    }
    for p in run["participants"]:
        refs[p["id"]] = ("participant", p["id"])
        if said := p["final_answer"] or p["inconclusive_reason"]:
            refs[f"{p['id']}.answer"] = ("participant_answer", said)
    refs |= {f["id"]: ("finding", f["text"]) for f in run["findings"]}
    refs |= {s["ref"]: ("statement", s["text"]) for s in run["statements"]}
    refs |= {i["ref"]: ("ledger_item", i["text"] or "") for i in run["ledger"]}
    refs |= {c["ref"]: ("challenge", c["text"]) for c in run["challenges"]}
    refs |= {o["id"]: ("objection", o["text"]) for o in run["objections"]}
    refs |= {f"OQ{n}": ("open_question", t) for n, t in enumerate(run["open_questions"], 1)}
    refs |= {f"CC{n}": ("change_condition", t) for n, t in enumerate(run["change_conditions"], 1)}
    refs |= {f"NS{n}": ("next_step", s["text"]) for n, s in enumerate(run["next_steps"], 1)}
    return refs


def short(text: str, limit: int = 90) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def build_graph(run: dict, case: dict) -> dict:
    """Recorded links only. Nothing is read out of the wording of a text."""
    refs = run_refs(run)
    nodes = {
        ref: node(kind, ref, text)
        for ref, (kind, text) in refs.items()
        if kind != "change_condition"
    }
    entries = {entry["id"]: entry for entry in case["entries"]}
    edges: dict[str, dict] = {}

    def link(source: str, relation: str, target: str, **attributes):
        # A target that is not there is reported by the reference check, not hidden here.
        start = nodes[source]["id"]
        end = nodes[target]["id"] if target in nodes else f"missing:{target}"
        name = f"{relation}|{start}|{end}"
        blank = {"outcome": None, "standing": None, "ambiguous": None, "agreement_state": None}
        edges.setdefault(
            name,
            {
                "id": name,
                "source": start,
                "target": end,
                "relation": relation,
                "attributes": blank | attributes,
            },
        )

    def cite(source: str, quotes: list[dict]):
        certain = {i for q in quotes if not q["ambiguous"] for i in q["entry_ids"]}
        for name in dict.fromkeys(i for q in quotes for i in q["entry_ids"]):
            key = f"entry:{name}"
            nodes.setdefault(key, node("entry", name, entries[name]["text"]))
            link(source, "cites", key, ambiguous=name not in certain)

    for item in run["findings"]:
        for ref in item["derived_from"]:
            link(item["id"], "derived_from", ref)
        cite(item["id"], item["quotes"])
    for ref in run["answer"]["basis"]:
        link(ref, "in_answer", "answer")
    for number, step in enumerate(run["next_steps"], 1):
        for ref in step["basis"]:
            link(f"NS{number}", "rests_on", ref)
    for item in run["statements"]:
        for ref in item["basis"]:
            link(item["ref"], "rests_on", ref)
        cite(item["ref"], item["quotes"])
    for item in run["ledger"]:
        cite(item["ref"], item["quotes"])
    for p in run["participants"]:
        for ref in p["answer_basis"]:
            link(f"{p['id']}.answer", "rests_on", ref)
    altered = {(c["ref"], c["round"]) for c in run["changes"]}
    for item in run["challenges"]:
        state = {"outcome": item["outcome"], "standing": item["standing"]}
        link(item["ref"], "challenges", item["target"], **state)
        if (item["target"], item["round"]) in altered and item["outcome"].startswith("answered_by"):
            link(item["ref"], item["outcome"], item["target"], **state)
        cite(item["ref"], item["quotes"])
    for item in run["objections"]:
        if item["target_ref"]:
            link(item["id"], "objects_to", item["target_ref"], standing=item["standing"])
    for item in run["agreements"]:
        link(item["participant"], "agrees_with", item["target"], agreement_state=item["state"])
    return {"nodes": list(nodes.values()), "edges": list(edges.values())}


def node(kind: str, ref: str, text: str) -> dict:
    return {**EXPERIMENT, "id": f"{kind}:{ref}", "type": kind, "label": short(text), "ref": ref}


def dangling_in_run(run: dict, entries: set[str]) -> list[str]:
    refs = run_refs(run)
    found = []

    def check(where: str, wanted):
        found.extend(f"{where}: {ref}" for ref in wanted if ref is not None and ref not in refs)

    check("answer.basis", run["answer"]["basis"])
    check("answer.floor_source", [run["answer"]["floor_source"]])
    check("answer.serious_challenges", run["answer"]["serious_challenges"])
    check("audit.standing", run["audit"]["standing"])
    for f in run["findings"]:
        check(f"{f['id']}.derived_from", f["derived_from"])
        check(f"{f['id']}.floor_source", [f["floor_source"]])
        for part, wanted in f["trace"].items():
            check(f"{f['id']}.trace.{part}", wanted)
    for s in run["statements"]:
        check(f"{s['ref']}.basis", s["basis"])
    for c in run["challenges"]:
        check(f"{c['ref']}.target", [c["target"], *c["moved_to"]])
    for c in run["changes"]:
        check("changes", [c["ref"]])
    for a in run["agreements"]:
        check("agreements", [a["participant"], a["target"]])
    for o in run["objections"]:
        check(f"{o['id']}.evidence", [o["target_ref"], *o["evidence"]])
    for number, step in enumerate(run["next_steps"], 1):
        check(f"NS{number}.basis", step["basis"])
    for p in run["participants"]:
        check(f"{p['id']}.answer_basis", p["answer_basis"])
    for conflict in run["reading_conflicts"]:
        check("reading_conflicts", [p["ref"] for p in conflict["premises"]])
    nodes = {n["id"] for n in run["graph"]["nodes"]}
    for edge in run["graph"]["edges"]:
        for end in (edge["source"], edge["target"]):
            if end not in nodes:
                found.append(f"graph {edge['relation']}: {end}")
    for item in [*run["findings"], *run["statements"], *run["ledger"], *run["challenges"]]:
        for quote in item["quotes"]:
            found += [f"quote: {i}" for i in quote["entry_ids"] if i not in entries]
    return found


# ---------------------------------------------------------------- arms


def known(value):
    """The run writes these words where a provider said nothing."""
    return None if value in ("not reported", "not set") else value


def total(value: dict) -> dict:
    match = re.fullmatch(r"(\d+) of (\d+) calls", value["from"])
    if not match:
        raise ExportError("A total does not say how many calls it covers")
    return {**value, "reported": int(match[1]), "of": int(match[2])}


def build_arm(folder: Path, index: int, metrics: dict, case: dict, hashes: dict, key: dict) -> dict:
    base = metrics["arm"]
    kind = look_up(ARM_KINDS, base.split("-")[0], "arm")
    roles = {
        name: {
            "provider": role["provider"],
            "requested_model": known(role["requested_model"]),
            "reported_models": known(role["reported_models"]) or [],
            "effort": known(role["effort"]),
            "usage": known(role["usage_as_reported"]),
        }
        for name, role in metrics["roles"].items()
    }
    calls, tribunal, output, output_source = folder / "arms" / base / "calls", None, None, None
    if kind.startswith("tribunal"):
        if run_id := metrics.get("run_id"):
            if not re.fullmatch(r"run-[0-9a-f]+", run_id):
                raise ExportError(f"{base}: unexpected run id")
            run = folder / "runs" / run_id
            calls = run / "calls"
            if (run / "result.json").exists() and metrics["status"] == "complete":
                result = load(run / "result.json")
                check_result(result, run_id, base, hashes)
                tribunal = Run(result, case, run).build()
        if metrics["status"] == "complete" and tribunal is None:
            raise ExportError(f"{folder.name}: arm {base} is complete but has no result.json")
    elif metrics["status"] in {"complete", "partial"}:
        name = next((n for n, arm in key.get("outputs", {}).items() if arm == base), None)
        neutral, raw = folder / "eval" / f"{name}.md", folder / "arms" / base / "output.md"
        source, output_source = (neutral, "eval") if name else (raw, "arm")
        try:
            output = source.read_text(encoding="utf-8")
        except (OSError, UnicodeError):
            raise ExportError(f"{folder.name}: the output of arm {base} is missing") from None
    requests = request_files(calls)
    return {
        **EXPERIMENT,
        "id": base,
        "base_id": base,
        "source": index,
        "kind": kind,
        "label": metrics["what"],
        "status": metrics["status"],
        "error": metrics["error"],
        **{k: metrics[k] for k in ("calls", "attempts", "rejected", "failed")},
        **{k: metrics[k] for k in ("wall_seconds", "call_seconds")},
        **{k: total(metrics[k]) for k in ("input_tokens", "output_tokens", "cost_usd")},
        "participants": metrics["participants"],
        "roles": roles,
        "models_reported": sorted({m for role in roles.values() for m in role["reported_models"]}),
        "largest_request_bytes": max((r["bytes"] for r in requests), default=None),
        "requests": requests,
        "output_markdown": output,
        "output_source": output_source,
        "tribunal": tribunal,
    }


def check_result(result: dict, run_id: str, arm: str, hashes: dict) -> None:
    given = result["input"]
    documents = {f"documents/{d['name']}": d["sha256"] for d in given["documents"]}
    seen = documents | {
        "context.txt": given["context_sha256"],
        "question.txt": digest(given["question"].encode()),
    }
    if result["run_id"] != run_id or seen != hashes:
        raise ExportError(f"Arm {arm}: result.json belongs to another run or another input")


def not_run(name: str) -> dict:
    nothing = {"sum": None, "from": "0 of 0 calls"}
    return {
        "arm": name,
        "what": "planned, but the benchmark stopped before it had a result",
        "status": "not_run",
        "error": None,
        **dict.fromkeys(("calls", "attempts", "rejected", "failed"), 0),
        **dict.fromkeys(("wall_seconds", "call_seconds")),
        **dict.fromkeys(("input_tokens", "output_tokens", "cost_usd"), nothing),
        "participants": [],
        "roles": {},
    }


def build_core(folders: list[Path]) -> tuple[list[dict], dict, list[dict]]:
    """Sources, case and arms."""
    if len({folder.resolve() for folder in folders}) != len(folders):
        raise ExportError("The same run folder was given twice")
    sources, arms, frozen, case = [], [], None, None
    for index, folder in enumerate(folders):
        record = load(folder / "benchmark.json")
        if record["status"] == "running":
            raise ExportError(f"{folder.name}: the benchmark has not finished")
        files = read_frozen(folder, record)
        if frozen is None:
            frozen, case = files, build_case(files)
        elif files != frozen:
            differ = sorted(
                n for n in files.keys() | frozen.keys() if files.get(n) != frozen.get(n)
            )
            raise ExportError(
                f"{folder.name}: the frozen input differs from {folders[0].name} in "
                + ", ".join(differ)
            )
        path, key_path = folder / "metrics.json", folder / "eval" / "key.json"
        done = {m["arm"]: m for m in load(path)["arms"]} if path.exists() else {}
        key = load(key_path) if key_path.exists() else {}
        names = []
        for name in dict.fromkeys([*record["arms"], *done]):
            arm = build_arm(
                folder, index, done.get(name) or not_run(name), case, record["frozen_sha256"], key
            )
            repeats = sum(other["base_id"] == name for other in arms)
            arm["id"] = f"{name}.{repeats + 1}" if repeats else name
            arms.append(arm)
            names.append(arm["id"])
        sources.append(
            {
                "index": index,
                "folder_name": folder.resolve().name,
                "plan_fingerprint": record.get("plan"),
                "status": record.get("status"),
                "engine_version": record.get("version"),
                "mode": record.get("mode"),
                "self_critique_rounds": record.get("self_critique_rounds"),
                "started_utc": record.get("started_at"),
                "finished_utc": record.get("finished_at"),
                "arms": names,
                "frozen_sha256": record["frozen_sha256"],
                "rubric_sha256": record.get("rubric_sha256"),
                "prompt_sha256": record.get("prompt_sha256", {}),
            }
        )
    return sources, case, arms


def primary(arms: list[dict]) -> str | None:
    """The full tribunal if it has a result, else the one without review."""
    having = [arm for arm in arms if arm["tribunal"]]
    having.sort(key=lambda arm: arm["base_id"] != "D")
    return having[0]["id"] if having else None


# ---------------------------------------------------------------- model-written parts


class Resolver:
    """References from an analysis, a decision study or a reader report."""

    # A participant or the synthesis as a whole is not something that can support a claim.
    NOT_CITABLE = {"participant", "synthesis"}

    def __init__(self, bundle: dict):
        self.entries = {entry["id"] for entry in bundle["case"]["entries"]}
        self.primary = bundle["bundle"]["primary_arm"]
        self.runs = {arm["id"]: arm["tribunal"] for arm in bundle["arms"] if arm["tribunal"]}
        self.arms = {
            arm: {ref for ref, (kind, _) in run_refs(run).items() if kind not in self.NOT_CITABLE}
            for arm, run in self.runs.items()
        }

    def split(self, ref: str) -> tuple[str | None, str]:
        """The arm that a reference means, and the reference inside it."""
        arm, colon, rest = ref.partition(":")
        return (arm, rest) if colon and arm in self.arms else (self.primary, ref)

    def __contains__(self, ref: str) -> bool:
        if ref in self.entries:
            return True
        arm, rest = self.split(ref)
        return arm is not None and rest in self.arms[arm]

    def finding(self, ref: str) -> dict | None:
        arm, rest = self.split(ref)
        findings = self.runs[arm]["findings"] if arm else []
        return next((f for f in findings if f["id"] == rest), None)

    def is_change(self, ref: str) -> bool:
        arm, rest = self.split(ref)
        return arm is not None and any(c["ref"] == rest for c in self.runs[arm]["changes"])


def refs_in(value, path: str = ""):
    """(path, ref) for every `ref` and `refs` field."""
    if isinstance(value, dict):
        for key, item in value.items():
            if key == "ref":
                yield f"{path}.ref", item
            elif key == "refs":
                yield from ((f"{path}.refs", ref) for ref in item)
            else:
                yield from refs_in(item, f"{path}.{key}")
    elif isinstance(value, list):
        for number, item in enumerate(value):
            yield from refs_in(item, f"{path}[{number}]")


PERCENT = re.compile(r"\d+(?:[.,]\d+)?\s*(?:%|‰|percent\b|per cent\b|phần trăm)", re.IGNORECASE)
ODDS = re.compile(
    r"\b(?:probabilit(?:y|ies)|likelihood|odds|chances?|weight(?:ed|ing)?|xác suất|trọng số)\b"
    r"[^.\n\d]{0,30}\d"
    r"|\b\d+(?:[.,]\d+)?\s*(?:in|out of)\s*\d+\s*(?:chance|probability|odds)\b",
    re.IGNORECASE,
)


def invented_numbers(value, given: str, path: str = "") -> list[str]:
    """Percentages and probabilities in prose that are not in the run. A heuristic."""
    if isinstance(value, dict):
        return [e for k, v in value.items() for e in invented_numbers(v, given, f"{path}.{k}")]
    if isinstance(value, list):
        return [e for n, v in enumerate(value) for e in invented_numbers(v, given, f"{path}[{n}]")]
    if not isinstance(value, str):
        return []
    return [
        f"{path}: states a percentage or a probability that is not in the run"
        for pattern in (PERCENT, ODDS)
        for match in pattern.finditer(value)
        if " ".join(match[0].split()).casefold() not in given
    ]


# One number, date or time. Digits inside a name or a reference such as F3 or context:13 are none.
NUMBER = re.compile(r"(?<![\w:])\d+(?:[.,:]\d+)*")
NOT_PROSE = {"origin", "provenance", "review", "lang", "chosen_option", "status_word"} | {
    # A quote is compared with its entry instead.
    *("refs", "finding_refs", "change_ref", "quote_ref", "quote"),
}


def numbers_in(text: str) -> set[str]:
    """Numbers written with digits. 1,200 and 1.200 are the same; so are 2.50 and 2,5."""
    found = set()
    for match in NUMBER.finditer(re.sub(r"(?<=\d)T(?=\d)", " ", text)):
        number = match[0]
        if re.fullmatch(r"[1-9]\d{0,2}(?:[.,]\d{3})+", number):
            number = re.sub(r"[.,]", "", number)
        elif re.fullmatch(r"\d+[.,]\d+", number):
            number = number.replace(",", ".").rstrip("0").rstrip(".")
        found.add(number)
    return found


def prose_in(value, path: str = ""):
    """(path, text) for every text of a digest."""
    if isinstance(value, dict):
        for key, item in value.items():
            if key not in NOT_PROSE:
                yield from prose_in(item, f"{path}.{key}")
    elif isinstance(value, list):
        for number, item in enumerate(value):
            yield from prose_in(item, f"{path}[{number}]")
    elif isinstance(value, str):
        yield path, value


def texts_in(value):
    if isinstance(value, dict | list):
        for item in value.values() if isinstance(value, dict) else value:
            yield from texts_in(item)
    elif isinstance(value, str) and not re.fullmatch(r"[0-9a-f]{64}", value):
        yield value


def recorded_numbers(bundle: dict) -> set[str]:
    """What a digest may state in digits: numbers in the texts, measurements, and plain counts."""
    parts = [bundle[key] for key in ("case", "arms", "analysis", "decision_study")]
    found = set().union(*(numbers_in(text) for part in parts for text in texts_in(part)))
    measured, counts = [], [len(bundle["arms"]), len(bundle["case"]["documents"])]

    def count(items: list, *keys: str):
        counts.append(len(items))
        for key in keys:
            values = [item[key] for item in items]
            counts.extend(values.count(value) for value in set(values))

    for arm in [*bundle["arms"], *(bundle["decision_study"] or {}).get("arms", [])]:
        measured += [arm.get(k) for k in ("calls", "attempts", "rejected", "failed")]
        measured += [arm.get(k) for k in ("wall_seconds", "call_seconds")]
        for key in ("input_tokens", "output_tokens", "cost_usd"):
            value = arm.get(key)
            measured.append(value["sum"] if isinstance(value, dict) else value)
    count(bundle["case"]["entries"], "source_kind")
    for run in (arm["tribunal"] for arm in bundle["arms"] if arm["tribunal"]):
        count(run["findings"], "status", "contested")
        count(run["challenges"], "outcome", "standing", "raised_by", "severity")
        count(run["changes"], "action", "participant")
        count(run["objections"], "outcome", "standing")
        for key in ("participants", "statements", "ledger", "agreements", "open_questions"):
            count(run[key])
        for key in ("change_conditions", "next_steps", "calls"):
            count(run[key])
        counts.append(run["rounds"])
    if analysis := bundle["analysis"]:
        count(analysis["hypotheses"], "epistemic_status")
        count((analysis["decision"] or {}).get("options", []))
    for value in measured:
        if value is not None:
            found |= {f"{round(value, digits):g}" for digits in (1, 2)}
            found |= {str(value), str(round(value))}
    return found | {str(number) for number in counts}


def foreign_numbers(digests: list[dict], bundle: dict) -> list[str]:
    recorded = recorded_numbers(bundle) if digests else set()
    return [
        f"digests{path}: states a number that is not in the bundle"
        for path, text in prose_in(digests)
        if numbers_in(text) - recorded
    ]


def set_origin(item: dict, origin: str, path: str) -> dict:
    """The exporter decides the layer. A file that claims another one is refused."""
    if not isinstance(item, dict):
        raise ExportError(f"{path}: expected an object")
    if item.get("origin", origin) != origin:
        raise ExportError(f"{path}.origin: must be {origin}")
    return {"origin": origin} | item


def each(item: dict, key: str, change) -> None:
    """Apply `change` to the items of a list, leaving a wrong type to the schema check."""
    if isinstance(item.get(key), list):
        item[key] = [change(x, f"{key}[{n}]") for n, x in enumerate(item[key])]


def verdict(value, path: str):
    return value if value is None else set_origin(value, RECOMMENDATION, path)


def complete_analysis(raw) -> dict:
    """Fill in what the exporter owns: origins, and `unreviewed` where no review was given."""
    if not isinstance(raw, dict):
        raise ExportError("The analysis must be an object")
    analysis = {"decision": None} | json.loads(json.dumps(raw))

    def reviewed(link, path):
        if not isinstance(link, dict):
            raise ExportError(f"{path}: expected an object")
        blank = {"status": "unreviewed", "reviewer_model": None, "note": None}
        given = link.get("review") or {}
        return link | {"review": blank | given if isinstance(given, dict) else given}

    def hypothesis(item, path):
        item = set_origin(item, POST_HOC, path)
        each(item, "supporting", reviewed)
        each(item, "counter", reviewed)
        return item

    each(analysis, "hypotheses", hypothesis)
    if analysis["decision"] is not None:
        decision = set_origin(analysis["decision"], RECOMMENDATION, "decision")
        decision.setdefault("verdicts_by_source", [])
        if "verdict" in decision:
            decision["verdict"] = verdict(decision["verdict"], "decision.verdict")

        def sourced(item, path):
            if not isinstance(item, dict):
                raise ExportError(f"{path}: expected an object")
            return item | {"verdict": verdict(item.get("verdict"), f"{path}.verdict")}

        each(decision, "verdicts_by_source", sourced)
        for option in decision.get("rules") or []:
            if isinstance(option, dict) and isinstance(option.get("when"), dict):
                option["when"] = {"all": [], "none": []} | option["when"]
        analysis["decision"] = decision
    return analysis


def complete_study(raw) -> dict:
    study = set_origin(json.loads(json.dumps(raw)), RECOMMENDATION, "decision_study")
    study = {"options": None, "assessment": None} | study

    def arm(item, path):
        item = set_origin(item, RECOMMENDATION, path)
        blank = {"verdict": None, "transcript_ref": None}
        item = blank | item
        item["verdict"] = verdict(item["verdict"], f"{path}.verdict")
        each(item, "objections_raised", lambda x, _: {"decision_relevant": None} | x)
        return item

    each(study, "arms", arm)
    each(study, "preferences_stated", lambda x, _: {"id": None} | x)
    return study


DIGEST_ITEMS = ("conclusion", "support", "pivot", "why_it_matters", "recommendation", "method")
DIGEST_LISTS = ("uncertain", "key_findings", "revealed", "changed", "disagreements")
# The dashboard sets the claim inside its first figure. It is not in the schema: older bundles load.
CLAIM_LENGTH = 120
# What the first screen shows at once. Longer texts are accepted and named: the dashboard folds the end of them.
FIRST_SCREEN = {
    "conclusion.body": (220, 220),
    "support.statement": (110, 270),
    "why_it_matters.text": (110, 200),
}


def complete_digest(raw, bundle: dict, name: str) -> dict:
    """Fill in origins, `unreviewed`, and the recorded status of the findings that are retold."""
    if not isinstance(raw, dict):
        raise ExportError(f"{name}: a digest must be an object")
    value = set_origin(json.loads(json.dumps(raw)), POST_HOC, name)
    value = {"pivot": None, "recommendation": None} | value
    resolver = Resolver(bundle)

    def item(part, path):
        part = set_origin(part, POST_HOC, f"{name}.{path}")
        blank = {"status": "unreviewed", "reviewer_model": None, "note": None}
        given = part.get("review") or {}
        return part | {"review": blank | given if isinstance(given, dict) else given}

    def finding(part, path):
        part = item(part, path)
        refs = part.get("finding_refs")
        if isinstance(refs, list):
            # Checked here, because the status cannot be read from anything else.
            wrong = [str(ref) for ref in refs if not resolver.finding(str(ref))]
            refuse(
                [f"{name}.{path}.finding_refs: {ref} is not a finding" for ref in wrong],
                "References that lead nowhere",
            )
        if status := recorded_status(part, resolver):
            part = {"status_word": status} | part
        return part

    def uncertain(part, path):
        return {"who_could_answer": None} | item(part, path)

    for key in DIGEST_ITEMS:
        if value.get(key) is not None:
            value[key] = item(value[key], key)
    if value["pivot"] is not None:
        value["pivot"].setdefault("missing", None)
    special = {"key_findings": finding, "uncertain": uncertain}
    for key in DIGEST_LISTS:
        each(value, key, special.get(key, item))
    return value


def first_sentence(text: str) -> str:
    for end in re.finditer(r"[.!?][\"”’)]?\s+[\"“‘(]?(\w)", text):
        if end[1].isupper():
            return text[: end.start() + 1]
    return text


def first_screen_notes(digests: list[dict]) -> list[str]:
    """Texts of the first screen that are longer than it shows. Advice, not an error."""
    notes = []
    for index, value in enumerate(digests):
        for path, (first, whole) in FIRST_SCREEN.items():
            part, key = path.split(".")
            text = value[part][key]
            lead = first_sentence(text)
            if len(lead) > first or len(text) > whole:
                notes.append(
                    f"digests[{index}].{path}: {len(lead)} characters in the first sentence and "
                    f"{len(text)} in all; the first screen has room for {first} and {whole}"
                )
    return notes


def recorded_status(item: dict, resolver: Resolver) -> str | None:
    """The status of the findings of one item. Of several, the weakest, so nothing is overstated."""
    refs = item.get("finding_refs")
    refs = refs if isinstance(refs, list) else []
    found = [resolver.finding(ref) for ref in refs if isinstance(ref, str)]
    order = load(SCHEMA)["$defs"]["Floor"]["enum"]  # strongest first
    return max((f["status"] for f in found if f), key=order.index, default=None)


def digest_errors(digests: list[dict], bundle: dict) -> list[str]:
    """What refs and the schema cannot show: languages, kinds of target, quotes, the chosen option."""
    errors, resolver = [], Resolver(bundle)
    entries = {entry["id"]: entry["text"] for entry in bundle["case"]["entries"]}
    languages = [value["lang"].casefold() for value in digests]
    for index, value in enumerate(digests):
        name = f"digests[{index}]"
        if languages[index] in languages[:index]:
            errors.append(f"{name}.lang: there is already a digest in {value['lang']}")
        for number, item in enumerate(value["key_findings"]):
            status = recorded_status(item, resolver)
            if status and item["status_word"] != status:
                errors.append(
                    f"{name}.key_findings[{number}].status_word: the recorded status is {status}"
                )
        for number, item in enumerate(value["changed"]):
            ref = item["change_ref"]
            if not resolver.is_change(ref):
                errors.append(f"{name}.changed[{number}].change_ref: {ref} was not changed")
        claim = (value["pivot"] or {}).get("claim", "")
        if len(claim) > CLAIM_LENGTH:
            errors.append(
                f"{name}.pivot.claim: {len(claim)} characters, at most {CLAIM_LENGTH} are allowed."
                " Write one short sentence"
            )
        for number, source in enumerate((value["pivot"] or {}).get("sources", [])):
            path, ref = f"{name}.pivot.sources[{number}]", source["quote_ref"]
            if ref not in entries:
                errors.append(f"{path}.quote_ref: {ref} is not an entry")
            elif not source["quote"].strip() or source["quote"] not in entries[ref]:
                errors.append(f"{path}.quote: not found word for word in {ref}")
        if recommendation := value["recommendation"]:
            path = f"{name}.recommendation"
            decision = (bundle["analysis"] or {}).get("decision")
            if not decision:
                errors.append(f"{path}: the bundle has no decision to retell")
            elif recommendation["chosen_option"] != decision["verdict"]["chosen_option"]:
                errors.append(f"{path}.chosen_option: the verdict chose another option")
    return errors


def repeated(items: list[dict], what: str) -> list[str]:
    ids = [item["id"] for item in items if item["id"] is not None]
    return [f"{what}: id {i} is used twice" for i in sorted({i for i in ids if ids.count(i) > 1})]


def missing(path: str, wanted, allowed) -> list[str]:
    return [f"{path}: {name}" for name in wanted if name not in allowed]


def verdict_errors(value: dict | None, path: str, options: set, conditions: set) -> list[str]:
    if value is None:
        return []
    return missing(f"{path}.chosen_option", [value["chosen_option"]], options) + missing(
        f"{path}.conditional_on", value["conditional_on"], conditions
    )


def link_errors(analysis: dict | None, study: dict | None) -> list[str]:
    """Ids that the model-written parts define and use among themselves."""
    errors, options, conditions = [], set(), set()
    if analysis:
        hypotheses = analysis["hypotheses"]
        ids = {h["id"] for h in hypotheses}
        errors += repeated(hypotheses, "hypotheses")
        for h in hypotheses:
            errors += missing(f"{h['id']}.alternatives", h["alternatives"], ids - {h["id"]})
    arms = {arm["id"] for arm in study["arms"]} if study else set()
    if decision := analysis and analysis["decision"]:
        options = {o["id"] for o in decision["options"]}
        both = decision["assumptions"] + decision["preferences"]
        conditions = {c["id"] for c in both}
        errors += repeated(decision["options"], "options") + repeated(decision["rules"], "rules")
        errors += repeated(both, "assumptions and preferences")
        for rule in decision["rules"]:
            when = rule["when"]["all"] + rule["when"]["none"]
            if not when:
                errors.append(f"rule {rule['id']}: has no condition")
            errors += missing(f"rule {rule['id']}.when", when, conditions)
            errors += missing(f"rule {rule['id']}.favours", rule["favours"], options)
        errors += verdict_errors(decision["verdict"], "decision.verdict", options, conditions)
        for item in decision["verdicts_by_source"]:
            source = item["source"]
            errors += verdict_errors(item["verdict"], f"verdict of {source}", options, conditions)
            if re.fullmatch(r"S[0-9]", source) and source not in arms:
                errors.append(f"verdicts_by_source: {source} is not an arm of the decision study")
    if study:
        errors += repeated(study["arms"], "decision_study.arms")
        errors += repeated(study["preferences_stated"], "decision_study.preferences_stated")
        if study["options"] is not None:
            errors += repeated(study["options"], "decision_study.options")
            options = {o["id"] for o in study["options"]}
        conditions = conditions | {p["id"] for p in study["preferences_stated"] if p["id"]}
        for arm in study["arms"]:
            errors += verdict_errors(
                arm["verdict"], f"decision_study {arm['id']}", options, conditions
            )
        if assessment := study["assessment"]:
            criteria = {r["criterion"] for r in assessment["rubric"]}
            for score in assessment["scores"] or []:
                errors += missing("decision_study.scores.arm", [score["arm"]], arms)
                errors += missing("decision_study.scores.criterion", [score["criterion"]], criteria)
    return errors


FRONT_MATTER = re.compile(r"\A---\r?\n(.*?)\r?\n---\r?\n", re.DOTALL)
READER_REF = re.compile(r"\[\[([^\[\]\n]*)\]\]")


def read_reader(options: dict) -> dict:
    """A Markdown file. The author may be named in front matter or by option."""
    path = options["path"]
    try:
        text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as exc:
        raise ExportError(f"Cannot read {path.name}: {type(exc).__name__}") from None
    said = {}
    if match := FRONT_MATTER.match(text):
        text = text[match.end() :]
        for line in match[1].splitlines():
            name, _, value = line.partition(":")
            said[name.strip()] = value.strip().strip("\"'")
        if extra := sorted(set(said) - {"author_model", "written_utc", "lang", "edition"}):
            raise ExportError(f"{path.name}: unknown front matter {extra}")
    return {
        "lang": options.get("lang") or said.get("lang") or "en",
        "edition": options.get("edition") or said.get("edition") or "standard",
        "markdown": text.lstrip("\r\n"),
        "author": {
            "model": options.get("author") or said.get("author_model") or None,
            "written_utc": options.get("written") or said.get("written_utc") or None,
        },
    }


# ---------------------------------------------------------------- everything together

SUSPECT = {
    "an e-mail address": re.compile(r"[\w.+-]+@(?:[\w-]+\.)+[A-Za-z]{2,}"),
    "a local path": re.compile(r"/(?:Users|home|root|private/(?:tmp|var))/|[A-Za-z]:\\+Users\\"),
    "a private key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "something shaped like a credential": re.compile(
        r"\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bAKIA[A-Z0-9]{16}\b"
        r"|\bAIza[\w-]{30,}|\bxox[abprs]-[\w-]{10,}|\beyJ[\w-]{10,}\.[\w-]{10,}\."
    ),
}


def suspicious(value, path: str = "$") -> list[str]:
    """Where a bundle holds something that must not be public. Names the place, not the text."""
    if isinstance(value, dict):
        named = [e for k in value for e in suspicious(k, f"{path} (a key)")]
        return named + [e for k, v in value.items() for e in suspicious(v, f"{path}.{k}")]
    if isinstance(value, list):
        return [e for n, v in enumerate(value) for e in suspicious(v, f"{path}[{n}]")]
    if not isinstance(value, str):
        return []
    return [f"{path}: {what}" for what, pattern in SUSPECT.items() if pattern.search(value)]


def build_bundle(
    folders: list[Path],
    title: str,
    *,
    synthetic: bool = False,
    analysis=None,
    study=None,
    digests: list | None = None,
    readers: list[dict] | None = None,
) -> dict:
    """The complete, checked bundle, or ExportError."""
    sources, case, arms = build_core(folders)
    core = json.dumps([case, arms], sort_keys=True, ensure_ascii=False)
    bundle = {
        "schema_version": "1.1",
        "bundle": {
            "id": "bundle-" + digest(core.encode())[:16],
            "title": title,
            "created_utc": max(s["finished_utc"] or "" for s in sources),
            "synthetic": synthetic,
            "primary_arm": primary(arms),
            "generator": {"name": "scripts/export_bundle.py", "version": VERSION},
            "sources": sources,
        },
        "case": case,
        "arms": arms,
        "analysis": None if analysis is None else complete_analysis(analysis),
        "decision_study": None if study is None else complete_study(study),
        "digests": [],
        "reader_reports": readers or [],
    }
    bundle["digests"] = [
        complete_digest(raw, bundle, f"digests[{n}]") for n, raw in enumerate(digests or [])
    ]
    schema = load(SCHEMA)
    refuse(schema_errors(bundle, schema, schema), "The bundle does not match the schema")
    entries = {entry["id"] for entry in case["entries"]}
    dangling = [
        f"{arm['id']}: {problem}"
        for arm in arms
        if arm["tribunal"]
        for problem in dangling_in_run(arm["tribunal"], entries)
    ]
    resolver = Resolver(bundle)
    written = {key: bundle[key] for key in ("analysis", "decision_study")}
    dangling += [f"{path[1:]}: {ref}" for path, ref in refs_in(written) if ref not in resolver]
    dangling += link_errors(bundle["analysis"], bundle["decision_study"])
    hypotheses = {h["id"] for h in (bundle["analysis"] or {}).get("hypotheses", [])}
    # Like a reader report, a digest may also name a hypothesis.
    dangling += [
        f"digests{path}: {ref}"
        for path, ref in refs_in(bundle["digests"])
        if ref not in resolver and ref not in hypotheses
    ]
    names = [(r["lang"], r["edition"]) for r in bundle["reader_reports"]]
    for name in sorted({n for n in names if names.count(n) > 1}):
        dangling.append(f"reader report {'/'.join(name)}: given twice")
    for report in bundle["reader_reports"]:
        dangling += [
            f"reader report {report['lang']}/{report['edition']}: {ref}"
            for ref in dict.fromkeys(READER_REF.findall(report["markdown"]))
            if ref not in resolver and ref not in hypotheses
        ]
    refuse(dangling, "References that lead nowhere")
    refuse(digest_errors(bundle["digests"], bundle), "A digest does not agree with the record")
    # The entries once more as plain text: in `core`, line breaks and quotation marks are escaped.
    given = [core, *(entry["text"] for entry in case["entries"])]
    given = " ".join(" ".join(given).split()).casefold()
    invented = invented_numbers(written | {"digests": bundle["digests"]}, given)
    invented += foreign_numbers(bundle["digests"], bundle)
    refuse(invented, "Numbers that the run does not contain")
    if synthetic:
        text = " ".join([case["question"], case["context"] or ""]).casefold()
        if "synthetic" not in text:
            raise ExportError(
                "--synthetic was given, but neither the question nor the context says 'synthetic'"
            )
        refuse(suspicious(bundle), "Not fit to be public")
    return bundle


def write(bundle: dict, out: Path) -> int:
    """A private bundle may not be written inside a Git work tree, and only its owner can read it."""
    synthetic = bundle["bundle"]["synthetic"]
    parent = out.resolve().parent
    if not synthetic and any((folder / ".git").exists() for folder in (parent, *parent.parents)):
        raise ExportError("A private bundle must be written outside every Git work tree")
    data = (json.dumps(bundle, ensure_ascii=False, indent=1) + "\n").encode()
    temporary = out.with_name(f".{out.name}.{os.getpid()}.tmp")
    mode = 0o644 if synthetic else 0o600
    try:
        with open(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode), "wb") as file:
            file.write(data)
        os.replace(temporary, out)
    except OSError as exc:
        temporary.unlink(missing_ok=True)
        raise ExportError(f"Cannot write {out.name}: {exc.strerror}") from None
    return len(data)


def summary(bundle: dict) -> str:
    lines = [f"{len(bundle['case']['entries'])} entries, {len(bundle['arms'])} arms"]
    for arm in bundle["arms"]:
        line = f"{arm['id']}: {arm['status']}"
        if arm["error"]:
            line += f" ({arm['error']['kind']})"
        if run := arm["tribunal"]:
            graph = run["graph"]
            line += (
                f", {len(run['findings'])} findings, {len(run['challenges'])} challenges, "
                f"{len(graph['nodes'])} nodes, {len(graph['edges'])} edges"
            )
        lines.append(line)
    return "\n".join(lines)


class Reader(argparse.Action):
    """--reader starts a report; the other --reader-* options belong to the one before them."""

    def __call__(self, parser, namespace, values, option_string=None):
        reports = list(getattr(namespace, "readers", None) or [])
        if self.dest == "reader":
            reports.append({"path": Path(values)})
        elif not reports:
            parser.error(f"{option_string} must follow --reader")
        else:
            reports[-1] = reports[-1] | {self.dest.removeprefix("reader_"): values}
        namespace.readers = reports


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build a result bundle. Calls no model.")
    parser.add_argument("runs", nargs="+", type=Path, metavar="RUN_DIR")
    parser.add_argument("--title", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--synthetic", action="store_true", help="the case is invented")
    parser.add_argument("--analysis", type=Path)
    parser.add_argument("--decision-study", type=Path)
    parser.add_argument(
        "--digest",
        type=Path,
        action="append",
        default=[],
        help="the investigation in plain language; may be repeated, once per language",
    )
    for name in ("", "-lang", "-edition", "-author", "-written"):
        parser.add_argument(f"--reader{name}", action=Reader, default=argparse.SUPPRESS)
    options = parser.parse_args(argv)
    try:
        bundle = build_bundle(
            options.runs,
            options.title,
            synthetic=options.synthetic,
            analysis=load(options.analysis) if options.analysis else None,
            study=load(options.decision_study) if options.decision_study else None,
            digests=[load(path) for path in options.digest],
            readers=[read_reader(r) for r in getattr(options, "readers", [])],
        )
        size = write(bundle, options.out)
    except ExportError as exc:
        print(f"Not exported. {exc}", file=sys.stderr)
        return 1
    except (KeyError, TypeError, AttributeError) as exc:
        print(
            f"Not exported. A run or input file has an unexpected shape ({type(exc).__name__}: "
            f"{exc})",
            file=sys.stderr,
        )
        return 1
    kind = "synthetic" if options.synthetic else "PRIVATE"
    print(f"{options.out.name}: {size:,} bytes, {kind}\n{summary(bundle)}")
    for note in first_screen_notes(bundle["digests"]):
        print(f"Note: {note}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
