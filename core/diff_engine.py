"""Structural diff engine and target secret-reference preservation across routing planes."""

from __future__ import annotations

import copy
from typing import Any, Iterator, Mapping

try:
    from hermes_cli.config import redact_config_value as _hermes_redact_config_value
except ImportError:
    _hermes_redact_config_value = None

try:
    from agent.redact import redact_sensitive_text as _hermes_redact_sensitive_text
except ImportError:
    _hermes_redact_sensitive_text = None

from .schema import (
    AUX_GLOBAL_KEYS,
    BUILTIN_AUX_SLOTS,
    MOA_FLATTENED_KEYS,
    RETIRED_AUX_SLOTS,
    SCOPE_KEYS,
    SECRET_KEY_NAMES,
    _AUX_TIMEOUT_DEFAULTS,
    _is_auth_header,
    is_env_template,
    normalize_merge_mode,
    normalize_moa,
    normalize_moa_fanout,
    normalize_scope,
    strip_secrets,
)


class RoutingCredentialConflict(ValueError):
    """A routing change would reuse an existing target credential at a new destination."""

    def __init__(self, path: str) -> None:
        self.path = path
        super().__init__(
            f"Changing the provider or endpoint for {path} would reuse its existing credential. "
            "Specify a credential reference for the new destination or remove the old override "
            "in Hermes, then retry."
        )


def _named_entries(value: Any) -> Iterator[tuple[str, Mapping[str, Any]]]:
    if isinstance(value, list):
        for entry in value:
            if isinstance(entry, Mapping) and entry.get("name"):
                yield str(entry["name"]).strip(), entry


def _credential_routes(config: Mapping[str, Any]) -> Iterator[tuple[tuple[str, ...], Mapping[str, Any]]]:
    for section in ("auxiliary", "providers"):
        routes = config.get(section)
        if isinstance(routes, Mapping):
            for name, route in routes.items():
                if isinstance(route, Mapping):
                    yield (section, str(name)), route

    model = config.get("model")
    if isinstance(model, Mapping):
        yield ("model",), model

    delegation = config.get("delegation")
    if not isinstance(delegation, Mapping):
        return
    yield ("delegation",), delegation
    backends = delegation.get("backends")
    model_map = backends.get("model_map") if isinstance(backends, Mapping) else None
    if not isinstance(model_map, Mapping):
        return
    prefix = ("delegation", "backends", "model_map")
    for name, route in _named_entries(model_map.get("options")):
        yield (*prefix, "options", name), route
    for preset_name, preset in _named_entries(model_map.get("presets")):
        for name, route in _named_entries(preset.get("options")):
            yield (*prefix, "presets", preset_name, "options", name), route


def _credential_destination(route: Mapping[str, Any]) -> tuple[str, str]:
    provider = str(route.get("provider") or "").strip().lower() or "auto"
    base_url = route.get("base_url") or route.get("baseUrl") or route.get("url")
    return provider, str(base_url or "").strip().rstrip("/")


def _credential_overrides(route: Mapping[str, Any]) -> dict[tuple[str, ...], Any]:
    credentials = {
        (str(key).strip().lower(),): value
        for key, value in route.items()
        if str(key).strip().lower() in SECRET_KEY_NAMES | {"key_env", "api_key_env"}
        and value not in (None, "")
    }
    headers = route.get("headers")
    if isinstance(headers, Mapping):
        credentials.update(
            (("headers", str(key).strip().lower()), value)
            for key, value in headers.items()
            if _is_auth_header(str(key)) and value not in (None, "")
        )
    return credentials


def _validate_routing_credentials(before: Mapping[str, Any], after: Mapping[str, Any]) -> None:
    current_routes = dict(_credential_routes(before))
    for path, route in _credential_routes(after):
        current = current_routes.get(path)
        if current is None or _credential_destination(current) == _credential_destination(route):
            continue
        existing = _credential_overrides(current)
        retained = _credential_overrides(route)
        if any(key in existing and existing[key] == value for key, value in retained.items()):
            raise RoutingCredentialConflict(".".join(path))


def _redact_value(val: Any) -> Any:
    """Redact any credentials from diff output values."""
    cleaned = strip_secrets(val)
    if isinstance(cleaned, str):
        if is_env_template(cleaned):
            return cleaned
        if _hermes_redact_sensitive_text is not None:
            try:
                return _hermes_redact_sensitive_text(cleaned)
            except Exception:
                pass
        return cleaned
    if isinstance(cleaned, Mapping):
        out: dict[str, Any] = {}
        for k, v in cleaned.items():
            k_str = str(k)
            if k_str.lower() in ("api_key", "token", "secret", "password") and _hermes_redact_config_value is not None:
                if isinstance(v, str) and v and not is_env_template(v):
                    try:
                        out[k_str] = _hermes_redact_config_value(k_str, v)
                        continue
                    except Exception:
                        pass
            out[k_str] = _redact_value(v)
        return out
    if isinstance(cleaned, list):
        return [_redact_value(item) for item in cleaned]
    return cleaned


def _preserve_api_key(incoming: dict[str, Any], existing: Mapping[str, Any] | None) -> None:
    """Keep *existing* ``api_key`` if *incoming* has blank or omitted ``api_key``."""
    if not isinstance(existing, Mapping):
        return
    existing_key = existing.get("api_key")
    if not isinstance(existing_key, str) or not existing_key:
        return
    inc_key = incoming.get("api_key")
    if inc_key is None or inc_key == "":
        incoming["api_key"] = existing_key


