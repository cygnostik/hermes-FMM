"""Strict validators, normalizers, secret-stripping, and thinking-bound checks."""

from __future__ import annotations

import copy
import math
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Literal, Mapping, Sequence

from .routes import STUB_WIRE_KEYS, field_id, is_wire_alias, iter_routes, safe_stub_field, selection_error

try:
    from hermes_constants import VALID_REASONING_EFFORTS as _HERMES_VALID_REASONING_EFFORTS
except ImportError:
    _HERMES_VALID_REASONING_EFFORTS = (
        "none",
        "minimal",
        "low",
        "medium",
        "high",
        "xhigh",
        "max",
        "ultra",
    )

try:
    from agent.reasoning_effort import bare_gemini_model_id as _hermes_bare_gemini_model_id
    from agent.reasoning_effort import clamp_effort as _hermes_clamp_effort
except ImportError:
    _hermes_bare_gemini_model_id = None
    _hermes_clamp_effort = None


PACK_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
AUX_PLUGIN_TASK_RE = re.compile(r"^[a-zA-Z0-9_]+$")
ROUTE_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")
ENV_TEMPLATE_RE = re.compile(r"^\$\{[A-Z][A-Z0-9_]*\}$")
EVERY_N_RE = re.compile(r"^every_n:(\d+)$")

SCOPE_KEYS: tuple[str, ...] = (
    "auxiliary",
    "delegation",
    "moa",
    "model",
    "fallback_providers",
    "providers",
)

DEFAULT_SCOPE: dict[str, bool] = {
    "auxiliary": True,
    "delegation": True,
    "moa": True,
    "model": False,
    "fallback_providers": False,
    "providers": False,
}

DEFAULT_MERGE_MODE: dict[str, Literal["patch", "replace"]] = {
    "auxiliary": "patch",
    "delegation": "replace",
    "moa": "replace",
    "model": "patch",
    "fallback_providers": "replace",
    "providers": "patch",
}

BUILTIN_AUX_SLOTS: tuple[str, ...] = (
    "vision",
    "compression",
    "approval",
    "title_generation",
    "background_review",
    "review",
    "curator",
    "mcp",
    "triage_specifier",
    "kanban_decomposer",
    "profile_describer",
    "goal_judge",
    "group_router",
    "voice_chat",
    "tts_audio_tags",
    "memory_query_rewrite",
    "monitor",
    "moa_reference",
    "moa_aggregator",
)

AUX_CATEGORIES: dict[str, tuple[str, ...]] = {
    "core_turn": (
        "vision",
        "compression",
        "approval",
        "title_generation",
        "background_review",
    ),
    "code_quality": (
        "review",
        "curator",
        "mcp",
    ),
    "multi_agent": (
        "triage_specifier",
        "kanban_decomposer",
        "profile_describer",
        "goal_judge",
        "group_router",
    ),
    "voice_monitoring": (
        "voice_chat",
        "tts_audio_tags",
        "memory_query_rewrite",
        "monitor",
        "moa_reference",
        "moa_aggregator",
    ),
}

AUX_GLOBAL_KEYS: tuple[str, ...] = (
    "transient_retries",
    "free_only",
    "openrouter_model",
    "stream_only_base_urls",
)

_AUX_TIMEOUT_DEFAULTS = {
    "approval": 30,
    "curator": 600,
    "goal_judge": 60,
    "group_router": 20,
    "kanban_decomposer": 180,
    "mcp": 30,
    "memory_query_rewrite": 8,
    "moa_aggregator": 900,
    "moa_reference": 900,
    "monitor": 60,
    "profile_describer": 60,
    "title_generation": 30,
    "tts_audio_tags": 30,
}

RETIRED_AUX_SLOTS: tuple[str, ...] = (
    "web_extract",
    "session_search",
    "skills_hub",
)

REVIEW_API_MODES: tuple[str, ...] = (
    "",
    "chat_completions",
    "anthropic_messages",
    "codex_responses",
)

SERVICE_TIERS: tuple[str, ...] = ("", "normal", "fast", "ultrafast")

def _build_effort_ladder(efforts: Sequence[str]) -> tuple[str, ...]:
    return ("", "none") + tuple(str(e) for e in efforts if str(e) not in ("", "none"))


EFFORT_LADDER: tuple[str, ...] = _build_effort_ladder(_HERMES_VALID_REASONING_EFFORTS)

GEMINI4_THINKING_LEVELS: tuple[str, ...] = ("low", "medium", "high")
GEMINI4_PRO_THINKING_LEVELS: tuple[str, ...] = ("low", "medium", "high", "xhigh")
CODEX_GPT6_NEW_LEVELS: tuple[str, ...] = ("low", "medium", "high", "xhigh", "max")
CODEX_SOL_LUNA_LEVELS: tuple[str, ...] = ("none", "low", "medium", "high", "xhigh", "max")
CODEX_LEGACY_LEVELS: tuple[str, ...] = ("none", "low", "medium", "high", "xhigh")

SECRET_KEY_NAMES: frozenset[str] = frozenset(
    {
        "api_key",
        "token",
        "secret",
        "password",
        "client_secret",
        "private_key",
        "access_token",
        "refresh_token",
        "auth_token",
        "agent_key",
        "bearer_token",
        "secret_key",
    }
)

AUTH_HEADER_NAMES: frozenset[str] = frozenset(
    {
        "authorization",
        "proxy-authorization",
        "x-api-key",
        "api-key",
        "x-auth-token",
        "cookie",
        "set-cookie",
    }
)

PROVIDER_STUB_KEYS: frozenset[str] = frozenset(
    {
        *STUB_WIRE_KEYS,
        "models",
        "discover_models",
        "key_env",
        "headers",
        "tls",
        "verify_ssl",
    }
)

AUX_OPERATIONAL_KEYS: tuple[str, ...] = (
    "timeout",
    "enabled",
    "model_upgrade_enabled",
    "prefer_fast_model",
    "download_timeout",
    "no_progress_timeout",
    "max_input_tokens",
    "language",
    "api_mode",
    "extra_body",
    "fallback_chain",
    "reasoning_effort",
)

MOA_FLATTENED_KEYS: tuple[str, ...] = (
    "reference_models",
    "aggregator",
    "reference_temperature",
    "aggregator_temperature",
    "reference_timeout",
    "degraded_reference_policy",
    "fanout",
    "enabled",
)


@dataclass
class ValidationIssue:
    """Single validation error or warning produced during schema inspection."""

    severity: Literal["error", "warning"]
    path: str
    message: str
    code: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "severity": self.severity,
            "path": self.path,
            "message": self.message,
            "code": self.code,
        }


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _is_finite_number(val: Any) -> bool:
    if isinstance(val, bool):
        return False
    if not isinstance(val, (int, float)):
        return False
    return math.isfinite(float(val))


def _validate_finite_numbers(
    obj: Any, path: str, issues: list[ValidationIssue]
) -> None:
    """Recursively reject NaN, +Inf, and -Inf anywhere inside pack config trees."""
    if isinstance(obj, float) and not math.isfinite(obj):
        issues.append(
            ValidationIssue(
                severity="error",
                path=path,
                message=f"Non-finite float {obj!r} is not allowed.",
                code="non_finite_number",
            )
        )
        return
    if isinstance(obj, Mapping):
        for k, v in obj.items():
            child_path = f"{path}.{k}" if path else str(k)
            _validate_finite_numbers(v, child_path, issues)
    elif isinstance(obj, (list, tuple)):
        for idx, item in enumerate(obj):
            _validate_finite_numbers(item, f"{path}[{idx}]", issues)


def is_env_template(value: Any) -> bool:
    """Return True if *value* is a symbolic ``${UPPER_SNAKE}`` reference."""
    return isinstance(value, str) and bool(ENV_TEMPLATE_RE.match(value.strip()))


_SECRET_FIELDS = {field_id(name) for name in SECRET_KEY_NAMES | AUTH_HEADER_NAMES}
_ENV_NAME = re.compile(r"[A-Z_][A-Z0-9_]*")


def _is_auth_header(name: str) -> bool:
    key = field_id(name)
    return key in _SECRET_FIELDS or key.endswith("key") or any(
        marker in key for marker in ("token", "secret", "auth", "apikey", "cookie", "bearer", "credential")
    )


def _credential_kind(name: str) -> str:
    """Use the same alias rules to redact and to protect destination bindings."""
    key = field_id(name)
    if key in ("keyenv", "apikeyenv"):
        return "pointer"
    if key in ("api", "transport"):
        return "transport"
    if (key in _SECRET_FIELDS or key in ("key", "passwd", "jwt", "passphrase", "bearer", "credentials")
            or name.lower().endswith(("_key", "-key"))
            or key.startswith(("auth", "oauth", "bearer"))
            or key.endswith(("apikey", "privatekey", "agentkey", "accesskey", "token", "password", "secret",
                             "credential", "authorization", "auth", "header"))):
        return "secret"
    if key.endswith("headers"):
        return "headers"
    return ""


def _strip_headers(headers: Mapping[str, Any]) -> dict[str, Any]:
    cleaned: dict[str, Any] = {}
    for k, v in headers.items():
        k_str = str(k)
        if _is_auth_header(k_str):
            if is_env_template(v):
                cleaned[k_str] = v.strip()
            continue
        cleaned[k_str] = _scrub(v)
    return cleaned


