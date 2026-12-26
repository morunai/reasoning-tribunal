"""Rules that need the frozen input or the record: references, support, ceilings, traces.

Everything here is mechanical. It establishes where words came from and what a claim
leans on. It cannot establish that a claim is true or that it follows from its quote.
"""

import copy
import json
import re
import unicodedata
from dataclasses import dataclass, field, replace
from decimal import Decimal

from pydantic import ValidationError

from .calculations import units
from .contracts import (
    EVIDENCE_STATUSES,
    GROUNDING_KINDS,
    UNQUOTED_KINDS,
    Answer,
    Assessment,
    Case,
    Ledger,
    Rebuttal,
    Review,
    Statement,
    Synthesis,
)
from .evidence import TribunalError, canonical, structured
from .quoting import Sources, letters, normalize, numbers, scan_numbers, substantial

MAX_PROBLEMS = 20


class Rejected(TribunalError):
    """A reply broke the rules. The message names IDs and rules, never input text."""

    def __init__(self, problems: list[str]):
        shown = problems[:MAX_PROBLEMS]
        if len(problems) > len(shown):
            shown.append(f"and {len(problems) - len(shown)} more problems")
        text = "; ".join(shown)
        super().__init__("".join(c for c in text if unicodedata.category(c)[0] != "C"))


_REF_TOKEN = re.compile(r"\b(?:calc:[A-Za-z][\w-]*|(?:[a-z]\w*\.)?(?:r\d\.)?[CSXF]\d{1,3})\b")
_EMAIL = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


# ---------------------------------------------------------------- the record

# Strongest to weakest. "argument" is a challenge or an answer cited as if it were support.
FLOOR_ORDER = (
    "documented",
    "user_reported",
    "inference",
    "argument",
    "value_judgment",
    "belief",
    "assumption",
    "speculation",
    "unresolved",
)
_LEDGER_LEVEL = {
    "document_statement": "documented",
    "reported_event": "user_reported",
    "constraint": "user_reported",
    "stated_value": "value_judgment",
    "stated_belief": "belief",
    "implied_assumption": "assumption",
    "open_question": "unresolved",
}
UNEXAMINED = "revised, not re-examined"
STANDING = frozenset({"open", "unanswered", "defended", "qualified", UNEXAMINED})


def strength(status: str) -> int:
    """Lower is stronger."""
    return FLOOR_ORDER.index(status)


def weakest(levels) -> str | None:
    return max(levels, key=FLOOR_ORDER.index, default=None)


@dataclass(frozen=True)
class Member:
    """A participant's position as it currently stands."""

    initial: Assessment
    statements: dict[str, Statement]
    answer: Answer | None
    inconclusive_reason: str | None
    retracted: frozenset[str] = frozenset()

    @classmethod
    def of(cls, value: Assessment):
        return cls(
            value, {s.id: s for s in value.statements}, value.answer, value.inconclusive_reason
        )

    def after(self, value: Rebuttal):
        return replace(
            self,
            statements={**self.statements, **{s.id: s for s in value.revised_statements}},
            retracted=self.retracted | set(value.retracted),
            answer=value.answer,
            inconclusive_reason=value.inconclusive_reason,
        )


@dataclass(frozen=True)
class Entry:
    """A challenge on the record, with the reply its target gave, if any."""

    ref: str
    author: str
    round: int  # 0 = raised in the blind assessment
    challenge: object
    action: str | None = None
    reply: str | None = None
    weakened: bool = False  # the revision gave the statement a strictly weaker status

    @property
    def target(self):
        return self.challenge.target

    @property
    def serious(self):
        return self.challenge.severity != "note"


