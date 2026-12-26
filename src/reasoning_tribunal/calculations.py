"""Small explicit arithmetic graph; no eval, expression execution or implicit FX conversion."""

import re
from dataclasses import dataclass
from decimal import Decimal, DecimalException, localcontext

from .evidence import TribunalError


def units(text: str) -> dict[str, int]:
    if not re.fullmatch(
        r"[A-Za-z][A-Za-z0-9_]*(\^-?[0-9]+)?(\*[A-Za-z][A-Za-z0-9_]*(\^-?[0-9]+)?)*|1", text
    ):
        raise TribunalError("Invalid unit syntax")
    if text == "1":
        return {}
    result = {}
    try:
        for term in text.split("*"):
            bits = term.split("^")
            name = bits[0]
            if not name or not name.replace("_", "").isalnum() or len(bits) > 2:
                raise ValueError
            power = int(bits[1]) if len(bits) == 2 else 1
            if abs(power) > 12 or name in result:
                raise ValueError
            result[name] = power
    except ValueError as exc:
        raise TribunalError("Invalid or excessive unit expression") from exc
    return {key: value for key, value in result.items() if value}


def unit_text(unit: dict[str, int]) -> str:
    return "*".join(k if v == 1 else f"{k}^{v}" for k, v in sorted(unit.items()) if v) or "1"


@dataclass(frozen=True)
class Known:
    value: Decimal
    unit: dict[str, int]
    numeric_inputs: frozenset[str]
    # Identity of a subtotal is flattened only through addition. Other operations
    # create opaque component IDs; this is structural, not accounting semantics.
    components: frozenset[str]


def calculate(quantities, calculations) -> list[dict]:
    """Evaluate a calculation graph over quantities (anything with id, value, unit, kind)."""
    kinds = {item.id: item.kind for item in quantities}
    known = {}
    for item in quantities:
        if abs(item.value) > Decimal("1e30") or item.value.as_tuple().exponent < -18:
            raise TribunalError("Numeric input outside supported precision/range")
        known[item.id] = Known(
            item.value, units(item.unit), frozenset({item.id}), frozenset({item.id})
        )
    pending = list(calculations)
    output = []
    while pending:
        ready = [calc for calc in pending if all(key in known for key in calc.inputs)]
        if not ready:
            raise TribunalError("Calculation has unknown/non-numeric inputs or a dependency cycle")
        for calc in ready:
            values = [known[key] for key in calc.inputs]
            dependencies = frozenset().union(*(value.numeric_inputs for value in values))
            if calc.additive:
                seen = set()
                for value in values:
                    if seen & value.components:
                        raise TribunalError(f"Possible double counting in {calc.id}")
                    seen.update(value.components)
            with localcontext() as context:
                context.prec = 28
                try:
                    result = values[0].value
                    unit = values[0].unit.copy()
                    for other in values[1:]:
                        if calc.operation in {"add", "subtract"}:
                            if unit != other.unit:
                                raise TribunalError("Inconsistent units for additive calculation")
                            result = (
                                result + other.value
                                if calc.operation == "add"
                                else result - other.value
                            )
                        else:
                            result = (
                                result * other.value
                                if calc.operation == "multiply"
                                else result / other.value
                            )
                            sign = 1 if calc.operation == "multiply" else -1
                            for key, exponent in other.unit.items():
                                unit[key] = unit.get(key, 0) + sign * exponent
                            unit = {k: v for k, v in unit.items() if v}
                except DecimalException as exc:
                    raise TribunalError("Invalid arithmetic (including division by zero)") from exc
            if not result.is_finite() or abs(result) > Decimal("1e60"):
                raise TribunalError("Calculation exceeds supported range")
            if unit != units(calc.unit):
                raise TribunalError("Declared result unit does not match dimensional arithmetic")
            components = (
                frozenset().union(*(v.components for v in values))
                if calc.operation == "add"
                else frozenset({calc.id})
            )
            known[calc.id] = Known(result, unit, dependencies, components)
            output.append(
                {
                    "id": calc.id,
                    "description": calc.description,
                    "operation": calc.operation,
                    "inputs": list(calc.inputs),
                    "value": str(result),
                    "unit": unit_text(unit),
                    "input_ids": sorted(dependencies),
                    "precision": "Decimal, 28 significant digits",
                    "input_statuses": {key: kinds[key] for key in sorted(dependencies)},
                }
            )
            pending.remove(calc)
    return output