def strip_secrets(obj: Any) -> Any:
    """Scrub documents and detached provider projections without trusting model.api."""
    # Inspection also scrubs the providers map by itself. Only infer a detached
    # projection at the entry point, never on arbitrary nested dictionaries.
    if isinstance(obj, Mapping) and not any(k in obj for k in SCOPE_KEYS):
        if ("models" in obj or "discover_models" in obj) and not ("default" in obj or "provider" in obj):
            return _scrub(obj, context="stub")
        if obj and all(isinstance(v, Mapping) and not _credential_kind(str(k))
                       and not any(field in v for field in ("provider", "model", "default"))
                       for k, v in obj.items()) and any(k in v for v in obj.values() for k in STUB_WIRE_KEYS):
            return _scrub(obj, context="providers")
    return _scrub(obj, context="document")


def _scrub(obj: Any, *, context: str = "") -> Any:
    if isinstance(obj, Mapping):
        out: dict[str, Any] = {}
        for k, v in obj.items():
            k_str = str(k)
            if context == "providers" and isinstance(v, Mapping):
                out[k_str] = _scrub(v, context="stub")
                continue
            if context == "stub" and k_str in STUB_WIRE_KEYS:
                # Do not turn invalid aliases into usable blanks on legacy load.
                out[k_str] = v if safe_stub_field(k_str, v) else "[invalid provider wire]"
                continue
            kind = _credential_kind(k_str)
            if kind == "pointer":
                out[k_str] = v if isinstance(v, str) and _ENV_NAME.fullmatch(v) else (
                    "" if v in (None, "") else "[invalid reference]"
                )
            elif kind == "headers" and isinstance(v, Mapping):
                out[k_str] = _strip_headers(v)
            elif kind == "transport":
                # Keep an invalid marker, not a usable blank: get_pack and the
                # CLI file loader scrub older packs before they are validated.
                if v not in (None, ""):
                    out[k_str] = "[local transport]"
            elif kind:
                if isinstance(v, str) and is_env_template(v):
                    out[k_str] = v.strip()
                else:
                    out[k_str] = ""
            elif ((k_str == "base_url" or is_wire_alias(k_str)) and isinstance(v, str)
                  and any(c in v for c in "@?#")):
                out[k_str] = "[invalid endpoint]"  # Still fails validation on re-load.
            else:
                child = ""
                if context == "document" and k_str == "sections":
                    child = "sections"  # Snapshot envelope.
                elif context in ("document", "sections") and k_str == "providers":
                    child = "providers"
                out[k_str] = _scrub(v, context=child)
        return out
    if isinstance(obj, (list, tuple)):
        return [_scrub(item) for item in obj]
    return copy.deepcopy(obj)


def _bare_model_id(model: str) -> str:
    m = (model or "").strip().lower()
    if _hermes_bare_gemini_model_id is not None and "gemini" in m:
        try:
            bare = str(_hermes_bare_gemini_model_id(m)).strip().lower()
            if bare:
                return bare
        except Exception:
            pass
    return m.split("/")[-1]


def _allowed_efforts_for_model(provider: str, model: str) -> tuple[tuple[str, ...] | None, str]:
    """Return ``(allowed_nonempty_levels, family_label)`` or ``(None, "")`` if unconstrained."""
    prov_l = (provider or "").strip().lower()
    model_l = (model or "").strip().lower()
    bare = _bare_model_id(model_l)

    if bare.startswith("gemini-4") or (
        prov_l in {"google-ai-ultra", "gemini", "vertex", "google"} and "gemini-4" in model_l
    ):
        if bare.startswith("gemini-4-hydrogen") or bare.startswith("gemini-4-neon"):
            return GEMINI4_PRO_THINKING_LEVELS, "Gemini 4 Hydrogen/Neon"
        if bare.startswith("gemini-4-carbon") or bare.startswith("gemini-4-argon"):
            return GEMINI4_THINKING_LEVELS, "Gemini 4 Carbon/Argon"
        return GEMINI4_THINKING_LEVELS, "Gemini 4"

    if (
        bare.startswith("gpt-6-astra")
        or bare.startswith("gpt-6.2")
        or bare.startswith("gpt-6.1-sol")
    ):
        return CODEX_GPT6_NEW_LEVELS, "Codex GPT-6 Astra/6.1-Sol/6.2"

    if (
        bare.startswith("gpt-5.6")
        or bare.startswith("gpt-6-sol")
        or bare.startswith("gpt-6-luna")
        or bare.startswith("gpt-daybreak-blue")
    ):
        return CODEX_SOL_LUNA_LEVELS, "Codex 5.6/6-Sol/6-Luna/Daybreak"

    if prov_l == "openai-codex" and bare:
        return CODEX_LEGACY_LEVELS, "Legacy Codex"

    return None, ""


def clamp_effort_for_model(provider: str, model: str, effort: str) -> str:
    """Return a safe effort clamped to the target model family when possible."""
    eff = (effort or "").strip().lower()
    if not eff:
        return ""
    allowed, _ = _allowed_efforts_for_model(provider, model)
    if allowed is None:
        if _hermes_clamp_effort is not None:
            try:
                return str(_hermes_clamp_effort(eff, model))
            except Exception:
                pass
        return eff if eff in EFFORT_LADDER else ""
    if eff in allowed:
        return eff
    order = ("none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra")
    idx = order.index(eff) if eff in order else 0
    # When an enabled effort (such as "minimal") is clamped, prefer the weakest
    # enabled level (e.g. "low") rather than collapsing thinking off to "none".
    enabled_allowed = tuple(c for c in allowed if c != "none")
    if eff != "none" and enabled_allowed:
        for candidate in reversed(order[: idx + 1]):
            if candidate in enabled_allowed:
                return candidate
        return enabled_allowed[0]
    for candidate in reversed(order[: idx + 1]):
        if candidate in allowed:
            return candidate
    return allowed[0]


def validate_thinking_effort(
    provider: str,
    model: str,
    effort: Any,
    *,
    path: str = "reasoning_effort",
) -> list[ValidationIssue]:
    """Validate reasoning effort against the global ladder and model-family bounds."""
    issues: list[ValidationIssue] = []
    if effort is None or effort == "":
        return issues
    if effort is False:
        eff = "none"
    elif isinstance(effort, bool) or not isinstance(effort, str):
        issues.append(
            ValidationIssue(
                severity="error",
                path=path,
                message=f"Invalid reasoning_effort type {type(effort).__name__}; expected string.",
                code="invalid_reasoning_effort",
            )
        )
        return issues
    else:
        eff = effort.strip().lower()

    if eff not in EFFORT_LADDER:
        issues.append(
            ValidationIssue(
                severity="error",
                path=path,
                message=(
                    f"Unsupported reasoning_effort '{effort}'; expected one of "
                    f"{', '.join(x or '<empty>' for x in EFFORT_LADDER)}."
                ),
                code="invalid_reasoning_effort",
            )
        )
        return issues

    if eff == "":
        return issues

    allowed, family = _allowed_efforts_for_model(provider, model)
    if allowed is not None and eff not in allowed:
        suggested = clamp_effort_for_model(provider, model, eff)
        issues.append(
            ValidationIssue(
                severity="warning",
                path=path,
                message=(
                    f"reasoning_effort='{eff}' will be wire-clamped by {family} "
                    f"({provider or 'default'}/{model or '*'}). Allowed: {', '.join(allowed)}"
                    + (f" (closest valid: '{suggested}')." if suggested else ".")
                ),
                code="thinking_effort_out_of_bounds",
            )
        )
    return issues


def _default_aux_slot(slot_name: str) -> dict[str, Any]:
    if slot_name == "review":
        return {
            "provider": "auto",
            "model": "",
            "base_url": "",
            "api_key": "",
            "api_mode": "",
        }
    slot: dict[str, Any] = {
        "provider": "auto",
        "model": "",
        "base_url": "",
        "api_key": "",
        "timeout": _AUX_TIMEOUT_DEFAULTS.get(slot_name, 120),
    }
    if slot_name in ("moa_reference", "moa_aggregator"):
        slot["reasoning_effort"] = False
    elif slot_name != "memory_query_rewrite":
        slot["reasoning_effort"] = ""
    slot["extra_body"] = {}
    if slot_name == "vision":
        slot["download_timeout"] = 30
    elif slot_name == "compression":
        slot["no_progress_timeout"] = None
    elif slot_name == "title_generation":
        slot["enabled"] = True
        slot["model_upgrade_enabled"] = True
        slot["prefer_fast_model"] = False
        slot["language"] = ""
    elif slot_name == "background_review":
        slot["enabled"] = True
        slot["max_input_tokens"] = None
    return slot


def reset_aux_slot_to_auto(
    slot_name: str, slot: Mapping[str, Any] | None = None
) -> dict[str, Any]:
    """Reset routing fields to Auto while preserving operational keys for *slot_name*."""
    base = _default_aux_slot(slot_name)
    if isinstance(slot, Mapping):
        for k, v in strip_secrets(slot).items():
            if k in ("provider", "model", "base_url", "api_mode") or is_wire_alias(k):
                continue
            if k == "api_key" or not _credential_kind(k):
                base[k] = v
    base["provider"] = "auto"
    base["model"] = ""
    base["base_url"] = ""
    if isinstance(slot, Mapping) and "api_mode" in slot:
        base["api_mode"] = ""
    if "api_key" not in base:
        base["api_key"] = ""
    return base


