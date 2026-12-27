# Reasoning Tribunal 0.2: full architecture and project state

This document is written for a reader with no access to the repository or to the conversation in which the work was done. It describes what the project is, what was built in the 0.2 refactor, how every part works, what has been tested, and what is still wrong. Shorter topical pages exist next to it: [protocol.md](protocol.md), [evidence-model.md](evidence-model.md), [providers.md](providers.md), [mcp.md](mcp.md), [threat-model.md](threat-model.md), [limitations.md](limitations.md), [validation.md](validation.md) and [release-review.md](release-review.md). Where a page and the code disagree, the code is right.

## 1. What the project is

Reasoning Tribunal is a local Python tool that has several language models examine one question adversarially and leaves an auditable record of who said what and on what basis. It is not a majority vote and does not try to make the models agree.

A user in an MCP host (Claude Code, Codex, any MCP client) writes their situation in plain language and says something like "Use Reasoning Tribunal with Codex and Gemini. Challenge my premises." The host calls the tool with the user's raw text. The tool then:

1. freezes the input,
2. has one model list what the input contains (the ledger),
3. has every participant give a first reading without seeing the others,
4. seals those readings,
5. has every participant challenge everything on the record,
6. has each challenged participant defend, qualify, revise or retract,
7. has one model consolidate the record,
8. computes, without a model, what each conclusion rests on, and writes a report.

The guiding rule of the design is **strict internals, forgiving interface**: the user supplies prose, and every model reply must be schema-valid JSON that passes mechanical rules against the frozen input.

**What the mechanical rules can and cannot do.** They can show where words came from, which references exist, which objections were never settled, and that a stored run is internally consistent. They cannot show that a statement is true or that it follows from the text it quotes. The design therefore prints the evidence next to each claim for a human to check, and never presents its checks as proof of sound reasoning.

## 2. Where the project stands

Version 0.1 was a command-line tool that needed a hand-written "evidence packet" (claims, alternatives, calculations) and chose between listed alternatives. Version 0.2 is a rewrite of the engine around a general inquiry protocol, with an MCP server and adapters for locally installed model CLIs. Packets still work as one input format.

- All 0.2 changes are uncommitted in the working tree, by the owner's instruction that no AI may commit, push or publish.
- The implementation runs end to end with real models: four live runs with Claude Code and Codex on a synthetic case, each with all 8 model calls accepted at the first attempt.
- **It is not accepted against the full brief.** An independent acceptance tester (Codex, model gpt-6.3-astra) rejected it three times, each time with 3 of 10 requirements met, 6 partly met and 1 not met. The one not met is faithful, traceable synthesis. Section 14 lists what remains open.
- The benchmark on the owner's real personal material has not been run. The material was not supplied, and sending it to a provider needs the owner's explicit approval.

## 3. Technology

Python 3.12 or later, managed with uv. Pydantic v2 with strict models that forbid unknown keys. Typer for the command line. httpx for the HTTP providers. PyYAML for packets. The `mcp` Python SDK (FastMCP, stdio transport) for the server. pytest and ruff for tests and lint. There is no database, agent framework or background service: state is files in a run folder.

## 4. Layers and modules

```mermaid
flowchart TB
    H[Host agent] -->|MCP over stdio| M[mcp_server]
    U[User] --> C[cli]
    M --> J[jobs]
    C --> J
    J --> P[protocol]
    P --> PR[prompts]
    P --> V[validation]
    V --> Q[quoting]
    P --> R[registry]
    R --> A[cli_providers: claude, codex, gemini]
    R --> B[providers: HTTP APIs]
    R --> K[mock]
    P --> AR[artifacts: run folder]
    AR --> RS[result and report]
```

