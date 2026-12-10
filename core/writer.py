"""Optimistic-mtime CAS writer, write guards, profile inspector, and 1-click rollback."""

from __future__ import annotations

import contextlib
import copy
import hashlib
import os
import tempfile
import threading
import zlib
from pathlib import Path
from typing import Any, Iterator, Mapping, Sequence

try:
    import fcntl
except ImportError:
    fcntl = None  # type: ignore[assignment]

try:
    import hermes_cli.config as _hermes_config
except ImportError:
    _hermes_config = None  # type: ignore[assignment]

try:
    from hermes_cli.plugin_events import broadcast_plugin_event as _hermes_broadcast_event
except ImportError:
    _hermes_broadcast_event = None

try:
    from hermes_cli.auth import get_provider_auth_state as _hermes_get_provider_auth_state
except ImportError:
    _hermes_get_provider_auth_state = None

try:
    from agent.delegation_backends import list_backends as _hermes_list_backends
except ImportError:
    _hermes_list_backends = None

from core import storage
from core.diff_engine import (
    compute_section_patch,
    preserve_target_secrets_on_sections,
)
from core.schema import (
    AUX_GLOBAL_KEYS,
    AUX_PLUGIN_TASK_RE,
    BUILTIN_AUX_SLOTS,
    RETIRED_AUX_SLOTS,
    SCOPE_KEYS,
    ValidationIssue,
    is_env_template,
    normalize_auxiliary,
    normalize_delegation,
    normalize_merge_mode,
    normalize_moa,
    normalize_pack,
    normalize_scope,
    strip_secrets,
    validate_pack,
)

PLUGIN_ID = "fleet-model-matrix"
ACTIVE_SESSION_NOTICE = (
    "Changes apply immediately to new sessions and auxiliary calls; "
    "active chat sessions keep cached delegate_task tool schemas until /new or /reset."
)

_LOCKS_GUARD = threading.Lock()
_PATH_LOCKS: dict[str, list[Any]] = {}


@contextlib.contextmanager
def _config_write_lock(config_path: Path) -> Iterator[None]:
    """Serialize CAS mtime re-check, atomic write, and readback per config path."""
    key = str(config_path.resolve())
    with _LOCKS_GUARD:
        entry = _PATH_LOCKS.get(key)
        if entry is None:
            entry = [threading.Lock(), 0]
            _PATH_LOCKS[key] = entry
        entry[1] += 1
        thread_lock = entry[0]

    flock_fh = None
    try:
        thread_lock.acquire()
        if fcntl is not None:
            digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
            lock_path = Path(tempfile.gettempdir()) / f"fmm-{digest}.lock"
            try:
                fd = os.open(str(lock_path), os.O_CREAT | os.O_RDWR, 0o600)
                flock_fh = os.fdopen(fd, "r+", encoding="utf-8")
                fcntl.flock(flock_fh.fileno(), fcntl.LOCK_EX)
            except OSError:
                if flock_fh is not None:
                    try:
                        flock_fh.close()
                    except OSError:
                        pass
                    flock_fh = None
        yield
    finally:
        if flock_fh is not None:
            try:
                fcntl.flock(flock_fh.fileno(), fcntl.LOCK_UN)
            except OSError:
                pass
            try:
                flock_fh.close()
            except OSError:
                pass
        thread_lock.release()
        with _LOCKS_GUARD:
            cur = _PATH_LOCKS.get(key)
            if cur is not None:
                cur[1] -= 1
                if cur[1] <= 0:
                    _PATH_LOCKS.pop(key, None)


def _require_config_module() -> Any:
    if _hermes_config is None:
        raise RuntimeError(
            "hermes_cli.config is not available in the current Python environment."
        )
    return _hermes_config