def _normalize_aux_slot(slot_name: str, raw_slot: Mapping[str, Any]) -> dict[str, Any]:
    slot = strip_secrets(dict(raw_slot))
    # Sparse slots are field-level patches. Hermes also honors explicit model
    # and authenticated endpoint overrides on an auto-provider slot.
    if "provider" in slot:
        provider = str(slot["provider"] or "").strip()
        slot["provider"] = "auto" if provider.lower() in ("", "auto") else provider
    for key in ("model", "base_url"):
        if key in slot:
            slot[key] = str(slot[key] or "").strip()

    if "api_key" in slot:
        ak = slot["api_key"]
        slot["api_key"] = ak.strip() if is_env_template(ak) else ""

    if slot_name == "review":
        if "api_mode" in slot:
            slot["api_mode"] = str(slot.get("api_mode") or "").strip()
    elif slot_name in ("moa_reference", "moa_aggregator"):
        if "reasoning_effort" in slot:
            eff = slot["reasoning_effort"]
            if eff is False or eff is None or eff == "":
                slot["reasoning_effort"] = False
            else:
                slot["reasoning_effort"] = str(eff).strip().lower()
    else:
        if "reasoning_effort" in slot:
            eff = slot["reasoning_effort"]
            if eff is False:
                slot["reasoning_effort"] = "none"
            elif eff is None:
                slot["reasoning_effort"] = ""
            elif isinstance(eff, str):
                slot["reasoning_effort"] = eff.strip().lower()

    if "extra_body" in slot and slot["extra_body"] is None:
        slot["extra_body"] = {}

    if "fallback_chain" in slot and isinstance(slot["fallback_chain"], list):
        norm_chain: list[dict[str, Any]] = []
        for entry in slot["fallback_chain"]:
            if isinstance(entry, Mapping):
                item = strip_secrets(dict(entry))
                if "provider" in item and item["provider"] is not None:
                    item["provider"] = str(item["provider"]).strip()
                if "model" in item and item["model"] is not None:
                    item["model"] = str(item["model"]).strip()
                if "base_url" in item and item["base_url"] is not None:
                    item["base_url"] = str(item["base_url"]).strip()
                if "reasoning_effort" in item:
                    eff = item["reasoning_effort"]
                    if eff is False:
                        item["reasoning_effort"] = "none"
                    elif eff is None:
                        item["reasoning_effort"] = ""
                    elif isinstance(eff, str):
                        item["reasoning_effort"] = eff.strip().lower()
                norm_chain.append(item)
        slot["fallback_chain"] = norm_chain

    return slot


def normalize_auxiliary(
    raw: Any, *, include_builtin_defaults: bool = False
) -> dict[str, Any]:
    """Normalize the ``auxiliary`` config plane, stripping retired slots and secrets."""
    src = dict(raw) if isinstance(raw, Mapping) else {}
    out: dict[str, Any] = {}

    if include_builtin_defaults or "transient_retries" in src:
        tr = src.get("transient_retries", 2)
        if isinstance(tr, bool) or not isinstance(tr, int):
            tr = 2
        out["transient_retries"] = max(0, min(6, tr))

    if include_builtin_defaults or "free_only" in src:
        out["free_only"] = bool(src.get("free_only", False))

    if include_builtin_defaults or "openrouter_model" in src:
        om = src.get("openrouter_model", "")
        out["openrouter_model"] = str(om).strip() if om is not None else ""

    if include_builtin_defaults or "stream_only_base_urls" in src:
        urls = src.get("stream_only_base_urls", [])
        if isinstance(urls, list):
            out["stream_only_base_urls"] = [
                str(u).strip() for u in urls if isinstance(u, str) and u.strip()
            ]
        else:
            out["stream_only_base_urls"] = []

    if include_builtin_defaults:
        for slot_name in BUILTIN_AUX_SLOTS:
            base = _default_aux_slot(slot_name)
            if isinstance(src.get(slot_name), Mapping):
                merged = copy.deepcopy(base)
                merged.update(src[slot_name])
                out[slot_name] = _normalize_aux_slot(slot_name, merged)
            else:
                out[slot_name] = base

    for key, val in src.items():
        key_str = str(key)
        if key_str in AUX_GLOBAL_KEYS or key_str in RETIRED_AUX_SLOTS:
            continue
        if key_str in BUILTIN_AUX_SLOTS:
            if isinstance(val, Mapping):
                if include_builtin_defaults:
                    continue  # already merged above
                out[key_str] = _normalize_aux_slot(key_str, val)
            continue
        if AUX_PLUGIN_TASK_RE.match(key_str) and isinstance(val, Mapping):
            out[key_str] = _normalize_aux_slot(key_str, val)

    return out


def validate_auxiliary(raw: Any) -> list[ValidationIssue]:
    """Validate the ``auxiliary`` section against built-in, global, and plugin task rules."""
    issues: list[ValidationIssue] = []
    if raw is None:
        return issues
    if not isinstance(raw, Mapping):
        issues.append(
            ValidationIssue(
                severity="error",
                path="auxiliary",
                message="auxiliary must be a mapping.",
                code="invalid_auxiliary_type",
            )
        )
        return issues

    if "transient_retries" in raw:
        tr = raw["transient_retries"]
        if isinstance(tr, bool) or not isinstance(tr, int) or tr < 0 or tr > 6:
            issues.append(
                ValidationIssue(
                    severity="error",
                    path="auxiliary.transient_retries",
                    message="transient_retries must be an integer between 0 and 6 (not bool).",
                    code="invalid_transient_retries",
                )
            )

    if "free_only" in raw and not isinstance(raw["free_only"], bool):
        issues.append(
            ValidationIssue(
                severity="error",
                path="auxiliary.free_only",
                message="free_only must be a boolean.",
                code="invalid_free_only",
            )
        )

    if "openrouter_model" in raw and not isinstance(raw["openrouter_model"], str):
        issues.append(
            ValidationIssue(
                severity="error",
                path="auxiliary.openrouter_model",
                message="openrouter_model must be a string.",
                code="invalid_openrouter_model",
            )
        )

    if "stream_only_base_urls" in raw:
        urls = raw["stream_only_base_urls"]
        if not isinstance(urls, list) or any(not isinstance(u, str) for u in urls):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path="auxiliary.stream_only_base_urls",
                    message="stream_only_base_urls must be a list of strings.",
                    code="invalid_stream_only_base_urls",
                )
            )

    for key, val in raw.items():
        key_str = str(key)
        if key_str in AUX_GLOBAL_KEYS or key_str in RETIRED_AUX_SLOTS:
            continue
        if key_str not in BUILTIN_AUX_SLOTS and not (
            AUX_PLUGIN_TASK_RE.match(key_str) and isinstance(val, Mapping)
        ):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"auxiliary.{key_str}",
                    message=f"Invalid auxiliary slot or key '{key_str}'.",
                    code="invalid_aux_key",
                )
            )
            continue
        if not isinstance(val, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"auxiliary.{key_str}",
                    message=f"auxiliary.{key_str} must be a mapping.",
                    code="invalid_aux_slot_type",
                )
            )
            continue

        prov = str(val.get("provider") or "auto").strip()
        model = str(val.get("model") or "").strip()

        if "timeout" in val and val["timeout"] is not None:
            t = val["timeout"]
            if not _is_finite_number(t) or float(t) <= 0:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"auxiliary.{key_str}.timeout",
                        message="timeout must be a positive number.",
                        code="invalid_timeout",
                    )
                )

        if "extra_body" in val and val["extra_body"] is not None and not isinstance(val["extra_body"], Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"auxiliary.{key_str}.extra_body",
                    message="extra_body must be a mapping.",
                    code="invalid_extra_body",
                )
            )

        if key_str == "vision" and "download_timeout" in val and val["download_timeout"] is not None:
            dt = val["download_timeout"]
            if not _is_finite_number(dt) or float(dt) <= 0:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="auxiliary.vision.download_timeout",
                        message="vision.download_timeout must be a positive number.",
                        code="invalid_download_timeout",
                    )
                )

        if key_str == "compression" and "no_progress_timeout" in val and val["no_progress_timeout"] is not None:
            npt = val["no_progress_timeout"]
            if not _is_finite_number(npt) or float(npt) <= 0:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="auxiliary.compression.no_progress_timeout",
                        message="compression.no_progress_timeout must be a positive number or null.",
                        code="invalid_no_progress_timeout",
                    )
                )

        if key_str == "review" and "api_mode" in val and val["api_mode"] is not None:
            am = str(val["api_mode"]).strip()
            if am not in REVIEW_API_MODES:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="auxiliary.review.api_mode",
                        message=f"review.api_mode must be one of {REVIEW_API_MODES}.",
                        code="invalid_review_api_mode",
                    )
                )

        if key_str == "title_generation":
            for bfield in ("enabled", "model_upgrade_enabled", "prefer_fast_model"):
                if bfield in val and not isinstance(val[bfield], bool):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"auxiliary.title_generation.{bfield}",
                            message=f"{bfield} must be a boolean.",
                            code="invalid_bool",
                        )
                    )
            if "language" in val and val["language"] is not None and not isinstance(val["language"], str):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="auxiliary.title_generation.language",
                        message="language must be a string.",
                        code="invalid_language",
                    )
                )

        if key_str == "background_review":
            if "enabled" in val and not isinstance(val["enabled"], bool):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="auxiliary.background_review.enabled",
                        message="enabled must be a boolean.",
                        code="invalid_bool",
                    )
                )
            if "max_input_tokens" in val and val["max_input_tokens"] is not None:
                mit = val["max_input_tokens"]
                if isinstance(mit, bool) or not isinstance(mit, int) or mit <= 0:
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path="auxiliary.background_review.max_input_tokens",
                            message="max_input_tokens must be a positive integer or null.",
                            code="invalid_max_input_tokens",
                        )
                    )

        if key_str in ("moa_reference", "moa_aggregator"):
            if "reasoning_effort" in val:
                eff = val["reasoning_effort"]
                if eff is True or (isinstance(eff, str) and eff.strip() != "") or (
                    eff is not None and eff is not False and not isinstance(eff, str)
                ):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"auxiliary.{key_str}.reasoning_effort",
                            message=(
                                f"auxiliary.{key_str} does not accept non-empty reasoning_effort; "
                                "configure reasoning_effort inside moa.presets.<name>."
                            ),
                            code="moa_aux_reasoning_effort_forbidden",
                        )
                    )
        elif "reasoning_effort" in val:
            issues.extend(
                validate_thinking_effort(
                    prov,
                    model,
                    val["reasoning_effort"],
                    path=f"auxiliary.{key_str}.reasoning_effort",
                )
            )

        if "fallback_chain" in val and val["fallback_chain"] is not None:
            fc = val["fallback_chain"]
            if not isinstance(fc, list):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"auxiliary.{key_str}.fallback_chain",
                        message="fallback_chain must be a list of route dicts.",
                        code="invalid_fallback_chain",
                    )
                )
            else:
                for idx, entry in enumerate(fc):
                    epath = f"auxiliary.{key_str}.fallback_chain[{idx}]"
                    if not isinstance(entry, Mapping):
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                path=epath,
                                message="fallback_chain entry must be a mapping.",
                                code="invalid_fallback_entry",
                            )
                        )
                        continue
                    e_model = str(entry.get("model") or "").strip()
                    e_prov = str(entry.get("provider") or "").strip()
                    e_url = str(entry.get("base_url") or "").strip()
                    if not e_model:
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                path=f"{epath}.model",
                                message="fallback_chain entry requires non-empty model.",
                                code="missing_fallback_model",
                            )
                        )
                    if not e_prov and not e_url:
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                path=f"{epath}.provider",
                                message="fallback_chain entry requires provider or base_url.",
                                code="missing_fallback_provider",
                            )
                        )
                    if "reasoning_effort" in entry:
                        issues.extend(
                            validate_thinking_effort(
                                e_prov,
                                e_model,
                                entry["reasoning_effort"],
                                path=f"{epath}.reasoning_effort",
                            )
                        )

    _validate_finite_numbers(raw, "auxiliary", issues)
    return issues


