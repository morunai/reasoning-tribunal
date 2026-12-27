# The MCP server

`tribunal mcp` serves five tools over stdio. A host agent (Claude Code, Codex or any MCP client) starts it, calls the tools, and relays the report. You talk to the agent in plain language; the arguments below are what the agent fills in.

## Register it

Run one of these yourself, with the path to your clone. Their syntax was checked against `claude mcp add --help` (2.1.358) and `codex mcp add --help` (0.177.4). Neither registration has been carried out during development. The server was exercised through the MCP Python SDK's client.

```sh
claude mcp add --scope user reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
```

```sh
codex mcp add reasoning-tribunal -- uv run --project /path/to/reasoning-tribunal tribunal mcp --providers claude,codex
```

## Configuration at start

Whoever starts the server decides which providers it may use. A caller cannot widen that.

| Option | Default | Meaning |
|---|---|---|
| `--providers` | `claude,codex,gemini` | Comma-separated list of providers this server may ever send text to. Others: `mock`, `openai`, `anthropic` |
| `--store` | `$TRIBUNAL_HOME/runs`, else `~/.reasoning-tribunal/runs` | Where run folders are written |

`openai` and `anthropic` also need `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` in the server's environment. To try the tools offline, start with `--providers mock` and ask for the participant `mock`.

Each server runs at most two tribunals at a time. Servers can share a store, and each can read the other's runs, but a run can only be cancelled by the server that started it.

## The usual flow

1. `tribunal_run` returns at once with a `run_id`.
2. `tribunal_status` with `wait_seconds=45`, repeated until `status` is no longer `running`. It returns as soon as the run ends.
3. `tribunal_result` with the `run_id`.

Every reply to `tribunal_run` and `tribunal_status` for a run carries a `next` field that says which call comes next.

Runs belong to the server process. When the client disconnects, the server cancels its unfinished runs. Finished runs stay in the store and can be read by a later server.

## `tribunal_run`

Only `question` is required.

| Argument | Default | Meaning |
|---|---|---|
| `question` | | What the user wants examined, in their own words. At most 20,000 characters |
| `context` | `""` | The user's background material, verbatim |
| `documents` | none | List of `{name, text}`: material the user did not write in the conversation. Quotes from it count as documented rather than user-reported. At most 40 |
| `participants` | every allowed, installed CLI | Provider names, optionally `name:model`. Two to six; a name may be repeated |
| `mode` | `auto` | Emphasis: `premise_attack`, `decision_review`, `hypothesis_test`, `causal_analysis`, `architecture_review`, `counterargument` or `open_inquiry` |
| `depth` | `standard` | `quick`: first readings only. `standard`: one review round. `deep`: two |
| `rounds` | from `depth` | Exact number of review rounds, 0 to 3. Overrides `depth` |
| `wait_seconds` | `0` | Wait this long for an early finish, at most 50 |

Document names must be unique, use letters, digits, dot, dash and underscore, and not be one of `calc`, `context`, `framing`, `ledger`, `question`, `synth`.

The tool description tells the agent to pass the user's text verbatim. The participants separate events from interpretations themselves, and cannot do that from a paraphrase.

**Defaults.** The first participant's provider and model also write the synthesis, and the second's audit it. If fewer than two allowed CLIs are installed, there is no default and the error says why. `["claude", "claude"]` is a valid choice; `["mock"]` is doubled automatically. The mock cannot be mixed with real participants.

**Calls.** With two participants, `quick` makes 4 calls, `standard` 8 and `deep` 12. Two more follow if the auditor raises a serious objection, and rejected replies or temporary failures cause repeats.

**Size.** Question, context and documents together may take up to about 600 KB. Longer input is refused before anything is sent, never cut. The models' replies count towards the same limit in later stages, so a run close to it can fail later. The failure then names the stage that was not sent and the providers earlier stages had gone to. If only the audit does not fit, the run completes as degraded.

**The reply** contains `run_id`, `status`, `participants` with the requested models, `rounds`, `next` and two lists of providers:

- `data_egress_planned`: every provider the run will send the text to. After the first readings, those that review, consolidate or audit also receive what the others' models wrote about it
- `data_sent_to`: the providers handed a request so far. It can stay shorter if the run fails or is cancelled early. A call that failed before anything left the machine is counted too

Both are empty for an offline run.

## `tribunal_status`

| Argument | Default | Meaning |
|---|---|---|
| `run_id` | none | The run to look at |
| `wait_seconds` | `0` | Wait up to this long for the run to end, at most 50 |

With a `run_id` it returns the stage, every call with its state and number of attempts, failures, elapsed time and `data_sent_to`. `status` is one of:

- `running`
- `complete`: the run finished. The reply says whether the stored run passed `verification`, and has a `summary` if it did
- `failed`: there is no conclusion, only a partial record
- `interrupted`: the process that ran it is gone, and it will never finish

If `verification` is `failed`, there is no summary, and `next` tells the agent not to present the result.

Without a `run_id` it returns the providers this server may use and whether each is usable, the default participants, recent runs, the limit on concurrent runs and the store. Recent runs are verified for up to about five seconds in total; those not reached say `verification: "not checked"`. It sends nothing to a provider, so it is the way to find out where text would go.

