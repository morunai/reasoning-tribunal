# Validation record

What was run for version 0.2.0, and what was not. This is the only page with figures from live runs.

## Automated checks

Run on macOS with Python 3.12.13. None of these calls a real model.

| Check | Result |
|---|---|
| `uv run pytest` | 625 passed, 2 skipped |
| `uv run ruff check .` and `uv run ruff format --check .` | passed |
| `uv run python scripts/check_demo.py` | both examples verified and equal to the committed output |
| `uv run python scripts/audit_release.py` | passed |

The two skipped tests call the real `claude` and `codex` CLIs with your accounts. They run only with `TRIBUNAL_LIVE=1`.

The tests cover the validation rules, including regressions for the problems found in [review](release-review.md), as well as replay and tampering, cancellation and shutdown, the MCP server over stdio, the command line, the CLI adapters against fake CLIs, and the HTTP adapters against fake transports and local servers.

Not run for this version: Python 3.13 and 3.14, Linux, Windows, the hosted CI, and building and installing the package.

## Manual checks

Done with the offline mock while writing this documentation:

- The commands in the README, with a temporary store, except those that register the server, clone the repository or need a real model. `uv sync` was only simulated with `--dry-run`, and the development setup was already in place.
- The MCP server through the SDK client: all five tools, a complete run, and refusals.
- Tampering: an edited report, and an edited first reading with its hash updated, are both refused.
- A participant that fails is dropped and named in the report; with fewer than two left the run fails without a report.

## Live runs

The Claude Code (2.1.358) and Codex (0.177.4) adapters were tested with small synthetic prompts.

**First full run.** The invented case in [`examples/crossroads`](../examples/crossroads/README.md), with `claude` and `codex`:

| | |
|---|---|
| Claude model | claude-fable-5-2, as reported |
| Codex model | gpt-6.3-astra, as configured. Codex does not report which model answered |
| Model calls | 8, all accepted at the first attempt |
| Wall-clock time | 287 s |
| Output tokens | about 28,500 |
| Verification by replay | passed |

This run was made **before** the validation rules were tightened. It shows that the pieces work together, not how often models satisfy the current rules.

**Second full run, on the tightened rules.** _Pending. To be filled in by the maintainer: models, calls and attempts, rejected replies, wall-clock time, output tokens, verification._

One or two runs on one invented case say nothing about the quality of the reasoning.

## Not tested

- The Gemini adapter against the real CLI
- The HTTP adapters against real APIs
- Registration in Claude Code or Codex; only the syntax of the commands was checked
- Any real personal case
- Whether the tool improves decisions
