import json

import httpx
import pytest

from reasoning_tribunal.evidence import TribunalError
from reasoning_tribunal.models import ModelSpec, default_config
from reasoning_tribunal.providers import HTTPProvider, Request, validate_endpoint


@pytest.mark.parametrize("provider", ["openai", "anthropic"])
def test_provider_envelopes_and_stateless_messages(monkeypatch, provider):
    monkeypatch.setenv("TEST_PROVIDER_KEY", "fake-key-only-for-transport-test")
    seen = []

    def handler(request):
        seen.append(json.loads(request.content))
        if provider == "openai":
            assert request.headers["authorization"] == "Bearer fake-key-only-for-transport-test"
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {"finish_reason": "stop", "message": {"content": '{"result":"ok"}'}}
                    ]
                },
            )
        assert request.headers["x-api-key"] == "fake-key-only-for-transport-test"
        return httpx.Response(
            200,
            json={
                "stop_reason": "end_turn",
                "content": [{"type": "text", "text": '{"result":"ok"}'}],
            },
        )

    spec = ModelSpec(
        id="test",
        provider=provider,
        model="configured-model",
        base_url="https://provider.example/v1",
        api_key_env="TEST_PROVIDER_KEY",
    )
    adapter = HTTPProvider(httpx.MockTransport(handler))
    request = Request("assessment", "JSON instructions", "frozen evidence")
    assert json.loads(adapter.complete(spec, request, default_config())) == {"result": "ok"}
    assert json.loads(adapter.complete(spec, request, default_config())) == {"result": "ok"}
    assert seen[0] == seen[1]
    assert "tools" not in seen[0]
    assert "previous_response_id" not in seen[0]


@pytest.mark.parametrize("status", [301, 400, 401, 429, 500])
def test_http_failures_sanitized_and_not_retried(monkeypatch, status):
    monkeypatch.setenv("OPENAI_API_KEY", "fake-secret")
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(
            status, text="private-server-body", headers={"Location": "https://elsewhere.example"}
        )

    spec = ModelSpec(id="test", provider="openai", model="test-model")
    with pytest.raises(TribunalError) as error:
        HTTPProvider(httpx.MockTransport(handler)).complete(
            spec, Request("assessment", "JSON", "data"), default_config()
        )
    assert "private-server-body" not in str(error.value)
    assert "fake-secret" not in str(error.value)
    assert len(calls) == 1


@pytest.mark.parametrize("provider", ["openai", "anthropic"])
def test_truncation_refused(monkeypatch, provider):
    monkeypatch.setenv("OPENAI_API_KEY", "fake-secret")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "fake-secret")
    result = (
        {"choices": [{"finish_reason": "length", "message": {"content": "{}"}}]}
        if provider == "openai"
        else {"stop_reason": "max_tokens", "content": []}
    )
    adapter = HTTPProvider(httpx.MockTransport(lambda _: httpx.Response(200, json=result)))
    with pytest.raises(TribunalError, match="incomplete"):
        adapter.complete(
            ModelSpec(id="test", provider=provider, model="test-model"),
            Request("assessment", "JSON", "data"),
            default_config(),
        )


def test_timeout_sanitized(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake-secret")

    def handler(request):
        raise httpx.ReadTimeout("private detail", request=request)

    with pytest.raises(TribunalError, match="details withheld"):
        HTTPProvider(httpx.MockTransport(handler)).complete(
            ModelSpec(id="test", provider="openai", model="test"),
            Request("assessment", "JSON", "data"),
            default_config(),
        )


@pytest.mark.parametrize(
    "url",
    [
        "http://remote.example/v1",
        "https://key@provider.example",
        "https://provider.example?key=x",
        "file:///tmp/data",
        "https://provider.example/#secret",
    ],
)
def test_endpoint_safety(url):
    with pytest.raises(TribunalError):
        validate_endpoint(url)


def test_loopback_http_allowed():
    assert validate_endpoint("http://127.0.0.1:8080/v1/") == "http://127.0.0.1:8080/v1"


def test_missing_credential_fails_without_request(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    def handler(_):
        pytest.fail("must not send a request")

    with pytest.raises(TribunalError, match="Missing credential"):
        HTTPProvider(httpx.MockTransport(handler)).complete(
            ModelSpec(id="test", provider="openai", model="test"),
            Request("assessment", "JSON", "data"),
            default_config(),
        )