| Layer | Module (lines) | Responsibility |
|---|---|---|
| Interface | `mcp_server.py` (720) | Five MCP tools, summaries with caveats, provider allowlist fixed at server start |
| Interface | `cli.py` (297) | `ask`, `run`, `validate`, `verify`, `report`, `status`, `providers`, `mcp` |
| Orchestration | `jobs.py` (496) | Background runs, long-poll, cancellation, at most two runs at once, cleanup on shutdown |
| Protocol | `protocol.py` (1001) | The stages, live and replayed; `run_inquiry`, `verify_run`, `load_result`, `validate_case`, `read_status` |
| Contracts | `contracts.py` (448) | Shapes of the input, of every model reply, of settings, and the provider interface |
| Rules | `validation.py` (996) | The rules, the immutable record of who said what, challenge settlement, trace and floor |
| Rules | `quoting.py` (559) | Finding quotes and numbers in the frozen input; clipped and altered quotes |
| Rules | `prompts.py` (342) | The request for each role, a pure function of the record |
| Providers | `registry.py` (211) | Detects usable providers; turns names such as `codex:model` into participants |
| Providers | `cli_providers.py` (991) | Claude Code, Codex and Gemini CLIs as isolated subprocesses |
| Providers | `providers.py` (255) | OpenAI- and Anthropic-compatible HTTP APIs |
| Providers | `mock.py` (269) | A scripted offline participant that obeys every rule |
| Storage | `artifacts.py` (169), `status.py` (106) | Writing and hashing run folders; reading progress |
| Output | `result.py` (300), `report.py` (631) | Structured result and its escaped Markdown rendering |
| Packets | `packet.py` (171), `evidence.py` (182), `models.py` (126), `calculations.py` (122) | Reading 0.1-style packets into an inquiry; decimal arithmetic with units |

## 5. Data contracts

Every shape is a strict Pydantic model. Shapes that models fill in have no optional fields and no defaults: absence is written as `null` or `[]`, so "the model forgot" is distinguishable from "the model said none".

### Input

| Shape | Fields |
|---|---|
| `Case` | `question` (up to 20,000 characters), `context`, `documents` (up to 40), `mode`, optional `quantities`, `calculations`, a pre-made `ledger`, and a `synthetic` flag. Raw text is stored without stripping whitespace |
| `Document` | `name`, `text` |
| `Settings` | `participants` (2 to 6), `clerk`, `synthesizer`, `rounds` (0 to 3, default 1), `call_timeout_seconds` (600), `run_deadline_seconds` (3600), `max_repairs` (2), `transport_retries` (1), `parallel`, `input_byte_budget` (600,000) |
| `ParticipantSpec` | `id`, `provider`, `model`, `effort`, `base_url`, `api_key_env` |

`mode` is one of `auto`, `premise_attack`, `decision_review`, `hypothesis_test`, `causal_analysis`, `architecture_review`, `counterargument`, `open_inquiry`. It changes the emphasis of the prompts, not the rules.

### Vocabulary

**Status** of a statement or finding, chosen by the model that wrote it:

| Status | Meaning | Tier |
|---|---|---|
| `documented` | Quotes a supplied document | asserted |
| `user_reported` | Quotes the user's question or context | asserted |
| `inference` | Reasoned from cited material | asserted |
| `speculation` | Possible, without adequate support | hedged |
| `value_judgment` | Depends on what someone wants | hedged |
| `unresolved` | Cannot be settled from the input | hedged |

**Ledger kind**, chosen by the clerk for each passage of the input: `reported_event`, `stated_belief`, `implied_assumption`, `stated_value`, `constraint`, `open_question`, `document_statement`. "He went out to fix the gate" is an event; "he resents me" is a belief, however often it is quoted.

**Challenge severity**: `note`, `significant`, `critical`. The last two are called serious. **Issue types** include `unsupported_premise`, `hidden_assumption`, `mind_reading`, `confirmation_bias`, `motivated_reasoning`, `alternative_explanation`, `counterexample`, `causal_error`, `contradictory_evidence`, `missing_information`, `value_as_fact`, `scope_or_framing`, `status_inflation`, `arithmetic`, `other`.