def _normalize_model_map_option(raw_opt: Mapping[str, Any]) -> dict[str, Any]:
    opt = strip_secrets(dict(raw_opt))
    opt["name"] = str(opt.get("name") or "").strip()
    opt["description"] = str(opt.get("description") or "").strip()
    opt["model"] = str(opt.get("model") or "").strip()
    prov = str(opt.get("provider") or "").strip()
    if prov.lower() == "auto":
        prov = ""
    if opt.get("daybreak") is True:
        prov = "openai-codex"
    opt["provider"] = prov
    if "base_url" in opt and opt["base_url"] is not None:
        opt["base_url"] = str(opt["base_url"]).strip()
    if "api_mode" in opt and opt["api_mode"] is not None:
        opt["api_mode"] = str(opt["api_mode"]).strip()
    if "service_tier" in opt and opt["service_tier"] is not None:
        opt["service_tier"] = str(opt["service_tier"]).strip().lower()
    if "reasoning_effort" in opt:
        eff = opt["reasoning_effort"]
        if eff is False:
            opt["reasoning_effort"] = "none"
        elif eff is None:
            opt["reasoning_effort"] = ""
        elif isinstance(eff, str):
            opt["reasoning_effort"] = eff.strip().lower()
    if "fallback_providers" in opt and isinstance(opt["fallback_providers"], list):
        norm_fb: list[dict[str, Any]] = []
        for fb in opt["fallback_providers"]:
            if isinstance(fb, Mapping):
                item = strip_secrets(dict(fb))
                if "provider" in item and item["provider"] is not None:
                    item["provider"] = str(item["provider"]).strip()
                if "model" in item and item["model"] is not None:
                    item["model"] = str(item["model"]).strip()
                if "base_url" in item and item["base_url"] is not None:
                    item["base_url"] = str(item["base_url"]).strip()
                norm_fb.append(item)
        opt["fallback_providers"] = norm_fb
    return opt


def _validate_model_map_options(
    options: Any, base_path: str
) -> tuple[list[ValidationIssue], set[str]]:
    issues: list[ValidationIssue] = []
    names: set[str] = set()
    if not isinstance(options, list):
        issues.append(
            ValidationIssue(
                severity="error",
                path=base_path,
                message=f"{base_path} must be a list of route mappings.",
                code="invalid_model_map_options_type",
            )
        )
        return issues, names

    for idx, entry in enumerate(options):
        epath = f"{base_path}[{idx}]"
        if not isinstance(entry, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=epath,
                    message="Model-map route entry must be a mapping.",
                    code="invalid_route_entry",
                )
            )
            continue

        r_name = str(entry.get("name") or "").strip()
        if not r_name or not ROUTE_NAME_RE.match(r_name):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{epath}.name",
                    message=f"Route name '{r_name}' must match {ROUTE_NAME_RE.pattern}.",
                    code="invalid_route_name",
                )
            )
        elif r_name in names:
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{epath}.name",
                    message=f"Duplicate route name '{r_name}' in {base_path}.",
                    code="duplicate_route_name",
                )
            )
        else:
            names.add(r_name)

        desc = str(entry.get("description") or "").strip()
        if not desc:
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{epath}.description",
                    message="Route description is required and must be non-empty.",
                    code="missing_route_description",
                )
            )

        model = str(entry.get("model") or "").strip()
        if not model:
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{epath}.model",
                    message="Route model is required and must be non-empty.",
                    code="missing_route_model",
                )
            )

        prov = str(entry.get("provider") or "").strip()
        base_url = str(entry.get("base_url") or "").strip()
        daybreak = entry.get("daybreak")
        if daybreak is not None and not isinstance(daybreak, bool):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{epath}.daybreak",
                    message="daybreak must be a boolean.",
                    code="invalid_daybreak",
                )
            )
        eff_prov = "openai-codex" if daybreak is True else prov
        if daybreak is True and prov and prov != "openai-codex":
            issues.append(
                ValidationIssue(
                    severity="warning",
                    path=f"{epath}.provider",
                    message="daybreak=true normalizes route provider to 'openai-codex'.",
                    code="daybreak_provider_normalized",
                )
            )
        if not eff_prov and not base_url:
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{epath}.provider",
                    message="Route requires non-empty provider or base_url.",
                    code="missing_route_provider",
                )
            )

        if "service_tier" in entry and entry["service_tier"] is not None:
            tier = str(entry["service_tier"]).strip().lower()
            if tier not in SERVICE_TIERS:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{epath}.service_tier",
                        message=f"service_tier '{tier}' must be one of {SERVICE_TIERS}.",
                        code="invalid_service_tier",
                    )
                )

        if "reasoning_effort" in entry:
            issues.extend(
                validate_thinking_effort(
                    eff_prov,
                    model,
                    entry["reasoning_effort"],
                    path=f"{epath}.reasoning_effort",
                )
            )

        if "fallback_providers" in entry and entry["fallback_providers"] is not None:
            fps = entry["fallback_providers"]
            if not isinstance(fps, list):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{epath}.fallback_providers",
                        message="fallback_providers must be a list.",
                        code="invalid_fallback_providers",
                    )
                )
            else:
                for f_idx, fb in enumerate(fps):
                    fpath = f"{epath}.fallback_providers[{f_idx}]"
                    if not isinstance(fb, Mapping):
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                path=fpath,
                                message="fallback_providers entry must be a mapping.",
                                code="invalid_fallback_entry",
                            )
                        )
                        continue
                    fb_model = str(fb.get("model") or "").strip()
                    fb_prov = str(fb.get("provider") or "").strip()
                    fb_url = str(fb.get("base_url") or "").strip()
                    if not fb_model:
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                path=f"{fpath}.model",
                                message="fallback_providers entry requires non-empty model.",
                                code="missing_fallback_model",
                            )
                        )
                    if not fb_prov and not fb_url:
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                path=f"{fpath}.provider",
                                message="fallback_providers entry requires provider or base_url.",
                                code="missing_fallback_provider",
                            )
                        )

    return issues, names


