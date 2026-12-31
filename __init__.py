"""Hermes plugin entrypoint for fleet-model-matrix."""

from __future__ import annotations

import argparse
import json
import math
import shlex
import sys
from pathlib import Path
from typing import TYPE_CHECKING, Any, Mapping

_PLUGIN_ROOT = Path(__file__).resolve().parent

from .core import storage, writer
from .core.schema import SCOPE_KEYS, capture_pack_from_config, strip_secrets

if TYPE_CHECKING:
    from hermes_cli.plugins import PluginContext

try:
    import hermes_cli.config as _hermes_config
except ImportError:
    _hermes_config = None  # type: ignore[assignment]

PLUGIN_ID = "fleet-model-matrix"
PLUGIN_VERSION = "1.1.3"
NON_INTERACTIVE_REFUSAL = (
    "Refusing interactive prompt in non-interactive mode; pass --yes."
)


def _json_safe(obj: Any) -> Any:
    """Recursively sanitize *obj* so json.dumps(..., allow_nan=False) always succeeds."""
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


def _emit_json(payload: Any) -> None:
    print(json.dumps(_json_safe(payload), indent=2, ensure_ascii=False, allow_nan=False))


def _write_error_text(result: Mapping[str, Any], prefix: str, *, chat: bool = False) -> str:
    detail = str(result.get("detail") or result.get("code") or "Unknown error")
    snapshot = result.get("snapshot_id")
    if not snapshot:
        return f"{prefix}: {detail}" if chat or not result.get("detail") else detail
    warning = "" if result.get("write_verified") else " Settings may have changed."
    return f"{detail}{warning} Compare settings before retrying. Recovery snapshot {snapshot}"


def _resolve_base_dir(ctx: Any) -> Path | None:
    state = getattr(ctx, "state", None)
    data_dir = getattr(state, "data_dir", None)
    if data_dir is None:
        data_dir = getattr(ctx, "data_dir", None)
    if data_dir is not None:
        return Path(data_dir)
    return None


def _profile_name_from_path(path: Path | None) -> str | None:
    if path is None:
        return None
    try:
        resolved = Path(path).expanduser()
    except Exception:
        return None
    for cand in (resolved, *resolved.parents):
        if cand.parent.name == "profiles" and cand.name:
            return cand.name
    return None


def _get_profile_name(ctx: Any) -> str:
    state = getattr(ctx, "state", None)
    prof = getattr(ctx, "profile_name", None) or getattr(state, "profile_name", None)
    if isinstance(prof, str) and prof.strip():
        return prof.strip()

    for candidate in (
        _resolve_base_dir(ctx),
        getattr(getattr(ctx, "_manager", None), "home_path", None),
    ):
        found = _profile_name_from_path(candidate)
        if found:
            return found

    if _hermes_config is not None:
        try:
            cfg_path = Path(_hermes_config.get_config_path())
            found = _profile_name_from_path(cfg_path.parent)
            if found:
                return found
        except Exception:
            pass

    return "default"


def _check_requested_profile(ctx: Any, params: Mapping[str, Any]) -> dict[str, Any] | None:
    """Reject cross-profile RPCs when a multiplexed gateway routes another profile here."""
    req_prof = params.get("profile") if isinstance(params, Mapping) else None
    if isinstance(req_prof, str) and req_prof.strip():
        owner = _get_profile_name(ctx)
        if req_prof.strip() != owner:
            return _json_safe(
                {
                    "ok": False,
                    "code": "profile_mismatch",
                    "profile": owner,
                    "requested_profile": req_prof.strip(),
                    "detail": (
                        f"Plugin instance belongs to profile '{owner}', "
                        f"not '{req_prof.strip()}'."
                    ),
                }
            )
    return None


