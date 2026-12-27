<div align="center">

<img src="docs/assets/hero.jpg" alt="Three robot judges hold up different answers A, B and C while an engineer scratches their head" width="100%">

# Reasoning Tribunal

**Several models attack your reasoning, and you see what each conclusion is standing on.**

[![checks](https://github.com/tuantyler21/reasoning-tribunal/actions/workflows/tests.yml/badge.svg)](https://github.com/tuantyler21/reasoning-tribunal/actions/workflows/tests.yml)
![Python](https://img.shields.io/badge/python-3.12%20%7C%203.13%20%7C%203.14-3776AB?logo=python&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)
![Offline demo](https://img.shields.io/badge/offline%20demo-no%20API%20key-8A2BE2)
![Majority vote](https://img.shields.io/badge/majority%20vote-never-red)

[Install](#install) · [Use it](#use-it-from-your-agent) · [Where your text goes](#where-your-text-goes) · [What is checked](#what-is-checked-and-what-is-not) · [Limits](#limits) · [Bài viết tiếng Việt (0.1)](docs/blog.md)

</div>

---

Reasoning Tribunal is an MCP server and command-line tool. You give it a question and whatever text goes with it. Two or more models read it without seeing each other's work, attack your premises and each other's readings, and answer those attacks. One model then consolidates what is left, and a program checks every reply against rules and keeps a record you can replay.

It is not an oracle or a voting system. It does not establish that a conclusion is true, agreement between models counts for nothing, and "inconclusive" is a valid result. Nothing here shows that using it leads to better decisions; that has not been measured.

## What it looks like

In Claude Code, Codex or another MCP-capable agent, you write something like:

> Use Reasoning Tribunal with Claude and Codex on this. I'm about to turn down a job in another city because I already know my partner will leave me if I go. Challenge my premises and tell me what I'm assuming. The offer letter is in `offer-letter.md`.

Your agent passes your words and the letter to the tribunal, waits, and relays a report. You do not prepare or structure anything. Each finding in the report carries a label assigned by a model and, next to it, the weakest thing it rests on, which the program works out.

This excerpt is from the [offline example](examples/crossroads/README.md). **It is simulated:** the participants are scripts, so it shows the form of a report and says nothing about the question.

> **F2**
>
> SIMULATED: what the scripted readings inferred.
>
> - Label (by a model): **inference** | Weakest thing underneath (computed): **speculation (mock_b.S2)**
> - Contested. Dissent, in the synthesizer's words: SIMULATED: a scripted challenge to this still stands.
> - Standing serious challenges anywhere underneath: 3 (mock_a.X1, mock_b.X1, mock_b.r1.X1)

So a model called F2 an inference, but one leg of it is a guess, and three serious objections to what lies beneath it were never settled. Under the answer, the report also shows where each participant ended, the serious challenges still standing in the whole record, and any number that does not occur in your input. The [full simulated report](examples/crossroads/expected-report.md) has the rest.

## Install

You need Python 3.12 or later, [uv](https://docs.astral.sh/uv/), and, for real models, the `claude` and `codex` command-line tools installed and logged in. No API key is needed for those two.

```sh
git clone https://github.com/tuantyler21/reasoning-tribunal.git
cd reasoning-tribunal
uv sync
uv run tribunal providers    # which model CLIs were found; sends nothing
```

Try it offline first. The answers are scripted, and nothing leaves your machine:

```sh
uv run tribunal ask "Should we adopt event sourcing for the billing ledger?" \
  --context "The team has never run an event store." \
  --participants mock
```

## Register it with your agent

Replace the path with your clone. `--providers` is the list of providers this server may ever send text to.

Claude Code:

```sh
claude mcp add --scope user reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
```

Codex:

```sh
codex mcp add reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
```

The syntax of both commands was checked against the installed CLIs' help. The registration itself has not been exercised; the server has been, through the MCP SDK's own client.

## Use it from your agent

Ask in plain language, in any domain:

- "Use Reasoning Tribunal to attack the premises of this plan."
- "Have the tribunal test my hypothesis that the outage was caused by the deploy. The logs are in `incident.txt`."
- "Get a deep tribunal review of this architecture document, with Claude and Codex."

If you name no participants, every allowed and installed CLI takes part; two are needed. A run takes minutes and continues in the background. Keep the agent session open: closing it stops the server and cancels its runs.

| Tool | What it does |
|---|---|
| `tribunal_run` | Starts a run. Only `question` is required |
| `tribunal_status` | Progress of a run; without a run ID, the available providers and recent runs |
| `tribunal_result` | Verifies the stored run, then returns the report |
| `tribunal_verify` | Replays a stored run without calling a model |
| `tribunal_cancel` | Stops a run; what was already sent cannot be recalled |

Arguments, polling and troubleshooting are in [docs/mcp.md](docs/mcp.md).

## Use it from the command line

`ask` refuses to send text to a real provider unless you add `--allow-remote`. This command calls real models:

```sh
uv run tribunal ask "Is our plan to split the monolith sound?" \
  --context-file notes.md --doc design.md \
  --participants claude,codex --allow-remote
```

It prints the run ID, whether the stored run verifies, and what is missing if part of the examination failed (`degraded`, `lost`). Then:

```sh
uv run tribunal report run-<id>
uv run tribunal verify run-<id>
uv run tribunal status            # recent runs
```

`--depth quick` skips the review round, `standard` has one, `deep` has two.

## Where your text goes

- **To every participant.** Each one receives your whole question, context and documents. Two further roles, the clerk that reads the input first and the synthesizer that consolidates, are played by the same providers. Nothing is shortened or redacted for you.
- **Through your existing logins.** The Claude Code and Codex adapters run your installed CLIs, so your text goes to their vendors under your account and counts against your usage. A standard run with two participants makes 8 model calls, more if a reply has to be retried or corrected (up to two corrections each).
- **With your email address, in one case.** With a subscription login, Claude Code itself adds your account's email address and the date to its requests, and we found no supported way to turn that off. A reply containing an email address that is not in your input is rejected, but the rejected text stays in the run folder.
- **Onto your disk, unencrypted.** Each run is a folder under `~/.reasoning-tribunal/runs` (or `$TRIBUNAL_HOME/runs`) with your full input and every model reply. Files are readable by your user only. Delete a run by deleting its folder.

Your agent has already read what you typed into it. The tribunal adds the providers above. To see who they would be before anything is sent, ask your agent to call `tribunal_status`. This project has no telemetry.

## What is checked, and what is not

> **The program cannot tell whether a statement follows from its quote.** A model can quote half a sentence, drop the "not", and label the opposite claim as documented. That passes. The report prints the source's own words, and the whole sentence when a quote is cut, so that you can catch it. Read the quotes under any finding you intend to rely on.

What the program does is check where words came from and compute what a claim leans on. Some things get a reply rejected, others are only shown to you:

| Enforced: the reply is rejected | Computed and shown, not enforced | Still needs you |
|---|---|---|
| Every quote occurs in your input, apart from capitals and spacing | The source's own words, the whole sentence when a quote is cut, and any difference from what the model typed | Whether the statement follows from the quote, and whether the source is true |
| A claim labelled as documented quotes a document; one labelled as reported by you quotes your own text | The weakest thing underneath each finding and the answer | Whether the clerk was right to call something an event rather than a belief |
| An inference leads to something besides the models' own speculation | That an inference rests only on your belief or an assumption | Whether the inference is a good one |
| Every reference exists; no finding rests on a retracted statement | Serious challenges still standing, under the answer and in the whole record | Whether the critique is sharp and an open challenge matters |
| A claimed revision or retraction is real | Where each participant ended and what it changed | Whether the synthesis is fair. It can claim that "the majority agreed" |
| Calculation results are copied exactly | Numbers written in digits, with their units, that do not occur in your input | Numbers written as words, and whether a number is attached to the right thing |

First readings are made from identical requests and sealed before anyone sees another's. That does not make models trained on similar data think independently.

<img src="docs/assets/assumption-promoted.jpg" alt="An estimate on a sticky note is passed between three robots until the last one pins a medal on it" width="100%">

*What the rules are for: a guess that gets firmer each time a model repeats it.*

The exact rules are in [docs/protocol.md](docs/protocol.md).

## Participants, and what was tested

| Name | What it runs | Tested against the real thing? |
|---|---|---|
| `claude` | Your installed Claude Code CLI | Yes, 2.1.358, with synthetic input |
| `codex` | Your installed Codex CLI | Yes, 0.177.4, with synthetic input. Codex does not report which model answered |
| `gemini` | Your installed Gemini CLI | **No.** Written from its documentation and tested only against a fake |
| `openai:<model>`, `anthropic:<model>` | HTTP APIs, with your key | **No.** Tested only against fake transports and local test servers |
| `mock` | A script on your machine | Not a model; for demonstrations and tests |

Add a model with a colon (`claude:opus`). Name a provider twice to have it take part twice. What has been run live, and what came of it, is in [docs/validation.md](docs/validation.md); setup and isolation are in [docs/providers.md](docs/providers.md).

## Evidence packets and calculations (optional)

Version 0.1 needed a hand-written evidence packet. Packets still work, for when you want to classify the evidence yourself or have arithmetic done by code:

```sh
uv run tribunal validate examples/queue-migration
uv run tribunal run examples/queue-migration          # offline by default
```

Calculations are declared as data and evaluated with decimal arithmetic and units; adding `USD` to `hour` fails. The models receive the results, and a calculation is reported as no firmer than its weakest input. The format is in [docs/evidence-model.md](docs/evidence-model.md).

## Development

```sh
uv sync --extra dev --locked
uv run pytest                              # 866 passed, 2 skipped (they need real accounts)
uv run ruff check .
uv run ruff format --check .
uv run python scripts/check_demo.py        # both offline examples against committed output
uv run python scripts/audit_release.py     # personal data, keys, unlabelled examples
```

CI is configured to run these on Python 3.12, 3.13 and 3.14. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Limits

- Everything computed about a finding depends on the clerk's reading of your input, and the clerk is a model. Check section A1 of the report.
- A text you supply can contain instructions aimed at the models. They are told to ignore them and are given no usable tools, but they can still be swayed, and so can the agent that reads the report.
- The clerk and the synthesizer use the same providers as the participants. The report says so each time.
- The model CLIs run as you and are trusted. This program does not sandbox them or keep them from reading your other files.
- `verify` shows that a run is consistent with itself. It does not prove which model wrote a reply.
- Killing the server with `SIGKILL` can leave a model CLI running.

The full list is in [docs/limitations.md](docs/limitations.md).

## Documentation

- [MCP tools](docs/mcp.md): arguments, results, configuration, troubleshooting
- [Protocol](docs/protocol.md): stages, rules, failures, stored files, verification
- [Evidence model](docs/evidence-model.md): ledger, statuses, quotes, traces, packets, calculations
- [Architecture](docs/architecture.md) and [threat model](docs/threat-model.md)
- [Providers](docs/providers.md) and [limitations](docs/limitations.md)
- [Validation record](docs/validation.md) and [release review](docs/release-review.md)
- [Vietnamese article about version 0.1](docs/blog.md)

---

MIT licensed. Illustrations generated with ChatGPT. Do not put real confidential material in issues or test fixtures.
