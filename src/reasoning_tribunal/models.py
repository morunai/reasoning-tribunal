"""Shared primitives and the 0.1 packet input format. Extra fields fail rather than disappear."""

from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Identifier = Annotated[str, Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")]
Nonempty = Annotated[str, Field(min_length=1, max_length=20000)]
Kind = Literal["source_fact", "supplied_claim", "assumption", "unknown", "preference", "constraint"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Source(StrictModel):
    id: Identifier
    path: Nonempty
    description: Nonempty
    parent_ids: list[Identifier] = Field(default_factory=list, max_length=100)


class Locator(StrictModel):
    source_id: Identifier
    start_line: int = Field(ge=1)
    end_line: int = Field(ge=1)
    excerpt: Nonempty

    @model_validator(mode="after")
    def order(self):
        if self.end_line < self.start_line:
            raise ValueError("Locator ends before it starts")
        return self


class Evidence(StrictModel):
    id: Identifier
    kind: Kind
    statement: Nonempty
    locators: list[Locator] = Field(default_factory=list)
    value: Decimal | None = Field(default=None, allow_inf_nan=False)
    unit: str | None = Field(
        default=None,
        pattern=r"^[A-Za-z][A-Za-z0-9_]*(\^-?[0-9]+)?(\*[A-Za-z][A-Za-z0-9_]*(\^-?[0-9]+)?)*$|^1$",
    )

    @model_validator(mode="after")
    def semantics(self):
        if self.kind == "source_fact" and not self.locators:
            raise ValueError("Source-backed facts require exact locators")
        if (self.value is None) != (self.unit is None):
            raise ValueError("Numeric value and unit must appear together")
        if self.kind in {"unknown", "preference"} and self.value is not None:
            raise ValueError("Unknowns and preferences are not verified numeric inputs")
        return self


class Alternative(StrictModel):
    id: Identifier
    description: Nonempty


class Calculation(StrictModel):
    id: Identifier
    description: Nonempty
    operation: Literal["add", "subtract", "multiply", "divide"]
    inputs: list[Identifier] = Field(min_length=2, max_length=20)
    unit: Nonempty
    # Additive provenance lets the engine catch repeated costs, including nested subtotals.
    additive: bool = False

    @model_validator(mode="after")
    def arity(self):
        if self.operation in {"subtract", "divide"} and len(self.inputs) != 2:
            raise ValueError("Subtract and divide take exactly two inputs")
        if self.additive and self.operation != "add":
            raise ValueError("Additive overlap checking is only valid for add")
        return self


class Packet(StrictModel):
    schema_version: Literal["1"] = "1"
    synthetic: bool
    question: Nonempty
    selection_method: Nonempty
    limitations: list[Nonempty] = Field(min_length=1)
    sources: list[Source] = Field(min_length=1, max_length=100)
    evidence: list[Evidence] = Field(min_length=1, max_length=500)
    alternatives: list[Alternative] = Field(min_length=2, max_length=10)
    calculations: list[Calculation] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def references(self):
        groups = [self.sources, self.evidence, self.alternatives, self.calculations]
        ids = [item.id for group in groups for item in group]
        if len(ids) != len(set(ids)):
            raise ValueError("IDs must be globally unique and supplied explicitly")
        sources = {s.id: s for s in self.sources}
        for source in self.sources:
            if any(p not in sources or p == source.id for p in source.parent_ids):
                raise ValueError("Unknown or self-referential source parent")

        visited = set()

        def visit(sid, stack):
            if sid in stack:
                raise ValueError("Source lineage cycle")
            if sid in visited:
                return
            for parent in sources[sid].parent_ids:
                visit(parent, stack | {sid})
            visited.add(sid)

        for sid in sources:
            visit(sid, set())
        for evidence in self.evidence:
            if any(loc.source_id not in sources for loc in evidence.locators):
                raise ValueError("Unknown locator source")
        return self


class NumericClaim(StrictModel):
    calculation_id: Identifier
    value: Decimal = Field(allow_inf_nan=False)
    unit: Nonempty
