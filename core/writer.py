"""Optimistic-mtime CAS writer, write guards, profile inspector, and 1-click rollback."""

from __future__ import annotations

import contextlib
import copy
import hashlib
import os
import sys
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
    from hermes_cli.plugin_events import broadcast_plugin_event as _host_broadcast_plugin_event
except ImportError:
    _host_broadcast_plugin_event = None

try:
    from agent.delegation_backends import list_backends as _hermes_list_backends
except ImportError:
    _hermes_list_backends = None

from . import storage
from .diff_engine import (
    RoutingCredentialConflict,
    build_diff_summary,
    compute_section_patch,
    preserve_target_secrets_on_sections,
)
from .routes import iter_routes
from .schema import (
    AUX_GLOBAL_KEYS,
    AUX_PLUGIN_TASK_RE,
    BUILTIN_AUX_SLOTS,
    RETIRED_AUX_SLOTS,
    SCOPE_KEYS,
    ValidationIssue,
    is_env_template,
    normalize_auxiliary,
    normalize_delegation,
    normalize_moa,
    normalize_pack,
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
_MISSING = object()


class _ConfigRevisionConflict(Exception):
    pass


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


def _config_version(cfg_mod: Any, config_path: Path) -> tuple[Any, ...] | None:
    try:
        return cfg_mod.get_config_backend().version(config_path.parent)
    except FileNotFoundError:
        return None


def _version_token(version: tuple[Any, ...] | None) -> float:
    if not version:
        return 0.0
    try:
        first = version[0]
        if isinstance(first, int) and not isinstance(first, bool):
            return first / 1_000_000_000
        return float(zlib.crc32(repr(version).encode("utf-8")) or 1)
    except (TypeError, IndexError):
        return 0.0


def get_config_mtime_token() -> float:
    """Return the exact Hermes ``config.get { key: 'mtime' }`` version token."""
    cfg_mod = _require_config_module()
    try:
        return _version_token(_config_version(cfg_mod, Path(cfg_mod.get_config_path())))
    except OSError:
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


def _changed_paths(before: Any, after: Any, path: tuple[str, ...]) -> Iterator[tuple[str, ...]]:
    before_map = isinstance(before, Mapping)
    after_map = isinstance(after, Mapping)
    if before_map or after_map:
        if before_map != after_map:
            yield path
        old = before if before_map else {}
        new = after if after_map else {}
        for key in dict.fromkeys([*old, *new]):
            yield from _changed_paths(old.get(key, _MISSING), new.get(key, _MISSING), (*path, str(key)))
    elif type(before) is not type(after) or before != after:
        yield path


def _changed_key_guard(
    cfg_mod: Any,
    config_path: Path,
    before: Mapping[str, Any],
    after: Mapping[str, Any],
    sections: Sequence[str],
) -> str | None:
    backend = cfg_mod.get_config_backend()
    for sec in sections:
        for path in _changed_paths(before.get(sec, _MISSING), after.get(sec, _MISSING), (sec,)):
            dotted = ".".join(part.replace("\\", "\\\\").replace(".", "\\.") for part in path)
            if backend.locked(config_path.parent, dotted):
                return f"Configuration key '{dotted}' is locked by the active config backend."
    return None


def _is_advanced_delegation_active() -> bool:
    if _hermes_list_backends is None:
        return False
    try:
        # Current Hermes returns BackendInfo instances, including unavailable
        # backends. Older registries exposed the names directly.
        for backend in _hermes_list_backends():
            if isinstance(backend, str):
                name, available = backend, True
            elif isinstance(backend, Mapping):
                name, available = backend.get("name"), backend.get("available")
            else:
                name = getattr(backend, "name", None)
                available = getattr(backend, "available", False)
            if name in ("model_map", "profile_routes") and available is True:
                return True
        return False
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


def _read_raw_config(cfg_mod: Any, config_path: Path) -> dict[str, Any]:
    try:
        return dict(cfg_mod.read_user_config_raw(config_path))
    except FileNotFoundError:
        return {}


def _read_config_for_write(cfg_mod: Any, config_path: Path) -> dict[str, Any]:
    require_writable = getattr(cfg_mod, "require_writable_config", None)
    read = require_writable or cfg_mod.require_readable_config_before_write
    try:
        current = dict(read(config_path))
    except FileNotFoundError:
        return {}
    if not cfg_mod.supports_file_tooling():
        # The remote backend derives document write intent from this context's last raw read.
        # The strict pre-write guard can return a cached parse without setting that read base.
        current = _read_raw_config(cfg_mod, config_path)
    return current


def _read_effective_or_empty(cfg_mod: Any, config_path: Path) -> dict[str, Any]:
    # Match Desktop: effective user settings include managed overlays, not the
    # runtime defaults injected by load_config_readonly() (notably MoA routes).
    try:
        if hasattr(cfg_mod, "ConfigStore"):
            eff = cfg_mod.ConfigStore.for_path(config_path).read(
                "effective", on_error="raise", readonly=True, backup=False
            )
        else:
            # Older hosts only expose a raw user read to plugins. Never fall
            # back to a merged read or guess through managed overrides.
            if cfg_mod.is_managed():
                raise RuntimeError("Update Hermes to inspect managed profile settings.")
            eff = cfg_mod.read_user_config_raw(config_path)
    except FileNotFoundError:
        return {}
    if not isinstance(eff, Mapping):
        raise RuntimeError("Could not read the effective profile settings.")
    return dict(eff)


def _inspect_moa(raw: Any) -> dict[str, Any]:
    """Match Hermes preset selection without seeding its runtime examples."""
    src = dict(raw) if isinstance(raw, Mapping) else {}
    presets = src.get("presets")
    if isinstance(presets, Mapping) and presets:
        # Without a selector Hermes chooses the first, not necessarily 'default'.
        if not str(src.get("default_preset") or "").strip():
            src["default_preset"] = next(iter(presets))
    elif not presets:
        # Allow legacy flat routes beside an empty map, but not empty placeholders.
        if src.get("reference_models") or src.get("aggregator"):
            src.pop("presets", None)
        else:
            src["presets"] = {}
    return normalize_moa(src)


def inspect_profile_state() -> dict[str, Any]:
    """Inspect the active profile's secret-free routing state, locks, and mtime token."""
    cfg_mod = _require_config_module()
    config_path = Path(cfg_mod.get_config_path())
    home = config_path.parent
    backend = cfg_mod.get_config_backend()

    try:
        version = _config_version(cfg_mod, config_path)
        effective = _read_effective_or_empty(cfg_mod, config_path)
        raw = _read_raw_config(cfg_mod, config_path)
        if _config_version(cfg_mod, config_path) != version:
            raise RuntimeError("Profile settings changed during inspection. Refresh and try again.")
    except OSError as exc:
        raise RuntimeError("Could not read the profile settings.") from exc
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

    norm_aux = normalize_auxiliary(raw_aux)
    # Legacy option normalization forces Codex for Daybreak. Never let that
    # manufacture a provider or replace a saved one before pack validation.
    for path, option in iter_routes({"delegation": merged.get("delegation")}):
        if (len(path) > 1 and path[-2] == "options" and option.get("daybreak") is True
                and str(option.get("provider") or "").strip() != "openai-codex"):
            raise RuntimeError("Daybreak requires an explicit openai-codex provider in the saved model map.")
    norm_del = normalize_delegation(merged.get("delegation", {}))
    norm_moa = _inspect_moa(merged.get("moa"))

    model_summary: dict[str, Any] = {}
    if isinstance(merged.get("model"), Mapping):
        m = merged["model"]
        for k in ("default", "provider", "base_url", "api_mode", "reasoning_effort", "service_tier"):
            if k in m:
                model_summary[k] = copy.deepcopy(m[k])
    elif isinstance(merged.get("model"), str):
        # Match Desktop: retain a legacy model ID for explicit provider selection.
        model_summary["default"] = merged["model"]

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
        "routing_layer": "user",
        "auxiliary": norm_aux,
        "plugin_aux_tasks": plugin_aux_tasks,
        "delegation": norm_del,
        "moa": norm_moa,
        "model": model_summary,
        "fallback_providers": fallback_providers,
        "providers": providers,
        "mtime": _version_token(version),
        "supports_file_tooling": bool(cfg_mod.supports_file_tooling()),
        "managed": bool(cfg_mod.is_managed()),
        "locked_sections": locked_sections,
        "advanced_delegation_active": _is_advanced_delegation_active(),
    }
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


