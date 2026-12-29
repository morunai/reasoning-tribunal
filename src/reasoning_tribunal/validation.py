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
    Answer,
    Assessment,
    Audit,
    Case,
    Challenge,
    Ledger,
    LedgerItem,
    Objection,
    Reaudit,
    Rebuttal,
    Repair,
    Review,
    Statement,
    Synthesis,
    Verdict,
)
from .evidence import TribunalError, canonical, structured
from .quoting import Sources, letters, normalize, numbers, strangers, substantial

MAX_PROBLEMS = 20


class Rejected(TribunalError):
    """A reply broke the rules. The message names IDs and rules, never input text."""

    def __init__(self, problems: list[str]):
        shown = problems[:MAX_PROBLEMS]
        if len(problems) > len(shown):
            shown.append(f"and {len(problems) - len(shown)} more problems")
        text = "; ".join(shown)
        super().__init__("".join(c for c in text if unicodedata.category(c)[0] != "C"))


_EMAIL = re.compile(
    r"(?<![\w.+-])(?!git@)[\w.+-]+@(?:[\w-]+\.)+(?:xn--[\w-]+|[^\W\d_]{2,})(?![\w-])", re.IGNORECASE
)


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
REINSTATED = "reinstated"
STANDING = frozenset({"open", "unanswered", "defended", "qualified", UNEXAMINED, REINSTATED})
# Two tiers decide what a revision concedes. Moving between "you said it" and "I infer it" keeps
# asserting; only a hedge gives something up.
ASSERTED = EVIDENCE_STATUSES | {"inference"}


# Whose words an evidence status claims to quote: a document's (True) or the user's (False).
ORIGIN = {"documented": True, "user_reported": False}


# Who a premise belongs to when it came with the case.
SUPPLIED = "ledger"