### Model replies

| Role | Shape | Main fields |
|---|---|---|
| Clerk | `Ledger` | `restated_question`, `items` (id `C1`…, kind, text, quotes), `ambiguities` |
| First reading | `Assessment` | `statements` (id `S1`…, text, status, quotes, basis), `challenges` to the user's premises, `alternative_readings`, `answer` or `inconclusive_reason`, `change_conditions`, `confidence`, `numeric_claims` |
| Review | `Review` | `challenges` (id `X1`…, target, issue, severity, text, quotes), `shared_blind_spots`, `no_challenge_reason` |
| Rebuttal | `Rebuttal` | `replies` (challenge, action `defend`/`qualify`/`revise`/`retract`, text), `revised_statements`, `retracted`, `answer` or `inconclusive_reason` |
| Synthesis | `Synthesis` | `findings` (id `F1`…, text, status, quotes, `derived_from`, `contested`, `dissent`), `answer` or `inconclusive_reason`, `disagreements`, `open_questions`, `change_conditions`, `next_steps` |

An inconclusive outcome is a first-class result at every level: a participant or the synthesizer gives either an answer or a reason for having none, never both.

### Provider interface

```python
class Provider(Protocol):
    def complete(self, spec, request, *, deadline, cancel) -> Completion: ...
```

`Request` carries a role, a system prompt, one user message (JSON) and the JSON Schema of the reply. `Completion` carries the text, the model the provider says answered (if it says), usage and seconds. Failures are `ProviderError(kind, retryable)`.

## 6. The protocol

| Stage | Who | What is produced |
|---|---|---|
| Freeze | program | Input stored byte for byte; calculations evaluated |
| Ledger | clerk, 1 call | The ledger. Skipped when the case brings its own, as packets do |
| Assess | every participant, in parallel | A blind first reading |
| Seal | program | First readings stored and hashed. At least two are required |
| Review | every participant | Challenges to anything on the record |
| Rebut | every challenged participant | A reply to each serious challenge, revisions, retractions, the answer as it now stands |
| Synthesize | synthesizer, 1 call | Findings, an answer or a reason for none, disagreements, open questions, next steps |
| Close | program | Trace, result, report, hash manifest |

Review and rebuttal repeat per round. With `p` participants and `r` rounds a run makes at most `2 + p + 2pr` calls before retries: 8 for two participants and one round. Calls are numbered in participant order, not arrival order, so a run can be replayed.

### What each role sees

A request is a system prompt, one JSON message and a reply schema. It carries no conversation history and no file paths.

| Role | Receives |
|---|---|
| Clerk | Question, context, documents |
| First reading | The same, plus ledger and calculation results. Byte for byte identical for everyone; names no participant |
| Review | The same, plus every first reading in its current state and earlier challenges with their outcome |
| Rebuttal | The same, plus who you are and the challenges aimed at you |
| Synthesis | The same as review, plus lists the program computed: which references are retracted, disputed, or able to support an inference |

No request that shows one reading to somebody else is built before all first readings are sealed. This isolates requests inside the application; it does not make the models statistically independent.

By default the first participant's provider also acts as synthesizer and the second's as clerk. The report states this overlap.

## 7. Rules enforced on replies

A reply that breaks a rule is rejected. The same participant is shown the rule it broke and asked again, at most twice. Every attempt is kept on disk.