def _fallback_route_key(entry: Mapping[str, Any]) -> tuple[str, str, str]:
    return (
        str(entry.get("provider") or "").strip(),
        str(entry.get("model") or "").strip(),
        str(entry.get("base_url") or "").strip().rstrip("/"),
    )


def _preserve_fallback_chain_keys(
    incoming_chain: list[dict[str, Any]],
    existing_chain: Any,
) -> None:
    if not isinstance(existing_chain, list):
        return
    by_route: dict[tuple[str, str, str], Mapping[str, Any]] = {}
    for entry in existing_chain:
        if isinstance(entry, Mapping):
            by_route.setdefault(_fallback_route_key(entry), entry)
    for item in incoming_chain:
        if isinstance(item, dict):
            _preserve_api_key(item, by_route.get(_fallback_route_key(item)))


def _apply_auxiliary(
    current_aux: Mapping[str, Any] | None,
    pack_aux: Mapping[str, Any],
    mode: str,
) -> dict[str, Any]:
    cur = copy.deepcopy(dict(current_aux)) if isinstance(current_aux, Mapping) else {}
    inc = copy.deepcopy(dict(pack_aux))
    for retired in RETIRED_AUX_SLOTS:
        cur.pop(retired, None)
        inc.pop(retired, None)

    if mode == "replace":
        next_aux: dict[str, Any] = {}
        for gkey in AUX_GLOBAL_KEYS:
            if gkey in inc:
                next_aux[gkey] = inc[gkey]
            elif gkey in cur:
                next_aux[gkey] = cur[gkey]
        for slot_name, slot_val in inc.items():
            if slot_name in AUX_GLOBAL_KEYS:
                continue
            if isinstance(slot_val, Mapping):
                merged_slot = copy.deepcopy(dict(slot_val))
                existing_slot = cur.get(slot_name)
                if isinstance(existing_slot, Mapping):
                    _preserve_api_key(merged_slot, existing_slot)
                    if isinstance(merged_slot.get("fallback_chain"), list):
                        _preserve_fallback_chain_keys(
                            merged_slot["fallback_chain"],
                            existing_slot.get("fallback_chain"),
                        )
                next_aux[slot_name] = merged_slot
        return next_aux

    # Patch mode: update global keys and merge specified slots while keeping operational keys
    next_aux = cur
    for gkey in AUX_GLOBAL_KEYS:
        if gkey in inc:
            next_aux[gkey] = inc[gkey]

    for slot_name, slot_val in inc.items():
        if slot_name in AUX_GLOBAL_KEYS:
            continue
        if not isinstance(slot_val, Mapping):
            next_aux[slot_name] = copy.deepcopy(slot_val)
            continue
        existing_slot = next_aux.get(slot_name)
        if isinstance(existing_slot, Mapping):
            merged_slot = copy.deepcopy(dict(existing_slot))
            for k, v in slot_val.items():
                if k == "api_key" and (v is None or v == "") and merged_slot.get("api_key"):
                    continue
                merged_slot[k] = copy.deepcopy(v)
            _preserve_api_key(merged_slot, existing_slot)
            if isinstance(merged_slot.get("fallback_chain"), list):
                _preserve_fallback_chain_keys(
                    merged_slot["fallback_chain"],
                    existing_slot.get("fallback_chain"),
                )
            next_aux[slot_name] = merged_slot
        else:
            next_aux[slot_name] = copy.deepcopy(dict(slot_val))

    return next_aux


def _merge_named_list(
    existing_items: Any,
    incoming_items: list[dict[str, Any]],
    mode: str,
) -> list[dict[str, Any]]:
    existing_by_name: dict[str, dict[str, Any]] = {}
    ordered_names: list[str] = []
    if isinstance(existing_items, list):
        for item in existing_items:
            if isinstance(item, Mapping):
                name = str(item.get("name") or "").strip()
                if name:
                    existing_by_name[name] = copy.deepcopy(dict(item))
                    ordered_names.append(name)

    if mode == "replace":
        result: list[dict[str, Any]] = []
        for item in incoming_items:
            copied = copy.deepcopy(dict(item))
            name = str(copied.get("name") or "").strip()
            ex = existing_by_name.get(name)
            _preserve_api_key(copied, ex)
            if isinstance(copied.get("fallback_providers"), list) and ex:
                _preserve_fallback_chain_keys(
                    copied["fallback_providers"], ex.get("fallback_providers")
                )
            result.append(copied)
        return result

    # Patch mode: upsert by name, preserve existing order then append new ones
    inc_by_name: dict[str, dict[str, Any]] = {}
    inc_order: list[str] = []
    for item in incoming_items:
        copied = copy.deepcopy(dict(item))
        name = str(copied.get("name") or "").strip()
        if name:
            inc_by_name[name] = copied
            if name not in inc_order:
                inc_order.append(name)

    result = []
    seen: set[str] = set()
    for name in ordered_names:
        if name in inc_by_name:
            merged = copy.deepcopy(existing_by_name[name])
            inc_item = inc_by_name[name]
            for k, v in inc_item.items():
                if k == "api_key" and (v is None or v == "") and merged.get("api_key"):
                    continue
                merged[k] = copy.deepcopy(v)
            _preserve_api_key(merged, existing_by_name[name])
            if isinstance(inc_item.get("fallback_providers"), list):
                _preserve_fallback_chain_keys(
                    merged["fallback_providers"], existing_by_name[name].get("fallback_providers")
                )
            result.append(merged)
        else:
            result.append(existing_by_name[name])
        seen.add(name)

    for name in inc_order:
        if name not in seen:
            result.append(inc_by_name[name])
    return result


