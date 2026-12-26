# Threat model

## Assets and trust boundaries

Protect original evidence bytes, classification/provenance, blind initial request construction, arithmetic, sealed outputs and credentials. The operator explicitly selects input files and authorizes live endpoints. This is a single-user local process. Python code, installed dependencies, custom provider implementations and the local OS owner are trusted. LLM output, evidence text and HTTP response bodies are untrusted.

| Threat | Implemented control | Residual risk |
|---|---|---|
| Evidence changes between rounds | Unique snapshots, source hashes, no resume/overwrite; verify replays from snapshots | A malicious owner can replace the entire coherent run |
| Path traversal or secret-file ingestion | Canonical relative source paths, containment, no symlinked components, explicit source list | Filesystem races and malicious local owners are outside the boundary |
| Prior assessor contamination | Same immutable initial request, no peer fields, stateless calls, no tools, initial sealing barrier | Shared training/provider behavior and malicious provider code remain possible |
| Source prompt injection | Treat-as-data instructions, typed output, no host eval or model tools | The model may still distort its answer |
| Invented arithmetic | Deterministic operations, dimensions, exact structured numeric checks | Incorrect inputs and unsupported numbers in prose remain possible |
| Duplicate costs | Opt-in additive component overlap detection | Renamed or algebraically equivalent costs may pass |
| Oversized input/output | 1 MB/file, 8 MB input, bounded request admission, 2 MB provider output | Parser CPU attacks, heuristic token error, resource exhaustion before process isolation |
| Credential leakage | Keys only from explicit environment variables, no .env auto-load, sanitized errors; no header/body logs | Provider responses could echo sensitive input; run files need protection |
| Credential-bearing URL or redirect | HTTPS except loopback, no URL userinfo/query/fragment, redirects disabled | Configured endpoints are trusted; DNS compromise and malicious allowed endpoints are not prevented |
| Proxy inheritance | HTTP client uses `trust_env=False` | Enterprise proxies require a separately designed integration |
| Provider failure or truncation | Timeout, non-success/stop-reason rejection, no retry, failed manifest | Costs may already have been incurred; hard termination can leave no manifest |
| Misleading consensus | No vote-selection code; preserved reports and dissent; null synthesis valid | A model synthesizer can ignore instructions or fabricate agreement |
| Unsafe report display | HTML/Markdown escaping and ASCII control rendering; no generated HTML execution | Unicode display spoofing and downstream renderers need their own display policy |
| Public data leak | Synthetic fixture policy, ignored run store and secrets, explicit package allowlist, release-audit script | Heuristic scanning cannot establish absence of all personal/confidential data |

## Operational guidance

Inspect sources and endpoint configuration before `--online`. All declared source text is sent, not only cited lines. Keep credentials out of packet content. Do not share raw runs without reviewing them. Use OS disk protection and appropriate backups. If hostile local users or untrusted plugins are in scope, run under a separate account/container and use external signed manifests; the application is not that sandbox.

No web access, account import, shell execution, email or publication tool is exposed to models. The HTTP adapter only posts to the explicit provider endpoint. Users remain responsible for their chosen provider's data policies. Git ignores do not erase already committed files, and release scanning is not a privacy proof.
