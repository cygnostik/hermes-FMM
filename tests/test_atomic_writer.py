"""Unit tests for core.storage and core.writer using isolated temp directories."""

from __future__ import annotations

import copy
import json
import os
import stat
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core import storage, writer


class FakeConfigBackend:
    """In-memory / temp-dir config backend mirroring Hermes file config contracts."""

    def __init__(self, config_path: Path) -> None:
        self.config_path = config_path
        self.locked_sections: set[str] = set()
        self.override_version: tuple | None = None

    def version(self, home: Path) -> tuple:
        if self.override_version is not None:
            return self.override_version
        st = self.config_path.stat()
        return (st.st_mtime_ns, st.st_size)

    def locked(self, home: Path, section: str) -> bool:
        return section in self.locked_sections


def _has_omissions(before: object, after: object) -> bool:
    if isinstance(before, dict):
        if not isinstance(after, dict):
            return True
        for k, v in before.items():
            if k not in after or _has_omissions(v, after[k]):
                return True
    return False


class FakeHermesConfigModule:
    """Simulated hermes_cli.config module enforcing atomic_config_write omission guards."""

    def __init__(self, home_dir: Path) -> None:
        self.home_dir = home_dir
        self.config_path = home_dir / "config.yaml"
        self.backend = FakeConfigBackend(self.config_path)
        self.managed = False
        self.file_tooling = True
        self.env_overrides: dict[str, str] = {}
        self.write_calls: list[str] = []
        self._bump_counter = 1

    def get_config_path(self) -> Path:
        return self.config_path

    def get_config_backend(self) -> FakeConfigBackend:
        return self.backend

    def is_managed(self) -> bool:
        return self.managed

    def format_managed_message(self, target: str = "config.yaml") -> str:
        return f"{target} is managed by /etc/hermes/config.yaml."

    def supports_file_tooling(self) -> bool:
        return self.file_tooling

    def read_user_config_raw(self, path: Path | None = None) -> dict:
        p = Path(path) if path is not None else self.config_path
        if not p.exists():
            raise FileNotFoundError(str(p))
        return json.loads(p.read_text(encoding="utf-8"))

    def require_readable_config_before_write(self, path: Path | None = None) -> dict:
        return self.read_user_config_raw(path)

    def _expand_env(self, obj: object) -> object:
        if isinstance(obj, str) and obj.startswith("${") and obj.endswith("}"):
            var_name = obj[2:-1]
            return self.env_overrides.get(var_name, obj)
        if isinstance(obj, dict):
            return {k: self._expand_env(v) for k, v in obj.items()}
        if isinstance(obj, list):
            return [self._expand_env(v) for v in obj]
        return copy.deepcopy(obj)

    @property
    def ConfigStore(self):
        return self

    def for_path(self, path):
        assert path == self.config_path
        return self

    def read(self, layer, *, on_error, readonly, backup):
        assert layer == "effective" and on_error == "raise" and readonly and not backup
        return self._expand_env(self.read_user_config_raw(self.config_path))

    def load_config_readonly(self) -> dict:
        raw = self.read_user_config_raw(self.config_path)
        return self._expand_env(raw)  # type: ignore[return-value]

    def _persist(self, path: Path, data: dict) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        # Advance mtime deterministically across fast successive writes
        self._bump_counter += 1
        st = path.stat()
        new_ns = st.st_mtime_ns + self._bump_counter * 1_000_000
        os.utime(path, ns=(new_ns, new_ns))

    def atomic_config_write(self, path: Path, data: dict) -> None:
        self.write_calls.append("atomic_config_write")
        if path.exists():
            before = self.read_user_config_raw(path)
            if _has_omissions(before, data):
                raise ValueError(
                    "atomic_config_write refused: omitted keys detected without allow_omissions=True"
                )
        self._persist(path, data)

    def atomic_config_replace(self, path: Path, data: dict) -> None:
        self.write_calls.append("atomic_config_replace")
        self._persist(path, data)


