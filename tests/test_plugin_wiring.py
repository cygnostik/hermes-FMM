"""Unit tests for __init__.py plugin wiring, RPCs, CLI, slash command, skill, and dashboard API."""

from __future__ import annotations

import argparse
import builtins
import contextlib
import importlib
import importlib.util
import io
import json
import math
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Callable
from unittest import mock

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

try:
    from tests.test_atomic_writer import FakeHermesConfigModule, _sample_pack
except ImportError:
    from test_atomic_writer import FakeHermesConfigModule, _sample_pack

def _load_plugin_module() -> Any:
    pkg_name = "fleet_model_matrix_plugin"
    if pkg_name in sys.modules:
        return sys.modules[pkg_name]
    spec = importlib.util.spec_from_file_location(
        pkg_name,
        PLUGIN_ROOT / "__init__.py",
        submodule_search_locations=[str(PLUGIN_ROOT)],
    )
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[pkg_name] = mod
    spec.loader.exec_module(mod)
    return mod


_PLUGIN_PKG = _load_plugin_module()
storage = _PLUGIN_PKG.storage
writer = _PLUGIN_PKG.writer
plugin_api = importlib.import_module("fleet_model_matrix_plugin.dashboard.plugin_api")


class FakePluginContext:
    """Test double capturing all PluginContext registrations."""

    def __init__(self, data_dir: Path, profile_name: str = "default") -> None:
        self.state = SimpleNamespace(data_dir=data_dir, profile_name=profile_name)
        self.profile_name = profile_name
        self.rpcs: dict[str, Callable[..., dict[str, Any]]] = {}
        self.cli_commands: dict[str, tuple[str, Callable, Callable]] = {}
        self.commands: dict[str, dict[str, Any]] = {}
        self.skills: dict[str, dict[str, Any]] = {}
        self.config: dict[str, Any] = {
            "max_snapshots_per_profile": 25,
        }
        self.ask_choice_return: Any = None
        self.ask_choice_calls: list[tuple[str, list[str]]] = []

    def register_rpc(self, name: str, handler: Callable[..., dict[str, Any]]) -> None:
        self.rpcs[name] = handler

    def register_cli_command(
        self,
        name: str,
        help_text: str,
        setup_fn: Callable[[argparse.ArgumentParser], None],
        handler_fn: Callable[[argparse.Namespace], None],
    ) -> None:
        self.cli_commands[name] = (help_text, setup_fn, handler_fn)

    def register_command(
        self,
        name: str,
        handler: Callable[..., str],
        description: str = "",
        args_hint: str = "",
    ) -> None:
        self.commands[name] = {
            "handler": handler,
            "description": description,
            "args_hint": args_hint,
        }

    def register_skill(
        self, name: str, path: Path, description: str = ""
    ) -> None:
        self.skills[name] = {"path": Path(path), "description": description}

    def get_config(self, key: str, default: Any = None) -> Any:
        return self.config.get(key, default)

    def ask_choice(self, question: str, choices: list[str]) -> Any:
        self.ask_choice_calls.append((question, list(choices)))
        return self.ask_choice_return