@dataclass
class Record:
    """Everything sealed so far. Members and entries are replaced, never mutated."""

    case: Case
    calculations: list[dict]
    sources: Sources
    ledger: dict = field(default_factory=dict)
    members: dict[str, Member] = field(default_factory=dict)
    entries: dict[str, Entry] = field(default_factory=dict)
    findings: dict = field(default_factory=dict)

    def __post_init__(self):
        self.results = {f"calc:{item['id']}": item for item in self.calculations}
        self.beliefs = []  # (ledger id, source, spans) of quoted items that ground nothing

    # ------------------------------------------------------------ state changes

    def _with(self, **changes) -> "Record":
        trial = copy.copy(self)
        for name, value in changes.items():
            setattr(trial, name, value)
        return trial

    def with_ledger(self, ledger: Ledger):
        beliefs = [
            (item.id, source, spans)
            for item in ledger.items
            if item.kind not in GROUNDING_KINDS
            for quote in item.quotes
            for source, spans in self.sources.spans(quote)
        ]
        return self._with(ledger={item.id: item for item in ledger.items}, beliefs=beliefs)

    def with_assessment(self, pid: str, value: Assessment):
        entries = {f"{pid}.{c.id}": Entry(f"{pid}.{c.id}", pid, 0, c) for c in value.challenges}
        return self._with(
            members={**self.members, pid: Member.of(value)}, entries={**self.entries, **entries}
        )

    def with_review(self, pid: str, number: int, value: Review):
        prefix = f"{pid}.r{number}."
        entries = {prefix + c.id: Entry(prefix + c.id, pid, number, c) for c in value.challenges}
        return self._with(entries={**self.entries, **entries})

    def with_rebuttal(self, pid: str, value: Rebuttal):
        entries = dict(self.entries)
        before, revised = self.members[pid], {s.id: s for s in value.revised_statements}
        for reply in value.replies:
            entry = entries[reply.challenge]
            name = entry.target.rpartition(".")[2]
            weakened = name in revised and strength(revised[name].status) > strength(
                before.statements[name].status
            )
            entries[entry.ref] = replace(
                entry, action=reply.action, reply=reply.text, weakened=weakened
            )
        members = {**self.members, pid: self.members[pid].after(value)}
        return self._with(members=members, entries=entries)

    def with_synthesis(self, value: Synthesis):
        return self._with(findings={f.id: f for f in value.findings})

    # ------------------------------------------------------------ references

    def resolve(self, ref: str, own: str | None = None) -> tuple[str, str] | None:
        """(kind, canonical ref), or None when nothing on the record has that name."""
        if ref == "framing":
            return "framing", ref
        if ref in self.ledger:
            return "ledger", ref
        if ref in self.results:
            return "calculation", ref
        if ref in self.entries:
            return "challenge", ref
        if ref in self.findings:
            return "finding", ref
        pid, _, name = ref.rpartition(".")
        member = self.members.get(pid or own)
        if member and name in member.statements:
            return "statement", f"{pid or own}.{name}"
        if member and pid and name == "answer" and member.answer:
            return "answer", ref
        return None

    def statement(self, ref: str) -> Statement:
        pid, name = ref.split(".")
        return self.members[pid].statements[name]

    def is_retracted(self, ref: str) -> bool:
        pid, _, name = ref.rpartition(".")
        return pid in self.members and name in self.members[pid].retracted

    def supports(self, kind: str, ref: str) -> list[tuple[str, str]]:
        """What an entry rests on, one step down: its references and the beliefs it quotes."""
        own, quotes, refs = None, [], []
        if kind == "statement":
            own, item = ref.split(".")[0], self.statement(ref)
            refs, quotes = item.basis, item.quotes
        elif kind == "answer":
            own = ref.split(".")[0]
            refs = self.members[own].answer.basis if self.members[own].answer else []
        elif kind == "finding":
            refs, quotes = self.findings[ref].derived_from, self.findings[ref].quotes
        nodes = [node for item in refs if (node := self.resolve(item, own))]
        return nodes + self.quoted_beliefs(quotes)

    def quoted_beliefs(self, quotes) -> list[tuple[str, str]]:
        """Ledger items that ground nothing and whose passage a quote overlaps.

        Quoting a belief shows that someone holds it. It is not a report of an event.
        """
        found = {}
        for quote in quotes:
            for source, spans in self.sources.spans(quote):
                for ref, where, held in self.beliefs:
                    if where is source and any(a < d and c < b for a, b in spans for c, d in held):
                        found["ledger", ref] = None
        return list(found)

    def quote_grounds(self, quote: str) -> bool:
        """Does a quote show anything beyond passages the ledger holds to be beliefs or wishes?"""
        for source, spans in self.sources.spans(quote):
            held = [span for _, where, items in self.beliefs if where is source for span in items]
            for start, end in spans:
                rest = "".join(
                    " " if any(a <= at < b for a, b in held) else source.text[at]
                    for at in range(start, end)
                )
                if substantial(rest):
                    return True
        return False

    def closure(self, nodes) -> list[tuple[str, str]]:
        seen, stack = {}, list(reversed(nodes))
        while stack:
            node = stack.pop()
            if node not in seen:
                seen[node] = None
                stack.extend(reversed(self.supports(*node)))
        return list(seen)

    def circular(self, node) -> bool:
        return node in self.closure(self.supports(*node))

    # ------------------------------------------------------------ challenges

    def gone(self, target: str) -> bool:
        """Was the target taken back? An answer is taken back when none is left."""
        pid, _, name = target.rpartition(".")
        if name == "answer" and pid in self.members:
            return self.members[pid].answer is None
        return self.is_retracted(target)

    def resolution(self, entry: Entry) -> str:
        if any(e.target == entry.ref and e.action == "retract" for e in self.entries.values()):
            return "withdrawn"
        if self.gone(entry.target):
            return "retracted"
        if entry.action == "revise":
            # A new wording that claims as much as the old one has not met the objection.
            return "revised" if entry.weakened or not entry.serious else UNEXAMINED
        if entry.action:
            return {"defend": "defended", "qualify": "qualified", "retract": "retracted"}[
                entry.action
            ]
        return "unanswered" if entry.target.split(".")[0] in self.members else "open"

    def standing(self, entry: Entry) -> bool:
        return self.resolution(entry) in STANDING

    def aimed_at(self, pid: str, number: int) -> list[Entry]:
        return [
            e
            for e in self.entries.values()
            if e.round == number and e.target.startswith(pid + ".") and not self.gone(e.target)
        ]

    def under_challenge(self, ref: str) -> list[str]:
        """Serious challenges that a statement or answer has not conceded."""
        return [
            e.ref
            for e in self.entries.values()
            if e.target == ref and e.serious and self.standing(e)
        ]

    def dispute(self, nodes) -> list[str]:
        """Standing serious challenges to cited statements and answers.

        Citing an answer or another finding does not hide a dispute about what is directly
        beneath it. Disputes deeper down are shown in the trace, not forced on the finding.
        """
        found, seen, stack = {}, set(), list(reversed(nodes))
        while stack:
            kind, ref = node = stack.pop()
            if node in seen:
                continue
            seen.add(node)
            if kind in {"statement", "answer"}:
                found |= dict.fromkeys(self.under_challenge(ref))
            if kind in {"answer", "finding"}:
                stack.extend(reversed(self.supports(kind, ref)))
        return list(found)

    def serious_underneath(self, nodes) -> list[str]:
        """Every standing serious challenge to anything in a closure, ledger items included."""
        refs = {ref for _, ref in nodes}
        return [
            e.ref
            for e in self.entries.values()
            if e.target in refs and e.serious and self.standing(e)
        ]

    # ------------------------------------------------------------ strength

    def level(self, kind: str, ref: str) -> str:
        if kind == "ledger":
            return _LEDGER_LEVEL[self.ledger[ref].kind]
        if kind == "statement":
            return self.statement(ref).status
        if kind == "finding":
            return self.findings[ref].status
        if kind == "calculation":
            return weakest(self._quantity_level(i) for i in self.results[ref]["input_ids"])
        # The way a question is posed supports nothing by itself.
        return "assumption" if kind == "framing" else "argument"

    def _quantity_level(self, key: str) -> str:
        item = next(q for q in self.case.quantities if q.id == key)
        if item.kind == "quoted":
            held = self.quoted_beliefs([item.quote])
            return weakest([self.quote_level([item.quote]), *(self.level(*node) for node in held)])
        return "assumption" if item.kind == "assumption" else "user_reported"

    def quote_level(self, quotes) -> str | None:
        places = [place for quote in quotes for place in self.sources.locate(quote)]
        if not places:
            return None
        return "documented" if any(p["document"] for p in places) else "user_reported"

    def grounded(self, nodes, quotes=()) -> bool:
        """Is there anything but beliefs, assumptions and guesses at the bottom?"""
        for kind, ref in self.closure(nodes):
            if kind == "calculation" or (
                kind == "ledger" and self.ledger[ref].kind in GROUNDING_KINDS
            ):
                return True
            if kind == "statement":
                quotes = [*quotes, *self.statement(ref).quotes]
            if kind == "finding":
                quotes = [*quotes, *self.findings[ref].quotes]
        return any(map(self.quote_grounds, dict.fromkeys(quotes)))

    def carries(self, kind: str, ref: str) -> bool:
        """May citing this directly lift a finding to "inference"? (V7)"""
        if kind in {"statement", "finding"}:
            firm = self.level(kind, ref) in EVIDENCE_STATUSES | {"inference"}
            return firm and self.grounded([(kind, ref)])
        return kind in {"ledger", "calculation"} and self.grounded([(kind, ref)])


