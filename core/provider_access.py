"""Copy missing local provider access between profiles on the same machine.

Only the destination profile revises its own settings or credentials. The
transport carries provider ids and revisions — never API keys, vault paths,
login records or key names.

Supported stock-Hermes mechanisms (explicit user opt-in only):
- ``vault``: link an existing 1Password ``op://`` reference when both profiles
  share the same explicitly configured 1Password account.
- ``env``: copy a bundled provider's dedicated API key from the source
  profile into the destination via Hermes's public credential writer.
- ``inherit``: re-enable ``auth.inherit_default_logins`` on a bare isolated
  profile when the missing OAuth provider is already signed in on ``default``.
"""
from __future__ import annotations

import re
from pathlib import Path

from . import writer


class Unavailable(ValueError):
    pass


_ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
_REFERENCE = re.compile(r"op://[a-zA-Z0-9 _.-]+/[a-zA-Z0-9 _.-]+/(?:[a-zA-Z0-9 _.-]+/)?[a-zA-Z0-9 _.-]+")
_OVERRIDE = {"base_url", "api_mode", "api", "transport", "api_key", "key_env", "api_key_env",
             "headers", "extra_headers", "auth", "endpoint", "api_base", "url"}
_ROUTES = ("model", "auxiliary", "delegation", "fallback_providers", "moa")
_PLACEHOLDER = re.compile(r"^(?:sk-?\.{2,}|your[-_]?.*key|changeme|placeholder|example|dummy|test[-_]?key|none|null|redacted)$", re.I)


def _require(condition):
    if not condition:
        raise Unavailable()


def _vault(cfg):
    op = cfg.get("secrets", {}).get("onepassword", {})
    _require(op.get("enabled") is True and isinstance(op.get("account"), str) and op["account"].strip())
    _require(isinstance(op.get("env", {}), dict))
    return op


def _check_routes(node, names, key):
    found = False
    if isinstance(node, dict):
        if isinstance(node.get("provider"), str) and node["provider"] in names:
            _require(not any(node.get(field) for field in _OVERRIDE))
            found = bool(node.get("model") or node.get("default"))
        for value in node.values():
            found = _check_routes(value, names, key) or found
    elif isinstance(node, list):
        for value in node:
            found = _check_routes(value, names, key) or found
    elif isinstance(node, str) and key:
        _require(key not in node)
    return found


def _validate_api_provider(pid, registry):
    matches = [p for p in registry if p.name == pid]
    _require(len(matches) == 1)
    provider = matches[0]
    _require(provider.auth_type == "api_key" and provider.env_vars)
    key = provider.env_vars[0]
    _require(re.fullmatch(r"[A-Z][A-Z0-9_]*_API_KEY", key))
    _require(not any(key in row.env_vars and row.name != pid for row in registry))
    return provider, key


def _validate_route_safety(source, target, names, key, *, link=False):
    for cfg in (source, target):
        _require(not names.intersection(cfg.get("providers", {})))
        _require(not any(row.get("name") in names for row in cfg.get("custom_providers", [])))
        _check_routes({k: v for k, v in cfg.items() if k != "secrets"}, names, key)
        if cfg is source or link:
            _require(any(_check_routes(cfg.get(k), names, key) for k in _ROUTES))


def reference_patch(source, target, providers, registry, *, configured=(), present=(), link=False):
    """Only already shared 1Password access, bound to an exact bundled API provider."""
    src, dst = _vault(source), _vault(target)
    _require(src["account"] == dst["account"])
    patch = {}
    for pid in providers:
        provider, key = _validate_api_provider(pid, registry)
        names = {pid, *provider.aliases}
        _require(not names.intersection(configured))
        _require(not set(provider.env_vars).intersection(present))
        _require(not set(provider.env_vars).intersection(dst.get("env", {})))
        if provider.base_url_env_var:
            _require(provider.base_url_env_var not in present)
            _require(all(provider.base_url_env_var not in op.get("env", {}) for op in (src, dst)))
        ref = src.get("env", {}).get(key)
        _require(isinstance(ref, str) and len(ref) <= 512 and _REFERENCE.fullmatch(ref))
        _require(all(part.strip() not in ("", ".", "..") for part in ref[5:].split("/")))
        _validate_route_safety(source, target, names, key, link=link)
        patch[f"secrets.onepassword.env.{key}"] = ref
    return patch


