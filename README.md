<div align="center">

<img src="docs/assets/hero.jpg" alt="Three robot judges hold up different answers A, B and C while an engineer scratches their head" width="100%">

# ⚖️ Reasoning Tribunal

**Evidence integrity over model agreement.**

*Three frontier models. Three different answers. All equally convincing.*<br>
*This tool doesn't pick a winner. It shows you what each answer is standing on.*

[![checks](https://github.com/tuantyler21/reasoning-tribunal/actions/workflows/tests.yml/badge.svg)](https://github.com/tuantyler21/reasoning-tribunal/actions/workflows/tests.yml)
![Python](https://img.shields.io/badge/python-3.12%20%7C%203.13%20%7C%203.14-3776AB?logo=python&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)
![Offline demo](https://img.shields.io/badge/offline%20demo-no%20API%20key-8A2BE2)
![Majority vote](https://img.shields.io/badge/majority%20vote-never-red)

[Quick start](#-quick-start) · [What it catches](#-what-it-catches) · [How it works](#-how-it-works) · [Verify](#-tamper-with-it-we-tried) · [Limits](#-what-it-does-not-do) · [Bài viết tiếng Việt](docs/blog.md)

</div>

---

Reasoning Tribunal is a small, local-first Python tool for **auditable, evidence-grounded decision review with multiple LLMs**. It preserves source bytes, checks explicit arithmetic, keeps initial assessors isolated from each other, then runs adversarial review and synthesis. It never selects an answer by majority vote, and **an inconclusive result is a valid result**.

It is a research and engineering tool, not an authority that proves decisions correct. The bundled queue-migration case is **entirely synthetic**: every number, organization and finding is invented, and offline outputs are fixed fixtures, not genuine model assessments.

## 🚀 Quick start

Requires Python 3.12+ and [uv](https://docs.astral.sh/uv/). No API keys, accounts, external services or vector database.

```sh
git clone https://github.com/tuantyler21/reasoning-tribunal.git
cd reasoning-tribunal
uv sync --extra dev --locked

uv run tribunal validate examples/queue-migration
uv run tribunal run examples/queue-migration          # prints a run ID
uv run tribunal verify run-<id>                       # replay without calling any model
uv run tribunal report run-<id>                       # Markdown report (add --as-json)
```

```console
$ uv run tribunal validate examples/queue-migration
{"status": "valid", "synthetic": true, "evidence_count": 16, "calculation_count": 20}
```

Artifacts land in `.tribunal/runs/<run-id>/` (override with `--runs PATH`): frozen inputs, normalized evidence, computed results, every role's request, raw responses, validated outputs, phase events, Markdown/JSON reports and a hash manifest. Failed runs are kept and can never be shown as a successful report. Nothing is retried, resumed or overwritten.

## 🔍 What it catches

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/assets/assumption-promoted.jpg" alt="An estimate on a sticky note is passed between robots until it receives a medal like a fact">

</td>
<td width="50%" valign="top">

**Assumptions that quietly become facts.** Every item in a packet declares its kind: `source_fact`, `supplied_claim`, `assumption`, `unknown`, `preference` or `constraint`. A `source_fact` needs a locator (file, lines, exact excerpt), and **its numeric value must literally appear in that excerpt**. A quote saying `900 USD` cannot back a value of `9000`.

An assessment that leans on an assumption, directly or through a calculation it cites, **must declare it** in `assumption_ids`, or the run fails.

</td>
</tr>
</table>

<img src="docs/assets/source-fact-mismatch.jpg" alt="Terminal: diff changes 900 to 9000, tribunal validate fails with Source-fact value for E_legacy_host not found in its excerpts" width="100%">

**Arithmetic done by code, not by vibes.** Calculations are declared as data and evaluated with `Decimal` (28 significant digits) and dimensional units: no `eval`, no implicit currency conversion. Adding `USD` to `hour` fails. Adding a subtotal to a component it already contains fails (opt-in `additive: true`). Structured numeric claims from models must match the computed values exactly.

Because the arithmetic is deterministic, sensitivity is just "edit one assumption and run again". In the synthetic example, managed queue looks 1,800 USD cheaper in year one, which is exactly **24 engineering hours** of migration estimate:

<img src="docs/assets/migration-sensitivity.jpg" alt="Chart: managed-queue first-year cost rises with migration hours and crosses the legacy 27,000 USD line at 184 hours" width="100%">

## 🧭 How it works

<img src="docs/assets/one-way-phases.jpg" alt="One-way pipeline: two isolated assessors seal envelopes, a critic inspects them, a synthesizer weighs them with an empty verdict card" width="100%">

```mermaid
flowchart LR
    I[Explicit packet + sources] --> V[Validate schema, locators, lineage]
    V --> F[Snapshot bytes + SHA-256]
    F --> C[Deterministic arithmetic + units]
    C --> B[Context admission: whole request]
    B --> A1[Assessor 1]
    B --> A2[Assessor 2]
    A1 --> S[All initial outputs validated + sealed]
    A2 --> S
    S --> R[Adversarial review]
    R --> Y[Fallible synthesis: choice or null]
    Y --> O[Markdown, JSON + hash manifest]
```

- **Same request, byte for byte.** Every assessor gets identical system and user content, with no peer reports, chat session, tools or conversation IDs. Review is built only after **every** initial output is sealed. This is request isolation enforced in the application, **not** statistical independence or provider-side isolation.
- **No voting.** The synthesizer compares assessments and review findings, preserves dissent, and may return `null`.
- **No hidden chain-of-thought requested.** Reports carry concise justifications, evidence IDs, declared assumptions, uncertainties, counterarguments and reversal conditions.
- **Full packet instead of RAG.** Small cases send complete sources, so there is no retrieval-selection question to audit. Oversized input is rejected, never truncated or summarized.

## 🕵️ Tamper with it (we tried)

<table>
<tr>
<td width="45%" valign="top">

<img src="docs/assets/integrity-not-authenticity.jpg" alt="A perfectly stamped dossier approved by a robot while a masked forger who rewrote it smiles">

</td>
<td width="55%" valign="top">

`tribunal verify` never calls a model. It checks the hash inventory, reloads frozen inputs, recomputes arithmetic, rebuilds every request, re-parses raw responses, checks phase order and re-renders the report.

Editing one file is caught. Editing a sealed result and re-hashing the manifest is still caught. Rewriting the **entire** run coherently passes, and the output says so honestly: `authenticity_proven: false`.

**Integrity is not authenticity.** For that you need hashes stored elsewhere or signatures.

</td>
</tr>
</table>

<img src="docs/assets/tamper-verify.jpg" alt="Terminal: three verify runs return hash mismatch, sealed assessment mismatch, then verified with authenticity_proven false" width="100%">

## 🌐 Live providers (explicit opt-in)

Configure two or more assessors, a reviewer and a synthesizer in JSON or YAML (see [provider setup](docs/providers.md)), export credentials as environment variables, then:

```sh
tribunal validate examples/queue-migration --config providers.json
tribunal run examples/queue-migration --config providers.json --online
```

Without `--online`, remote providers are rejected; mock/live mixtures are rejected too. Online runs send the selected evidence and later reports to every configured endpoint: local-first does not mean local inference. Adapters cover OpenAI-compatible Chat Completions (JSON mode) and Anthropic-compatible Messages, with timeouts, response limits, no redirects, no proxy inheritance and sanitized errors. **No paid live-model test is claimed.**

## 🚧 What it does not do

| Checked mechanically ✅ | Still needs a human 🧠 |
|---|---|
| Source bytes, hashes, exact excerpts on declared lines | Whether the source is true or fairly selected |
| A `source_fact` value appears in its excerpt | Whether a paraphrase is entailed by the quote |
| Units, arithmetic, some double counting | Whether 160 hours is a sane estimate |
| Identical initial requests, phase barrier | Whether models actually reason independently |
| Declared assumptions, exact structured numeric claims | Numbers and causal claims hidden in prose |
| Internal consistency of a run (`verify`) | Authenticity against someone who can rewrite the whole run |
| — | Whether the critique is sharp and the synthesis fair |
| — | Whether to accept the recommendation |

More known sharp edges: exact numeric matching means a model that rounds `10.43…` to `10.43` fails the run; context admission is a byte heuristic, not a tokenizer; `verify` replays with the installed code, so runs from an earlier version can fail replay. See [limitations](docs/limitations.md).

## 📚 Docs

| | |
|---|---|
| 🏗️ [Architecture and reproducibility](docs/architecture.md) | 📐 [Evidence model and arithmetic](docs/evidence-model.md) |
| 🛡️ [Threat model](docs/threat-model.md) | 🚧 [Limitations](docs/limitations.md) |
| 🔌 [Provider setup](docs/providers.md) | 🧪 [Release audit and test evidence](docs/release-review.md) |
| 🇻🇳 [Bài viết kỹ thuật tiếng Việt](docs/blog.md) | 🧾 [Synthetic example](examples/queue-migration/README.md) |

## 🧪 Development

```sh
uv run pytest                        # 84 tests
uv run ruff check . && uv run ruff format --check .
uv run python scripts/check_demo.py  # full offline demo vs committed expectations
uv run python scripts/audit_release.py
```

CI runs all of the above on Python 3.12, 3.13 and 3.14. Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md). Examples must be invented and explicitly synthetic.

---

<div align="center">

MIT licensed · No telemetry, account discovery or automatic publishing · Illustrations generated with ChatGPT

<sub>Review your inputs before opting into remote inference. Do not put real confidential data in issues or fixtures.</sub>

</div>