# ---------------------------------------------------------------- shared checks


class _Check:
    def __init__(self, record: Record, own: str | None = None, kinds: frozenset | None = None):
        self.record, self.own, self.kinds, self.problems = record, own, kinds, []

    def fail(self, message: str):
        self.problems.append(message)

    def done(self):
        if self.problems:
            raise Rejected(self.problems)

    def quotes(self, where: str, quotes) -> set[str]:
        """V1: every quote is in the input. Returns the kinds of source they were found in."""
        found = set()
        for number, quote in enumerate(quotes, 1):
            places = self.record.sources.locate(quote)
            if not places:
                self.fail(
                    f"{where}: quote {number} does not occur in the input, or is too short; copy at "
                    "least three whole words and six letters or digits verbatim from one passage, or "
                    "drop the quote and lower the status"
                )
            found |= {"document" if p["document"] else "user" for p in places}
        return found

    def refs(self, where: str, refs) -> list[tuple[str, str]]:
        """V3: every reference resolves, to something this role may cite."""
        nodes = []
        for number, ref in enumerate(refs, 1):
            node = self.record.resolve(ref, self.own)
            if node is None:
                self.fail(f"{where}: reference {_shown(ref, number)} is not on the record here")
            elif self.kinds and (
                node[0] not in self.kinds
                or (node[0] == "statement" and not node[1].startswith(f"{self.own}."))
            ):
                self.fail(
                    f"{where}: reference {_shown(ref, number)} is not on the record you may cite: "
                    "ledger items, calculations, framing and your own statements"
                )
            else:
                nodes.append(node)
        return nodes

    def numbers(self, where: str, text: str, allowed: set, source: str):
        """V2: a number written in digits has to come from somewhere."""
        known = {normalize(pid) for pid in self.record.members}
        prose = _REF_TOKEN.sub(
            lambda m: " " if self.names_something(m.group()) else m.group(), text
        )
        prose = re.sub(r"\w+", lambda m: " " if normalize(m.group()) in known else m.group(), prose)
        prose = normalize(prose)
        for start, end, readings, digits in scan_numbers(prose):
            if digits and not readings & allowed:
                self.fail(f"{where}: the number {prose[start:end][:40]} is in neither {source}")

    def names_something(self, token: str) -> bool:
        """An ID in prose is not a number. The synthesis may say "S2" without a participant."""
        owners = [self.own] if self.own else [None, *self.record.members]
        return any(self.record.resolve(token, owner) for owner in owners)

    def calculated(self, nodes) -> set:
        return {
            (Decimal(self.record.results[ref]["value"]), "")
            for kind, ref in nodes
            if kind == "calculation"
        }

    def claim(self, where: str, item, refs) -> list[tuple[str, str]]:
        """V1-V4 for anything that carries a status."""
        found = self.quotes(where, item.quotes)
        nodes = self.refs(where, refs)
        if item.status == "documented" and "document" not in found:
            self.fail(f"{where}: documented needs a quote from a supplied document")
        if item.status == "user_reported" and "user" not in found:
            self.fail(f"{where}: user_reported needs a quote from the question or context")
        if item.status in EVIDENCE_STATUSES:
            allowed = self.record.sources.numbers_in(item.quotes) | self.calculated(nodes)
            self.numbers(where, item.text, allowed, "its quotes nor a cited calculation")
        return nodes

    def statements(self, statements):
        for item in statements:
            nodes = self.claim(item.id, item, item.basis)
            if self.record.circular(("statement", f"{self.own}.{item.id}")):
                self.fail(f"{item.id}: its basis leads back to itself")
            if item.status == "inference" and not self.record.grounded(nodes, item.quotes):
                self.fail(
                    f"{item.id}: an inference needs a quote or a reference that leads to something "
                    "reported, documented or calculated; what it rests on is only belief, assumption, "
                    "value or guess, so call it speculation"
                )

    def challenges(self, challenges, kinds=None):
        for item in challenges:
            nodes = self.refs(item.id, [item.target])
            if kinds and any(kind not in kinds for kind, _ in nodes):
                self.fail(f"{item.id}: target must be a ledger item or framing")
            self.quotes(item.id, item.quotes)


