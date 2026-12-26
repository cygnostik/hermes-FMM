"""Offline recovery, raw fallback intent and sparse delegation merge contracts."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core import storage, writer
from core.diff_engine import compute_section_patch
from core.schema import SCOPE_KEYS, validate_pack
from tests.test_atomic_writer import FakeHermesConfigModule


A = "https://a.invalid/v1"
B = "https://b.invalid/v1"
MODEL = {"provider": "custom:lab", "default": "m"}
ROW = {"provider": "custom:lab", "model": "m"}


def pack(**sections):
    return {"name": "recovery", "scope": {s: s in sections for s in SCOPE_KEYS}, **sections}


class RouteRecovery(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cfg = FakeHermesConfigModule(Path(tmp.name))
        self.data = Path(tmp.name) / "data"
        patcher = mock.patch.object(writer, "_hermes_config", self.cfg)
        patcher.start()
        self.addCleanup(patcher.stop)

    def apply(self, incoming, **overrides):
        preview = writer.preview_pack_application(incoming, **overrides)
        self.assertTrue(preview["ok"], preview)
        result = writer.apply_pack_atomic(incoming, expected_mtime=preview["mtime"],
                                          base_dir=self.data, **overrides)
        self.assertTrue(result.get("verified"), result)
        self.assertEqual(result["verified_diff"], preview["diff"])
        return result["snapshot_id"]

    def test_rollback_checks_new_credentials_even_outside_snapshot(self):
        for section, consumer in (("model", {**MODEL, "api_key": "local-fixture"}),
                                  ("auxiliary", {"vision": {"fallback_chain": [{**ROW, "api_key": "local-fixture"}]}})):
            with self.subTest(section=section):
                self.cfg._persist(self.cfg.config_path, {"model": MODEL, "providers": {"lab": {"api": A}}})
                snap = self.apply(pack(providers={"lab": {"api": B}}))
                self.assertEqual(storage.get_snapshot(snap, self.data)["touched_sections"], ["providers"])
                current = self.cfg.read_user_config_raw()
                self.assertEqual(current["providers"]["lab"]["api"], B)
                current[section] = consumer
                self.cfg._persist(self.cfg.config_path, current)
                before = self.cfg.config_path.read_bytes()
                self.cfg.write_calls.clear()
                result = writer.rollback_from_snapshot(snap, expected_mtime=writer.get_config_mtime_token(),
                                                       base_dir=self.data)
                self.assertEqual(result.get("code"), "routing_credential_conflict", result)
                self.assertTrue(result["issues"][0]["path"].startswith(section))
                self.assertNotIn("local-fixture", str(result))
                self.assertEqual(self.cfg.write_calls, [])
                self.assertEqual(self.cfg.config_path.read_bytes(), before)

    def test_rollback_rechecks_legacy_backend_before_replace_at_same_revision(self):
        self.cfg._persist(self.cfg.config_path, {"model": MODEL, "providers": {"lab": {"api": A}}})
        snap = self.apply(pack(providers={"lab": {"api": B}}))
        self.cfg.write_calls.clear()
        self.cfg.backend.override_version = ("unchanged", 1)
        current = self.cfg.read_user_config_raw()
        current["model"]["api_key"] = "local-fixture"

        def read_then_edit(path):
            stale = self.cfg.read_user_config_raw(path)
            self.cfg._persist(path, current)
            return stale

        with mock.patch.object(self.cfg, "require_readable_config_before_write", side_effect=read_then_edit):
            result = writer.rollback_from_snapshot(snap, base_dir=self.data)
        self.assertFalse(result["ok"], result)
        self.assertNotIn("local-fixture", str(result))
        self.assertEqual(self.cfg.write_calls, [])
        self.assertEqual(self.cfg.read_user_config_raw(), current)

    def test_full_route_recovery_restores_absence_not_an_empty_pack(self):
        before = {"model": MODEL, "providers": {"lab": {"api": A}}}
        self.cfg._persist(self.cfg.config_path, before)
        snap = self.apply(pack(model={**MODEL, "default": "other"}, providers={"lab": {"api": B}},
                               fallback_providers=[ROW]))
        result = writer.rollback_from_snapshot(snap, base_dir=self.data)
        self.assertTrue(result.get("verified"), result)
        self.assertEqual(self.cfg.read_user_config_raw(), before)

    def test_provider_rollback_leaves_a_locally_pinned_consumer_alone(self):
        self.cfg._persist(self.cfg.config_path, {"model": MODEL, "providers": {"lab": {"api": A}}})
        snap = self.apply(pack(providers={"lab": {"api": B}}))
        pinned = {**MODEL, "base_url": B, "api_key": "local-fixture"}
        self.cfg._persist(self.cfg.config_path, {"model": pinned, "providers": {"lab": {"api": B}}})
        result = writer.rollback_from_snapshot(snap, base_dir=self.data)
        self.assertTrue(result.get("verified"), result)
        self.assertEqual(self.cfg.read_user_config_raw(), {"model": pinned, "providers": {"lab": {"api": A}}})

    def test_bad_fallback_replace_cannot_overwrite_library_or_apply_auxiliary(self):
        before = {"fallback_providers": [ROW], "auxiliary": {"vision": {"timeout": 20}}}
        saved = storage.save_pack(pack(**before), base_dir=self.data)
        self.cfg._persist(self.cfg.config_path, before)
        original = self.cfg.config_path.read_bytes()
        for fields in ({}, {"fallback_providers": None}, {"fallback_providers": ROW},
                       {"fallback_providers": [None]}):
            incoming = pack(auxiliary={"vision": {"timeout": 45}}, **fields)
            incoming["scope"]["fallback_providers"] = True
            incoming["merge_mode"] = {"fallback_providers": "replace"}
            with self.subTest(fields=fields, stage="schema"):
                self.assertTrue(any(i.severity == "error" and i.path.startswith("fallback_providers")
                                    for i in validate_pack(incoming)))
            with self.subTest(fields=fields, stage="save"), self.assertRaisesRegex(ValueError, "fallback_providers"):
                storage.save_pack(incoming, base_dir=self.data)
            with self.subTest(fields=fields, stage="import"), self.assertRaisesRegex(ValueError, "fallback_providers"):
                storage.import_pack(json.dumps(incoming), overwrite=True, base_dir=self.data)
            with self.subTest(fields=fields, stage="diff"), self.assertRaisesRegex(ValueError, "fallback_providers"):
                compute_section_patch(before, incoming)
            with self.subTest(fields=fields, stage="writer"):
                self.assert_refused_before_normalization(incoming)
        self.assertEqual(storage.get_pack("recovery", self.data), saved)
        self.assertEqual(self.cfg.config_path.read_bytes(), original)

    def assert_refused_before_normalization(self, incoming, path="fallback_providers", **overrides):
        with mock.patch.object(writer, "normalize_pack", wraps=writer.normalize_pack) as normalize:
            for result in (writer.preview_pack_application(incoming, **overrides),
                           writer.apply_pack_atomic(incoming, dry_run=True, base_dir=self.data, **overrides),
                           writer.apply_pack_atomic(incoming, base_dir=self.data, **overrides)):
                self.assertFalse(result["ok"], result)
                self.assertTrue(any(i["path"].startswith(path) for i in result["issues"]), result)
            normalize.assert_not_called()
        self.assertEqual(self.cfg.write_calls, [])
        self.assertEqual(storage.list_snapshots(base_dir=self.data), [])

    def test_provider_replace_rejects_partial_or_implicit_clears_before_normalization(self):
        before = {"providers": {"lab": {"api": A}}, "auxiliary": {"vision": {"timeout": 20}}}
        self.cfg._persist(self.cfg.config_path, before)
        saved = storage.save_pack(pack(**before), base_dir=self.data)
        for fields in ({}, {"providers": None}, {"providers": []},
                       {"providers": {"lab": None, "other": {"api": B}}}):
            with self.subTest(fields=fields):
                incoming = pack(auxiliary={"vision": {"timeout": 45}}, **fields)
                incoming["scope"]["providers"] = True
                incoming["merge_mode"] = {"providers": "replace"}
                with self.assertRaisesRegex(ValueError, "providers"):
                    storage.import_pack(json.dumps(incoming), overwrite=True, base_dir=self.data)
                with self.assertRaisesRegex(ValueError, "providers"):
                    compute_section_patch(before, incoming)
                self.assert_refused_before_normalization(incoming, "providers")
        self.assertEqual(storage.get_pack("recovery", self.data), saved)
        self.assertEqual(self.cfg.read_user_config_raw(), before)
        snap = self.apply(pack(providers={}), merge_mode={"providers": "replace"})
        self.assertEqual(self.cfg.read_user_config_raw(), {**before, "providers": {}})
        self.assertTrue(writer.rollback_from_snapshot(snap, base_dir=self.data)["verified"])
        self.assertEqual(self.cfg.read_user_config_raw(), before)

    def test_invalid_scope_and_null_sections_cannot_clear_selected_settings(self):
        before = {"auxiliary": {"vision": {"timeout": 20}}, "delegation": {"fallback_providers": [ROW]}}
        self.cfg._persist(self.cfg.config_path, before)
        for section in ("auxiliary", "delegation", "moa", "model"):
            with self.subTest(section=section):
                self.assert_refused_before_normalization(pack(**{section: None}), section,
                                                         merge_mode={section: "replace"})
        for malformed in (ROW, [ROW, False]):
            self.assert_refused_before_normalization(pack(delegation={"fallback_providers": malformed}),
                                                     "delegation.fallback_providers")
        for flag in ("false", 0, None):
            incoming = pack(auxiliary={})
            incoming["scope"]["auxiliary"] = flag
            self.assert_refused_before_normalization(incoming, "scope.auxiliary", merge_mode={"auxiliary": "replace"})
        self.assertEqual(self.cfg.read_user_config_raw(), before)

    def test_newly_selected_model_and_provider_are_previewed_written_and_restorable(self):
        before = {"model": MODEL, "providers": {"lab": {"api": A}}}
        after = {"model": {**MODEL, "default": "new"}, "providers": {"lab": {"api": B}}}
        self.cfg._persist(self.cfg.config_path, before)
        incoming = {**pack(), **after}
        selected = pack(**after)["scope"]
        snapshot_id = self.apply(incoming, scope=selected)
        self.assertEqual(self.cfg.read_user_config_raw(), after)
        self.assertEqual(storage.get_snapshot(snapshot_id, self.data)["touched_sections"], ["model", "providers"])
        self.assertFalse(any(incoming["scope"].values()))
        self.assertTrue(writer.rollback_from_snapshot(snapshot_id, base_dir=self.data)["verified"])
        self.assertEqual(self.cfg.read_user_config_raw(), before)

    def test_no_selected_payload_does_not_create_unrestorable_backup(self):
        self.cfg._persist(self.cfg.config_path, {"model": MODEL})
        for result in (writer.preview_pack_application(pack()), writer.apply_pack_atomic(pack(), base_dir=self.data)):
            self.assertFalse(result["ok"], result)
            self.assertEqual(result["issues"][0]["code"], "empty_scope")
        self.assertEqual(self.cfg.write_calls, [])
        self.assertEqual(storage.list_snapshots(base_dir=self.data), [])

    def test_fallback_replace_uses_effective_scope_and_mode(self):
        self.cfg._persist(self.cfg.config_path, {"fallback_providers": [ROW]})
        incoming = pack(auxiliary={"vision": {"timeout": 45}})
        enabled = {**incoming["scope"], "fallback_providers": True}
        self.assert_refused_before_normalization(incoming, scope=enabled)
        incoming.update(scope=enabled, merge_mode={"fallback_providers": "patch"})
        self.assert_refused_before_normalization(incoming, merge_mode={"fallback_providers": "replace"})
        self.apply(incoming)  # An omitted patch is not a replacement.
        self.assertEqual(self.cfg.read_user_config_raw()["fallback_providers"], [ROW])
        incoming = pack(auxiliary={"vision": {"timeout": 60}})
        incoming["fallback_providers"] = []
        self.apply(incoming, scope=enabled)
        self.assertEqual(self.cfg.read_user_config_raw()["fallback_providers"], [])
        self.assertFalse(incoming["scope"]["fallback_providers"])

    def test_explicit_empty_fallback_replace_is_intentional_and_reversible(self):
        before = {"fallback_providers": [ROW]}
        self.cfg._persist(self.cfg.config_path, before)
        incoming = pack(auxiliary={"vision": {"timeout": 45}}, fallback_providers=[])
        saved = storage.import_pack(json.dumps(incoming), base_dir=self.data)
        snap = self.apply(saved)
        self.assertEqual(self.cfg.read_user_config_raw(), {"auxiliary": incoming["auxiliary"], "fallback_providers": []})
        self.assertTrue(writer.rollback_from_snapshot(snap, base_dir=self.data)["verified"])
        self.assertEqual(self.cfg.read_user_config_raw(), before)

    def test_same_model_provider_only_merge_preserves_named_presets_and_profiles(self):
        option = {"name": "worker", "description": "Worker", **ROW}
        other = {**option, "name": "second"}
        backends = {
            "model_map": {"default": "worker", "options": [option, other], "active_preset": "prod",
                          "presets": [{"name": name, "default": "worker", "options": [option]}
                                      for name in ("prod", "dev")]},
            "profile_routes": {"default": "alpha", "profiles": [{"name": "alpha"}, {"name": "beta"}]},
        }
        delegation = {**ROW, "backend": "model_map", "backends": backends}
        changed = {**ROW, "provider": "custom:other"}
        updated = {**option, **changed}
        changed_map = {**backends["model_map"], "options": [updated, other]}
        for delta, expected in ((changed, {**delegation, **changed}),
                                ({"backends": {"model_map": {"options": [updated]}}},
                                 {**delegation, "backends": {**backends, "model_map": changed_map}})):
            with self.subTest(fields=list(delta)):
                self.cfg._persist(self.cfg.config_path, {"delegation": delegation})
                incoming = pack(delegation=delta)
                incoming["merge_mode"] = {"delegation": "patch"}
                storage.save_pack(incoming, base_dir=self.data)
                snap = self.apply(storage.get_pack("recovery", self.data))
                self.assertEqual(self.cfg.read_user_config_raw(), {"delegation": expected})
                self.assertTrue(writer.rollback_from_snapshot(snap, base_dir=self.data)["verified"])
                self.assertEqual(self.cfg.read_user_config_raw(), {"delegation": delegation})