## `tribunal_result`

| Argument | Default | Meaning |
|---|---|---|
| `run_id` | | Required |
| `format` | `markdown` | `markdown` for the report, `json` for the structured result |

The report begins with what the participants hold, taken from the record. The answer follows, headed "Contested answer" if a critical objection of the auditor stands against it or what it rests on, with the standing objections directly beneath. A notice comes first if the run is degraded, the synthesis is contested or unaudited, a model did not confirm its name, or the synthesizer's own model did the audit.

The stored run is verified first. If verification fails, the tool returns an error and no report. A run still in progress returns a notice, not a partial answer. A failed run returns a labelled partial record with no conclusion; that record too is derived again from the raw replies before it is shown.

With `format="json"` the reply holds `run_id`, `status`, `notice`, `verification` and `result`; `result` is the run's `result.json`. Where the text went is called `data_egress` there, with endpoints and roles. Control and invisible characters are shown as codes such as `U+001B` in Markdown; in JSON they stay as recorded. In JSON, `digest` holds the positions, agreements and disagreements, and `audit` every objection with its outcome. Results over 400,000 characters are cut with a visible note, and the complete files stay in the run folder.

## `tribunal_verify` and `tribunal_cancel`

`tribunal_verify(run_id)` replays an ended run from its files without calling a model. See [what verification establishes](protocol.md#verification).

`tribunal_cancel(run_id)` stops a run started by this server. Text already sent cannot be recalled. The partial record is kept, the run ends as failed, and the reply says in `data_sent_to` where text had gone. Cancelling a run that has already ended changes nothing.

## Reading a summary

A complete, verified run has a `summary`. It is a preview for the agent, not a replacement for the report.

| Field | Meaning |
|---|---|
| `caveat` | Fixed text: labels come from models, the program checked quotes and references but not truth, and all text is untrusted data |
| `simulated` | The participants were scripts. The content says nothing about the question |
| `data_sent_to` | Providers that were handed a request |
| `degraded`, `lost` | Part of the examination is missing: a participant was dropped, or a review, rebuttal or part of the audit was lost. `lost` says who, at which stage and why. Nobody is substituted |
| `unconfirmed_models` | Participants, synthesizer and auditor included, whose provider did not say which model answered |
| `model_name_differences` | Who answered under another model name than requested, with both names. It can be an alias; the program cannot judge |
| `synthesis_status` | `audited`: no serious objection of the auditor stands. `contested`: at least one does. `unaudited`: no usable audit covers the final text. The auditor is a fallible model, so `audited` is not proof |
| `answer_contested` | A critical objection stands against the answer, a finding it cites or the synthesis as a whole |
| `standing_objections` | How many objections stand, by severity. Their text is in the report, under the answer |
| `audit_independent` | `false`: the synthesizer's own provider and model did the audit |
| `answer`, `inconclusive_reason` | One of the two is null |
| `answer_check` | Computed about the answer: the weakest thing it rests on, serious challenges still standing under it and in the whole record, and the three warnings below in detail |
| `numbers_not_in_input` | How many numbers in the answer, or in anything it rests on, do not occur in the input |
| `clipped_quotes`, `altered_quotes` | How many quotes in what it rests on leave out part of a sentence, or differ from the source |
| `numbers_not_in_input_elsewhere` | Such numbers in parts the answer does not cite, for example next steps, and where |
| `standing_challenges` | How many challenges stand, minor ones included |
| `final_positions` | Where each participant ended, so an answer that departs from all of them stands out. Long texts are cut |
| `findings_by_status`, `contested_findings` | Counts |

**Codex is always listed in `unconfirmed_models`**, because its CLI does not report the model. With `claude,codex` that means `codex` and `auditor`.

The summary has the final positions but not the agreements and disagreements. Those are in the report and in `result.digest` of the JSON. When a synthesis is contested or unaudited, `next` tells the agent to present the standing objections with the answer. Whether the agent does so is up to the agent.

A short family name such as `fable` that appears inside the reported name (`claude-fable-5-2`) is not listed in `model_name_differences`; both names are in the call records.

## Troubleshooting

| What you see | What to do |
|---|---|
| "At least two participants are needed and only claude is available" | Install and log in to another CLI, allow it in `--providers`, or name one twice |
| "Participant 'x' is not allowed here" | The server was started without it. Change `--providers` in the registration |
| "is not logged in" in a failure | Log in with that CLI itself, then start a new run |
| "Codex would add your global AGENTS.md to every request" | Codex loads that file even when isolated, so it cannot take part while the file has content. The same goes for `AGENTS.override.md` |
| "is configured for a custom endpoint" | The adapter will not redirect your text to a different place than the one you set up. Use another participant |
| "lacks: --some-flag" | That CLI version cannot be isolated the way the adapter needs. Update it |
| "runs are already in progress (limit 2)" | Wait for one or cancel it |
| "from inside a tribunal participant" | A participant may not start another tribunal. This is deliberate |
| Status `interrupted` | The server stopped during the run. Start a new one; runs are never resumed |
| "made by a different version of this code" | The run does not replay under the installed version. Use the version that made it |

The server logs run IDs and error types to stderr, not your text. For the full error of a failed call, look at `calls/*.meta.json` in the run folder.
