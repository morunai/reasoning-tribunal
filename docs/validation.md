# Validation record

What was run for version 0.2.0, and what was not. This is the only page with figures from live runs.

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

Done with the offline mock while writing this documentation:

- The commands in the README, with a temporary store, except those that register the server, clone the repository or need a real model. `uv sync` was only simulated with `--dry-run`, and the development setup was already in place.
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

**Fourth run, on the rules after the fourth round of fixes:** the same case and participants. 8 calls, all accepted on the first attempt, 289 s wall clock, about 29,700 output tokens and about 140,000 input tokens including cache reads and writes, 2.36 USD reported by the Claude CLI for its share. It verified by replay when it was made. Three small changes to computed output followed (the answer's weakest support, which model-name differences are noted, and symbols such as `<` counting when a quote is judged to cover its sentence), so that stored run no longer replays under the current code, and no live run has been made on the final code. The validation rules and prompts did not change after it.

### Compared with asking one model

The same case was given once to the same Claude model alone, in a single `claude -p` call with tools off:

| | One call | Second tribunal run |
|---|---|---|
| Wall-clock time | 30 s | 327 s |
| Output tokens | 2,336 | about 34,600 |
| Reported cost | 0.17 USD | 2.69 USD, plus Codex |

The single reply named the same main weak premises and was far easier to read. It stated its judgments in one confident voice, without labels, quotes or standing objections.

**This is one synthetic case. It shows what the tribunal costs, not that its result is better.**

## Not tested

- The Gemini adapter against the real CLI
- The HTTP adapters against real APIs
- Registration in Claude Code or Codex; only the syntax of the commands was checked
- Any real personal case
- Whether the tool improves decisions or finds more than one model does