def _prepare_application(
    pack: Mapping[str, Any], scope: Mapping[str, bool] | None, merge_mode: Mapping[str, str] | None,
    *, preview: bool = False,
) -> tuple[dict[str, Any], list[str], list[ValidationIssue]]:
    """Resolve intent before normalization can discard a newly selected section."""
    if isinstance(pack, Mapping):
        if scope is not None:
            pack = {**pack, "scope": scope}
        raw_mode = pack.get("merge_mode", {})
        if merge_mode is not None and isinstance(raw_mode, Mapping):
            mode = {**raw_mode, **merge_mode} if isinstance(merge_mode, Mapping) else merge_mode
            pack = {**pack, "merge_mode": mode}
    issues = validate_pack(pack)
    # Desktop's read-only route guard checks that both the schema and the
    # shared patch builder reject an incomplete route. Preserve that handshake
    # on preview only. Never project malformed collections into a partial diff.
    errors = [i for i in issues if i.severity == "error"]
    if errors and (not preview or any(i.code != "invalid_route_binding" for i in errors)):
        return {}, [], issues
    normalized = normalize_pack(pack)
    sections = [s for s in SCOPE_KEYS if normalized["scope"][s] and s in normalized]
    if not sections:
        issues.append(ValidationIssue("error", "scope", "No selected section contains settings.", "empty_scope"))
    return normalized, sections, issues