def normalize_delegation(raw: Any) -> dict[str, Any]:
    """Normalize the ``delegation`` section, ensuring list-shaped presets and never 'auto'."""
    src = strip_secrets(dict(raw)) if isinstance(raw, Mapping) else {}
    out: dict[str, Any] = {}

    # Omission is not an instruction to reset a destination's backend or route.
    if "backend" in src:
        out["backend"] = str(src.get("backend") or "default").strip() or "default"
    if "model" in src:
        out["model"] = str(src.get("model") or "").strip()
    if "provider" in src:
        prov = str(src.get("provider") or "").strip()
        out["provider"] = "" if prov.lower() == "auto" else prov

    for str_key in ("base_url", "api_mode", "api_key"):
        if str_key in src:
            val = src[str_key]
            if str_key == "api_key":
                out[str_key] = val.strip() if is_env_template(val) else ""
            else:
                out[str_key] = str(val or "").strip()

    if "reasoning_effort" in src:
        eff = src["reasoning_effort"]
        if eff is False:
            out["reasoning_effort"] = "none"
        elif eff is None:
            out["reasoning_effort"] = ""
        elif isinstance(eff, str):
            out["reasoning_effort"] = eff.strip().lower()

    if "fallback_providers" in src:
        fps = src["fallback_providers"]
        out["fallback_providers"] = (
            [strip_secrets(dict(x)) for x in fps if isinstance(x, Mapping)]
            if isinstance(fps, list)
            else None
        )

    for opt_key in (
        "max_concurrent_children",
        "max_iterations",
        "max_spawn_depth",
        "child_timeout_seconds",
        "max_summary_chars",
        "inherit_mcp_toolsets",
    ):
        if opt_key in src:
            out[opt_key] = copy.deepcopy(src[opt_key])

    for extra_key, extra_val in src.items():
        if extra_key not in out and extra_key != "backends":
            out[extra_key] = copy.deepcopy(extra_val)

    raw_backends = src.get("backends")
    if isinstance(raw_backends, Mapping):
        backends_out: dict[str, Any] = {}
        for b_key, b_val in raw_backends.items():
            if b_key == "model_map" and isinstance(b_val, Mapping):
                mm: dict[str, Any] = {}
                for k, v in b_val.items():
                    if k not in ("options", "default", "presets", "active_preset"):
                        mm[k] = copy.deepcopy(v)
                opts_raw = b_val.get("options")
                mm["options"] = (
                    [
                        _normalize_model_map_option(o)
                        for o in opts_raw
                        if isinstance(o, Mapping)
                    ]
                    if isinstance(opts_raw, list)
                    else []
                )
                mm["default"] = str(b_val.get("default") or "").strip()
                presets_raw = b_val.get("presets")
                norm_presets: list[dict[str, Any]] = []
                if isinstance(presets_raw, list):
                    for p in presets_raw:
                        if isinstance(p, Mapping):
                            p_opts = p.get("options")
                            norm_presets.append(
                                {
                                    "name": str(p.get("name") or "").strip(),
                                    "default": str(p.get("default") or "").strip(),
                                    "options": [
                                        _normalize_model_map_option(o)
                                        for o in p_opts
                                        if isinstance(o, Mapping)
                                    ]
                                    if isinstance(p_opts, list)
                                    else [],
                                }
                            )
                mm["presets"] = norm_presets
                mm["active_preset"] = str(b_val.get("active_preset") or "").strip()
                backends_out["model_map"] = {k: v for k, v in mm.items() if k in b_val}
            elif b_key == "profile_routes" and isinstance(b_val, Mapping):
                pr_out: dict[str, Any] = {
                    "default": str(b_val.get("default") or "").strip(),
                    "profiles": [],
                }
                profs = b_val.get("profiles")
                if isinstance(profs, list):
                    for item in profs:
                        if isinstance(item, Mapping):
                            p_entry: dict[str, Any] = {
                                "name": str(item.get("name") or "").strip()
                            }
                            if "description" in item and item["description"] is not None:
                                p_entry["description"] = str(item["description"]).strip()
                            for ek, ev in item.items():
                                if ek not in p_entry:
                                    p_entry[ek] = copy.deepcopy(ev)
                            pr_out["profiles"].append(p_entry)
                backends_out["profile_routes"] = pr_out
            else:
                backends_out[b_key] = copy.deepcopy(b_val)
        out["backends"] = backends_out

    return out


def validate_delegation(raw: Any) -> list[ValidationIssue]:
    """Validate the ``delegation`` section including ``model_map`` and ``profile_routes``."""
    issues: list[ValidationIssue] = []
    if raw is None:
        return issues
    if not isinstance(raw, Mapping):
        issues.append(
            ValidationIssue(
                severity="error",
                path="delegation",
                message="delegation must be a mapping.",
                code="invalid_delegation_type",
            )
        )
        return issues

    if "backend" in raw:
        b = raw["backend"]
        if not isinstance(b, str) or not b.strip():
            issues.append(
                ValidationIssue(
                    severity="error",
                    path="delegation.backend",
                    message="delegation.backend must be a non-empty string.",
                    code="invalid_delegation_backend",
                )
            )

    prov = str(raw.get("provider") or "").strip()
    if prov.lower() == "auto":
        issues.append(
            ValidationIssue(
                severity="warning",
                path="delegation.provider",
                message="delegation.provider should be '' (inherit parent), not literal 'auto'; normalizing to ''.",
                code="delegation_provider_auto_normalized",
            )
        )
        prov = ""

    model = str(raw.get("model") or "").strip()
    if "reasoning_effort" in raw:
        issues.extend(
            validate_thinking_effort(
                prov,
                model,
                raw["reasoning_effort"],
                path="delegation.reasoning_effort",
            )
        )

    for int_key, min_val, allow_none in (
        ("max_concurrent_children", 1, False),
        ("max_iterations", 1, True),
        ("max_spawn_depth", 1, False),
        ("child_timeout_seconds", 0, False),
        ("max_summary_chars", 0, False),
    ):
        if int_key in raw:
            v = raw[int_key]
            if v is None and allow_none:
                continue
            if isinstance(v, bool) or not isinstance(v, int) or v < min_val:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"delegation.{int_key}",
                        message=f"delegation.{int_key} must be an integer >= {min_val}.",
                        code="invalid_delegation_bound",
                    )
                )

    if "inherit_mcp_toolsets" in raw and not isinstance(raw["inherit_mcp_toolsets"], bool):
        issues.append(
            ValidationIssue(
                severity="error",
                path="delegation.inherit_mcp_toolsets",
                message="inherit_mcp_toolsets must be a boolean.",
                code="invalid_bool",
            )
        )

    # None means inherit here. A malformed list must never normalize to
    # inheritance or quietly lose one of its fallback routes.
    if raw.get("fallback_providers") is not None:
        issues.extend(validate_fallback_shape(raw, "patch", path="delegation.fallback_providers"))

    backends = raw.get("backends")
    if backends is not None:
        if not isinstance(backends, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path="delegation.backends",
                    message="delegation.backends must be a mapping.",
                    code="invalid_backends_type",
                )
            )
            return issues

        if "model_map" in backends and backends["model_map"] is not None:
            mm = backends["model_map"]
            if not isinstance(mm, Mapping):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="delegation.backends.model_map",
                        message="model_map must be a mapping.",
                        code="invalid_model_map_type",
                    )
                )
            else:
                opt_issues, opt_names = _validate_model_map_options(
                    mm.get("options", []), "delegation.backends.model_map.options"
                )
                issues.extend(opt_issues)

                default_route = str(mm.get("default") or "").strip()
                if default_route and opt_names and default_route not in opt_names:
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path="delegation.backends.model_map.default",
                            message=f"Default route '{default_route}' not found in options[].",
                            code="unknown_default_route",
                        )
                    )
                elif default_route and not mm.get("options"):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path="delegation.backends.model_map.default",
                            message=f"Default route '{default_route}' specified with empty options[].",
                            code="unknown_default_route",
                        )
                    )

                presets = mm.get("presets", [])
                preset_names: set[str] = set()
                if not isinstance(presets, list):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path="delegation.backends.model_map.presets",
                            message="Model-route presets must be a list of {name, default, options} dicts, not a dict.",
                            code="invalid_model_map_presets_type",
                        )
                    )
                else:
                    for pidx, preset in enumerate(presets):
                        ppath = f"delegation.backends.model_map.presets[{pidx}]"
                        if not isinstance(preset, Mapping):
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    path=ppath,
                                    message="Model-map preset entry must be a mapping.",
                                    code="invalid_model_map_preset",
                                )
                            )
                            continue
                        pname = str(preset.get("name") or "").strip()
                        if not pname or not ROUTE_NAME_RE.match(pname):
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    path=f"{ppath}.name",
                                    message=f"Preset name '{pname}' must match {ROUTE_NAME_RE.pattern}.",
                                    code="invalid_preset_name",
                                )
                            )
                        elif pname in preset_names:
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    path=f"{ppath}.name",
                                    message=f"Duplicate model_map preset name '{pname}'.",
                                    code="duplicate_preset_name",
                                )
                            )
                        else:
                            preset_names.add(pname)

                        p_opt_issues, p_opt_names = _validate_model_map_options(
                            preset.get("options", []), f"{ppath}.options"
                        )
                        issues.extend(p_opt_issues)
                        p_def = str(preset.get("default") or "").strip()
                        if p_def and p_def not in p_opt_names:
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    path=f"{ppath}.default",
                                    message=f"Preset '{pname}' default '{p_def}' not found in preset options[].",
                                    code="unknown_preset_default_route",
                                )
                            )

                active_preset = str(mm.get("active_preset") or "").strip()
                if active_preset and active_preset not in preset_names:
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path="delegation.backends.model_map.active_preset",
                            message=f"active_preset '{active_preset}' not found in presets[].",
                            code="unknown_active_preset",
                        )
                    )

        if "profile_routes" in backends and backends["profile_routes"] is not None:
            pr = backends["profile_routes"]
            if not isinstance(pr, Mapping):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="delegation.backends.profile_routes",
                        message="profile_routes must be a mapping.",
                        code="invalid_profile_routes_type",
                    )
                )
            else:
                profs = pr.get("profiles", [])
                prof_names: set[str] = set()
                if not isinstance(profs, list):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path="delegation.backends.profile_routes.profiles",
                            message="profile_routes.profiles must be a list.",
                            code="invalid_profile_routes_profiles",
                        )
                    )
                else:
                    for idx, item in enumerate(profs):
                        ipath = f"delegation.backends.profile_routes.profiles[{idx}]"
                        if not isinstance(item, Mapping):
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    path=ipath,
                                    message="profile_routes entry must be a mapping.",
                                    code="invalid_profile_route_entry",
                                )
                            )
                            continue
                        pname = str(item.get("name") or "").strip()
                        if not pname:
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    path=f"{ipath}.name",
                                    message="profile_routes entry name must be non-empty.",
                                    code="missing_profile_route_name",
                                )
                            )
                        elif pname in prof_names:
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    path=f"{ipath}.name",
                                    message=f"Duplicate profile route name '{pname}'.",
                                    code="duplicate_profile_route_name",
                                )
                            )
                        else:
                            prof_names.add(pname)
                pr_def = str(pr.get("default") or "").strip()
                if pr_def and pr_def not in prof_names:
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path="delegation.backends.profile_routes.default",
                            message=f"profile_routes default '{pr_def}' not found in profiles[].",
                            code="unknown_default_profile_route",
                        )
                    )

    _validate_finite_numbers(raw, "delegation", issues)
    return issues