# ---------------------------------------------------------------- per-role validation


def _shown(ref: str, number: int) -> str:
    """Name a reference only when it is an ID; anything else is model text."""
    plain = re.fullmatch(r"(?:[a-z][a-z0-9_]{0,23}\.)?(?:r\d\.)?(?:[CSXF]\d{1,3}|answer)", ref)
    return ref if plain else f"number {number}"


def _shape_problem(error) -> str:
    """Where and what, never the value. An unknown key is the model's own text too."""
    unknown = error["type"] == "extra_forbidden"
    path = error["loc"][:-1] if unknown else error["loc"]
    where = ".".join(str(part) for part in path) or "reply"
    return f"{where}: {'unknown key' if unknown else error['msg']}"


def _strings(data) -> list[str]:
    """Every string in parsed JSON, keys included."""
    found, stack = [], [data]
    while stack:
        item = stack.pop()
        if isinstance(item, str):
            found.append(item)
        elif isinstance(item, dict):
            stack.extend([*item.keys(), *item.values()])
        elif isinstance(item, list):
            stack.extend(item)
    return found


def _emails(data) -> set[str]:
    return {
        match.group().casefold().lstrip(".+-")
        for text in _strings(data)
        for match in _EMAIL.finditer(unicodedata.normalize("NFKC", text))
    }


