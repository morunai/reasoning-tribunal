# Design: the inquiry protocol (0.2)

Status: build specification. `src/reasoning_tribunal/contracts.py` is the binding
contract; where this document and that file disagree, the file wins and this
document gets fixed.

## Goal

A host agent (Claude Code, Codex, any MCP client) hands over a question and raw
text. Several models examine it blind, attack each other's readings, answer the
attacks, and one consolidates. The user never writes a packet. **Strict internals,
forgiving interface.**

What the machine guarantees is provenance and protocol, not truth:

- which words came from the input (quote binding),
- what each conclusion rests on (reference tracing),
- that nobody saw anybody else's first reading (request isolation, sealing),
- that the stored run is internally consistent (replay).

It never claims a statement is true, that a paraphrase follows from its quote, or
that models agreeing is confirmation.

## One protocol

The 0.1 engine (`engine.py`, `prompts.py`, `report.py`, old `Request`, old mock
fixtures) is replaced. Packets stay as an input format: `packet.py` converts a
validated `Packet` into a `Case` (sources become documents, evidence becomes a
caller-supplied ledger plus quantities, alternatives are appended to the question
text). `evidence.py`, `calculations.py` and the `Packet` models stay.

## Stages

| # | Stage | Calls | Output |
|---|---|---|---|
| 1 | freeze | none | `inputs/`, `case.json`, hashes |
| 2 | ledger | clerk, 1 call (skipped when the case supplies a ledger) | `Ledger` |
| 3 | assess | every participant, same request byte for byte, in parallel | `Assessment` |
| 4 | seal | none | barrier event; nothing later may be built before it |
| 5 | review (per round) | every participant, same request | `Review` |
| 6 | rebut (per round) | every challenged participant | `Rebuttal` |
| 7 | synthesize | synthesizer, 1 call | `Synthesis` |
| 8 | close | none | trace, `result.json`, `report.md`, manifest |

`rounds` = how many times 5–6 run (0–3, default 1). With 0 rounds the synthesizer
works from the blind assessments alone.

Round n > 1 reviews the record as it stands after round n-1 (revised statements
replace originals, retracted ones are marked).

### What each role is given

Every request is `Request(role, system, user, schema)`. `user` is canonical JSON.
Nothing else reaches a participant: no history, no tools, no paths.

- ledger: frozen input.
- assessment: frozen input, ledger (marked as a clerk's candidate reading that the
  raw text overrides), calculation results. No participant identity.
- review: the above plus every sealed assessment in its current state.
- rebuttal: the above plus the challenges aimed at this participant.
- synthesis: frozen input, ledger, calculations, final state of every assessment,
  every challenge and reply.

All input text, and all model output passed downstream, is data. Prompts say so,
and nothing in it is ever executed, used as a path, or allowed to alter the protocol.

## Validation (fail closed)

A reply must parse as one JSON object (a single surrounding Markdown code fence is
tolerated and stripped; anything else is not), satisfy its contract, then pass:

- **V1 quote binding.** Every quote must occur in the frozen input after
  normalization (NFKC, casefold, whitespace runs collapsed, typographic quotes and
  dashes mapped to ASCII). `documented` needs a quote found in a document;
  `user_reported` needs one found in the question or context. Evidence statuses
  with no quote fail. The engine records where each quote was found
  (source, first line, last line).
- **V2 numbers.** Every numeric literal in the text of an evidence-status statement
  must appear in one of its quotes or in a calculation it cites.
- **V3 references.** Every ref must resolve to something already on the record at
  that stage. An assessment may only reference the ledger, calculations, `framing`
  and its own statements.
- **V4 support.** `inference` needs at least one quote or reference.
- **V5 numeric claims** match calculation results exactly (as 0.1).
- **V6 rebuttal coverage.** Every `significant` or `critical` challenge aimed at a
  participant gets a reply; revised and retracted IDs exist; the answer does not
  rest on retracted statements.
- **V7 synthesis ceiling** (the fix for the 0.1 weakness):
  - `derived_from` must resolve, and may not point at a retracted statement;
  - evidence statuses need their own bound quotes (V1), nothing else qualifies;
  - `inference` needs grounding: at least one of its own quotes, a ledger item of a
    grounding kind, a calculation, or an upstream statement that is itself
    evidence-status or `inference`. A finding supported only by speculation,
    value judgments, beliefs or assumptions cannot be called an inference;
  - a finding derived from a statement whose `significant`/`critical` challenge
    was answered with `defend` or `qualify` must be `contested: true`;
  - `answer.basis` and `next_steps.basis` name existing findings.

A reply that fails is stored, and the same participant is asked again with the
validation error (up to `max_repairs`). Every attempt is kept.

### What is computed, not asked

After synthesis the engine derives, without any model:

- for each finding, its **trace**: the ledger items (with kinds), statements (with
  statuses) and challenges it transitively rests on, and its **floor** — the
  weakest thing in that closure;
- the answer's floor;
- the list of **standing challenges** (not resolved by revision or retraction),
  shown in the report whether or not the synthesizer mentioned them;
- what each participant changed between its blind answer and its final one.

The report shows a finding's model-assigned status next to its computed floor, so
"inference" resting on an assumption reads as exactly that.

## Failure policy

- Transport failures with `retryable` set are retried up to `transport_retries`.
- A participant that still fails in the blind stage is dropped **loudly**: recorded
  in the manifest and at the top of the report. The run continues only with at
  least two sealed assessments. Nobody is substituted.