def normalize_moa_fanout(value: Any) -> str:
    """Normalize MoA ``fanout`` values (including mapping form) to canonical string."""
    if value is None or value == "":
        return "user_turn"
    if isinstance(value, Mapping):
        mode = str(value.get("mode") or "user_turn").strip().lower()
        if mode == "every_n":
            n = value.get("n")
            if isinstance(n, bool) or not isinstance(n, int):
                return "user_turn"
            if n == 1:
                return "per_iteration"
            if n >= 2:
                return f"every_n:{n}"
        if mode in ("user_turn", "per_iteration"):
            return mode
        return mode
    if isinstance(value, str):
        s = value.strip().lower()
        if s in ("user_turn", "per_iteration"):
            return s
        m = EVERY_N_RE.match(s)
        if m:
            n = int(m.group(1))
            if n == 1:
                return "per_iteration"
            if n >= 2:
                return f"every_n:{n}"
        return s
    return str(value)


def _normalize_moa_privacy(value: Any) -> str:
    if value is True:
        return "full"
    if value is False or value is None:
        return ""
    s = str(value).strip().lower()
    if s in ("", "off", "false", "none"):
        return ""
    return s


def _normalize_moa_slot(raw_slot: Mapping[str, Any], *, include_enabled: bool) -> dict[str, Any]:
    slot = strip_secrets(dict(raw_slot))
    out: dict[str, Any] = {
        "provider": str(slot.get("provider") or "").strip(),
        "model": str(slot.get("model") or "").strip(),
    }
    if "reasoning_effort" in slot:
        eff = slot["reasoning_effort"]
        if eff is False:
            out["reasoning_effort"] = "none"
        elif eff is None:
            out["reasoning_effort"] = ""
        elif isinstance(eff, str):
            out["reasoning_effort"] = eff.strip().lower()
    if include_enabled:
        out["enabled"] = bool(slot.get("enabled", True))
    for k, v in slot.items():
        if k not in out and k != "enabled":
            out[k] = copy.deepcopy(v)
    return out


def _normalize_moa_preset(raw_preset: Mapping[str, Any]) -> dict[str, Any]:
    src = strip_secrets(dict(raw_preset))
    refs_raw = src.get("reference_models")
    refs = (
        [
            _normalize_moa_slot(r, include_enabled=True)
            for r in refs_raw
            if isinstance(r, Mapping)
        ]
        if isinstance(refs_raw, list)
        else []
    )
    agg_raw = src.get("aggregator")
    agg = (
        _normalize_moa_slot(agg_raw, include_enabled=False)
        if isinstance(agg_raw, Mapping)
        else {"provider": "", "model": ""}
    )
    out: dict[str, Any] = {
        "enabled": bool(src.get("enabled", True)),
        "reference_models": refs,
        "aggregator": agg,
        "reference_temperature": src.get("reference_temperature", None),
        "aggregator_temperature": src.get("aggregator_temperature", None),
        "reference_timeout": src.get("reference_timeout", None),
        "degraded_reference_policy": str(
            src.get("degraded_reference_policy") or "loud"
        ).strip().lower()
        or "loud",
        "fanout": normalize_moa_fanout(src.get("fanout", "user_turn")),
    }
    for k, v in src.items():
        if k not in out:
            out[k] = copy.deepcopy(v)
    return out


def normalize_moa(raw: Any) -> dict[str, Any]:
    """Normalize ``moa`` config with dict-shaped presets and flattened compatibility keys."""
    src = strip_secrets(dict(raw)) if isinstance(raw, Mapping) else {}
    out: dict[str, Any] = {}

    if "save_traces" in src:
        out["save_traces"] = bool(src["save_traces"])
    if "trace_dir" in src and src["trace_dir"] is not None:
        out["trace_dir"] = str(src["trace_dir"])

    presets_raw = src.get("presets")
    presets_out: dict[str, dict[str, Any]] = {}
    if isinstance(presets_raw, Mapping):
        for pname, pval in presets_raw.items():
            if isinstance(pval, Mapping):
                presets_out[str(pname)] = _normalize_moa_preset(pval)
    elif not presets_raw and ("reference_models" in src or "aggregator" in src):
        # Legacy flat moa block without presets map -> lift into default preset
        default_name = str(src.get("default_preset") or "default").strip() or "default"
        presets_out[default_name] = _normalize_moa_preset(src)

    default_preset = str(src.get("default_preset") or "").strip()
    if not default_preset and presets_out:
        default_preset = "default" if "default" in presets_out else next(iter(presets_out))

    active_preset = str(src.get("active_preset") or "").strip()
    out["default_preset"] = default_preset
    out["active_preset"] = active_preset
    out["privacy_filter"] = _normalize_moa_privacy(src.get("privacy_filter", ""))
    out["presets"] = presets_out

    if default_preset and default_preset in presets_out:
        base = presets_out[default_preset]
        for key in MOA_FLATTENED_KEYS:
            out[key] = copy.deepcopy(base[key])

    return out


