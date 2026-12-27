"""Contracts of the inquiry protocol (schema version 2).

Everything a model returns is validated against these shapes first and against the
frozen input second (see protocol.py). Rules that only need the object itself live
here; rules that need the frozen input (quote binding, reference resolution, status
ceilings) live in the engine.

Model-facing shapes deliberately have NO optional fields and no defaults: every key is
required and absence is written as null or []. Structured-output modes of several
providers require exactly that, and it keeps "the model forgot" distinguishable from
"the model said none".
"""

import threading
from dataclasses import dataclass
from decimal import Decimal
from typing import Annotated, Literal, Protocol

from pydantic import ConfigDict, Field, model_validator

from .evidence import TribunalError
from .models import Calculation, Identifier, Nonempty, NumericClaim, StrictModel

SCHEMA_VERSION = "2"

# ---------------------------------------------------------------- vocabulary

# How a statement is held. The first two are "evidence" statuses and are only accepted
# with a verbatim quote from the frozen input; that proves where the words came from,
# never that they are true or that the statement follows from them.
Status = Literal[
    "documented",  # quoted from a supplied document
    "user_reported",  # quoted from the user's own question or context
    "inference",  # reasoned from cited material
    "speculation",  # a possibility without adequate support
    "value_judgment",  # depends on what someone wants or prizes
    "unresolved",  # cannot be settled from what was supplied
]
EVIDENCE_STATUSES = frozenset({"documented", "user_reported"})

# What a passage of the user's input is doing, as classified by whoever read it.
LedgerKind = Literal[
    "reported_event",  # the user says something happened or is the case
    "stated_belief",  # the user's own interpretation, stated outright
    "implied_assumption",  # something the user's reasoning needs but never says
    "stated_value",  # a preference, priority, fear or wish
    "constraint",  # a limit the user says applies
    "open_question",  # something the user says they do not know
    "document_statement",  # a statement found in a supplied document
]
# Ledger kinds that count as firm ground when the weakest support of a conclusion is computed.
GROUNDING_KINDS = frozenset({"reported_event", "document_statement", "constraint"})
# Ledger kinds that may be recorded without quoting the input.
UNQUOTED_KINDS = frozenset({"implied_assumption", "open_question"})

IssueType = Literal[
    "unsupported_premise",
    "hidden_assumption",
    "mind_reading",  # claims about another person's intentions or feelings
    "confirmation_bias",
    "motivated_reasoning",
    "alternative_explanation",
    "counterexample",
    "causal_error",
    "contradictory_evidence",
    "missing_information",
    "value_as_fact",
    "scope_or_framing",
    "status_inflation",  # something held as firmer than its support allows
    "arithmetic",
    "other",
]
Severity = Literal["note", "significant", "critical"]
# What an auditor may hold against a synthesis.
AuditIssue = Literal[
    "misrepresents_record",
    "unsupported_by_cited",
    "overstates_certainty",
    "omits_dissent",
    "omits_material_point",
    "reintroduces_withdrawn_claim",
    "invented_content",
    "other",
]
Mode = Literal[
    "auto",
    "premise_attack",
    "decision_review",
    "hypothesis_test",
    "causal_analysis",
    "architecture_review",
    "counterargument",
    "open_inquiry",
]
Confidence = Literal["low", "moderate", "high"]

ParticipantId = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,23}$")]
RESERVED_IDS = frozenset({"synth", "question", "context", "framing", "calc", "ledger"})
LedgerId = Annotated[str, Field(pattern=r"^C[0-9]{1,3}$")]
StatementId = Annotated[str, Field(pattern=r"^S[0-9]{1,3}$")]
ChallengeId = Annotated[str, Field(pattern=r"^X[0-9]{1,3}$")]
FindingId = Annotated[str, Field(pattern=r"^F[0-9]{1,3}$")]
ObjectionId = Annotated[str, Field(pattern=r"^O[0-9]{1,3}$")]
# What an objection to the synthesis is about: a finding, the answer (or the reason for having
# none), a next step by its position, or the synthesis as a whole, for what it leaves out.
AuditTarget = Annotated[str, Field(pattern=r"^(F[0-9]{1,3}|answer|step:[0-9]{1,2}|synthesis)$")]
# A reference to something already on the record. The engine resolves it and rejects
# anything it cannot find. Grammar:
#   C4               the author's own premise (assessment and rebuttal only)
#   <pid>.C4         a participant's premise
#   ledger.C4        an item of the ledger supplied with the case
#   calc:<id>        deterministic calculation result
#   S2               the author's own statement (assessment and rebuttal only)
#   <pid>.S2         a participant's statement
#   <pid>.answer     a participant's answer
#   <pid>.X1         a challenge raised in <pid>'s blind assessment
#   <pid>.r<n>.X1    a challenge raised by <pid> in review round n
#   framing          the way the question itself is posed
#   F3               a synthesis finding (inside the synthesis only)
Ref = Annotated[str, Field(pattern=r"^[A-Za-z][A-Za-z0-9_.:-]{0,95}$")]
# Copied verbatim from the frozen input. Matching ignores case, whitespace runs and
# typographic variants of quotes and dashes; nothing else.
QuoteText = Annotated[str, Field(min_length=2, max_length=2000)]
Line = Annotated[str, Field(min_length=1, max_length=4000)]
DocumentName = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")]