def _merge_model_map_presets(
    existing_presets: Any,
    incoming_presets: list[dict[str, Any]],
    mode: str,
) -> list[dict[str, Any]]:
    existing_by_name: dict[str, dict[str, Any]] = {}
    ordered_names: list[str] = []
    if isinstance(existing_presets, list):
        for p in existing_presets:
            if isinstance(p, Mapping):
                pname = str(p.get("name") or "").strip()
                if pname:
                    existing_by_name[pname] = copy.deepcopy(dict(p))
                    ordered_names.append(pname)

    def _with_preserved_preset_secrets(
        inc_preset: Mapping[str, Any], ex_preset: Mapping[str, Any] | None
    ) -> dict[str, Any]:
        out_p = copy.deepcopy(dict(inc_preset))
        ex_opts = ex_preset.get("options", []) if isinstance(ex_preset, Mapping) else []
        inc_opts = out_p.get("options", [])
        if isinstance(inc_opts, list):
            out_p["options"] = _merge_named_list(ex_opts, inc_opts, "replace")
        return out_p

    if mode == "replace":
        return [
            _with_preserved_preset_secrets(
                p, existing_by_name.get(str(p.get("name") or "").strip())
            )
            for p in incoming_presets
            if isinstance(p, Mapping)
        ]

    inc_by_name: dict[str, dict[str, Any]] = {}
    inc_order: list[str] = []
    for p in incoming_presets:
        if isinstance(p, Mapping):
            pname = str(p.get("name") or "").strip()
            if pname:
                inc_by_name[pname] = copy.deepcopy(dict(p))
                if pname not in inc_order:
                    inc_order.append(pname)

    result: list[dict[str, Any]] = []
    seen: set[str] = set()
    for pname in ordered_names:
        if pname in inc_by_name:
            result.append(
                _with_preserved_preset_secrets(
                    inc_by_name[pname], existing_by_name[pname]
                )
            )
        else:
            result.append(existing_by_name[pname])
        seen.add(pname)
    for pname in inc_order:
        if pname not in seen:
            result.append(_with_preserved_preset_secrets(inc_by_name[pname], None))
    return result


def _apply_delegation(
    current_del: Mapping[str, Any] | None,
    pack_del: Mapping[str, Any],
    mode: str,
) -> dict[str, Any]:
    cur = copy.deepcopy(dict(current_del)) if isinstance(current_del, Mapping) else {}
    inc = copy.deepcopy(dict(pack_del))

    next_del = copy.deepcopy(cur)
    for k, v in inc.items():
        if k == "backends":
            continue
        if k == "api_key" and (v is None or v == "") and cur.get("api_key"):
            continue
        if k == "provider" and isinstance(v, str) and v.strip().lower() == "auto":
            next_del["provider"] = ""
            continue
        next_del[k] = copy.deepcopy(v)
    _preserve_api_key(next_del, cur)
    if str(next_del.get("provider") or "").strip().lower() == "auto":
        next_del["provider"] = ""
    if isinstance(next_del.get("fallback_providers"), list):
        _preserve_fallback_chain_keys(
            next_del["fallback_providers"], cur.get("fallback_providers")
        )

    inc_backends = inc.get("backends")
    if isinstance(inc_backends, Mapping):
        cur_backends = (
            copy.deepcopy(dict(cur.get("backends") or {}))
            if isinstance(cur.get("backends"), Mapping)
            else {}
        )
        if "model_map" in inc_backends and isinstance(inc_backends["model_map"], Mapping):
            inc_mm = inc_backends["model_map"]
            cur_mm = (
                dict(cur_backends.get("model_map") or {})
                if isinstance(cur_backends.get("model_map"), Mapping)
                else {}
            )
            next_mm = copy.deepcopy(cur_mm)
            for k, v in inc_mm.items():
                if k not in ("options", "default", "presets", "active_preset"):
                    next_mm[k] = copy.deepcopy(v)

            if mode == "replace":
                inc_opts = inc_mm.get("options", [])
                next_mm["options"] = _merge_named_list(
                    cur_mm.get("options", []),
                    inc_opts if isinstance(inc_opts, list) else [],
                    "replace",
                )
                next_mm["default"] = str(inc_mm.get("default") or "").strip()
                inc_presets = inc_mm.get("presets", [])
                next_mm["presets"] = _merge_model_map_presets(
                    cur_mm.get("presets", []),
                    inc_presets if isinstance(inc_presets, list) else [],
                    "replace",
                )
                next_mm["active_preset"] = str(inc_mm.get("active_preset") or "").strip()
            else:
                if "options" in inc_mm and isinstance(inc_mm["options"], list):
                    next_mm["options"] = _merge_named_list(
                        cur_mm.get("options", []), inc_mm["options"], "patch"
                    )
                if "default" in inc_mm:
                    next_mm["default"] = str(inc_mm.get("default") or "").strip()
                if "presets" in inc_mm and isinstance(inc_mm["presets"], list):
                    next_mm["presets"] = _merge_model_map_presets(
                        cur_mm.get("presets", []), inc_mm["presets"], "patch"
                    )
                if "active_preset" in inc_mm:
                    next_mm["active_preset"] = str(inc_mm.get("active_preset") or "").strip()

            cur_backends["model_map"] = next_mm

        if "profile_routes" in inc_backends and isinstance(
            inc_backends["profile_routes"], Mapping
        ):
            inc_pr = inc_backends["profile_routes"]
            cur_pr = (
                dict(cur_backends.get("profile_routes") or {})
                if isinstance(cur_backends.get("profile_routes"), Mapping)
                else {}
            )
            if mode == "replace":
                cur_backends["profile_routes"] = copy.deepcopy(dict(inc_pr))
            else:
                next_pr = copy.deepcopy(cur_pr)
                if "profiles" in inc_pr and isinstance(inc_pr["profiles"], list):
                    next_pr["profiles"] = _merge_named_list(
                        cur_pr.get("profiles", []), inc_pr["profiles"], "patch"
                    )
                if "default" in inc_pr:
                    next_pr["default"] = str(inc_pr.get("default") or "").strip()
                cur_backends["profile_routes"] = next_pr

        for b_key, b_val in inc_backends.items():
            if b_key not in ("model_map", "profile_routes"):
                cur_backends[b_key] = copy.deepcopy(b_val)

        next_del["backends"] = cur_backends

    return next_del


