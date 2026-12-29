# Validation record

What was run for version 0.2.0, and what was not. The findings of reviewers are in the [release review](release-review.md).

There are two parts: the current round, in which the shared ledger written by one model was removed, the synthesis was constrained and audited, and the benchmark harness was added; and the earlier 0.2 builds. **Results of the earlier part do not apply to the current code.**

## Current round

### Automated checks

Run on macOS with Python 3.12, last on 2026-12-28 after the result bundle and the dashboard were added. None of these calls a real model.

| Check | Result |
|---|---|
| `uv run pytest -q -o addopts=""` | 1198 passed, 2 skipped (the two live tests) |
| `uv run ruff check .` and `uv run ruff format --check .` | clean |
| `uv run python scripts/check_demo.py` | both examples verified |
| `uv run python scripts/audit_release.py` | passed |
| `pnpm test` in `dashboard/` | 172 passed in 13 files |
| `pnpm build` and `pnpm test:e2e` in `dashboard/` | built; 42 passed, in Chromium |
| `pnpm check:public` in `dashboard/` | passed, without a list of private terms |

The browser tests open every view of the synthetic demonstration in two sizes and both themes, and fail on any request that leaves the page's origin. They say nothing about whether what a bundle contains is right.

### Live run before the last fixes

One run through the benchmark harness and the real MCP server, on the invented case in [`examples/crossroads`](../examples/crossroads/README.md), with Claude Code (reported model claude-fable-5-2) and Codex (configured for gpt-6.3-astra; the CLI does not report a model).

| | |
|---|---|
| Calls | 10, in 11 attempts |
| Rejected replies | 1: Codex agreed with its own statements in the review and was asked again |
| Correction of the synthesis | taken |
| Synthesis status | audited |
| Degraded | no |
| Wall-clock time | 402 s |
| Input tokens, cache included | 303,197 |
| Output tokens | 49,736 |
| Cost reported by the Claude CLI | 4.08 USD, covering 5 of the 11 calls attempted |
| Length of the report | about 170,000 characters, for a 3 KB input |

The run was made **before** the round of fixes that followed the adversarial reviews. Its stored record is not expected to replay on the current code. It shows that real models can get through the new protocol once, and what that cost. It does not show that the result is better than one model's.

### Final live run

**Live runs on this round's code** (Claude Code 2.1.358, reported model claude-fable-5-2; Codex 0.177.4, configured model gpt-6.3-astra, not reported by the CLI; synthetic `examples/crossroads` case, 3,106 bytes; all through `tribunal benchmark run`, whose tribunal arms go through the real MCP server).

Full rehearsal of every arm, after the first fix round and before the last small one:

| Arm | Calls | Rejected or failed | Wall seconds | Input tokens, cache included | Output tokens | Cost reported by the Claude CLI |
|---|---|---|---|---|---|---|
| A, Claude alone | 1 | 0 | 27 | 2,609 | 2,399 | 0.14 USD |
| B, Codex alone | 1 | 0 | 35 | 3,699 | 976 | not reported |
| E, Claude self-critique, 3 rounds | 7 | 0 | 307 | 45,549 | 30,775 | 1.83 USD |
| E, Codex self-critique, 3 rounds | 7 | 0 | 218 | 36,218 | 7,357 | not reported |
| C, tribunal without review rounds | 6 | 0 | 223 | 127,575 | 26,150 | 1.67 USD for 3 of 6 calls |
| D, full tribunal | 10 | 0 | 376 | 264,893 | 43,235 | 3.23 USD for 5 of 10 calls |

Both tribunal arms took the repair path, ended `audited` and not degraded, and verified by replay. The reports were about 108,000 (C) and 173,000 (D) characters; the single-model reports were between 4,600 and 13,500.

Final smoke test on the final tree, after the last fixes: arm A (1 call, 30 s) and arm C (4 calls, none rejected, 164 s, 66,287 input and 19,780 output tokens, `audited`, not degraded, verified by replay), then `tribunal benchmark judge` with both models on the two neutral outputs: 4 calls, all scored. The full tribunal arm D was not run again after the last fixes.

These runs show that current models satisfy the schemas and rules on one small invented case. They say nothing about quality, and nothing about how the rules behave on long input.

### Decision study

A pilot compared three ways of deciding from the same frozen findings, with 1, 7 and 11 model calls. There was one run per method on each of two cases, one synthetic and one private and unpublished. The result is negative for the multi-agent method: on the synthetic case the chamber was above both simpler methods on 2 of 8 criteria for each of two assessors, where more than half was required. All methods and both assessors were models of one family, and tokens and time were not measured. The scores and the limits are in [the decision study](decision-study.md).

### Codex acceptance pass

Codex tested the code after the first fix round: partly met, acceptance withheld. The findings and their state are in [release-review.md](release-review.md).

### No result recorded

