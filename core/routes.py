"""Offline route identity and selection rules shared by pack validation and patching.

Only explicit routing fields participate. A model ID (including a vendor prefix)
is never evidence of provider ownership. No registry, active profile or auth reads.
"""

from __future__ import annotations

import re
from typing import Any, Iterator, Mapping
from urllib.parse import urlsplit

Path = tuple[str, ...]
Route = Mapping[str, Any]

# Inference hosts, not substrings of arbitrary proxy URLs. Keep related Google
# transports separate from unrelated stock providers without guessing a model.
_GOOGLE = {"google", "gemini", "google-ai-studio", "google-ai-ultra", "google-gemini-cli", "vertex", "vertex-ai"}
_CODEX = {"openai-codex", "codex"}
_OPENAI = {"openai", "openai-api"}
_ANTHROPIC = {"anthropic", "claude", "anthropic-oauth"}
_HOSTS = {
    "chatgpt.com": _CODEX,
    "chat.openai.com": _CODEX,
    "api.openai.com": _OPENAI,
    "api.anthropic.com": _ANTHROPIC,
    "openrouter.ai": {"openrouter"},
    "api.deepseek.com": {"deepseek"},
    "api.x.ai": {"xai", "x-ai"},
    "api.groq.com": {"groq"},
    "api.mistral.ai": {"mistral"},
    "api.together.xyz": {"together", "together-ai"},
}
_WIRE_ALIASES = {"baseurl", "url", "apibase", "apibaseurl", "apiurl", "endpoint", "endpointurl", "apimode"}

# Hermes runtime_provider_custom._entry_url and its transport resolver. These
# aliases have this meaning ONLY on direct children of providers, not on models.
STUB_URL_KEYS = ("api", "url", "base_url")
STUB_MODE_KEYS = ("api_mode", "transport")
STUB_WIRE_KEYS = STUB_URL_KEYS + STUB_MODE_KEYS
_STUB_MODES = ("chat_completions", "anthropic_messages", "codex_responses", "responses",
               "google_genai", "gemini", "google_generative_ai")


def field_id(key: Any) -> str:
    return re.sub(r"[^a-z0-9]", "", str(key).lower())


def is_wire_alias(key: Any) -> bool:
    return key not in ("base_url", "api_mode") and field_id(key) in _WIRE_ALIASES


def endpoint(value: Any) -> tuple[str, str, int | None, str] | None:
    """Normalize proven equivalents only. Reject ambiguous or credential-bearing URLs."""
    if not isinstance(value, str) or any(c.isspace() or c in "\\@?#" for c in value):
        return None
    try:
        url = urlsplit(value)
        host = (url.hostname or "").rstrip(".").lower()
        port = url.port
    except ValueError:
        return None
    if (url.scheme not in ("http", "https") or not host
            or not re.fullmatch(r"[a-z0-9._:-]+", host) or not value.isprintable()):
        return None
    if (url.scheme, port) in (("https", 443), ("http", 80)):
        port = None
    return url.scheme, host, port, url.path.removesuffix("/")


def provider_id(route: Route) -> str:
    return str(route.get("provider") or "").strip().lower() or "auto"


def is_stub(path: Path) -> bool:
    return len(path) == 2 and path[0] == "providers"


def stub_wire(stub: Route) -> tuple[Any, Any]:
    return (stub.get("api") or stub.get("url") or stub.get("base_url") or "",
            stub.get("api_mode") or stub.get("transport") or "")


def safe_stub_field(key: str, value: Any) -> bool:
    if not isinstance(value, str):
        return False
    if not value:
        return True
    if key in STUB_URL_KEYS:
        return endpoint(value) is not None and "${" not in value
    return value in _STUB_MODES


def _stub_error(name: str, stub: Route) -> tuple[str, str] | None:
    url, mode = stub_wire(stub)
    for key in STUB_WIRE_KEYS:
        if key not in stub:
            continue
        value = stub[key]
        if not safe_stub_field(key, value):
            return key, "Expected an HTTP(S) provider endpoint without credentials or a supported transport."
        if not value:
            continue
        matches = endpoint(value) == endpoint(url) if key in STUB_URL_KEYS else value == mode
        if not matches:
            return key, "Conflicting provider endpoint or transport aliases."
    return wire_error(name.strip().lower(), url, mode)


def wire_error(provider: str, url: str, mode: str) -> tuple[str, str] | None:
    if url:
        parsed = endpoint(url)
        if not parsed:
            return "base_url", "Use an HTTP(S) endpoint without credentials, query or fragment."
        host = parsed[1]
        owners = _GOOGLE if host.endswith(".googleapis.com") else _HOSTS.get(host)
        if owners and provider not in owners and provider not in ("custom", "local"):
            return "base_url", "Endpoint belongs to a different provider. Clear it or select its provider."
    if not mode:
        return None
    if not isinstance(mode, str) or not re.fullmatch(r"[a-z][a-z0-9_]*", mode):
        return "api_mode", "Invalid API mode."
    if provider in _CODEX:
        valid = mode == "codex_responses"
    elif provider in _GOOGLE:
        valid = mode in ("chat_completions", "google_genai", "gemini", "google_generative_ai")
    elif provider in _ANTHROPIC:
        valid = mode == "anthropic_messages"
    elif provider in _OPENAI:
        valid = mode in ("chat_completions", "codex_responses", "responses")
    else:
        # An independently named custom gateway can implement another wire.
        valid = mode != "codex_responses" or not any(provider in owners for owners in _HOSTS.values())
    if not valid:
        return "api_mode", "API mode does not match the provider. Clear it or select a compatible mode."
    return None


