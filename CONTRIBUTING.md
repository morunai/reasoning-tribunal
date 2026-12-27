# Contributing

You need Python 3.12 or later and [uv](https://docs.astral.sh/uv/). Before proposing a change, run:

```sh
uv sync --extra dev --locked
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run python scripts/check_demo.py
uv run python scripts/audit_release.py
```

None of these calls a model. Two tests are skipped unless `TRIBUNAL_LIVE=1` is set; they use your own `claude` and `codex` accounts.

- **Add tests for changed behaviour.** A way to get an unsupported claim past the rules is worth a regression test even without a fix.
- **Do not weaken a rule to make a model pass.** Explain changes to rules and prompts in the pull request. They also stop existing runs from replaying.
- **Keep the documentation in step.** The rules are described in [docs/protocol.md](docs/protocol.md). A test compares the rubric in [docs/benchmark.md](docs/benchmark.md) with the code.
- **Expected output.** `scripts/check_demo.py --update` rewrites the examples' expected files. Use it only after an intended change.
- **Invented material only.** Every example and fixture must be made up and say that it is synthetic. Do not paste run folders, provider replies, keys or anyone's story into issues.
- **Dependencies.** Do not add provider SDKs or agent frameworks without showing why the current interface is not enough.
- **Claims.** Agreement between models is not evidence of accuracy. Do not present it as a benchmark. Do not present the auditor's verdict as proof either.

Report vulnerabilities through the repository host's private reporting, if it is enabled. Otherwise ask the maintainer for a private channel before giving details.