def known_emails(case: Case) -> frozenset[str]:
    return frozenset(_emails(case.model_dump(mode="json")))


def redacted(raw: str, known) -> str:
    """A rejected reply, minus addresses the input does not contain, fit to be shown again."""
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):
        data = raw.replace("\\u0040", "@")
    if not _emails(data) - known:
        return raw
    text = data if isinstance(data, str) else json.dumps(data, ensure_ascii=False)
    return _EMAIL.sub("[address removed]", unicodedata.normalize("NFKC", text))


def parse_reply(raw: str, model, known: frozenset = frozenset()):
    """One JSON object, optionally inside a single Markdown code fence, in the exact shape."""
    text = raw.strip()
    if fenced := re.fullmatch(r"```(?:json|JSON)?[ \t]*\r?\n(.*?)\r?\n?```", text, re.DOTALL):
        text = fenced.group(1)
    try:
        data = structured(text, ".json")
    except ValueError:
        raise Rejected(["The reply is not one valid JSON object with unique keys"]) from None
    if not isinstance(data, dict):
        raise Rejected(["The reply is not a JSON object"])
    if emails := _emails(data) - known:
        raise Rejected(
            [
                f"The reply contains {len(emails)} e-mail address(es) that are not in the input; "
                "leave out any address you were not given in the input"
            ]
        )
    findings = data.get("findings")
    for number, item in enumerate(findings if isinstance(findings, list) else []):
        # Lax parsing would read the string "no" as false.
        if isinstance(item, dict) and not isinstance(item.get("contested", False), bool):
            raise Rejected([f"findings.{number}.contested: must be true or false, not text"])
    try:
        value = model.model_validate(data)
        canonical(value.model_dump(mode="json")).encode()
    except ValidationError as exc:
        raise Rejected([_shape_problem(error) for error in exc.errors()]) from None
    except UnicodeEncodeError:
        raise Rejected(["The reply contains text that is not valid Unicode"]) from None
    return value