| Rule | What it requires |
|---|---|
| Shape | One JSON object, every key present, no unknown or duplicate keys, answer or reason but not both. No email address that is absent from the input |
| V1 quotes | Every quote occurs in the frozen input. `documented` needs a quote from a document, `user_reported` one from the user's text. Clerk items must quote the right kind of source |
| V2 numbers | Never a reason to reject. Numbers written in digits that do not occur in the input are computed and printed next to the text |
| V3 references | Every reference resolves to something already on the record. In first readings and rebuttals, a participant may cite only the ledger, calculations, the framing and its own statements |
| V4 inferences | An `inference` must lead, through everything it cites, to something other than the models' own speculation. Circular citations are rejected |
| V5 calculations | A calculation result a participant reports as relied on must match the computed value and unit exactly |
| V6 rebuttals | Every serious challenge aimed at a participant needs a reply. "Revise" and "retract" must come with a real change. A revision may not move a statement from hedged to asserted. The answer may not rest on anything retracted |
| V7 synthesis | Every finding cites the record, and nothing beneath it may be retracted. A finding must be marked contested, with the dissent stated, when a serious challenge stands against what it cites |

### Quote handling in detail

Matching ignores case, runs of whitespace and typographic variants of quotes and dashes. A quote needs at least three words and six letters or digits, unless it is a complete sentence or line of the source. It may not start or end inside a word or number.

The reader is shown the source's words, not the model's copy:

- The report prints each quote as it stands in the source, at every place it occurs.
- If the model's text differs (for example "5 MW" for a source that says "5 mW"), both are shown and the quote is counted as **altered**.
- If the quote leaves out part of its sentence, the whole sentence is printed first and the quote is counted as **clipped**. Dropped operators, signs, percent and currency symbols count as leaving something out, so quoting "5 mW is permitted" from "<5 mW is permitted" is clipped.

Neither clipped nor altered quotes cause rejection. They are counted and shown under the finding and under the answer.

### When a challenge counts as settled

| What happened | Outcome of a serious challenge |
|---|---|
| Target retracted, or an answer withdrawn altogether | settled |
| Statement moved from asserted to hedged | settled |
| Statement or answer reworded in any other way | stands, as "revised, not re-examined" |
| Defended, qualified or never answered | stands |
| The claim was retracted or hedged, but the same words stand in another statement or as the participant's answer | stands again, as "reinstated" |
| Aimed at a ledger item or the framing | stands; no participant can answer for the user |
| Raiser retracts the challenge after it was itself challenged | withdrawn |

Recognition of a returning claim is by wording only. A paraphrase is not recognized.

## 8. What the program computes itself

After the synthesis, with no model involved:

- **Trace** of each finding: every ledger item, calculation, statement and challenge underneath it, at any depth.
- **Floor** of each finding and of the answer: the weakest thing in that trace. From strongest to weakest: `documented`, `user_reported`, `inference`, `argument` (an answer or challenge cited as support), `value_judgment`, `belief`, `assumption`, `speculation`, `unresolved`. The report prints the model's label and the computed floor side by side and does not lower the label.
- **Standing challenges**, listed whether or not the synthesizer mentioned them.
- **Warnings**: numbers not in the input, clipped quotes, altered quotes. Under the answer they cover everything the answer rests on.
- **Final position of each participant**, printed under the answer so that an answer that departs from all of them stands out.
- **What each participant changed**, by comparing before and after.
- **Model names** that differ from the requested ones.

## 9. Failure handling

- A call that times out or fails in transit is retried once if the failure looks temporary. Login problems, refusals, model mismatches and usage limits are not retried.
- A participant without a valid first reading is dropped and named at the top of the report. With fewer than two left, the run fails.
- A lost review is recorded. A lost rebuttal leaves its challenges standing.
- A failed ledger or synthesis fails the run.
- A provider that ignores its deadline is abandoned by a watchdog after about two seconds; a late reply is rejected. The abandoned worker may go on running.
- A call may take 600 seconds and a run 3,600.
- Input that does not fit the 600 KB budget is refused, never cut.
- No other provider or model is ever substituted for one that failed. A run that completes with such a loss is marked **degraded**.
- Failed and cancelled runs keep their files and have no report. Runs are never resumed.

## 10. Providers