def validate_moa(raw: Any) -> list[ValidationIssue]:
    """Validate ``moa`` section: dict-shaped presets, non-recursive MoA, bounds, fanout."""
    issues: list[ValidationIssue] = []
    if raw is None:
        return issues
    if not isinstance(raw, Mapping):
        issues.append(
            ValidationIssue(
                severity="error",
                path="moa",
                message="moa must be a mapping.",
                code="invalid_moa_type",
            )
        )
        return issues

    if not raw:
        return issues

    if "privacy_filter" in raw:
        pf = raw["privacy_filter"]
        if not isinstance(pf, (bool, type(None), str)):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path="moa.privacy_filter",
                    message="privacy_filter must be '', 'display', or 'full'.",
                    code="invalid_privacy_filter",
                )
            )
        elif isinstance(pf, str):
            norm_pf = _normalize_moa_privacy(pf)
            if norm_pf not in ("", "display", "full"):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path="moa.privacy_filter",
                        message=f"privacy_filter '{pf}' must be '', 'display', or 'full'.",
                        code="invalid_privacy_filter",
                    )
                )

    presets = raw.get("presets")
    if presets is None or not isinstance(presets, Mapping):
        issues.append(
            ValidationIssue(
                severity="error",
                path="moa.presets",
                message="moa.presets must be a dict mapping preset names to preset configs, not a list.",
                code="invalid_moa_presets_type",
            )
        )
        return issues

    if not presets:
        issues.append(
            ValidationIssue(
                severity="error",
                path="moa.presets",
                message="moa.presets must contain at least one named preset.",
                code="empty_moa_presets",
            )
        )
        return issues

    default_preset = str(raw.get("default_preset") or "").strip()
    if not default_preset:
        issues.append(
            ValidationIssue(
                severity="error",
                path="moa.default_preset",
                message="moa.default_preset is required and must match a key in moa.presets.",
                code="missing_default_preset",
            )
        )
    elif default_preset not in presets:
        issues.append(
            ValidationIssue(
                severity="error",
                path="moa.default_preset",
                message=f"moa.default_preset '{default_preset}' not found in moa.presets.",
                code="unknown_default_preset",
            )
        )

    active_preset = str(raw.get("active_preset") or "").strip()
    if active_preset and active_preset not in presets:
        issues.append(
            ValidationIssue(
                severity="error",
                path="moa.active_preset",
                message=f"moa.active_preset '{active_preset}' not found in moa.presets.",
                code="unknown_active_preset",
            )
        )

    for pname, preset in presets.items():
        ppath = f"moa.presets.{pname}"
        if not isinstance(preset, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=ppath,
                    message=f"Preset '{pname}' must be a mapping.",
                    code="invalid_moa_preset_type",
                )
            )
            continue

        if "enabled" in preset and not isinstance(preset["enabled"], bool):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{ppath}.enabled",
                    message="enabled must be a boolean.",
                    code="invalid_bool",
                )
            )

        refs = preset.get("reference_models")
        if not isinstance(refs, list) or not refs:
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{ppath}.reference_models",
                    message="reference_models must be a non-empty list of advisor slots.",
                    code="empty_reference_models",
                )
            )
        else:
            valid_slots = 0
            for idx, r in enumerate(refs):
                rpath = f"{ppath}.reference_models[{idx}]"
                if not isinstance(r, Mapping):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=rpath,
                            message="Reference model entry must be a mapping.",
                            code="invalid_reference_model",
                        )
                    )
                    continue
                r_prov = str(r.get("provider") or "").strip()
                r_model = str(r.get("model") or "").strip()
                if r_prov.lower() == "moa":
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"{rpath}.provider",
                            message="Recursive MoA is forbidden: reference model provider cannot be 'moa'.",
                            code="recursive_moa_forbidden",
                        )
                    )
                elif not r_prov:
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"{rpath}.provider",
                            message="Reference model requires non-empty provider.",
                            code="missing_reference_provider",
                        )
                    )
                if not r_model:
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"{rpath}.model",
                            message="Reference model requires non-empty model.",
                            code="missing_reference_model",
                        )
                    )
                if r_prov and r_prov.lower() != "moa" and r_model:
                    valid_slots += 1
                if "reasoning_effort" in r:
                    issues.extend(
                        validate_thinking_effort(
                            r_prov,
                            r_model,
                            r["reasoning_effort"],
                            path=f"{rpath}.reasoning_effort",
                        )
                    )
            if valid_slots == 0:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{ppath}.reference_models",
                        message="At least one valid reference_model slot is required.",
                        code="no_valid_reference_models",
                    )
                )

        agg = preset.get("aggregator")
        if not isinstance(agg, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path=f"{ppath}.aggregator",
                    message="aggregator must be a mapping with provider and model.",
                    code="missing_aggregator",
                )
            )
        else:
            a_prov = str(agg.get("provider") or "").strip()
            a_model = str(agg.get("model") or "").strip()
            if a_prov.lower() == "moa":
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{ppath}.aggregator.provider",
                        message="Recursive MoA is forbidden: aggregator provider cannot be 'moa'.",
                        code="recursive_moa_forbidden",
                    )
                )
            elif not a_prov:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{ppath}.aggregator.provider",
                        message="aggregator requires non-empty provider.",
                        code="missing_aggregator_provider",
                    )
                )
            if not a_model:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{ppath}.aggregator.model",
                        message="aggregator requires non-empty model.",
                        code="missing_aggregator_model",
                    )
                )
            if "reasoning_effort" in agg:
                issues.extend(
                    validate_thinking_effort(
                        a_prov,
                        a_model,
                        agg["reasoning_effort"],
                        path=f"{ppath}.aggregator.reasoning_effort",
                    )
                )

        for temp_key in ("reference_temperature", "aggregator_temperature"):
            if temp_key in preset and preset[temp_key] is not None:
                if not _is_finite_number(preset[temp_key]):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"{ppath}.{temp_key}",
                            message=f"{temp_key} must be a finite number or null.",
                            code="invalid_temperature",
                        )
                    )

        if "reference_timeout" in preset and preset["reference_timeout"] is not None:
            rt = preset["reference_timeout"]
            if not _is_finite_number(rt) or float(rt) <= 0:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{ppath}.reference_timeout",
                        message="reference_timeout must be a positive finite number or null.",
                        code="invalid_reference_timeout",
                    )
                )

        if "degraded_reference_policy" in preset and preset["degraded_reference_policy"] is not None:
            drp = str(preset["degraded_reference_policy"]).strip().lower()
            if drp not in ("loud", "silent"):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{ppath}.degraded_reference_policy",
                        message="degraded_reference_policy must be 'loud' or 'silent'.",
                        code="invalid_degraded_reference_policy",
                    )
                )

        if "fanout" in preset and preset["fanout"] is not None:
            fanout_raw = preset["fanout"]
            fanout_valid = False
            if isinstance(fanout_raw, Mapping):
                mode = str(fanout_raw.get("mode") or "").strip().lower()
                if mode in ("user_turn", "per_iteration"):
                    fanout_valid = True
                elif mode == "every_n":
                    n = fanout_raw.get("n")
                    if not isinstance(n, bool) and isinstance(n, int) and n >= 1:
                        fanout_valid = True
            elif isinstance(fanout_raw, str):
                s = fanout_raw.strip().lower()
                if s in ("user_turn", "per_iteration"):
                    fanout_valid = True
                else:
                    m = EVERY_N_RE.match(s)
                    if m and int(m.group(1)) >= 1:
                        fanout_valid = True
            if not fanout_valid:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        path=f"{ppath}.fanout",
                        message="fanout must be 'user_turn', 'per_iteration', or 'every_n:<N>' (N >= 2).",
                        code="invalid_fanout",
                    )
                )

    _validate_finite_numbers(raw, "moa", issues)
    return issues


def _normalize_provider_stub(raw_stub: Mapping[str, Any]) -> dict[str, Any]:
    stub: dict[str, Any] = {}
    for k, v in raw_stub.items():
        k_str = str(k)
        if k_str not in PROVIDER_STUB_KEYS:
            continue
        if k_str == "headers" and isinstance(v, Mapping):
            stub["headers"] = _strip_headers(v)
        elif k_str == "key_env":
            stub["key_env"] = str(v).strip() if v is not None else ""
        else:
            stub[k_str] = strip_secrets(v)
    return stub


def normalize_scope(scope: Mapping[str, Any] | None) -> dict[str, bool]:
    out = dict(DEFAULT_SCOPE)
    if isinstance(scope, Mapping):
        for k in SCOPE_KEYS:
            if k in scope:
                out[k] = bool(scope[k])
    return out


def normalize_merge_mode(merge_mode: Mapping[str, Any] | None) -> dict[str, str]:
    out = dict(DEFAULT_MERGE_MODE)
    if isinstance(merge_mode, Mapping):
        for k in SCOPE_KEYS:
            if k in merge_mode:
                mode = str(merge_mode[k]).strip().lower()
                if mode in ("patch", "replace"):
                    out[k] = mode
    return out


def validate_fallback_shape(
    pack: Mapping[str, Any], mode: str, *, path: str = "fallback_providers"
) -> list[ValidationIssue]:
    """Only an explicit list can replace the chain; an omitted patch is a no-op."""
    if mode == "patch" and "fallback_providers" not in pack:
        return []
    entries = pack.get("fallback_providers")
    if not isinstance(entries, list):
        return [ValidationIssue("error", path,
                                "fallback_providers must be a list. Use [] to clear it in Replace mode.",
                                "invalid_fallback_providers")]
    return [ValidationIssue("error", f"{path}[{idx}]",
                            "fallback_providers entry must be a mapping.", "invalid_fallback_entry")
            for idx, entry in enumerate(entries) if not isinstance(entry, Mapping)]


def validate_provider_shape(pack: Mapping[str, Any], mode: str) -> list[ValidationIssue]:
    """A replacement must be explicit. Never drop an invalid row and replace with the rest."""
    if mode == "patch" and "providers" not in pack:
        return []
    providers = pack.get("providers")
    if not isinstance(providers, Mapping):
        return [ValidationIssue("error", "providers",
                                "providers must be a mapping. Use {} to clear it in Replace mode.",
                                "invalid_providers_type")]
    return [ValidationIssue("error", f"providers.{slug}", "Provider entry must be a mapping.",
                            "invalid_provider_entry")
            for slug, stub in providers.items() if not isinstance(stub, Mapping)]


