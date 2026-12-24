"""Offline, provider-only ownership checks through the registered ping RPC."""

import sys
import unittest
from pathlib import Path
from threading import Lock, RLock
from types import SimpleNamespace
from unittest.mock import Mock, patch

try:
    from tests.test_plugin_wiring import FakePluginContext, _load_plugin_module
except ImportError:
    from test_plugin_wiring import FakePluginContext, _load_plugin_module


ALPHA = {"name": "alpha", "key": "model-providers/alpha", "providers": ["alpha-fast", "alpha-v2", "alpha-v1"]}
BETA = {"name": "beta-plugin", "key": "beta-plugin", "providers": ["beta"]}
UNVERIFIED = {"ok": False, "code": "live_requirements_unverified"}
MISMATCH = {"ok": False, "code": "profile_mismatch"}


class TestProviderRequirements(unittest.TestCase):
    def setUp(self):
        self.home = Path("/example/profiles/sample")
        self.ctx = FakePluginContext(self.home / "data", profile_name="sample")
        self.ctx.has_plugin = Mock(return_value=True)
        self.rows = []
        self.manager = self.ctx._manager = SimpleNamespace(
            home_path=self.home, scope_key=str(self.home), _plugins={}, _discovery_lock=RLock(),
            _discovered=True, _sweep_finished=True, list_plugins=Mock(return_value=self.rows))
        self.layer = SimpleNamespace(registry={}, aliases={}, owner={}, publications={}, packages={},
                                     trees={}, errors={}, incomplete={})
        for spec, base, names, aliases in [
            (ALPHA, "module-a", ["alpha-v1", "alpha-v2"], {"alpha-fast": "alpha-v2"}),
            (BETA, "module-b", ["beta"], {}),
        ]:
            key = spec["key"]
            package = self.home / "plugins" / key
            manifest = SimpleNamespace(name=spec["name"], key=key, kind="model-provider", source="user", path=str(package))
            self.manager._plugins[key] = SimpleNamespace(manifest=manifest, enabled=True, error=None,
                                                         load_failed=False, deferred=False, missing_dependencies=None)
            self.rows.append(dict(name=spec["name"], key=key, kind="model-provider", source="user",
                                  enabled=True, commands=0, error=None, description="not evidence"))
            profiles = {name: object() for name in names}
            self.layer.registry.update(profiles)
            self.layer.aliases.update(aliases)
            self.layer.owner.update(dict.fromkeys(names, base))
            self.layer.packages[base] = package
            self.layer.trees[base] = ("snapshot", base)
            self.layer.publications[base] = SimpleNamespace(registry=profiles, aliases=aliases, errors={})

        self.forbidden = Mock(side_effect=AssertionError("provider lookup or discovery"))
        self.registry = SimpleNamespace(
            _HOME_LAYERS={str(self.home): self.layer}, _HOME_LAYERS_LOCK=Lock(), _ALIASES={}, _REGISTRY={},
            _discovered=True, _discovering=False, _SCANNING_HOME=SimpleNamespace(depth=0), _REGISTRY_GENERATION=1,
            _home_layer=self.forbidden, _bound_home_layer=self.forbidden, _discover_providers=self.forbidden,
            get_provider_profile=self.forbidden, provider_source=self.forbidden, plugin_load_error=self.forbidden,
            bound_profile_resolver=self.forbidden, refresh_bound_home=self.forbidden)
        self.plugin = _load_plugin_module()
        self.scope = SimpleNamespace(get_hermes_home=lambda: self.home, get_config_path=self.forbidden)
        self.ordinary = Mock(return_value=False)
        for binding in [patch.object(self.plugin, "_hermes_config", self.scope),
                        patch.object(self.plugin.writer, "_is_advanced_delegation_active", self.ordinary),
                        patch.dict(sys.modules, providers=self.registry)]:
            binding.start()
            self.addCleanup(binding.stop)
        self.addCleanup(self.forbidden.assert_not_called)
        self.plugin.register(self.ctx)
        self.ping = self.ctx.rpcs["ping"]

    def proof(self, rows):
        return self.ping({"profile": "sample", "live_requirements": rows})

    def test_ordinary_ping_unchanged_without_runtime_ownership_checks(self):
        with patch.dict(sys.modules, providers=None):
            reply = self.ping({}, session_id="test")
            self.assertEqual(reply, self.ping({"profile": "sample"}))
            self.assertEqual(reply["version"], self.plugin.PLUGIN_VERSION)
            self.assertEqual(reply["profile"], "sample")
            self.assertTrue(reply["ok"] and reply["isolation_ready"])
            self.assertFalse(reply["advanced_delegation_active"])
            self.assertNotIn("live_requirements", reply)
            self.assertEqual(self.ping({"profile": "other"})["code"], "profile_mismatch")
        self.manager.list_plugins.assert_not_called()
        self.ctx.has_plugin.assert_not_called()

    def test_flat_and_nested_packages_alias_order_and_only_requested_evidence(self):
        for rows in [[BETA], [dict(ALPHA, providers=["alpha-fast"])], [BETA, ALPHA]]:
            with self.subTest(rows=rows):
                self.assertEqual(self.proof(rows), {
                    "ok": True, "profile": "sample", "plugin": "fleet-model-matrix",
                    "live_requirements": [dict(spec, enabled=True, error="", commands=0) for spec in rows]})
        self.ordinary.assert_not_called()
        del self.layer.registry["alpha-v1"]
        self.assertEqual(self.proof([BETA, ALPHA]), UNVERIFIED)

    def test_exact_profile_and_home_required_before_manager_read(self):
        self.assertEqual(self.ping({"live_requirements": [BETA]}), MISMATCH)
        for profile in [None, 1, "", "other", " sample "]:
            self.assertEqual(self.ping({"profile": profile, "live_requirements": [BETA]}), MISMATCH)
        with patch.object(self.scope, "get_hermes_home", return_value=Path("/elsewhere/profiles/sample")):
            self.assertEqual(self.proof([BETA]), MISMATCH)
        with patch.object(self.ctx, "profile_name", "default"):
            self.assertEqual(self.ping({"profile": "default", "live_requirements": [BETA]}), MISMATCH)
        self.manager.list_plugins.assert_not_called()
        self.ctx.has_plugin.assert_not_called()

    def test_only_bounded_unique_provider_requests_are_accepted(self):
        bad_rows = [None, [], "all", [None], [{}], [{"name": "beta-plugin", "key": "beta-plugin"}],
                    [dict(ALPHA, extra=True)], [dict(BETA, key="")], [dict(BETA, name=" beta-plugin")],
                    [ALPHA, ALPHA], [ALPHA, dict(BETA, providers=["alpha-fast"])],
                    [dict(name=str(i), key=str(i), providers=[str(i)]) for i in range(65)]]
        for ids in [None, [], "beta", [True], [1], [""], [" "], ["beta "], ["a\nb"], ["a/b"], ["a\\b"],
                    ["beta", "beta"], ["a" * 129], [str(i) for i in range(65)]]:
            bad_rows.append([dict(BETA, providers=ids)])
        for rows in bad_rows:
            self.assertEqual(self.proof(rows), UNVERIFIED, rows)
        self.manager.list_plugins.assert_not_called()
        self.ordinary.assert_not_called()

    def test_placeholder_or_ambiguous_or_non_provider_row_is_insufficient(self):
        row = self.rows[0]
        for override in [dict(name="other"), dict(key="alpha"), dict(kind="standalone"), dict(kind="backend"),
                         dict(enabled=1), dict(enabled=False), dict(commands=False), dict(commands=1),
                         dict(loaded=False), dict(restart_required=True), dict(load_failed=True), dict(deferred=True),
                         dict(status="disabled"), dict(error="internal details")]:
            with patch.dict(row, override):
                self.assertEqual(self.proof([ALPHA]), UNVERIFIED, override)
        self.rows.append(dict(row, key="conflicting"))
        self.assertEqual(self.proof([ALPHA]), UNVERIFIED)
        self.rows.pop()
        self.ctx.has_plugin.return_value = False
        self.assertEqual(self.proof([ALPHA]), UNVERIFIED)
        self.ctx.has_plugin.return_value = True
        self.manager.list_plugins.side_effect = RuntimeError("internal details")
        self.assertEqual(self.proof([ALPHA]), UNVERIFIED)

    def test_wrong_home_missing_registry_discovery_and_contention_fail_closed(self):
        foreign = "/elsewhere/profiles/sample"
        for module in [None, SimpleNamespace()]:
            with patch.dict(sys.modules, providers=module):
                self.assertEqual(self.proof([BETA]), UNVERIFIED)
        for obj, field, value in [(self.manager, "scope_key", foreign), (self.manager, "_sweep_finished", False),
                                  (self.registry, "_HOME_LAYERS", {foreign: self.layer}),
                                  (self.registry, "_discovered", False), (self.registry, "_discovering", True),
                                  (self.registry._SCANNING_HOME, "depth", 1)]:
            with patch.object(obj, field, value):
                self.assertEqual(self.proof([BETA]), UNVERIFIED, field)
        with self.registry._HOME_LAYERS_LOCK:
            self.assertEqual(self.proof([BETA]), UNVERIFIED)
        self.assertTrue(self.proof([BETA])["ok"])

    def test_exact_manager_manifest_and_package_must_agree(self):
        loaded = self.manager._plugins[BETA["key"]]
        for obj, field, value in [(loaded, "enabled", False), (loaded, "error", "internal details"),
                                  (loaded, "deferred", True), (loaded, "load_failed", True),
                                  (loaded, "missing_dependencies", ("dependency",)),
                                  (loaded.manifest, "source", "project"), (loaded.manifest, "name", "other"),
                                  (loaded.manifest, "kind", "standalone"), (loaded.manifest, "key", "other"),
                                  (loaded.manifest, "path", "relative")]:
            with patch.object(obj, field, value):
                self.assertEqual(self.proof([BETA]), UNVERIFIED, field)
        foreign = Path("/elsewhere/profiles/sample/plugins/beta-plugin")
        with patch.object(loaded.manifest, "path", str(foreign)), patch.dict(self.layer.packages, {"module-b": foreign}):
            self.assertEqual(self.proof([BETA]), UNVERIFIED)
        with patch.dict(self.manager._plugins, clear=True):
            self.assertEqual(self.proof([BETA]), UNVERIFIED)

    def test_alias_shadowing_incomplete_updates_and_stale_publications_are_rejected(self):
        layer = self.layer
        publication = layer.publications["module-a"]
        for mapping, change in [(layer.aliases, {"alpha-fast": "beta"}), (publication.aliases, {"alpha-fast": "alpha-v1"}),
                                (layer.owner, {"alpha-v1": "module-b"}), (layer.registry, {"alpha-v2": object()}),
                                (layer.packages, {"module-a": self.home / "plugins/alpha"}),
                                (layer.incomplete, {"module-a": layer.packages["module-a"]}),
                                (layer.errors, {"alpha": "failed reload"}), (publication.errors, {"alpha": "refused"})]:
            with patch.dict(mapping, change):
                self.assertEqual(self.proof([BETA, ALPHA]), UNVERIFIED)
        for mapping in [layer.owner, layer.packages, layer.trees, layer.publications, publication.registry]:
            with patch.dict(mapping, clear=True):
                self.assertEqual(self.proof([ALPHA]), UNVERIFIED)
        with patch.dict(self.registry._ALIASES, layer.aliases), patch.dict(layer.aliases, clear=True):
            self.assertEqual(self.proof([ALPHA]), UNVERIFIED)
        with patch.dict(self.registry._REGISTRY, layer.registry), patch.dict(layer.registry, clear=True):
            self.assertEqual(self.proof([BETA]), UNVERIFIED)
        for ids in [["Beta"], ["beta", "unknown"], ["alpha-fast"]]:
            self.assertEqual(self.proof([dict(BETA, providers=ids)]), UNVERIFIED)
