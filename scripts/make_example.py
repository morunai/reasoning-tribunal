"""Construct only the synthetic fixture. No local data discovery."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / "examples/queue-migration/sources/operations.md").read_text().splitlines()
review = (ROOT / "examples/queue-migration/sources/review.md").read_text().splitlines()


def evidence(key, kind, line, value=None, unit=None, second=False):
    text = (review if second else source)[line - 1]
    item = {
        "id": key,
        "kind": kind,
        "statement": text,
        "locators": [
            {
                "source_id": "S2" if second else "S1",
                "start_line": line,
                "end_line": line,
                "excerpt": text,
            }
        ],
    }
    if value is not None:
        item.update(value=str(value), unit=unit)
    return item


items = [
    evidence("E_jobs", "source_fact", 3, 4000000, "job*month^-1"),
    evidence("E_legacy_host", "source_fact", 4, 900, "USD*month^-1"),
    evidence("E_legacy_hours", "supplied_claim", 5, 18, "hour*month^-1"),
    evidence("E_rate", "assumption", 6, 75, "USD*hour^-1"),
    evidence("E_managed_host", "assumption", 7, 650, "USD*month^-1"),
    evidence("E_managed_hours", "assumption", 8, 6, "hour*month^-1"),
    evidence("E_build_host", "assumption", 9, 500, "USD*month^-1"),
    evidence("E_build_hours", "assumption", 10, 10, "hour*month^-1"),
    evidence("E_managed_migration", "assumption", 11, 160, "hour"),
    evidence("E_build_effort", "assumption", 12, 600, "hour"),
    evidence("E_reliability", "unknown", 13),
    evidence("E_preferences", "preference", 14),
    evidence("E_burden", "supplied_claim", 15),
    evidence("E_horizon", "assumption", 5, 12, "month", True),
    {
        "id": "E_stress",
        "kind": "assumption",
        "statement": "Synthetic stress multiplier, not a probability.",
        "value": "2",
        "unit": "1",
    },
    evidence("E_deadline", "constraint", 7, second=True),
]
calculations = []


def calc(key, operation, inputs, unit, additive=False):
    calculations.append(
        {
            "id": key,
            "description": "Synthetic scenario: " + key,
            "operation": operation,
            "inputs": inputs,
            "unit": unit,
            "additive": additive,
        }
    )


for name in ("legacy", "managed", "build"):
    calc(f"K_{name}_labor", "multiply", [f"E_{name}_hours", "E_rate"], "USD*month^-1")
    calc(f"K_{name}_monthly", "add", [f"E_{name}_host", f"K_{name}_labor"], "USD*month^-1", True)
    calc(f"K_{name}_annual", "multiply", [f"K_{name}_monthly", "E_horizon"], "USD")
calc("K_managed_transition", "multiply", ["E_managed_migration", "E_rate"], "USD")
calc("K_build_transition", "multiply", ["E_build_effort", "E_rate"], "USD")
calc("K_managed_first_year", "add", ["K_managed_annual", "K_managed_transition"], "USD", True)
calc("K_build_first_year", "add", ["K_build_annual", "K_build_transition"], "USD", True)
calc("K_managed_stress_transition", "multiply", ["K_managed_transition", "E_stress"], "USD")
calc(
    "K_managed_stress_year", "add", ["K_managed_annual", "K_managed_stress_transition"], "USD", True
)
calc(
    "K_managed_monthly_saving",
    "subtract",
    ["K_legacy_monthly", "K_managed_monthly"],
    "USD*month^-1",
)
calc(
    "K_managed_break_even", "divide", ["K_managed_transition", "K_managed_monthly_saving"], "month"
)
calc("K_legacy_annual_hours", "multiply", ["E_legacy_hours", "E_horizon"], "hour")
calc("K_managed_annual_hours", "multiply", ["E_managed_hours", "E_horizon"], "hour")
calc(
    "K_operations_hours_released",
    "subtract",
    ["K_legacy_annual_hours", "K_managed_annual_hours"],
    "hour",
)
packet = {
    "schema_version": "1",
    "synthetic": True,
    "question": "Should the fictional SaaS retain its legacy background-job system, migrate to a managed queue, or build a replacement in-house?",
    "selection_method": "Two invented engineering memos, included completely. No retrieval, measurements or real vendor data.",
    "limitations": [
        "All numbers and reports are synthetic.",
        "Cost horizon excludes unpriced failure, onboarding, tax and contract risks.",
        "A source-backed fact here means only that an invented memo contains the statement, not that it was measured.",
    ],
    "sources": [
        {
            "id": "S1",
            "path": "sources/operations.md",
            "description": "Synthetic operations memo",
            "parent_ids": [],
        },
        {
            "id": "S2",
            "path": "sources/review.md",
            "description": "Synthetic review memo",
            "parent_ids": [],
        },
    ],
    "evidence": items,
    "alternatives": [
        {"id": "A", "description": "Retain and maintain the legacy background-job system."},
        {
            "id": "B",
            "description": "Migrate to a managed queue with invented pricing and unmeasured reliability.",
        },
        {
            "id": "C",
            "description": "Build and operate a replacement in-house; scope and delivery are uncertain.",
        },
    ],
    "calculations": calculations,
}
(ROOT / "examples/queue-migration/packet.json").write_text(json.dumps(packet, indent=2) + "\n")
