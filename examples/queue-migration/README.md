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

The default makes zero network requests and needs no credentials. The packet is converted into an inquiry: its two memos become documents, its evidence a caller-supplied ledger, its numbers inputs to the calculation engine. Two scripted participants then read it, challenge each other and answer; a scripted synthesis stays inconclusive and goes through a scripted audit. This demonstrates the protocol, not which architecture is best.

`expected.json` holds the stable calculations, positions and standing challenges, and `expected-report.md` the generated report with its run ID normalized. `scripts/check_demo.py` compares both with a fresh run in a temporary directory; regenerate them with `scripts/check_demo.py --update` after an intentional change.

Cost scope: annual modeled operating cost includes hosting plus valued engineering attention; first-year managed/in-house totals also include transition effort. Existing payroll is not charged a second time. Unpriced incidents, taxes, switching contracts and real performance are unknown. None of these totals is a vendor benchmark.