def get_config_mtime_token() -> float:
    """Return the exact Hermes ``config.get { key: 'mtime' }`` version token."""
    cfg_mod = _require_config_module()
    try:
        config_path = Path(cfg_mod.get_config_path())
        backend = cfg_mod.get_config_backend()
        version = backend.version(config_path.parent)
    except (OSError, FileNotFoundError):
        return 0.0
    if not version:
        return 0.0
    try:
        first = version[0]
        if isinstance(first, int) and not isinstance(first, bool):
            return first / 1_000_000_000
        return float(zlib.crc32(repr(version).encode("utf-8")) or 1)
    except (TypeError, IndexError):
        return 0.0


def check_write_guards(sections: Sequence[str]) -> str | None:
    """Return a clear error message if managed-scope or backend locks block writing."""
    cfg_mod = _require_config_module()
    if cfg_mod.is_managed():
        try:
            return str(cfg_mod.format_managed_message())
        except TypeError:
            try:
                return str(cfg_mod.format_managed_message("config.yaml"))
            except Exception:
                return "Configuration is managed by system policy and cannot be modified."

    config_path = Path(cfg_mod.get_config_path())
    home = config_path.parent
    backend = cfg_mod.get_config_backend()
    for sec in sections:
        if backend.locked(home, str(sec)):
            return f"Configuration section '{sec}' is locked by the active config backend."
    return None


def _is_advanced_delegation_active() -> bool:
    if _hermes_list_backends is None:
        return False
    try:
        backends = _hermes_list_backends()
        return "model_map" in backends or "profile_routes" in backends
    except Exception:
        return False


def _prefer_raw_env_refs(effective: Any, raw: Any) -> Any:
    """Prefer ``${ENV_VAR}`` template strings from raw YAML over env-expanded values."""
    if isinstance(raw, str) and is_env_template(raw):
        return raw.strip()
    if isinstance(effective, Mapping) and isinstance(raw, Mapping):
        out: dict[str, Any] = {}
        for k, v in effective.items():
            if k in raw:
                out[k] = _prefer_raw_env_refs(v, raw[k])
            else:
                out[k] = copy.deepcopy(v)
        for rk, rv in raw.items():
            if rk not in out:
                out[rk] = copy.deepcopy(rv)
        return out
    if isinstance(effective, list) and isinstance(raw, list) and len(effective) == len(raw):
        return [_prefer_raw_env_refs(e, r) for e, r in zip(effective, raw)]
    return copy.deepcopy(effective)


def _read_raw_or_empty(config_path: Path) -> dict[str, Any]:
    cfg_mod = _require_config_module()
    try:
        raw = cfg_mod.read_user_config_raw(config_path)
        return dict(raw) if isinstance(raw, Mapping) else {}
    except (FileNotFoundError, OSError):
        return {}


def _read_effective_or_empty() -> dict[str, Any]:
    cfg_mod = _require_config_module()
    try:
        eff = cfg_mod.load_config_readonly()
        return dict(eff) if isinstance(eff, Mapping) else {}
    except (FileNotFoundError, OSError):
        return {}


def _collect_referenced_providers(state: Mapping[str, Any]) -> list[str]:
    providers: set[str] = set()
    aux = state.get("auxiliary")
    if isinstance(aux, Mapping):
        for slot in aux.values():
            if isinstance(slot, Mapping):
                p = str(slot.get("provider") or "").strip()
                if p and p.lower() != "auto":
                    providers.add(p)
    deleg = state.get("delegation")
    if isinstance(deleg, Mapping):
        p = str(deleg.get("provider") or "").strip()
        if p and p.lower() != "auto":
            providers.add(p)
        mm = (
            deleg.get("backends", {}).get("model_map", {})
            if isinstance(deleg.get("backends"), Mapping)
            else {}
        )
        if isinstance(mm, Mapping):
            for opt in mm.get("options", []):
                if isinstance(opt, Mapping):
                    op = str(opt.get("provider") or "").strip()
                    if op:
                        providers.add(op)
    moa = state.get("moa")
    if isinstance(moa, Mapping) and isinstance(moa.get("presets"), Mapping):
        for preset in moa["presets"].values():
            if not isinstance(preset, Mapping):
                continue
            for r in preset.get("reference_models", []):
                if isinstance(r, Mapping) and r.get("provider"):
                    providers.add(str(r["provider"]).strip())
            agg = preset.get("aggregator")
            if isinstance(agg, Mapping) and agg.get("provider"):
                providers.add(str(agg["provider"]).strip())
    if isinstance(state.get("model"), Mapping):
        mp = str(state["model"].get("provider") or "").strip()
        if mp:
            providers.add(mp)
    if isinstance(state.get("providers"), Mapping):
        for slug in state["providers"]:
            providers.add(str(slug))
    return sorted(p for p in providers if p)


