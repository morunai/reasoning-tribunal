import sys
import types

import pytest

from reasoning_tribunal import registry
from reasoning_tribunal.cli_providers import ClaudeCLIProvider, Probe
from reasoning_tribunal.contracts import ParticipantSpec, ProviderError
from reasoning_tribunal.evidence import TribunalError
from reasoning_tribunal.providers import HTTPProvider
from reasoning_tribunal.registry import (
    default_settings,
    detect,
    participants_from_names,
    valid_names,
)

ALL = frozenset(registry.NAMES)


@pytest.fixture(autouse=True)
def installed(monkeypatch):
    """Claude and Codex are installed, Gemini is not; nothing real is consulted."""

    def adapter(name, model, present=True):
        class Fake:
            def probe(self):
                if not present:
                    raise ProviderError("unavailable", f"{name} is not installed")
                return Probe("fake", "1.2.3", frozenset(), ())

            def default_model(self):
                return model

            def check_model(self, name):
                if name == "unverifiable":
                    raise ProviderError("unavailable", "could not be verified")

        return Fake

    table = {
        "claude": ("claude_cli", adapter("claude", None)),
        "codex": ("codex_cli", adapter("codex", "configured-model")),
        "gemini": ("gemini_cli", adapter("gemini", None, present=False)),
    }
    monkeypatch.setattr(registry, "CLI_PROVIDERS", table)
    monkeypatch.setenv("OPENAI_API_KEY", "fake-key")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    return table


def summary(specs):
    return [(s.id, s.provider, s.model) for s in specs]


def test_detect():
    found = detect()
    assert list(found) == ["claude", "codex", "gemini", "mock"]
    keys = {"provider", "available", "version", "reason", "default_model"}
    assert all(set(entry) == keys for entry in found.values())
    assert found["codex"]["available"] and found["codex"]["default_model"] == "configured-model"
    assert not found["gemini"]["available"] and "not installed" in found["gemini"]["reason"]


def test_detect_never_raises(installed, monkeypatch):
    class Broken:
        def probe(self):
            raise RuntimeError("private")

    monkeypatch.setitem(installed, "claude", ("claude_cli", Broken))
    assert "private" not in detect()["claude"]["reason"]


def test_default_is_every_installed_and_allowed_cli():
    expected = [("claude", "claude_cli", None), ("codex", "codex_cli", "configured-model")]
    assert summary(participants_from_names(None, ALL)) == expected
    with pytest.raises(TribunalError, match="only claude is.*codex: not allowed"):
        participants_from_names(None, frozenset({"claude"}))


def test_names_models_and_duplicates():
    specs = participants_from_names(["Claude", "codex:gpt-x", "claude:opus", "openai:m:tag"], ALL)
    assert summary(specs) == [
        ("claude", "claude_cli", None),
        ("codex", "codex_cli", "gpt-x"),
        ("claude_2", "claude_cli", "opus"),
        ("openai", "openai", "m:tag"),
    ]


def test_lone_mock_becomes_two_that_disagree():
    expected = [("mock_a", "mock", "mock-a"), ("mock_b", "mock", "mock-b")]
    assert summary(participants_from_names(["mock"], ALL)) == expected


@pytest.mark.parametrize(
    ("names", "allowed", "message"),
    [
        (["claude", "nobody"], ALL, "Unknown participant name; use one of: claude, codex"),
        (["claude", "anthropic:m"], ALL, "Missing credential.*ANTHROPIC_API_KEY"),
        (["claude", "codex:unverifiable"], ALL, "could not be verified"),
        (["claude", "codex"], {"claude"}, "not allowed"),
        (["claude", "gemini"], ALL, "not installed"),
        (["claude"], ALL, 'At least 2.*"claude", "claude".*combine any of: claude, codex'),
        ([], ALL, "At least 2"),
        (["claude"] * 7, ALL, "At most 6"),
        (["claude", "mock"], ALL, "cannot be mixed"),
        (["claude", "openai"], ALL, "needs a model"),
        (["claude", "codex:"], ALL, "needs a model"),
        (["claude", "codex:" + "x" * 200], ALL, "usable model name"),
    ],
)
def test_clear_errors(names, allowed, message):
    with pytest.raises(TribunalError, match=message):
        participants_from_names(names, frozenset(allowed))


@pytest.mark.parametrize("names", [None, ["codex"]])
def test_suggestions_name_only_what_works_here(names):
    def message(allowed, names=names):
        with pytest.raises(TribunalError) as error:
            participants_from_names(names, frozenset(allowed))
        return str(error.value)

    text = message({"codex"})
    assert '"codex", "codex"' in text
    assert "mock" not in text and '"claude"' not in text and "combine" not in text
    assert '"mock"' in message({"codex", "mock"})
    assert "gemini," not in message({"codex", "gemini"})
    assert '"gemini"' not in message({"codex", "gemini"})
    assert "no allowed participant is usable" in message({"gemini"}, None)


def test_errors_do_not_echo_what_was_typed():
    for names in (["claude", "private text"], ["claude", "codex:" + "private" * 40]):
        with pytest.raises(TribunalError) as error:
            participants_from_names(names, ALL)
        assert "private" not in str(error.value)


def test_provider_style_names_are_accepted():
    specs = participants_from_names(["claude_cli", "Codex_CLI:gpt-x"], ALL)
    assert [(s.id, s.provider) for s in specs] == [("claude", "claude_cli"), ("codex", "codex_cli")]
    with pytest.raises(TribunalError, match="not allowed"):
        participants_from_names(["claude_cli", "codex"], frozenset({"codex"}))


def test_valid_names():
    assert valid_names(ALL) == ["claude", "codex", "mock", "openai:<model>"]
    assert valid_names(frozenset({"codex", "gemini"})) == ["codex"]
    assert valid_names(frozenset()) == []


def test_default_settings_records_configured_models():
    bare = [ParticipantSpec(id=i, provider="codex_cli", effort="low") for i in ("a", "b")]
    settings = default_settings(bare, auditor=ParticipantSpec(id="c", provider="codex_cli"))
    specs = [*settings.participants, settings.synthesizer, settings.auditor]
    assert {s.model for s in specs} == {"configured-model"}
    assert settings.participants[0].effort == "low"


def test_participants_as_an_override():
    ours = participants_from_names(["claude", "codex"], ALL)
    other = participants_from_names(["codex", "claude"], ALL)
    assert default_settings(participants=ours).synthesizer.provider == "claude_cli"
    assert default_settings(ours, participants=other).synthesizer.provider == "codex_cli"


def test_default_settings():
    participants = participants_from_names(["claude:opus", "codex"], ALL)
    settings = default_settings(participants, rounds=2)
    assert (settings.synthesizer.provider, settings.synthesizer.model) == ("claude_cli", "opus")
    assert (settings.auditor.provider, settings.auditor.model) == ("codex_cli", "configured-model")
    assert settings.rounds == 2
    with pytest.raises(TribunalError):
        default_settings(participants[:1])


def test_provider_for(monkeypatch):
    monkeypatch.undo()
    fake = types.ModuleType("reasoning_tribunal.mock")
    fake.MockProvider = type("MockProvider", (), {})
    monkeypatch.setitem(sys.modules, "reasoning_tribunal.mock", fake)

    def get(provider):
        return registry.provider_for(ParticipantSpec(id="p", provider=provider))

    assert isinstance(get("mock"), fake.MockProvider)
    assert isinstance(get("claude_cli"), ClaudeCLIProvider)
    assert isinstance(get("openai"), HTTPProvider)
