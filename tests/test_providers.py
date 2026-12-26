import contextlib
import gzip
import json
import socket
import threading
import time

import httpx
import pytest

from reasoning_tribunal import providers
from reasoning_tribunal.contracts import ParticipantSpec, ProviderError, Request
from reasoning_tribunal.evidence import TribunalError
from reasoning_tribunal.providers import HTTPProvider, same_model, validate_endpoint

REQUEST = Request("assessment", "JSON instructions", "frozen evidence", {"type": "object"})


@pytest.fixture(autouse=True)
def keys(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake-secret")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "fake-secret")


def spec(provider="openai", model="test-model", **fields):
    return ParticipantSpec(id="test", provider=provider, model=model, **fields)


def complete(handler, participant=None, seconds=10, cancel=None):
    transport = httpx.MockTransport(handler) if handler else None
    return HTTPProvider(transport).complete(
        participant or spec(),
        REQUEST,
        deadline=time.monotonic() + seconds,
        cancel=cancel or threading.Event(),
    )


def failure(*args, **kwargs) -> ProviderError:
    with pytest.raises(ProviderError) as error:
        complete(*args, **kwargs)
    assert "private" not in str(error.value)
    assert "fake-secret" not in str(error.value)
    return error.value


class Raw(httpx.SyncByteStream):
    """A body that has not been read yet, as from a socket."""

    def __init__(self, content):
        self.content = content

    def __iter__(self):
        yield self.content


def reply(status=200, *, json_body=None, content=b"", headers=None):
    if json_body is not None:
        content = json.dumps(json_body).encode()
    return httpx.Response(status, headers=headers, stream=Raw(content))


def envelope(provider, text='{"result":"ok"}', finish=None, **extra):
    if provider == "openai":
        choice = {"finish_reason": finish or "stop", "message": {"content": text}}
        return {"choices": [choice]} | extra
    content = [{"type": "text", "text": text}]
    return {"stop_reason": finish or "end_turn", "content": content} | extra


@pytest.mark.parametrize("provider", ["openai", "anthropic"])
def test_provider_envelopes_and_stateless_messages(monkeypatch, provider):
    monkeypatch.setenv("TEST_PROVIDER_KEY", "fake-key-only-for-transport-test")
    seen = []

    def handler(request):
        seen.append(json.loads(request.content))
        if provider == "openai":
            assert request.headers["authorization"] == "Bearer fake-key-only-for-transport-test"
            usage = {"prompt_tokens": 1, "completion_tokens": 2}
        else:
            assert request.headers["x-api-key"] == "fake-key-only-for-transport-test"
            usage = {"input_tokens": 1, "output_tokens": 2}
        return reply(json_body=envelope(provider, model="test-model", usage=usage))

    participant = spec(
        provider, base_url="https://provider.example/v1", api_key_env="TEST_PROVIDER_KEY"
    )
    for _ in range(2):
        result = complete(handler, participant)
        assert json.loads(result.text) == {"result": "ok"}
        assert result.reported_model == "test-model"
        assert result.usage == {"input_tokens": 1, "output_tokens": 2}
    assert seen[0] == seen[1]
    assert "tools" not in seen[0]
    assert "previous_response_id" not in seen[0]


@pytest.mark.parametrize(
    ("status", "kind", "retryable"),
    [
        (301, "transport", False),
        (400, "transport", False),
        (401, "auth", False),
        (429, "transport", True),
        (500, "transport", True),
    ],
)
def test_http_failures_sanitized_and_not_retried(status, kind, retryable):
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(
            status, text="private-server-body", headers={"Location": "https://elsewhere.example"}
        )

    error = failure(handler)
    assert (error.kind, error.retryable) == (kind, retryable)
    assert len(calls) == 1


@pytest.mark.parametrize(("provider", "stop"), [("openai", "length"), ("anthropic", "max_tokens")])
def test_truncation_refused(provider, stop):
    body = envelope(provider, "{}", finish=stop)
    assert failure(lambda _: reply(json_body=body), spec(provider)).kind == "refused"


@pytest.mark.parametrize("body", [b"[]", b"private", b"{}", b'{"choices":[]}', b"[" * 100_000])
def test_unreadable_envelope(body):
    assert failure(lambda _: reply(content=body)).kind == "envelope"


def test_oversized_response(monkeypatch):
    monkeypatch.setattr(providers, "MAX_RESPONSE_BYTES", 100)
    assert failure(lambda _: reply(content=b"x" * 200)).kind == "envelope"


def test_compressed_bodies_are_not_expanded():
    seen = []

    def handler(request):
        seen.append(request.headers["accept-encoding"])
        bomb = gzip.compress(json.dumps(envelope("openai")).encode() + b" " * 1_000_000)
        return reply(content=bomb, headers={"Content-Encoding": "gzip"})

    error = failure(handler)
    assert (error.kind, seen) == ("envelope", ["identity"])
    assert "compressed" in str(error)


def test_environment_proxies_are_ignored(monkeypatch):
    for name in ("no_proxy", "NO_PROXY"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:1")
    monkeypatch.setenv("http_proxy", "http://127.0.0.1:1")
    body = json.dumps(envelope("openai")).encode()
    head = b"HTTP/1.1 200 OK\r\nContent-Length: %d\r\n\r\n" % len(body)
    with slow_server(head + body) as participant:
        assert complete(None, participant).text == '{"result":"ok"}'


def test_transport_failure_and_timeout_sanitized():
    def timeout(request):
        raise httpx.ReadTimeout("private detail", request=request)

    def broken(request):
        raise httpx.ConnectError("private detail", request=request)

    for handler, kind in ((timeout, "timeout"), (broken, "transport")):
        error = failure(handler)
        assert (error.kind, error.retryable) == (kind, True)


@contextlib.contextmanager
def slow_server(head):
    """Accepts one connection, sends `head`, then one byte every 50 ms until told to stop."""
    stop = threading.Event()
    listener = socket.create_server(("127.0.0.1", 0))

    def serve():
        with contextlib.suppress(OSError):
            connection, _ = listener.accept()
            with connection:
                connection.sendall(head)
                while not stop.wait(0.05):
                    connection.sendall(b" ")

    thread = threading.Thread(target=serve, daemon=True)
    thread.start()
    try:
        yield spec(base_url=f"http://127.0.0.1:{listener.getsockname()[1]}/v1")
    finally:
        stop.set()
        listener.close()
        thread.join(5)


@pytest.mark.parametrize(
    "head",
    [b"HTTP/1.1 200 OK\r\nContent-Length: 1000000\r\n\r\n", b"HTTP/1.1 200 OK\r\nX-Slow: "],
    ids=["body", "headers"],
)
def test_slow_drip_stops_at_the_deadline(head):
    with slow_server(head) as participant:
        started = time.monotonic()
        error = failure(None, participant, seconds=0.6)
        assert (error.kind, error.retryable) == ("timeout", True)
        assert time.monotonic() - started < 2
        assert_no_worker_left()


def assert_no_worker_left():
    for _ in range(50):
        if not any(t.name == "tribunal-http" for t in threading.enumerate()):
            return
        time.sleep(0.02)
    pytest.fail("the worker thread of an abandoned call is still running")


def test_silent_server_does_not_keep_the_worker():
    listener = socket.create_server(("127.0.0.1", 0))  # accepts, never answers
    with listener:
        participant = spec(base_url=f"http://127.0.0.1:{listener.getsockname()[1]}/v1")
        cancel = threading.Event()
        threading.Timer(0.3, cancel.set).start()
        assert failure(None, participant, seconds=30, cancel=cancel).kind == "cancelled"
        assert_no_worker_left()


def test_cancel_is_prompt():
    with slow_server(b"HTTP/1.1 200 OK\r\nContent-Length: 1000000\r\n\r\n") as participant:
        cancel = threading.Event()
        threading.Timer(0.3, cancel.set).start()
        started = time.monotonic()
        assert failure(None, participant, seconds=30, cancel=cancel).kind == "cancelled"
        assert time.monotonic() - started < 2


def must_not_send(_):
    pytest.fail("must not send a request")


def test_nothing_is_sent_without_model_key_or_time(monkeypatch):
    cancelled = threading.Event()
    cancelled.set()
    assert failure(must_not_send, cancel=cancelled).kind == "cancelled"
    assert failure(must_not_send, seconds=-1).kind == "timeout"
    assert failure(must_not_send, spec(model=None)).kind == "unavailable"
    unsafe = spec(base_url="http://remote.example/v1")
    assert failure(must_not_send, unsafe).kind == "unavailable"
    monkeypatch.delenv("OPENAI_API_KEY")
    error = failure(must_not_send)
    assert error.kind == "auth"
    assert "Missing credential" in str(error)


def test_different_model_is_rejected():
    body = envelope("openai", model="other-model")
    assert failure(lambda _: reply(json_body=body)).kind == "model_mismatch"


@pytest.mark.parametrize(
    ("requested", "reported", "same"),
    [
        ("m-1", "m-1", True),
        ("m-1", "m-1-2026-01-02", True),
        ("m-1-latest", "m-1-20260102", True),
        ("vendor/M-1", "m-1", True),
        ("m-1[1m]", "m-1", True),
        ("m-1-20260102", "m-1-20260103", False),
        ("m-1", "m-1-mini", False),
        ("m-1", "m-2", False),
    ],
)
def test_same_model(requested, reported, same):
    assert same_model(requested, reported) is same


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