def _probe_provider_auth(providers: Sequence[str]) -> dict[str, Any]:
    if _hermes_get_provider_auth_state is None:
        return {}
    result: dict[str, Any] = {}
    for slug in providers:
        try:
            auth_info = _hermes_get_provider_auth_state(slug)
            result[slug] = strip_secrets(auth_info)
        except Exception:
            result[slug] = {"configured": False}
    return result


def inspect_profile_state() -> dict[str, Any]:
    """Inspect the active profile's secret-free routing state, locks, and mtime token."""
    cfg_mod = _require_config_module()
    config_path = Path(cfg_mod.get_config_path())
    home = config_path.parent
    backend = cfg_mod.get_config_backend()

    effective = _read_effective_or_empty()
    raw = _read_raw_or_empty(config_path)
    merged = strip_secrets(_prefer_raw_env_refs(effective, raw))

    raw_aux = merged.get("auxiliary") if isinstance(merged.get("auxiliary"), Mapping) else {}
    plugin_aux_tasks = sorted(
        str(k)
        for k, v in raw_aux.items()
        if isinstance(v, Mapping)
        and str(k) not in BUILTIN_AUX_SLOTS
        and str(k) not in AUX_GLOBAL_KEYS
        and str(k) not in RETIRED_AUX_SLOTS
        and AUX_PLUGIN_TASK_RE.match(str(k))
    )

    norm_aux = normalize_auxiliary(raw_aux, include_builtin_defaults=True)
    norm_del = normalize_delegation(merged.get("delegation", {}))
    norm_moa = normalize_moa(merged.get("moa", {}))

    model_summary: dict[str, Any] = {}
    if isinstance(merged.get("model"), Mapping):
        m = merged["model"]
        for k in ("default", "provider", "base_url", "api_mode", "reasoning_effort", "service_tier"):
            if k in m:
                model_summary[k] = copy.deepcopy(m[k])

    fallback_providers = (
        strip_secrets(list(merged["fallback_providers"]))
        if isinstance(merged.get("fallback_providers"), list)
        else []
    )
    providers = (
        strip_secrets(dict(merged["providers"]))
        if isinstance(merged.get("providers"), Mapping)
        else {}
    )

    locked_sections = [
        sec for sec in SCOPE_KEYS if backend.locked(home, sec)
    ]

    payload: dict[str, Any] = {
        "auxiliary": norm_aux,
        "plugin_aux_tasks": plugin_aux_tasks,
        "delegation": norm_del,
        "moa": norm_moa,
        "model": model_summary,
        "fallback_providers": fallback_providers,
        "providers": providers,
        "mtime": get_config_mtime_token(),
        "supports_file_tooling": bool(cfg_mod.supports_file_tooling()),
        "managed": bool(cfg_mod.is_managed()),
        "locked_sections": locked_sections,
        "advanced_delegation_active": _is_advanced_delegation_active(),
    }
    payload["provider_auth"] = _probe_provider_auth(
        _collect_referenced_providers(payload)
    )
    return strip_secrets(payload)


def _has_omitted_key_paths(before: Any, after: Any) -> bool:
    """Return True if any key path in *before* was omitted or removed in *after*."""
    if isinstance(before, Mapping):
        if not isinstance(after, Mapping):
            return True
        for k, b_val in before.items():
            if k not in after:
                return True
            if _has_omitted_key_paths(b_val, after[k]):
                return True
    return False