def _read_profile_env(home_dir):
    from hermes_cli import config
    from hermes_constants import reset_hermes_home_override, set_hermes_home_override

    token = set_hermes_home_override(home_dir)
    try:
        env_path = config.get_env_path()
        if not env_path.exists():
            return {}
        _require(not env_path.is_symlink() and env_path.is_file() and env_path.stat().st_nlink == 1)
        return dict(config.load_env())
    finally:
        reset_hermes_home_override(token)


def _resolve_env_copies(src_home, source, target, providers, registry, *, configured=(), present=(), link=False):
    """Resolve dedicated bundled API keys from the source profile using public config APIs."""
    from hermes_cli import config

    src_env = _read_profile_env(src_home)
    dst_env = config.load_env()
    copies = {}
    for pid in providers:
        provider, key = _validate_api_provider(pid, registry)
        names = {pid, *provider.aliases}
        _require(not names.intersection(configured))
        _require(not set(provider.env_vars).intersection(present))
        _require(not any(dst_env.get(k) for k in provider.env_vars))
        _require(not any(config.get_env_value_prefer_dotenv(k) for k in provider.env_vars))
        config.require_env_writable(key, "set")
        if provider.base_url_env_var:
            _require(provider.base_url_env_var not in present)
            _require(not src_env.get(provider.base_url_env_var))
            _require(not dst_env.get(provider.base_url_env_var))
        value = src_env.get(key)
        _require(isinstance(value, str) and len(value) >= 8 and "$" not in value
                 and not value.startswith("op://") and not any(c.isspace() for c in value)
                 and not _PLACEHOLDER.match(value))
        _validate_route_safety(source, target, names, key, link=link)
        copies[key] = value
    return copies


def _can_enable_default_inheritance(ctx, source, target, providers, registry, *, link=False):
    """Allow re-enabling default login inheritance on a bare isolated profile."""
    from hermes_constants import (
        get_default_hermes_root,
        reset_hermes_home_override,
        set_hermes_home_override,
    )

    _require(isinstance(target.get("auth"), dict) and target["auth"].get("inherit_default_logins") is False)
    token = set_hermes_home_override(get_default_hermes_root())
    try:
        root_configured = {row.id for row in ctx.models.providers()}
    finally:
        reset_hermes_home_override(token)
    for pid in providers:
        matches = [p for p in registry if p.name == pid]
        _require(len(matches) == 1)
        provider = matches[0]
        _require(provider.auth_type != "api_key")
        names = {pid, *provider.aliases}
        _require(bool(names.intersection(root_configured)))
        _validate_route_safety(source, target, names, "", link=link)
    return {"auth.inherit_default_logins": True}


def _profiles(ctx, source, target):
    from hermes_constants import get_default_hermes_root, get_hermes_home, named_profile_is_live

    profiles, active = ctx.sdk_profiles()
    _require(active == target and source != target and {source, target}.issubset(profiles))
    root = Path(get_default_hermes_root())

    def home(name):
        _require(isinstance(name, str) and _ID.fullmatch(name))
        if name == "default":
            return root
        p = root / "profiles" / name
        _require(not (root / "profiles").is_symlink() and not p.is_symlink() and named_profile_is_live(p))
        _require(p.resolve().parent == root.resolve() / "profiles")
        return p

    src, dst = home(source), home(target)
    _require(dst.resolve() == Path(get_hermes_home()).resolve() and not src.samefile(dst))
    for folder in (src, dst):
        path = folder / "config.yaml"
        _require(not path.is_symlink() and path.is_file() and path.stat().st_nlink == 1)
    return src, dst


