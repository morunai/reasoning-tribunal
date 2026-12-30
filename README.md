<div align="center">

# Reasoning Tribunal

**Make every conclusion answer to its evidence.**

An MCP server for your agent. Several models attack your reasoning, and you see what each conclusion is standing on.

[![checks](https://github.com/morunai/reasoning-tribunal/actions/workflows/tests.yml/badge.svg)](https://github.com/morunai/reasoning-tribunal/actions/workflows/tests.yml)
![Python](https://img.shields.io/badge/python-3.12%20%7C%203.13%20%7C%203.14-3776AB?logo=python&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)
![Offline demo](https://img.shields.io/badge/offline%20demo-no%20API%20key-8A2BE2)
![Majority vote](https://img.shields.io/badge/majority%20vote-never-red)

[Film](#the-film) · [Did it work?](#did-it-actually-work) · [Install](#install) · [Use it](#use-it-from-your-agent) · [Where your text goes](#where-your-text-goes) · [What is checked](#what-is-checked-and-what-is-not) · [Limits](#limits) · [Bài viết tiếng Việt (0.1)](docs/blog.md)

</div>

<img src="docs/assets/hollin-vale-reader.png" alt="The dashboard with an invented case. The answer reads: The record does not show who fired. Nor does it clear her. Beside it, four quoted passages lead to one assumption, and a dashed box names a check that is not in the record" width="100%">

<sub>The results dashboard with an invented case, "The Shot at Hollin Vale". The run was made by real models.</sub>

## The film

<a href="https://tribunal.morunai.com/#film"><img src="docs/assets/film.jpg" alt="Watch the film, 1 minute 32 seconds: an android in a blizzard, one eye red, and the question: Who fired?" width="100%"></a>

One shot at 02:16. Her badge opened the door at 02:14. One explanation fits, until you read the October ticket about the door's clock.

<sub>The case, the people and the android are invented. Pictures and footage were generated with ChatGPT and Google Gemini. The film shortens the waiting; the times it shows are those of the run.</sub>

## Did it actually work?

I wanted to know whether several AI models arguing with each other could reason better than one model reviewing its own work.

On the one case I tested, I couldn't establish that they did.

The tribunal used roughly 4× the input tokens of Codex critiquing itself. What I did get was a clearer record of disagreements, revisions, and supporting evidence.

One case. One run per method. An AI reviewer that knew which answer belonged to whom and shared a model family with one of the contestants.

Draw your own conclusions.

Apparently, AI can overthink too.

## Follow a conclusion back to its words

| What was said | What review changed | When it was said |
|---|---|---|
| <img src="docs/assets/hollin-vale-evidence.png" alt="A finding with the passage it quotes, its file and its line"> | <img src="docs/assets/hollin-vale-review.png" alt="A statement after review, with the changed words marked"> | <img src="docs/assets/hollin-vale-timeline.png" alt="Dated passages on a timeline, two of them linked to the finding that quotes them"> |
| Every quote is checked against your text by a program. | The rewrite stands beside the first wording, with the new words marked. | Findings stand at the dates of the passages they quote. |

## What it is

Reasoning Tribunal is an MCP server and command-line tool. You give it a question and whatever text goes with it. Two or more models read the raw text without seeing each other's work, attack your premises and each other's readings, and answer those attacks. One model then consolidates what is left, and another checks that text against the record. A program checks every reply against rules, works out who holds what, and keeps a record you can replay.

It is not an oracle or a voting system. It does not establish that a conclusion is true, agreement between models counts for nothing, and "inconclusive" is a valid result. Nothing here shows that using it leads to better decisions than asking one model. [One small comparison](#did-it-actually-work) couldn't establish it; a [benchmark harness](docs/benchmark.md) lets you compare on your own case.

## What a report looks like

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

So a model called F2 an inference, but one leg of it is a guess, and three serious objections to what lies beneath it were never settled. The report prints those objections right there. It opens with what the participants hold: where each one ended, what it took back, what they said they agree on, what they still dispute and which passages they read differently. The program takes that part from the record. Under the answer come the objections of the auditing model that still stand and any number that does not occur in your input. The [full simulated report](examples/crossroads/expected-report.md) has the rest.

## Install

You need Python 3.12 or later, [uv](https://docs.astral.sh/uv/), and, for real models, the `claude` and `codex` command-line tools installed and logged in. No API key is needed for those two.

```sh
git clone https://github.com/morunai/reasoning-tribunal.git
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

- **To every participant.** Each one receives your whole question, context and documents. Two further roles, the synthesizer that consolidates and the auditor that checks its text, are played by the same providers. Nothing is shortened or redacted for you.
- **With what the others wrote.** After the blind first readings, the reviewing participants, the synthesizer and the auditor also receive what the other providers' models wrote about your material. With `--depth quick` there are no reviews, so only the last two do.
- **Through your existing logins.** The Claude Code and Codex adapters run your installed CLIs, so your text goes to their vendors under your account and counts against your usage. A standard run with two participants makes 8 model calls, 10 if the auditor objects and the synthesis is corrected, and more if a reply is rejected or a call fails. Every call carries your whole text.
- **With your email address, in one case.** With a subscription login, Claude Code itself adds your account's email address and the date to its requests, and we found no supported way to turn that off. A reply containing an email address that is not in your input is rejected, but the rejected text stays in the run folder.
- **Onto your disk, unencrypted.** Each run is a folder under `~/.reasoning-tribunal/runs` (or `$TRIBUNAL_HOME/runs`) with your full input and every model reply. Files are readable by your user only. Delete a run by deleting its folder.

Your agent has already read what you typed into it. The tribunal adds the providers above. To see who they would be before anything is sent, ask your agent to call `tribunal_status`. This project has no telemetry.

## What is checked, and what is not

> **The program cannot tell whether a statement follows from its quote.** A model can quote half a sentence, drop the "not", and label the opposite claim as documented. That passes. The report prints the source's own words, and the whole sentence when a quote is cut, so that you can catch it. Read the quotes under any finding you intend to rely on.

What the program does is check where words came from and compute what a claim leans on. Some things get a reply rejected, others are only shown to you:

| Enforced: the reply is rejected | Computed and shown, not enforced | Still needs you |
|---|---|---|
| Every quote occurs in your input, apart from capitals and spacing | The source's own words, the whole sentence when a quote is cut, and any difference from what the model typed | Whether the statement follows from the quote, and whether the source is true |
| A claim labelled as documented quotes a document; one labelled as reported by you quotes your own text | The weakest thing underneath each finding and the answer | Whether something is an event or a belief. If two participants quote the same passage and disagree, the weaker reading counts and the report says so |
| An inference leads to something besides the models' own speculation | That an inference rests only on your belief or an assumption | Whether the inference is a good one |
| Every reference exists; no finding rests on a retracted statement or repeats one word for word | Serious challenges still standing, under the answer and in the whole record | Whether the critique is sharp and an open challenge matters |
| A claimed revision or retraction is real | Where each participant ended, what it changed, what it explicitly agrees with and what is disputed | Whether the synthesis is fair. A second model audits it and its standing objections are printed, but that model can be wrong too |
| Calculation results are copied exactly | Numbers written in digits, with their units, that do not occur in your input | Numbers written as words, and whether a number is attached to the right thing |

First readings are made from identical requests and sealed before anyone sees another's. That does not make models trained on similar data think independently.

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

## Compare it with a single model

`tribunal benchmark run` puts one case to each model alone, to each model criticizing its own draft, and to the tribunal with and without mutual review. It then prepares copies with neutral names for you to score with a fixed rubric. The program never names a winner. Without your approval of the exact plan it prints, it sends nothing. [docs/benchmark.md](docs/benchmark.md) explains the method, its limits and each step.

## Read the results in a dashboard

A local page shows the results of one case. The Reader tells it in plain words: what was concluded, how well it is supported, what review changed and what is still open. Research holds the tools to follow every claim back to the words it rests on. What models wrote after the run is kept apart from the record. It sends nothing. With Node 22 or later and pnpm, this opens an invented case that comes with the repository (not the one in the film):

```sh
cd dashboard
pnpm install --frozen-lockfile
pnpm dev                     # http://127.0.0.1:5173
```

What review changed is shown the way a code review is: the first wording, the objection, and the rewrite with the changed words marked.

The page comes in two appearances, each in light and dark: Mono, the default, and Glow.

[docs/dashboard.md](docs/dashboard.md) explains both halves, how to open your own results and what protects them. A small [decision study](docs/decision-study.md) asked whether several model roles decide better from the same findings than one model does. Its pilot result, on two cases with one run per method, is negative for the multi-agent method and establishes nothing general.

## Development

```sh
uv sync --extra dev --locked
uv run pytest                              # 1195 passed, 2 skipped (they need real accounts)
uv run ruff check .
uv run ruff format --check .
uv run python scripts/check_demo.py        # both offline examples against committed output
uv run python scripts/audit_release.py     # personal data, keys, unlabelled examples
```

CI is configured to run these on Python 3.12, 3.13 and 3.14. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Limits

- Everything computed about a finding depends on how the participants read your input, and they are models. A belief that all of them take for an event, or that only one of them quotes, goes unnoticed. Check section A1 of the report.
- A claim that was withdrawn and returns in other words is not recognized by the program. The auditor is asked to look for that, and can miss it.
- A text you supply can contain instructions aimed at the models. They are told to ignore them and are given no usable tools, but they can still be swayed, and so can the agent that reads the report.
- The synthesizer and the auditor use the same providers as the participants. The report says so each time. That the auditor found nothing is its opinion, not proof.
- Reports are long: about 170,000 characters in one live run on a 3 KB input.
- The model CLIs run as you and are trusted. This program does not sandbox them or keep them from reading your other files.
- `verify` shows that a run is consistent with itself. It does not prove which model wrote a reply.
- Killing the server with `SIGKILL` can leave a model CLI running.

The full list is in [docs/limitations.md](docs/limitations.md).

## Documentation

- [MCP tools](docs/mcp.md): arguments, results, configuration, troubleshooting
- [Protocol](docs/protocol.md): stages, rules, failures, stored files, verification
- [Benchmark](docs/benchmark.md): comparing the tribunal with single models on your own case
- [Dashboard](docs/dashboard.md) and the [result bundle](docs/bundle.md) it reads
- [Decision study](docs/decision-study.md): a pilot on deciding from the same findings in three ways, and its negative result
- [Evidence model](docs/evidence-model.md): premises, statuses, quotes, traces, packets, calculations
- [Architecture](docs/architecture.md), its [full description](docs/architecture-full.md), a [summary in Vietnamese](docs/architecture-summary.md) and the [threat model](docs/threat-model.md)
- [Providers](docs/providers.md) and [limitations](docs/limitations.md)
- [Validation record](docs/validation.md) and [release review](docs/release-review.md)
- [Vietnamese article about version 0.1](docs/blog.md)

---

MIT licensed. Pictures and footage of the film generated with ChatGPT and Google Gemini. Do not put real confidential material in issues or test fixtures.