def _apply_moa(
    current_moa: Mapping[str, Any] | None,
    pack_moa: Mapping[str, Any],
    mode: str,
) -> dict[str, Any]:
    cur = copy.deepcopy(dict(current_moa)) if isinstance(current_moa, Mapping) else {}
    inc = normalize_moa(pack_moa)

    # Preserve unknown sibling operational keys (save_traces, trace_dir, custom keys)
    reserved = {
        "default_preset",
        "active_preset",
        "privacy_filter",
        "presets",
        *MOA_FLATTENED_KEYS,
    }
    next_moa: dict[str, Any] = {}
    for k, v in cur.items():
        if k not in reserved:
            next_moa[k] = copy.deepcopy(v)
    for k, v in inc.items():
        if k not in reserved:
            next_moa[k] = copy.deepcopy(v)

    if mode == "replace":
        next_presets = copy.deepcopy(inc.get("presets") or {})
    else:
        cur_presets = (
            copy.deepcopy(dict(cur.get("presets") or {}))
            if isinstance(cur.get("presets"), Mapping)
            else {}
        )
        for pname, pval in (inc.get("presets") or {}).items():
            cur_presets[pname] = copy.deepcopy(pval)
        next_presets = cur_presets

    default_preset = str(
        inc.get("default_preset") or cur.get("default_preset") or ""
    ).strip()
    if default_preset not in next_presets and next_presets:
        default_preset = "default" if "default" in next_presets else next(iter(next_presets))

    active_preset = str(
        inc.get("active_preset")
        if "active_preset" in pack_moa
        else cur.get("active_preset", "")
    ).strip()
    if active_preset and active_preset not in next_presets:
        active_preset = ""

    next_moa["default_preset"] = default_preset
    next_moa["active_preset"] = active_preset
    next_moa["privacy_filter"] = (
        inc["privacy_filter"]
        if "privacy_filter" in pack_moa
        else cur.get("privacy_filter", "")
    )
    next_moa["presets"] = next_presets

    if default_preset and default_preset in next_presets:
        base = next_presets[default_preset]
        for key in MOA_FLATTENED_KEYS:
            if key in base:
                next_moa[key] = copy.deepcopy(base[key])

    return next_moa


def _apply_providers(
    current_providers: Mapping[str, Any] | None,
    pack_providers: Mapping[str, Any],
    mode: str,
) -> dict[str, Any]:
    cur = copy.deepcopy(dict(current_providers)) if isinstance(current_providers, Mapping) else {}
    if mode == "replace":
        next_p: dict[str, Any] = {}
        for slug, stub in pack_providers.items():
            if isinstance(stub, Mapping):
                merged = copy.deepcopy(dict(stub))
                _preserve_api_key(merged, cur.get(slug))
                next_p[str(slug)] = merged
        return next_p

    next_p = cur
    for slug, stub in pack_providers.items():
        if not isinstance(stub, Mapping):
            continue
        existing = next_p.get(slug)
        if isinstance(existing, Mapping):
            merged = copy.deepcopy(dict(existing))
            for k, v in stub.items():
                if k == "api_key" and (v is None or v == "") and merged.get("api_key"):
                    continue
                merged[k] = copy.deepcopy(v)
            _preserve_api_key(merged, existing)
            next_p[str(slug)] = merged
        else:
            next_p[str(slug)] = copy.deepcopy(dict(stub))
    return next_p


def _restore_provider_credentials(snapshot: dict[str, Any], current: Mapping[str, Any]) -> None:
    for key, content in snapshot.items():
        existing = current.get(key)
        lowered = str(key).strip().lower()
        if content == "" and lowered in SECRET_KEY_NAMES and existing not in (None, ""):
            snapshot[key] = copy.deepcopy(existing)
        elif isinstance(content, dict) and isinstance(existing, Mapping):
            if lowered == "headers":
                for header, value in existing.items():
                    if _is_auth_header(str(header)) and header not in content and not is_env_template(value):
                        content[header] = copy.deepcopy(value)
            _restore_provider_credentials(content, existing)