def _mapping(value: Any) -> Route:
    return value if isinstance(value, Mapping) else {}


def _entries(items: Any, *, named: bool = False) -> Iterator[tuple[str, Route]]:
    if isinstance(items, list):
        for index, entry in enumerate(items):
            if isinstance(entry, Mapping):
                name = str(entry.get("name") or "").strip() if named else ""
                yield name or str(index), entry


def _routes(doc: Route) -> Iterator[tuple[Path, Route]]:
    for index, route in _entries(doc.get("fallback_providers")):
        yield ("fallback_providers", index), route
    if isinstance(doc.get("model"), Mapping):
        yield ("model",), doc["model"]
    for section in ("auxiliary", "providers"):
        for key, route in _mapping(doc.get(section)).items():
            if isinstance(route, Mapping):
                yield (section, str(key)), route
    if isinstance(doc.get("delegation"), Mapping):
        delegation = doc["delegation"]
        yield ("delegation",), delegation
        mm = _mapping(_mapping(delegation.get("backends")).get("model_map"))
        prefix = ("delegation", "backends", "model_map")
        for name, route in _entries(mm.get("options"), named=True):
            yield (*prefix, "options", name), route
        for preset, block in _entries(mm.get("presets"), named=True):
            for name, route in _entries(block.get("options"), named=True):
                yield (*prefix, "presets", preset, "options", name), route
    moa = _mapping(doc.get("moa"))
    blocks = {("moa",): moa}
    for preset, block in _mapping(moa.get("presets")).items():
        blocks[("moa", "presets", str(preset))] = _mapping(block)
    for path, block in blocks.items():
        if isinstance(block.get("aggregator"), Mapping):
            yield (*path, "aggregator"), block["aggregator"]
        for index, route in _entries(block.get("reference_models")):
            yield (*path, "reference_models", index), route


def iter_routes(doc: Route) -> Iterator[tuple[Path, Route]]:
    """Named routes bind by name; positional chains must not move local secrets."""
    def visit(path: Path, route: Route) -> Iterator[tuple[Path, Route]]:
        yield path, route
        for key in ("fallback_chain", "fallback_providers"):
            for index, fallback in _entries(route.get(key)):
                yield from visit((*path, key, index), fallback)

    for path, route in _routes(doc):
        yield from visit(path, route)


def selection_error(path: Path, route: Route, *, existing: Route | None = None) -> tuple[str, str] | None:
    """Check the supplied selection before normalization can invent a provider."""
    model_key = "default" if path == ("model",) else "model"
    stub = is_stub(path)
    for key in ("fallback_chain", "fallback_providers"):
        chain = route.get(key)
        if chain is not None and (not isinstance(chain, list) or any(not isinstance(r, Mapping) for r in chain)):
            return key, "Expected a list of fallback routes."
    for key in ("provider", model_key, "base_url", "api_mode"):
        if key in route and not isinstance(route[key], str):
            return key, "Route fields must be strings."
    for key, value in route.items():
        if (stub and key in STUB_WIRE_KEYS) or value in (None, ""):
            continue
        if is_wire_alias(key):
            return "base_url", "Use only base_url and api_mode for endpoint overrides."
        if field_id(key) in ("api", "transport"):
            return "api_mode", "Configure transport overrides locally in Hermes."
    if stub:
        return _stub_error(path[1], route)
    if path == ("model",) and route.get("model"):
        return "default", "Use model.default and model.provider for the main model."
    url = route.get("base_url", "")
    mode = route.get("api_mode", "")
    provider = provider_id(route)
    model = route.get(model_key, "").strip()
    auxiliary = path[0] == "auxiliary" and len(path) == 2
    sparse = auxiliary or path in (("model",), ("delegation",))
    if sparse and "provider" not in route and model_key not in route and not url and not mode:
        return None  # A tuning-only patch has no model selection.
    if provider == "auto":
        if (auxiliary or path == ("delegation",)) and "provider" in route and not model and not url and not mode:
            return None  # Explicit reset / inherit.
        # Diffing a captured legacy auto override against the same local binding
        # is useful for repair. Pack validation never supplies an existing route.
        if not (auxiliary and existing and model and url and route.get("provider") == "auto"
                and existing.get("provider") == "auto" and existing.get("base_url") == url
                and (existing.get("api_mode") or "") == mode):
            return "provider", "Select an explicit provider together with the model."
    if not model:
        return model_key, "Select a non-empty model together with the provider."
    if route.get("daybreak") is True and provider != "openai-codex":
        return "provider", "Daybreak requires the explicit openai-codex provider."
    return wire_error(provider, url, mode)
