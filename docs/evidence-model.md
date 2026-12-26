# Evidence and arithmetic contracts

The canonical example is `examples/queue-migration/packet.json`. JSON/YAML packets contain the same schema. Markdown packets begin with YAML front matter containing that schema; the entire Markdown body is retained and sent, not silently converted into facts. Schema version `1` rejects unknown fields. Migration between schema versions is not implemented.

## Evidence categories

| Kind | Meaning | Numeric input allowed? |
|---|---|---|
| `source_fact` | Statement attributed to a source with matching excerpt and exact lines | Yes |
| `supplied_claim` | Supplied assertion, not independently verified | Yes |
| `assumption` | Explicit modeling input, not established fact | Yes |
| `unknown` | Information missing or unsettled | No |
| `preference` | Subjective priority, not an objective measurement | No |
| `constraint` | Declared requirement; feasibility still needs interpretation | Yes |

“Source fact” is a provenance category, not a truth certificate. A matching quote does not establish that a broader paraphrase is entailed by it. The synthetic example even labels invented memo statements as source-backed: the source exists, while its content remains fictional.

IDs are explicit and globally unique across sources, evidence, alternatives and calculations. They are stable because authors preserve them across revisions; the tool does not generate IDs from shifting line numbers. Unknown IDs, self-parenting and source lineage cycles fail validation. Shared parents are exposed to reviewers, not automatically converted into a statistical independence score.

A locator carries `source_id`, `start_line`, `end_line` and `excerpt`. Lines are one-based. The excerpt must appear within the selected lines. For a `source_fact` with a numeric `value`, that exact value must also appear as a number in at least one cited excerpt (digit-group commas such as `4,000,000` are accepted); otherwise a matching quote could lend source-backed status to a different number. Units are not parsed from prose, and other kinds are not bound this way: an `assumption` may cite context while choosing its own value. The loader checks bounded UTF-8 files, relative canonical paths, no traversal and no symlinked source components. It rejects duplicate JSON/YAML keys, ambiguous packet filenames, files above 1 MB and combined source inputs above 8 MB. These are resource guardrails, not a sandbox against hostile filesystem owners or parser denial of service.

All declared sources are snapshotted byte-for-byte with hashes. The original packet is also snapshotted. The same frozen evidence includes complete declared source text. Deliberately select and redact before online execution; an uncited source paragraph is still sent if its file is declared.

## Calculations

A calculation names an ID, operation, input IDs, expected unit and optional additive-overlap check. Inputs reference numeric evidence or other calculations. Forward references are supported; unknown inputs and cycles fail. There is no expression evaluator, dynamic code execution or implicit currency conversion.

```json
{
  "id": "K_managed_transition",
  "description": "Synthetic migration labor opportunity cost",
  "operation": "multiply",
  "inputs": ["E_managed_migration", "E_rate"],
  "unit": "USD"
}
```

With the invented inputs `160 hour` and `75 USD*hour^-1`, the result is `12000 USD`. The output carries the leaf input IDs and their original classifications. Verifying multiplication does not verify that migration takes 160 hours.

Units use explicit symbols and integer powers: `USD*month^-1`, `hour`, `job*month^-1`, or dimensionless `1`. Add/subtract require matching dimensions; multiply/divide combine dimensions. Unit order is canonicalized. Symbol aliases, automatic conversion, inflation, taxes and calendar duration conversion are not supported. `USD` is not interchangeable with `EUR`; a modeled conversion must be explicit.

Decimal arithmetic uses 28 significant digits and rejects nonfinite values, unsupported ranges, invalid units and division by zero. Numeric JSON/YAML floating scalars are parsed directly into Decimal; string decimal values are recommended for unambiguous authoring. Input magnitude is capped at 1e30 and fractional exponent at 18 places. Repeating divisions are rounded, not exact rational arithmetic; the result includes the precision label.

## Double counting and scenario scope

For `additive: true` additions, the engine propagates addition component identities and rejects overlap. This catches repeated terms and an included subtotal added again. Multiplication/division/subtraction create a new component identity, so distinct costs sharing an hourly rate are legitimate. The checker does **not** recognize economically equivalent costs with different IDs or algebraically transformed duplicates. This opt-in structural check is not a general accounting auditor.

The example separates hosting from valued engineering attention and transition effort. Engineering time is opportunity cost, not another salary payment. First-year costs include twelve monthly modeled costs plus transition effort. A stress scenario doubles migration effort; it assigns no probability. A break-even duration uses modeled monthly savings, not a forecast of business success. Unpriced reliability and lock-in risks remain unknown.

Model outputs have typed `numeric_claims` referencing calculation IDs. Referenced value and unit must exactly match computed results; no tolerance is silently applied. Unsupported structured claims fail the assessment. Every assumption an assessment cites in `supporting_evidence_ids`, and every assumption feeding a calculation it cites in `numeric_claims`, must also be listed in `assumption_ids`; otherwise the assessment fails as relying on undeclared assumptions. Numerical claims hidden in prose, or numbers in reviewer/synthesis explanations, are **not** semantically checked. Human review is still required.