- A failed review or rebuttal is recorded; that participant's challenged
  statements then count as unanswered (standing).
- A failed ledger or synthesis fails the run.
- A failed run keeps everything, gets a failed manifest, and never has a report
  presented as a result. `load_result` returns its partial record, labelled.
- Cancellation and the run deadline stop in-flight calls and fail the run the same way.

## Artifacts

```
<store>/run-<32 hex>/
  inputs/question.txt  inputs/context.txt  inputs/documents/<name>
  case.json  settings.json  calculations.json
  calls/<seq>-<role>-<pid>[-r<n>][-a<attempt>].request.json
  calls/…response.txt            raw reply, every attempt
  calls/…meta.json               spec, reported model, usage, seconds, outcome
  ledger.json
  sealed/<pid>.assessment.json
  rounds/<n>/<pid>.review.json   rounds/<n>/<pid>.rebuttal.json
  synthesis.json  trace.json  result.json  report.md
  events/<seq>.json
  manifest.json                  status, hashes of everything above
```

Files are created exclusively and made read-only; directories are owner-only.
Sequence numbers are assigned deterministically (participant order), not by
arrival time, so parallel runs replay.

Default store: `$TRIBUNAL_HOME/runs`, else `~/.reasoning-tribunal/runs`. Never
inside a repository by default.

`verify_run` calls no model. It checks the hash inventory, reloads the frozen
input, recomputes calculations, rebuilds every request (including repair requests)
and compares, re-validates every raw reply, re-derives the trace, checks event
order, and re-renders the report. It returns `authenticity_proven: false` always.

## Engine API (`protocol.py`)

```python
def run_inquiry(case: Case, settings: Settings, store: Path, *,
                run_id: str | None = None,
                cancel: threading.Event | None = None,
                providers: Callable[[ParticipantSpec], Provider] | None = None) -> Path
def verify_run(folder: Path) -> dict
def read_status(folder: Path) -> dict      # stage, per-call progress, safe while running
def load_result(folder: Path) -> dict      # result.json, or the labelled partial record
def new_run_id() -> str                    # "run-" + 32 hex
def default_store() -> Path
```

`providers` defaults to `registry.provider_for`.

## Providers

`Provider.complete(spec, request, *, deadline, cancel) -> Completion` or
`ProviderError`. Files:

- `mock.py` — deterministic scripted participant, offline, schema-valid for every role.
- `providers.py` — OpenAI- and Anthropic-compatible HTTP, with a real wall-clock deadline.
- `cli_providers.py` — Claude Code, Codex and Gemini CLIs as subprocesses.
- `registry.py` — `provider_for(spec)`, `detect()` (what is installed, with versions),
  `default_participants()`.

CLI participants run:

- in a new empty temporary directory, never the caller's working directory;
- with no tools that read, write or execute where the CLI allows switching them off,
  otherwise in the CLI's read-only sandbox;
- without the user's MCP servers, hooks, memory files or session history;
- without session persistence where the CLI supports it;
- with `REASONING_TRIBUNAL_DEPTH` set, which makes this project's MCP server refuse
  `tribunal_run` (no recursion);
- in their own process group, killed at the deadline or on cancel;
- using only flags the installed CLI actually advertises (probed from `--help`,
  cached); a missing flag is `unavailable`, never a guess.

A model is never substituted. No fallback-model flag is ever passed.

## MCP surface (`mcp_server.py`, `jobs.py`)

Five tools over stdio:

- `tribunal_run(question, context?, documents?, participants?, mode?, depth?, rounds?, wait_seconds?)`
  starts a run in the background and returns its ID, the participants actually
  used, and where the input is being sent. Waits up to `wait_seconds` for an early finish.
- `tribunal_status(run_id?, wait_seconds?)` — progress of one run; with no ID,
  available providers and recent runs.
- `tribunal_result(run_id, format?)` — verified result (Markdown or JSON). Verifies first.
- `tribunal_verify(run_id)`
- `tribunal_cancel(run_id)`

`participants` are plain names (`"claude"`, `"codex"`, `"gemini"`, `"mock"`,
optionally `name:model`). Default: every installed CLI provider. Which providers
the server may use at all is fixed when the server is started
(`tribunal mcp --providers claude,codex`), which is where the operator consents to
their input leaving the machine.

## Ownership during the build

| Area | Files |
|---|---|
| Contracts, design, integration | `contracts.py`, this file, `pyproject.toml`, `uv.lock` |
| Engine | `protocol.py`, `validation.py`, `prompts.py`, `report.py`, `packet.py`, `mock.py`, `engine.py` (delete), `calculations.py`, `evidence.py`, `models.py`, `examples/`, `scripts/`, `tests/test_protocol*.py`, `tests/test_validation.py`, `tests/test_packet.py`, `tests/test_engine.py` (replace), `tests/test_evidence.py`, `tests/test_calculations.py`, `tests/test_demo.py`, `tests/conftest.py` |
| Providers | `providers.py`, `cli_providers.py`, `registry.py`, `tests/test_providers.py`, `tests/test_cli_providers.py`, `tests/test_registry.py`, `tests/fake_clis/` |
| Interface | `mcp_server.py`, `jobs.py`, `cli.py`, `tests/test_jobs.py`, `tests/test_mcp.py`, `tests/test_cli.py` |