def _live_provider_requirements(ctx: Any, params: Mapping[str, Any]) -> dict[str, Any]:
    """Prove only the requested model-provider registrations in this RPC's home."""
    from contextlib import ExitStack

    unavailable = {"ok": False, "code": "live_requirements_unverified"}
    try:
        owner = ctx.profile_name
        manager = getattr(ctx, "_manager", None)
        home = getattr(manager, "home_path", None)
        if (not isinstance(owner, str) or not owner or params.get("profile") != owner
                or not isinstance(home, Path) or not home.is_absolute()
                or (home.name if home.parent.name == "profiles" else "default") != owner
                or _hermes_config is None or _hermes_config.get_hermes_home().resolve() != home):
            return {"ok": False, "code": "profile_mismatch"}

        requested = params["live_requirements"]
        if not isinstance(requested, list) or not 1 <= len(requested) <= 64:
            return unavailable
        names, keys, provider_ids = set(), set(), set()
        evidence = []
        for item in requested:
            if not isinstance(item, dict) or set(item) != {"name", "key", "providers"}:
                return unavailable
            name, key, ids = item["name"], item["key"], item["providers"]
            if (not all(isinstance(s, str) and s.strip() and s == s.strip() for s in (name, key))
                    or name in names or key in keys or not isinstance(ids, list) or not 1 <= len(ids) <= 64):
                return unavailable
            names.add(name)
            keys.add(key)
            for provider in ids:
                if (not isinstance(provider, str) or not 1 <= len(provider) <= 128
                        or not provider.isprintable() or provider != provider.strip()
                        or "/" in provider or "\\" in provider or provider in provider_ids):
                    return unavailable
                provider_ids.add(provider)
            evidence.append({"name": name, "key": key, "enabled": True, "error": "", "commands": 0,
                             "providers": list(ids)})

        # Hermes 1.0.8+2111: even provider_source / plugin_load_error can rescan
        # and import plugins. Never create a layer, wait on discovery or load code.
        registry = vars(sys.modules["providers"])
        with ExitStack() as locks:
            if not manager._discovery_lock.acquire(blocking=False):
                return unavailable
            locks.callback(manager._discovery_lock.release)
            if (manager.scope_key != str(home) or manager._discovered is not True
                    or manager._sweep_finished is not True):
                return unavailable
            # Enabled model-provider rows are placeholders, not proof of ownership.
            rows = manager.list_plugins()
            for item in evidence:
                matches = [p for p in rows if p["name"] == item["name"] or p["key"] == item["key"]]
                if len(matches) != 1:
                    return unavailable
                row = matches[0]
                if (row["name"] != item["name"] or row["key"] != item["key"]
                        or row["kind"] != "model-provider" or row["enabled"] is not True
                        or row.get("deferred") or row.get("load_failed") or row.get("restart_required")
                        or ("loaded" in row and row["loaded"] is not True)
                        or ("status" in row and row["status"] not in ("enabled", "active"))
                        or row["error"] not in (None, "") or type(row["commands"]) is not int
                        or row["commands"] != 0 or ctx.has_plugin(row["key"]) is not True):
                    return unavailable

            # Take the publication lock second, as in a forced manager sweep.
            lock = registry["_HOME_LAYERS_LOCK"]
            if not lock.acquire(blocking=False):
                return unavailable
            locks.callback(lock.release)
            if (registry["_discovered"] is not True or registry["_discovering"] is not False
                    or getattr(registry["_SCANNING_HOME"], "depth", 0)):
                return unavailable
            generation = registry["_REGISTRY_GENERATION"]
            layer = registry["_HOME_LAYERS"][str(home)]
            plugins = home / "plugins"
            for item in evidence:
                loaded = manager._plugins[item["key"]]
                manifest = loaded.manifest
                package = Path(manifest.path)
                if (loaded.enabled is not True or loaded.error not in (None, "") or loaded.load_failed
                        or loaded.deferred or loaded.missing_dependencies or manifest.kind != "model-provider"
                        or manifest.source != "user" or manifest.name != item["name"]
                        or (manifest.key or manifest.name) != item["key"]
                        or package.parent not in (plugins, plugins / "model-providers")
                        or package.name == ".." or package.name in layer.errors):
                    return unavailable
                for provider in item["providers"]:
                    # Match host precedence without accepting a shared/custom
                    # fallback or crediting an alias to another package.
                    alias = layer.aliases.get(provider)
                    canonical = alias or registry["_ALIASES"].get(provider, provider)
                    base = layer.owner[canonical]
                    publication = layer.publications[base]
                    profile = layer.registry[canonical]
                    if (not base or base in layer.incomplete or not layer.trees.get(base)
                            or layer.packages[base] != package or package.name in publication.errors
                            or profile is None or publication.registry.get(canonical) is not profile):
                        return unavailable
                    if canonical != provider and (alias != canonical or publication.aliases.get(provider) != canonical):
                        return unavailable
            if generation != registry["_REGISTRY_GENERATION"]:
                return unavailable
        return {"ok": True, "plugin": PLUGIN_ID, "profile": owner, "live_requirements": evidence}
    except Exception:
        # Unsupported hosts and incomplete registry snapshots carry no evidence.
        return unavailable


def _get_max_snapshots(ctx: Any) -> int:
    getter = getattr(ctx, "get_config", None)
    if callable(getter):
        try:
            val = getter("max_snapshots_per_profile", 25)
            if isinstance(val, int) and not isinstance(val, bool) and val > 0:
                return val
        except Exception:
            pass
    return 25


def _supports_file_tooling() -> bool:
    if _hermes_config is None:
        return False
    fn = getattr(_hermes_config, "supports_file_tooling", None)
    if callable(fn):
        try:
            return bool(fn())
        except Exception:
            return False
    return False


def _resolve_pack_from_params(
    params: Mapping[str, Any], *, base_dir: Path | None = None
) -> dict[str, Any]:
    pack = params.get("pack")
    if isinstance(pack, Mapping):
        return dict(pack)
    pack_name = params.get("pack_name") or params.get("name")
    if isinstance(pack_name, str) and pack_name.strip():
        return storage.get_pack(pack_name.strip(), base_dir=base_dir)
    raise ValueError("Either 'pack' or 'pack_name' is required.")


