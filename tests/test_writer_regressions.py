"""Regression coverage for backend-aware writes and rollback retention."""

from __future__ import annotations

import copy
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core import storage, writer
from tests.test_atomic_writer import FakeHermesConfigModule


class RemoteConfig(FakeHermesConfigModule):
    """Serve a user layer without creating a local config.yaml."""

    def __init__(self, config_home: Path) -> None:
        super().__init__(config_home)
        self.file_tooling = False
        self.document = {
            "agent": {"max_turns": 10},
            "model": {"default": "old", "provider": "openrouter"},
        }
        self.backend.override_version = ("etag", 1)

    def read_user_config_raw(self, path: Path | None = None) -> dict:
        return copy.deepcopy(self.document)

    def _persist(self, path: Path, data: dict) -> None:
        self.document = copy.deepcopy(data)
        self.backend.override_version = ("etag", self.backend.override_version[1] + 1)


class TestWriterRegressions(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.data_dir = self.root / "data"
        self.pack = {
            "version": 1,
            "name": "model-test",
            "scope": {"auxiliary": False, "delegation": False, "moa": False, "model": True},
            "model": {"default": "new", "provider": "openrouter"},
        }
        patcher = mock.patch.object(writer, "_hermes_broadcast_event", None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_rollback_rejects_a_different_profile_even_in_shared_storage(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        with mock.patch.object(writer, "_hermes_config", cfg):
            applied = writer.apply_pack_atomic(self.pack, profile_name="alpha", base_dir=self.data_dir)
            self.assertTrue(applied["ok"], applied)
            result = writer.rollback_from_snapshot(
                applied["snapshot_id"], profile_name="beta", base_dir=self.data_dir
            )
            self.assertEqual(result["code"], "profile_mismatch")
            self.assertEqual(cfg.document["model"]["default"], "new")

    def test_delegation_registry_uses_availability_on_backend_records(self) -> None:
        from types import SimpleNamespace

        unavailable = SimpleNamespace(name="model_map", available=False)
        active = SimpleNamespace(name="profile_routes", available=True)
        with mock.patch.object(writer, "_hermes_list_backends", return_value=[unavailable]):
            self.assertFalse(writer._is_advanced_delegation_active())
        with mock.patch.object(writer, "_hermes_list_backends", return_value=[unavailable, active]):
            self.assertTrue(writer._is_advanced_delegation_active())
        with mock.patch.object(writer, "_hermes_list_backends", return_value=["model_map"]):
            self.assertTrue(writer._is_advanced_delegation_active())

    def test_remote_apply_and_rollback_use_backend_document(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        before = cfg.read_user_config_raw()
        with mock.patch.object(writer, "_hermes_config", cfg):
            apply = writer.apply_pack_atomic(
                self.pack, merge_mode={"model": "replace"}, base_dir=self.data_dir
            )
            self.assertTrue(apply["ok"], apply)
            self.assertEqual(cfg.document["agent"], before["agent"])
            self.assertEqual(cfg.document["model"]["default"], "new")
            snap = storage.get_snapshot(apply["snapshot_id"], base_dir=self.data_dir)
            self.assertEqual(snap["sections"]["model"], before["model"])

            rollback = writer.rollback_from_snapshot(apply["snapshot_id"], base_dir=self.data_dir)
            self.assertTrue(rollback["ok"], rollback)
            self.assertEqual(cfg.document, before)
        self.assertFalse(cfg.config_path.exists())

    def test_locked_child_refuses_preview_apply_and_rollback(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        snap = storage.create_snapshot("default", {}, ["model"], base_dir=self.data_dir)
        before = cfg.read_user_config_raw()
        cfg.backend.locked_sections.add("model.default")
        with mock.patch.object(writer, "_hermes_config", cfg):
            preview = writer.preview_pack_application(self.pack)
            apply = writer.apply_pack_atomic(self.pack, base_dir=self.data_dir)
            rollback = writer.rollback_from_snapshot(snap["snapshot_id"], base_dir=self.data_dir)
        self.assertFalse(preview["ok"], preview)
        self.assertIn("model.default", preview["managed_error"])
        for result in (apply, rollback):
            self.assertFalse(result["ok"], result)
            self.assertEqual(result["code"], "managed_or_locked")
            self.assertIn("model.default", result["detail"])
        self.assertEqual(cfg.document, before)
        self.assertEqual(cfg.write_calls, [])
        self.assertEqual(
            [item["snapshot_id"] for item in storage.list_snapshots(base_dir=self.data_dir)],
            [snap["snapshot_id"]],
        )

    def test_unchanged_locked_sibling_allows_other_config_edits(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        cfg.backend.locked_sections.add("model.provider")
        with mock.patch.object(writer, "_hermes_config", cfg):
            self.assertTrue(writer.preview_pack_application(self.pack)["ok"])
            apply = writer.apply_pack_atomic(self.pack, base_dir=self.data_dir)
        self.assertTrue(apply["ok"], apply)
        self.assertEqual(cfg.document["model"], {"default": "new", "provider": "openrouter"})

    def test_failed_write_does_not_prune_last_verified_snapshot(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        with mock.patch.object(writer, "_hermes_config", cfg):
            first = writer.apply_pack_atomic(self.pack, max_snapshots=1, base_dir=self.data_dir)
            self.assertTrue(first["ok"], first)
            self.pack["model"]["default"] = "again"
            with mock.patch.object(cfg, "atomic_config_write", side_effect=OSError("write failed")):
                with self.assertRaisesRegex(OSError, "write failed"):
                    writer.apply_pack_atomic(self.pack, max_snapshots=1, base_dir=self.data_dir)
            self.assertEqual(cfg.document["model"]["default"], "new")
            snapshots = storage.list_snapshots(base_dir=self.data_dir)
            self.assertIn(first["snapshot_id"], [item["snapshot_id"] for item in snapshots])

    def test_verified_write_reports_backup_update_failure_and_the_original_snapshot(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        before = cfg.read_user_config_raw()
        with mock.patch.object(writer, "_hermes_config", cfg):
            with mock.patch.object(storage, "update_snapshot_after_mtime", side_effect=OSError("private fixture")):
                result = writer.apply_pack_atomic(self.pack, base_dir=self.data_dir)
            self.assertFalse(result["ok"], result)
            self.assertTrue(result["write_verified"])
            self.assertEqual(result["code"], "snapshot_update_failed")
            self.assertNotIn("private fixture", result["detail"])
            self.assertEqual(cfg.document["model"]["default"], "new")
            self.assertEqual(writer.get_config_mtime_token(), result["new_mtime"])
            backup = storage.get_snapshot(result["snapshot_id"], base_dir=self.data_dir)
            self.assertEqual(backup["sections"]["model"], before["model"])
            restored = writer.rollback_from_snapshot(result["snapshot_id"], base_dir=self.data_dir)
            self.assertTrue(restored["ok"], restored)
            self.assertEqual(cfg.read_user_config_raw(), before)

    def test_interrupted_acknowledgment_identifies_potential_writes_and_keeps_backup(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        before = cfg.read_user_config_raw()
        persist = cfg._persist

        def interrupted(path: Path, data: dict) -> None:
            persist(path, data)
            raise OSError("private fixture")

        with (
            mock.patch.object(writer, "_hermes_config", cfg),
            mock.patch.object(cfg, "_persist", side_effect=interrupted),
        ):
            result = writer.apply_pack_atomic(self.pack, base_dir=self.data_dir)
            self.assertFalse(result["ok"])
            self.assertEqual(result["code"], "write_unconfirmed")
            self.assertNotIn("private fixture", result["detail"])
            self.assertEqual(cfg.document["model"]["default"], "new")
            snap_id = result["snapshot_id"]
            restored = writer.rollback_from_snapshot(snap_id, base_dir=self.data_dir)
            self.assertFalse(restored["ok"])
            self.assertEqual(restored["code"], "write_unconfirmed")
            self.assertEqual(restored["snapshot_id"], snap_id)
            self.assertEqual(cfg.document, before)

    def test_post_write_revision_failure_keeps_a_recovery_id_on_apply_and_rollback(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        before = cfg.read_user_config_raw()
        version = cfg.backend.version
        with mock.patch.object(writer, "_hermes_config", cfg):
            for operation in ("apply", "rollback"):
                previous = cfg.read_user_config_raw()

                def version_after_write(home: Path) -> tuple:
                    if cfg.document != previous:
                        raise OSError("metadata unavailable")
                    return version(home)

                with mock.patch.object(cfg.backend, "version", side_effect=version_after_write):
                    if operation == "apply":
                        result = writer.apply_pack_atomic(self.pack, base_dir=self.data_dir)
                        snap_id = result["snapshot_id"]
                    else:
                        result = writer.rollback_from_snapshot(snap_id, base_dir=self.data_dir)
                self.assertFalse(result["ok"], result)
                self.assertTrue(result["write_verified"])
                self.assertEqual(result["code"], "revision_unavailable")
                self.assertEqual(result["snapshot_id"], snap_id)
                self.assertNotIn("new_mtime", result)
            self.assertEqual(cfg.document, before)

    def test_rollback_reports_failed_readback_for_a_section_it_should_remove(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        snap = storage.create_snapshot("default", {}, ["model"], base_dir=self.data_dir)
        read = cfg.read_user_config_raw
        write_attempted = False

        def read_config(path: Path | None = None) -> dict:
            if write_attempted:
                raise OSError("backend not readable")
            return read(path)

        def ignored_write(path: Path, data: dict) -> None:
            nonlocal write_attempted
            write_attempted = True

        with (
            mock.patch.object(writer, "_hermes_config", cfg),
            mock.patch.object(cfg, "read_user_config_raw", side_effect=read_config),
            mock.patch.object(cfg, "atomic_config_replace", side_effect=ignored_write),
        ):
            result = writer.rollback_from_snapshot(snap["snapshot_id"], base_dir=self.data_dir)
        self.assertFalse(result["ok"], result)
        self.assertEqual(result["code"], "readback_mismatch")
        self.assertEqual(result["snapshot_id"], snap["snapshot_id"])
        self.assertIn("model", cfg.document)

    def test_preview_rejects_a_config_that_changed_during_the_read(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        read = cfg.read_user_config_raw

        def replace_after_read(path: Path | None = None) -> dict:
            result = read(path)
            cfg._persist(cfg.config_path, {"model": {"default": "later"}})
            return result

        with (
            mock.patch.object(writer, "_hermes_config", cfg),
            mock.patch.object(cfg, "read_user_config_raw", side_effect=replace_after_read),
        ):
            preview = writer.preview_pack_application(self.pack)
        self.assertFalse(preview["ok"], preview)
        self.assertEqual(preview["code"], "revision_conflict")

    def test_cas_detects_a_submicrosecond_change_in_the_numeric_token(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        cfg.backend.override_version = (1_700_000_000_000_000_500, 20)
        with mock.patch.object(writer, "_hermes_config", cfg):
            result = writer.apply_pack_atomic(
                self.pack, expected_mtime=1_700_000_000.0, base_dir=self.data_dir
            )
        self.assertFalse(result["ok"], result)
        self.assertEqual(result["code"], "revision_conflict")

    def test_preview_and_apply_refuse_credential_reuse_on_provider_change(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        cfg.document["model"]["api_key"] = "existing-provider-credential"
        before = cfg.read_user_config_raw()
        self.pack["model"]["provider"] = "google-ai-ultra"
        with mock.patch.object(writer, "_hermes_config", cfg):
            preview = writer.preview_pack_application(self.pack)
            apply = writer.apply_pack_atomic(self.pack, base_dir=self.data_dir)
        for result in (preview, apply):
            self.assertFalse(result["ok"], result)
            self.assertEqual(result["code"], "routing_credential_conflict")
            self.assertTrue(result["issues"][-1]["path"].startswith("model"))
            self.assertNotIn("existing-provider-credential", str(result))
        self.assertEqual(cfg.document, before)
        self.assertEqual(storage.list_snapshots(base_dir=self.data_dir), [])

    def test_rollback_refuses_to_copy_current_credential_to_old_provider(self) -> None:
        cfg = RemoteConfig(self.root / "remote-home")
        snap = storage.create_snapshot(
            "default", cfg.document, ["model"], base_dir=self.data_dir
        )
        cfg.document["model"].update(
            provider="google-ai-ultra", api_key="current-provider-credential"
        )
        before = cfg.read_user_config_raw()
        with mock.patch.object(writer, "_hermes_config", cfg):
            result = writer.rollback_from_snapshot(snap["snapshot_id"], base_dir=self.data_dir)
        self.assertFalse(result["ok"], result)
        self.assertEqual(result["code"], "routing_credential_conflict")
        self.assertNotIn("current-provider-credential", str(result))
        self.assertEqual(cfg.document, before)


class TestEventBroadcast(unittest.TestCase):
    def test_gateway_broadcast_does_not_start_gateway_in_cli(self) -> None:
        with mock.patch.object(writer, "_host_broadcast_plugin_event") as broadcast:
            with mock.patch.dict(sys.modules, {"tui_gateway.server": None}):
                writer._broadcast_event("pack.applied", {})
                broadcast.assert_not_called()
            with mock.patch.dict(sys.modules, {"tui_gateway.server": object()}):
                writer._broadcast_event("pack.applied", {})
                broadcast.assert_called_once_with("fleet-model-matrix", "pack.applied", {})