def _validation_error(issues: Sequence[ValidationIssue]) -> dict[str, Any]:
    error = next(i for i in issues if i.severity == "error")
    return {
        "ok": False, "valid": False, "code": "validation_error", "detail": error.message,
        "issues": [i.to_dict() for i in issues],
        "warnings": [i.to_dict() for i in issues if i.severity == "warning"],
    }


def preview_pack_application(
    pack: Mapping[str, Any],
    *,
    merge_mode: Mapping[str, str] | None = None,
    scope: Mapping[str, bool] | None = None,
) -> dict[str, Any]:
    """Validate *pack*, check write guards & dependencies, and preview diff without writing."""
    cfg_mod = _require_config_module()
    norm_pack, enabled_sections, issues = _prepare_application(pack, scope, merge_mode, preview=True)
    if not enabled_sections:
        return _validation_error(issues)
    warnings = [i for i in issues if i.severity == "warning"]
    managed_error = check_write_guards(enabled_sections)

    if "delegation" in enabled_sections:
        del_backend = str(norm_pack["delegation"].get("backend") or "default").strip()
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
    version = _config_version(cfg_mod, config_path)
    raw_before = _read_raw_config(cfg_mod, config_path)
    latest_version = _config_version(cfg_mod, config_path)
    mtime = _version_token(latest_version)
    if latest_version != version:
        return _revision_conflict(mtime, _version_token(version), "re-run diff")

    try:
        next_raw, diff = compute_section_patch(raw_before, norm_pack)
    except RoutingCredentialConflict as exc:
        return _routing_credential_conflict(exc, issues)
    if any(i.severity == "error" for i in issues):
        return _validation_error(issues)
    if managed_error is None:
        managed_error = _changed_key_guard(cfg_mod, config_path, raw_before, next_raw, enabled_sections)

    preview_after = strip_secrets(
        {sec: next_raw[sec] for sec in enabled_sections if sec in next_raw}
    )

    return {
        "ok": managed_error is None,
        "valid": True,
        "issues": [i.to_dict() for i in issues],
        "warnings": [w.to_dict() for w in warnings],
        "managed_error": managed_error,
        "mtime": mtime,
        "diff": diff,
        "preview_after": preview_after,
    }