| Name | Needs | Tested against the real thing |
|---|---|---|
| `claude` | Claude Code CLI, logged in | Yes, version 2.1.358 |
| `codex` | Codex CLI, logged in | Yes, version 0.177.4 |
| `gemini` | Gemini CLI, logged in | Never; the CLI was not installed. Tested only against a fake |
| `openai:<model>` | `OPENAI_API_KEY` | Never; fake transports and local test servers only |
| `anthropic:<model>` | `ANTHROPIC_API_KEY` | Never; same |
| `mock` | nothing | Not applicable |

### How a model CLI is isolated

Each call starts the CLI once as a subprocess:

- in a new empty temporary directory, in its own process group, which is killed at the deadline, on cancellation and on shutdown;
- with a short allowlist of environment variables. API keys in the user's environment are withheld;
- with tools switched off as far as the CLI allows, and without the user's MCP servers, hooks, project instructions or memory;
- using only flags that the installed version lists in its `--help`. If a required flag is missing, the provider is reported as unavailable;
- with an environment variable that makes this project refuse to start another run, so a participant cannot start a tribunal of its own.

The output is parsed as a stream of JSON events. A reply is discarded if any line is unreadable or shows that a tool was used.

Provider specifics:

- **Claude Code** must report which model wrote each message; the call fails if it does not or if the model is not the requested one. It is refused when configured for a custom endpoint, a cloud platform or a key helper.
- **Codex** does not report which model answered, so every Codex participant is listed as unconfirmed. The call fails if Codex announces a reroute. It is refused when a global `AGENTS.md` has content or a custom endpoint is configured.
- **Gemini** has no option for a system prompt or reply schema, so both go into the prompt.

The CLI runs as the user. The engine does not sandbox it and relies on it to honour its own switches.

## 11. Interfaces

### MCP server

`tribunal mcp [--providers LIST] [--store DIR]` serves five tools over stdio. The provider allowlist is fixed when the server starts; a caller cannot widen it.

| Tool | Purpose |
|---|---|
| `tribunal_run` | Start a run. Only `question` is required; `context`, `documents`, `participants`, `mode`, `depth` (`quick`/`standard`/`deep`), `rounds`, `wait_seconds` are optional. Returns a `run_id` at once, with the providers the text will go to |
| `tribunal_status` | Progress of a run, with long-poll up to 50 seconds. Without a `run_id`: usable providers, defaults, recent runs |
| `tribunal_result` | The report as Markdown or the structured result as JSON. The stored run is verified first; a run that fails verification returns an error, not a report |
| `tribunal_verify` | Replay a stored run without calling a model |
| `tribunal_cancel` | Stop a run this server started |

A finished, verified run comes with a `summary` for the host agent: a fixed caveat, where data was sent, whether the run is degraded and what was lost, unconfirmed models, the answer or the reason for none, the computed floor, standing challenges, warning counts and each participant's final position.