class TestPluginWiring(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.home_dir = self.root / "hermes_home"
        self.home_dir.mkdir(parents=True, exist_ok=True)
        self.data_dir = self.root / "plugin_data"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.fake_cfg = FakeHermesConfigModule(self.home_dir)
        self.fake_cfg._persist(
            self.fake_cfg.config_path,
            {
                "auxiliary": {
                    "vision": {
                        "provider": "google-ai-ultra",
                        "model": "gemini-previous",
                        "api_key": "sk-live-secret-key",
                        "download_timeout": 30,
                    }
                },
                "delegation": {"backend": "default", "provider": "", "model": ""},
                "moa": {
                    "default_preset": "old",
                    "presets": {
                        "old": {
                            "reference_models": [
                                {"provider": "openrouter", "model": "old/ref"}
                            ],
                            "aggregator": {"provider": "openrouter", "model": "old/agg"},
                        }
                    },
                },
            },
        )
        self.plugin_mod = _load_plugin_module()
        self.ctx = FakePluginContext(self.data_dir, profile_name="default")
        self.plugin_mod.register(self.ctx)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_package_relative_imports_and_no_provider_auth(self) -> None:
        init_src = (PLUGIN_ROOT / "__init__.py").read_text(encoding="utf-8")
        api_src = (PLUGIN_ROOT / "dashboard" / "plugin_api.py").read_text(encoding="utf-8")
        self.assertNotIn("sys.path.insert", init_src)
        self.assertNotIn("sys.path.insert", api_src)
        with (
            mock.patch.object(writer, "_hermes_config", self.fake_cfg),
            mock.patch.object(self.plugin_mod, "_hermes_config", self.fake_cfg),
            mock.patch.object(writer, "_is_advanced_delegation_active", return_value=True),
        ):
            insp = self.ctx.rpcs["inspect_profile"]({}, session_id="s-auth")
            self.assertNotIn("provider_auth", insp)
            status = plugin_api.api_status(base_dir=self.data_dir)
            self.assertNotIn("provider_auth", status)

    def test_registrations_cover_10_rpcs_skill_cli_and_slash(self) -> None:
        expected_rpcs = {
            "ping",
            "inspect_profile",
            "preview_pack",
            "apply_pack",
            "list_packs",
            "get_pack",
            "save_pack",
            "delete_pack",
            "list_snapshots",
            "rollback_snapshot",
        }
        self.assertEqual(set(self.ctx.rpcs.keys()), expected_rpcs)
        self.assertIn("fleet-model-sync", self.ctx.skills)
        self.assertTrue(self.ctx.skills["fleet-model-sync"]["path"].is_file())
        self.assertIn("fleet-model-matrix", self.ctx.cli_commands)
        self.assertIn("fleet-model-matrix", self.ctx.commands)

    def test_rpc_handlers_flow_json_safe_and_cas(self) -> None:
        with (
            mock.patch.object(writer, "_hermes_config", self.fake_cfg),
            mock.patch.object(self.plugin_mod, "_hermes_config", self.fake_cfg),
            mock.patch.object(writer, "_is_advanced_delegation_active", return_value=True),
        ):
            ping_res = self.ctx.rpcs["ping"]({}, session_id="s-1")
            self.assertTrue(ping_res["ok"])
            self.assertEqual(ping_res["plugin"], "fleet-model-matrix")
            self.assertTrue(ping_res["isolation_ready"])
            self.assertTrue(ping_res["advanced_delegation_active"])

            pack = _sample_pack("rpc-pack")
            pack["auxiliary"]["vision"]["api_key"] = "sk-raw-must-strip"
            save_res = self.ctx.rpcs["save_pack"]({"pack": pack}, session_id="s-1")
            self.assertTrue(save_res["ok"])
            self.assertEqual(save_res["pack"]["auxiliary"]["vision"]["api_key"], "")

            list_res = self.ctx.rpcs["list_packs"]({}, session_id="s-1")
            self.assertTrue(list_res["ok"])
            self.assertEqual(len(list_res["packs"]), 1)

            get_res = self.ctx.rpcs["get_pack"]({"name": "rpc-pack"}, session_id="s-1")
            self.assertTrue(get_res["ok"])
            self.assertEqual(get_res["pack"]["name"], "rpc-pack")
            self.assertEqual(get_res["pack"]["auxiliary"]["vision"]["api_key"], "")

            missing_get = self.ctx.rpcs["get_pack"]({"name": "missing-pack"}, session_id="s-1")
            self.assertFalse(missing_get["ok"])
            self.assertEqual(missing_get["code"], "not_found")

            insp = self.ctx.rpcs["inspect_profile"]({}, session_id="s-1")
            self.assertTrue(insp["ok"])
            self.assertEqual(insp["auxiliary"]["vision"]["api_key"], "")
            mtime = insp["mtime"]

            prev = self.ctx.rpcs["preview_pack"]({"pack_name": "rpc-pack"}, session_id="s-1")
            self.assertTrue(prev["ok"])
            self.assertGreater(prev["diff"]["total_changes"], 0)

            stale = self.ctx.rpcs["apply_pack"](
                {"pack_name": "rpc-pack", "expected_mtime": mtime - 5.0},
                session_id="s-1",
            )
            self.assertFalse(stale["ok"])
            self.assertEqual(stale["code"], "revision_conflict")

            applied = self.ctx.rpcs["apply_pack"](
                {"pack_name": "rpc-pack", "expected_mtime": mtime},
                session_id="s-1",
            )
            self.assertTrue(applied["ok"])
            self.assertTrue(applied["verified"])
            snap_id = applied["snapshot_id"]

            # Target secret preserved on disk
            raw_on_disk = self.fake_cfg.read_user_config_raw()
            self.assertEqual(raw_on_disk["auxiliary"]["vision"]["api_key"], "sk-live-secret-key")
            self.assertNotIn("old", raw_on_disk["moa"]["presets"])

            snaps = self.ctx.rpcs["list_snapshots"]({}, session_id="s-1")
            self.assertTrue(snaps["ok"])
            self.assertEqual(snaps["snapshots"][0]["snapshot_id"], snap_id)

            rb = self.ctx.rpcs["rollback_snapshot"](
                {"snapshot_id": snap_id}, session_id="s-1"
            )
            self.assertTrue(rb["ok"])
            self.assertIn("old", self.fake_cfg.read_user_config_raw()["moa"]["presets"])

            del_res = self.ctx.rpcs["delete_pack"]({"name": "rpc-pack"}, session_id="s-1")
            self.assertTrue(del_res["ok"])
            self.assertTrue(del_res["deleted"])

            # JSON finite check
            sanitized = self.plugin_mod._json_safe(
                {"nan": math.nan, "inf": math.inf, "ok": 1.5}
            )
            encoded = json.dumps(sanitized, allow_nan=False)
            self.assertIn('"nan": null', encoded)
            self.assertIn('"inf": null', encoded)

    def _run_cli(self, argv: list[str]) -> tuple[int, str, str]:
        _, setup_fn, handler_fn = self.ctx.cli_commands["fleet-model-matrix"]
        parser = argparse.ArgumentParser(prog="hermes fleet-model-matrix")
        setup_fn(parser)
        args = parser.parse_args(argv)
        stdout = io.StringIO()
        stderr = io.StringIO()
        code = 0
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            try:
                handler_fn(args)
            except SystemExit as exc:
                code = exc.code if isinstance(exc.code, int) else 1
        return code, stdout.getvalue(), stderr.getvalue()

    def test_cli_pack_diff_apply_rollback_and_rule12_non_tty_refusal(self) -> None:
        with (
            mock.patch.object(writer, "_hermes_config", self.fake_cfg),
            mock.patch.object(self.plugin_mod, "_hermes_config", self.fake_cfg),
            mock.patch.object(writer, "_is_advanced_delegation_active", return_value=True),
        ):
            # Capture pack from current config
            code, out, err = self._run_cli(
                ["pack", "save", "captured-cli", "--title", "Captured CLI", "--json"]
            )
            self.assertEqual(code, 0, err)
            saved_payload = json.loads(out)
            self.assertTrue(saved_payload["ok"])
            self.assertEqual(saved_payload["pack"]["auxiliary"]["vision"]["api_key"], "")

            # Save a richer pack via storage for diff/apply
            storage.save_pack(_sample_pack("cli-target"), base_dir=self.data_dir)

            code, out, _ = self._run_cli(["pack", "list", "--json"])
            self.assertEqual(code, 0)
            self.assertEqual(len(json.loads(out)["packs"]), 2)

            code, out, _ = self._run_cli(["pack", "show", "cli-target", "--json"])
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(out)["pack"]["name"], "cli-target")

            export_file = self.root / "exported.json"
            code, _, _ = self._run_cli(
                ["pack", "export", "cli-target", "--format", "json", "--output", str(export_file)]
            )
            self.assertEqual(code, 0)
            self.assertTrue(export_file.is_file())

            code, out, _ = self._run_cli(
                ["pack", "import", str(export_file), "--name", "cli-imported", "--overwrite", "--json"]
            )
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(out)["pack"]["name"], "cli-imported")

            code, out, _ = self._run_cli(["diff", "cli-target", "--mode", "replace", "--json"])
            self.assertEqual(code, 0)
            self.assertTrue(json.loads(out)["ok"])

            # Dry run works in non-TTY without --yes
            with mock.patch("sys.stdin.isatty", return_value=False):
                code, out, _ = self._run_cli(["apply", "cli-target", "--dry-run", "--json"])
                self.assertEqual(code, 0)
                self.assertTrue(json.loads(out)["dry_run"])

                # Rule 12: mutating commands refuse non-TTY without --yes (and never call input)
                with mock.patch.object(
                    builtins, "input", side_effect=AssertionError("input() must not be called")
                ):
                    for bad_argv in (
                        ["apply", "cli-target"],
                        ["apply", "cli-target", "--json"],
                        ["rollback"],
                        ["rollback", "--json"],
                        ["pack", "delete", "cli-imported"],
                        ["pack", "delete", "cli-imported", "--json"],
                    ):
                        code, out, err = self._run_cli(bad_argv)
                        self.assertNotEqual(code, 0, f"Expected non-zero exit for {bad_argv}")
                        combined = out + err
                        self.assertIn(
                            "Refusing interactive prompt in non-interactive mode; pass --yes.",
                            combined,
                        )

            # Mutating apply with --yes --json
            code, out, err = self._run_cli(
                ["apply", "cli-target", "--mode", "replace", "--yes", "--json"]
            )
            self.assertEqual(code, 0, err)
            apply_res = json.loads(out)
            self.assertTrue(apply_res["ok"])
            snap_id = apply_res["snapshot_id"]

            code, out, _ = self._run_cli(["rollback", "--list", "--json"])
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(out)["snapshots"][0]["snapshot_id"], snap_id)

            code, out, err = self._run_cli(["rollback", snap_id, "--yes", "--json"])
            self.assertEqual(code, 0, err)
            self.assertTrue(json.loads(out)["ok"])

            code, out, _ = self._run_cli(
                ["pack", "delete", "cli-imported", "--yes", "--json"]
            )
            self.assertEqual(code, 0)
            self.assertTrue(json.loads(out)["deleted"])

    def test_slash_command_routes_and_ask_choice_fallback(self) -> None:
        slash_fn = self.ctx.commands["fleet-model-matrix"]["handler"]
        storage.save_pack(_sample_pack("slash-pack"), base_dir=self.data_dir)

        with (
            mock.patch.object(writer, "_hermes_config", self.fake_cfg),
            mock.patch.object(writer, "_is_advanced_delegation_active", return_value=True),
        ):
            status_txt = slash_fn("status")
            self.assertIn("Fleet Model Matrix", status_txt)
            self.assertIn("Delegation:", status_txt)

            presets_txt = slash_fn("presets")
            self.assertIn("slash-pack", presets_txt)

            # No-args interactive choice -> presets
            self.ctx.ask_choice_return = "presets"
            choice_presets = slash_fn("")
            self.assertIn("slash-pack", choice_presets)
            self.assertEqual(len(self.ctx.ask_choice_calls), 1)

            # No-args unattended (ask_choice returns None) -> falls back to status
            self.ctx.ask_choice_return = None
            unattended = slash_fn("")
            self.assertIn("Fleet Model Matrix", unattended)

            use_txt = slash_fn("use slash-pack")
            self.assertIn("Applied pack 'slash-pack'", use_txt)

            rb_txt = slash_fn("rollback")
            self.assertIn("Rolled back to snapshot", rb_txt)

    def test_dashboard_plugin_api_pure_python_handlers(self) -> None:
        manifest = json.loads(
            (PLUGIN_ROOT / "dashboard" / "manifest.json").read_text(encoding="utf-8")
        )
        self.assertEqual(manifest["name"], "fleet-model-matrix")
        self.assertEqual(manifest["api"], "plugin_api.py")

        with (
            mock.patch.object(writer, "_hermes_config", self.fake_cfg),
            mock.patch.object(writer, "_is_advanced_delegation_active", return_value=True),
        ):
            saved = plugin_api.api_save_pack(
                {"pack": _sample_pack("dash-pack")}, base_dir=self.data_dir
            )
            self.assertTrue(saved["ok"])

            listed = plugin_api.api_list_packs(base_dir=self.data_dir)
            self.assertEqual(len(listed["packs"]), 1)

            status = plugin_api.api_status(base_dir=self.data_dir)
            self.assertTrue(status["ok"])
            self.assertEqual(status["pack_count"], 1)

            prev = plugin_api.api_preview_pack(
                {"pack_name": "dash-pack"}, base_dir=self.data_dir
            )
            self.assertTrue(prev["ok"])

            applied = plugin_api.api_apply_pack(
                {"pack_name": "dash-pack", "expected_mtime": status["mtime"]},
                base_dir=self.data_dir,
            )
            self.assertTrue(applied["ok"])

            snaps = plugin_api.api_list_snapshots(base_dir=self.data_dir)
            self.assertEqual(len(snaps["snapshots"]), 1)

            rb = plugin_api.api_rollback_snapshot(
                {"snapshot_id": applied["snapshot_id"]}, base_dir=self.data_dir
            )
            self.assertTrue(rb["ok"])

    def test_dashboard_shares_agent_storage_and_reads_legacy_history(self) -> None:
        self.ctx.rpcs["save_pack"]({"pack": _sample_pack("agent-pack")})
        legacy_dir = self.data_dir.parent / storage.PLUGIN_ID
        storage.save_pack(_sample_pack("legacy-pack"), base_dir=legacy_dir)
        legacy_snapshot = storage.create_snapshot("default", {}, ["auxiliary"], base_dir=legacy_dir)

        with (
            mock.patch.object(plugin_api, "PluginState", return_value=self.ctx.state),
            mock.patch.object(plugin_api, "_dashboard_profile_name", return_value="citadel"),
            mock.patch.object(writer, "_hermes_config", self.fake_cfg),
            mock.patch.object(writer, "_is_advanced_delegation_active", return_value=True),
        ):
            packs = plugin_api.api_list_packs()["packs"]
            self.assertEqual({pack["name"] for pack in packs}, {"agent-pack", "legacy-pack"})
            self.assertTrue(plugin_api.api_preview_pack({"pack_name": "legacy-pack"})["ok"])
            plugin_api.api_save_pack({"pack": _sample_pack("dashboard-pack")})
            self.assertTrue(self.ctx.rpcs["get_pack"]({"name": "dashboard-pack"})["ok"])

            applied = plugin_api.api_apply_pack({"pack_name": "agent-pack", "profile_name": "default"})
            self.assertTrue(applied["ok"])
            shared = self.ctx.rpcs["list_snapshots"]({"profile": "citadel"})["snapshots"]
            self.assertEqual([snap["snapshot_id"] for snap in shared], [applied["snapshot_id"]])
            self.assertEqual(
                {snap["snapshot_id"] for snap in plugin_api.api_list_snapshots()["snapshots"]},
                {applied["snapshot_id"], legacy_snapshot["snapshot_id"]},
            )

    @unittest.skipUnless(plugin_api.HAS_FASTAPI, "fastapi is not installed in base environment")
    def test_dashboard_fastapi_router_endpoints(self) -> None:
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        # Both Hermes dashboard loaders execute the file as a top-level module.
        module_name = "hermes_dashboard_plugin_fleet-model-matrix"
        spec = importlib.util.spec_from_file_location(
            module_name, PLUGIN_ROOT / "dashboard" / "plugin_api.py"
        )
        assert spec is not None and spec.loader is not None
        dashboard = importlib.util.module_from_spec(spec)
        original_path = sys.path.copy()
        original_core = sys.modules.get("core")
        with mock.patch.dict(sys.modules, {module_name: dashboard}):
            spec.loader.exec_module(dashboard)
            self.assertEqual(sys.path, original_path)
            self.assertIs(sys.modules.get("core"), original_core)
            self.assertIsNot(dashboard.writer, writer)

            app = FastAPI()
            app.include_router(dashboard.router, prefix="/api/plugins/fleet-model-matrix")
            with (
                mock.patch.object(dashboard, "PluginState", return_value=self.ctx.state),
                mock.patch.object(dashboard.writer, "_hermes_config", self.fake_cfg),
                mock.patch.object(
                    dashboard.writer, "_is_advanced_delegation_active", return_value=True
                ),
                mock.patch.object(dashboard.storage, "get_storage_dir", return_value=self.data_dir),
                TestClient(app) as client,
            ):
                resp = client.get("/api/plugins/fleet-model-matrix/status")
                self.assertEqual(resp.status_code, 200)
                self.assertTrue(resp.json()["ok"])

    def test_profile_name_resolved_from_data_dir_without_profile_name_attr(self) -> None:
        """Real Hermes PluginContext has no profile_name attribute; resolve profile from data_dir."""
        citadel_data = self.root / ".hermes" / "profiles" / "citadel" / "plugin-data" / "agent-plugin-fleet-model-matrix"
        citadel_data.mkdir(parents=True, exist_ok=True)
        real_like_ctx = FakePluginContext(citadel_data, profile_name="citadel")
        delattr(real_like_ctx, "profile_name")
        delattr(real_like_ctx.state, "profile_name")
        self.plugin_mod.register(real_like_ctx)

        with (
            mock.patch.object(writer, "_hermes_config", self.fake_cfg),
            mock.patch.object(self.plugin_mod, "_hermes_config", self.fake_cfg),
        ):
            self.assertEqual(self.plugin_mod._get_profile_name(real_like_ctx), "citadel")
            mismatch = real_like_ctx.rpcs["inspect_profile"]({"profile": "default"}, session_id="s-1")
            self.assertFalse(mismatch["ok"])
            self.assertEqual(mismatch["code"], "profile_mismatch")
            self.assertEqual(mismatch["profile"], "citadel")


if __name__ == "__main__":
    unittest.main()