def _sample_pack(name: str = "fleet-test") -> dict:
    return {
        "version": 1,
        "name": name,
        "title": "Fleet Test Pack",
        "description": "Test routing pack",
        "scope": {"auxiliary": True, "delegation": True, "moa": True},
        "merge_mode": {"auxiliary": "patch", "delegation": "replace", "moa": "replace"},
        "auxiliary": {
            "vision": {
                "provider": "google-ai-ultra",
                "model": "gemini-4-carbon",
                "api_key": "",
                "download_timeout": 30,
            }
        },
        "delegation": {
            "backend": "model_map",
            "provider": "",
            "model": "",
            "backends": {
                "model_map": {
                    "default": "Research",
                    "active_preset": "prod",
                    "options": [
                        {
                            "name": "Research",
                            "description": "Deep web synthesis.",
                            "provider": "google-ai-ultra",
                            "model": "gemini-4-hydrogen",
                            "reasoning_effort": "high",
                        }
                    ],
                    "presets": [
                        {
                            "name": "prod",
                            "default": "Research",
                            "options": [
                                {
                                    "name": "Research",
                                    "description": "Deep web synthesis.",
                                    "provider": "google-ai-ultra",
                                    "model": "gemini-4-hydrogen",
                                    "reasoning_effort": "high",
                                }
                            ],
                        }
                    ],
                }
            },
        },
        "moa": {
            "default_preset": "default",
            "active_preset": "default",
            "privacy_filter": "display",
            "presets": {
                "default": {
                    "enabled": True,
                    "reference_models": [
                        {
                            "provider": "openai-codex",
                            "model": "gpt-6.1-sol",
                            "reasoning_effort": "high",
                            "enabled": True,
                        }
                    ],
                    "aggregator": {
                        "provider": "google-ai-ultra",
                        "model": "gemini-4-carbon",
                        "reasoning_effort": "high",
                    },
                    "fanout": "user_turn",
                }
            },
        },
    }