def normalize_pack(raw: Any) -> dict[str, Any]:
    """Normalize and strip all secrets from a Model Matrix Pack."""
    src = strip_secrets(dict(raw)) if isinstance(raw, Mapping) else {}
    now = _utc_now_iso()
    scope = normalize_scope(src.get("scope"))
    merge_mode = normalize_merge_mode(src.get("merge_mode"))

    name = str(src.get("name") or "").strip()
    pack: dict[str, Any] = {
        "version": 1,
        "name": name,
        "title": str(src.get("title") or name).strip(),
        "description": str(src.get("description") or "").strip(),
        "created_at": str(src.get("created_at") or now).strip(),
        "updated_at": str(src.get("updated_at") or now).strip(),
        "source_hint": str(src.get("source_hint") or "").strip(),
        "scope": scope,
        "merge_mode": merge_mode,
    }

    if "auxiliary" in src:
        pack["auxiliary"] = normalize_auxiliary(src.get("auxiliary", {}))
    if "delegation" in src:
        pack["delegation"] = normalize_delegation(src.get("delegation", {}))
    raw_moa_in = src.get("moa")
    has_moa_content = isinstance(raw_moa_in, Mapping) and (
        bool(raw_moa_in.get("presets"))
        or "reference_models" in raw_moa_in
        or "aggregator" in raw_moa_in
    )
    if (scope["moa"] and "moa" in src) or has_moa_content:
        pack["moa"] = normalize_moa(raw_moa_in or {})

    if scope["model"] and isinstance(src.get("model"), Mapping):
        pack["model"] = strip_secrets(dict(src["model"]))
    if scope["fallback_providers"] and isinstance(src.get("fallback_providers"), list):
        pack["fallback_providers"] = [
            strip_secrets(dict(x))
            for x in src["fallback_providers"]
            if isinstance(x, Mapping)
        ]
    if scope["providers"] and isinstance(src.get("providers"), Mapping):
        pack["providers"] = {
            str(slug): _normalize_provider_stub(stub)
            for slug, stub in src["providers"].items()
            if isinstance(stub, Mapping)
        }

    return strip_secrets(pack)


def validate_pack_name(name: Any) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    if not isinstance(name, str) or not name.strip():
        issues.append(
            ValidationIssue(
                severity="error",
                path="name",
                message="Pack name is required.",
                code="missing_pack_name",
            )
        )
        return issues
    n = name.strip()
    if ".." in n or "/" in n or "\\" in n or not PACK_NAME_RE.match(n):
        issues.append(
            ValidationIssue(
                severity="error",
                path="name",
                message=f"Pack name '{n}' must match {PACK_NAME_RE.pattern} without path separators or '..'.",
                code="invalid_pack_name",
            )
        )
    return issues


def validate_pack(raw: Any) -> list[ValidationIssue]:
    """Validate an entire Model Matrix Pack across metadata, scopes, and routing planes."""
    issues: list[ValidationIssue] = []
    if not isinstance(raw, Mapping):
        issues.append(
            ValidationIssue(
                severity="error",
                path="",
                message="Pack must be a mapping.",
                code="invalid_pack_type",
            )
        )
        return issues

    version = raw.get("version", 1)
    if isinstance(version, bool) or version != 1:
        issues.append(
            ValidationIssue(
                severity="error",
                path="version",
                message="Pack version must be 1.",
                code="invalid_pack_version",
            )
        )

    issues.extend(validate_pack_name(raw.get("name")))

    # Inspect raw fields first: normalizers can fill in defaults, canonicalize
    # aliases or rebuild flattened MoA slots from their selected preset.
    for path, route in iter_routes(raw):
        problem = selection_error(path, route)
        if problem:
            field, message = problem
            issues.append(ValidationIssue("error", ".".join((*path, field)), message, "invalid_route_binding"))
        for key, value in route.items():
            kind = _credential_kind(str(key))
            if kind == "pointer" and value not in (None, "") and not (
                isinstance(value, str) and _ENV_NAME.fullmatch(value)
            ):
                issues.append(ValidationIssue("error", ".".join(path), "Invalid credential reference.", "invalid_key_env"))

    raw_scope = raw.get("scope")
    if "scope" in raw and not isinstance(raw_scope, Mapping):
        issues.append(
            ValidationIssue(
                severity="error",
                path="scope",
                message="Pack scope must be a mapping.",
                code="invalid_scope_type",
            )
        )
    elif isinstance(raw_scope, Mapping):
        for key in SCOPE_KEYS:
            if key in raw_scope and not isinstance(raw_scope[key], bool):
                issues.append(ValidationIssue("error", f"scope.{key}",
                                              f"scope.{key} must be a boolean.", "invalid_scope_value"))
    scope = normalize_scope(raw_scope if isinstance(raw_scope, Mapping) else None)

    raw_mode = raw.get("merge_mode")
    if "merge_mode" in raw:
        if not isinstance(raw_mode, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path="merge_mode",
                    message="Pack merge_mode must be a mapping.",
                    code="invalid_merge_mode_type",
                )
            )
        else:
            for k, v in raw_mode.items():
                if str(k) in SCOPE_KEYS and str(v).strip().lower() not in ("patch", "replace"):
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"merge_mode.{k}",
                            message=f"merge_mode.{k} must be 'patch' or 'replace'.",
                            code="invalid_merge_mode_value",
                        )
                    )

    for section in ("auxiliary", "delegation", "moa", "model"):
        if scope[section] and section in raw and raw[section] is None:
            issues.append(ValidationIssue("error", section, f"{section} must be a mapping.",
                                          f"invalid_{section}_type"))

    if scope["auxiliary"] or ("auxiliary" in raw and raw["auxiliary"] is not None):
        issues.extend(validate_auxiliary(raw.get("auxiliary")))

    if scope["delegation"] or ("delegation" in raw and raw["delegation"] is not None):
        issues.extend(validate_delegation(raw.get("delegation")))

    raw_moa = raw.get("moa")
    has_nonempty_moa_presets = (
        isinstance(raw_moa, Mapping)
        and isinstance(raw_moa.get("presets"), Mapping)
        and bool(raw_moa.get("presets"))
    )
    if scope["moa"] or has_nonempty_moa_presets:
        issues.extend(validate_moa(raw_moa))

    if scope["model"] and "model" in raw and raw["model"] is not None:
        m = raw["model"]
        if not isinstance(m, Mapping):
            issues.append(
                ValidationIssue(
                    severity="error",
                    path="model",
                    message="model must be a mapping.",
                    code="invalid_model_type",
                )
            )
        else:
            _validate_finite_numbers(m, "model", issues)
            if "reasoning_effort" in m:
                issues.extend(
                    validate_thinking_effort(
                        str(m.get("provider") or ""),
                        str(m.get("default") or m.get("model") or ""),
                        m["reasoning_effort"],
                        path="model.reasoning_effort",
                    )
                )

    if scope["fallback_providers"]:
        issues.extend(validate_fallback_shape(raw, normalize_merge_mode(raw_mode)["fallback_providers"]))
        fps = raw.get("fallback_providers")
        if isinstance(fps, list):
            _validate_finite_numbers(fps, "fallback_providers", issues)
            for idx, fb in enumerate(fps):
                fpath = f"fallback_providers[{idx}]"
                if not isinstance(fb, Mapping):
                    continue
                if not str(fb.get("model") or "").strip():
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"{fpath}.model",
                            message="fallback_providers entry requires non-empty model.",
                            code="missing_fallback_model",
                        )
                    )
                if not str(fb.get("provider") or "").strip() and not str(fb.get("base_url") or "").strip():
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            path=f"{fpath}.provider",
                            message="fallback_providers entry requires provider or base_url.",
                            code="missing_fallback_provider",
                        )
                    )

    if scope["providers"]:
        issues.extend(validate_provider_shape(raw, normalize_merge_mode(raw_mode)["providers"]))
        if isinstance(raw.get("providers"), Mapping):
            _validate_finite_numbers(raw["providers"], "providers", issues)

    return issues


def capture_pack_from_config(
    config: Mapping[str, Any],
    *,
    name: str,
    title: str = "",
    description: str = "",
    scope: Mapping[str, bool] | None = None,
    merge_mode: Mapping[str, str] | None = None,
    source_hint: str = "",
) -> dict[str, Any]:
    """Capture a secret-stripped Model Matrix Pack from a target config mapping."""
    eff_scope = normalize_scope(scope)
    eff_mode = normalize_merge_mode(merge_mode)
    now = _utc_now_iso()

    raw_moa_cfg = config.get("moa")
    norm_moa_cfg = (
        normalize_moa(raw_moa_cfg) if isinstance(raw_moa_cfg, Mapping) else {}
    )
    has_moa_presets = bool(norm_moa_cfg.get("presets"))
    # Optional CLI capture flags do not create a usable MoA preset.
    if not has_moa_presets:
        eff_scope["moa"] = False

    raw_pack: dict[str, Any] = {
        "version": 1,
        "name": name,
        "title": title or name,
        "description": description,
        "created_at": now,
        "updated_at": now,
        "source_hint": source_hint,
        "scope": eff_scope,
        "merge_mode": eff_mode,
    }

    if eff_scope["auxiliary"]:
        raw_pack["auxiliary"] = normalize_auxiliary(
            config.get("auxiliary", {}), include_builtin_defaults=False
        )
    if eff_scope["delegation"]:
        raw_pack["delegation"] = normalize_delegation(config.get("delegation", {}))
    if eff_scope["moa"]:
        raw_pack["moa"] = norm_moa_cfg
    if eff_scope["model"] and isinstance(config.get("model"), Mapping):
        raw_pack["model"] = strip_secrets(dict(config["model"]))
    if eff_scope["fallback_providers"] and isinstance(config.get("fallback_providers"), list):
        raw_pack["fallback_providers"] = [
            strip_secrets(dict(x))
            for x in config["fallback_providers"]
            if isinstance(x, Mapping)
        ]
    if eff_scope["providers"] and isinstance(config.get("providers"), Mapping):
        raw_pack["providers"] = {
            str(slug): _normalize_provider_stub(stub)
            for slug, stub in config["providers"].items()
            if isinstance(stub, Mapping)
        }

    return normalize_pack(raw_pack)
