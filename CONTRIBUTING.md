# Contributing

Use Python 3.12+ and `uv sync --extra dev --locked`. Run `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run python scripts/check_demo.py` and `uv run python scripts/audit_release.py` before proposing changes.

Contributed examples, tests and expected reports must be independently invented and explicitly synthetic. Do not paste confidential inputs, logs, provider responses, API keys or identifiable case histories into issues. Keep generated runs ignored. Report vulnerabilities privately through the repository host's security reporting facility if one is enabled; otherwise arrange a private channel with the maintainer before disclosing sensitive details. No hosted disclosure address is configured by this scaffold.

Add tests for behavior changes. Preserve exact source snapshots and sealed reports; make a new run instead of editing old results. `scripts/check_demo.py --update` is only for intentional changes to the synthetic expected output. Explain changes to arithmetic, admission rules and model-facing prompts in the pull request.

Do not add provider SDKs, retrieval services or orchestration frameworks without demonstrating why the current stateless boundary cannot cover the use case. Never submit model agreement as an accuracy benchmark.
