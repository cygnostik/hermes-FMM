"""Optional FastAPI dashboard router and pure-Python handlers for fleet-model-matrix."""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Any, Mapping

_PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(_PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(_PLUGIN_ROOT))

from core import storage, writer
from core.schema import strip_secrets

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


def _resolve_pack_arg(
    payload: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    pack = payload.get("pack")
    if isinstance(pack, Mapping):
        return dict(pack)
    pack_name = payload.get("pack_name") or payload.get("name")
    if isinstance(pack_name, str) and pack_name.strip():
        return storage.get_pack(pack_name.strip(), base_dir=base_dir)
    raise ValueError("Either 'pack' or 'pack_name' must be provided.")


def api_status(*, base_dir: Path | None = None) -> dict[str, Any]:
    """Return secret-free live profile routing state and local pack count."""
    state = writer.inspect_profile_state()
    packs = storage.list_packs(base_dir=base_dir)
    return _json_safe({"ok": True, **state, "pack_count": len(packs)})


def api_list_packs(*, base_dir: Path | None = None) -> dict[str, Any]:
    """Return all saved Model Matrix Pack summaries."""
    return _json_safe({"ok": True, "packs": storage.list_packs(base_dir=base_dir)})


def api_save_pack(
    payload: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Validate, strip secrets from, and save a Model Matrix Pack."""
    if not isinstance(payload, Mapping):
        raise ValueError("Request body must be a JSON object.")
    raw_pack = payload.get("pack") if isinstance(payload.get("pack"), Mapping) else payload
    overwrite = bool(payload.get("overwrite", True))
    saved = storage.save_pack(raw_pack, overwrite=overwrite, base_dir=base_dir)
    return _json_safe({"ok": True, "pack": saved})


def api_preview_pack(
    payload: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Validate and compute a structural diff preview without writing config.yaml."""
    if not isinstance(payload, Mapping):
        raise ValueError("Request body must be a JSON object.")
    pack = _resolve_pack_arg(payload, base_dir=base_dir)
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
    pack = _resolve_pack_arg(payload, base_dir=base_dir)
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
        profile_name=str(payload.get("profile_name") or "default"),
        max_snapshots=max_snapshots,
        base_dir=base_dir,
    )
    return _json_safe(res)


def api_list_snapshots(
    profile: str | None = None, *, base_dir: Path | None = None
) -> dict[str, Any]:
    """Return section-scoped rollback snapshots (newest first)."""
    clean_profile = profile.strip() if isinstance(profile, str) and profile.strip() else None
    snaps = storage.list_snapshots(profile=clean_profile, base_dir=base_dir)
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
    res = writer.rollback_from_snapshot(
        snapshot_id,
        expected_mtime=payload.get("expected_mtime"),
        base_dir=base_dir,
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
