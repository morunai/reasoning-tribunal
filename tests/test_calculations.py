from decimal import Decimal

import pytest

from reasoning_tribunal.calculations import calculate
from reasoning_tribunal.evidence import TribunalError
from reasoning_tribunal.models import Packet


def from_packet(data):
    packet = Packet.model_validate(data)
    return calculate([e for e in packet.evidence if e.value is not None], packet.calculations)


def test_synthetic_costs(data):
    results = {r["id"]: r for r in from_packet(data)}
    assert Decimal(results["K_legacy_annual"]["value"]) == 27000
    assert Decimal(results["K_managed_first_year"]["value"]) == 25200
    assert Decimal(results["K_build_first_year"]["value"]) == 60000
    assert Decimal(results["K_managed_stress_year"]["value"]) == 37200
    assert results["K_managed_first_year"]["input_statuses"]["E_rate"] == "assumption"
    assert results["K_managed_break_even"]["unit"] == "month"
    assert Decimal(results["K_operations_hours_released"]["value"]) == 144


@pytest.mark.parametrize(
    "mutation", ["zero", "units", "declared_unit", "cycle", "missing", "nonnumeric", "range"]
)
def test_invalid_arithmetic(data, mutation):
    if mutation == "zero":
        data["evidence"].append(
            {
                "id": "E_zero",
                "kind": "assumption",
                "statement": "Synthetic zero",
                "value": "0",
                "unit": "1",
            }
        )
        data["calculations"].append(
            {
                "id": "K_bad",
                "description": "Synthetic zero divisor",
                "operation": "divide",
                "inputs": ["E_rate", "E_zero"],
                "unit": "USD*hour^-1",
            }
        )
    elif mutation == "units":
        data["calculations"][0]["operation"] = "add"
    elif mutation == "declared_unit":
        data["calculations"][0]["unit"] = "EUR"
    elif mutation == "cycle":
        data["calculations"][0]["inputs"][0] = "K_legacy_annual"
    elif mutation == "missing":
        data["calculations"][0]["inputs"][0] = "E_missing"
    elif mutation == "nonnumeric":
        data["calculations"][0]["inputs"][0] = "E_reliability"
    else:
        data["evidence"][0]["value"] = "1e40"
    with pytest.raises(TribunalError):
        from_packet(data)


@pytest.mark.parametrize("nested", [False, True])
def test_double_counting(data, nested):
    inputs = ["K_managed_annual", "K_managed_annual"]
    if nested:
        inputs = ["K_managed_first_year", "K_managed_transition"]
    data["calculations"].append(
        {
            "id": "K_duplicate",
            "description": "Synthetic duplicated subtotal",
            "operation": "add",
            "inputs": inputs,
            "unit": "USD",
            "additive": True,
        }
    )
    with pytest.raises(TribunalError, match="double counting"):
        from_packet(data)


def test_shared_rate_not_double_counted(data):
    # Distinct costs can legitimately use the same engineering-hour valuation.
    results = from_packet(data)
    assert any(r["id"] == "K_managed_first_year" for r in results)