def provider_access(ctx, params):
    """Preview or apply same-machine provider access without exposing secrets."""
    try:
        from agent.secret_scope import get_secret
        from hermes_cli import config
        from providers import bundled_profiles

        params = dict(params)
        mechanism = params.pop("mechanism", None)
        _require(set(params) == {"action", "source", "profile", "source_mtime", "expected_mtime", "providers"})
        source, target, action = params["source"], params["profile"], params["action"]
        pids = params["providers"]
        _require(action in ("preview", "link") and type(pids) is list and 0 < len(pids) <= 32)
        _require(all(isinstance(p, str) and _ID.fullmatch(p) for p in pids) and len(set(pids)) == len(pids))
        _require(config.supports_file_tooling() and not config.is_managed())
        src, dst = _profiles(ctx, source, target)
        stores = [config.ConfigStore.for_home(src), config.ConfigStore.active()]
        versions = [s.cas_version() for s in stores]
        for expected, version in zip((params["source_mtime"], params["expected_mtime"]), versions):
            _require(type(expected) in (float, int) and expected > 0 and writer._version_token(version) == expected)
        registry = tuple(bundled_profiles())
        before = stores[0].read("raw", on_error="raise", backup=False)
        current = stores[1].read("raw", on_error="raise", backup=False)

        matched_rows = [row for row in registry if row.name in pids]
        _require(len(matched_rows) == len(pids))
        all_oauth = all(row.auth_type != "api_key" for row in matched_rows)
        all_api_key = all(row.auth_type == "api_key" for row in matched_rows)
        _require(all_oauth or all_api_key)

        if all_oauth:
            chosen = "inherit"
            _require(mechanism == (None if action == "preview" else chosen))
            changes = _can_enable_default_inheritance(ctx, before, current, pids, registry, link=action == "link")
            _require(not writer.check_write_guards(["auth", "auth.inherit_default_logins"]))
            _require([s.cas_version() for s in stores] == versions)
            if action == "link":
                _require(_profiles(ctx, source, target) == (src, dst))
                stores[1].patch_keys(set_keys=changes, expected_version=versions[1])
                after = stores[1].read("raw", on_error="raise", backup=False)
                _require(isinstance(after.get("auth"), dict) and after["auth"].get("inherit_default_logins") is True)
            return {"ok": True, "profile": target, "source": source, "providers": pids,
                    "mechanism": chosen, "action": action, "mtime": writer.get_config_mtime_token()}

        mapped = before.get("secrets", {}).get("onepassword", {}).get("env", {})
        vault = isinstance(mapped, dict) and any(key in mapped for row in matched_rows for key in row.env_vars)
        chosen = "vault" if vault else "env"
        _require(mechanism == (None if action == "preview" else chosen))

        env = {k for row in matched_rows for k in (*row.env_vars, row.base_url_env_var) if k}
        present = {k for k in env if get_secret(k)}
        configured = {row.id for row in ctx.models.providers()}

        if chosen == "vault":
            _vault(before)
            _vault(current)
            changes = reference_patch(before, current, pids, registry, configured=configured,
                                      present=present, link=action == "link")
            _require(not writer.check_write_guards(["secrets", "secrets.onepassword", "secrets.onepassword.env", *changes]))
            _require([s.cas_version() for s in stores] == versions)
            if action == "link":
                _require(_profiles(ctx, source, target) == (src, dst))
                stores[1].patch_keys(set_keys=changes, expected_version=versions[1])
                after = _vault(stores[1].read("raw", on_error="raise", backup=False))
                _require(all(after["env"].get(k.split(".")[-1]) == v for k, v in changes.items()))
            return {"ok": True, "profile": target, "source": source, "providers": pids,
                    "mechanism": "vault", "action": action, "mtime": writer.get_config_mtime_token()}

        copies = _resolve_env_copies(src, before, current, pids, registry,
                                     configured=configured, present=present, link=action == "link")
        _require([s.cas_version() for s in stores] == versions)
        if action == "link":
            _require(_profiles(ctx, source, target) == (src, dst))
            for key, value in copies.items():
                result = config.save_env_value_secure(key, value)
                _require(isinstance(result, dict) and result.get("success") is True)
        return {"ok": True, "profile": target, "source": source, "providers": pids,
                "mechanism": "env", "action": action, "mtime": writer.get_config_mtime_token()}
    except Exception:
        # Profile paths, operator account names, keys and references are private.
        return {"ok": False, "code": "access_unavailable"}