def _load_pack_by_name_or_file(
    pack_ref: str, *, base_dir: Path | None = None
) -> dict[str, Any]:
    ref = str(pack_ref or "").strip()
    if not ref:
        raise ValueError("Pack name or file path is required.")
    try:
        return storage.get_pack(ref, base_dir=base_dir)
    except (FileNotFoundError, ValueError):
        candidate = Path(ref)
        if candidate.is_file():
            raw_text = candidate.read_text(encoding="utf-8")
            loaded: Any = None
            try:
                import yaml  # type: ignore[import-untyped]

                loaded = yaml.safe_load(raw_text)
            except ImportError:
                loaded = json.loads(raw_text)
            if not isinstance(loaded, Mapping):
                raise ValueError(f"Pack file '{ref}' must contain a mapping object.")
            return strip_secrets(dict(loaded))
        raise


def _require_confirmation(
    prompt_text: str, *, yes: bool, json_mode: bool
) -> None:
    if yes:
        return
    if not sys.stdin.isatty():
        if json_mode:
            _emit_json(
                {
                    "ok": False,
                    "code": "confirmation_required",
                    "detail": NON_INTERACTIVE_REFUSAL,
                }
            )
        else:
            print(NON_INTERACTIVE_REFUSAL, file=sys.stderr)
        raise SystemExit(1)

    answer = input(f"{prompt_text} [y/N]: ").strip().lower()
    if answer not in ("y", "yes"):
        if json_mode:
            _emit_json({"ok": False, "code": "aborted", "detail": "Aborted by user."})
        else:
            print("Aborted.", file=sys.stderr)
        raise SystemExit(1)


def _format_status_text(state: Mapping[str, Any], profile_name: str) -> str:
    aux = state.get("auxiliary") if isinstance(state.get("auxiliary"), Mapping) else {}
    non_auto_aux = [
        f"{slot}={cfg.get('provider')}:{cfg.get('model')}"
        for slot, cfg in aux.items()
        if isinstance(cfg, Mapping)
        and str(cfg.get("provider") or "auto").lower() != "auto"
        and str(cfg.get("model") or "").strip()
    ]
    deleg = state.get("delegation") if isinstance(state.get("delegation"), Mapping) else {}
    mm = (
        deleg.get("backends", {}).get("model_map", {})
        if isinstance(deleg.get("backends"), Mapping)
        else {}
    )
    mm_routes = len(mm.get("options", [])) if isinstance(mm.get("options"), list) else 0
    mm_presets = len(mm.get("presets", [])) if isinstance(mm.get("presets"), list) else 0
    moa = state.get("moa") if isinstance(state.get("moa"), Mapping) else {}
    moa_presets = moa.get("presets") if isinstance(moa.get("presets"), Mapping) else {}

    lines = [
        f"Fleet Model Matrix — profile '{profile_name}' (mtime={state.get('mtime', 0)})",
        f"  Auxiliary overrides: {', '.join(non_auto_aux) if non_auto_aux else 'all auto'}",
        (
            f"  Delegation: backend={deleg.get('backend', 'default')}, "
            f"model_map routes={mm_routes}, presets={mm_presets}, "
            f"active_preset={mm.get('active_preset') or '(none)'}"
        ),
        (
            f"  MoA: default={moa.get('default_preset') or '(none)'}, "
            f"active={moa.get('active_preset') or '(none)'}, "
            f"presets={len(moa_presets)}, privacy_filter={moa.get('privacy_filter') or 'off'}"
        ),
        f"  Advanced delegation active: {bool(state.get('advanced_delegation_active', False))}",
    ]
    if state.get("managed"):
        lines.append("  Notice: profile config is managed by system policy.")
    locked = state.get("locked_sections") or []
    if locked:
        lines.append(f"  Locked sections: {', '.join(str(x) for x in locked)}")
    return "\n".join(lines)


def _confirm_chat_change(
    ctx: PluginContext, profile_name: str, action: str, source: str, preview: Mapping[str, Any]
) -> str | None:
    """Return a refusal message unless this slash-command user approves the reviewed paths."""
    if not preview.get("ok"):
        detail = preview.get("detail") or preview.get("managed_error") or preview.get("code")
        return f"Preview failed. {detail or 'No changes made.'}"
    diff, revision = preview["diff"], preview["mtime"]
    if isinstance(revision, bool) or not isinstance(revision, (float, int)) or not math.isfinite(revision):
        return "No changes made. The profile revision is unavailable."
    lines = [
        f"{action} {source} on profile {profile_name!r} (revision {revision})?",
        f"Sections: {', '.join(diff['sections'])}",
    ]
    for kind, symbol in (("added", "+"), ("changed", "~"), ("removed", "-")):
        lines.extend(f"{symbol} {item['path']!r}" for item in diff[kind])
    if not diff["total_changes"]:
        lines.append("No routing path changes.")
    lines.extend(f"Warning: {warning['message']}" for warning in preview.get("warnings", []))
    question = "\n".join(lines)
    try:
        choice = ctx.ask_choice(question, ["Cancel", action])
    except Exception:
        choice = None
    if choice != action:
        return f"{question}\nNo changes made. Confirmation was cancelled or unavailable."
    if _get_profile_name(ctx) != profile_name:
        return "No changes made. The active profile changed. Preview again."
    return None