def _revision_conflict(
    current: float, expected: float | int, retry: str
) -> dict[str, Any]:
    return {
        "ok": False,
        "code": "revision_conflict",
        "current_mtime": current,
        "expected_mtime": expected,
        "detail": f"Target config changed concurrently; {retry}.",
    }


def _routing_credential_conflict(
    exc: RoutingCredentialConflict, issues: Sequence[ValidationIssue] = ()
) -> dict[str, Any]:
    code = "routing_credential_conflict"
    conflict = ValidationIssue(severity="error", path=exc.path, message=str(exc), code=code)
    return {
        "ok": False,
        "valid": False,
        "code": code,
        "detail": conflict.message,
        "issues": [issue.to_dict() for issue in (*issues, conflict)],
    }


def _update_config(
    cfg_mod: Any,
    config_path: Path,
    *,
    before: dict[str, Any],
    after: dict[str, Any],
    replace: bool,
) -> None:
    update = getattr(cfg_mod, "update_user_config", None)
    if callable(update):
        def edit(latest: dict[str, Any]) -> dict[str, Any]:
            if latest != before:
                raise _ConfigRevisionConflict
            return after

        update(edit)
        return

    # Legacy writes lack the callback's document check. A provider edit can
    # redirect credentials outside the touched sections even at the same mtime.
    if (before.get("providers", _MISSING) != after.get("providers", _MISSING)
            and _read_raw_config(cfg_mod, config_path) != before):
        raise _ConfigRevisionConflict
    if replace:
        cfg_mod.atomic_config_replace(config_path, after)
    else:
        cfg_mod.atomic_config_write(config_path, after)


def _readback_failure(
    cfg_mod: Any,
    config_path: Path,
    after: Mapping[str, Any],
    sections: Sequence[str],
    snapshot_id: str,
) -> dict[str, Any] | None:
    try:
        raw_after = dict(cfg_mod.read_user_config_raw(config_path))
    except Exception:
        detail = "Could not read the target config after writing."
    else:
        for sec in sections:
            if raw_after.get(sec, _MISSING) != after.get(sec, _MISSING):
                detail = f"Post-write readback mismatch in section '{sec}'."
                break
        else:
            return None
    return {"ok": False, "code": "readback_mismatch", "snapshot_id": snapshot_id, "detail": detail}


def _write_and_verify(
    cfg_mod: Any,
    config_path: Path,
    sections: Sequence[str],
    snapshot_id: str,
    *,
    before: dict[str, Any],
    after: dict[str, Any],
    replace: bool,
    base_dir: Path | None = None,
    max_snapshots: int | None = None,
) -> dict[str, Any]:
    """Keep the recovery ID through a lost acknowledgment or failed bookkeeping."""
    try:
        # A backend can normalize its write argument in place. Keep the reviewed
        # document independent so readback still catches provider substitutions.
        _update_config(cfg_mod, config_path, before=before, after=copy.deepcopy(after), replace=replace)
    except _ConfigRevisionConflict:
        raise
    except Exception:
        # A remote backend can commit before returning an error. Preserve the
        # original failure only when a fresh read confirms nothing changed.
        try:
            unchanged = _read_raw_config(cfg_mod, config_path) == before
        except Exception:
            unchanged = False
        if unchanged:
            raise
        return {
            "ok": False, "code": "write_unconfirmed", "snapshot_id": snapshot_id,
            "detail": "Hermes could not confirm the write.",
        }
    failure = _readback_failure(cfg_mod, config_path, after, sections, snapshot_id)
    if failure is not None:
        return failure
    try:
        # A failed version read must not turn into an apparent zero revision.
        new_mtime = _version_token(_config_version(cfg_mod, config_path))
    except Exception:
        return {
            "ok": False, "code": "revision_unavailable", "write_verified": True,
            "snapshot_id": snapshot_id,
            "detail": "Settings were written and verified, but Hermes could not read the new revision.",
        }
    if max_snapshots is not None:
        try:
            storage.update_snapshot_after_mtime(
                snapshot_id, new_mtime, base_dir=base_dir, max_snapshots=max_snapshots
            )
        except Exception:
            return {
                "ok": False, "code": "snapshot_update_failed", "write_verified": True,
                "snapshot_id": snapshot_id, "new_mtime": new_mtime,
                "detail": "Settings were written and verified, but the backup record could not be updated.",
            }
    return {"ok": True, "verified": True, "snapshot_id": snapshot_id, "new_mtime": new_mtime}


