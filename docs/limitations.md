# Limits and non-goals

This release is a tested reference implementation, not a validated decision-quality system. No benchmark establishes improved recommendations, lower hallucination rates or superior real-world outcomes. The offline example exercises software behavior only.

- Source fingerprints detect changed bytes, not incorrect facts or biased evidence selection. A locator matching text is not semantic entailment.
- Initial request isolation is enforced in the application; model cognition, provider state and training dependence are outside it. Different model labels do not prove independent reasoning.
- Prompt injection remains possible. Source text is not executed by the host and no model tools are supplied, but a model may still obey malicious text.
- Full context does not guarantee recall, attention, reasoning fidelity or resistance to framing. The byte-based token estimate is approximate. Set budgets conservatively for the actual model, including output room.
- Arithmetic checks cover declared operations and units. They do not audit all numerical prose, causal assumptions, missing costs, probability estimates or equivalent duplicate terms with different IDs.
- Structured numeric claims must match computed values exactly, including all 28 significant digits of a repeating division. A live model that rounds such a value fails the run; there is no tolerance or repair step. Prefer calculations whose results are exact, or cite rounded figures only in prose (which is not checked).
- `verify` replays with the currently installed code. Changing prompts, schemas, limitations text or rendering makes earlier runs fail replay; `same_code` reports the fingerprint difference but there is no versioned replay.
- Adversarial review and synthesis are fallible model judgments. The framework neither votes nor proves a recommendation optimal; a synthesizer could still overvalue consensus.
- Live adapters are a small compatible subset, not complete SDK integrations. No streaming, retries, rate scheduler, automatic repair, model-capability discovery, authenticated proxy support or paid live-model validation is provided. Some models do not accept the chosen JSON/output flags (for example, some OpenAI-compatible models require `max_completion_tokens` instead of `max_tokens`). The Anthropic-compatible adapter relies on the prompt for JSON; a reply wrapped in a Markdown code fence fails parsing and the run.
- No import pipeline, source redaction service, vector retrieval, provider retention control, model weights attestation or external truth verification is implemented.
- Run stores contain input text and provider responses. They are not encrypted. POSIX modes do not translate into a full cross-platform ACL policy; Windows deployment needs separate hardening.
- Hashes and read-only modes are not signatures or write-once storage. Abrupt termination may leave incomplete artifacts. There is no resumable transaction protocol or concurrent modification defense against a malicious local owner.

Useful next work includes model-specific tokenizer plugins, semantic citation audits evaluated on synthetic adversarial fixtures, signed external run attestations, richer accounting identities and separately authorized live integration testing. Each would require its own threat model and tests; none is advertised as present.
