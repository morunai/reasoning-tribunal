# Provider configuration

The default config is in `models.default_config()`: two assessor fixtures, one critique fixture and one synthesis fixture. No network is used. Mock labels are explicit in run metadata and reports. All mocks are scripted and do not constitute independent reasoning.

For remote inference create a local `providers.json` (model IDs are operator-supplied, not discovered):

```json
{
  "assessors": [
    {"id": "model_one", "provider": "openai", "model": "YOUR_CHAT_JSON_MODEL"},
    {"id": "model_two", "provider": "anthropic", "model": "YOUR_MESSAGES_MODEL"}
  ],
  "reviewer": {"id": "critic", "provider": "anthropic", "model": "YOUR_MESSAGES_MODEL"},
  "synthesizer": {"id": "editor", "provider": "openai", "model": "YOUR_CHAT_JSON_MODEL"},
  "input_token_budget": 64000,
  "output_token_budget": 4096,
  "timeout_seconds": 60
}
```

Export `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` through your shell or secret manager. The application neither reads credential stores nor automatically loads `.env`. `api_key_env` overrides the environment-variable name; its value is never stored in configuration. Do not put keys into model names, prompts or endpoint URLs.

```sh
tribunal validate examples/queue-migration --config providers.json
tribunal run examples/queue-migration --config providers.json --online
```

A custom `base_url`, including `/v1` if needed, supports compatible deployments; it is not automatically validated against a vendor allowlist. It must use HTTPS except loopback HTTP and contain no userinfo/query/fragment. `--online` authorizes sending the selected packet to **every configured endpoint**; review that configuration carefully. Mixed mock/live runs are rejected.

## Implemented wire protocols

- OpenAI-compatible: POST `BASE/chat/completions`, Bearer authentication, system/user messages, `response_format: {"type":"json_object"}`, `max_tokens`. Only a `stop` finish reason is accepted. Models requiring other flags or a Responses API endpoint need another adapter.
- Anthropic-compatible: POST `BASE/messages`, `x-api-key`, API version `2023-06-01`, system text, one user message, `max_tokens`. Only `end_turn` is accepted. JSON is requested in the prompt and validated locally; provider-side schema enforcement is not claimed.

Model-visible initial text is identical across providers; wire framing and provider policies differ. No tool calls, private chain-of-thought, chat resumption, external memory or model-to-model messaging are requested. The adapter captures textual answers and requested models, not hidden reasoning or attested backend model revisions. HTTP metadata such as token billing usage is not used for correctness claims.

HTTP tests use in-process fake transports: success, truncation, redirect refusal, HTTP errors and timeout. No real API call or compatibility guarantee for every model is claimed. There are no automatic retries or JSON-repair loops; inspect a failed run and start a new one after correcting configuration or inputs.

Primary API references: [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create), [OpenAI JSON mode](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create). Endpoint/model support can evolve independently of this package.
