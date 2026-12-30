# Reasoning Tribunal 0.2: full architecture and project state

This document is written for a reader with no access to the repository or to the conversation in which the work was done. It describes what the project is, how every part works, what has been tested, and what is still wrong. Shorter topical pages exist next to it: [protocol.md](protocol.md), [evidence-model.md](evidence-model.md), [providers.md](providers.md), [mcp.md](mcp.md), [benchmark.md](benchmark.md), [threat-model.md](threat-model.md), [limitations.md](limitations.md), [validation.md](validation.md) and [release-review.md](release-review.md). Where a page and the code disagree, the code is right.

## 1. What the project is

Reasoning Tribunal is a local Python tool that has several language models examine one question adversarially and leaves an auditable record of who said what and on what basis. It is not a majority vote and does not try to make the models agree.

A user in an MCP host (Claude Code, Codex, any MCP client) writes their situation in plain language and says something like "Use Reasoning Tribunal with Claude and Codex. Challenge my premises." The host calls the tool with the user's raw text. The tool then:

1. freezes the input;
2. gives every participant the same raw input. Each one lists what it finds there (its **premises**: reports, beliefs, assumptions, values and so on) and gives a first reading, without seeing the others;
3. seals those readings, and only then builds one ledger from all the premises, mechanically;
4. has every participant challenge what is on the record, and say outright where it agrees with a peer;
5. has each challenged participant defend, qualify, revise or retract;
6. has one model consolidate the record (the **synthesis**);
7. has another model compare that text with the record (the **audit**). If it raises a serious objection, the synthesis is corrected once and audited once more;
8. computes, without a model, who holds what, what each conclusion rests on and which objections stand, and writes a report.

The guiding rule of the design is **strict internals, forgiving interface**: the user supplies prose, and every model reply must be schema-valid JSON that passes mechanical rules against the frozen input.

**What the mechanical rules can and cannot do.** They can show where words came from, which references exist, which objections were never settled, and that a stored run is internally consistent. They cannot show that a statement is true or that it follows from the text it quotes. The design therefore prints the evidence next to each claim for a human to check, and never presents its checks as proof of sound reasoning. The auditor is a model like the others. Its verdict is an opinion on the record, not a proof.

## 2. Where the project stands

Version 0.1 was a command-line tool that needed a hand-written "evidence packet" and chose between listed alternatives. Version 0.2 is a rewrite around a general inquiry protocol, with an MCP server and adapters for locally installed model CLIs. Packets still work as one input format.

The latest round of work, before a first real benchmark, changed three things:

- **Raw-first framing.** Earlier builds of 0.2 had one model, the clerk, read the input first and write a ledger that everyone then worked from. A slip or a slant in it reached all participants. The clerk is gone. No model's interpretation is shown to anyone before the first readings are sealed.
- **Constrained synthesis.** The synthesizer no longer has fields for who holds or disputes what. The program prints that from the record, ahead of the answer, and a second model audits the synthesis.
- **A benchmark harness** that puts one case to single models and to the tribunal and prepares the outputs for a person to score.

State:

- The 0.2 changes were kept uncommitted while they were written and reviewed, by the owner's instruction, and were committed to a branch only when the owner asked for it. Nothing has been pushed or published by an AI.
- The automated tests pass on the current code (section 15).
- **No acceptance test has passed.** In this round Codex judged raw-first framing met and the other two requirements partly met, and withheld acceptance. Before this round, Codex (gpt-6.3-astra) tested 0.2 three times against the full brief and rejected it each time, with 3 of 10 requirements met, 6 partly met and 1 not met. The one not met was faithful, traceable synthesis, which this round addresses. The high-severity findings of this round's pass were fixed afterwards and not put before Codex again.
- A live rehearsal of all six benchmark arms with Claude Code and Codex on the synthetic case completed without a rejected or failed call, and a final smoke test on the final tree (one baseline arm, the tribunal without review rounds, and the judge step) passed. Figures are in [validation.md](validation.md).
- **It is not established that the tribunal reasons better than one model.** The harness exists to test that. The owner has since compared them on one case, with one run per method and an AI reviewer that was not blind; that [couldn't establish a benefit](../README.md#did-it-actually-work).

## 3. Technology

Python 3.12 or later, managed with uv. Pydantic v2 with strict models that forbid unknown keys. Typer for the command line. httpx for the HTTP providers. PyYAML for packets. The `mcp` Python SDK (FastMCP, stdio transport) for the server. pytest and ruff for tests and lint. There is no database, agent framework or background service: state is files in a run folder.

## 4. Layers and modules

```mermaid
flowchart TB
    H[Host agent] -->|MCP over stdio| M[mcp_server]
    U[User] --> C[cli]
    C --> BM[benchmark]
    BM -->|arms C and D, MCP over stdio| M
    BM -->|single-model arms and judges| R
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
    P --> RS[result and report]
```

| Layer | Module (approximate lines) | Responsibility |
|---|---|---|
| Interface | `mcp_server.py` (750) | Five MCP tools, summaries with caveats, provider allowlist fixed at server start |
| Interface | `cli.py` (300) | `ask`, `run`, `validate`, `verify`, `report`, `status`, `providers`, `mcp`, `benchmark` |
| Orchestration | `jobs.py` (520) | Background runs, long-poll, cancellation, at most two runs at once, cleanup on shutdown |
| Protocol | `protocol.py` (1110) | The stages, live and replayed, the audit included; `run_inquiry`, `verify_run`, `load_result`, `validate_case` |
| Contracts | `contracts.py` (530) | Shapes of the input, of every model reply, of settings, and the provider interface |
| Rules | `validation.py` (1440) | The rules, the immutable record of who said what, overlaps of premises, challenge settlement, trace and floor |
| Rules | `quoting.py` (560) | Finding quotes and numbers in the frozen input; clipped and altered quotes |
| Rules | `prompts.py` (530) | The request for each role, a pure function of the record |
| Providers | `registry.py` (210) | Detects usable providers; turns names such as `codex:model` into participants; picks synthesizer and auditor |
| Providers | `cli_providers.py` (990) | Claude Code, Codex and Gemini CLIs as subprocesses with an isolated context |
| Providers | `providers.py` (260) | OpenAI- and Anthropic-compatible HTTP APIs |
| Providers | `mock.py` (300) | A scripted offline participant that obeys every rule |
| Storage | `artifacts.py` (170), `status.py` (110) | Writing and hashing run folders; reading progress |
| Output | `result.py` (530), `report.py` (880) | The structured result with the record digest and the outcome of the audit; its escaped Markdown rendering |
| Benchmark | `benchmark.py` (1530) | Runs the arms on one frozen case, asks for consent, measures, prepares neutral copies for scoring |
| Packets | `packet.py` (170), `evidence.py` (180), `models.py` (130), `calculations.py` (120) | Reading 0.1-style packets into an inquiry; decimal arithmetic with units |

## 5. Data contracts

Every shape is a strict Pydantic model. Shapes that models fill in have no optional fields and no defaults: absence is written as `null` or `[]`, so "the model forgot" is distinguishable from "the model said none".

### Input

| Shape | Fields |
|---|---|
| `Case` | `question` (up to 20,000 characters), `context`, `documents` (up to 40), `mode`, optional `quantities`, `calculations`, a caller-supplied `ledger`, and a `synthetic` flag. Raw text is stored without stripping whitespace |
| `Document` | `name`, `text` |
| `Settings` | `participants` (2 to 6), `synthesizer`, `auditor`, `rounds` (0 to 3, default 1), `call_timeout_seconds` (600), `run_deadline_seconds` (3600), `max_repairs` (2), `transport_retries` (1), `parallel`, `input_byte_budget` (600,000) |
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

**Premise kind**, chosen by each participant for each passage it lists: `reported_event`, `stated_belief`, `implied_assumption`, `stated_value`, `constraint`, `open_question`, `document_statement`. "He went out to fix the gate" is an event; "he resents me" is a belief, however often it is quoted.

**Challenge severity**: `note`, `significant`, `critical`. The last two are called serious. The same scale applies to objections of the auditor. **Issue types** of a challenge: `unsupported_premise`, `hidden_assumption`, `mind_reading`, `confirmation_bias`, `motivated_reasoning`, `alternative_explanation`, `counterexample`, `causal_error`, `contradictory_evidence`, `missing_information`, `value_as_fact`, `scope_or_framing`, `status_inflation`, `arithmetic`, `other`. Of an audit objection: `misrepresents_record`, `unsupported_by_cited`, `overstates_certainty`, `omits_dissent`, `omits_material_point`, `reintroduces_withdrawn_claim`, `invented_content`, `other`.

**References** name things on the record: `claude.C4` (a premise), `claude.S2` (a statement), `claude.answer`, `claude.X1` (a challenge from a first reading), `claude.r1.X1` (one from review round 1), `ledger.C4` (an item of a caller-supplied ledger), `calc:<id>`, `framing`, and inside a synthesis `F3`.

### Model replies

| Role | Shape | Main fields |
|---|---|---|
| First reading | `Assessment` | `restated_question`, `premises` (id `C1`…, kind, text, quotes), `ambiguities`, `statements` (id `S1`…, text, status, quotes, basis), `challenges` to the user's premises and framing, `alternative_readings`, `answer` or `inconclusive_reason`, `change_conditions`, `confidence`, `numeric_claims` |
| Review | `Review` | `agreements` (target, text), `challenges` (id `X1`…, target, issue, severity, text, quotes), `shared_blind_spots`, `no_challenge_reason` |
| Rebuttal | `Rebuttal` | `replies` (challenge, action `defend`/`qualify`/`revise`/`retract`, text), `revised_statements`, `retracted`, `answer` or `inconclusive_reason` |
| Synthesis | `Synthesis` | `findings` (id `F1`…, text, status, quotes, `derived_from`, `contested`, `dissent`), `answer` or `inconclusive_reason`, `open_questions`, `change_conditions`, `next_steps` |
| Audit | `Audit` | `objections` (id `O1`…, target, issue, severity, text, evidence) or `faithful_reason` |
| Correction | `Repair` | `responses` (objection, `accept`/`reject`, text) and a complete new `synthesis` |
| Second audit | `Reaudit` | `verdicts` (objection, `resolved`/`stands`, text), new `objections`, `faithful_reason` |

An inconclusive outcome is a first-class result: a participant or the synthesizer gives either an answer or a reason for having none, never both.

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
| Assess | every participant, in parallel | A blind first reading of the raw input, its own premises included |
| Seal | program | First readings stored and hashed. At least two are required |
| Ledger | program | `ledger.json`: the union of all premises, and where they overlap or conflict |
| Review | every participant | Explicit agreements, and challenges to anything on the record |
| Rebut | every challenged participant | A reply to each serious challenge, revisions, retractions, the answer as it now stands |
| Synthesize | synthesizer, 1 call | Findings, an answer or a reason for none, open questions, next steps |
| Audit | auditor, 1 call | Objections, or a reason for having none |
| Correct and audit again | synthesizer and auditor, 1 call each | Only if the audit raised a serious objection. Never more than once |
| Close | program | Digest, trace, result, report, hash manifest |

Review and rebuttal repeat per round. With `p` participants and `r` rounds a run plans `p + 2pr + 2` calls and makes at most two more, for the correction and the second audit. Retries and rejected replies come on top: each call can take up to four attempts.

| Participants | `quick` (0 rounds) | `standard` (1) | `deep` (2) |
|---|---|---|---|
| 2 | 4, at most 6 | 8, at most 10 | 12, at most 14 |
| 3 | 5, at most 7 | 11, at most 13 | 17, at most 19 |

Calls are numbered in participant order, not arrival order, so a run can be replayed.

### What each role sees

A request is a system prompt, one JSON message and a reply schema. It carries no conversation history and no file paths. **Every request contains the whole question, context and all documents.**

| Role | Receives, besides the whole input and calculation results |
|---|---|
| First reading | Nothing a model wrote. A ledger only if the caller supplied one. Byte for byte identical for everyone; names no participant |
| Review | Every first reading in its current state (premises, statements, challenges, answer), the passages read differently, earlier challenges with their outcome, agreements so far |
| Rebuttal | The same as review, plus who you are and the challenges aimed at you |
| Synthesis | The same as review, plus lists the program computed: which references are unusable, disputed, or able to support an inference |
| Audit | The same as review, plus the synthesis, everything withdrawn or hedged with its old wording, the standing serious challenges and the final positions |
| Correction | What the synthesizer had, plus its own synthesis and the objections |
| Second audit | What the auditor had, with the new synthesis, plus the first one, the serious objections and the responses |

So from the review on, what one provider's model wrote about the user's material goes to the other providers too.

No request that shows one reading to somebody else is built before all first readings are sealed. If a first reading is rejected for breaking a rule, its author sees only its own reply again. This isolates requests inside the application. It does not make the models statistically independent: they may share training data and blind spots.

By default the first participant's provider and model also act as synthesizer, and the second's as auditor. With the usual pair, Claude consolidates and Codex audits. The report states both overlaps, and says so prominently if synthesizer and auditor are the same provider and model.

### The ledger

`ledger.json` is built by the program after the seal and never changes. It holds each participant's restated question, every premise as it was written under its qualified ID, and overlap groups. A group is a set of premises by different authors whose quotes cover a common stretch of the same source, with those stretches. If the kinds in a group differ, it is a **classification conflict**, for example one participant reading a sentence as a reported event and another as a belief.

Nothing is merged, reworded or decided. Only quotes are compared, so two premises about the same thing that quote different passages, or nothing, are not grouped. Later participants may challenge anybody's premises. Premises cannot be revised, and nobody has to answer a challenge to one.

If the caller supplied a ledger, as packets do, its items appear under the author `ledger`, and participants add only what they find missing or wrongly classed.

## 7. Rules enforced on replies

A reply that breaks a rule is rejected. The same participant is shown the rule it broke and asked again, at most twice. Every attempt is kept on disk.

| Rule | What it requires |
|---|---|
| Shape | One JSON object, every key present, no unknown or duplicate keys, answer or reason but not both. No email address that is absent from the input |
| V1 quotes | Every quote occurs in the frozen input. `documented` needs a quote from a document, `user_reported` one from the user's text. Premises must quote the right kind of source: what only a document says cannot be listed as the user's report or belief |
| V2 numbers | Never a reason to reject. Numbers written in digits that do not occur in the input are computed and printed next to the text |
| V3 references | Every reference resolves to something already on the record. In first readings and rebuttals, statements and answers may cite only the author's own premises and statements, calculations, the framing and a caller-supplied ledger |
| V4 inferences | An `inference` must lead, through everything it cites, to something other than the models' own speculation or values. Circular citations are rejected |
| V5 calculations | A calculation result a first reading reports as relied on must match the computed value and unit exactly |
| V6 rebuttals | Every serious challenge aimed at a participant's own words needs a reply. "Revise" and "retract" must come with a real change. A revision may not move a statement from hedged to asserted. The answer may not rest on anything retracted |
| V7 synthesis | Every finding cites the record, and nothing beneath it may be retracted. A finding must be marked contested, with the dissent stated, when a serious challenge stands against what it cites. The answer and next steps cite findings. A claim that was taken back or is disputed may not come back word for word as if it were simply held |
| Agreements | Only with a statement or answer of another participant that has not been retracted, and not with something the same review seriously challenges |
| Audit | Every objection names a part of the synthesis that exists and cites something that is, or was, on the record. Every serious objection gets one response and one verdict. A corrected synthesis obeys V7 again |

### Quote handling in detail

Matching ignores case, runs of whitespace and typographic variants of quotes and dashes. A quote needs at least three words and six letters or digits, unless it is a complete sentence or line of the source. It may not start or end inside a word or number.

The reader is shown the source's words, not the model's copy:

- The report prints each quote as it stands in the source, at every place it occurs (up to ten).
- If the model's text differs (for example "5 MW" for a source that says "5 mW"), both are shown and the quote is counted as **altered**.
- If the quote leaves out part of its sentence, the whole sentence is printed first and the quote is counted as **clipped**. Dropped operators, signs, percent and currency symbols count as leaving something out.

Neither clipped nor altered quotes cause rejection. They are counted and shown under the finding and under the answer.

### When a challenge counts as settled

| What happened | Outcome of a serious challenge |
|---|---|
| Target retracted, or an answer withdrawn altogether | settled |
| Statement moved from asserted to hedged | settled |
| Statement or answer reworded in any other way | stands, as "revised, not re-examined" |
| Defended, qualified or never answered | stands |
| The claim was retracted or hedged, but the same words stand in another statement or as the participant's answer | stands again, as "reinstated" |
| Aimed at a premise or the framing | stands; no participant can answer for the user |
| Raiser retracts the challenge after it was itself challenged | withdrawn; it no longer stands, and neither does a challenge aimed at it |

Recognition of a returning claim is by wording only. A paraphrase is not recognized.

## 8. The synthesis: digest and audit

### The record digest

Who holds what is not left to the synthesizer. The program derives a digest from the sealed record. The report prints it under "What the participants hold", before the answer, in the participants' own words:

- **final position** of each participant, and whether it changed since the first reading;
- **what each took back or changed**, by comparing before and after;
- **explicit agreements**, only where a reviewer said so outright. Each is marked if the claim has since been reworded, taken back or seriously challenged by the same participant;
- **open disagreements**: standing serious challenges of one participant to what another one said, or to how it read the input;
- **conceded and reworded points** that nobody has re-examined;
- **challenges raised in a rejected review and not repeated** in the accepted one;
- **passages read differently** (classification conflicts).

Similar wording and silence are never counted as agreement. The findings, the answer and the dissents remain free prose by a model, which is told not to report who agrees with what. The program cannot stop it from doing so anyway.

### The audit

The auditor gets the record and the synthesis and judges one thing: whether the text is faithful to that record. It looks in particular for retracted or disputed claims that return in other words, for claims their citations do not support, for too much certainty and for missing dissent.

- No serious objection: the run closes. Minor points are printed as notes.
- A serious objection: the synthesizer gets one chance to answer. It must accept or reject each serious objection and return a complete synthesis. The auditor then gives a verdict on each and may raise new objections. After that nothing more is asked.

| `synthesis_status` | Meaning |
|---|---|
| `audited` | An audit covers the published text and no serious objection stands. Another model found nothing serious; that proves nothing |
| `contested` | At least one serious objection stands |
| `unaudited` | No usable audit covers the published text. Objections known from earlier are still printed |

Objections are kept, whatever becomes of them:

- Those that stand are printed directly under the answer, with the synthesizer's response; resolved ones are in appendix A5, with the first synthesis if it was replaced.
- An objection in a rejected reply of the auditor counts if it broke no rule itself and was not repeated later. It then stands as "not repeated". If only such an objection is serious, the synthesis is contested without a correction being asked for.
- A verdict that changed from "stands" to "resolved" only after its reply had been rejected for a formal error does not settle the objection.
- An objection in a rejected reply that is itself invalid, for example because it cites something that never existed, is not carried over. It remains only in the raw reply.

`answer_contested` is true when a critical objection stands against the answer, against a finding the answer cites, or against the synthesis as a whole. The report's heading is then "Contested answer".

**Limits during the audit cost the audit, not the run.** If a call of the audit fails, does not fit the size limit or meets the deadline of the run, the run completes and is marked degraded. If the correction is lost, the first synthesis is published with every objection standing. If the second audit is lost, the corrected text is published as unaudited; if that audit could not even be sent because of its size, the first text is published instead. Cancelling still fails the run.

## 9. What the program computes itself

After the synthesis, with no model involved:

- **Trace** of each finding: every premise, calculation, statement and challenge underneath it, at any depth.
- **Floor** of each finding and of the answer: the weakest thing in that trace. From strongest to weakest: `documented`, `user_reported`, `inference`, `argument` (an answer or challenge cited as support), `value_judgment`, `belief`, `assumption`, `speculation`, `unresolved`. The report prints the model's label and the computed floor side by side and does not lower the label.
- **The weaker reading counts.** If a claim quotes a passage that any participant classed as something weaker, for example a belief, that premise joins the trace and lowers the floor, whoever wrote the claim.
- **Standing challenges**, listed whether or not the synthesizer mentioned them. A contested finding shows the challenges beneath it next to the synthesizer's wording of the dissent.
- **Warnings**: numbers not in the input, clipped quotes, altered quotes. Under the answer they cover everything the answer rests on.
- **Model names** that differ from the requested ones.

## 10. Failure handling

- A call that times out or fails in transit is retried once if the failure looks temporary. Login problems, refusals, model mismatches and usage limits are not retried.
- A participant without a valid first reading is dropped and named at the top of the report. With fewer than two left, the run fails.
- A lost review is recorded. A lost rebuttal leaves its challenges standing.
- A failed synthesis fails the run. A failed audit does not (section 8).
- A provider that ignores its deadline is abandoned by a watchdog after about two seconds; a late reply is rejected. The abandoned worker may go on running.
- A call may take 600 seconds and a run 3,600.
- Input that does not fit the 600 KB budget is refused, never cut. The replies of earlier stages count towards the budget of later ones.
- No other provider or model is ever substituted for one that failed. A run that completes with such a loss is marked **degraded**.
- Failed and cancelled runs keep their files and have no report. Runs are never resumed.

## 11. Providers

| Name | Needs | Tested against the real thing |
|---|---|---|
| `claude` | Claude Code CLI, logged in | Yes, version 2.1.358 |
| `codex` | Codex CLI, logged in | Yes, version 0.177.4 |
| `gemini` | Gemini CLI, logged in | Never; the CLI was not installed. Tested only against a fake |
| `openai:<model>` | `OPENAI_API_KEY` | Never; fake transports and local test servers only |
| `anthropic:<model>` | `ANTHROPIC_API_KEY` | Never; same |
| `mock` | nothing | Not applicable |

### How a model CLI is called

Each call starts the CLI once as a subprocess:

- in a new empty temporary directory, in its own process group, which is killed at the deadline, on cancellation and on shutdown;
- with a short allowlist of environment variables. API keys in the user's environment are withheld; proxy variables are passed;
- with tools switched off as far as the CLI allows, and without the user's MCP servers, hooks, project instructions or memory;
- using only flags that the installed version lists in its `--help`. If a required flag is missing, the provider is reported as unavailable;
- with an environment variable that makes this project refuse to start another run, so a participant cannot start a tribunal of its own.

The output is parsed as a stream of JSON events. A reply is discarded if any line is unreadable or shows that a tool was used.

Provider specifics:

- **Claude Code** must report which model wrote each message; the call fails if it does not or if the model is not the requested one. It is refused when configured for a custom endpoint, a cloud platform or a key helper.
- **Codex** does not report which model answered, so every Codex participant is listed as unconfirmed. The call fails if Codex announces a reroute. It is refused when a global `AGENTS.md` has content or a custom endpoint is configured.
- **Gemini** has no option for a system prompt or reply schema, so both go into the prompt.

The CLI runs as the user. **The engine does not sandbox it** and relies on it to honour its own switches. Inference is not local: the CLI sends the text to its vendor.

## 12. Interfaces

### MCP server

`tribunal mcp [--providers LIST] [--store DIR]` serves five tools over stdio. The provider allowlist is fixed when the server starts; a caller cannot widen it.

| Tool | Purpose |
|---|---|
| `tribunal_run` | Start a run. Only `question` is required if two allowed CLIs are installed, otherwise `participants` too; `context`, `documents`, `mode`, `depth` (`quick`/`standard`/`deep`), `rounds`, `wait_seconds` are optional. Returns a `run_id` at once, with the providers the text will go to |
| `tribunal_status` | Progress of a run, with long-poll up to 50 seconds. Without a `run_id`: usable providers, defaults, recent runs |
| `tribunal_result` | The report as Markdown or the structured result as JSON. The stored run is verified first; a run that fails verification returns an error, not a report |
| `tribunal_verify` | Replay a stored run without calling a model |
| `tribunal_cancel` | Stop a run this server started |

A finished, verified run comes with a `summary` for the host agent:

| Fields | Content |
|---|---|
| `caveat`, `simulated`, `data_sent_to` | A fixed warning; whether the participants were scripts; providers handed a request |
| `degraded`, `lost`, `unconfirmed_models`, `model_name_differences` | What is missing or could not be confirmed |
| `synthesis_status`, `answer_contested`, `standing_objections`, `audit_independent` | How the audit ended; standing objections counted by severity; false in the last field means that the synthesizer's own provider and model did the audit |
| `answer`, `inconclusive_reason`, `answer_check` | The outcome, and what the program computed about it: floor, standing challenges, warnings |
| `numbers_not_in_input`, `clipped_quotes`, `altered_quotes`, `numbers_not_in_input_elsewhere` | Warning counts |
| `standing_challenges`, `final_positions`, `findings_by_status`, `contested_findings` | Counts, and where each participant ended |

When a synthesis is contested or unaudited, the `next` hint and a notice above the report tell the host to present the standing objections with the answer.

Registration commands (syntax checked against each CLI's help; never executed during development):

```sh
claude mcp add --scope user reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
codex mcp add reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
```

### Command line

```sh
uv run tribunal ask "QUESTION" --context-file ctx.md --participants claude,codex --allow-remote   # calls real models
uv run tribunal ask "QUESTION" --participants mock        # offline
uv run tribunal run PACKET_DIR                            # 0.1-style packet, offline by default
uv run tribunal validate PACKET_DIR
uv run tribunal report RUN_ID [--as-json]
uv run tribunal verify RUN_ID
uv run tribunal status [RUN_ID]
uv run tribunal providers
uv run tribunal benchmark run|judge ...                   # section 13
```

Sending text to a real provider needs `--allow-remote`, or for the benchmark an approval of an exact plan. The default store is `$TRIBUNAL_HOME/runs`, else `~/.reasoning-tribunal/runs`, outside the repository so that runs are not committed by accident.

### Background jobs

`jobs.py` runs each inquiry in a background thread, enforces the limit of two concurrent runs per server, checks the provider allowlist a second time, supports cancellation, and cancels unfinished runs and kills child processes when the client disconnects or the process is signalled.

## 13. The benchmark harness

`tribunal benchmark run CASE_DIR --out OUT_DIR` compares ways of asking on one case. [benchmark.md](benchmark.md) has the method, the rubric and step-by-step instructions.

| Arm | What | Calls with two participants |
|---|---|---|
| A, B | Each model alone, asked once | 1 each |
| E | Each model alone, criticizing and revising its own draft three times | 7 each |
| C | The tribunal without review rounds | 4, at most 6 |
| D | The full tribunal with one round | 8, at most 10 |

- **Same input.** The case is frozen once and its hash is checked before each arm. No arm receives another arm's output.
- **Consent.** Without approval only a plan is printed: providers, roles, models, call counts and a fingerprint. To send anything, `--approve` must name exactly the providers in the plan and `--plan` must carry its fingerprint. The fingerprint covers the redacted input, arms, models, critique rounds and mode, so an approval does not carry over to a changed case.
- **Privacy.** The case and output folders must be outside any Git work tree. An optional list of names is replaced before anything is stored or sent, with a check for leftovers that is not complete. `--freeze-only` writes what would be sent, so that a person can read it first.
- **Judgment.** The program never names a winner. It writes neutral copies in random order, a scoresheet with a rubric fixed before any result existed, and a separate key. A person scores. `benchmark judge` adds scores by models, after a separate approval; these are supplementary, since the judges belong to the same model families as the arms.
- **Limits.** One case is one case, blinding is imperfect, and effort is matched only roughly.

## 14. Run folder and verification

```
run-<32 hex digits>/
  run.json                      ID, versions, start time, hashes of the source code
  inputs/                       question, context, documents, original packet if any
  case.json  settings.json  calculations.json
  calls/<nnn>-<role>-<id>[-r<round>][-a<attempt>].request.json
  calls/....response.txt        the raw reply, rejected ones included
  calls/....meta.json           model, usage, timing, outcome, rule broken
  sealed/<id>.assessment.json
  ledger.json                   built after the seal from all premises
  rounds/<n>/<id>.review.json   rounds/<n>/<id>.rebuttal.json
  audit/1.synthesis.json        the synthesis as first written
  audit/1.audit.json            the first audit
  audit/2.repair.json           responses and corrected synthesis, if there was a correction
  audit/2.audit.json            the second audit
  audit/deadline.json           only if the run's deadline cut the audit short
  synthesis.json                the synthesis that was published
  trace.json  result.json  report.md
  events/<nnn>.json             order of the stages
  manifest.json                 outcome and SHA-256 of every file above
```

Files are written once and made read-only, accessible to their owner only, unencrypted. While participants of one stage work in parallel, their requests and replies stay in memory; first readings reach the disk only with the seal. This keeps one participant's program from reading a peer's reply off the disk.

**Verification is a replay.** `verify_run` checks the hashes, then runs the same protocol driver again with the stored replies in place of the models. Every request, validated reply, ledger, audit outcome, trace, event and the report must come out byte for byte the same. Live running and replay share one driver through a port: the live port calls providers and writes files, the replay port returns stored replies and compares. There is no second description of the protocol that could drift.

It also checks strict shapes of `run.json` and the manifest, that the outcome, the recorded failure and the last event agree, and that the folder holds nothing the protocol does not produce.

What it cannot show: a complete, consistent rewrite of the folder passes, and nothing proves which model wrote a reply. It always reports `authenticity_proven: false`. It uses the installed code, so a run made by an older version of the rules may no longer replay.

## 15. Evidence, reviews and open problems

### Checks executed on the current code

| Check | Result |
|---|---|
| `uv run pytest -q -o addopts=""` | 1096 passed, 2 skipped. The skipped two call real CLIs and run only with `TRIBUNAL_LIVE=1` |
| `ruff check`, `ruff format --check` | Clean |
| `scripts/check_demo.py` | Both offline examples verify and match the committed output |
| `scripts/audit_release.py` | Passes |

Platform: macOS, Python 3.12. No results are recorded for Linux, Windows, other Python versions, hosted CI, or building and installing the package.

### Live runs

One live run of the new protocol was made through the benchmark harness and the real MCP server, before the last round of fixes. It used Claude Code (reported model claude-fable-5-2) and Codex (configured for gpt-6.3-astra; the CLI does not report a model) on the invented crossroads case. It took 10 calls and 11 attempts: one reply was rejected, because Codex had agreed with its own statements, and the correction path was taken. 402 seconds; 303,197 input tokens including cache; 49,736 output tokens; 4.08 USD reported by the Claude CLI for 5 of the 11. The synthesis ended as audited and the run was not degraded. **The report was about 170,000 characters long for a 3 KB input.** This shows cost and that the machinery works with real models. It says nothing about quality.

A live rehearsal of all six benchmark arms with Claude Code and Codex on the synthetic case completed without a rejected or failed call, and a final smoke test on the final tree (one baseline arm, the tribunal without review rounds, and the judge step) passed. Figures are in [validation.md](validation.md).

Four live runs of the earlier 0.2 protocol, and a single-model call for comparison, are in [validation.md](validation.md). The single reply cost about a tenth of the time and named the same main weak premises.

### Reviews of this round

Two separate adversarial reviews were made by fresh Opus 5.6 agents. They executed attacks with scripted providers, the mock, fake CLIs and the real MCP server, but no real models.

- **Framing and synthesis.** Isolation of the first readings was not broken. Two critical defects: objections of the auditor could vanish without trace, and a withdrawn challenge was reported as a standing critical disagreement. Six significant ones, among them a retracted claim returning word for word in the synthesis, and a limit during the audit failing the whole run.
- **Benchmark and privacy.** No path was found by which case text reached a provider without exact approval, and no arm's request contained another arm's output. Four significant findings: an approval was not tied to the plan that was shown, so a stale one sent unredacted text to a fake CLI; the redaction check missed unaccented spellings; one criterion could be earned only by tribunal arms; judges were shown participant and model names.

All of these were fixed in one round, with regression tests. [release-review.md](release-review.md) has the full list and the earlier reviews.

Codex tested this round's code after the first fix round, through the real MCP server with scripted providers: raw-first framing met, constrained synthesis and the benchmark harness partly met, acceptance withheld. Its high-severity findings were fixed afterwards and not re-tested. Details are in [release-review.md](release-review.md).

### Open problems

Inherent in the design:

- Whether a statement follows from its quote is never checked. An answer that contradicts its source by quoting past a negation is accepted as documented; the whole sentence is printed beside it.
- A withdrawn claim that returns in other words, or inside a longer text, is not recognized by the program. Catching it depends on the auditor, a fallible model that by default shares a provider with a participant.
- A participant can list a belief as an event. The program notices only a conflict with a peer who quotes the same passage.
- One broad premise, read as a belief, can lower the floor of every claim that quotes any part of it.
- Changing only the label of a statement from asserted to hedged settles a challenge.
- Findings and dissents are free prose, and severity is chosen by whoever raises a challenge or an objection.
- Models share training data, so agreement is not confirmation.

Mechanical gaps:

- An invalid point in a rejected reply is lost if it is not repeated; it stays only in the raw reply.
- A bare number anywhere in the input matches the same number with any unit, so "room 5" makes "5 MW" count as present in the summary.
- Verification still accepts an absurd wall time, call start times in an impossible order, and an invented extra attempt on a failed run. These were shown in an earlier review and have not been addressed.
- Rebuttal corrections that differ only in case, sign, decimal or inequality are rejected as unchanged.
- Quotes that differ by accents or inner punctuation are rejected, not shown as altered.

Operational:

- Local model CLIs are not sandboxed. They run as the user and could read other files, including earlier runs.
- A provider that ignores its deadline keeps running after it is abandoned, could still read the disk, and its retry can overlap it.
- After `SIGKILL` of the server or the benchmark, a model CLI can go on running. The benchmark checks for a Git work tree only at the start.
- With a subscription login, Claude Code adds the account's email address and the date to its requests. The engine rejects replies containing an email address that is not in the input, but the rejected raw reply stays in the run folder.
- The Gemini adapter and both HTTP adapters have never met the real service.
- The OpenAI adapter sends `max_tokens`; a model that accepts only `max_completion_tokens` will fail.
- Reports are long.

### Decisions waiting for the owner

1. Whether to supply the personal benchmark material and approve sending it to named providers.
2. Whether the Codex adapter should keep refusing to run when `OPENAI_BASE_URL` is set, although Codex 0.177.4 was seen to ignore it.
3. Whether a degraded but complete run should have its own exit code; it exits 0 today.
4. Which repository address is right: the Git remote and the README name different owners.

## 16. Design decisions and their reasons

| Decision | Reason |
|---|---|
| Packets became an input format, not the interface | The brief asks for natural-language use without hand-written schemas |
| Every participant reads the raw input itself; no shared interpretation before the seal | An earlier design had one model write a ledger for everybody, which could anchor all of them to the same mistake |
| Premises are joined, never merged | Merging needs a judgment of meaning. Conflicts are shown instead, and the weaker reading counts |
| Whole input to everyone, no retrieval | Removes the question of which passages were selected |
| The record is immutable and requests are pure functions of it | Makes replay exact |
| Label and floor printed together, label never lowered | The program can compute what a claim rests on but cannot judge its truth; hiding the model's label would hide information |
| Settlement only by retraction or hedging | A reviewer showed that a cosmetic rewording made a critical challenge disappear |
| Rebuttals may cite only the author's own material | A reviewer showed circular support between participants, and a crash from mutual citation |
| Positions, agreements and disagreements come from the record, ahead of the answer | A synthesizer could write that "the majority agreed" when nobody had |
| One audit, one correction, one more audit | Bounded cost. What still stands is printed, not argued away |
| A lost audit degrades the run instead of failing it | The run already has a result; the reader is told that it was not audited |
| Numbers are listed, not rejected | The rejecting rule both let an invented statistic through and rejected ordinary prose such as "24/7" |
| No fallback model, ever | The brief forbids silent substitution; a loss is reported as degraded |
| Consent at the edge (`--providers`, `--allow-remote`, the benchmark's plan) | The person who starts the tool decides where text may go, not the calling agent |
| Stage replies held in memory until the stage ends | The acceptance tester showed that a same-user program could read a peer's reply before the seal |

## 17. Constraints the work was done under

- No commits, pushes, pull requests, tags or publication by any AI, including subagents and external reviewers, without the owner's explicit request. The owner asked for the one commit that holds this work.
- No changes to global MCP configuration, no global installs, no purchase of API credits without approval.
- Real personal material stays local and out of version control, is never used in fixtures or documentation, and is not sent to any provider without explicit approval. Tests and examples use invented material only.
- Validation may not be weakened to make tests pass, and test results or model participation may not be invented.