def preserve_target_secrets_on_sections(
    current_raw: Mapping[str, Any],
    sections_map: Mapping[str, Any],
) -> dict[str, Any]:
    """Preserve target credentials when restoring sections from a secret-scrubbed snapshot."""
    restored = copy.deepcopy(dict(sections_map))

    if isinstance(restored.get("auxiliary"), Mapping) and isinstance(
        current_raw.get("auxiliary"), Mapping
    ):
        cur_aux = current_raw["auxiliary"]
        for slot_name, slot_val in restored["auxiliary"].items():
            if isinstance(slot_val, dict) and isinstance(cur_aux.get(slot_name), Mapping):
                _preserve_api_key(slot_val, cur_aux[slot_name])
                if isinstance(slot_val.get("fallback_chain"), list):
                    _preserve_fallback_chain_keys(
                        slot_val["fallback_chain"],
                        cur_aux[slot_name].get("fallback_chain"),
                    )

    if isinstance(restored.get("delegation"), Mapping) and isinstance(
        current_raw.get("delegation"), Mapping
    ):
        cur_del = current_raw["delegation"]
        del_sec = restored["delegation"]
        if isinstance(del_sec, dict):
            _preserve_api_key(del_sec, cur_del)
            if isinstance(del_sec.get("fallback_providers"), list):
                _preserve_fallback_chain_keys(
                    del_sec["fallback_providers"], cur_del.get("fallback_providers")
                )
            cur_mm = (
                cur_del.get("backends", {}).get("model_map", {})
                if isinstance(cur_del.get("backends"), Mapping)
                else {}
            )
            res_mm = (
                del_sec.get("backends", {}).get("model_map")
                if isinstance(del_sec.get("backends"), Mapping)
                else None
            )
            if isinstance(res_mm, dict) and isinstance(cur_mm, Mapping):
                if isinstance(res_mm.get("options"), list):
                    res_mm["options"] = _merge_named_list(
                        cur_mm.get("options", []), res_mm["options"], "replace"
                    )
                if isinstance(res_mm.get("presets"), list):
                    res_mm["presets"] = _merge_model_map_presets(
                        cur_mm.get("presets", []), res_mm["presets"], "replace"
                    )

    if isinstance(restored.get("model"), dict) and isinstance(
        current_raw.get("model"), Mapping
    ):
        _preserve_api_key(restored["model"], current_raw["model"])

    if isinstance(restored.get("fallback_providers"), list):
        _preserve_fallback_chain_keys(
            restored["fallback_providers"], current_raw.get("fallback_providers")
        )

    if isinstance(restored.get("providers"), dict) and isinstance(
        current_raw.get("providers"), Mapping
    ):
        cur_p = current_raw["providers"]
        for slug, stub in restored["providers"].items():
            if isinstance(stub, dict) and isinstance(cur_p.get(slug), Mapping):
                _preserve_api_key(stub, cur_p[slug])
                _restore_provider_credentials(stub, cur_p[slug])

    _validate_routing_credentials(current_raw, restored)
    return restored


def _canonical_aux_slot(slot_name: str, raw_slot: Mapping[str, Any]) -> dict[str, Any]:
    """Canonicalize an auxiliary slot for zero-noise semantic diffing."""
    slot = strip_secrets(dict(raw_slot))
    prov = str(slot.get("provider") or "auto").strip() or "auto"
    if prov.lower() == "auto":
        prov = "auto"

    out: dict[str, Any] = {"provider": prov}
    model = str(slot.get("model") or "").strip()
    if model:
        out["model"] = model

    base_url = str(slot.get("base_url") or "").strip()
    if base_url:
        out["base_url"] = base_url

    ak = slot.get("api_key")
    if isinstance(ak, str) and is_env_template(ak):
        out["api_key"] = ak.strip()

    if slot_name not in ("moa_reference", "moa_aggregator"):
        eff = slot.get("reasoning_effort")
        if eff is False:
            out["reasoning_effort"] = "none"
        elif isinstance(eff, str) and eff.strip():
            out["reasoning_effort"] = eff.strip().lower()

    if slot_name != "review":
        default_timeout = _AUX_TIMEOUT_DEFAULTS.get(slot_name)
        if default_timeout is None and slot_name in BUILTIN_AUX_SLOTS:
            default_timeout = 120
        t = slot.get("timeout")
        if isinstance(t, (int, float)) and not isinstance(t, bool) and t != default_timeout:
            out["timeout"] = t

    if slot_name == "vision":
        dt = slot.get("download_timeout")
        if isinstance(dt, (int, float)) and not isinstance(dt, bool) and dt != 30:
            out["download_timeout"] = dt

    if slot_name == "compression":
        npt = slot.get("no_progress_timeout")
        if isinstance(npt, (int, float)) and not isinstance(npt, bool):
            out["no_progress_timeout"] = npt

    if slot_name in ("title_generation", "background_review"):
        if slot.get("enabled") is False:
            out["enabled"] = False
    elif slot.get("enabled") is False:
        out["enabled"] = False

    if slot_name == "title_generation":
        if slot.get("model_upgrade_enabled") is False:
            out["model_upgrade_enabled"] = False
        if slot.get("prefer_fast_model") is True:
            out["prefer_fast_model"] = True
        lang = str(slot.get("language") or "").strip()
        if lang:
            out["language"] = lang

    am = str(slot.get("api_mode") or "").strip()
    if am:
        out["api_mode"] = am

    key_env = str(slot.get("key_env") or slot.get("api_key_env") or "").strip()
    if key_env:
        out["key_env"] = key_env

    mit = slot.get("max_input_tokens")
    if isinstance(mit, int) and not isinstance(mit, bool) and mit > 0:
        out["max_input_tokens"] = mit

    eb = slot.get("extra_body")
    if isinstance(eb, Mapping) and len(eb) > 0:
        out["extra_body"] = dict(eb)

    fc = slot.get("fallback_chain")
    if isinstance(fc, list) and len(fc) > 0:
        out["fallback_chain"] = fc

    # Pure default auto slot is semantically equivalent to absent
    if out == {"provider": "auto"}:
        return {}
    return out


