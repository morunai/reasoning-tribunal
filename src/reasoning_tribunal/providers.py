"""Stateless providers. No tools, filesystem handles, conversation IDs or retries."""

import json
import os
from dataclasses import dataclass
from typing import Protocol
from urllib.parse import urlsplit

import httpx

from .evidence import TribunalError, canonical
from .models import ModelSpec, RunConfig


@dataclass(frozen=True)
class Request:
    role: str
    system: str
    user: str

    def payload(self):
        return {"role": self.role, "system": self.system, "user": self.user}


class Provider(Protocol):
    def complete(self, spec: ModelSpec, request: Request, config: RunConfig) -> str: ...


class MockProvider:
    """Fixed fixtures, not simulated empirical evidence or model independence."""

    def complete(self, spec: ModelSpec, request: Request, config: RunConfig) -> str:
        data = json.loads(request.user)
        packet = data["evidence"]["packet"]
        alternatives = [a["id"] for a in packet["alternatives"]]
        facts = [e["id"] for e in packet["evidence"] if e["kind"] != "unknown"]
        assumptions = [e["id"] for e in packet["evidence"] if e["kind"] == "assumption"]
        if request.role == "assessment":
            chosen = alternatives[1] if "cost" in spec.model else alternatives[-1]
            return canonical(
                {
                    "recommended_alternative": chosen,
                    "justification": "SIMULATED FIXTURE: this scripted choice demonstrates disagreement; it is not an evaluated recommendation.",
                    "supporting_evidence_ids": facts[:2],
                    "assumption_ids": assumptions,
                    "strongest_counterargument": "Migration effort and future workload estimates may be wrong; retaining the existing system may be better.",
                    "material_uncertainties": [
                        "No real workload, vendor quote or load test exists in this synthetic case."
                    ],
                    "decision_changing_conditions": [
                        "A measured workload or a different control preference changes the trade-off."
                    ],
                    "confidence": "low",
                    "limitations": ["Deterministic mock; no LLM was called."],
                    "numeric_claims": [
                        {"calculation_id": c["id"], "value": c["value"], "unit": c["unit"]}
                        for c in data["calculations"]
                    ],
                }
            )
        if request.role == "review":
            return canonical(
                {
                    "findings": [
                        {
                            "category": "shared_bias",
                            "target_assessor": None,
                            "evidence_ids": facts[:1],
                            "severity": "warning",
                            "explanation": "SIMULATED: both assessments share invented inputs; fixture agreement would not corroborate them.",
                        },
                        {
                            "category": "values",
                            "target_assessor": None,
                            "evidence_ids": [],
                            "severity": "warning",
                            "explanation": "SIMULATED: cost and operational control have no agreed priority; arithmetic alone cannot select an alternative.",
                        },
                        {
                            "category": "arithmetic",
                            "target_assessor": None,
                            "evidence_ids": [],
                            "severity": "info",
                            "explanation": "SIMULATED: deterministic costs exclude unpriced incidents and engineering opportunity cost.",
                        },
                    ],
                    "limitations": ["Scripted critique, not independent adversarial reasoning."],
                }
            )
        choices = [
            item["assessment"]["recommended_alternative"] for item in data["sealed_assessments"]
        ]
        return canonical(
            {
                "recommendation": None,
                "rationale": "SIMULATED: these scripted fixtures do not establish a justified decision. No majority-vote selection is performed.",
                "agreements": [
                    "Both fixtures use the same frozen evidence and deterministic calculation results."
                ],
                "disagreements": [
                    "Scripted fixture choices differ: "
                    + ", ".join(str(choice) for choice in choices)
                    if len(set(choices)) > 1
                    else "No choice disagreement in these fixtures; agreement is not independent evidence."
                ],
                "strongest_unresolved_counterargument": "The legacy system may remain adequate; new development and vendor risks are unmeasured.",
                "reversal_conditions": [
                    "Measure workload and incident costs; explicitly decide the value of operational control."
                ],
                "limitations": [
                    "No genuine model assessment or decision-quality experiment was performed."
                ],
            }
        )


def validate_endpoint(url: str) -> str:
    parsed = urlsplit(url)
    local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    if parsed.username or parsed.password or parsed.query or parsed.fragment or not parsed.hostname:
        raise TribunalError("Provider URL must not contain credentials, queries or fragments")
    if parsed.scheme != "https" and not (parsed.scheme == "http" and local):
        raise TribunalError("Provider requires HTTPS (HTTP allowed only on loopback)")
    return url.rstrip("/")


class HTTPProvider:
    def __init__(self, transport: httpx.BaseTransport | None = None):
        self.transport = transport

    def complete(self, spec: ModelSpec, request: Request, config: RunConfig) -> str:
        if spec.provider == "openai":
            base = validate_endpoint(spec.base_url or "https://api.openai.com/v1")
            env = spec.api_key_env or "OPENAI_API_KEY"
            endpoint = base + "/chat/completions"
        else:
            base = validate_endpoint(spec.base_url or "https://api.anthropic.com/v1")
            env = spec.api_key_env or "ANTHROPIC_API_KEY"
            endpoint = base + "/messages"
        key = os.environ.get(env)
        if not key:
            raise TribunalError(f"Missing credential environment variable: {env}")
        headers = {"Content-Type": "application/json"}
        if spec.provider == "openai":
            headers["Authorization"] = f"Bearer {key}"
            body = {
                "model": spec.model,
                "messages": [
                    {"role": "system", "content": request.system},
                    {"role": "user", "content": request.user},
                ],
                "max_tokens": config.output_token_budget,
                "response_format": {"type": "json_object"},
            }
        else:
            headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
            body = {
                "model": spec.model,
                "system": request.system,
                "messages": [{"role": "user", "content": request.user}],
                "max_tokens": config.output_token_budget,
            }
        try:
            with httpx.Client(
                timeout=config.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
                trust_env=False,
            ) as client:
                with client.stream("POST", endpoint, headers=headers, json=body) as response:
                    if response.status_code != 200:
                        raise TribunalError(
                            f"Provider HTTP status {response.status_code}; response body withheld"
                        )
                    raw = bytearray()
                    for chunk in response.iter_bytes():
                        raw.extend(chunk)
                        if len(raw) > 2_000_000:
                            raise TribunalError("Provider response exceeds byte limit")
            result = json.loads(raw)
            if spec.provider == "openai":
                choice = result["choices"][0]
                if choice["finish_reason"] != "stop":
                    raise TribunalError("Provider output incomplete or refused")
                output = choice["message"]["content"]
            else:
                if result["stop_reason"] != "end_turn":
                    raise TribunalError("Provider output incomplete or refused")
                output = "".join(
                    block["text"] for block in result["content"] if block["type"] == "text"
                )
            if not isinstance(output, str) or not output:
                raise TribunalError("Provider returned empty/non-text output")
            return output
        except httpx.HTTPError as exc:
            # Do not log URLs, headers, body or exception strings that may expose secrets.
            raise TribunalError("Provider transport failure; details withheld") from exc
        except (KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
            raise TribunalError("Provider returned an incompatible response envelope") from exc


class Router:
    def __init__(self):
        self.mock = MockProvider()
        self.http = HTTPProvider()

    def complete(self, spec, request, config):
        provider = self.mock if spec.provider == "mock" else self.http
        return provider.complete(spec, request, config)
