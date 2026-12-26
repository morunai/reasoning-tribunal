"""Which providers exist, what is installed here, and turning plain names into participants."""

from concurrent.futures import ThreadPoolExecutor

from .cli_providers import ClaudeCLIProvider, CodexCLIProvider, GeminiCLIProvider
from .contracts import ParticipantSpec, Provider, ProviderError, Settings
from .evidence import TribunalError
from .providers import HTTPProvider, api_key

CLI_PROVIDERS = {
    "claude": ("claude_cli", ClaudeCLIProvider),
    "codex": ("codex_cli", CodexCLIProvider),
    "gemini": ("gemini_cli", GeminiCLIProvider),
}
HTTP_PROVIDERS = ("openai", "anthropic")
NAMES = (*CLI_PROVIDERS, "mock", *HTTP_PROVIDERS)
# Status output and records show provider names; accept them back.
ALIASES = {"claude_cli": "claude", "codex_cli": "codex", "gemini_cli": "gemini"}
MAX_PARTICIPANTS = 6


def provider_for(spec: ParticipantSpec) -> Provider:
    if spec.provider == "mock":
        from .mock import MockProvider

        return MockProvider()
    for provider, adapter in CLI_PROVIDERS.values():
        if spec.provider == provider:
            return adapter()
    return HTTPProvider()


def detect() -> dict[str, dict]:
    """What is usable on this machine. No network and no login check; never raises.

    The slow part (asking each CLI for its version and flags) is cached per process by the
    adapters; what is on PATH is looked up each time.
    """

    def inspect(name):
        provider, adapter = CLI_PROVIDERS[name]
        entry = {"provider": provider, "available": False, "version": None}
        entry |= {"reason": None, "default_model": None}
        try:
            cli = adapter()
            entry["version"] = cli.probe().version
            entry["default_model"] = _default_model(cli)
            entry["available"] = True
        except ProviderError as exc:
            entry["reason"] = str(exc)
        except Exception:
            entry["reason"] = "The CLI could not be inspected"
        return entry

    # In parallel: a CLI that hangs costs its probe limit once, not once per CLI.
    with ThreadPoolExecutor(len(CLI_PROVIDERS)) as pool:
        found = dict(zip(CLI_PROVIDERS, pool.map(inspect, CLI_PROVIDERS), strict=True))
    found["mock"] = {
        "provider": "mock",
        "available": True,
        "version": None,
        "reason": None,
        "default_model": None,
    }
    return found


def valid_names(allowed: frozenset[str]) -> list[str]:
    """Names a caller may use now: allowed, installed, and with a key where one is needed.

    HTTP providers appear as "openai:<model>", since they cannot be used without a model.
    """
    found = detect()
    names = []
    for name in NAMES:
        if name not in allowed:
            continue
        if name in HTTP_PROVIDERS:
            try:
                api_key(name)
            except ProviderError:
                continue
            names.append(f"{name}:<model>")
        elif found[name]["available"]:
            names.append(name)
    return names


def _too_few(allowed: frozenset[str]) -> str:
    """What to do about too few participants, naming only what would work here."""
    usable = valid_names(allowed)
    real = [name for name in usable if name != "mock"]
    ways = []
    if real:
        ways.append(f'name one twice (e.g. "{real[0]}", "{real[0]}")')
    if len(real) > 1:
        ways.append(f"combine any of: {', '.join(real)}")
    if "mock" in usable:
        ways.append('use "mock" for an offline demonstration')
    return "; ".join(ways) or "no allowed participant is usable on this machine"


def _default_model(cli) -> str | None:
    model = cli.default_model()
    cli.check_model(model)
    return model


def _resolved(spec: ParticipantSpec) -> ParticipantSpec:
    """Name the configured model in the spec, so the record says what was asked for."""
    for provider, adapter in CLI_PROVIDERS.values():
        if spec.provider == provider and spec.model is None:
            model = _default_model(adapter())
            if model:
                return _spec(spec.id, spec.provider, model, spec)
    return spec


