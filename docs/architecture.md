# Architecture

Reasoning Tribunal is one synchronous Python process with a typed Typer CLI. Pydantic defines packet, configuration and response contracts. A small provider protocol separates transport from workflow. There is no agent framework, vector store, background daemon, implicit account access or shared conversation memory.

## Boundaries

```mermaid
sequenceDiagram
    participant H as CLI / human
    participant E as Evidence loader
    participant C as Calculator
    participant O as Orchestrator
    participant P as Stateless providers
    participant F as Local artifacts
    H->>E: Explicit packet path
    E->>E: Validate categories, paths, lineage, excerpts
    E->>C: Typed numeric inputs and graph
    C-->>O: Deterministic results with input classifications
    O->>F: Original bytes, normalized evidence, config
    loop Each assessor; identical initial system/user content
        O->>O: Check complete request budget
        O->>F: Freeze request
        O->>P: New request, no peer outputs or tools
        P-->>O: Concise structured justification
        O->>O: Validate IDs, assumptions, structured numbers
        O->>F: Seal raw and parsed output
    end
    O->>F: Initial barrier complete
    O->>P: Challenge all sealed assessments
    P-->>O: Structured findings
    O->>P: Synthesize evidence, assessments and findings
    P-->>O: Recommendation or null; preserve dissent
    O->>F: Markdown, JSON, events, hash manifest
    H->>O: verify run-id
    O->>O: Replay without model calls
```

`evidence.py` reads only the explicitly selected packet and declared sources. `calculations.py` evaluates a graph of basic arithmetic operations. `prompts.py` constructs role-specific requests and admits their complete context. `engine.py` owns phase order, snapshotting, validation and verification. `providers.py` contains transport and deterministic fixtures. `report.py` renders escaped Markdown. `cli.py` controls commands, safe errors and explicit network permission.

## Independence: what the application enforces

For a given run every initial assessor receives the exact same `Request.system` and `Request.user`. The provider request changes only to identify the configured model and provider envelope. The initial content has no assessor identity, peer output or earlier run artifact. The orchestrator makes no retrieval or filesystem tool available to providers. Each HTTP call is stateless: no conversation continuation identifier is sent. Initial calls are sequential for simple failure handling; concurrent execution is unnecessary to preserve this boundary.

Each raw response and validated assessment is written before the next phase. No review or synthesis request is constructed before **all** initial assessments are sealed. If any fails, the run fails; the application never replaces the missing assessment or silently continues with fewer reviewers. A test spies on the actual provider boundary and checks byte-identical initial requests and the phase barrier.

This is request isolation, not independent empirical evidence. Providers may share training data, biases or infrastructure. A malicious custom provider can violate the Python protocol's intent; plugins are trusted code. Hosted providers may apply policies or retain data outside this application's visibility. A model can follow injected instructions in source text despite the prompt. Offline fixtures have no genuine reasoning independence at all.

## Context integrity without retrieval

The full normalized packet, original packet text and every declared source text are included. The duplicate representation is deliberate: schemas make validation practical while the raw text preserves original wording, Markdown body and unmodeled context. It costs context capacity. Only bounded small cases are supported.

Admission uses UTF-8 byte length of the complete system and user strings plus a 512-unit framing reserve. This is a conservative **heuristic**, not an exact token count or a universal upper bound. Input and output budgets are separate; operators must leave room for both inside the selected model's context limit. Admission is checked for assessment, review and synthesis, including schemas and peer reports. Oversize requests fail without truncation, summarization or RAG. `validate` can only check the initial request, because later model outputs do not yet exist.

A complete packet removes a retrieval-selection variable; it does not prove that the packet itself is complete or that the model uses all of it. RAG is a reasonable future option for larger corpora, but would add retrieval versioning, selection and citation responsibilities. No RAG capability is implemented or claimed here.

## Artifact lifecycle and failure behavior

Run directories have unpredictable IDs and exclusive creation. Input bytes, prompts and raw outputs are saved once. Files are written with exclusive creation and set to owner-read-only after writing; run directories are owner-only on POSIX systems. These modes prevent casual accidents, not owner tampering. Original source files are never rewritten.

Failures preserve artifacts and a failed manifest with a sanitized exception class. Provider HTTP status, timeout, malformed JSON, incompatible schema, invalid citations, incorrect structured numeric claims and later context overflow all fail the run. No retries occur, avoiding ambiguous duplicate charges. An abrupt kill or disk failure may leave an incomplete directory without a final manifest; this cannot be verified or displayed as a completed report. Recovery means creating a new run.

`verify` checks the file inventory and SHA-256 hashes, reloads frozen inputs, recomputes arithmetic and complete requests, revalidates raw responses, checks phase events/call metadata and reproduces JSON/Markdown reports. It does not call providers. A failed run can only return `failed-run-artifacts-intact`, not a verified decision.

## Reproducibility

Source bytes, normalized evidence, arithmetic, requests and fixed mock responses are deterministic for fixed software/configuration. UUIDs, start times, Python version and source-code fingerprints differ by run/environment. The committed expected report normalizes only the random run ID. The lockfile captures a dependency environment; the manifest records Python/application versions and package source fingerprints.

Live inference is not promised to be reproducible. Requested model names are recorded, but the adapter does not attest the provider's actual weights, hidden policies, routing, training overlap or server-side model revision. There is no seed-based reproducibility claim. Verification establishes internal consistency with retained artifacts, not authenticity: an attacker able to replace the whole manifest and coherent artifacts can create another consistent run. Use externally retained hashes or signatures for stronger assurance.