def _hermes_broadcast_event(plugin_id: str, event_type: str, payload: dict[str, Any]) -> None:
    # The host API lazily imports the gateway, which takes over stdout on import.
    # A serving gateway has already loaded it, so standalone CLI output stays intact.
    if _host_broadcast_plugin_event is not None and sys.modules.get("tui_gateway.server") is not None:
        _host_broadcast_plugin_event(plugin_id, event_type, payload)


def _broadcast_event(event_type: str, payload: Mapping[str, Any]) -> None:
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

    norm_pack, enabled_sections, issues = _prepare_application(pack, scope, merge_mode)
    if not enabled_sections:
        return _validation_error(issues)

    guard_error = check_write_guards(enabled_sections)
    if guard_error is not None:
        return {
            "ok": False,
            "code": "managed_or_locked",
            "detail": guard_error,
        }

    config_path = Path(cfg_mod.get_config_path())
    version = _config_version(cfg_mod, config_path)
    current_mtime = _version_token(version)
    if expected_mtime is not None and current_mtime != float(expected_mtime):
        return _revision_conflict(current_mtime, expected_mtime, "re-run diff")

    with _config_write_lock(config_path):
        latest_version = _config_version(cfg_mod, config_path)
        if latest_version != version:
            return _revision_conflict(_version_token(latest_version), current_mtime, "re-run diff")
        raw_before = _read_config_for_write(cfg_mod, config_path)
        try:
            next_raw, diff = compute_section_patch(raw_before, norm_pack)
        except RoutingCredentialConflict as exc:
            return _routing_credential_conflict(exc, issues)
        guard_error = _changed_key_guard(cfg_mod, config_path, raw_before, next_raw, enabled_sections)
        if guard_error is not None:
            return {"ok": False, "code": "managed_or_locked", "detail": guard_error}
        latest_version = _config_version(cfg_mod, config_path)
        if latest_version != version:
            return _revision_conflict(_version_token(latest_version), current_mtime, "re-run diff")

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
            max_snapshots=0,
            base_dir=base_dir,
        )
        snapshot_id = snapshot["snapshot_id"]
        latest_version = _config_version(cfg_mod, config_path)
        if latest_version != version:
            storage.discard_snapshot(snapshot_id, base_dir=base_dir)
            return _revision_conflict(_version_token(latest_version), current_mtime, "re-run diff")

        uses_replace = any(norm_pack["merge_mode"][sec] == "replace" for sec in enabled_sections)
        try:
            result = _write_and_verify(
                cfg_mod, config_path, enabled_sections, snapshot_id,
                before=raw_before, after=next_raw, base_dir=base_dir, max_snapshots=max_snapshots,
                replace=uses_replace or _has_omitted_key_paths(raw_before, next_raw),
            )
        except _ConfigRevisionConflict:
            storage.discard_snapshot(snapshot_id, base_dir=base_dir)
            return _revision_conflict(get_config_mtime_token(), current_mtime, "re-run diff")

        if not result["ok"]:
            return result

    _broadcast_event(
        "pack.applied",
        {
            "profile": profile_name,
            "pack": norm_pack.get("name"),
            "snapshot_id": snapshot_id,
            "new_mtime": result["new_mtime"],
        },
    )

    return {
        **result,
        "verified_diff": diff,
        "active_session_notice": ACTIVE_SESSION_NOTICE,
    }


