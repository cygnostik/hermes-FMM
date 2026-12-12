"""Optional FastAPI dashboard router and pure-Python handlers for fleet-model-matrix."""

from __future__ import annotations

import math
import sys
from hashlib import sha256
from importlib import import_module
from importlib.machinery import ModuleSpec
from importlib.util import module_from_spec
from pathlib import Path
from typing import Any, Mapping

if __package__:
    from ..core import storage, writer
    from ..core.schema import strip_secrets
else:
    # Hermes loads dashboard entry points as top-level modules. Give this
    # installation its own package so its relative core imports still resolve.
    plugin_root = Path(__file__).resolve().parents[1]
    package_name = f"_hermes_fmm_dashboard_{sha256(str(plugin_root).encode()).hexdigest()}"
    package_spec = ModuleSpec(package_name, loader=None, is_package=True)
    package_spec.submodule_search_locations = [str(plugin_root)]
    sys.modules.setdefault(package_name, module_from_spec(package_spec))
    storage = import_module(f"{package_name}.core.storage")
    writer = import_module(f"{package_name}.core.writer")
    strip_secrets = import_module(f"{package_name}.core.schema").strip_secrets

try:
    from hermes_cli.plugins_state import PluginState
except ImportError:
    PluginState = None

try:
    from fastapi import APIRouter, HTTPException

    HAS_FASTAPI = True
except ImportError:
    APIRouter = None  # type: ignore[assignment, misc]
    HTTPException = None  # type: ignore[assignment, misc]
    HAS_FASTAPI = False