def _canonical_delegation_option(raw_opt: Mapping[str, Any]) -> dict[str, Any]:
    opt = strip_secrets(dict(raw_opt))
    out: dict[str, Any] = {}
    for k, v in opt.items():
        if k == "api_key":
            if isinstance(v, str) and is_env_template(v):
                out[k] = v.strip()
            continue
        if k in ("base_url", "api_mode", "reasoning_effort", "service_tier"):
            if v is False and k == "reasoning_effort":
                out[k] = "none"
            elif isinstance(v, str) and v.strip():
                out[k] = v.strip().lower() if k in ("reasoning_effort", "service_tier") else v.strip()
            continue
        if k == "daybreak":
            if v is True:
                out[k] = True
            continue
        if k == "fallback_providers":
            if isinstance(v, list) and len(v) > 0:
                out[k] = v
            continue
        if k == "provider":
            p = str(v or "").strip()
            if opt.get("daybreak") is True:
                p = "openai-codex"
            elif p.lower() == "auto":
                p = ""
            if p:
                out[k] = p
            continue
        if v is not None:
            out[k] = v.strip() if isinstance(v, str) and k in ("name", "description", "model") else v
    return out


def _canonical_moa_slot(raw_slot: Mapping[str, Any], *, include_enabled: bool) -> dict[str, Any]:
    slot = strip_secrets(dict(raw_slot))
    out: dict[str, Any] = {
        "provider": str(slot.get("provider") or "").strip(),
        "model": str(slot.get("model") or "").strip(),
    }
    eff = slot.get("reasoning_effort")
    if eff is False:
        out["reasoning_effort"] = "none"
    elif isinstance(eff, str) and eff.strip():
        out["reasoning_effort"] = eff.strip().lower()
    if include_enabled:
        out["enabled"] = bool(slot.get("enabled", True))
    for k, v in slot.items():
        if k in ("provider", "model", "reasoning_effort", "enabled", "api_key"):
            continue
        if v is not None:
            out[k] = v
    return out


def _canonical_moa_preset(raw_preset: Mapping[str, Any]) -> dict[str, Any]:
    src = strip_secrets(dict(raw_preset))
    refs_raw = src.get("reference_models")
    refs = (
        [_canonical_moa_slot(r, include_enabled=True) for r in refs_raw if isinstance(r, Mapping)]
        if isinstance(refs_raw, list)
        else []
    )
    agg_raw = src.get("aggregator")
    agg = (
        _canonical_moa_slot(agg_raw, include_enabled=False)
        if isinstance(agg_raw, Mapping)
        else {"provider": "", "model": ""}
    )
    out: dict[str, Any] = {
        "enabled": bool(src.get("enabled", True)),
        "reference_models": refs,
        "aggregator": agg,
        "degraded_reference_policy": (
            str(src.get("degraded_reference_policy") or "loud").strip().lower() or "loud"
        ),
        "fanout": normalize_moa_fanout(src.get("fanout", "user_turn")),
    }
    for opt_k in ("reference_temperature", "aggregator_temperature", "reference_timeout"):
        if src.get(opt_k) is not None:
            out[opt_k] = src[opt_k]
    for k, v in src.items():
        if k not in out and k not in ("reference_temperature", "aggregator_temperature", "reference_timeout"):
            if v is not None:
                out[k] = v
    return out