def rollback_from_snapshot(
    snapshot_id: str,
    *,
    profile_name: str | None = None,
    expected_mtime: float | int | None = None,
    dry_run: bool = False,
    expected_snapshot: Mapping[str, Any] | None = None,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Restore touched sections from a 0600 snapshot while preserving current target secrets."""
    cfg_mod = _require_config_module()
    snap = storage.get_snapshot(snapshot_id, base_dir=base_dir)
    if expected_snapshot is not None and snap != expected_snapshot:
        return {"ok": False, "code": "snapshot_changed", "detail": "The backup changed. Review it again."}

    if profile_name is not None and snap.get("profile") != profile_name:
        return {
            "ok": False,
            "code": "profile_mismatch",
            "detail": "This backup belongs to a different profile.",
        }

    had_keys = [str(k) for k in snap.get("had_keys", [])]
    snap_sections = snap.get("sections") if isinstance(snap.get("sections"), Mapping) else {}
    touched_raw = snap.get("touched_sections")
    if isinstance(touched_raw, list) and touched_raw:
        touched_sections = [str(s) for s in touched_raw]
    else:
        touched_sections = list(dict.fromkeys([*had_keys, *snap_sections.keys()]))

    if (not touched_sections or not set(touched_sections).issubset(SCOPE_KEYS)
            or not set(had_keys).issubset(touched_sections)
            or not set(had_keys).issubset(snap_sections)):
        return {"ok": False, "code": "invalid_snapshot", "detail": "Invalid routing backup."}
    guard_error = check_write_guards(touched_sections)
    if guard_error is not None:
        return {
            "ok": False,
            "code": "managed_or_locked",
            "detail": guard_error,
        }

    config_path = Path(cfg_mod.get_config_path())
    version = _config_version(cfg_mod, config_path)
    current_mtime = _version_token(version)
    if expected_mtime is not None and current_mtime != float(expected_mtime):
        return _revision_conflict(current_mtime, expected_mtime, "re-run check")

    with _config_write_lock(config_path):
        latest_version = _config_version(cfg_mod, config_path)
        if latest_version != version:
            return _revision_conflict(_version_token(latest_version), current_mtime, "re-run check")
        raw_before = _read_config_for_write(cfg_mod, config_path)
        next_raw = copy.deepcopy(raw_before)

        try:
            # Sections absent at capture are removals, not untouched routes.
            restore_plan = {sec: snap_sections[sec] if sec in had_keys else None for sec in touched_sections}
            restored_sections = preserve_target_secrets_on_sections(raw_before, restore_plan)
        except RoutingCredentialConflict as exc:
            return _routing_credential_conflict(exc)
        for sec in had_keys:
            if sec in restored_sections:
                next_raw[sec] = copy.deepcopy(restored_sections[sec])
        for sec in touched_sections:
            if sec not in had_keys:
                next_raw.pop(sec, None)

        guard_error = _changed_key_guard(cfg_mod, config_path, raw_before, next_raw, touched_sections)
        if guard_error is not None:
            return {"ok": False, "code": "managed_or_locked", "detail": guard_error}
        latest_version = _config_version(cfg_mod, config_path)
        if latest_version != version:
            return _revision_conflict(_version_token(latest_version), current_mtime, "re-run check")
        if dry_run:
            scope = {section: section in touched_sections for section in SCOPE_KEYS}
            return {
                "ok": True,
                "dry_run": True,
                "mtime": current_mtime,
                "diff": build_diff_summary(raw_before, next_raw, scope),
                "snapshot": snap,
            }
        try:
            result = _write_and_verify(
                cfg_mod, config_path, touched_sections, snapshot_id,
                before=raw_before, after=next_raw, replace=True,
            )
        except _ConfigRevisionConflict:
            return _revision_conflict(get_config_mtime_token(), current_mtime, "re-run check")

        if not result["ok"]:
            return result
    _broadcast_event(
        "pack.rolled_back",
        {
            "snapshot_id": snapshot_id,
            "profile": snap.get("profile", "default"),
            "new_mtime": result["new_mtime"],
        },
    )

    return result