def preview_pack_application(
    pack: Mapping[str, Any],
    *,
    merge_mode: Mapping[str, str] | None = None,
    scope: Mapping[str, bool] | None = None,
) -> dict[str, Any]:
    """Validate *pack*, check write guards & dependencies, and preview diff without writing."""
    cfg_mod = _require_config_module()
    issues = validate_pack(pack)
    errors = [i for i in issues if i.severity == "error"]
    warnings = [i for i in issues if i.severity == "warning"]

    eff_scope = normalize_scope(scope if scope is not None else pack.get("scope"))
    enabled_sections = [sec for sec in SCOPE_KEYS if eff_scope.get(sec, False)]

    managed_error = check_write_guards(enabled_sections)

    if eff_scope.get("delegation") and isinstance(pack.get("delegation"), Mapping):
        del_backend = str(pack["delegation"].get("backend") or "default").strip()
        if del_backend in ("model_map", "profile_routes") and not _is_advanced_delegation_active():
            warnings.append(
                ValidationIssue(
                    severity="warning",
                    path="delegation.backend",
                    message=(
                        f"Delegation backend '{del_backend}' requires the 'advanced-delegation' "
                        "plugin to be active on this profile; Hermes fails closed without it."
                    ),
                    code="missing_advanced_delegation",
                )
            )

    config_path = Path(cfg_mod.get_config_path())
    raw_before = _read_raw_or_empty(config_path)
    mtime = get_config_mtime_token()

    norm_pack = normalize_pack(pack)
    next_raw, diff = compute_section_patch(
        raw_before,
        norm_pack,
        merge_mode=merge_mode,
        scope=eff_scope,
    )

    preview_after = strip_secrets(
        {sec: next_raw[sec] for sec in enabled_sections if sec in next_raw}
    )

    return {
        "ok": len(errors) == 0 and managed_error is None,
        "valid": len(errors) == 0,
        "issues": [i.to_dict() for i in issues],
        "warnings": [w.to_dict() for w in warnings],
        "managed_error": managed_error,
        "mtime": mtime,
        "diff": diff,
        "preview_after": preview_after,
    }


def _mtimes_match(a: float | int, b: float | int) -> bool:
    return abs(float(a) - float(b)) <= 1e-6


def _broadcast_event(event_type: str, payload: Mapping[str, Any]) -> None:
    if _hermes_broadcast_event is None:
        return
    try:
        _hermes_broadcast_event(PLUGIN_ID, event_type, dict(payload))
    except Exception:
        pass


