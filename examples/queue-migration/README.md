# Synthetic queue-migration example

All facts, costs and estimates are invented. No real organization, person or decision is represented.

From the repository root:

```sh
uv sync --extra dev --locked
uv run tribunal validate examples/queue-migration
uv run tribunal run examples/queue-migration
# Substitute the printed run ID:
uv run tribunal verify run-<32 hexadecimal characters>
uv run tribunal report run-<32 hexadecimal characters>
```

The default makes zero network requests and needs no credentials. It runs two fixed assessment fixtures, one fixed critique and one fixed inconclusive synthesis. They demonstrate orchestration and disagreement; they do not assess which architecture is best.

See `expected.json` for stable calculations, fixture choices and final status. `scripts/check_demo.py` asserts these expectations against a fresh run in a temporary directory. Real run artifacts are ignored; a normalized generated report is included as `expected-report.md`, labeled simulated throughout. Both can be regenerated with `scripts/check_demo.py --update` after intentional behavior changes.

Cost scope: annual modeled operating cost includes hosting plus valued engineering attention; first-year managed/in-house totals also include transition effort. Existing payroll is not charged a second time. Unpriced incidents, taxes, switching contracts and real performance are unknown. None of these totals is a vendor benchmark.
