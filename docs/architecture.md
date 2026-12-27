# Architecture

One Python package with a command line and an MCP server on top of the same engine. There is no database, agent framework or background service. For the rules and stages see [protocol.md](protocol.md).

```mermaid
flowchart LR
    H[Host agent] -->|MCP over stdio| M[mcp_server]
    U[User] --> C[cli]
    M --> J[jobs]
    C --> J
    J --> P[protocol]
    P --> V[prompts and validation]
    P --> R[registry]
    R --> A[cli_providers]
    R --> B[providers: HTTP]
    R --> K[mock]
    P --> F[(run folder)]
```

## Modules

| Module | Responsibility |
|---|---|
| `contracts.py` | Shapes of the input, every model reply, the settings and the provider interface |
| `protocol.py` | The stages, live and replayed; run, verify, load a result |
| `prompts.py` | The request for each role, as a pure function of the record |
| `validation.py` | The rules, the record of who said what, and the trace |
| `quoting.py` | Finding quotes and numbers in the input |
| `result.py`, `report.py` | The structured result, and its rendering as escaped Markdown |
| `artifacts.py`, `status.py` | Writing and hashing run folders; reading progress from them |
| `registry.py` | Which providers are usable; turning names such as `codex` into participants |
| `cli_providers.py` | Claude Code, Codex and Gemini CLIs as isolated subprocesses |
| `providers.py` | OpenAI- and Anthropic-compatible HTTP APIs |
| `mock.py` | The scripted offline participant |
| `jobs.py` | Background runs, cancellation, shutdown |
| `mcp_server.py`, `cli.py` | The two interfaces |
| `packet.py`, `evidence.py`, `models.py` | Reading evidence packets and turning them into an inquiry |
| `calculations.py` | Decimal arithmetic with units |

## Decisions worth knowing

**One driver for running and verifying.** `protocol.py` runs the stages against a port. The live port calls providers and writes files. The replay port returns the stored replies and compares every file the driver would write with the one on disk. There is no second description of the protocol that could drift.

**The record is immutable.** Each accepted reply produces a new record. A request is built only from the record, which is why the same stored replies give the same requests.

<img src="assets/one-way-phases.jpg" alt="Two robots write in separate booths, their sealed envelopes lie in a locked case, and only behind the next gate do a reviewer and a synthesizer look at them" width="100%">

*First readings are sealed before anyone reviews. In the real protocol every participant reviews, not a separate critic, and then answers the challenges aimed at it.*

**Provider output is not trusted, provider programs are.** A provider call runs in a thread that is abandoned shortly after its deadline; the worker itself may go on running. Model CLIs run as you, without a sandbox of ours. Replies of a parallel stage are kept off the disk until the stage is over, so that one participant's program does not find another's. What it returns is text to be validated, and the metadata it reports is cleaned before storage.

**Whole input, no retrieval.** Every participant gets the complete text, so there is no question of which passages were selected. Input that does not fit is refused.

**Consent sits at the edge.** The MCP server's `--providers` and the command line's `--allow-remote` decide where text may go. The job layer checks the list again before it starts a run.

**No recursion.** Model CLIs are started with an environment variable that makes this project refuse to start another run.

## Using the engine from Python

The Python interface allows settings the command line does not expose, such as separate clerk and synthesizer models, timeouts and custom API endpoints. [providers.md](providers.md#other-endpoints-and-settings) has an example. The entry points are `run_inquiry`, `verify_run`, `load_result` and `validate_case` in `protocol.py`. They are not a stable public API.