def register(ctx: PluginContext) -> None:
    """Register Gateway RPCs, CLI tree, slash command, and bundled skill."""

    # ------------------------------------------------------------------
    # 1. Gateway JSON-RPC handlers (10 RPCs)
    # ------------------------------------------------------------------
    def handle_ping(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        if isinstance(params, Mapping) and "live_requirements" in params:
            return _live_provider_requirements(ctx, params)
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        return _json_safe(
            {
                "ok": True,
                "plugin": PLUGIN_ID,
                "version": PLUGIN_VERSION,
                "profile": _get_profile_name(ctx),
                "supports_file_tooling": _supports_file_tooling(),
                "isolation_ready": True,
                "advanced_delegation_active": writer._is_advanced_delegation_active(),
            }
        )

    def handle_inspect_profile(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        try:
            state = writer.inspect_profile_state()
            return _json_safe({"ok": True, "profile": _get_profile_name(ctx), **state})
        except Exception as exc:
            return _json_safe(
                {"ok": False, "code": "inspect_error", "detail": str(exc)}
            )

    def handle_provider_access(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        from .core.provider_access import provider_access
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        if params.get("action") != "apply":
            return provider_access(ctx, params)
        write = params.get("write")
        mechanism = params.get("mechanism")
        if (mechanism not in ("env", "vault", "inherit") or not isinstance(write, dict)
                or not isinstance(write.get("pack"), dict)
                or set(write) - {"pack", "merge_mode", "scope", "snapshot_label"}):
            return {"ok": False, "code": "invalid_params"}
        base = {k: v for k, v in params.items() if k not in ("action", "mechanism", "write")}
        # Confirm the exact reviewed mechanism before mutating target config.yaml.
        preview = provider_access(ctx, {**base, "action": "preview"})
        if preview.get("ok") is not True or preview.get("mechanism") != mechanism:
            return {"ok": False, "code": preview.get("code", "access_unavailable"),
                    "detail": "Provider access unavailable. Model settings were not changed."}
        outcome = handle_apply_pack({**write, "profile": base["profile"],
                                     "expected_mtime": base["expected_mtime"]})
        if outcome.get("ok") is not True or outcome.get("verified") is not True:
            return outcome
        linked = provider_access(ctx, {**base, "action": "link", "mechanism": mechanism,
                                       "expected_mtime": outcome.get("new_mtime")})
        return {
            **outcome,
            "new_mtime": linked.get("mtime") or outcome.get("new_mtime"),
            "access_verified": linked.get("ok") is True,
        }

    def handle_preview_pack(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        base_dir = _resolve_base_dir(ctx)
        try:
            pack_obj = _resolve_pack_from_params(params, base_dir=base_dir)
            res = writer.preview_pack_application(
                pack_obj,
                merge_mode=params.get("merge_mode"),
                scope=params.get("scope"),
            )
            return _json_safe(res)
        except FileNotFoundError as exc:
            return _json_safe({"ok": False, "code": "not_found", "detail": str(exc)})
        except (ValueError, RuntimeError) as exc:
            return _json_safe({"ok": False, "code": "preview_error", "detail": str(exc)})

    def handle_apply_pack(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        base_dir = _resolve_base_dir(ctx)
        try:
            pack_obj = _resolve_pack_from_params(params, base_dir=base_dir)
            res = writer.apply_pack_atomic(
                pack_obj,
                expected_mtime=params.get("expected_mtime"),
                merge_mode=params.get("merge_mode"),
                scope=params.get("scope"),
                dry_run=bool(params.get("dry_run", False)),
                snapshot_label=str(params.get("snapshot_label") or ""),
                profile_name=_get_profile_name(ctx),
                max_snapshots=_get_max_snapshots(ctx),
                base_dir=base_dir,
            )
            return _json_safe(res)
        except FileNotFoundError as exc:
            return _json_safe({"ok": False, "code": "not_found", "detail": str(exc)})
        except (ValueError, RuntimeError) as exc:
            return _json_safe({"ok": False, "code": "apply_error", "detail": str(exc)})

    def handle_list_packs(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        base_dir = _resolve_base_dir(ctx)
        return _json_safe({
            "ok": True,
            "profile": _get_profile_name(ctx),
            "packs": storage.list_packs(base_dir=base_dir),
        })

    def handle_get_pack(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        base_dir = _resolve_base_dir(ctx)
        name = str(params.get("name") or params.get("pack_name") or "").strip()
        if not name:
            return _json_safe(
                {
                    "ok": False,
                    "code": "invalid_params",
                    "detail": "'name' is required.",
                }
            )
        try:
            pack = storage.get_pack(name, base_dir=base_dir)
            return _json_safe({"ok": True, "profile": _get_profile_name(ctx), "pack": pack})
        except FileNotFoundError as exc:
            return _json_safe({"ok": False, "code": "not_found", "detail": str(exc)})
        except ValueError as exc:
            return _json_safe({"ok": False, "code": "invalid_params", "detail": str(exc)})

    def handle_save_pack(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        base_dir = _resolve_base_dir(ctx)
        pack = params.get("pack")
        if not isinstance(pack, Mapping):
            return _json_safe(
                {
                    "ok": False,
                    "code": "invalid_params",
                    "detail": "'pack' mapping is required.",
                }
            )
        try:
            saved = storage.save_pack(
                pack,
                overwrite=bool(params.get("overwrite", True)),
                base_dir=base_dir,
            )
            return _json_safe({"ok": True, "profile": _get_profile_name(ctx), "pack": saved})
        except (ValueError, FileExistsError) as exc:
            return _json_safe({"ok": False, "code": "save_error", "detail": str(exc)})

    def handle_delete_pack(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        base_dir = _resolve_base_dir(ctx)
        name = str(params.get("name") or "").strip()
        try:
            deleted = storage.delete_pack(name, base_dir=base_dir)
            return _json_safe({"ok": True, "profile": _get_profile_name(ctx), "deleted": deleted})
        except ValueError as exc:
            return _json_safe({"ok": False, "code": "invalid_params", "detail": str(exc)})

    def handle_list_snapshots(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        base_dir = _resolve_base_dir(ctx)
        prof = params.get("profile")
        clean_prof = str(prof).strip() if isinstance(prof, str) and prof.strip() else None
        snaps = storage.list_snapshots(profile=clean_prof, base_dir=base_dir)
        return _json_safe({"ok": True, "snapshots": snaps})

    def handle_rollback_snapshot(
        params: dict[str, Any], *, session_id: str | None = None, **kwargs: Any
    ) -> dict[str, Any]:
        del session_id, kwargs
        mismatch = _check_requested_profile(ctx, params)
        if mismatch is not None:
            return mismatch
        base_dir = _resolve_base_dir(ctx)
        snapshot_id = str(params.get("snapshot_id") or "").strip()
        try:
            res = writer.rollback_from_snapshot(
                snapshot_id,
                profile_name=_get_profile_name(ctx),
                expected_mtime=params.get("expected_mtime"),
                base_dir=base_dir,
            )
            return _json_safe(res)
        except FileNotFoundError as exc:
            return _json_safe({"ok": False, "code": "not_found", "detail": str(exc)})
        except (ValueError, RuntimeError) as exc:
            return _json_safe({"ok": False, "code": "rollback_error", "detail": str(exc)})

    ctx.register_rpc("ping", handle_ping)
    ctx.register_rpc("inspect_profile", handle_inspect_profile)
    ctx.register_rpc("provider_access", handle_provider_access)
    ctx.register_rpc("preview_pack", handle_preview_pack)
    ctx.register_rpc("apply_pack", handle_apply_pack)
    ctx.register_rpc("list_packs", handle_list_packs)
    ctx.register_rpc("get_pack", handle_get_pack)
    ctx.register_rpc("save_pack", handle_save_pack)
    ctx.register_rpc("delete_pack", handle_delete_pack)
    ctx.register_rpc("list_snapshots", handle_list_snapshots)
    ctx.register_rpc("rollback_snapshot", handle_rollback_snapshot)

    # ------------------------------------------------------------------
    # 2. Bundled Skill
    # ------------------------------------------------------------------
    skill_path = _PLUGIN_ROOT / "skills" / "fleet-model-sync" / "SKILL.md"
    ctx.register_skill(
        "fleet-model-sync",
        skill_path,
        description=(
            "Inspect, diff, apply, and roll back Auxiliary, Delegation model_map, "
            "and MoA packs across profiles and machines."
        ),
    )

    # ------------------------------------------------------------------
    # 3. CLI Command Tree
    # ------------------------------------------------------------------
    def _setup_cli(parser: argparse.ArgumentParser) -> None:
        subparsers = parser.add_subparsers(dest="fmm_command")

        # pack ...
        pack_p = subparsers.add_parser("pack", help="Manage Model Matrix Packs")
        pack_sub = pack_p.add_subparsers(dest="pack_action")

        p_list = pack_sub.add_parser("list", help="List saved packs")
        p_list.add_argument("--json", action="store_true", help="Emit JSON output")

        p_save = pack_sub.add_parser(
            "save", help="Capture current profile routing into a secret-free pack"
        )
        p_save.add_argument("name", help="Pack name")
        p_save.add_argument("--title", default="", help="Human-readable pack title")
        p_save.add_argument("--description", default="", help="Pack description")
        p_save.add_argument(
            "--include-model",
            action="store_true",
            help="Opt in to capturing main model settings",
        )
        p_save.add_argument(
            "--include-fallbacks",
            action="store_true",
            help="Opt in to capturing fallback_providers",
        )
        p_save.add_argument(
            "--include-providers",
            action="store_true",
            help="Opt in to capturing non-secret provider stubs",
        )
        p_save.add_argument("--json", action="store_true", help="Emit JSON output")

        p_show = pack_sub.add_parser("show", help="Show a saved pack")
        p_show.add_argument("name", help="Pack name")
        p_show.add_argument("--json", action="store_true", help="Emit JSON output")

        p_export = pack_sub.add_parser("export", help="Export a saved pack")
        p_export.add_argument("name", help="Pack name")
        p_export.add_argument(
            "--format", choices=["yaml", "json"], default="yaml", help="Output format"
        )
        p_export.add_argument("--output", default="", help="Write output to file path")

        p_import = pack_sub.add_parser("import", help="Import a pack from YAML or JSON")
        p_import.add_argument("file", help="Path to pack file")
        p_import.add_argument("--name", default="", help="Override pack name")
        p_import.add_argument(
            "--overwrite", action="store_true", help="Overwrite existing pack"
        )
        p_import.add_argument("--json", action="store_true", help="Emit JSON output")

        p_delete = pack_sub.add_parser("delete", help="Delete a saved pack")
        p_delete.add_argument("name", help="Pack name")
        p_delete.add_argument("--yes", action="store_true", help="Confirm deletion")
        p_delete.add_argument("--json", action="store_true", help="Emit JSON output")

        # diff ...
        diff_p = subparsers.add_parser("diff", help="Preview structural diff for a pack")
        diff_p.add_argument("pack", help="Saved pack name or YAML/JSON file path")
        diff_p.add_argument(
            "--mode",
            choices=["patch", "replace"],
            default="",
            help="Override merge mode across enabled sections",
        )
        diff_p.add_argument("--json", action="store_true", help="Emit JSON output")

        # apply ...
        apply_p = subparsers.add_parser(
            "apply", help="Apply a Model Matrix Pack atomically"
        )
        apply_p.add_argument("pack", help="Saved pack name or YAML/JSON file path")
        apply_p.add_argument(
            "--mode",
            choices=["patch", "replace"],
            default="",
            help="Override merge mode across enabled sections",
        )
        apply_p.add_argument(
            "--dry-run", action="store_true", help="Preview without writing config.yaml"
        )
        apply_p.add_argument("--yes", action="store_true", help="Confirm config write")
        apply_p.add_argument("--json", action="store_true", help="Emit JSON output")

        # rollback ...
        rb_p = subparsers.add_parser(
            "rollback", help="List or restore section-scoped rollback snapshots"
        )
        rb_p.add_argument(
            "snapshot_id", nargs="?", default="", help="Snapshot ID to restore"
        )
        rb_p.add_argument(
            "--list", action="store_true", help="List available rollback snapshots"
        )
        rb_p.add_argument("--yes", action="store_true", help="Confirm rollback restore")
        rb_p.add_argument("--json", action="store_true", help="Emit JSON output")

    def _handle_cli(args: argparse.Namespace) -> None:
        base_dir = _resolve_base_dir(ctx)
        profile_name = _get_profile_name(ctx)
        max_snapshots = _get_max_snapshots(ctx)
        json_mode = bool(getattr(args, "json", False))
        cmd = getattr(args, "fmm_command", None)

        try:
            if cmd == "pack":
                action = getattr(args, "pack_action", None)
                if action == "list":
                    packs = storage.list_packs(base_dir=base_dir)
                    if json_mode:
                        _emit_json({"ok": True, "packs": packs})
                    elif not packs:
                        print("No saved packs.")
                    else:
                        for p in packs:
                            counts = p.get("counts", {})
                            print(
                                f"{p['name']}\t{p.get('title', '')}\t"
                                f"aux={counts.get('aux_slots', 0)} "
                                f"routes={counts.get('delegation_routes', 0)} "
                                f"moa={counts.get('moa_presets', 0)}"
                            )
                    return

                if action == "save":
                    state = writer.inspect_profile_state()
                    pack_obj = capture_pack_from_config(
                        state,
                        name=args.name,
                        title=args.title or args.name,
                        description=args.description or "",
                        scope={
                            "auxiliary": True,
                            "delegation": True,
                            "moa": True,
                            "model": bool(args.include_model),
                            "fallback_providers": bool(args.include_fallbacks),
                            "providers": bool(args.include_providers),
                        },
                        source_hint=f"local::{profile_name}",
                    )
                    saved = storage.save_pack(pack_obj, overwrite=True, base_dir=base_dir)
                    if json_mode:
                        _emit_json({"ok": True, "pack": saved})
                    else:
                        print(f"Saved pack '{saved['name']}'.")
                    return

                if action == "show":
                    pack_obj = storage.get_pack(args.name, base_dir=base_dir)
                    if json_mode:
                        _emit_json({"ok": True, "pack": pack_obj})
                    else:
                        print(
                            json.dumps(
                                _json_safe(pack_obj),
                                indent=2,
                                ensure_ascii=False,
                                allow_nan=False,
                            )
                        )
                    return

                if action == "export":
                    exported = storage.export_pack(
                        args.name, fmt=args.format, base_dir=base_dir
                    )
                    out_path = str(getattr(args, "output", "") or "").strip()
                    if out_path:
                        storage.write_pack_export(Path(out_path), exported)
                        print(f"Exported pack '{args.name}' to {out_path}.")
                    else:
                        print(exported, end="")
                    return

                if action == "import":
                    raw_text = Path(args.file).read_text(encoding="utf-8")
                    override_name = str(args.name or "").strip() or None
                    saved = storage.import_pack(
                        raw_text,
                        name=override_name,
                        overwrite=bool(args.overwrite),
                        base_dir=base_dir,
                    )
                    if json_mode:
                        _emit_json({"ok": True, "pack": saved})
                    else:
                        print(f"Imported pack '{saved['name']}'.")
                    return

                if action == "delete":
                    _require_confirmation(
                        f"Delete saved pack '{args.name}'?",
                        yes=bool(args.yes),
                        json_mode=json_mode,
                    )
                    deleted = storage.delete_pack(args.name, base_dir=base_dir)
                    if json_mode:
                        _emit_json({"ok": True, "deleted": deleted, "name": args.name})
                    else:
                        print(
                            f"Deleted pack '{args.name}'."
                            if deleted
                            else f"Pack '{args.name}' not found."
                        )
                    return

                print(
                    "Usage: hermes fleet-model-matrix pack {list|save|show|export|import|delete}",
                    file=sys.stderr,
                )
                raise SystemExit(2)

            if cmd == "diff":
                pack_obj = _load_pack_by_name_or_file(args.pack, base_dir=base_dir)
                mode_override = (
                    {k: args.mode for k in SCOPE_KEYS}
                    if getattr(args, "mode", "")
                    else None
                )
                res = writer.preview_pack_application(
                    pack_obj, merge_mode=mode_override
                )
                if json_mode:
                    _emit_json(res)
                elif not res.get("ok"):
                    print(res.get("detail") or res.get("managed_error") or "Preview failed.", file=sys.stderr)
                else:
                    diff = res.get("diff", {})
                    print(
                        f"Diff for '{pack_obj.get('name', args.pack)}' "
                        f"(mtime={res.get('mtime', 0)}, changes={diff.get('total_changes', 0)})"
                    )
                    for item in diff.get("added", []):
                        print(f"  + {item.get('path')}")
                    for item in diff.get("changed", []):
                        print(f"  ~ {item.get('path')}")
                    for item in diff.get("removed", []):
                        print(f"  - {item.get('path')}")
                if not res.get("ok"):
                    raise SystemExit(1)
                return

            if cmd == "apply":
                dry_run = bool(getattr(args, "dry_run", False))
                if not dry_run:
                    _require_confirmation(
                        f"Apply pack '{args.pack}' to profile '{profile_name}'?",
                        yes=bool(args.yes),
                        json_mode=json_mode,
                    )
                pack_obj = _load_pack_by_name_or_file(args.pack, base_dir=base_dir)
                mode_override = (
                    {k: args.mode for k in SCOPE_KEYS}
                    if getattr(args, "mode", "")
                    else None
                )
                res = writer.apply_pack_atomic(
                    pack_obj,
                    merge_mode=mode_override,
                    dry_run=dry_run,
                    profile_name=profile_name,
                    max_snapshots=max_snapshots,
                    base_dir=base_dir,
                )
                if json_mode:
                    _emit_json(res)
                elif not res.get("ok"):
                    print(
                        _write_error_text(res, "Apply failed"),
                        file=sys.stderr,
                    )
                elif dry_run:
                    print(
                        f"Dry-run OK for '{pack_obj.get('name', args.pack)}' "
                        f"(changes={res.get('diff', {}).get('total_changes', 0)})."
                    )
                else:
                    print(
                        f"Applied '{pack_obj.get('name', args.pack)}' "
                        f"(snapshot={res.get('snapshot_id')}, new_mtime={res.get('new_mtime')}). "
                        f"{res.get('active_session_notice', '')}"
                    )
                if not res.get("ok"):
                    raise SystemExit(1)
                return

            if cmd == "rollback":
                if getattr(args, "list", False):
                    snaps = storage.list_snapshots(profile=profile_name, base_dir=base_dir)
                    if json_mode:
                        _emit_json({"ok": True, "snapshots": snaps})
                    elif not snaps:
                        print("No rollback snapshots found.")
                    else:
                        for s in snaps:
                            print(
                                f"{s['snapshot_id']}\t{s.get('created_at', '')}\t"
                                f"profile={s.get('profile', 'default')}\t"
                                f"{s.get('label', '')}"
                            )
                    return

                _require_confirmation(
                    f"Roll back profile '{profile_name}'?",
                    yes=bool(args.yes),
                    json_mode=json_mode,
                )
                snap_id = str(getattr(args, "snapshot_id", "") or "").strip()
                if not snap_id:
                    snaps = storage.list_snapshots(profile=profile_name, base_dir=base_dir)
                    if not snaps:
                        raise FileNotFoundError("No rollback snapshots available.")
                    snap_id = str(snaps[0]["snapshot_id"])
                res = writer.rollback_from_snapshot(snap_id, profile_name=profile_name, base_dir=base_dir)
                if json_mode:
                    _emit_json(res)
                elif res.get("ok"):
                    print(
                        f"Rolled back to snapshot '{snap_id}' "
                        f"(new_mtime={res.get('new_mtime')})."
                    )
                else:
                    print(
                        _write_error_text(res, "Rollback failed"),
                        file=sys.stderr,
                    )
                if not res.get("ok"):
                    raise SystemExit(1)
                return

            print(
                "Usage: hermes fleet-model-matrix {pack|diff|apply|rollback} ...",
                file=sys.stderr,
            )
            raise SystemExit(2)
        except SystemExit:
            raise
        except Exception as exc:
            if json_mode:
                _emit_json({"ok": False, "code": "cli_error", "detail": str(exc)})
            else:
                print(f"Error: {exc}", file=sys.stderr)
            raise SystemExit(1) from exc

    ctx.register_cli_command(
        "fleet-model-matrix",
        "Manage, diff, push, and roll back Auxiliary, Delegation model_map, and MoA packs.",
        _setup_cli,
        _handle_cli,
    )

    # ------------------------------------------------------------------
    # 4. In-Session Slash Command (/fleet-model-matrix)
    # ------------------------------------------------------------------
    def _handle_slash(
        args: str = "", *, session_id: str | None = None, **kwargs: Any
    ) -> str:
        del session_id, kwargs
        base_dir = _resolve_base_dir(ctx)
        profile_name = _get_profile_name(ctx)
        max_snapshots = _get_max_snapshots(ctx)

        raw = str(args or "").strip()
        try:
            tokens = shlex.split(raw) if raw else []
        except ValueError:
            tokens = raw.split() if raw else []

        if not tokens:
            ask_fn = getattr(ctx, "ask_choice", None)
            chosen: str | None = None
            if callable(ask_fn):
                try:
                    chosen = ask_fn(
                        "Fleet Model Matrix — select an action:",
                        ["status", "presets", "rollback"],
                    )
                except Exception:
                    chosen = None
            if not chosen:
                tokens = ["status"]
            else:
                tokens = [str(chosen).strip().lower()]

        sub = tokens[0].lower()

        if sub == "status":
            try:
                state = writer.inspect_profile_state()
                return _format_status_text(state, profile_name)
            except Exception as exc:
                return f"Unable to inspect profile state: {exc}"

        if sub == "presets":
            packs = storage.list_packs(base_dir=base_dir)
            lines = ["Saved Model Matrix Packs:"]
            if not packs:
                lines.append("  (none)")
            else:
                for p in packs:
                    c = p.get("counts", {})
                    lines.append(
                        f"  - {p['name']}: {p.get('title', '')} "
                        f"(aux={c.get('aux_slots', 0)}, routes={c.get('delegation_routes', 0)}, "
                        f"moa={c.get('moa_presets', 0)})"
                    )
            return "\n".join(lines)

        if sub == "use":
            if len(tokens) < 2 or not tokens[1].strip():
                return "Usage: /fleet-model-matrix use <pack>"
            pack_name = tokens[1].strip()
            try:
                pack_obj = storage.get_pack(pack_name, base_dir=base_dir)
                preview = writer.preview_pack_application(pack_obj)
                refusal = _confirm_chat_change(ctx, profile_name, "Apply", f"pack {pack_name!r}", preview)
                if refusal:
                    return refusal
                res = writer.apply_pack_atomic(
                    pack_obj,
                    expected_mtime=preview["mtime"],
                    profile_name=profile_name,
                    max_snapshots=max_snapshots,
                    base_dir=base_dir,
                )
            except Exception as exc:
                return f"Failed to apply pack '{pack_name}': {exc}"
            if not res.get("ok"):
                return _write_error_text(res, f"Failed to apply pack '{pack_name}'", chat=True)
            return (
                f"Applied pack '{pack_name}' (snapshot={res.get('snapshot_id')}, "
                f"new_mtime={res.get('new_mtime')}). {res.get('active_session_notice', '')}"
            )

        if sub == "rollback":
            snap_id = tokens[1].strip() if len(tokens) >= 2 else ""
            try:
                if not snap_id:
                    snaps = storage.list_snapshots(profile=profile_name, base_dir=base_dir)
                    if not snaps:
                        return "No rollback snapshots available."
                    snap_id = str(snaps[0]["snapshot_id"])
                preview = writer.rollback_from_snapshot(
                    snap_id, profile_name=profile_name, base_dir=base_dir, dry_run=True
                )
                refusal = _confirm_chat_change(ctx, profile_name, "Restore", f"backup {snap_id!r}", preview)
                if refusal:
                    return refusal
                res = writer.rollback_from_snapshot(
                    snap_id, profile_name=profile_name, base_dir=base_dir,
                    expected_mtime=preview["mtime"], expected_snapshot=preview["snapshot"],
                )
            except Exception as exc:
                return f"Rollback failed: {exc}"
            if not res.get("ok"):
                return _write_error_text(res, "Rollback failed", chat=True)
            return f"Rolled back to snapshot '{snap_id}' (new_mtime={res.get('new_mtime')})."

        return (
            "Usage: /fleet-model-matrix "
            "[status | presets | use <pack> | rollback [snapshot_id]]"
        )

    ctx.register_command(
        "fleet-model-matrix",
        _handle_slash,
        description=(
            "Inspect, switch, or roll back Fleet Model Matrix packs "
            "(status | presets | use <pack> | rollback [snapshot_id])."
        ),
        args_hint="[status | presets | use <pack> | rollback [snapshot_id]]",
    )