def qualified(ref: str, own: str | None) -> str:
    """A participant's own premise or statement under the name everybody else uses for it."""
    return f"{own}.{ref}" if own and re.fullmatch(r"[CS]\d{1,3}", ref) else ref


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
    # (statement ID or "answer", its words) for every version that was replaced or taken back.
    past: frozenset[tuple[str, str]] = frozenset()
    # The same for every statement that was asserted in these words and then hedged.
    hedged: frozenset[tuple[str, str]] = frozenset()

    @classmethod
    def of(cls, value: Assessment):
        return cls(
            value, {s.id: s for s in value.statements}, value.answer, value.inconclusive_reason
        )

    def words(self, name: str) -> str | None:
        if name == "answer":
            return letters(self.answer.text) if self.answer else None
        return letters(self.statements[name].text) if name in self.statements else None

    def after(self, value: Rebuttal):
        changed = {s.id for s in value.revised_statements} | set(value.retracted) | {"answer"}
        hedged = {
            (s.id, self.words(s.id))
            for s in value.revised_statements
            if self.statements[s.id].status in ASSERTED and s.status not in ASSERTED
        }
        return replace(
            self,
            hedged=self.hedged | hedged,
            past=self.past | {(name, words) for name in changed if (words := self.words(name))},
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
    target: str
    challenge: object
    action: str | None = None
    reply: str | None = None
    words: str | None = None  # what the target said when it was challenged
    hedged: bool = False  # the revision turned an assertion into a hedge

    @property
    def serious(self):
        return self.challenge.severity != "note"

    @property
    def self_directed(self) -> bool:
        """Raised in a review against the author's own reading.

        A first reading can only name the user's premises by the author's own IDs, so its challenges
        are aimed at the user and never count as this.
        """
        return self.round > 0 and self.target.startswith(self.author + ".")


@dataclass(frozen=True)
class Agreed:
    """One participant's explicit agreement, with the wording it was given to."""

    author: str
    round: int
    target: str
    text: str
    wording: tuple


@dataclass
class Record:
    """Everything sealed so far. Members and entries are replaced, never mutated."""

    case: Case
    calculations: list[dict]
    sources: Sources
    # Every premise under its qualified ID: the supplied ledger's and each participant's own.
    ledger: dict[str, LedgerItem] = field(default_factory=dict)
    members: dict[str, Member] = field(default_factory=dict)
    entries: dict[str, Entry] = field(default_factory=dict)
    agreements: list[Agreed] = field(default_factory=list)
    findings: dict = field(default_factory=dict)

    def __post_init__(self):
        self.results = {f"calc:{item['id']}": item for item in self.calculations}
        self._known = None
        self._weaker, self._disowned = {}, None
        self.passages = []  # (premise, source, spans) for every quote of every premise
        if self.case.ledger:
            self._add_premises(SUPPLIED, self.case.ledger.items)

    def _add_premises(self, author: str, items):
        added = {f"{author}.{item.id}": item for item in items}
        self.ledger = {**self.ledger, **added}
        self.passages = self.passages + [
            (ref, source, spans)
            for ref, item in added.items()
            for quote in item.quotes
            for source, spans in self.sources.spans(quote)
        ]
        self._weaker = {}

    # ------------------------------------------------------------ state changes

    def _with(self, **changes) -> "Record":
        trial = copy.copy(self)
        for name, value in changes.items():
            setattr(trial, name, value)
        if changes.keys() - {"findings"}:
            trial._disowned = None
        return trial

    def with_assessment(self, pid: str, value: Assessment):
        entries = {
            f"{pid}.{c.id}": Entry(f"{pid}.{c.id}", pid, 0, qualified(c.target, pid), c)
            for c in value.challenges
        }
        trial = self._with(
            members={**self.members, pid: Member.of(value)}, entries={**self.entries, **entries}
        )
        trial._add_premises(pid, value.premises)
        return trial

    def with_review(self, pid: str, number: int, value: Review):
        prefix = f"{pid}.r{number}."
        entries = {}
        for item in value.challenges:
            owner, _, name = item.target.rpartition(".")
            words = self.members[owner].words(name) if owner in self.members else None
            entries[prefix + item.id] = Entry(
                prefix + item.id, pid, number, item.target, item, words=words
            )
        agreed = [
            Agreed(pid, number, a.target, a.text, self.wording(a.target)) for a in value.agreements
        ]
        return self._with(
            entries={**self.entries, **entries}, agreements=[*self.agreements, *agreed]
        )

    def with_rebuttal(self, pid: str, value: Rebuttal):
        entries = dict(self.entries)
        before, revised = self.members[pid], {s.id: s for s in value.revised_statements}
        for reply in value.replies:
            entry = entries[reply.challenge]
            name = entry.target.rpartition(".")[2]
            hedged = (
                name in revised
                and before.statements[name].status in ASSERTED
                and revised[name].status not in ASSERTED
            )
            entries[entry.ref] = replace(
                entry, action=reply.action, reply=reply.text, hedged=hedged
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
        if (premise := qualified(ref, own)) in self.ledger:
            return "ledger", premise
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

    def was_ever(self, ref: str) -> bool:
        """Is, or was, this on the record? A withdrawn answer no longer resolves."""
        pid, _, name = ref.rpartition(".")
        return self.resolve(ref) is not None or (
            name == "answer"
            and pid in self.members
            and any(past == name for past, _ in self.members[pid].past)
        )

    def statement(self, ref: str) -> Statement:
        pid, name = ref.split(".")
        return self.members[pid].statements[name]

    def is_retracted(self, ref: str) -> bool:
        pid, _, name = ref.rpartition(".")
        return pid in self.members and name in self.members[pid].retracted

    def supports(self, kind: str, ref: str) -> list[tuple[str, str]]:
        """What an entry rests on, one step down: its references, and whatever anybody read as
        weaker in a passage it quotes."""
        own, quotes, refs = None, [], []
        if kind == "statement":
            own, item = ref.split(".")[0], self.statement(ref)
            refs, quotes = item.basis, item.quotes
        elif kind == "answer":
            own = ref.split(".")[0]
            refs = self.members[own].answer.basis if self.members[own].answer else []
        elif kind == "finding":
            refs, quotes = self.findings[ref].derived_from, self.findings[ref].quotes
        elif kind == "ledger":
            return self.weaker_readings(self.ledger[ref].quotes, self.level(kind, ref))
        nodes = [node for item in refs if (node := self.resolve(item, own))]
        if kind == "finding":
            # Repeating a claim word for word counts as citing it.
            nodes += [node for node, _ in self.echoes(self.findings[ref].text, nodes)]
        return nodes + self.weaker_readings(quotes)

    def weaker_readings(self, quotes, level: str | None = None) -> list[tuple[str, str]]:
        """Premises that overlap one of these quotes and class the passage as something weaker.

        Quoting a belief shows that someone holds it. It is not a report of an event, and it is
        enough that one participant read it as a belief. `level` is what the passage is offered
        as; by default, what the quote itself would be worth.
        """
        key = (tuple(quotes), level)
        if key not in self._weaker:
            found = {}
            for quote in quotes:
                offered = level or self.quote_level([quote])
                for source, spans in self.sources.spans(quote):
                    for ref, where, held in self.passages:
                        if (
                            where is source
                            and weakest([offered, self.level("ledger", ref)]) != offered
                            and any(a < d and c < b for a, b in spans for c, d in held)
                        ):
                            found["ledger", ref] = None
            self._weaker[key] = list(found)
        return self._weaker[key]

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
        return self.is_retracted(target) or self.is_withdrawn(target)

    def is_withdrawn(self, ref: str) -> bool:
        """A challenge that its author took back after it was challenged itself."""
        return ref in self.entries and any(
            e.target == ref and e.action == "retract" for e in self.entries.values()
        )

    def heirs(self, target: str) -> list[str]:
        """Where words that a participant took back live on in that participant's position."""
        if not self.gone(target) or target in self.entries:
            return []  # a challenge makes no claim of its author's that could live on
        pid, _, name = target.rpartition(".")
        member = self.members[pid]
        return self._holders(pid, {words for past, words in member.past if past == name})

    def _holders(self, pid: str, words: set) -> list[str]:
        member = self.members[pid]
        names = [name for name in member.statements if name not in member.retracted]
        return [f"{pid}.{n}" for n in [*names, "answer"] if member.words(n) in words]

    def moved_to(self, entry: Entry) -> list[str]:
        """Other places where a claim lives on although its challenge was met by conceding it."""
        if self.gone(entry.target):
            return self.heirs(entry.target)
        if not entry.hedged:
            return []
        # The challenged statement was hedged. The same words asserted elsewhere were not.
        pid = entry.target.split(".")[0]
        return [
            ref
            for ref in self._holders(pid, {entry.words})
            if ref != entry.target
            and (ref.endswith(".answer") or self.statement(ref).status in ASSERTED)
        ]

    def bears_on(self, entry: Entry) -> list[str]:
        """What a challenge is about now: its target, and wherever that claim has moved to."""
        return [entry.target, *self.moved_to(entry)]

    def resolution(self, entry: Entry) -> str:
        if self.is_withdrawn(entry.ref):
            return "withdrawn"
        if self.is_withdrawn(entry.target):
            return "target withdrawn"
        if self.moved_to(entry):
            return REINSTATED
        if self.gone(entry.target):
            return "retracted"
        if entry.action == "retract":
            return REINSTATED  # settled by taking the target back, and the target is here again
        if entry.action == "revise":
            # A new wording that still asserts something has not met the objection.
            return "revised" if entry.hedged or not entry.serious else UNEXAMINED
        if entry.action:
            return {"defend": "defended", "qualify": "qualified"}[entry.action]
        if entry.target in self.ledger:
            return "open"  # a premise is the user's, whoever wrote it down
        return "unanswered" if entry.target.split(".")[0] in self.members else "open"

    def standing(self, entry: Entry) -> bool:
        return self.resolution(entry) in STANDING

    def aimed_at(self, pid: str, number: int) -> list[Entry]:
        return [
            e
            for e in self.entries.values()
            if e.round == number
            and e.target.startswith(pid + ".")
            and e.target not in self.ledger
            and not self.gone(e.target)
        ]

    def under_challenge(self, ref: str) -> list[str]:
        """Serious challenges that a statement or answer has not conceded."""
        return [
            e.ref
            for e in self.entries.values()
            if e.serious and ref in self.bears_on(e) and self.standing(e)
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
            if e.serious and refs.intersection(self.bears_on(e)) and self.standing(e)
        ]

    # ------------------------------------------------------------ claims that come back

    def echoes(self, text: str, cited=()) -> list[tuple[tuple[str, str], str]]:
        """Statements and answers whose whole text this is, and that are no longer simply held.

        [(node, "retracted" | "disputed" | "hedged")]. Case, spacing and punctuation do not
        count; a paraphrase or a longer text that contains the claim is not recognized. A claim
        one participant took back may be repeated from another one, or from another statement,
        that is cited and still says it.
        """
        if self._disowned is None:
            self._disowned = self._disown()
        words = letters(text)
        found = self._disowned.get(words, {}) if words else {}
        held = any(
            kind in {"statement", "answer"} and not self.gone(ref) and self._says(ref) == words
            for kind, ref in cited
        )
        return [(node, how) for node, how in found.items() if not (held and how == "retracted")]

    def _says(self, ref: str) -> str | None:
        pid, _, name = ref.rpartition(".")
        return self.members[pid].words(name)

    def _disown(self) -> dict[str, dict]:
        """Every such text, with who said it and what became of it."""
        found = {}

        def add(words, ref, how):
            if words:
                kind = "answer" if ref.endswith(".answer") else "statement"
                found.setdefault(words, {})[kind, ref] = how

        for pid, member in self.members.items():
            for name, words in member.hedged:
                add(words, f"{pid}.{name}", "hedged")
                add(member.words(name), f"{pid}.{name}", "hedged")
        for entry in self.entries.values():
            if entry.serious and self.standing(entry) and entry.words is not None:
                for ref in self.bears_on(entry):
                    add(self._says(ref), ref, "disputed")
                add(entry.words, entry.target, "disputed")
        for pid, member in self.members.items():
            for name in [*member.statements, "answer"]:
                if self.gone(ref := f"{pid}.{name}"):
                    add(member.words(name), ref, "retracted")
                    for past, words in member.past:
                        if past == name:
                            add(words, ref, "retracted")
        return found

    # ------------------------------------------------------------ agreement

    def wording(self, ref: str) -> tuple | None:
        """What a statement or answer says now, and how firmly. None: it is no longer held."""
        if self.gone(ref):
            return None
        pid, _, name = ref.rpartition(".")
        member = self.members[pid]
        item = member.answer if name == "answer" else member.statements[name]
        return " ".join(item.text.split()), getattr(item, "status", None)

    def agreement_state(self, item: Agreed) -> str:
        """Current only while what was agreed to is still said, in the same words."""
        now = self.wording(item.target)
        if now is None:
            return "retracted"
        if now != item.wording:
            return "earlier wording"
        later = any(
            e.author == item.author
            and e.round > item.round
            and e.serious
            and item.target in self.bears_on(e)
            and self.standing(e)
            for e in self.entries.values()
        )
        return "challenged later" if later else "current"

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
            held = self.weaker_readings([item.quote])
            return weakest([self.quote_level([item.quote]), *(self.level(*node) for node in held)])
        return "assumption" if item.kind == "assumption" else "user_reported"

    def quote_level(self, quotes) -> str | None:
        """The user's own text counts first: words it shares with a document are still the user's."""
        places = [place for quote in quotes for place in self.sources.locate(quote)]
        if not places:
            return None
        return "documented" if all(p["document"] for p in places) else "user_reported"

    def quoted(self, kind: str, ref: str) -> list[tuple[str, bool | None]]:
        """An entry's quotes, each with whose words it is offered as (see Sources.verdict)."""
        if kind == "ledger":
            item = self.ledger[ref]
            origin = {"document_statement": True, "implied_assumption": None}.get(item.kind, False)
            return [(quote, origin) for quote in item.quotes]
        if kind == "challenge":
            return [(quote, None) for quote in self.entries[ref].challenge.quotes]
        if kind in {"statement", "finding"}:
            item = self.statement(ref) if kind == "statement" else self.findings[ref]
            return [(quote, ORIGIN.get(item.status)) for quote in item.quotes]
        return []

    def warnings(self, nodes) -> dict:
        """What the program noticed in anything among these entries, counted once per quote."""
        quotes = dict.fromkeys(pair for node in nodes for pair in self.quoted(*node))
        verdicts = [self.sources.verdict(*pair) for pair in quotes]
        foreign = {}
        for kind, ref in nodes:
            text = {
                "ledger": lambda r: self.ledger[r].text,
                "statement": lambda r: self.statement(r).text,
                "finding": lambda r: self.findings[r].text,
                "answer": lambda r: self.members[r.split(".")[0]].answer.text,
            }.get(kind)
            if text:
                foreign |= dict.fromkeys(strangers(text(ref), self.known_numbers()))
        return {
            "numbers_not_in_input": list(foreign),
            "clipped_quotes": sum(v["clipped"] for v in verdicts),
            "altered_quotes": sum(v["altered"] for v in verdicts),
        }

    def grounded(self, nodes, quotes=()) -> bool:
        """Is there anything underneath but the models' own guesses, wishes and bare answers?

        Beliefs and assumptions of the user count: reasoning about them is the point, and the
        computed floor says what they are.
        """
        for kind, ref in self.closure(nodes):
            if kind in {"ledger", "calculation", "framing"}:
                return True
            if kind == "statement" and (
                self.statement(ref).quotes or self.statement(ref).status in EVIDENCE_STATUSES
            ):
                return True
            if (kind == "finding" and self.findings[ref].quotes) or (
                kind == "challenge" and self.entries[ref].challenge.quotes
            ):
                return True
        return bool(quotes)

    # ------------------------------------------------------------ numbers

    def known_numbers(self) -> set:
        """Everything the caller supplied and everything a program calculated from it."""
        if self._known is None:
            case = self.case
            supplied = [q.statement for q in case.quantities]
            supplied += [item.text for item in case.ledger.items] if case.ledger else []
            self._known = (
                self.sources.all_numbers()
                | {(q.value, "") for q in case.quantities}
                | {(Decimal(item["value"]), "") for item in self.calculations}
                | {reading for text in supplied for reading in numbers(text)}
            )
        return self._known

    def odd_numbers(self, text: str, quotes=None, nodes=()) -> dict:
        """Numbers a text states that are not in the input or, for evidence, not in its quotes."""
        foreign = strangers(text, self.known_numbers())
        found = {"not_in_input": foreign, "not_in_quotes": []}
        if quotes is not None:
            own = self.sources.numbers_in(quotes) | {
                (Decimal(self.results[ref]["value"]), "")
                for kind, ref in nodes
                if kind == "calculation"
            }
            found["not_in_quotes"] = [n for n in strangers(text, own) if n not in foreign]
        return found

    def item_numbers(self, item, refs=(), own=None) -> dict:
        evidence = item.status in EVIDENCE_STATUSES
        nodes = [node for ref in refs if (node := self.resolve(ref, own))]
        return self.odd_numbers(item.text, item.quotes if evidence else None, nodes)


# ---------------------------------------------------------------- shared checks


class _Check:
    def __init__(self, record: Record, own: str | None = None):
        """`own`: the author, who may then cite nothing of anybody else's."""
        self.record, self.own, self.problems = record, own, []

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
                self.fail(f"{where}: quote {number} {_unbound(quote, self.record.sources)}")
            found |= {"document" if p["document"] else "user" for p in places}
        return found

    def by_the_user(self, quote: str) -> bool:
        return any(not place["document"] for place in self.record.sources.locate(quote))

    def refs(self, where: str, refs) -> list[tuple[str, str]]:
        """V3: every reference resolves, to something this role may cite."""
        nodes = []
        for number, ref in enumerate(refs, 1):
            node = self.record.resolve(ref, self.own)
            if node is None:
                self.fail(f"{where}: reference {_shown(ref, number)} is not on the record here")
            elif self.own and not self.is_own(*node):
                self.fail(
                    f"{where}: reference {_shown(ref, number)} is not on the record you may cite: "
                    "your own premises and statements, calculations, framing and the supplied "
                    "ledger, if there is one"
                )
            else:
                nodes.append(node)
        return nodes

    def is_own(self, kind: str, ref: str) -> bool:
        if kind in {"calculation", "framing"}:
            return True
        author = ref.split(".")[0]
        return kind in {"ledger", "statement"} and (
            author == self.own or (kind == "ledger" and author == SUPPLIED)
        )

    def premises(self, items):
        """Quotes occur, and nothing only a document says is put in the user's mouth."""
        for item in items:
            self.quotes(item.id, item.quotes)
            for number, quote in enumerate(item.quotes, 1):
                # Unlocated quotes were reported above; an unstated assumption may rest on any text.
                places = self.record.sources.locate(quote)
                if not places or item.kind == "implied_assumption":
                    continue
                document = any(place["document"] for place in places)
                if item.kind == "document_statement" and not document:
                    self.fail(
                        f"{item.id}: document_statement needs a quote from a supplied document, but "
                        f"quote {number} is the user's own text"
                    )
                if item.kind != "document_statement" and not self.by_the_user(quote):
                    self.fail(
                        f"{item.id}: quote {number} is only in a document, so it cannot be the "
                        f"user's {item.kind}; use document_statement"
                    )

    def claim(self, where: str, item, refs) -> list[tuple[str, str]]:
        """V1-V4 for anything that carries a status."""
        found = self.quotes(where, item.quotes)
        nodes = self.refs(where, refs)
        if item.status == "documented" and "document" not in found:
            self.fail(f"{where}: documented needs a quote from a supplied document")
        if item.status == "user_reported" and "user" not in found:
            self.fail(f"{where}: user_reported needs a quote from the question or context")
        elif item.status == "user_reported" and not all(map(self.by_the_user, item.quotes)):
            self.fail(
                f"{where}: user_reported may only quote the question or context, not a document"
            )
        return nodes

    def statements(self, statements):
        for item in statements:
            nodes = self.claim(item.id, item, item.basis)
            if self.record.circular(("statement", f"{self.own}.{item.id}")):
                self.fail(f"{item.id}: its basis leads back to itself")
            if item.status == "inference" and not self.record.grounded(nodes, item.quotes):
                self.fail(
                    f"{item.id}: an inference needs a quote or a reference that leads to something in "
                    "the input or a calculation; what it rests on is only your own speculation or "
                    "values, so call it speculation or cite what it is about"
                )

    def challenges(self, challenges, kinds=None):
        for item in challenges:
            nodes = self.refs(item.id, [item.target])
            if kinds and any(kind not in kinds for kind, _ in nodes):
                self.fail(f"{item.id}: target must be a premise, a supplied ledger item or framing")
            self.quotes(item.id, item.quotes)


# ---------------------------------------------------------------- per-role validation


def _unbound(quote: str, sources: Sources) -> str:
    """Why a quote was not accepted, so that a repair can fix the right thing."""
    if re.search(r"\.\.|…|[\[\]]", quote):
        return (
            "does not occur in the input as written: it contains an ellipsis or inserted words; copy "
            "one contiguous passage, or use two quotes"
        )
    needle = normalize(quote)
    if not substantial(needle) and any(needle in source.text for source in sources.items):
        return (
            "is too short to tell which passage is meant: give at least three words, or a complete "
            "sentence or line of the input exactly as it stands (that may be a single word)"
        )
    return (
        "was not found in the input; copy whole words verbatim from the question, the context or a "
        "document (not from anybody's summary of it), or drop the quote and lower the status"
    )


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


def _plain(text: str) -> str:
    """As a reader would see it: no invisible characters, no compatibility variants."""
    kept = "".join(char for char in text if unicodedata.category(char) != "Cf")
    return unicodedata.normalize("NFKC", kept)


def _emails(data) -> set[str]:
    return {
        match.group().casefold().lstrip(".+-")
        for text in _strings(data)
        for match in _EMAIL.finditer(_plain(text))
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
    return _EMAIL.sub("[address removed]", _plain(text))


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
    if _emails(data) - known:
        raise Rejected(
            ["The reply contains an email address that is not in the input; leave it out"]
        )
    # A repair carries a whole synthesis inside it.
    body = data.get("synthesis") if isinstance(data.get("synthesis"), dict) else data
    findings = body.get("findings")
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


def check_ledger(record: Record, value: Ledger):
    """The ledger a caller supplied. A participant's premises follow the same rules."""
    check = _Check(record)
    check.premises(value.items)
    check.done()


def check_assessment(record: Record, pid: str, value: Assessment):
    trial = record.with_assessment(pid, value)
    check = _Check(trial, pid)
    if not value.premises and not record.case.ledger:
        check.fail("premises: list at least one thing the input says or takes for granted")
    check.premises(value.premises)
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


def without_own_agreements(record: Record, pid: str, value: Review) -> tuple[Review, list[str]]:
    """The review without agreements with its author's own claims, and what those named.

    They say nothing, so they are not worth rejecting the rest of the reply for.
    """
    own = {f"{pid}.{name}" for name in [*record.members[pid].statements, "answer"]}
    kept = [item for item in value.agreements if item.target not in own]
    removed = [item.target for item in value.agreements if item.target in own]
    return value.model_copy(update={"agreements": kept}), removed


def check_review(record: Record, value: Review):
    check = _Check(record)
    check.challenges(value.challenges)
    attacked = {c.target for c in value.challenges if c.severity != "note"}
    seen = set()
    for number, item in enumerate(value.agreements, 1):
        where = f"agreement {number}"
        for kind, ref in check.refs(where, [item.target]):
            if kind not in {"statement", "answer"}:
                check.fail(f"{where}: only a statement or an answer can be agreed with")
            elif record.gone(ref):
                check.fail(f"{where}: {ref} was retracted")
            elif ref in attacked:
                check.fail(f"{where}: you raise a serious challenge to {ref}, so do not agree too")
            if ref in seen:
                check.fail(f"{where}: {ref} is listed twice")
            seen.add(ref)
    check.done()


def _essence(item: Statement, pid: str):
    """Case, spacing, punctuation, order and "S1" for "ada.S1" do not make a revision."""
    quotes = frozenset(map(letters, item.quotes))
    return letters(item.text), item.status, quotes, _basis(item, pid)


def _basis(item, pid: str) -> frozenset:
    return frozenset(qualified(ref, pid) for ref in item.basis)


def _position(value, pid: str) -> tuple:
    if value.answer:
        return letters(value.answer.text), _basis(value.answer, pid)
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
        same_answer = _position(value, pid) == _position(before, pid)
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
        if _essence(old, pid) == _essence(item, pid):
            check.fail(f"{item.id} is listed as revised but is unchanged")
        raised = item.status in ASSERTED and old.status not in ASSERTED
        if raised:
            check.fail(f"{item.id}: a revision cannot turn {old.status} into {item.status}")
    check.done()

    trial = record.with_rebuttal(pid, value)
    # Own material only (as in the blind stage): participants who revise in parallel and cite
    # each other would otherwise hold each other up.
    check = _Check(trial, pid)
    check.statements(value.revised_statements)
    if value.answer:
        for _, ref in trial.closure(check.refs("answer", value.answer.basis)):
            if trial.is_retracted(ref):
                check.fail(f"The answer rests on retracted statement {ref}")
    check.done()


def _repeats(where: str, ref: str) -> str:
    return (
        f"{where} is word for word the text of {ref}, which was taken back; leave the claim out, or "
        "cite somebody who still makes it"
    )


def _no_disowned_claims(check: _Check, value: Synthesis):
    """A claim that was taken back or is disputed does not return as text that cites nothing."""
    record = check.record
    based = [(f"next step {n}", x.text, x.basis) for n, x in enumerate(value.next_steps, 1)]
    if value.answer:
        based.insert(0, ("answer", value.answer.text, value.answer.basis))
    for where, text, basis in based:
        nodes = record.closure([("finding", ref) for ref in basis])
        shown = {
            challenge
            for kind, ref in nodes
            if kind == "finding" and record.findings[ref].contested
            for challenge in record.serious_underneath(record.closure([(kind, ref)]))
        }
        for (_, ref), how in record.echoes(text, nodes):
            if how == "retracted":
                check.fail(_repeats(where, ref))
            elif missing := [c for c in record.under_challenge(ref) if c not in shown]:
                check.fail(
                    f"{where} is word for word the text of {ref}, and does not rest on a contested "
                    f"finding that shows the standing challenge {', '.join(missing[:4])}"
                )
    loose = [("inconclusive_reason", value.inconclusive_reason or "")]
    loose += [(f"open question {n}", text) for n, text in enumerate(value.open_questions, 1)]
    loose += [(f"change condition {n}", text) for n, text in enumerate(value.change_conditions, 1)]
    for where, text in loose:
        for (_, ref), how in record.echoes(text):
            check.fail(
                f"{where} is word for word the text of {ref}, which was {how}; say what is open "
                "about it instead of repeating the claim"
            )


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
        if item.status == "inference" and not trial.grounded(nodes, item.quotes):
            check.fail(
                f"{item.id}: nothing it is derived from leads to the input or a calculation (only "
                "speculation, values, bare answers or challenges); lower the status or cite what it "
                "is about"
            )
        echoed = trial.echoes(item.text, nodes)
        for (_, ref), how in echoed:
            if how == "retracted":
                check.fail(_repeats(item.id, ref))
        nodes = nodes + [node for node, _ in echoed]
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
    check.done()
    _no_disowned_claims(check, value)
    check.done()


def serious(objections) -> list:
    return [item for item in objections if item.severity != "note"]


def _objections(check: _Check, synthesis: Synthesis, objections):
    """An objection is about something in the synthesis and points at something on the record."""
    findings = {f.id for f in synthesis.findings}
    for item in objections:
        kind, _, number = item.target.partition(":")
        if (kind.startswith("F") and kind not in findings) or (
            kind == "step" and not 1 <= int(number) <= len(synthesis.next_steps)
        ):
            check.fail(f"{item.id}: target {item.target} is not in the synthesis")
        for place, ref in enumerate(item.evidence, 1):
            if not check.record.was_ever(ref):
                check.fail(
                    f"{item.id} evidence: reference {_shown(ref, place)} was never on the record"
                )


def _answers_each(check: _Check, what: str, items, objections):
    """Every serious objection is dealt with, once, and nothing else is."""
    names = [item.objection for item in items]
    for name in dict.fromkeys(n for n in names if names.count(n) > 1):
        check.fail(f"{name} has more than one {what}")
    for name in sorted(set(names) - {o.id for o in objections}):
        check.fail(f"{name} is not an objection you were given")
    for item in serious(objections):
        if item.id not in names:
            check.fail(f"No {what} for {item.severity} objection {item.id}")


def check_audit(record: Record, synthesis: Synthesis, value: Audit):
    check = _Check(record)
    _objections(check, synthesis, value.objections)
    check.done()


def check_repair(record: Record, before: Synthesis, audit: Audit, value: Repair):
    check = _Check(record)
    _answers_each(check, "response", value.responses, audit.objections)
    if value.synthesis == before and any(r.action == "accept" for r in value.responses):
        check.fail("An objection is accepted, but the synthesis is unchanged")
    check.done()
    check_synthesis(record, value.synthesis)


def check_reaudit(record: Record, repaired: Synthesis, audit: Audit, value: Reaudit):
    check = _Check(record)
    _answers_each(check, "verdict", value.verdicts, serious(audit.objections))
    _objections(check, repaired, value.objections)
    check.done()


# ---------------------------------------------------------------- what rejected replies said


def _stated(raw: str, key: str, model, known) -> list:
    """The well-formed entries of one list in a reply that was rejected as a whole."""
    try:
        data = structured(raw[raw.find("{") : raw.rfind("}") + 1], ".json")
    except (ValueError, RecursionError):
        return []
    items = data.get(key) if isinstance(data, dict) else None
    found = []
    for item in items if isinstance(items, list) else []:
        try:
            if not _emails(item) - known:
                value = model.model_validate(item)
                canonical(value.model_dump(mode="json")).encode()
                found.append(value)
        except ValueError:  # its shape, or text that is not valid Unicode
            continue
    return found


def stated_objections(raw: str, known, record: Record, synthesis: Synthesis) -> list[Objection]:
    """Objections in a rejected reply that break no rule themselves."""

    def valid(item) -> bool:
        check = _Check(record)
        _objections(check, synthesis, [item])
        return not check.problems

    return [x for x in _stated(raw, "objections", Objection, known) if valid(x)]


def stated_challenges(raw: str, known, record: Record) -> list[Challenge]:
    """Serious challenges in a rejected review that break no rule themselves."""

    def valid(item) -> bool:
        check = _Check(record)
        check.challenges([item])
        return not check.problems

    return serious(x for x in _stated(raw, "challenges", Challenge, known) if valid(x))


def standing_verdicts(raw: str, known, audit: Audit) -> dict[str, Verdict]:
    """Serious objections that a rejected second audit said still stand."""
    ids = {item.id for item in serious(audit.objections)}
    return {
        item.objection: item
        for item in _stated(raw, "verdicts", Verdict, known)
        if item.verdict == "stands" and item.objection in ids
    }


def unrepeated(attempts: list[tuple[int, list]], accepted, about) -> list[tuple[int, object]]:
    """(attempt, item) for what a rejected attempt said and no later attempt said again.

    Two items are the same when `about` gives the same for both and so do their words, apart from
    case, spacing and punctuation. Two different points can share a target, so a reworded one is
    rather shown twice than lost. Nor is a serious point repeated by a note: a formal correction is
    no reason to play it down.
    """

    def same(item) -> tuple:
        return *about(item), letters(item.text)

    def covers(item) -> set:
        return {(same(item), item.severity != "note"), (same(item), False)}

    kept, later = [], set().union(*map(covers, accepted))
    for number, items in reversed(attempts):
        kept = [(number, x) for x in items if (same(x), x.severity != "note") not in later] + kept
        later = later.union(*map(covers, items))
    return kept


# ---------------------------------------------------------------- derived, never asked


def premises(record: Record) -> list[tuple[str, str, LedgerItem]]:
    """(qualified ID, author, item) for everything anybody read in the input."""
    return [(ref, ref.split(".")[0], item) for ref, item in record.ledger.items()]


def overlaps(record: Record) -> list[dict]:
    """Passages that more than one party quoted as a premise, and how each classed them.

    One group for every set of premises that all cover a common stretch of the same source, with
    every such stretch. Only quotes are compared: similar wording is not evidence that two premises
    are about the same thing.
    """
    shared = {}  # the premises that meet somewhere -> where they meet
    for source in record.sources.items:
        spans = {
            (a, b, ref) for ref, where, held in record.passages if where is source for a, b in held
        }
        for point in sorted({edge for a, b, _ in spans for edge in (a, b)}):
            here = [(a, b, ref) for a, b, ref in spans if a <= point < b]
            refs = frozenset(ref for _, _, ref in here)
            if len({ref.split(".")[0] for ref in refs}) > 1:
                common = max(a for a, _, _ in here), min(b for _, b, _ in here)
                shared.setdefault(refs, {})[source, common] = None
    groups = []
    for refs, places in shared.items():
        kinds = {ref: record.ledger[ref].kind for ref in record.ledger if ref in refs}
        groups.append(
            {
                "premises": [{"ref": ref, "kind": kind} for ref, kind in kinds.items()],
                "conflict": len(set(kinds.values())) > 1,
                "passages": [
                    {"source": source.name, "line": source.place(span)["first_line"]}
                    | {"text": source.raw(span)}
                    for source, span in places
                ],
            }
        )
    return groups


def canonical_ledger(record: Record) -> dict:
    """The union of all premises as they were written. Nothing is merged, reworded or judged."""
    supplied = record.case.ledger
    return {
        "source": "caller" if supplied else "participants",
        "supplied": supplied
        and {
            "restated_question": supplied.restated_question,
            "ambiguities": supplied.ambiguities,
        },
        "readings": [
            {
                "participant": pid,
                "restated_question": member.initial.restated_question,
                "ambiguities": member.initial.ambiguities,
            }
            for pid, member in record.members.items()
        ],
        "items": [
            {"ref": ref, "author": author, **item.model_dump(mode="json", exclude={"id"})}
            for ref, author, item in premises(record)
        ],
        "overlaps": overlaps(record),
    }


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
            "numbers": record.item_numbers(item, item.derived_from),
            **{
                key: value
                for key, value in record.warnings([("finding", item.id)]).items()
                if key != "numbers_not_in_input"
            },
            "underneath": record.warnings(nodes),
            "ledger": [
                {
                    "ref": r,
                    "kind": record.ledger[r].kind,
                    # Who classed an overlapping passage as something weaker, and as what.
                    "weakened_by": [
                        {"ref": w, "kind": record.ledger[w].kind}
                        for _, w in record.supports("ledger", r)
                    ],
                }
                for k, r in nodes
                if k == "ledger"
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
                    "moved_to": record.moved_to(e),
                    "cited": e.ref in refs,
                }
                for e in record.entries.values()
                if e.ref in refs or refs.intersection(record.bears_on(e))
            ],
            "quotes": locations(record, item.quotes, ORIGIN.get(item.status)),
        }
    answer = _answer_check(record, value)
    order = {"critical": 0, "significant": 1, "note": 2}
    standing = [e for e in record.entries.values() if record.standing(e)]
    return {
        "findings": findings,
        "answer": answer,
        # Every free text of the synthesis that states a number the input does not contain.
        "prose_numbers": [
            {"where": where, "not_in_input": odd}
            for where, text in _prose(value)
            if text and (odd := strangers(text, record.known_numbers()))
        ],
        "standing_challenges": [
            e.ref for e in sorted(standing, key=lambda e: order[e.challenge.severity])
        ],
    }


def _answer_check(record: Record, value: Synthesis) -> dict:
    """What the program can say about the answer, whether or not one was given."""
    basis = value.answer.basis if value.answer else []
    nodes = [("finding", ref) for ref in basis]
    if value.answer:
        nodes += [node for node, _ in record.echoes(value.answer.text, record.closure(nodes))]
    nodes = record.closure(nodes)
    levels = [(record.level(*node), node[1]) for node in nodes]
    # A finding is only as firm as its own quotes, whatever label it carries (as in trace()).
    for kind, ref in nodes:
        if kind == "finding" and (quoted := record.quote_level(record.findings[ref].quotes)):
            levels.append((quoted, ref))
    floor, source = _floor(levels) if levels else (None, None)
    text = value.answer.text if value.answer else value.inconclusive_reason
    own, beneath = strangers(text, record.known_numbers()), record.warnings(nodes)
    return {
        "given": value.answer is not None,
        "basis": basis,
        "floor": floor,
        "floor_source": source,
        "serious_challenges": record.serious_underneath(nodes),
        # The synthesizer chooses what to cite, so the whole record is counted as well.
        "serious_challenges_in_record": [
            e.ref for e in record.entries.values() if e.serious and record.standing(e)
        ],
        # Over everything it rests on, so that no summary built from this can miss a warning
        # that sits on a finding further down.
        "numbers_not_in_input": list(dict.fromkeys([*own, *beneath.pop("numbers_not_in_input")])),
        "numbers_in_its_own_text": own,
        **beneath,
    }


def _prose(value: Synthesis) -> list[tuple[str, str | None]]:
    texts = [
        ("answer", value.answer and value.answer.text),
        ("inconclusive_reason", value.inconclusive_reason),
        *((f"{f.id} dissent", f.dissent) for f in value.findings),
    ]
    texts += [(f"open question {n}", text) for n, text in enumerate(value.open_questions, 1)]
    texts += [(f"change condition {n}", text) for n, text in enumerate(value.change_conditions, 1)]
    return texts + [(f"next step {n}", step.text) for n, step in enumerate(value.next_steps, 1)]


def _floor(levels) -> tuple[str, str]:
    """The weakest level and the first thing that sits at it."""
    floor = weakest(level for level, _ in levels)
    return floor, next(ref for level, ref in levels if level == floor)


def locations(record: Record, quotes, document: bool | None = None) -> list[dict]:
    """Quotes for display: the source's own words at every occurrence.

    What the model typed appears only where it differs from the source.
    """
    shown = []
    for quote in quotes:
        found = record.sources.locate(quote)
        own = [p for p in found if document is None or p["document"] is document] or found
        best = min(own, key=lambda p: (p["altered"], bool(p["sentence"])))
        shown.append(
            {
                "quote": best["text"],
                "model_wrote": quote if any(p["altered"] for p in found) else None,
                **record.sources.verdict(quote, document),
                "found": found,
            }
        )
    return shown
