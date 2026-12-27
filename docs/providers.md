# Providers

A provider is what a participant runs on. This page covers what each one needs, how the model CLIs are isolated, and what has been tested. `uv run tribunal providers` shows which CLIs are usable on your machine without sending anything to a model.

| Name | Needs | Model if you name none | Tested live |
|---|---|---|---|
| `claude` | Claude Code CLI, logged in | The one in your Claude Code settings | Yes, 2.1.358 |
| `codex` | Codex CLI, logged in | The one in your Codex configuration | Yes, 0.177.4 |
| `gemini` | Gemini CLI, logged in | The one in your Gemini settings | **Never** |
| `openai:<model>` | `OPENAI_API_KEY` | none; a model is required | **Never** |
| `anthropic:<model>` | `ANTHROPIC_API_KEY` | none; a model is required | **Never** |
| `mock` | nothing | a script | not applicable |

Live tests used small synthetic input. [validation.md](validation.md) has the record.

## Choosing participants

Give two to six names, as `participants` in an MCP call or `--participants claude,codex` on the command line. Without names, every allowed and installed CLI takes part. A name may be repeated, with different models if you like: `claude:opus,claude:sonnet`.

The first participant's provider and model also act as synthesizer, the second's as auditor of the synthesis. The report states this overlap. So the order matters: with `claude,codex`, Claude consolidates and Codex audits.

If the first two names are the same provider and model, that model audits its own synthesis. The report then says that the audit is not independent, and the summary has `audit_independent: false`. `true` in that field means only that the two are not known to be the same model.

Providers have to be permitted: by `--providers` when the MCP server starts, or by `--allow-remote` on the command line.

## The model CLIs

Each call starts the CLI once, in a new empty directory, with your existing login. The aim is a participant that sees the request and nothing else:

- **Environment.** The child gets a short list of variables: `PATH`, `HOME`, locale, the CLIs' own configuration directories, and proxy and certificate settings. API keys in your environment are withheld. Proxy variables can contain credentials, and they are passed.
- **Tools.** Switched off as far as the CLI allows. A reply is discarded if the CLI's output shows that a tool was used. For Claude Code and Codex every output line must be a readable JSON object, and unknown kinds of events are searched for signs of tool use. A new kind of event with an unfamiliar name could still pass.
- **Your setup.** MCP servers, hooks, project instructions and memory are left out. Your configured model is read and passed on explicitly.
- **Flags.** Only flags that the installed version lists are used. If a required one is missing, the CLI is reported as unavailable.
- **Trust.** The CLI runs as you. The engine does not sandbox it, and relies on it to honour its own switches.
- **Stopping.** The CLI runs in its own process group, which is killed at the deadline, on cancellation and on shutdown.

### Claude Code

It runs with no built-in tools and no saved session, and the reply schema is enforced by the CLI. It has to report which model wrote each message. The call fails if it does not, or if the model is not the requested one. Usable model names are full names (`claude-...`) and `fable`, `opus`, `sonnet` and `haiku`. Aliases that stand for different models at different times are refused.

With a subscription login, Claude Code adds your account's email address and today's date to its requests. No supported switch leaves the address out.

It is unavailable if your settings or environment point it at a custom endpoint, a cloud platform or a key helper. An isolated call would ignore those and send your text somewhere else.

### Codex

It has no single switch for tools, so they are disabled one by one, and its read-only sandbox stays on underneath. A few inert orchestration tools remain listed in the request.

Codex does not report which model answered. The record holds the requested model and says that none was reported. If Codex announces that it rerouted the request to another model, the call fails.

It is unavailable if your global `AGENTS.md` or `AGENTS.override.md` has content, since Codex would add that to every request, or if a custom endpoint is configured. `OPENAI_BASE_URL` in the environment counts as one. With Codex 0.177.4 that variable was seen to have no effect, and the refusal is kept as a precaution.

### Gemini

The adapter follows the published documentation. It has only been run against a fake, because the CLI was not installed on the development machine. Expect that it may need changes. It has no option for a system prompt or a reply schema, so both go into the prompt.

## HTTP APIs

`openai` posts to `/chat/completions` in JSON mode, `anthropic` to `/messages`. Both have only been tested against fake transports and local test servers. Keys are read from the environment, never from a file, and are not stored. The URL must use HTTPS except on this machine; redirects and proxy settings are not followed.

Known gap: the OpenAI adapter sends `max_tokens`. A model that accepts only `max_completion_tokens` will fail with HTTP 400.

This command calls a real API and has not been run:

```sh
uv run tribunal ask "Is this plan sound?" --context-file plan.md \
  --participants openai:YOUR_MODEL,anthropic:YOUR_MODEL --allow-remote
```

### Other endpoints and settings

A custom `base_url`, another key variable, reasoning effort, timeouts and separate synthesizer or auditor models can be set only from Python:

```python
from pathlib import Path

from reasoning_tribunal.contracts import Case, ParticipantSpec, Settings
from reasoning_tribunal.protocol import run_inquiry, validate_case


def local(name, model):
    return ParticipantSpec(
        id=name,
        provider="openai",
        model=model,
        base_url="http://localhost:8000/v1",
        api_key_env="LOCAL_KEY",
    )


settings = Settings(
    participants=[local("one", "model-a"), local("two", "model-b")],
    synthesizer=local("editor", "model-a"),
    auditor=local("auditor", "model-b"),
)
case = Case(question="Should we adopt event sourcing for the billing ledger?")

print(validate_case(case, settings))  # checks everything that needs no model
# folder = run_inquiry(case, settings, Path("runs"))  # calls the models
```

An API on your own machine is still recorded as a remote provider, because the program cannot know where it forwards the text.

## The mock

`mock` follows every rule of the protocol with fixed text. It exists to show and test the machinery, its synthesis never gives an answer, its audit never objects, and it cannot be mixed with real participants. `mock` alone becomes two scripted participants that lean different ways.