Registration commands (syntax checked against each CLI's help; never executed during development):

```sh
claude mcp add --scope user reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
codex mcp add reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
```

### Command line

```sh
uv run tribunal ask "QUESTION" --context-file ctx.md --participants claude,codex --allow-remote
uv run tribunal ask "QUESTION" --participants mock        # offline
uv run tribunal run PACKET_DIR                            # 0.1-style packet
uv run tribunal report RUN_ID [--as-json]
uv run tribunal verify RUN_ID
uv run tribunal status [RUN_ID]
uv run tribunal providers
```

Sending text to a real provider from the command line needs `--allow-remote`. The default store is `$TRIBUNAL_HOME/runs`, else `~/.reasoning-tribunal/runs`, outside the repository so that runs are not committed by accident.

### Background jobs

`jobs.py` runs each inquiry in a background thread, enforces the limit of two concurrent runs per server, checks the provider allowlist a second time, supports cancellation, and cancels unfinished runs and kills child processes when the client disconnects or the process is signalled.

## 12. Run folder and verification

```
run-<32 hex digits>/
  run.json                      ID, versions, start time, hashes of the source code
  inputs/                       question, context, documents, original packet if any
  case.json  settings.json  calculations.json
  ledger.json
  calls/<nnn>-<role>-<id>[-r<round>][-a<attempt>].request.json
  calls/....response.txt        the raw reply, rejected ones included
  calls/....meta.json           model, usage, timing, outcome, rule broken
  sealed/<id>.assessment.json
  rounds/<n>/<id>.review.json   rounds/<n>/<id>.rebuttal.json
  synthesis.json  trace.json  result.json  report.md
  events/<nnn>.json             order of the stages
  manifest.json                 outcome and SHA-256 of every file above
```

Files are written once and made read-only. While participants of one stage work in parallel, their requests and replies stay in memory; first readings reach the disk only with the seal. This keeps one participant's program from reading a peer's reply off the disk.

**Verification is a replay.** `verify_run` checks the hashes, then runs the same protocol driver again with the stored replies in place of the models. Every request, validated reply, trace, event and the report must come out byte for byte the same. Live running and replay share one driver through a port: the live port calls providers and writes files, the replay port returns stored replies and compares. There is no second description of the protocol that could drift.

It also checks strict shapes of `run.json` and the manifest, that the outcome, the recorded failure and the last event agree, and that the folder holds nothing the protocol does not produce.

What it cannot show: a complete, consistent rewrite of the folder passes, and nothing proves which model wrote a reply. It always reports `authenticity_proven: false`. It uses the installed code, so a run made by an older version of the rules may no longer replay.

## 13. Design decisions and their reasons

| Decision | Reason |
|---|---|
| Packets became an input format, not the interface | The brief asks for natural-language use without hand-written schemas |
| One clerk builds a ledger that everyone shares | Participants need a common set of IDs to cite; the raw text is sent alongside and wins over the ledger |
| Whole input to everyone, no retrieval | Removes the question of which passages were selected |
| The record is immutable and requests are pure functions of it | Makes replay exact |
| Label and floor printed together, label never lowered | The program can compute what a claim rests on but cannot judge its truth; hiding the model's label would hide information |
| Settlement only by retraction or hedging | A reviewer showed that a cosmetic rewording made a critical challenge disappear |
| Rebuttals may cite only the author's own material | A reviewer showed circular support between participants, and a crash from mutual citation |
| Numbers are listed, not rejected | The rejecting rule both let an invented statistic through and rejected ordinary prose such as "24/7". This reversed an earlier decision |
| An inference is rejected only when it rests purely on the models' own speculation | The stricter rule rejected honest reasoning about the user's beliefs. Also a reversal |
| No fallback model, ever | The brief forbids silent substitution; a loss is reported as degraded |
| Consent at the edge (`--providers`, `--allow-remote`) | The person who starts the tool decides where text may go, not the calling agent |
| Stage replies held in memory until the stage ends | The acceptance tester showed a same-user program could read a peer's reply before the seal |
| The 0.1 engine was deleted, with no compatibility layer | Two engines would have meant two sets of rules to keep honest |

## 14. Evidence, reviews and open problems

### How the work was organized

One orchestrating model (Claude Fable 5.2) wrote the binding contracts and the build specification and integrated the results. Three Claude Opus 5.6 subagents implemented the engine, the providers and the interfaces with non-overlapping file ownership; a fourth rewrote the documentation. Fresh Opus agents that had not implemented anything ran two adversarial review passes. Codex (gpt-6.3-astra) acted as independent acceptance tester in isolated copies of the repository without Git history, given the requirements and the code but not the implementers' conclusions. Four rounds of fixes followed the reviews.

### Checks executed

| Check | Result |
|---|---|
| `uv run pytest` on the final working tree | 874 passed, 2 skipped. The skipped two call real CLIs and run only with `TRIBUNAL_LIVE=1` |
| `ruff check`, `ruff format --check` | Clean |
| `scripts/check_demo.py` | Both offline examples verify and match the committed output |
| `scripts/audit_release.py` | Passes |
| Live runs, Claude Code plus Codex, synthetic case | 4 runs; each 8 of 8 calls accepted first time; 287 to 327 seconds; about 30,000 output tokens; 2.33 to 2.69 USD reported by the Claude CLI for its share |
| Single-model baseline, same case | 30 seconds, 2,336 output tokens, 0.17 USD |

Platform: macOS, Python 3.12. Not run: Linux, Windows, other Python versions, hosted CI, building and installing the package.

The baseline named the same main weak premises and was far easier to read. The tribunal added labels, quotes and standing objections at roughly ten times the time and fifteen times the tokens. One synthetic case shows cost, not quality.

No live run exists on the final code. Three small changes to computed output were made after the fourth run, so that stored run no longer replays.

### Review findings

- **First Opus review** found, among others: the final answer was not validated; quoting a belief passed it off as a reported fact; cosmetic revisions settled critical challenges; mutual citations crashed the engine; CLI children survived termination signals; a tool-use event could hide behind a line separator. All fixed with regression tests.
- **Second Opus review** found that most fixes held, defeated challenge settlement in three ways, and showed that the number rule and the inference rule rejected honest replies. Addressed in round three, including the two reversals in section 13.
- **Codex, three passes, each "do not accept against the full brief".** Fixed along the way: clerk misattribution between user and document; peer replies readable before the seal; contradictory metadata accepted by verify; a false quote "5 MW" shown as a source quote for "5 mW"; a duplicate occurrence hiding "I think"; a claim moving between statement and answer; a dropped `<` operator (fixed after the third pass and not re-tested by Codex).

### Open problems

Inherent in the design:

- Whether a statement follows from its quote is never checked. An answer that contradicts its source by quoting past a negation is accepted as documented; the whole sentence is printed beside it.
- The clerk can list a belief as an event, and everything computed later inherits the mistake.
- Free prose from the synthesizer can claim agreement or certainty that does not exist. The computed positions and standing challenges are printed next to it.
- Models share training data, so agreement is not confirmation.

Mechanical gaps not yet fixed:

- A challenged sentence that returns inside a longer answer, or as a paraphrase, does not bring its challenge back.
- A bare number anywhere in the input matches the same number with any unit, so "room 5" makes "5 MW" count as present in the summary.
- Verification still accepts an absurd wall time, call start times in an impossible order, and an invented extra attempt on a failed run.
- Rebuttal corrections that differ only in case, sign, decimal or inequality are rejected as unchanged.
- Quotes that differ by accents or inner punctuation are rejected, not shown as altered.

Operational:

- Local model CLIs are not file-system sandboxed. They run as the user and could read other files, including earlier runs.
- A provider that ignores its deadline keeps running after it is abandoned, and its retry can overlap it.
- With a subscription login, Claude Code adds the account's email address and the date to its requests. The engine rejects replies containing an email address that is not in the input, but the rejected raw reply stays in the run folder.
- The Gemini adapter and both HTTP adapters have never met the real service.
- The OpenAI adapter sends `max_tokens`; a model that accepts only `max_completion_tokens` will fail.

### Decisions waiting for the owner

1. Whether to supply the personal benchmark material and approve sending it to named providers.
2. Whether to keep fixing the mechanical gaps above or stop here.
3. Whether the Codex adapter should keep refusing to run when `OPENAI_BASE_URL` is set, although Codex 0.177.4 was seen to ignore it.
4. Whether a degraded but complete run should have its own exit code; it exits 0 today.
5. Which repository address is right: the Git remote and the README name different owners.

## 15. Constraints the work was done under

- No commits, pushes, pull requests, tags or publication by any AI, including subagents and external reviewers.
- No changes to global MCP configuration, no global installs, no purchase of API credits without approval.
- Real personal material stays local and out of version control, is never used in fixtures or documentation, and is not sent to any provider without explicit approval. Tests and examples use invented material only.
- Validation may not be weakened to make tests pass, and test results or model participation may not be invented.