def _json_safe(obj: Any) -> Any:
    """Recursively convert *obj* into strictly finite JSON-safe values."""
    if isinstance(obj, bool) or obj is None or isinstance(obj, (str, int)):
        return obj
    if isinstance(obj, float):
        return obj if math.isfinite(obj) else None
    if isinstance(obj, Path):
        return str(obj)
    if isinstance(obj, Mapping):
        return {str(k): _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    return str(obj)


def _storage_roots(base_dir: Path | None) -> tuple[Path | None, Path | None]:
    if base_dir is not None or PluginState is None:
        return base_dir, None
    shared_root = PluginState(storage.PLUGIN_ID).data_dir
    # Earlier dashboard versions used the bare plugin-data directory name.
    legacy_root = shared_root.parent / storage.PLUGIN_ID
    return shared_root, legacy_root if legacy_root != shared_root and legacy_root.is_dir() else None


def _dashboard_profile_name() -> str:
    try:
        from hermes_constants import get_hermes_home, profile_name_for_home
    except ImportError:
        return "default"
    return profile_name_for_home(get_hermes_home()) or "default"


def _resolve_pack_arg(
    payload: Mapping[str, Any], *, base_dir: Path | None, legacy_dir: Path | None
) -> dict[str, Any]:
    pack = payload.get("pack")
    if isinstance(pack, Mapping):
        return dict(pack)
    pack_name = payload.get("pack_name") or payload.get("name")
    if isinstance(pack_name, str) and pack_name.strip():
        try:
            return storage.get_pack(pack_name.strip(), base_dir=base_dir)
        except FileNotFoundError:
            if legacy_dir is None:
                raise
            return storage.get_pack(pack_name.strip(), base_dir=legacy_dir)
    raise ValueError("Either 'pack' or 'pack_name' must be provided.")


def api_status(*, base_dir: Path | None = None) -> dict[str, Any]:
    """Return secret-free live profile routing state and local pack count."""
    state = writer.inspect_profile_state()
    packs = api_list_packs(base_dir=base_dir)["packs"]
    return _json_safe({"ok": True, **state, "pack_count": len(packs)})


def api_list_packs(*, base_dir: Path | None = None) -> dict[str, Any]:
    """Return all saved Model Matrix Pack summaries."""
    shared_dir, legacy_dir = _storage_roots(base_dir)
    packs = storage.list_packs(base_dir=shared_dir)
    if legacy_dir is not None:
        names = {pack["name"] for pack in packs}
        packs.extend(pack for pack in storage.list_packs(base_dir=legacy_dir) if pack["name"] not in names)
        packs.sort(key=lambda pack: (str(pack.get("updated_at") or ""), str(pack["name"])), reverse=True)
    return _json_safe({"ok": True, "packs": packs})


def api_save_pack(
    payload: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Validate, strip secrets from, and save a Model Matrix Pack."""
    if not isinstance(payload, Mapping):
        raise ValueError("Request body must be a JSON object.")
    raw_pack = payload.get("pack") if isinstance(payload.get("pack"), Mapping) else payload
    overwrite = bool(payload.get("overwrite", True))
    shared_dir, legacy_dir = _storage_roots(base_dir)
    if not overwrite and legacy_dir is not None:
        name = raw_pack.get("name")
        if any(name == pack["name"] for pack in storage.list_packs(base_dir=legacy_dir)):
            raise FileExistsError(f"Pack '{name}' already exists.")
    saved = storage.save_pack(raw_pack, overwrite=overwrite, base_dir=shared_dir)
    return _json_safe({"ok": True, "pack": saved})


def api_preview_pack(
    payload: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Validate and compute a structural diff preview without writing config.yaml."""
    if not isinstance(payload, Mapping):
        raise ValueError("Request body must be a JSON object.")
    shared_dir, legacy_dir = _storage_roots(base_dir)
    pack = _resolve_pack_arg(payload, base_dir=shared_dir, legacy_dir=legacy_dir)
    merge_mode = payload.get("merge_mode")
    scope = payload.get("scope")
    res = writer.preview_pack_application(
        pack,
        merge_mode=merge_mode if isinstance(merge_mode, Mapping) else None,
        scope=scope if isinstance(scope, Mapping) else None,
    )
    return _json_safe(res)


def api_apply_pack(
    payload: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Apply a Model Matrix Pack atomically with expected_mtime CAS and snapshot."""
    if not isinstance(payload, Mapping):
        raise ValueError("Request body must be a JSON object.")
    shared_dir, legacy_dir = _storage_roots(base_dir)
    pack = _resolve_pack_arg(payload, base_dir=shared_dir, legacy_dir=legacy_dir)
    merge_mode = payload.get("merge_mode")
    scope = payload.get("scope")
    expected_mtime = payload.get("expected_mtime")
    max_snapshots_raw = payload.get("max_snapshots", 25)
    max_snapshots = (
        max_snapshots_raw
        if isinstance(max_snapshots_raw, int) and not isinstance(max_snapshots_raw, bool)
        else 25
    )
    res = writer.apply_pack_atomic(
        pack,
        expected_mtime=expected_mtime,
        merge_mode=merge_mode if isinstance(merge_mode, Mapping) else None,
        scope=scope if isinstance(scope, Mapping) else None,
        dry_run=bool(payload.get("dry_run", False)),
        snapshot_label=str(payload.get("snapshot_label") or ""),
        profile_name=_dashboard_profile_name(),
        max_snapshots=max_snapshots,
        base_dir=shared_dir,
    )
    return _json_safe(res)


def api_list_snapshots(
    profile: str | None = None, *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Return section-scoped rollback snapshots (newest first)."""
    clean_profile = profile.strip() if isinstance(profile, str) and profile.strip() else None
    shared_dir, legacy_dir = _storage_roots(base_dir)
    snaps = storage.list_snapshots(profile=clean_profile, base_dir=shared_dir)
    if legacy_dir is not None:
        known_ids = {snap["snapshot_id"] for snap in snaps}
        snaps.extend(
            snap for snap in storage.list_snapshots(profile=clean_profile, base_dir=legacy_dir)
            if snap["snapshot_id"] not in known_ids
        )
        snaps.sort(
            key=lambda snap: (str(snap.get("created_at") or ""), str(snap["snapshot_id"])),
            reverse=True,
        )
    return _json_safe({"ok": True, "snapshots": strip_secrets(snaps)})


def api_rollback_snapshot(
    payload: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Restore routing sections from a 0600 rollback snapshot."""
    if not isinstance(payload, Mapping):
        raise ValueError("Request body must be a JSON object.")
    snapshot_id = str(payload.get("snapshot_id") or "").strip()
    if not snapshot_id:
        raise ValueError("'snapshot_id' is required.")
    shared_dir, legacy_dir = _storage_roots(base_dir)
    snapshot_dir = shared_dir
    if legacy_dir is not None:
        try:
            storage.get_snapshot(snapshot_id, base_dir=shared_dir)
        except FileNotFoundError:
            snapshot_dir = legacy_dir
    res = writer.rollback_from_snapshot(
        snapshot_id,
        profile_name=_dashboard_profile_name(),
        expected_mtime=payload.get("expected_mtime"),
        base_dir=snapshot_dir,
    )
    return _json_safe(res)


if HAS_FASTAPI:
    router = APIRouter()

    @router.get("/status")
    def _route_status() -> dict[str, Any]:
        try:
            return api_status()
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

    @router.get("/packs")
    def _route_list_packs() -> dict[str, Any]:
        return api_list_packs()

    @router.post("/packs")
    def _route_save_pack(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            return api_save_pack(payload)
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.post("/preview")
    def _route_preview(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            return api_preview_pack(payload)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.post("/apply")
    def _route_apply(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            return api_apply_pack(payload)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.get("/snapshots")
    def _route_list_snapshots(profile: str | None = None) -> dict[str, Any]:
        return api_list_snapshots(profile=profile)

    @router.post("/rollback")
    def _route_rollback(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            return api_rollback_snapshot(payload)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
else:
    router = None