def _spec(pid: str, provider: str, model: str | None, base=None) -> ParticipantSpec:
    fields = base.model_dump() if base else {}
    try:
        return ParticipantSpec(**(fields | {"id": pid, "provider": provider, "model": model}))
    except ValueError:
        raise TribunalError(f"Not a usable model name for {provider}") from None


def participants_from_names(
    names: list[str] | None, allowed: frozenset[str]
) -> list[ParticipantSpec]:
    """Turn "claude", "codex:some-model", "mock"... into participants, or explain why not."""
    if names is None:
        found = detect()
        names = [n for n in CLI_PROVIDERS if n in allowed and found[n]["available"]]
        if len(names) < 2:
            skipped = [
                f"{n}: {found[n]['reason'] if n in allowed else 'not allowed on this server'}"
                for n in CLI_PROVIDERS
                if n not in names
            ]
            raise TribunalError(
                "At least two participants are needed and "
                + (f"only {names[0]} is" if names else "none are")
                + f" available ({'; '.join(skipped)}): {_too_few(allowed)}"
            )
    if names == ["mock"]:
        names = ["mock", "mock"]
    parsed = []
    for entry in names:
        name, colon, model = entry.strip().partition(":")
        name, model = name.strip().lower(), model.strip() or None
        name = ALIASES.get(name, name)
        if name not in NAMES:
            raise TribunalError(f"Unknown participant name; use one of: {', '.join(NAMES)}")
        if name not in allowed:
            raise TribunalError(
                f"Participant {name!r} is not allowed here; "
                f"allowed: {', '.join(sorted(allowed)) or 'none'}"
            )
        if model is None and (colon or name in HTTP_PROVIDERS):
            raise TribunalError(f"Participant {name!r} needs a model name: {name}:<model>")
        parsed.append((name, model))
    if len(parsed) < 2:
        raise TribunalError(f"At least 2 participants are needed: {_too_few(allowed)}")
    if len(parsed) > MAX_PARTICIPANTS:
        raise TribunalError(f"At most {MAX_PARTICIPANTS} participants are possible")
    used = {name for name, _ in parsed}
    if "mock" in used and len(used) > 1:
        raise TribunalError("The scripted mock cannot be mixed with real participants")
    # Everything that can be known to fail is checked here, before any text is sent anywhere.
    if len(used & set(CLI_PROVIDERS)) > 1:
        detect()  # probes in parallel, and remembers
    defaults = {}
    for name in sorted(used):
        if name in HTTP_PROVIDERS:
            api_key(name)
        elif name in CLI_PROVIDERS:
            cli = CLI_PROVIDERS[name][1]()
            cli.probe()  # raises a clear ProviderError when it is missing or unusable
            for other, model in parsed:
                if other == name and model:
                    cli.check_model(model)
            if (name, None) in parsed:
                defaults[name] = _default_model(cli)
    specs, seen = [], {}
    for name, model in parsed:
        seen[name] = count = seen.get(name, 0) + 1
        if name == "mock":
            letter = "abcdef"[count - 1]
            specs.append(_spec(f"mock_{letter}", name, model or f"mock-{letter}"))
        else:
            provider = CLI_PROVIDERS[name][0] if name in CLI_PROVIDERS else name
            pid = name if count == 1 else f"{name}_{count}"
            specs.append(_spec(pid, provider, model or defaults.get(name)))
    return specs


def default_settings(participants: list[ParticipantSpec] | None = None, /, **overrides) -> Settings:
    """The first participant's model synthesizes and the second's reads the input as clerk."""
    participants = overrides.pop("participants", participants)
    if not participants or len(participants) < 2:
        raise TribunalError("At least 2 participants are needed")
    participants = [_resolved(spec) for spec in participants]
    values = {
        "participants": participants,
        "synthesizer": participants[0].model_copy(update={"id": "synthesizer"}),
        "clerk": participants[1].model_copy(update={"id": "clerk_model"}),
    } | overrides
    for role in ("synthesizer", "clerk"):
        if isinstance(values[role], ParticipantSpec):
            values[role] = _resolved(values[role])
    return Settings(**values)