# ---------------------------------------------------------------- frozen input


# The frozen input is kept byte for byte: no whitespace stripping on raw text.
RAW = ConfigDict(extra="forbid", str_strip_whitespace=False)


class Document(StrictModel):
    model_config = RAW
    name: DocumentName
    text: str = Field(min_length=1, max_length=1_000_000)


class Quantity(StrictModel):
    """A number offered to the optional calculation engine."""

    id: Identifier
    statement: Nonempty
    value: Decimal = Field(allow_inf_nan=False)
    unit: Nonempty
    # "quoted": the value must literally appear in `quote`, which must appear in the input.
    kind: Literal["quoted", "supplied", "assumption"]
    quote: QuoteText | None = None

    @model_validator(mode="after")
    def bound(self):
        if (self.kind == "quoted") != (self.quote is not None):
            raise ValueError("A quote is required for, and only for, quoted quantities")
        return self


class LedgerItem(StrictModel):
    id: LedgerId
    kind: LedgerKind
    text: Line
    quotes: list[QuoteText] = Field(max_length=6)

    @model_validator(mode="after")
    def quoted(self):
        if self.kind not in UNQUOTED_KINDS and not self.quotes:
            raise ValueError("This kind of ledger item must quote the input")
        return self


class Ledger(StrictModel):
    """A classification of the evidence supplied by the caller. No model writes one."""

    restated_question: Line
    items: list[LedgerItem] = Field(min_length=1, max_length=80)
    ambiguities: list[Line] = Field(max_length=20)

    @model_validator(mode="after")
    def unique(self):
        ids = [item.id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Ledger IDs must be unique")
        return self


class Case(StrictModel):
    """What the caller supplies. Only `question` is required."""

    model_config = RAW

    question: str = Field(min_length=1, max_length=20_000)
    context: str = Field(default="", max_length=2_000_000)
    documents: list[Document] = Field(default_factory=list, max_length=40)
    mode: Mode = "auto"
    # Optional deterministic arithmetic. Results are computed by code and handed to
    # every participant; numeric_claims are checked against them exactly.
    quantities: list[Quantity] = Field(default_factory=list, max_length=200)
    calculations: list[Calculation] = Field(default_factory=list, max_length=100)
    # The caller's own classification of the evidence (used by the packet adapter).
    ledger: Ledger | None = None
    synthetic: bool = False

    @model_validator(mode="after")
    def names(self):
        names = [doc.name.casefold() for doc in self.documents]
        if len(names) != len(set(names)) or RESERVED_IDS & set(names):
            raise ValueError("Document names must be unique and not reserved")
        ids = [q.id for q in self.quantities] + [c.id for c in self.calculations]
        if len(ids) != len(set(ids)):
            raise ValueError("Quantity and calculation IDs must be unique")
        return self


# ---------------------------------------------------------------- model outputs


class Statement(StrictModel):
    id: StatementId
    text: Line
    status: Status
    quotes: list[QuoteText] = Field(max_length=6)
    basis: list[Ref] = Field(max_length=12)


class Challenge(StrictModel):
    id: ChallengeId
    target: Ref
    issue: IssueType
    severity: Severity
    text: Line
    quotes: list[QuoteText] = Field(max_length=4)


class Answer(StrictModel):
    text: Line
    basis: list[Ref] = Field(min_length=1, max_length=12)


def _one_of(answer, reason):
    if (answer is None) == (reason is None):
        raise ValueError("Give either an answer or a reason for having none, not both")


def _unique(items, what):
    ids = [item.id for item in items]
    if len(ids) != len(set(ids)):
        raise ValueError(f"{what} IDs must be unique")


class Assessment(StrictModel):
    """One participant's blind first reading, starting with how it reads the input itself."""

    restated_question: Line
    # What the input says or needs, classified. Never changes after the seal. At least one is
    # required unless the caller supplied a ledger.
    premises: list[LedgerItem] = Field(max_length=80)
    ambiguities: list[Line] = Field(max_length=20)
    statements: list[Statement] = Field(min_length=1, max_length=40)
    # Attacks on the user's premises and framing: own premises, the supplied ledger, "framing".
    challenges: list[Challenge] = Field(max_length=30)
    alternative_readings: list[Line] = Field(min_length=1, max_length=10)
    answer: Answer | None
    inconclusive_reason: Line | None
    change_conditions: list[Line] = Field(min_length=1, max_length=10)
    confidence: Confidence
    numeric_claims: list[NumericClaim] = Field(max_length=100)

    @model_validator(mode="after")
    def coherent(self):
        _one_of(self.answer, self.inconclusive_reason)
        _unique(self.premises, "Premise")
        _unique(self.statements, "Statement")
        _unique(self.challenges, "Challenge")
        return self


class Agreement(StrictModel):
    """The only way agreement gets on the record: said outright, about one claim of a peer."""

    target: Ref
    text: Line


class Review(StrictModel):
    """One participant's attack on the sealed assessments of all participants."""

    agreements: list[Agreement] = Field(max_length=40)
    challenges: list[Challenge] = Field(max_length=40)
    shared_blind_spots: list[Line] = Field(max_length=10)
    # Required when there is nothing to challenge, so silence is never ambiguous.
    no_challenge_reason: Line | None

    @model_validator(mode="after")
    def coherent(self):
        if bool(self.challenges) == (self.no_challenge_reason is not None):
            raise ValueError("Give challenges or a reason for having none, not both")
        _unique(self.challenges, "Challenge")
        return self


class Reply(StrictModel):
    challenge: Ref
    action: Literal["defend", "qualify", "revise", "retract"]
    text: Line


class Rebuttal(StrictModel):
    """A participant's response to the challenges aimed at it."""

    replies: list[Reply] = Field(max_length=60)
    # Replacements for the author's own statements, keeping their IDs.
    revised_statements: list[Statement] = Field(max_length=40)
    retracted: list[StatementId] = Field(max_length=40)
    answer: Answer | None
    inconclusive_reason: Line | None

    @model_validator(mode="after")
    def coherent(self):
        _one_of(self.answer, self.inconclusive_reason)
        _unique(self.revised_statements, "Revised statement")
        if {s.id for s in self.revised_statements} & set(self.retracted):
            raise ValueError("A statement cannot be both revised and retracted")
        return self


class Finding(StrictModel):
    id: FindingId
    text: Line
    status: Status
    quotes: list[QuoteText] = Field(max_length=6)
    # What on the sealed record this finding comes from. A finding with nothing behind
    # it is not accepted: the synthesizer may not introduce material of its own.
    derived_from: list[Ref] = Field(min_length=1, max_length=16)
    contested: bool
    dissent: Line | None

    @model_validator(mode="after")
    def coherent(self):
        if self.contested != (self.dissent is not None):
            raise ValueError("A contested finding states the dissent; an uncontested one has none")
        return self


class NextStep(StrictModel):
    text: Line
    basis: list[FindingId] = Field(min_length=1, max_length=8)


class Synthesis(StrictModel):
    """What survives. Who holds what is computed from the record, not written here."""

    findings: list[Finding] = Field(min_length=1, max_length=40)
    answer: Answer | None  # basis: finding IDs
    inconclusive_reason: Line | None
    open_questions: list[Line] = Field(max_length=20)
    change_conditions: list[Line] = Field(min_length=1, max_length=10)
    # Things the user could do or find out. Suggestions, never instructions.
    next_steps: list[NextStep] = Field(max_length=10)

    @model_validator(mode="after")
    def coherent(self):
        _one_of(self.answer, self.inconclusive_reason)
        _unique(self.findings, "Finding")
        return self


class Objection(StrictModel):
    id: ObjectionId
    target: AuditTarget
    issue: AuditIssue
    severity: Severity
    text: Line
    # Where on the sealed record the reader can check it.
    evidence: list[Ref] = Field(min_length=1, max_length=12)


class Audit(StrictModel):
    """Another model's judgment of whether the synthesis is faithful to the record."""

    objections: list[Objection] = Field(max_length=30)
    # Required when there is nothing to object to, so silence is never ambiguous.
    faithful_reason: Line | None

    @model_validator(mode="after")
    def coherent(self):
        if bool(self.objections) == (self.faithful_reason is not None):
            raise ValueError("Give objections or a faithful_reason, not both")
        _unique(self.objections, "Objection")
        return self


class Response(StrictModel):
    objection: ObjectionId
    action: Literal["accept", "reject"]
    text: Line


class Repair(StrictModel):
    """The synthesizer's one chance to answer the audit."""

    responses: list[Response] = Field(max_length=30)
    synthesis: Synthesis


class Verdict(StrictModel):
    objection: ObjectionId
    verdict: Literal["resolved", "stands"]
    text: Line


class Reaudit(StrictModel):
    """The second and last audit: what became of each serious objection, and anything new."""

    verdicts: list[Verdict] = Field(min_length=1, max_length=30)
    objections: list[Objection] = Field(max_length=30)
    faithful_reason: Line | None

    @model_validator(mode="after")
    def coherent(self):
        clean = not self.objections and all(v.verdict == "resolved" for v in self.verdicts)
        if clean != (self.faithful_reason is not None):
            raise ValueError(
                "Give a faithful_reason when every verdict is resolved and there is no new "
                "objection, and only then"
            )
        _unique(self.objections, "Objection")
        return self


ROLE_SCHEMAS = {
    "assessment": Assessment,
    "review": Review,
    "rebuttal": Rebuttal,
    "synthesis": Synthesis,
    "audit": Audit,
    "repair": Repair,
    "reaudit": Reaudit,
}

# ---------------------------------------------------------------- configuration

ProviderName = Literal["mock", "claude_cli", "codex_cli", "gemini_cli", "openai", "anthropic"]
# Providers that send the frozen input off this machine.
REMOTE_PROVIDERS = frozenset({"claude_cli", "codex_cli", "gemini_cli", "openai", "anthropic"})


class ParticipantSpec(StrictModel):
    id: ParticipantId
    provider: ProviderName
    # None means "whatever this CLI is configured to use". The model a provider reports
    # is recorded; a reported model that contradicts a requested one fails the call.
    model: str | None = Field(default=None, min_length=1, max_length=120)
    effort: Literal["low", "medium", "high"] | None = None
    base_url: str | None = None
    api_key_env: str | None = Field(default=None, pattern=r"^[A-Z][A-Z0-9_]*$")


class Settings(StrictModel):
    participants: list[ParticipantSpec] = Field(min_length=2, max_length=6)
    synthesizer: ParticipantSpec
    auditor: ParticipantSpec
    rounds: int = Field(default=1, ge=0, le=3)  # review-and-rebuttal rounds
    call_timeout_seconds: float = Field(default=600, ge=1, le=3600)
    run_deadline_seconds: float = Field(default=3600, ge=1, le=6 * 3600)
    # One repair = the same participant is shown the validation error and asked again.
    max_repairs: int = Field(default=2, ge=0, le=2)
    # Retries of a call that produced no usable response at all (timeout, transport).
    transport_retries: int = Field(default=1, ge=0, le=2)
    parallel: bool = True
    input_byte_budget: int = Field(default=600_000, ge=4096, le=8_000_000)

    @model_validator(mode="after")
    def unique(self):
        ids = [p.id for p in self.participants]
        if len(ids) != len(set(ids)) or RESERVED_IDS & set(ids):
            raise ValueError("Participant IDs must be unique and not reserved")
        return self


# ---------------------------------------------------------------- provider boundary


@dataclass(frozen=True)
class Request:
    """Everything a participant is given. No history, no tools, no file handles."""

    role: str
    system: str
    user: str
    schema: dict  # JSON Schema of the expected reply; transports may enforce it

    def payload(self) -> dict:
        return {"role": self.role, "system": self.system, "user": self.user, "schema": self.schema}


@dataclass(frozen=True)
class Completion:
    text: str
    reported_model: str | None  # what the provider says answered, when it says
    usage: dict | None  # e.g. {"input_tokens": 1, "output_tokens": 2}, when reported
    seconds: float


FailureKind = Literal[
    "unavailable",  # provider or CLI is not installed / not permitted
    "auth",
    "timeout",
    "cancelled",
    "transport",
    "refused",  # incomplete or refused output
    "envelope",  # the provider's own wrapper could not be read
    "model_mismatch",
]


class ProviderError(TribunalError):
    """A call that produced no usable text. The message is safe to show and to store."""

    def __init__(self, kind: FailureKind, message: str, retryable: bool = False):
        super().__init__(message)
        self.kind = kind
        self.retryable = retryable


class Provider(Protocol):
    def complete(
        self, spec: ParticipantSpec, request: Request, *, deadline: float, cancel: threading.Event
    ) -> Completion:
        """Return the reply text, or raise ProviderError.

        `deadline` is a time.monotonic() instant after which the call must have stopped,
        whatever the transport is doing. `cancel` being set must stop it promptly.
        """
        ...
