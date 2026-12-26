# Release engineering review — 0.1.0

## Architecture assessment

The project is a small synchronous application, not a distributed agent platform. Typed contracts separate source evidence, calculated quantities and fallible model judgments. Transport is isolated behind one protocol; provider-specific envelopes stay in `providers.py`. The initial-assessment barrier is structural, and replay tests exercise the actual provider boundary. No vote-based recommendation rule exists.

This is suitable as an auditable open-source reference implementation. It is not evidence that multi-model review improves real decisions, and it is not a hardened multi-tenant service. The important distinction is between verifiable software invariants and model behavior that remains uncertain.

## Confirmed issues found and corrected

| Issue | Correction | Validation |
|---|---|---|
| JSON/YAML loaders can silently accept duplicate keys | Reject duplicate mappings | Ingestion tests |
| Decimal inputs can lose precision through float parsing | Parse numeric decimal scalars directly to Decimal | Exact 18-place input regression |
| Shared source ancestry could cause exponential traversal | Memoize visited provenance nodes and bound parent lists | Dense 42-source acyclic graph regression |
| Source paths can escape or alias input locations | Canonical relative paths, containment, symlink rejection, bounded reads | Traversal/symlink/input-limit tests |
| A nested source named `manifest.json` could escape inventory hashing | Exclude only the root manifest | Nested manifest regression |
| Checking only file hashes misses internally inconsistent refingerprinted requests | Reconstruct evidence, calculations, role requests, events and reports | Modified request plus changed manifest test |
| A later review request can exceed the initial request's budget | Admit every request separately; fail without truncating | Later-phase overflow test |
| Fixtures could describe disagreement even when configured to agree | Derive comparison text from the sealed fixture choices | Unanimous-choice regression |
| Error details and HTTP bodies can expose sensitive data | Withhold transport bodies, arbitrary exception text and verbose validation input | Timeout, HTTP error and provider failure tests |
| Untrusted HTML/Markdown or terminal controls can distort report display | Escape Markdown/HTML and render ASCII controls as text | Rendering regressions |
| Package construction can accidentally include local artifacts | Explicit source-distribution allowlist and ignored local run store | Archive inventory audit |
| A `source_fact` numeric value was not bound to its excerpt: a quote reading `900 USD` could back a value of `9000` | Require the exact value to appear as a number in a cited excerpt | Mismatched-value and digit-grouping regressions |
| An assessment could cite an assumption as support, or a calculation built on assumptions, while declaring `assumption_ids: []` | Reject assessments relying on undeclared assumptions; state the rule in the assessor prompt | Support-route and numeric-claim-route regressions |
| Assessor IDs differing only by case collided as artifact files on case-insensitive file systems | Case-insensitive uniqueness; `run()` re-validates configuration objects mutated after construction | Configuration regression |
| `verify` used the stored packet file name as a path without validation | Accept only a plain file name | Re-fingerprinted path-name regression |
| Calculation input classifications rendered as an escaped Python dict | Render as `ID (kind)` lists | Report regression; expected report regenerated |
| Demo script printed fixed evidence/calculation counts without checking them | Counts are recorded in `expected.json` and asserted | `check_demo.py` |

The fixture provider is intentionally deterministic and labeled simulated. It is not evidence of assessor independence or reasoning quality. The two real HTTP wire adapters are tested using in-process fake transports; no paid or credentialed live-model experiment was performed.

## Test and demonstration results

The automated suite covers evidence schemas and locators, source lineage, decimal precision, path boundaries, units, calculation cycles and zero division, additive overlap, structured numeric checks, context admission at different phases, all four inference-call failure positions, malformed assessment rejection, HTTP error/timeout/truncation behavior, independent-request identity, phase barriers, conflict and unanimity without forced recommendation, artifact tampering, deterministic replay, CLI commands and release hygiene.

The complete offline queue example has **16 evidence entries and 20 calculations**. Expected outputs include:

- Legacy modeled annual cost: **27,000 USD**.
- Managed first-year modeled cost: **25,200 USD**; doubled migration effort: **37,200 USD**.
- In-house first-year modeled cost: **60,000 USD**.
- Modeled operations attention released by managed queue: **144 hours/year**; not measured processing throughput.
- Scripted assessor choices: **B and C**. Final fixture synthesis: **inconclusive**.

These are arithmetic results from invented inputs and scripted outputs, not performance benchmarks or real model findings. `scripts/check_demo.py` checks the entire expected report as well as the structured results. The CI workflow defines Python 3.12, 3.13 and 3.14 jobs; configured CI is not the same as a completed hosted CI run.

Local validation completed with 84 passing tests on each of Python 3.12.13, 3.13.9 and 3.14.7. See [validation record](validation.md) for the checks performed. Reproduce with:

```sh
uv sync --extra dev --locked
uv run ruff check .
uv run ruff format --check .
uv run pytest
uv run python scripts/check_demo.py
uv run python scripts/audit_release.py
uv build
```

## Privacy and publication audit

Public source, documentation, tests, fixtures and expected reports were constructed for a fictional engineering case. No real-world records or local account credentials are imported or referenced. Source examples explicitly identify themselves as synthetic. The project has its own Git directory; no commits, remote or publication are created by this setup.

`audit_release.py` examines only this project's public file set, rejects unclassified root entries, public symlinks, recognizable home paths, key patterns and non-example email addresses, and checks synthetic labels. Reserved example-domain URLs in transport tests are intentional synthetic values. It checks that generated runs/environments/secrets are not tracked. The source distribution has an explicit include list. Build archives are separately inspected for unintended paths/content. Local virtual environments, caches and generated runs are excluded.

This is a heuristic scan plus manual content review, not proof that arbitrary future contributions are safe. Users may put sensitive content in their own ignored runs; those must be reviewed before sharing. Nothing was pushed or published.

## Remaining limitations

No exact per-model tokenizer, semantic entailment engine, external fact checker, comprehensive accounting semantics, hosted-model attestation, signed external manifest, resumable transaction protocol or statistical independence proof is implemented. Provider-side data retention and arbitrary custom provider code are outside the boundary. Numerical prose and causal narratives remain review responsibilities. Context checks and prompt instructions cannot guarantee attention or defeat prompt injection.

Future improvements should be evaluated independently: exact tokenizers, adversarial semantic-citation fixtures, signatures outside the run store, richer cost identity rules and explicitly authorized live API compatibility tests. Adding more models is not itself a remedy for any of these limits.