def _flatten_section_for_diff(section: str, data: Any) -> dict[str, Any]:
    """Flatten a config section into meaningful comparable units for deterministic diffs."""
    items: dict[str, Any] = {}
    if data is None:
        return items

    if section == "auxiliary" and isinstance(data, Mapping):
        for k, v in data.items():
            if k in RETIRED_AUX_SLOTS:
                continue
            if k == "transient_retries":
                if isinstance(v, int) and not isinstance(v, bool) and v != 2:
                    items[f"auxiliary.{k}"] = v
                continue
            if k == "free_only":
                if bool(v) is True:
                    items[f"auxiliary.{k}"] = True
                continue
            if k == "openrouter_model":
                if isinstance(v, str) and v.strip():
                    items[f"auxiliary.{k}"] = v.strip()
                continue
            if k == "stream_only_base_urls":
                if isinstance(v, list) and len(v) > 0:
                    items[f"auxiliary.{k}"] = v
                continue
            if isinstance(v, Mapping):
                canon = _canonical_aux_slot(str(k), v)
                if canon:
                    items[f"auxiliary.{k}"] = canon
            elif v is not None:
                items[f"auxiliary.{k}"] = v
        return items

    if section == "delegation" and isinstance(data, Mapping):
        for k, v in data.items():
            if k == "backends":
                continue
            if k == "api_key":
                if isinstance(v, str) and is_env_template(v):
                    items[f"delegation.{k}"] = v.strip()
                continue
            if k == "provider":
                p = str(v or "").strip()
                if p and p.lower() != "auto":
                    items["delegation.provider"] = p
                continue
            if k in ("model", "base_url", "api_mode", "reasoning_effort"):
                if v is False and k == "reasoning_effort":
                    items[f"delegation.{k}"] = "none"
                elif isinstance(v, str) and v.strip():
                    items[f"delegation.{k}"] = v.strip()
                continue
            if k == "fallback_providers":
                if isinstance(v, list) and len(v) > 0:
                    items[f"delegation.{k}"] = v
                continue
            if v is not None:
                items[f"delegation.{k}"] = v
        backends = data.get("backends")
        if isinstance(backends, Mapping):
            for b_key, b_val in backends.items():
                if b_key == "model_map" and isinstance(b_val, Mapping):
                    for mk, mv in b_val.items():
                        if mk == "options" and isinstance(mv, list):
                            for opt in mv:
                                if isinstance(opt, Mapping) and opt.get("name"):
                                    items[
                                        f"delegation.backends.model_map.options.{opt['name']}"
                                    ] = _canonical_delegation_option(opt)
                        elif mk == "presets" and isinstance(mv, list):
                            for p in mv:
                                if isinstance(p, Mapping) and p.get("name"):
                                    p_copy = copy.deepcopy(dict(p))
                                    if isinstance(p_copy.get("options"), list):
                                        p_copy["options"] = [
                                            _canonical_delegation_option(o)
                                            for o in p_copy["options"]
                                            if isinstance(o, Mapping)
                                        ]
                                    items[
                                        f"delegation.backends.model_map.presets.{p['name']}"
                                    ] = p_copy
                        elif mk in ("default", "active_preset"):
                            s = str(mv or "").strip()
                            if s:
                                items[f"delegation.backends.model_map.{mk}"] = s
                        elif mv is not None:
                            items[f"delegation.backends.model_map.{mk}"] = mv
                elif b_key == "profile_routes" and isinstance(b_val, Mapping):
                    for pk, pv in b_val.items():
                        if pk == "profiles" and isinstance(pv, list):
                            for prof in pv:
                                if isinstance(prof, Mapping) and prof.get("name"):
                                    items[
                                        f"delegation.backends.profile_routes.profiles.{prof['name']}"
                                    ] = prof
                        elif pk == "default":
                            s = str(pv or "").strip()
                            if s:
                                items["delegation.backends.profile_routes.default"] = s
                        elif pv is not None:
                            items[f"delegation.backends.profile_routes.{pk}"] = pv
                elif b_val is not None:
                    items[f"delegation.backends.{b_key}"] = b_val
        return items

    if section == "moa" and isinstance(data, Mapping):
        presets = data.get("presets")
        has_presets = isinstance(presets, Mapping) and len(presets) > 0
        if has_presets:
            def_p = str(data.get("default_preset") or "").strip()
            if not def_p:
                def_p = "default" if "default" in presets else str(next(iter(presets)))
            items["moa.default_preset"] = def_p

        for k, v in data.items():
            if k == "presets" and isinstance(v, Mapping):
                for pname, pval in v.items():
                    if isinstance(pval, Mapping):
                        items[f"moa.presets.{pname}"] = _canonical_moa_preset(pval)
                continue
            if has_presets and k in MOA_FLATTENED_KEYS:
                continue
            if k == "default_preset":
                if not has_presets and isinstance(v, str) and v.strip():
                    items["moa.default_preset"] = v.strip()
                continue
            if k == "active_preset":
                if isinstance(v, str) and v.strip():
                    items["moa.active_preset"] = v.strip()
                continue
            if k == "privacy_filter":
                pf = "full" if v is True else ("" if v in (False, None) else str(v).strip().lower())
                if pf in ("display", "full"):
                    items["moa.privacy_filter"] = pf
                continue
            if v is not None:
                items[f"moa.{k}"] = v
        return items

    if section == "providers" and isinstance(data, Mapping):
        for slug, stub in data.items():
            items[f"providers.{slug}"] = stub
        return items

    if section == "model" and isinstance(data, Mapping):
        for k, v in data.items():
            if k == "api_key" and not (isinstance(v, str) and is_env_template(v)):
                continue
            if v is not None and v != "":
                items[f"model.{k}"] = v
        return items

    items[section] = data
    return items