def check_ledger(record: Record, value: Ledger, *, from_clerk: bool):
    check = _Check(record)
    for item in value.items:
        found = check.quotes(item.id, item.quotes)
        if item.kind == "document_statement" and "document" not in found:
            check.fail(f"{item.id}: document_statement needs a quote from a supplied document")
        # Ledger items can ground conclusions, so a clerk's invented number must not pass.
        if from_clerk and item.kind not in UNQUOTED_KINDS:
            check.numbers(
                item.id,
                item.text,
                record.sources.numbers_in(item.quotes),
                "its quotes nor elsewhere",
            )
    check.done()


OWN_KINDS = frozenset({"ledger", "calculation", "framing", "statement"})


def check_assessment(record: Record, pid: str, value: Assessment):
    trial = record.with_assessment(pid, value)
    check = _Check(trial, pid, OWN_KINDS)
    check.statements(value.statements)
    check.challenges(value.challenges, {"ledger", "framing"})
    if value.answer:
        check.refs("answer", value.answer.basis)
    for claim in value.numeric_claims:  # V5
        result = record.results.get(f"calc:{claim.calculation_id}")
        try:
            exact = (
                result is not None
                and Decimal(result["value"]) == claim.value
                and units(result["unit"]) == units(claim.unit)
            )
        except TribunalError:
            exact = False
        if not exact:
            name = claim.calculation_id if result else "of an unknown calculation"
            check.fail(f"numeric claim {name} does not match a calculation result")
    check.done()


def check_review(record: Record, value: Review):
    check = _Check(record)
    check.challenges(value.challenges)
    check.done()


def _essence(item: Statement):
    """Case, spacing, punctuation and order do not make a revision."""
    quotes = frozenset(map(letters, item.quotes))
    return letters(item.text), item.status, quotes, frozenset(item.basis)


def _position(value) -> tuple:
    if value.answer:
        return letters(value.answer.text), frozenset(value.answer.basis)
    return letters(value.inconclusive_reason), None


