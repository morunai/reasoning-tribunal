"""Stateless HTTP providers. No tools, filesystem handles, conversation IDs or retries."""

import contextlib
import json
import os
import re
import socket
import threading
import time
from urllib.parse import urlsplit

import httpx

from .contracts import Completion, ParticipantSpec, ProviderError, Request
from .evidence import TribunalError

# Reasoning tokens count against this too, so it is well above the longest valid reply,
# and below the output limit of the smaller models still in use.
MAX_OUTPUT_TOKENS = 16_000
MAX_RESPONSE_BYTES = 4_000_000
POLL_SECONDS = 0.05
CONNECT_SECONDS = 15

_DATE = re.compile(r"[-@](\d{8}|\d{4}-\d{2}-\d{2})$")


def validate_endpoint(url: str) -> str:
    parsed = urlsplit(url)
    local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    if parsed.username or parsed.password or parsed.query or parsed.fragment or not parsed.hostname:
        raise TribunalError("Provider URL must not contain credentials, queries or fragments")
    if parsed.scheme != "https" and not (parsed.scheme == "http" and local):
        raise TribunalError("Provider requires HTTPS (HTTP allowed only on loopback)")
    return url.rstrip("/")


def safe_model(name) -> str | None:
    """A model name as reported by a provider, reduced to what is safe to store."""
    if not isinstance(name, str):
        return None
    return re.sub(r"[^A-Za-z0-9 ._:/@+\[\]-]", "?", name)[:120] or None


def same_model(requested: str, reported: str) -> bool:
    """Equal up to case, vendor prefix, "-latest" and a release date only one side states."""

    def split(name):
        name = re.sub(r"\[[^\]]*\]$", "", name.casefold().rsplit("/", 1)[-1])
        date = _DATE.search(name)
        name = _DATE.sub("", name)
        return name.removesuffix("-latest"), date and date.group(1).replace("-", "")

    (a, a_date), (b, b_date) = split(requested), split(reported)
    return a == b and (not a_date or not b_date or a_date == b_date)


def require_model(requested: str | None, reported: str | None):
    if requested and reported and not same_model(requested, reported):
        raise ProviderError(
            "model_mismatch",
            f"The provider reports model {safe_model(reported)}, not the requested one",
        )


def remaining(deadline: float, cancel: threading.Event) -> float:
    if cancel.is_set():
        raise ProviderError("cancelled", "The call was cancelled")
    left = deadline - time.monotonic()
    if left <= 0:
        raise ProviderError("timeout", "The call reached its deadline", retryable=True)
    return left


def token_usage(source, names) -> dict | None:
    """Copy the integer counters a provider reports; anything else is ignored."""
    if not isinstance(source, dict):
        return None
    usage = {ours: source[theirs] for ours, theirs in names if type(source.get(theirs)) is int}
    return usage or None


def api_key(provider: str, env: str | None = None) -> str:
    env = env or ("OPENAI_API_KEY" if provider == "openai" else "ANTHROPIC_API_KEY")
    key = os.environ.get(env)
    if not key:
        raise ProviderError("auth", f"Missing credential environment variable: {env}")
    return key