def build_diff_summary(
    before: Mapping[str, Any],
    after: Mapping[str, Any],
    scope: Mapping[str, bool],
) -> dict[str, Any]:
    """Build a deterministic, credential-redacted structural diff across scoped sections."""
    eff_scope = normalize_scope(scope)
    added: list[dict[str, Any]] = []
    changed: list[dict[str, Any]] = []
    removed: list[dict[str, Any]] = []
    unchanged_count = 0
    sections_summary: dict[str, dict[str, Any]] = {}

    for sec in SCOPE_KEYS:
        if not eff_scope.get(sec, False):
            continue
        b_map = _flatten_section_for_diff(sec, before.get(sec))
        a_map = _flatten_section_for_diff(sec, after.get(sec))

        sec_added: list[dict[str, Any]] = []
        sec_changed: list[dict[str, Any]] = []
        sec_removed: list[dict[str, Any]] = []
        sec_unchanged = 0

        for path in sorted(set(b_map.keys()) | set(a_map.keys())):
            in_b = path in b_map
            in_a = path in a_map
            if not in_b and in_a:
                entry = {
                    "section": sec,
                    "path": path,
                    "before": None,
                    "after": _redact_value(a_map[path]),
                }
                sec_added.append(entry)
                added.append(entry)
            elif in_b and not in_a:
                entry = {
                    "section": sec,
                    "path": path,
                    "before": _redact_value(b_map[path]),
                    "after": None,
                }
                sec_removed.append(entry)
                removed.append(entry)
            else:
                if _redact_value(b_map[path]) != _redact_value(a_map[path]):
                    entry = {
                        "section": sec,
                        "path": path,
                        "before": _redact_value(b_map[path]),
                        "after": _redact_value(a_map[path]),
                    }
                    sec_changed.append(entry)
                    changed.append(entry)
                else:
                    sec_unchanged += 1
                    unchanged_count += 1

        sections_summary[sec] = {
            "added": sec_added,
            "changed": sec_changed,
            "removed": sec_removed,
            "unchanged_count": sec_unchanged,
            "total_changes": len(sec_added) + len(sec_changed) + len(sec_removed),
        }

    return {
        "added": added,
        "changed": changed,
        "removed": removed,
        "unchanged_count": unchanged_count,
        "total_changes": len(added) + len(changed) + len(removed),
        "sections": sections_summary,
    }


def compute_section_patch(
    current_raw: Mapping[str, Any],
    pack: Mapping[str, Any],
    *,
    merge_mode: Mapping[str, str] | None = None,
    scope: Mapping[str, bool] | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Compute the next raw config mapping and structured diff without modifying disk."""
    eff_scope = normalize_scope(
        scope if scope is not None else pack.get("scope")
    )
    if isinstance(pack.get("scope"), Mapping) and scope is not None:
        # Explicit scope override wins over pack scope
        eff_scope = normalize_scope(scope)

    base_mode = normalize_merge_mode(pack.get("merge_mode"))
    if merge_mode is not None:
        merged_mode_input = dict(base_mode)
        merged_mode_input.update(merge_mode)
        eff_mode = normalize_merge_mode(merged_mode_input)
    else:
        eff_mode = base_mode

    next_raw = copy.deepcopy(dict(current_raw))

    if eff_scope["auxiliary"] and isinstance(pack.get("auxiliary"), Mapping):
        next_raw["auxiliary"] = _apply_auxiliary(
            current_raw.get("auxiliary"),
            pack["auxiliary"],
            eff_mode["auxiliary"],
        )

    if eff_scope["delegation"] and isinstance(pack.get("delegation"), Mapping):
        next_raw["delegation"] = _apply_delegation(
            current_raw.get("delegation"),
            pack["delegation"],
            eff_mode["delegation"],
        )

    if eff_scope["moa"] and isinstance(pack.get("moa"), Mapping):
        next_raw["moa"] = _apply_moa(
            current_raw.get("moa"),
            pack["moa"],
            eff_mode["moa"],
        )

    if eff_scope["model"] and isinstance(pack.get("model"), Mapping):
        cur_m = (
            copy.deepcopy(dict(current_raw.get("model") or {}))
            if isinstance(current_raw.get("model"), Mapping)
            else {}
        )
        inc_m = copy.deepcopy(dict(pack["model"]))
        if eff_mode["model"] == "replace":
            _preserve_api_key(inc_m, cur_m)
            next_raw["model"] = inc_m
        else:
            for k, v in inc_m.items():
                if k == "api_key" and (v is None or v == "") and cur_m.get("api_key"):
                    continue
                cur_m[k] = v
            _preserve_api_key(cur_m, current_raw.get("model"))
            next_raw["model"] = cur_m

    if eff_scope["fallback_providers"] and isinstance(
        pack.get("fallback_providers"), list
    ):
        inc_fb = [
            copy.deepcopy(dict(x))
            for x in pack["fallback_providers"]
            if isinstance(x, Mapping)
        ]
        _preserve_fallback_chain_keys(inc_fb, current_raw.get("fallback_providers"))
        if eff_mode["fallback_providers"] == "replace":
            next_raw["fallback_providers"] = inc_fb
        else:
            cur_fb = (
                copy.deepcopy(list(current_raw.get("fallback_providers") or []))
                if isinstance(current_raw.get("fallback_providers"), list)
                else []
            )
            by_route = {
                _fallback_route_key(e): idx
                for idx, e in enumerate(cur_fb)
                if isinstance(e, Mapping)
            }
            for item in inc_fb:
                route = _fallback_route_key(item)
                if route in by_route:
                    cur_fb[by_route[route]] = item
                else:
                    by_route[route] = len(cur_fb)
                    cur_fb.append(item)
            next_raw["fallback_providers"] = cur_fb

    if eff_scope["providers"] and isinstance(pack.get("providers"), Mapping):
        next_raw["providers"] = _apply_providers(
            current_raw.get("providers"),
            pack["providers"],
            eff_mode["providers"],
        )

    _validate_routing_credentials(current_raw, next_raw)
    diff = build_diff_summary(current_raw, next_raw, eff_scope)
    return next_raw, diff