def check_rebuttal(record: Record, pid: str, number: int, value: Rebuttal):
    """V6, plus: a concession must be real, or a challenge could be talked off the record."""
    before = record.members[pid]
    aimed = {e.ref: e for e in record.aimed_at(pid, number)}
    replies = {reply.challenge: reply for reply in value.replies}
    revised, retracted = {s.id for s in value.revised_statements}, set(value.retracted)
    check = _Check(record, pid)
    if len(replies) != len(value.replies):
        check.fail("Each challenge gets one reply")
    for ref in replies.keys() - aimed.keys():
        check.fail(
            f"Reply to {_shown(ref, 0)}, which is not a challenge aimed at you in this round"
        )
    for name in sorted((revised | retracted) - (before.statements.keys() - before.retracted)):
        check.fail(f"{name} is not one of your current statements")
    for ref, entry in aimed.items():
        reply = replies.get(ref)
        if reply is None:
            if entry.serious:
                check.fail(f"No reply to {entry.challenge.severity} challenge {ref}")
            continue
        kind, _ = record.resolve(entry.target)
        name = entry.target.rpartition(".")[2]
        same_answer = _position(value) == _position(before)
        if kind == "statement" and (
            (reply.action == "revise" and name not in revised | retracted)
            or (reply.action == "retract" and name not in retracted)
        ):
            check.fail(f"Reply to {ref} says {reply.action}, but {name} is unchanged")
        if kind == "answer" and (
            (reply.action == "revise" and same_answer)
            or (reply.action == "retract" and (value.answer is not None or same_answer))
        ):
            check.fail(f"Reply to {ref} says {reply.action}, but the answer is unchanged")
        if kind == "challenge" and reply.action == "revise":
            check.fail(f"Reply to {ref}: your challenge can be defended, qualified or retracted")
    for item in value.revised_statements:
        old = before.statements.get(item.id)
        if old is None:
            continue
        if _essence(old) == _essence(item):
            check.fail(f"{item.id} is listed as revised but is unchanged")
        if strength(item.status) < strength(old.status):
            check.fail(f"{item.id}: a revision cannot raise the status above {old.status}")
    check.done()

    trial = record.with_rebuttal(pid, value)
    # Own material only (as in the blind stage): participants who revise in parallel and cite
    # each other would otherwise hold each other up.
    check = _Check(trial, pid, OWN_KINDS)
    check.statements(value.revised_statements)
    if value.answer:
        for _, ref in trial.closure(check.refs("answer", value.answer.basis)):
            if trial.is_retracted(ref):
                check.fail(f"The answer rests on retracted statement {ref}")
    check.done()


def check_synthesis(record: Record, value: Synthesis):
    trial = record.with_synthesis(value)
    check = _Check(trial)
    for item in value.findings:
        if trial.circular(("finding", item.id)):
            check.fail(f"{item.id}: derived_from leads back to itself")
    check.done()  # everything below walks the graph and needs it to be acyclic
    for item in value.findings:  # V7
        nodes = check.claim(item.id, item, item.derived_from)
        for _, ref in trial.closure(nodes):
            if trial.is_retracted(ref):
                check.fail(f"{item.id} rests on retracted statement {ref}")
        if (
            item.status == "inference"
            and not any(map(trial.quote_grounds, item.quotes))
            and not any(trial.carries(*node) for node in nodes)
        ):
            check.fail(
                f"{item.id}: nothing it is derived from can support an inference (only beliefs, "
                "assumptions, values, speculation, challenges, bare answers, or inferences that lead "
                "to nothing else); lower the status"
            )
        if not item.contested and (disputed := trial.dispute(nodes)):
            check.fail(f"{item.id} must be contested: standing challenge {', '.join(disputed[:4])}")
    known = {f.id for f in value.findings}
    if value.answer:
        for ref in value.answer.basis:
            if ref not in known:
                check.fail(f"answer: basis {_shown(ref, 0)} is not a finding")
    for number, step in enumerate(value.next_steps, 1):
        for ref in step.basis:
            if ref not in known:
                check.fail(f"next step {number}: basis {_shown(ref, 0)} is not a finding")
    for number, item in enumerate(value.disagreements, 1):
        names = [p.participant for p in item.positions]
        if set(names) - trial.members.keys() or len(set(names)) != len(names):
            check.fail(f"disagreement {number}: positions must name distinct participants")
    _check_prose(check, record, value)
    check.done()