For this round no result is recorded here for other Python versions or platforms, hosted CI, building and installing the package, the Gemini and HTTP adapters against the real services, registration in Claude Code or Codex, any real personal case, Firefox or Safari for the dashboard, or the question whether the tribunal adds anything over a single model.

---

# Earlier 0.2 builds

**Everything below predates the current round.** It describes builds in which one model, the clerk, first wrote a ledger for all participants, and in which the synthesis was not audited. It is kept as a record.

## Automated checks

Run on macOS with Python 3.12.13. None of these calls a real model.

| Check | Result |
|---|---|
| `uv run pytest` | 874 passed, 2 skipped |
| `uv run ruff check .` and `uv run ruff format --check .` | passed |
| `uv run python scripts/check_demo.py` | both examples verified and equal to the committed output |
| `uv run python scripts/audit_release.py` | passed |

The two skipped tests call the real `claude` and `codex` CLIs with your accounts. They run only with `TRIBUNAL_LIVE=1`.

The tests cover the validation rules, including regressions for problems found in [review](release-review.md), as well as replay and tampering, cancellation and shutdown, the MCP server over stdio, the command line, the CLI adapters against fake CLIs, and the HTTP adapters against fake transports and local servers.

Not run for this version: Python 3.13 and 3.14, Linux, Windows, the hosted CI, and building and installing the package.

## Manual checks

Done with the offline mock while writing the documentation of that build:

- The commands in the README of that time, with a temporary store, except those that register the server, clone the repository or need a real model. `uv sync` was only simulated with `--dry-run`, and the development setup was already in place.
- The MCP server through the SDK client: all five tools, a complete run, and refusals.
- Tampering: an edited report is refused by `verify`, `tribunal_status` and `tribunal_result`. An edited first reading with its hash updated is refused by `verify`.
- An answer that contradicts its source by quoting past "not", with an invented percentage and a false claim of a majority, given by a scripted synthesizer: accepted, as documented. The report shows the whole sentence and lists the percentage. Nothing flags the majority claim.
- A quote of "5 MW" where the source says "5 mW": accepted, printed as "5 mW", marked as altered, and "5 MW" listed as not in the input. The warnings appear under the finding, under the answer and in the MCP summary.
- A participant that hedges a challenged statement but gives the same words as its answer: the challenge stands again.
- A participant that fails is dropped and named in the report; with fewer than two left the run fails without a report.

## Live runs

The Claude Code (2.1.358) and Codex (0.177.4) adapters were tested with small synthetic prompts, and in full runs on the invented case in [`examples/crossroads`](../examples/crossroads/README.md) with `claude` and `codex`. In all three runs the Claude model was claude-fable-5-2, as reported. The Codex model was gpt-6.3-astra, as configured, since Codex does not report which model answered.

| | First run | Second run |
|---|---|---|
| Rules in force | before any tightening | after the first round of tightening |
| Model calls | 8, all accepted at the first attempt | 8, all accepted at the first attempt |
| Wall-clock time | 287 s | 327 s |
| Output tokens | about 28,500 | about 34,600 |
| Input tokens, cache reads and writes included | not recorded here | about 180,700 |
| Cost reported by the CLI | not recorded here | 2.69 USD for Claude; Codex reports none |
| Verification by replay | passed | passed |

The rules were changed again after the second run.

**Third run, on the rules after the third round of fixes:** the same case and the same two participants. 8 calls, all accepted on the first attempt, 290 s wall clock, about 30,800 output tokens and about 150,600 input tokens including cache reads and writes, 2.33 USD reported by the Claude CLI for its share (Codex reports no cost). Verified by replay. Three runs on one synthetic case say that current models can satisfy the rules there; they say nothing about how often replies are rejected on other material.

**Fourth run, on the rules after the fourth round of fixes:** the same case and participants. 8 calls, all accepted on the first attempt, 289 s wall clock, about 29,700 output tokens and about 140,000 input tokens including cache reads and writes, 2.36 USD reported by the Claude CLI for its share. It verified by replay when it was made. Three small changes to computed output followed (the answer's weakest support, which model-name differences are noted, and symbols such as `<` counting when a quote is judged to cover its sentence), so that stored run no longer replayed under the code of that time, and no live run was made on the final code of that build. The validation rules and prompts did not change after it.

### Compared with asking one model

The same case was given once to the same Claude model alone, in a single `claude -p` call with tools off:

| | One call | Second tribunal run |
|---|---|---|
| Wall-clock time | 30 s | 327 s |
| Output tokens | 2,336 | about 34,600 |
| Reported cost | 0.17 USD | 2.69 USD, plus Codex |

The single reply named the same main weak premises and was far easier to read. It stated its judgments in one confident voice, without labels, quotes or standing objections.

**This is one synthetic case. It shows what the tribunal costs, not that its result is better.**

## Not tested at that time

- The Gemini adapter against the real CLI
- The HTTP adapters against real APIs
- Registration in Claude Code or Codex; only the syntax of the commands was checked
- Any real personal case
- Whether the tool improves decisions or finds more than one model does