class HTTPProvider:
    def __init__(self, transport: httpx.BaseTransport | None = None):
        self.transport = transport

    def complete(
        self, spec: ParticipantSpec, request: Request, *, deadline: float, cancel: threading.Event
    ) -> Completion:
        started = time.monotonic()
        endpoint, headers, body = self._prepare(spec, request)
        raw = self._post(endpoint, headers, body, deadline, cancel)
        text, reported, usage = self._read(spec, raw)
        require_model(spec.model, reported)
        return Completion(text, safe_model(reported), usage, time.monotonic() - started)

    def _prepare(self, spec, request):
        if spec.provider not in {"openai", "anthropic"}:
            raise ProviderError("unavailable", "Not an HTTP provider")
        if spec.model is None:
            raise ProviderError("unavailable", f"Provider {spec.provider} needs a model name")
        openai = spec.provider == "openai"
        default = "https://api.openai.com/v1" if openai else "https://api.anthropic.com/v1"
        try:
            base = validate_endpoint(spec.base_url or default)
        except ValueError as exc:  # urlsplit can also raise a plain ValueError
            message = str(exc) if isinstance(exc, TribunalError) else "Provider URL is malformed"
            raise ProviderError("unavailable", message) from None
        key = api_key(spec.provider, spec.api_key_env)
        if openai:
            body = {
                "model": spec.model,
                "messages": [
                    {"role": "system", "content": request.system},
                    {"role": "user", "content": request.user},
                ],
                # Some OpenAI models accept only `max_completion_tokens`, many compatible
                # servers only `max_tokens`. We send `max_tokens`, always: a model that
                # rejects it fails with HTTP 400 rather than being retried differently.
                "max_tokens": MAX_OUTPUT_TOKENS,
                "response_format": {"type": "json_object"},
            }
            if spec.effort:
                body["reasoning_effort"] = spec.effort
            return base + "/chat/completions", {"Authorization": f"Bearer {key}"}, body
        body = {
            "model": spec.model,
            "system": request.system,
            "messages": [{"role": "user", "content": request.user}],
            "max_tokens": MAX_OUTPUT_TOKENS,
        }
        if spec.effort:
            body["output_config"] = {"effort": spec.effort}
        return base + "/messages", {"x-api-key": key, "anthropic-version": "2023-06-01"}, body

    def _post(self, endpoint, headers, body, deadline, cancel) -> bytes:
        """Run the exchange in a worker so that nothing the server does can hold the caller.

        httpx timeouts are per operation; a server dripping one byte at a time never trips
        them. The caller watches the clock; when time is up it shuts the socket down, which
        also ends the worker. Only a DNS lookup cannot be interrupted, and connecting can
        outlast a cancelled call by CONNECT_SECONDS.
        """
        left = remaining(deadline, cancel)
        outcome: list = []
        streams: list = []
        done, abandoned = threading.Event(), threading.Event()
        # Compressed bodies are not wanted, so the byte limit applies to what is received.
        headers = headers | {"Accept-Encoding": "identity"}
        try:
            client = httpx.Client(
                timeout=httpx.Timeout(left, connect=min(left, CONNECT_SECONDS)),
                transport=self.transport,
                follow_redirects=False,
                trust_env=False,
            )
        except Exception:
            raise ProviderError("transport", "Provider transport could not be set up") from None

        def trace(event, info):
            # Documented httpx extension; the only way to the socket before a response exists.
            if event.endswith(("connect_tcp.complete", "start_tls.complete")):
                streams.append(info["return_value"])
            if abandoned.is_set():
                hang_up()

        def hang_up():
            for stream in list(streams):
                with contextlib.suppress(Exception):
                    stream.get_extra_info("socket").shutdown(socket.SHUT_RDWR)

        def work():
            try:
                with client.stream(
                    "POST", endpoint, headers=headers, json=body, extensions={"trace": trace}
                ) as response:
                    if response.status_code != 200:
                        raise _status_error(response.status_code)
                    if response.headers.get("content-encoding", "identity").lower() != "identity":
                        raise ProviderError("envelope", "Provider sent a compressed response")
                    raw = bytearray()
                    for chunk in response.iter_raw():
                        raw.extend(chunk)
                        if abandoned.is_set():
                            return
                        if len(raw) > MAX_RESPONSE_BYTES:
                            raise ProviderError("envelope", "Provider response exceeds byte limit")
                outcome.append(bytes(raw))
            except ProviderError as exc:
                outcome.append(exc)
            except httpx.TimeoutException:
                outcome.append(ProviderError("timeout", "The provider timed out", retryable=True))
            except Exception:
                # Never keep URLs, headers, bodies or exception strings: they may hold secrets.
                outcome.append(
                    ProviderError(
                        "transport", "Provider transport failure; details withheld", retryable=True
                    )
                )
            finally:
                # Closed here, not by the caller: closing a socket another thread is waiting on
                # can swallow the wake-up that shutting it down has just sent.
                with contextlib.suppress(Exception):
                    client.close()
                done.set()

        try:
            threading.Thread(target=work, name="tribunal-http", daemon=True).start()
            while not done.wait(min(POLL_SECONDS, remaining(deadline, cancel))):
                pass
        finally:
            abandoned.set()
            if not done.is_set():
                hang_up()
        if isinstance(outcome[0], ProviderError):
            raise outcome[0]
        return outcome[0]

    def _read(self, spec, raw):
        try:
            result = json.loads(raw)
            if spec.provider == "openai":
                choice = result["choices"][0]
                finished = choice["finish_reason"] == "stop"
                output = choice["message"]["content"] if finished else None
                names = [("input_tokens", "prompt_tokens"), ("output_tokens", "completion_tokens")]
            else:
                finished = result["stop_reason"] == "end_turn"
                output = "".join(b["text"] for b in result["content"] if b["type"] == "text")
                names = [("input_tokens", "input_tokens"), ("output_tokens", "output_tokens")]
            reported = result.get("model")
            usage = token_usage(result.get("usage"), names)
        except (KeyError, IndexError, TypeError, AttributeError, ValueError, RecursionError):
            raise ProviderError(
                "envelope", "Provider returned an incompatible response envelope"
            ) from None
        if not finished:
            raise ProviderError("refused", "Provider output incomplete or refused")
        if not isinstance(output, str) or not output:
            raise ProviderError("envelope", "Provider returned empty/non-text output")
        return output, reported if isinstance(reported, str) else None, usage


def _status_error(status: int) -> ProviderError:
    message = f"Provider HTTP status {status}; response body withheld"
    if status in {401, 403}:
        return ProviderError("auth", message)
    return ProviderError("transport", message, retryable=status in {408, 429} or status >= 500)