class TestStorageAndSnapshots(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.base_dir = Path(self._tmp.name) / "plugin-data"

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_pack_crud_import_export_and_secret_stripping(self) -> None:
        pack = _sample_pack("alpha-pack")
        pack["auxiliary"]["vision"]["api_key"] = "sk-raw-secret-should-strip"
        saved = storage.save_pack(pack, overwrite=False, base_dir=self.base_dir)
        self.assertEqual(saved["auxiliary"]["vision"]["api_key"], "")

        with self.assertRaises(FileExistsError):
            storage.save_pack(pack, overwrite=False, base_dir=self.base_dir)

        packs = storage.list_packs(base_dir=self.base_dir)
        self.assertEqual(len(packs), 1)
        self.assertEqual(packs[0]["name"], "alpha-pack")
        self.assertEqual(packs[0]["aux_configured_count"], 1)
        self.assertEqual(packs[0]["routes_count"], 1)
        self.assertEqual(packs[0]["moa_presets_count"], 1)
        self.assertEqual(packs[0]["counts"]["delegation_routes"], 1)
        self.assertEqual(packs[0]["counts"]["moa_presets"], 1)

        loaded = storage.get_pack("alpha-pack", base_dir=self.base_dir)
        self.assertEqual(loaded["auxiliary"]["vision"]["api_key"], "")

        exported_json = storage.export_pack("alpha-pack", fmt="json", base_dir=self.base_dir)
        self.assertNotIn("sk-raw-secret-should-strip", exported_json)
        imported = storage.import_pack(
            exported_json, name="beta-pack", overwrite=False, base_dir=self.base_dir
        )
        self.assertEqual(imported["name"], "beta-pack")

        exported_yaml = storage.export_pack("alpha-pack", fmt="yaml", base_dir=self.base_dir)
        imported2 = storage.import_pack(
            exported_yaml, name="gamma-pack", overwrite=False, base_dir=self.base_dir
        )
        self.assertEqual(imported2["name"], "gamma-pack")

        # Path traversal rejected
        with self.assertRaises(ValueError):
            storage.get_pack("../escape", base_dir=self.base_dir)

        self.assertTrue(storage.delete_pack("beta-pack", base_dir=self.base_dir))
        self.assertFalse(storage.delete_pack("beta-pack", base_dir=self.base_dir))

    def test_snapshot_permissions_scoping_and_retention(self) -> None:
        raw_cfg = {
            "agent": {"secret_note": "untouched-section"},
            "auxiliary": {
                "vision": {"provider": "openrouter", "model": "x", "api_key": "sk-live"}
            },
            "moa": {"default_preset": "default", "presets": {}},
        }
        s1 = storage.create_snapshot(
            "default",
            raw_cfg,
            ["auxiliary", "delegation", "moa"],
            label="Snap 1",
            max_snapshots=2,
            base_dir=self.base_dir,
        )
        snap_dir = self.base_dir / "snapshots"
        snap_file = snap_dir / f"{s1['snapshot_id']}.json"
        self.assertTrue(snap_dir.is_dir() and snap_file.is_file())
        # NTFS permissions use ACLs. Windows stat() synthesizes POSIX mode bits.
        if os.name == "posix":
            self.assertEqual(stat.S_IMODE(snap_dir.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(snap_file.stat().st_mode), 0o600)

        # Untouched section excluded & secrets scrubbed
        self.assertNotIn("agent", s1["sections"])
        self.assertEqual(s1["had_keys"], ["auxiliary", "moa"])
        self.assertEqual(s1["sections"]["auxiliary"]["vision"]["api_key"], "")

        # Retention prunes oldest for profile beyond max_snapshots=2
        s2 = storage.create_snapshot(
            "default", raw_cfg, ["auxiliary"], label="Snap 2", max_snapshots=2, base_dir=self.base_dir
        )
        s3 = storage.create_snapshot(
            "default", raw_cfg, ["auxiliary"], label="Snap 3", max_snapshots=2, base_dir=self.base_dir
        )
        remaining = storage.list_snapshots(profile="default", base_dir=self.base_dir)
        self.assertEqual(len(remaining), 2)
        remaining_ids = {s["snapshot_id"] for s in remaining}
        self.assertEqual(remaining_ids, {s2["snapshot_id"], s3["snapshot_id"]})

    def test_nested_missing_base_dir_with_non_recursive_make_user_dir(self) -> None:
        nested_base = (
            Path(self._tmp.name) / "fresh-profile" / "plugin-data" / "fleet-model-matrix"
        )

        def strict_make_user_dir(p: Path) -> None:
            # Simulates Hermes make_user_dir calling os.mkdir without exist_ok or parents=True
            os.mkdir(p, 0o700)

        with mock.patch.object(storage, "_hermes_make_user_dir", strict_make_user_dir):
            # Brand-new nested directory creation
            self.assertEqual(storage.list_packs(base_dir=nested_base), [])
            self.assertEqual(storage.list_snapshots(base_dir=nested_base), [])
            saved = storage.save_pack(
                _sample_pack("nested-pack"), overwrite=True, base_dir=nested_base
            )
            self.assertEqual(saved["name"], "nested-pack")
            self.assertTrue((nested_base / "packs").is_dir())
            if os.name == "posix":
                self.assertEqual(stat.S_IMODE(nested_base.stat().st_mode), 0o700)
                self.assertEqual(stat.S_IMODE((nested_base / "packs").stat().st_mode), 0o700)

            # Calling again when directories already exist must not raise FileExistsError
            self.assertEqual(len(storage.list_packs(base_dir=nested_base)), 1)
            storage.create_snapshot(
                "default",
                {"auxiliary": {"vision": {"provider": "auto"}}},
                ["auxiliary"],
                base_dir=nested_base,
            )
            self.assertEqual(len(storage.list_snapshots(base_dir=nested_base)), 1)


class TestAtomicWriterAndRollback(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.hermes_home = self.root / "hermes-home"
        self.data_dir = self.root / "plugin-data"
        self.cfg_mod = FakeHermesConfigModule(self.hermes_home)
        self.events: list[tuple[str, str, dict]] = []

        initial_config = {
            "agent": {"max_turns": 30},
            "auxiliary": {
                "vision": {
                    "provider": "google-ai-ultra",
                    "model": "old-vision",
                    "api_key": "sk-target-vision-secret",
                    "download_timeout": 45,
                },
                "approval": {
                    "provider": "openrouter",
                    "model": "openai/gpt-5-mini",
                    "api_key": "${OPENROUTER_API_KEY}",
                },
                "web_extract": {"provider": "openrouter", "model": "retired"},
            },
            "delegation": {
                "backend": "model_map",
                "provider": "",
                "backends": {
                    "model_map": {
                        "default": "Obsolete",
                        "active_preset": "old-p",
                        "options": [
                            {
                                "name": "Research",
                                "description": "Old",
                                "provider": "google-ai-ultra",
                                "model": "gemini-4-hydrogen",
                                "api_key": "sk-route-secret",
                            },
                            {
                                "name": "Obsolete",
                                "description": "Must be deleted on replace",
                                "provider": "openrouter",
                                "model": "legacy/model",
                            },
                        ],
                        "presets": [
                            {
                                "name": "old-p",
                                "default": "Obsolete",
                                "options": [
                                    {
                                        "name": "Obsolete",
                                        "description": "Legacy",
                                        "provider": "openrouter",
                                        "model": "legacy/model",
                                    }
                                ],
                            }
                        ],
                    }
                },
            },
            "moa": {
                "default_preset": "legacy",
                "active_preset": "legacy",
                "save_traces": True,
                "presets": {
                    "legacy": _sample_pack()["moa"]["presets"]["default"],
                },
            },
        }
        self.cfg_mod._persist(self.cfg_mod.config_path, initial_config)
        self.cfg_mod.env_overrides["OPENROUTER_API_KEY"] = "sk-expanded-env-secret"

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _broadcast(self, plugin_id: str, event: str, payload: dict) -> None:
        self.events.append((plugin_id, event, payload))

    def test_mtime_token_cas_replace_readback_and_rollback(self) -> None:
        self.assertFalse(hasattr(writer, "_hermes_get_provider_auth_state"))
        with mock.patch.object(writer, "_hermes_config", self.cfg_mod), mock.patch.object(
            writer, "_hermes_broadcast_event", self._broadcast
        ), mock.patch.object(
            writer, "_hermes_list_backends", return_value=["default", "model_map"]
        ):
            # 1. inspect_profile_state prefers raw ${VAR} ref, strips expanded secrets, and omits provider_auth
            inspected = writer.inspect_profile_state()
            self.assertNotIn("provider_auth", inspected)
            self.assertEqual(
                inspected["auxiliary"]["approval"]["api_key"], "${OPENROUTER_API_KEY}"
            )
            self.assertEqual(inspected["auxiliary"]["vision"]["api_key"], "")
            self.assertNotIn("sk-expanded-env-secret", json.dumps(inspected))
            self.assertNotIn("sk-target-vision-secret", json.dumps(inspected))
            self.assertTrue(inspected["advanced_delegation_active"])
            self.assertGreater(inspected["mtime"], 0)

            # 2. Non-int version token branch in get_config_mtime_token
            self.cfg_mod.backend.override_version = ("etag-v1", 123)
            etag_token = writer.get_config_mtime_token()
            self.assertGreater(etag_token, 0)
            self.cfg_mod.backend.override_version = None

            # 3. Preview does not mutate disk
            pack = _sample_pack("prod")
            mtime_before = writer.get_config_mtime_token()
            preview = writer.preview_pack_application(pack)
            self.assertTrue(preview["ok"])
            self.assertEqual(writer.get_config_mtime_token(), mtime_before)

            # 4. Stale expected_mtime triggers revision_conflict without touching disk
            conflict = writer.apply_pack_atomic(
                pack, expected_mtime=mtime_before - 10.0, base_dir=self.data_dir
            )
            self.assertFalse(conflict["ok"])
            self.assertEqual(conflict["code"], "revision_conflict")

            # 5. Atomic apply with valid mtime succeeds via atomic_config_replace
            res = writer.apply_pack_atomic(
                pack,
                expected_mtime=mtime_before,
                profile_name="default",
                base_dir=self.data_dir,
            )
            self.assertTrue(res["ok"], res)
            self.assertTrue(res["verified"])
            self.assertIn("atomic_config_replace", self.cfg_mod.write_calls)
            self.assertEqual(self.events[-1][1], "pack.applied")

            raw_after = self.cfg_mod.read_user_config_raw()
            # Deleted presets/routes NOT resurrected
            self.assertEqual(list(raw_after["moa"]["presets"].keys()), ["default"])
            self.assertNotIn("legacy", raw_after["moa"]["presets"])
            self.assertEqual(
                [o["name"] for o in raw_after["delegation"]["backends"]["model_map"]["options"]],
                ["Research"],
            )
            # Unrelated sections, sibling operational keys, and target api_keys preserved
            self.assertEqual(raw_after["agent"], {"max_turns": 30})
            self.assertTrue(raw_after["moa"]["save_traces"])
            self.assertEqual(
                raw_after["auxiliary"]["vision"]["api_key"], "sk-target-vision-secret"
            )
            self.assertEqual(
                raw_after["delegation"]["backends"]["model_map"]["options"][0]["api_key"],
                "sk-route-secret",
            )

            # 6. Rollback restores prior sections, preserves target api_keys, and verifies readback
            rb = writer.rollback_from_snapshot(res["snapshot_id"], base_dir=self.data_dir)
            self.assertTrue(rb["ok"], rb)
            self.assertTrue(rb["verified"])
            self.assertEqual(self.events[-1][1], "pack.rolled_back")

            raw_restored = self.cfg_mod.read_user_config_raw()
            self.assertIn("legacy", raw_restored["moa"]["presets"])
            self.assertEqual(
                [o["name"] for o in raw_restored["delegation"]["backends"]["model_map"]["options"]],
                ["Research", "Obsolete"],
            )
            self.assertEqual(
                raw_restored["auxiliary"]["vision"]["api_key"], "sk-target-vision-secret"
            )

    def test_write_guards_and_rollback_deletes_newly_created_section(self) -> None:
        # Start with config that has NO 'moa' section
        self.cfg_mod._persist(
            self.cfg_mod.config_path,
            {"agent": {"max_turns": 10}, "auxiliary": {"vision": {"provider": "auto"}}},
        )
        with mock.patch.object(writer, "_hermes_config", self.cfg_mod), mock.patch.object(
            writer, "_hermes_list_backends", return_value=[]
        ):
            # Missing advanced-delegation emits preflight warning
            pack = _sample_pack("add-moa")
            preview = writer.preview_pack_application(pack)
            self.assertIn(
                "missing_advanced_delegation",
                {w["code"] for w in preview["warnings"]},
            )

            # Managed / locked write guard blocks apply
            self.cfg_mod.managed = True
            blocked = writer.apply_pack_atomic(pack, base_dir=self.data_dir)
            self.assertFalse(blocked["ok"])
            self.assertEqual(blocked["code"], "managed_or_locked")
            self.cfg_mod.managed = False

            self.cfg_mod.backend.locked_sections.add("moa")
            locked = writer.apply_pack_atomic(pack, base_dir=self.data_dir)
            self.assertFalse(locked["ok"])
            self.assertEqual(locked["code"], "managed_or_locked")
            self.cfg_mod.backend.locked_sections.clear()

            # Apply creates moa and delegation sections
            mtime0 = writer.get_config_mtime_token()
            applied = writer.apply_pack_atomic(
                pack, expected_mtime=mtime0, base_dir=self.data_dir
            )
            self.assertTrue(applied["ok"], applied)
            self.assertIn("moa", self.cfg_mod.read_user_config_raw())
            self.assertIn("delegation", self.cfg_mod.read_user_config_raw())

            # Rollback deletes newly added moa and delegation sections!
            rb = writer.rollback_from_snapshot(applied["snapshot_id"], base_dir=self.data_dir)
            self.assertTrue(rb["ok"], rb)
            after_rb = self.cfg_mod.read_user_config_raw()
            self.assertNotIn("moa", after_rb)
            self.assertNotIn("delegation", after_rb)
            self.assertEqual(after_rb["agent"], {"max_turns": 10})

    def test_pure_patch_without_omissions_uses_atomic_config_write(self) -> None:
        self.cfg_mod._persist(
            self.cfg_mod.config_path,
            {
                "auxiliary": {
                    "vision": {
                        "provider": "openrouter",
                        "model": "old",
                        "base_url": "",
                        "api_key": "",
                        "download_timeout": 30,
                    }
                }
            },
        )
        patch_pack = {
            "version": 1,
            "name": "patch-only",
            "scope": {"auxiliary": True, "delegation": False, "moa": False},
            "merge_mode": {"auxiliary": "patch"},
            "auxiliary": {
                "vision": {
                    "provider": "google-ai-ultra",
                    "model": "gemini-4-carbon",
                    "base_url": "",
                    "api_key": "",
                    "download_timeout": 30,
                }
            },
        }
        with mock.patch.object(writer, "_hermes_config", self.cfg_mod):
            res = writer.apply_pack_atomic(patch_pack, base_dir=self.data_dir)
            self.assertTrue(res["ok"], res)
            self.assertEqual(self.cfg_mod.write_calls, ["atomic_config_write"])


if __name__ == "__main__":
    unittest.main()