def _check_prose(check: _Check, record: Record, value: Synthesis):
    """Free text has no quote of its own, so its numbers must be in the input or a result."""
    case = record.case
    allowed = record.sources.all_numbers() | check.calculated(
        ("calculation", ref) for ref in record.results
    )
    allowed |= {(q.value, "") for q in case.quantities}
    supplied = [q.statement for q in case.quantities] + (
        [item.text for item in case.ledger.items] if case.ledger else []
    )
    for text in supplied:
        allowed |= numbers(text)
    findings = {f.id: f for f in value.findings}

    def cited(basis) -> set:
        return {r for ref in basis if ref in findings for r in numbers(findings[ref].text)}

    source = "the input nor a calculation"
    if value.answer:
        check.numbers(
            "answer",
            value.answer.text,
            allowed | cited(value.answer.basis),
            source + " nor a finding it cites",
        )
    for number, step in enumerate(value.next_steps, 1):
        check.numbers(
            f"next step {number}",
            step.text,
            allowed | cited(step.basis),
            source + " nor a finding it cites",
        )
    rest = [("inconclusive_reason", value.inconclusive_reason)]
    rest += [(f"{f.id} dissent", f.dissent) for f in value.findings]
    for number, item in enumerate(value.disagreements, 1):
        rest.append((f"disagreement {number}", item.topic))
        rest += [
            (
                f"disagreement {number}, {p.participant if p.participant in record.members else '?'}",
                p.text,
            )
            for p in item.positions
        ]
    for name in ("open_questions", "change_conditions"):
        rest += [(f"{name} {n}", text) for n, text in enumerate(getattr(value, name), 1)]
    for where, text in rest:
        if text:
            check.numbers(where, text, allowed, source)


# ---------------------------------------------------------------- derived, never asked


def trace(record: Record, value: Synthesis) -> dict:
    """What each finding rests on, all the way down, and the weakest thing in there."""
    record = record.with_synthesis(value)
    findings = {}
    for item in value.findings:
        nodes = record.closure(record.supports("finding", item.id))
        levels = [(record.level(*node), node[1]) for node in nodes]
        if quoted := record.quote_level(item.quotes):
            levels.append((quoted, "quote"))
        floor, source = _floor(levels)
        refs = {ref for _, ref in nodes}
        findings[item.id] = {
            "status": item.status,
            "floor": floor,
            "floor_source": source,
            "serious_challenges": record.serious_underneath(nodes),
            "ledger": [
                {"ref": r, "kind": record.ledger[r].kind} for k, r in nodes if k == "ledger"
            ],
            "calculations": [
                {"ref": r, "input_statuses": record.results[r]["input_statuses"]}
                for k, r in nodes
                if k == "calculation"
            ],
            "statements": [
                {"ref": r, "status": record.statement(r).status}
                for k, r in nodes
                if k == "statement"
            ],
            "other": [r for k, r in nodes if k in {"answer", "finding", "framing"}],
            # Cited as support, or aimed at something underneath.
            "challenges": [
                {
                    "ref": e.ref,
                    "target": e.target,
                    "severity": e.challenge.severity,
                    "resolution": record.resolution(e),
                    "standing": record.standing(e),
                    "cited": e.ref in refs,
                }
                for e in record.entries.values()
                if e.ref in refs or e.target in refs
            ],
            "quotes": locations(record, item.quotes),
        }
    answer = None
    if value.answer:
        nodes = record.closure([("finding", ref) for ref in value.answer.basis])
        floor, source = _floor([(record.level(*node), node[1]) for node in nodes])
        answer = {
            "basis": value.answer.basis,
            "floor": floor,
            "floor_source": source,
            "serious_challenges": record.serious_underneath(nodes),
        }
    order = {"critical": 0, "significant": 1, "note": 2}
    standing = [e for e in record.entries.values() if record.standing(e)]
    return {
        "findings": findings,
        "answer": answer,
        "standing_challenges": [
            e.ref for e in sorted(standing, key=lambda e: order[e.challenge.severity])
        ],
    }


def _floor(levels) -> tuple[str, str]:
    """The weakest level and the first thing that sits at it."""
    floor = weakest(level for level, _ in levels)
    return floor, next(ref for level, ref in levels if level == floor)


def locations(record: Record, quotes) -> list[dict]:
    return [{"quote": quote, "found": record.sources.locate(quote)} for quote in quotes]