def apply_pack_atomic(
    pack: Mapping[str, Any],
    *,
    expected_mtime: float | int | None = None,
    merge_mode: Mapping[str, str] | None = None,
    scope: Mapping[str, bool] | None = None,
    dry_run: bool = False,
    snapshot_label: str = "",
    profile_name: str = "default",
    max_snapshots: int = 25,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Apply a validated pack atomically with optimistic-mtime CAS, snapshot, and readback."""
    cfg_mod = _require_config_module()

    issues = validate_pack(pack)
    errors = [i for i in issues if i.severity == "error"]
    if errors:
        return {
            "ok": False,
            "code": "validation_error",
            "issues": [i.to_dict() for i in issues],
        }

    norm_pack = normalize_pack(pack)
    eff_scope = normalize_scope(scope if scope is not None else norm_pack.get("scope"))
    base_mode = normalize_merge_mode(norm_pack.get("merge_mode"))
    if merge_mode is not None:
        merged_mode_in = dict(base_mode)
        merged_mode_in.update(merge_mode)
        eff_mode = normalize_merge_mode(merged_mode_in)
    else:
        eff_mode = base_mode

    enabled_sections = [
        sec
        for sec in SCOPE_KEYS
        if eff_scope.get(sec, False) and sec in norm_pack
    ]

    guard_error = check_write_guards(enabled_sections)
    if guard_error is not None:
        return {
            "ok": False,
            "code": "managed_or_locked",
            "detail": guard_error,
        }

    current_mtime = get_config_mtime_token()
    if expected_mtime is not None and not _mtimes_match(current_mtime, expected_mtime):
        return {
            "ok": False,
            "code": "revision_conflict",
            "current_mtime": current_mtime,
            "expected_mtime": expected_mtime,
            "detail": "Target config.yaml changed since preview; re-run diff.",
        }

    config_path = Path(cfg_mod.get_config_path())
    raw_before = (
        dict(cfg_mod.require_readable_config_before_write(config_path))
        if config_path.exists()
        else {}
    )

    next_raw, diff = compute_section_patch(
        raw_before,
        norm_pack,
        merge_mode=eff_mode,
        scope=eff_scope,
    )

    if dry_run:
        return {
            "ok": True,
            "dry_run": True,
            "current_mtime": current_mtime,
            "diff": diff,
        }

    snapshot = storage.create_snapshot(
        profile_name,
        raw_before,
        enabled_sections,
        label=snapshot_label or f"Pre-push: {norm_pack.get('name', 'pack')}",
        pack_name=str(norm_pack.get("name") or ""),
        mtime_before=current_mtime,
        max_snapshots=max_snapshots,
        base_dir=base_dir,
    )

    with _config_write_lock(config_path):
        latest_mtime = get_config_mtime_token()
        if expected_mtime is not None and not _mtimes_match(latest_mtime, expected_mtime):
            return {
                "ok": False,
                "code": "revision_conflict",
                "current_mtime": latest_mtime,
                "expected_mtime": expected_mtime,
                "detail": "Target config.yaml changed since preview; re-run diff.",
            }
        if not _mtimes_match(latest_mtime, current_mtime):
            return {
                "ok": False,
                "code": "revision_conflict",
                "current_mtime": latest_mtime,
                "expected_mtime": current_mtime,
                "detail": "Target config.yaml changed concurrently before write; re-run diff.",
            }

        update_user_config = getattr(cfg_mod, "update_user_config", None)
        if callable(update_user_config):
            def _edit_fn(latest_raw: dict[str, Any]) -> dict[str, Any]:
                patched, _ = compute_section_patch(
                    latest_raw,
                    norm_pack,
                    merge_mode=eff_mode,
                    scope=eff_scope,
                )
                return patched

            update_user_config(_edit_fn)
        else:
            uses_replace = any(
                eff_mode.get(sec) == "replace" for sec in enabled_sections
            )
            has_omissions = _has_omitted_key_paths(raw_before, next_raw)
            if uses_replace or has_omissions:
                cfg_mod.atomic_config_replace(config_path, next_raw)
            else:
                cfg_mod.atomic_config_write(config_path, next_raw)

        # Post-write read-back verification
        raw_after = _read_raw_or_empty(config_path)
        _ = _read_effective_or_empty()
        for sec in enabled_sections:
            if raw_after.get(sec) != next_raw.get(sec):
                return {
                    "ok": False,
                    "code": "readback_mismatch",
                    "snapshot_id": snapshot["snapshot_id"],
                    "detail": f"Post-write readback mismatch in section '{sec}'.",
                }

        new_mtime = get_config_mtime_token()
    storage.update_snapshot_after_mtime(
        snapshot["snapshot_id"], new_mtime, base_dir=base_dir
    )

    _broadcast_event(
        "pack.applied",
        {
            "profile": profile_name,
            "pack": norm_pack.get("name"),
            "snapshot_id": snapshot["snapshot_id"],
            "new_mtime": new_mtime,
        },
    )

    return {
        "ok": True,
        "new_mtime": new_mtime,
        "snapshot_id": snapshot["snapshot_id"],
        "verified": True,
        "verified_diff": diff,
        "active_session_notice": ACTIVE_SESSION_NOTICE,
    }


def rollback_from_snapshot(
    snapshot_id: str,
    *,
    expected_mtime: float | int | None = None,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Restore touched sections from a 0600 snapshot while preserving current target secrets."""
    cfg_mod = _require_config_module()
    snap = storage.get_snapshot(snapshot_id, base_dir=base_dir)

    had_keys = [str(k) for k in snap.get("had_keys", [])]
    snap_sections = snap.get("sections") if isinstance(snap.get("sections"), Mapping) else {}
    touched_raw = snap.get("touched_sections")
    if isinstance(touched_raw, list) and touched_raw:
        touched_sections = [str(s) for s in touched_raw]
    else:
        touched_sections = list(dict.fromkeys([*had_keys, *snap_sections.keys()]))

    guard_error = check_write_guards(touched_sections)
    if guard_error is not None:
        return {
            "ok": False,
            "code": "managed_or_locked",
            "detail": guard_error,
        }

    current_mtime = get_config_mtime_token()
    if expected_mtime is not None and not _mtimes_match(current_mtime, expected_mtime):
        return {
            "ok": False,
            "code": "revision_conflict",
            "current_mtime": current_mtime,
            "expected_mtime": expected_mtime,
            "detail": "Target config.yaml changed since snapshot inspection; re-run check.",
        }

    config_path = Path(cfg_mod.get_config_path())
    with _config_write_lock(config_path):
        latest_mtime = get_config_mtime_token()
        if expected_mtime is not None and not _mtimes_match(latest_mtime, expected_mtime):
            return {
                "ok": False,
                "code": "revision_conflict",
                "current_mtime": latest_mtime,
                "expected_mtime": expected_mtime,
                "detail": "Target config.yaml changed since snapshot inspection; re-run check.",
            }
        if not _mtimes_match(latest_mtime, current_mtime):
            return {
                "ok": False,
                "code": "revision_conflict",
                "current_mtime": latest_mtime,
                "expected_mtime": current_mtime,
                "detail": "Target config.yaml changed concurrently before rollback; re-run check.",
            }

        raw_before = (
            dict(cfg_mod.require_readable_config_before_write(config_path))
            if config_path.exists()
            else {}
        )
        next_raw = copy.deepcopy(raw_before)

        restored_sections = preserve_target_secrets_on_sections(raw_before, snap_sections)
        for sec in had_keys:
            if sec in restored_sections:
                next_raw[sec] = copy.deepcopy(restored_sections[sec])
        for sec in touched_sections:
            if sec not in had_keys:
                next_raw.pop(sec, None)

        update_user_config = getattr(cfg_mod, "update_user_config", None)
        if callable(update_user_config):
            def _rollback_edit(latest_raw: dict[str, Any]) -> dict[str, Any]:
                out = copy.deepcopy(latest_raw)
                res = preserve_target_secrets_on_sections(latest_raw, snap_sections)
                for sec in had_keys:
                    if sec in res:
                        out[sec] = copy.deepcopy(res[sec])
                for sec in touched_sections:
                    if sec not in had_keys:
                        out.pop(sec, None)
                return out

            update_user_config(_rollback_edit)
        else:
            cfg_mod.atomic_config_replace(config_path, next_raw)

        raw_after = _read_raw_or_empty(config_path)
        _ = _read_effective_or_empty()
        for sec in had_keys:
            if sec in next_raw and raw_after.get(sec) != next_raw.get(sec):
                return {
                    "ok": False,
                    "code": "readback_mismatch",
                    "snapshot_id": snapshot_id,
                    "detail": f"Post-rollback readback mismatch in section '{sec}'.",
                }
        for sec in touched_sections:
            if sec not in had_keys and sec in raw_after:
                return {
                    "ok": False,
                    "code": "readback_mismatch",
                    "snapshot_id": snapshot_id,
                    "detail": f"Newly added section '{sec}' was not removed during rollback.",
                }

        new_mtime = get_config_mtime_token()
    _broadcast_event(
        "pack.rolled_back",
        {
            "snapshot_id": snapshot_id,
            "profile": snap.get("profile", "default"),
            "new_mtime": new_mtime,
        },
    )

    return {
        "ok": True,
        "snapshot_id": snapshot_id,
        "new_mtime": new_mtime,
        "verified": True,
    }
