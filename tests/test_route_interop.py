"""Offline route contract: preview, verified apply, and exact target readback."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core import storage, writer
from core.schema import SCOPE_KEYS
from tests.test_atomic_writer import FakeHermesConfigModule


URL = "https://provider.example/v1"
NEW = "https://new.example/v1"
STUB = {"api": URL, "transport": "chat_completions", "models": ["m"], "discover_models": False}
OLD = {"provider": "openai-codex", "model": "gemini-helium"}
NEW_ROW = {"provider": "google-ai-ultra", "model": OLD["model"]}


def pack(section, value, mode="patch"):
    return {"name": "interop", "scope": {s: s == section for s in SCOPE_KEYS},
            "merge_mode": {section: mode}, section: value}


class RouteInterop(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cfg = FakeHermesConfigModule(Path(tmp.name))
        self.data = Path(tmp.name) / "data"
        patcher = mock.patch.object(writer, "_hermes_config", self.cfg)
        patcher.start()
        self.addCleanup(patcher.stop)

    def apply(self, before, incoming):
        self.cfg._persist(self.cfg.config_path, before)
        preview = writer.preview_pack_application(incoming)
        self.assertTrue(preview["ok"], preview)
        result = writer.apply_pack_atomic(incoming, expected_mtime=preview["mtime"], base_dir=self.data)
        self.assertTrue(result.get("verified"), result)
        self.assertEqual(result["verified_diff"], preview["diff"])
        self.assertNotIn("local-fixture", str((preview, result)))
        return self.cfg.read_user_config_raw()

    def refuse(self, before, incoming):
        self.cfg._persist(self.cfg.config_path, before)
        with mock.patch.object(storage, "create_snapshot", wraps=storage.create_snapshot) as snapshot:
            for result in (writer.preview_pack_application(incoming),
                           writer.apply_pack_atomic(incoming, base_dir=self.data)):
                self.assertFalse(result["ok"], result)
                self.assertNotIn("local-fixture", str(result))
            snapshot.assert_not_called()
        self.assertEqual(self.cfg.write_calls, [])
        self.assertEqual(self.cfg.read_user_config_raw(), before)

    def test_empty_defaults_allow_switch(self):
        before = {"auxiliary": {"vision": {**OLD, "api_key": "", "headers": {}}}}
        incoming = pack("auxiliary", {"vision": {**NEW_ROW, "api_key": ""}})
        after = self.apply(before, incoming)
        self.assertEqual(after["auxiliary"]["vision"]["provider"], NEW_ROW["provider"])

    def test_nonempty_masks_and_indirect_credentials_still_block_switch(self):
        for key in ("***", "[redacted]", "local-fixture"):
            with self.subTest(key=key):
                self.refuse({"auxiliary": {"vision": {**OLD, "api_key": key}}},
                            pack("auxiliary", {"vision": {**NEW_ROW, "api_key": ""}}))
                self.refuse({"model": {"provider": "custom:demo", "default": "m", "api_key": key},
                             "providers": {"demo": STUB}}, pack("providers", {"demo": {"url": NEW}}))

    def test_fallback_identity_retains_order_and_local_key_only_on_exact_route(self):
        row = {**OLD, "base_url": URL + "/", "api_key": "local-fixture"}
        before = {"fallback_providers": [row, OLD]}
        updated = {**OLD, "base_url": URL}
        for mode, expected in (("patch", [row | updated, OLD, NEW_ROW]),
                               ("replace", [row | updated, NEW_ROW])):
            with self.subTest(mode=mode):
                incoming = pack("fallback_providers", [updated, NEW_ROW], mode)
                self.assertEqual(self.apply(before, incoming)["fallback_providers"], expected)
                self.assertNotIn("local-fixture", str(incoming))

    def test_fallback_key_cannot_move_or_duplicate(self):
        row = {**OLD, "api_key": "local-fixture"}
        for incoming in ([NEW_ROW], [NEW_ROW, OLD], [OLD, OLD]):
            self.refuse({"fallback_providers": [row]}, pack("fallback_providers", incoming, "replace"))

    def test_stub_patch_replaces_only_changed_alias_family(self):
        for patch, removed in (({"api": NEW}, ()), ({"url": NEW}, ("api",)),
                               ({"base_url": NEW}, ("api",)),
                               ({"api": URL, "api_mode": "anthropic_messages"}, ("transport",))):
            with self.subTest(patch=patch):
                expected = {k: v for k, v in STUB.items() if k not in removed}
                after = self.apply({"providers": {"demo": STUB}}, pack("providers", {"demo": patch}))
                self.assertEqual(after["providers"]["demo"], {**expected, **patch})

    def test_no_ambiguous_alias_repair_or_credential_redirect(self):
        for existing, patch in ((STUB, {"api": URL, "url": NEW}),
                                ({**STUB, "url": NEW}, {"url": URL}),
                                ({**STUB, "key_env": "DEMO_KEY"}, {"url": NEW}),
                                ({**STUB, "api_key": "local-fixture"}, {"api": URL, "api_mode": "responses"})):
            self.refuse({"providers": {"demo": existing}}, pack("providers", {"demo": patch}))
