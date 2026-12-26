"""Pack library persistence and 0700/0600 section-scoped rollback snapshot storage."""

from __future__ import annotations

import copy
import json
import os
import re
import stat
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Mapping, Sequence

try:
    from plugins.plugin_storage import plugin_data_dir as _hermes_plugin_data_dir
except ImportError:
    _hermes_plugin_data_dir = None

try:
    from hermes_constants import get_hermes_home as _hermes_get_home
except ImportError:
    _hermes_get_home = None

try:
    from utils import atomic_json_write as _hermes_atomic_json_write
    from utils import read_json_or_empty as _hermes_read_json_or_empty
except ImportError:
    _hermes_atomic_json_write = None
    _hermes_read_json_or_empty = None

try:
    from hermes_dir_acl import make_user_dir as _hermes_make_user_dir
except ImportError:
    _hermes_make_user_dir = None

from .schema import (
    AUX_GLOBAL_KEYS,
    PACK_NAME_RE,
    normalize_pack,
    strip_secrets,
    validate_pack,
    validate_pack_name,
)

PLUGIN_ID = "fleet-model-matrix"
SNAPSHOT_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _utc_compact_ts() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _make_user_dir(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    if _hermes_make_user_dir is not None:
        try:
            _hermes_make_user_dir(path)
        except FileExistsError:
            pass
    else:
        path.mkdir(parents=True, exist_ok=True)
    os.chmod(path, 0o700)
    return path


def _atomic_private_write(path: Path, payload: str) -> None:
    """Publish a complete private file without changing its parent directory."""
    fd, tmp_name = tempfile.mkstemp(prefix=".fmm-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            if os.name == "posix":
                os.fchmod(fh.fileno(), 0o600)
            fh.write(payload)
        os.replace(tmp_name, path)
    except BaseException:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def _atomic_json_write(path: Path, data: Any) -> None:
    _make_user_dir(path.parent)
    if _hermes_atomic_json_write is not None:
        _hermes_atomic_json_write(path, data)
    else:
        payload = json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        _atomic_private_write(path, payload)


def _read_json_or_empty(path: Path) -> dict[str, Any]:
    if _hermes_read_json_or_empty is not None:
        res = _hermes_read_json_or_empty(path)
        return dict(res) if isinstance(res, Mapping) else {}
    if not path.exists():
        return {}
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
        return dict(loaded) if isinstance(loaded, Mapping) else {}
    except (OSError, ValueError):
        return {}


def get_storage_dir(base_dir: Path | None = None) -> Path:
    """Resolve the plugin storage root without caching across active profile changes."""
    if base_dir is not None:
        root = Path(base_dir)
    elif _hermes_plugin_data_dir is not None:
        root = Path(_hermes_plugin_data_dir(PLUGIN_ID))
    elif _hermes_get_home is not None:
        root = Path(_hermes_get_home()) / "plugin-data" / PLUGIN_ID
    else:
        root = Path.home() / ".hermes" / "plugin-data" / PLUGIN_ID
    return _make_user_dir(root)


def _packs_dir(base_dir: Path | None = None) -> Path:
    return _make_user_dir(get_storage_dir(base_dir) / "packs")


def _snapshots_dir(base_dir: Path | None = None) -> Path:
    return _make_user_dir(get_storage_dir(base_dir) / "snapshots")


def _safe_pack_path(name: str, base_dir: Path | None = None) -> Path:
    issues = validate_pack_name(name)
    if issues:
        raise ValueError(issues[0].message)
    clean_name = name.strip()
    pdir = _packs_dir(base_dir).resolve()
    target = (pdir / f"{clean_name}.json").resolve()
    if target.parent != pdir:
        raise ValueError(f"Invalid pack path for '{name}'.")
    return target


def _safe_snapshot_path(snapshot_id: str, base_dir: Path | None = None) -> Path:
    if not isinstance(snapshot_id, str) or not snapshot_id.strip():
        raise ValueError("Snapshot ID is required.")
    clean_id = snapshot_id.strip()
    if ".." in clean_id or "/" in clean_id or "\\" in clean_id or not SNAPSHOT_ID_RE.match(clean_id):
        raise ValueError(f"Invalid snapshot ID '{snapshot_id}'.")
    sdir = _snapshots_dir(base_dir).resolve()
    target = (sdir / f"{clean_id}.json").resolve()
    if target.parent != sdir:
        raise ValueError(f"Invalid snapshot path for '{snapshot_id}'.")
    return target


def _summarize_pack(pack: Mapping[str, Any]) -> dict[str, Any]:
    aux = pack.get("auxiliary") if isinstance(pack.get("auxiliary"), Mapping) else {}
    delegation = pack.get("delegation") if isinstance(pack.get("delegation"), Mapping) else {}
    mm = (
        delegation.get("backends", {}).get("model_map", {})
        if isinstance(delegation.get("backends"), Mapping)
        else {}
    )
    moa = pack.get("moa") if isinstance(pack.get("moa"), Mapping) else {}
    moa_presets = moa.get("presets") if isinstance(moa.get("presets"), Mapping) else {}
    aux_slots = sum(1 for k, v in aux.items() if isinstance(v, Mapping))
    aux_configured_count = sum(
        1
        for k, v in aux.items()
        if str(k) not in AUX_GLOBAL_KEYS
        and isinstance(v, Mapping)
        and str(v.get("provider") or "").strip().lower() not in ("", "auto")
    )
    mm_options = len(mm.get("options", [])) if isinstance(mm.get("options"), list) else 0
    mm_presets = len(mm.get("presets", [])) if isinstance(mm.get("presets"), list) else 0
    moa_count = len(moa_presets)
    return {
        "version": pack.get("version", 1),
        "name": pack.get("name", ""),
        "title": pack.get("title", ""),
        "description": pack.get("description", ""),
        "created_at": pack.get("created_at", ""),
        "updated_at": pack.get("updated_at", ""),
        "source_hint": pack.get("source_hint", ""),
        "scope": copy.deepcopy(pack.get("scope", {})),
        "merge_mode": copy.deepcopy(pack.get("merge_mode", {})),
        "aux_configured_count": aux_configured_count,
        "routes_count": mm_options,
        "moa_presets_count": moa_count,
        "counts": {
            "aux_slots": aux_slots,
            "delegation_routes": mm_options,
            "delegation_presets": mm_presets,
            "moa_presets": moa_count,
        },
    }


def list_packs(base_dir: Path | None = None) -> list[dict[str, Any]]:
    """Return pack summaries sorted by ``updated_at`` descending."""
    pdir = _packs_dir(base_dir)
    if not pdir.exists():
        return []
    summaries: list[dict[str, Any]] = []
    for entry in sorted(pdir.glob("*.json")):
        data = _read_json_or_empty(entry)
        if not data or not data.get("name"):
            continue
        summaries.append(_summarize_pack(strip_secrets(data)))
    summaries.sort(key=lambda p: (str(p.get("updated_at") or ""), str(p.get("name") or "")), reverse=True)
    return summaries


def get_pack(name: str, base_dir: Path | None = None) -> dict[str, Any]:
    """Load a saved pack by name, stripping secrets as defense-in-depth."""
    path = _safe_pack_path(name, base_dir)
    if not path.exists():
        raise FileNotFoundError(f"Pack '{name}' does not exist.")
    data = _read_json_or_empty(path)
    if not data:
        raise FileNotFoundError(f"Pack '{name}' is empty or unreadable.")
    return strip_secrets(data)


def save_pack(
    pack: Mapping[str, Any],
    *,
    overwrite: bool = True,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Validate, strip secrets from, and atomically persist a pack."""
    issues = validate_pack(pack)
    errors = [i for i in issues if i.severity == "error"]
    if errors:
        detail = "; ".join(f"{e.path}: {e.message}" for e in errors)
        raise ValueError(f"Invalid pack: {detail}")

    normalized = normalize_pack(pack)
    path = _safe_pack_path(normalized["name"], base_dir)
    if path.exists() and not overwrite:
        raise FileExistsError(f"Pack '{normalized['name']}' already exists.")

    if path.exists():
        existing = _read_json_or_empty(path)
        if existing.get("created_at"):
            normalized["created_at"] = str(existing["created_at"])
    normalized["updated_at"] = _utc_now_iso()
    normalized = strip_secrets(normalized)

    _atomic_json_write(path, normalized)
    os.chmod(path, 0o600)
    return normalized


def delete_pack(name: str, base_dir: Path | None = None) -> bool:
    """Delete a saved pack by name. Returns True if removed."""
    path = _safe_pack_path(name, base_dir)
    if not path.exists():
        return False
    path.unlink()
    return True


def export_pack(
    name: str,
    fmt: Literal["yaml", "json"] = "yaml",
    base_dir: Path | None = None,
) -> str:
    """Export a saved pack as secret-free YAML or JSON."""
    pack = normalize_pack(get_pack(name, base_dir))
    if fmt == "json":
        return json.dumps(pack, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if fmt == "yaml":
        try:
            import yaml  # type: ignore[import-untyped]

            return str(yaml.safe_dump(pack, sort_keys=False, allow_unicode=True))
        except ImportError:
            # Valid JSON is valid YAML 1.2 when PyYAML is absent
            return json.dumps(pack, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    raise ValueError(f"Unsupported export format '{fmt}'; expected 'yaml' or 'json'.")


def write_pack_export(path: Path, payload: str) -> None:
    """Keep user-selected output outside the plugin's managed directory policy."""
    try:
        existing = path.lstat()
    except FileNotFoundError:
        pass
    else:
        # Replacing a directory entry requires less access than writing its file.
        if not stat.S_ISREG(existing.st_mode):
            raise ValueError("Choose a regular file for the pack export.")
        if os.name == "posix" and existing.st_uid != os.geteuid():
            raise PermissionError("The existing export file belongs to another user.")
        if not (existing.st_mode & stat.S_IWUSR) or not os.access(path, os.W_OK):
            raise PermissionError("The existing export file is read-only.")
    _atomic_private_write(path, payload)


def import_pack(
    raw_text: str,
    *,
    name: str | None = None,
    overwrite: bool = False,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Parse YAML or JSON pack text, strip secrets, validate, and save."""
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise ValueError("Pack import content is empty.")

    loaded: Any = None
    try:
        import yaml  # type: ignore[import-untyped]

        loaded = yaml.safe_load(raw_text)
    except ImportError:
        loaded = json.loads(raw_text)

    if not isinstance(loaded, Mapping):
        raise ValueError("Imported pack must parse to a mapping object.")

    # Validate before scrubbing so malformed bindings cannot become safe-looking blanks.
    candidate = dict(loaded)
    if name is not None and name.strip():
        candidate["name"] = name.strip()
        if not candidate.get("title"):
            candidate["title"] = name.strip()

    return save_pack(candidate, overwrite=overwrite, base_dir=base_dir)


def _prune_profile_snapshots(
    profile: str, max_snapshots: int, base_dir: Path | None = None
) -> None:
    if max_snapshots <= 0:
        return
    sdir = _snapshots_dir(base_dir)
    profile_snaps: list[tuple[str, int, str, Path]] = []
    for entry in sdir.glob("*.json"):
        data = _read_json_or_empty(entry)
        if not data:
            continue
        if str(data.get("profile") or "") == profile:
            try:
                mtime_ns = entry.stat().st_mtime_ns
            except OSError:
                mtime_ns = 0
            profile_snaps.append(
                (
                    str(data.get("created_at") or ""),
                    mtime_ns,
                    str(data.get("snapshot_id") or entry.stem),
                    entry,
                )
            )
    profile_snaps.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
    for _, _, _, old_path in profile_snaps[max_snapshots:]:
        try:
            old_path.unlink()
        except OSError:
            pass


def create_snapshot(
    profile: str,
    raw_config: Mapping[str, Any],
    sections: Sequence[str],
    *,
    label: str = "",
    pack_name: str = "",
    mtime_before: float | int = 0,
    max_snapshots: int = 25,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Create a 0600 section-scoped, secret-scrubbed rollback snapshot."""
    sdir = _snapshots_dir(base_dir)
    os.chmod(sdir, 0o700)

    snapshot_id = f"snap_{_utc_compact_ts()}_{uuid.uuid4().hex[:6]}"
    snap_path = _safe_snapshot_path(snapshot_id, base_dir)

    touched = [str(s) for s in sections]
    had_keys: list[str] = []
    captured_sections: dict[str, Any] = {}
    for sec in touched:
        if sec in raw_config:
            had_keys.append(sec)
            # Keep field context: providers.<slug>.api is an endpoint; model.api is not.
            captured_sections[sec] = strip_secrets({sec: raw_config[sec]})[sec]

    snapshot = {
        "version": 1,
        "snapshot_id": snapshot_id,
        "created_at": _utc_now_iso(),
        "profile": str(profile or "default"),
        "label": str(label or ""),
        "pack_name": str(pack_name or ""),
        "mtime_before": mtime_before,
        "mtime_after": mtime_before,
        "sections": captured_sections,
        "had_keys": had_keys,
        "touched_sections": touched,
    }

    _atomic_json_write(snap_path, snapshot)
    os.chmod(snap_path, 0o600)
    _prune_profile_snapshots(snapshot["profile"], max_snapshots, base_dir)
    return snapshot


def list_snapshots(
    profile: str | None = None, base_dir: Path | None = None
) -> list[dict[str, Any]]:
    """List rollback snapshots (newest first), optionally filtered by *profile*."""
    sdir = _snapshots_dir(base_dir)
    if not sdir.exists():
        return []
    items: list[dict[str, Any]] = []
    for entry in sdir.glob("*.json"):
        data = _read_json_or_empty(entry)
        if not data or not data.get("snapshot_id"):
            continue
        if profile is not None and str(data.get("profile") or "") != profile:
            continue
        items.append(strip_secrets(data))
    items.sort(
        key=lambda s: (str(s.get("created_at") or ""), str(s.get("snapshot_id") or "")),
        reverse=True,
    )
    return items


def get_snapshot(snapshot_id: str, base_dir: Path | None = None) -> dict[str, Any]:
    """Load a single rollback snapshot by ID."""
    path = _safe_snapshot_path(snapshot_id, base_dir)
    if not path.exists():
        raise FileNotFoundError(f"Snapshot '{snapshot_id}' does not exist.")
    data = _read_json_or_empty(path)
    if not data:
        raise FileNotFoundError(f"Snapshot '{snapshot_id}' is empty or unreadable.")
    return strip_secrets(data)


def discard_snapshot(snapshot_id: str, base_dir: Path | None = None) -> None:
    """Remove a snapshot for an edit that was refused before writing."""
    _safe_snapshot_path(snapshot_id, base_dir).unlink(missing_ok=True)


def update_snapshot_after_mtime(
    snapshot_id: str,
    mtime_after: float | int,
    base_dir: Path | None = None,
    *,
    max_snapshots: int = 0,
) -> None:
    """Record verified post-write mtime on an existing snapshot and prune history."""
    path = _safe_snapshot_path(snapshot_id, base_dir)
    data = _read_json_or_empty(path)
    if not data or data.get("snapshot_id") != snapshot_id:
        raise FileNotFoundError(f"Snapshot '{snapshot_id}' is missing or unreadable.")
    data["mtime_after"] = mtime_after
    _atomic_json_write(path, data)
    os.chmod(path, 0o600)
    _prune_profile_snapshots(str(data.get("profile") or "default"), max_snapshots, base_dir)
