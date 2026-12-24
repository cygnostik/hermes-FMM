"""Provider binding regressions through public storage and the real patch/writer path."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core import storage, writer
from core.diff_engine import build_diff_summary, compute_section_patch
from core.schema import SCOPE_KEYS, capture_pack_from_config, strip_secrets, validate_pack
from tests.test_atomic_writer import FakeHermesConfigModule


CODEX = {"provider": "openai-codex", "default": "old",
         "base_url": "https://chatgpt.com/backend-api/codex", "api_mode": "codex_responses"}
GOOGLE = {"provider": "google-ai-ultra", "default": "gemini-helium"}
STALE = {**CODEX, **GOOGLE}
URL = "https://provider.example/v1"
STUB = {"api": URL, "models": ["m"], "discover_models": False}
LOCAL = {**STUB, "transport": "chat_completions", "key_env": "DEMO_KEY", "default_model": "m", "name": "Demo"}


def pack_for(section, value, mode="patch"):
    return {"name": "binding", "scope": {s: s == section for s in SCOPE_KEYS},
            "merge_mode": {section: mode}, section: value}


def slot(primary):
    route = dict(primary)
    if "default" in route:
        route["model"] = route.pop("default")
    return route


def selections(primary):
    route = slot(primary)
    option = {"name": "work", "description": "Worker", **route}
    preset = {"name": "daily", "options": [option]}
    yield "model", primary
    yield "auxiliary", {"vision": route}
    yield "delegation", route
    for options in ({"options": [option]}, {"presets": [preset]}):
        yield "delegation", {"backends": {"model_map": options}}
    for role in ("reference_models", "aggregator"):
        mix = {"reference_models": [slot(GOOGLE)], "aggregator": slot(GOOGLE)}
        mix[role] = [route] if role == "reference_models" else route
        yield "moa", {"default_preset": "main", "presets": {"main": mix}}
    yield "fallback_providers", [route]
    yield "auxiliary", {"approval": {"fallback_chain": [route]}}
    yield "delegation", {"fallback_providers": [route]}
    worker = {"name": "work", "description": "Worker", **slot(GOOGLE), "fallback_providers": [route]}
    yield "delegation", {"backends": {"model_map": {"options": [worker]}}}
    yield "delegation", {"backends": {"model_map": {"presets": [{"name": "p", "options": [worker]}]}}}


class ProviderBinding(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.data = self.root / "data"
        self.cfg = FakeHermesConfigModule(self.root)
        self.cfg._persist(self.cfg.config_path, {"model": CODEX, "agent": {"max_turns": 9}})
        for patcher in (mock.patch.object(writer, "_hermes_config", self.cfg),
                        mock.patch.object(writer, "_hermes_broadcast_event", None)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_provider_api_pack_roundtrip_zero_diff_and_restore(self):
        pack = pack_for("providers", {"demo": STUB})
        raw = {"providers": {"demo": LOCAL}, "agent": {"max_turns": 9}}
        self.cfg._persist(self.cfg.config_path, raw)
        saved = storage.save_pack(pack, base_dir=self.data)
        loaded = storage.get_pack("binding", self.data)
        exported = storage.export_pack("binding", "json", self.data)
        imported = storage.import_pack(exported, overwrite=True, base_dir=self.data)
        for item in (saved, loaded, imported, json.loads(exported)):
            self.assertEqual(item["providers"], pack["providers"])
        self.assertEqual(writer.inspect_profile_state()["providers"], raw["providers"])
        after, diff = compute_section_patch(raw, loaded)
        self.assertEqual(after, raw)
        self.assertEqual(diff["total_changes"], 0)
        preview = writer.preview_pack_application(loaded)
        self.assertTrue(preview["ok"], preview)
        self.assertEqual(preview["preview_after"]["providers"], raw["providers"])
        self.assertEqual(preview["diff"], diff)
        applied = writer.apply_pack_atomic(loaded, expected_mtime=preview["mtime"], base_dir=self.data)
        self.assertTrue(applied["verified"], applied)
        self.assertEqual(applied["verified_diff"], diff)
        self.assertEqual(self.cfg.read_user_config_raw(), raw)
        snapshot = storage.get_snapshot(applied["snapshot_id"], base_dir=self.data)
        self.assertEqual(snapshot["sections"]["providers"], raw["providers"])
        self.assertEqual(storage.list_snapshots(base_dir=self.data)[0], snapshot)
        restored = writer.rollback_from_snapshot(applied["snapshot_id"], base_dir=self.data)
        self.assertTrue(restored["verified"], restored)
        self.assertEqual(self.cfg.read_user_config_raw(), raw)

    def test_provider_api_is_contextual_in_scrub_capture_and_legacy_storage(self):
        providers = {"demo": LOCAL}
        raw = {"providers": providers, "model": {**GOOGLE, "api": "https://sensitive-fixture.invalid"}}
        self.assertEqual(strip_secrets(raw)["providers"], providers)
        self.assertEqual(strip_secrets(providers), providers)
        self.assertEqual(strip_secrets(LOCAL), LOCAL)
        self.assertNotIn("sensitive-fixture", str(strip_secrets(raw)))
        pack = pack_for("providers", providers)
        captured = capture_pack_from_config(raw, name="binding", scope=pack["scope"])
        self.assertEqual(captured["providers"]["demo"], {**STUB, "transport": "chat_completions", "key_env": "DEMO_KEY"})
        path = storage._safe_pack_path("binding", self.data)
        path.write_text(json.dumps(pack), encoding="utf-8")
        self.assertEqual(storage.get_pack("binding", self.data), pack)

    def test_provider_aliases_roundtrip_show_real_diffs_and_keep_local_auth(self):
        for url_key in ("api", "url", "base_url"):
            for mode_key in ("api_mode", "transport"):
                with self.subTest(url_key=url_key, mode_key=mode_key):
                    stub = {url_key: URL, mode_key: "chat_completions"}
                    raw = {"providers": {"demo": {**stub, "api_key": "sensitive-fixture"}}}
                    self.cfg._persist(self.cfg.config_path, raw)
                    pack = storage.save_pack(pack_for("providers", {"demo": stub}), base_dir=self.data)
                    self.assertEqual(pack["providers"]["demo"], stub)
                    self.assertEqual(writer.inspect_profile_state()["providers"]["demo"][url_key], URL)
                    change = pack_for("providers", {"demo": {**stub, "models": ["new"]}})
                    preview = writer.preview_pack_application(change)
                    self.assertTrue(preview["ok"], preview)
                    self.assertEqual(preview["diff"]["changed"][0]["after"][url_key], URL)
                    result = writer.apply_pack_atomic(change, base_dir=self.data)
                    self.assertTrue(result["verified"], result)
                    snapshot = storage.get_snapshot(result["snapshot_id"], base_dir=self.data)
                    self.assertNotIn("sensitive-fixture", str((preview, result, snapshot)))
                    self.assertTrue(writer.rollback_from_snapshot(result["snapshot_id"], base_dir=self.data)["ok"])
                    self.assertEqual(self.cfg.read_user_config_raw(), raw)

    def test_stub_wire_aliases_are_consistent_and_not_credentials(self):
        equivalent = {"api": URL, "url": "https://PROVIDER.example:443/v1/", "base_url": URL,
                      "api_mode": "chat_completions", "transport": "chat_completions"}
        saved = storage.save_pack(pack_for("providers", {"demo": equivalent}), base_dir=self.data)
        self.assertEqual(saved["providers"]["demo"], equivalent)
        initial = {"providers": {"demo": {"api": URL, "transport": "chat_completions"}}}
        update = {"api": "https://next.example/v1", "transport": "anthropic_messages"}
        after, diff = compute_section_patch(initial, pack_for("providers", {"demo": update}))
        self.assertEqual(after["providers"]["demo"], update)
        self.assertEqual(diff["total_changes"], 1)
        self.assertEqual(diff["changed"][0]["after"], update)

    def test_stub_rejects_conflicting_and_unsafe_aliases_without_echo(self):
        for bad in ({"api": URL, "base_url": "https://other.invalid"}, {"url": URL, "api": "https://other.invalid"},
                    {"transport": "chat_completions", "api_mode": "anthropic_messages"},
                    {"api": "sensitive-fixture"}, {"api": "https://sensitive-fixture@provider.example"},
                    {"api": URL + "?key=sensitive-fixture"}, {"url": URL + "#sensitive-fixture"},
                    {"api": "file:///sensitive-fixture"}, {"api": {"token": "sensitive-fixture"}},
                    {"transport": "sensitive-fixture"}, {"transport": {"auth": "sensitive-fixture"}}):
            with self.subTest(keys=list(bad)):
                pack = pack_for("providers", {"demo": bad})
                with self.assertRaises(ValueError) as error:
                    storage.import_pack(json.dumps(pack), base_dir=self.data)
                self.assertNotIn("sensitive-fixture", str(error.exception))
                self.assert_refused(pack)
                path = storage._safe_pack_path("binding", self.data)
                path.write_text(json.dumps(pack), encoding="utf-8")
                loaded = storage.get_pack("binding", self.data)
                self.assertNotIn("sensitive-fixture", str(loaded))
                self.assert_refused(loaded)

    def test_model_api_is_never_forwarded_even_if_it_looks_like_a_url_or_protocol(self):
        for value in ("https://sensitive-fixture.invalid/v1", "openai", "sensitive-fixture"):
            pack = pack_for("model", {**GOOGLE, "api": value})
            self.assertNotEqual(strip_secrets(pack)["model"].get("api"), value)
            with self.assertRaises(ValueError):
                storage.save_pack(pack, base_dir=self.data)
            self.assert_refused(pack)
            self.assert_refused(strip_secrets(pack))

    def test_named_provider_alias_redirects_and_indirect_mode_changes_fail_closed(self):
        for field in ("api", "url", "base_url"):
            stub = {field: URL, "transport": "chat_completions"}
            for direct in (True, False):
                route = {"provider": "custom:demo", "default": "m"}
                if direct:
                    entry = {**stub, "key_env": "DEMO_KEY"}
                else:
                    entry = stub
                    route["api_key"] = "sensitive-fixture"
                self.cfg._persist(self.cfg.config_path, {"model": route, "providers": {"demo": entry}})
                for override in ({field: "https://other.invalid"}, {"transport": "anthropic_messages"},
                                 {"api_mode": "anthropic_messages"}, {"base_url": "https://other.invalid"}):
                    with self.subTest(field=field, direct=direct, override=override):
                        self.assert_refused(pack_for("providers", {"demo": override}))
                for override in ({"base_url": "https://other.invalid"}, {"api_mode": "anthropic_messages"}):
                    self.assert_refused(pack_for("model", {**route, **override}))

    def test_rollback_cannot_redirect_provider_auth_or_write_scrubbed_model_api(self):
        route = {"provider": "custom:demo", "default": "m"}
        raw = {"providers": {"demo": LOCAL}, "model": route}
        for change in ({"base_url": "https://other.invalid"}, {"api_mode": "anthropic_messages"},
                       {"api": "sensitive-fixture"}):
            with self.subTest(fields=list(change)):
                self.cfg._persist(self.cfg.config_path, raw)
                snap = storage.create_snapshot("default", {"model": {**route, **change}}, ["model"],
                                               base_dir=self.data)
                result = writer.rollback_from_snapshot(snap["snapshot_id"], base_dir=self.data)
                self.assertNotIn("sensitive-fixture", str((snap, result)))
                self.assertFalse(result["ok"], result)
                self.assertEqual(self.cfg.write_calls, [])
                self.assertEqual(self.cfg.read_user_config_raw(), raw)

    def test_rollback_cannot_remove_a_later_local_provider_binding(self):
        snap = storage.create_snapshot("default", {}, ["providers"], base_dir=self.data)
        raw = {"providers": {"demo": LOCAL}}
        self.cfg._persist(self.cfg.config_path, raw)
        result = writer.rollback_from_snapshot(snap["snapshot_id"], base_dir=self.data)
        self.assertFalse(result["ok"], result)
        self.assertEqual(self.cfg.write_calls, [])
        self.assertEqual(self.cfg.read_user_config_raw(), raw)

    def test_empty_model_api_is_not_copied_into_config(self):
        for blank in ("", None):
            pack = pack_for("model", {**GOOGLE, "api": blank})
            after, _ = compute_section_patch({}, pack)
            self.assertEqual(after["model"], GOOGLE)
            self.assertEqual(storage.save_pack(pack, base_dir=self.data)["model"], GOOGLE)

    def test_equivalent_aliases_do_not_rebind_a_named_route(self):
        raw = {"providers": {"demo": {"url": URL, "transport": "chat_completions", "key_env": "DEMO_KEY"}},
               "model": {"provider": "custom:demo", "default": "m", "api_key": "sensitive-fixture"}}
        self.cfg._persist(self.cfg.config_path, raw)
        self.assert_refused(pack_for("providers", {"demo": {"api": URL, "key_env": "OTHER_KEY"}}))
        alias = {"api": "https://PROVIDER.example:443/v1/", "api_mode": "chat_completions"}
        result = writer.apply_pack_atomic(pack_for("providers", {"demo": alias}), base_dir=self.data)
        self.assertTrue(result["verified"], result)
        self.assertNotIn("sensitive-fixture", str(result))
        self.assertEqual(self.cfg.read_user_config_raw(), {
            **raw, "providers": {"demo": {**raw["providers"]["demo"], **alias}}})

    def test_foreign_explicit_route_cannot_survive_save_and_apply(self):
        try:
            storage.save_pack(pack_for("model", STALE), base_dir=self.data)
        except ValueError:
            self.assertEqual(storage.list_packs(base_dir=self.data), [])
            return
        stored = storage.get_pack("binding", base_dir=self.data)
        result = writer.apply_pack_atomic(stored, base_dir=self.data)
        self.fail(f"Saved {stored['model']}; apply ok={result['ok']}, verified={result.get('verified')}; "
                  f"readback={self.cfg.read_user_config_raw()['model']}")

    def test_patch_omission_clears_destination_wire_state(self):
        saved = storage.save_pack(pack_for("model", GOOGLE), base_dir=self.data)
        after, _ = compute_section_patch(self.cfg.read_user_config_raw(), saved)
        preview = writer.preview_pack_application(saved)
        result = writer.apply_pack_atomic(saved, expected_mtime=preview["mtime"], base_dir=self.data)
        self.assertTrue(result["ok"] and result["verified"], result)
        readback = self.cfg.read_user_config_raw()
        self.assertEqual(readback, after)
        self.assertEqual(preview["preview_after"]["model"], readback["model"])
        self.assertEqual(readback["model"], {**GOOGLE, "base_url": "", "api_mode": ""})
        self.assertEqual(readback["agent"], {"max_turns": 9})

    def assert_refused(self, pack, code=None):
        before = self.cfg.config_path.read_bytes()
        with mock.patch.object(storage, "create_snapshot", wraps=storage.create_snapshot) as snapshot:
            for result in (writer.preview_pack_application(pack),
                           writer.apply_pack_atomic(pack, dry_run=True, base_dir=self.data),
                           writer.apply_pack_atomic(pack, base_dir=self.data)):
                self.assertNotIn("sensitive-fixture", str(result))
                self.assertFalse(result["ok"], result)
                self.assertTrue(result["issues"])
                if code:
                    self.assertEqual(result["code"], code)
            snapshot.assert_not_called()
        self.assertEqual(self.cfg.write_calls, [])
        self.assertEqual(self.cfg.config_path.read_bytes(), before)

    def test_legacy_saved_pack_stays_inspectable_but_must_be_repaired(self):
        path = storage._safe_pack_path("binding", self.data)
        path.write_text(json.dumps(pack_for("model", STALE)), encoding="utf-8")
        loaded = storage.get_pack("binding", self.data)
        self.assertEqual(loaded["model"], STALE)
        self.assert_refused(loaded)
        with self.assertRaises(ValueError):
            compute_section_patch({}, loaded)
        loaded["model"].update(base_url="", api_mode="")
        saved = storage.save_pack(loaded, base_dir=self.data)
        self.assertTrue(writer.apply_pack_atomic(saved, base_dir=self.data)["verified"])
        self.assertEqual(self.cfg.read_user_config_raw()["model"], loaded["model"])

    def test_every_selection_requires_an_explicit_pair_and_coherent_endpoint(self):
        for bad in ({"provider": "google-ai-ultra"}, {"default": "x"},
                    {"default": "x", "base_url": "http://localhost:8000/v1"},
                    {**GOOGLE, "provider": "auto"}, {**GOOGLE, "default": " "},
                    {**GOOGLE, "provider": False}, {**GOOGLE, "default": 2},
                    {**GOOGLE, "api_mode": "codex_responses"},
                    {**GOOGLE, "base_url": "https://CHATGPT.COM.:443/backend-api/codex/"}):
            for i, (sec, value) in enumerate(selections(bad)):
                with self.subTest(case=i, section=sec, route=bad):
                    pack = pack_for(sec, value)
                    self.assertTrue([x for x in validate_pack(pack) if x.severity == "error"])
                    with self.assertRaises(ValueError):
                        storage.save_pack(pack, base_dir=self.data)
                    with self.assertRaises(ValueError):
                        storage.import_pack(json.dumps(pack), base_dir=self.data)
        self.assertEqual(storage.list_packs(base_dir=self.data), [])

    def test_foreign_wire_variants_never_reach_the_writer(self):
        for fields in ({"base_url": "https://api.anthropic.com/v1"},
                       {"base_url": "https://api.openai.com/v1"},
                       {"base_url": "https://openrouter.ai/api/v1"},
                       {"base_url": "https://sensitive-fixture@proxy.invalid/v1"},
                       {"base_url": "https://proxy.invalid/v1?key=sensitive-fixture"},
                       {"baseUrl": CODEX["base_url"]}, {"url": CODEX["base_url"]},
                       {"apiMode": "codex_responses"}, {"api_mode": "anthropic_messages"},
                       {"provider": "openai-codex", "base_url": "https://generativelanguage.googleapis.com"},
                       {"provider": "openai-codex", "api_mode": "anthropic_messages"}):
            with self.subTest(fields=fields):
                pack = pack_for("model", {**GOOGLE, **fields})
                self.assert_refused(pack)
                with self.assertRaises(ValueError) as error:
                    storage.import_pack(json.dumps(pack), base_dir=self.data)
                self.assertNotIn("sensitive-fixture", str(error.exception))

    def test_same_model_switches_provider_in_patch_and_replace(self):
        for mode in ("patch", "replace"):
            for wire in ({}, {"base_url": "", "api_mode": ""}):
                with self.subTest(mode=mode, wire=wire):
                    self.cfg._persist(self.cfg.config_path, {"model": CODEX, "unrelated": [5]})
                    pack = pack_for("model", {**GOOGLE, "default": CODEX["default"], **wire}, mode)
                    preview = writer.preview_pack_application(pack)
                    self.assertTrue(preview["ok"], preview)
                    result = writer.apply_pack_atomic(pack, base_dir=self.data)
                    self.assertTrue(result["verified"], result)
                    self.assertEqual(result["verified_diff"], preview["diff"])
                    paths = {e["path"] for kind in ("changed", "removed") for e in preview["diff"][kind]}
                    self.assertEqual(paths, {"model.provider", "model.api_mode", "model.base_url"})
                    self.assertEqual(self.cfg.read_user_config_raw(), {
                        "model": {**GOOGLE, "default": "old", "base_url": "", "api_mode": ""},
                        "unrelated": [5]})

    def test_custom_local_same_provider_and_unrelated_names_are_not_guessed(self):
        for route in (CODEX, {**CODEX, "default": "gemini-helium"},
                      {**GOOGLE, "default": "gpt-6.3-astra"},
                      {**GOOGLE, "base_url": "https://proxy.invalid/v1", "api_mode": "chat_completions"},
                      {**GOOGLE, "provider": "custom", "base_url": "http://[::1]:8888/v1"},
                      {**GOOGLE, "provider": "local", "base_url": "http://localhost:3000"},
                      {**GOOGLE, "provider": "custom:team", "api_mode": "codex_responses"}):
            with self.subTest(route=route):
                raw = {"model": {**route, "other": 11}}
                self.cfg._persist(self.cfg.config_path, raw)
                pack = storage.import_pack(json.dumps(pack_for("model", route)), base_dir=self.data,
                                           overwrite=True)
                self.assertTrue(writer.preview_pack_application(pack)["ok"])
                pack["model"] = {"provider": route["provider"], "default": "different"}
                result = writer.apply_pack_atomic(pack, base_dir=self.data)
                self.assertTrue(result["ok"], result)
                self.assertEqual(self.cfg.read_user_config_raw()["model"], {**raw["model"], "default": "different"})

    def test_previously_unknown_proxy_cannot_follow_a_provider_switch(self):
        self.cfg._persist(self.cfg.config_path, {"model": {**CODEX, "base_url": "https://PROXY.invalid/v1/"}})
        for provider in ("google-ai-ultra", "custom", "local"):
            self.assert_refused(pack_for("model", {**GOOGLE, "provider": provider, "base_url": "https://proxy.invalid:443/v1"}))

    def test_route_changes_reject_active_credentials_without_writes_or_leaks(self):
        for field, value in (("api_key", "sensitive-fixture"), ("key_env", "FIXTURE_KEY"),
                             ("api_key_env", "FIXTURE_KEY"), ("api", "sensitive-fixture"),
                             ("jwt", "sensitive-fixture"), ("passwd", "sensitive-fixture"),
                             ("access_key", "sensitive-fixture"), ("x-private-key", "sensitive-fixture"),
                             ("apiKey", "sensitive-fixture"), ("auth", {"value": "sensitive-fixture"}),
                             ("transport", {"custom": "sensitive-fixture"}),
                             ("Authorization", "sensitive-fixture"), ("auth_header", "sensitive-fixture"),
                             ("headers", {"X-Goog-Api-Key": "sensitive-fixture"}),
                             ("extraHeaders", {"Authorization": "sensitive-fixture"}),
                             ("default_headers", {"Cookie": "sensitive-fixture"})):
            for mode in ("patch", "replace"):
                with self.subTest(field=field, mode=mode):
                    raw = {"model": {**CODEX, field: value}}
                    self.cfg._persist(self.cfg.config_path, raw)
                    self.assert_refused(pack_for("model", GOOGLE, mode), "routing_credential_conflict")
                    self.assertNotIn("sensitive-fixture", str(build_diff_summary(raw, {}, {"model": True})))
                    captured = capture_pack_from_config(raw, name="safe", scope=pack_for("model", {})["scope"])
                    self.assertNotIn("sensitive-fixture", str(captured))

    def test_nested_live_secrets_cannot_be_discarded_or_redirected(self):
        for i, ((sec, old), (_, new)) in enumerate(zip(selections({**CODEX, "key_env": "FIXTURE_KEY"}),
                                                         selections(GOOGLE))):
            with self.subTest(case=i, section=sec):
                self.cfg._persist(self.cfg.config_path, {sec: old})
                self.assert_refused(pack_for(sec, new, "replace"), "routing_credential_conflict")

    def test_nested_route_switch_and_reset_clear_wire_state_not_operational_fields(self):
        for sec, previous in (("auxiliary", {"vision": {**slot(CODEX), "timeout": 99}}),
                              ("delegation", {**slot(CODEX), "max_iterations": 9})):
            for reset in (False, True):
                with self.subTest(section=sec, reset=reset):
                    self.cfg._persist(self.cfg.config_path, {sec: previous})
                    choice = {"provider": "auto", "model": ""} if reset else slot(GOOGLE)
                    pack = pack_for(sec, {"vision": choice} if sec == "auxiliary" else choice)
                    result = writer.apply_pack_atomic(pack, base_dir=self.data)
                    self.assertTrue(result["ok"], result)
                    got = self.cfg.read_user_config_raw()[sec]
                    if sec == "auxiliary":
                        got = got["vision"]
                        self.assertEqual(got["timeout"], 99)
                    else:
                        self.assertEqual(got["max_iterations"], 9)
                    self.assertEqual(got["provider"], "" if reset and sec == "delegation" else choice["provider"])
                    self.assertEqual(got["model"], choice["model"])
                    self.assertEqual((got["base_url"], got["api_mode"]), ("", ""))

    def test_legacy_transport_aliases_still_block_after_secret_scrubbing(self):
        for key in ("api", "transport", "apiMode"):
            with self.subTest(key=key):
                bad = {**GOOGLE, key: "codex_responses"}
                pack = pack_for("model", bad)
                with self.assertRaises(ValueError):
                    storage.import_pack(json.dumps(pack), base_dir=self.data)
                path = storage._safe_pack_path("binding", self.data)
                path.write_text(json.dumps(pack), encoding="utf-8")
                self.assert_refused(storage.get_pack("binding", self.data))
                self.cfg._persist(self.cfg.config_path, {"model": bad})
                self.assert_refused(pack_for("model", GOOGLE))

    def test_redaction_does_not_turn_invalid_pointers_into_reusable_blanks(self):
        for key in ("key_env", "api_key_env", "keyEnv", "apiKeyEnv"):
            with self.subTest(key=key):
                pack = pack_for("model", {**GOOGLE, key: "sensitive-fixture"})
                with self.assertRaises(ValueError) as error:
                    storage.import_pack(json.dumps(pack), base_dir=self.data)
                self.assertNotIn("sensitive-fixture", str(error.exception))
                self.assert_refused(pack)

    def test_duplicate_fallback_must_not_copy_local_key_to_a_new_row(self):
        item = slot(GOOGLE)
        for key in ("sensitive-fixture", "${LOCAL_KEY}"):
            for extra in ([], [item]):
                with self.subTest(extra=bool(extra), symbolic=key.startswith("$")):
                    rows = [{**item, "api_key": key}, *extra]
                    self.cfg._persist(self.cfg.config_path, {"fallback_providers": rows})
                    self.assert_refused(pack_for("fallback_providers", [item, item], "replace"))

    def test_malformed_delegation_fallback_is_not_silently_dropped(self):
        for chain in (["bad"], {"provider": "google-ai-ultra"}):
            pack = pack_for("delegation", {"fallback_providers": chain})
            with self.assertRaises(ValueError):
                storage.save_pack(pack, base_dir=self.data)

    def test_nested_fallback_cannot_hide_incomplete_or_foreign_routes(self):
        for chain in ([slot(STALE)], [{"model": "unbound"}], ["unbound"]):
            with self.subTest(chain=chain):
                pack = pack_for("fallback_providers", [{**slot(GOOGLE), "fallback_chain": chain}])
                with self.assertRaises(ValueError):
                    storage.save_pack(pack, base_dir=self.data)
                self.assert_refused(pack)

    def test_named_option_patch_does_not_reset_unrelated_delegation_or_keep_daybreak(self):
        previous = {"name": "main", "description": "work", **slot(CODEX), "daybreak": True}
        mm = {"default": "main", "options": [previous], "other": 1}
        raw = {**slot(CODEX), "backend": "model_map", "backends": {"model_map": mm}}
        self.cfg._persist(self.cfg.config_path, {"delegation": raw})
        option = {"name": "main", "description": "work", **slot(GOOGLE)}
        pack = pack_for("delegation", {"backends": {"model_map": {"options": [option]}}})
        result = writer.apply_pack_atomic(storage.save_pack(pack, base_dir=self.data), base_dir=self.data)
        self.assertTrue(result["verified"], result)
        mm["options"] = [{**option, "daybreak": False, "base_url": "", "api_mode": ""}]
        self.assertEqual(self.cfg.read_user_config_raw(), {"delegation": raw})

    def test_nested_auth_alias_and_credentials_in_extra_body_block_switch(self):
        for field in ({"auth_header": {"name": "X-Private", "value": "sensitive-fixture"}},
                      {"extra_body": {"headers": {"Authorization": "sensitive-fixture"}}},
                      {"provider_options": {"auth": "sensitive-fixture"}},
                      {"proxy_auth": "sensitive-fixture"}, {"http_headers": {"X-Token": "sensitive-fixture"}}):
            with self.subTest(field=list(field)):
                raw = {"model": {**CODEX, **field}}
                self.cfg._persist(self.cfg.config_path, raw)
                self.assert_refused(pack_for("model", GOOGLE))
                captured = capture_pack_from_config(raw, name="safe", scope=pack_for("model", {})["scope"])
                self.assertNotIn("sensitive-fixture", str(captured))

    def test_same_provider_model_edit_keeps_secrets_local_even_in_snapshot_and_diff(self):
        raw = {"model": {**CODEX, "api_key": "sensitive-fixture", "authToken": "sensitive-fixture",
                         "headers": {"Authorization": "sensitive-fixture"}}}
        self.cfg._persist(self.cfg.config_path, raw)
        pack = pack_for("model", {"provider": CODEX["provider"], "default": "new"})
        preview = writer.preview_pack_application(pack)
        result = writer.apply_pack_atomic(pack, base_dir=self.data)
        self.assertTrue(result["verified"], result)
        snapshot = storage.get_snapshot(result["snapshot_id"], base_dir=self.data)
        self.assertNotIn("sensitive-fixture", str((snapshot, preview, result)))
        self.assertEqual(self.cfg.read_user_config_raw(), {"model": {**raw["model"], "default": "new"}})
        restored = writer.rollback_from_snapshot(result["snapshot_id"], base_dir=self.data)
        self.assertTrue(restored["ok"], restored)
        self.assertNotIn("sensitive-fixture", str(restored))
        self.assertEqual(self.cfg.read_user_config_raw(), raw)

    def test_provider_stub_change_cannot_redirect_an_implicit_live_key(self):
        raw = {"model": {"provider": "custom:lab", "default": "m", "api_key": "sensitive-fixture"},
               "providers": {"lab": {"base_url": "https://old.invalid"}}}
        self.cfg._persist(self.cfg.config_path, raw)
        self.assert_refused(pack_for("providers", {"lab": {"base_url": "https://new.invalid"}}))

    def test_implicit_named_provider_wire_cannot_bypass_route_validation(self):
        for field in ("base_url", "api_mode"):
            with self.subTest(field=field):
                self.cfg._persist(self.cfg.config_path, {"model": CODEX,
                                  "providers": {GOOGLE["provider"]: {field: CODEX[field]}}})
                self.assert_refused(pack_for("model", {**GOOGLE, "base_url": "", "api_mode": ""}))

    def test_route_override_does_not_redirect_credentials_from_provider_stub(self):
        local = {"provider": "custom:lab", "default": "m"}
        stub = {"base_url": "https://local.invalid", "key_env": "LAB_KEY"}
        self.cfg._persist(self.cfg.config_path, {"model": local, "providers": {"lab": stub}})
        self.assert_refused(pack_for("model", {**local, "base_url": "https://other.invalid"}))
        result = writer.apply_pack_atomic(pack_for("model", {**local, "default": "new"}), base_dir=self.data)
        self.assertTrue(result["verified"], result)
        self.assertEqual(self.cfg.read_user_config_raw()["providers"], {"lab": stub})

    def test_symbolic_replacement_cannot_overwrite_a_live_custom_key(self):
        original = {"provider": "custom:lab", "default": "a", "base_url": "https://old.invalid"}
        self.cfg._persist(self.cfg.config_path, {"model": {**original, "api_key": "sensitive-fixture"}})
        for mode in ("patch", "replace"):
            for url in (original["base_url"], "https://new.invalid"):
                with self.subTest(mode=mode, url=url):
                    self.assert_refused(pack_for("model", {**original, "base_url": url, "api_key": "${NEW_KEY}"}, mode))

    def test_auto_is_a_reset_not_a_concrete_selection(self):
        for section, route in (("model", {"provider": "auto"}), ("model", {"provider": ""}),
                               ("auxiliary", {"vision": {"provider": "auto", "model": "m",
                                                         "base_url": "https://proxy.invalid"}})):
            with self.subTest(section=section, route=route):
                pack = pack_for(section, route)
                with self.assertRaises(ValueError):
                    storage.save_pack(pack, base_dir=self.data)
                self.assert_refused(pack)

    def test_replace_tuning_only_does_not_remove_the_model_or_local_settings(self):
        original = {**CODEX, "unrelated_option": 7}
        self.cfg._persist(self.cfg.config_path, {"model": original})
        pack = pack_for("model", {"reasoning_effort": "high"}, "replace")
        result = writer.apply_pack_atomic(pack, base_dir=self.data)
        self.assertTrue(result["verified"], result)
        self.assertEqual(self.cfg.read_user_config_raw()["model"], {**original, "reasoning_effort": "high"})

    def test_same_provider_changed_endpoint_clears_omitted_mode_and_guards_key(self):
        before = {"provider": "custom:lab", "default": "shared", "base_url": "https://old.invalid/v1",
                  "api_mode": "codex_responses", "unrelated_option": 7}
        update = {"provider": "custom:lab", "default": "shared", "base_url": "https://new.invalid/v1"}
        self.cfg._persist(self.cfg.config_path, {"model": {**before, "key_env": "OLD_KEY"}})
        for mode in ("patch", "replace"):
            self.assert_refused(pack_for("model", update, mode), "routing_credential_conflict")
        for mode in ("patch", "replace"):
            self.cfg._persist(self.cfg.config_path, {"model": before})
            result = writer.apply_pack_atomic(pack_for("model", update, mode), base_dir=self.data)
            self.assertTrue(result["verified"], result)
            self.assertEqual(self.cfg.read_user_config_raw(), {"model": {**before, **update, "api_mode": ""}})

    def test_custom_header_alias_does_not_expose_opaque_values(self):
        for key in ("api_key_header", "authorizationHeader", "x_auth_header", "bearer_header"):
            raw = {"model": {**CODEX, key: {"name": "X-Key", "value": "sensitive-fixture"}}}
            captured = capture_pack_from_config(raw, name="safe", scope=pack_for("model", {})["scope"])
            self.assertNotIn("sensitive-fixture", str(captured))
        for header in ("X-Key", "X-Access-Key", "X-Private-Key"):
            raw = {"model": {**CODEX, "extra_headers": {header: "sensitive-fixture"}}}
            self.assertNotIn("sensitive-fixture", str(build_diff_summary(raw, {}, {"model": True})))

    def test_all_valid_nested_routes_save_export_and_apply_without_foreign_wires(self):
        for index, ((sec, old), (_, new)) in enumerate(zip(selections(CODEX), selections(GOOGLE))):
            with self.subTest(case=index, section=sec):
                self.cfg._persist(self.cfg.config_path, {sec: old})
                storage.save_pack(pack_for(sec, new, "replace"), base_dir=self.data)
                exported = storage.export_pack("binding", "json", self.data)
                saved = storage.import_pack(exported, overwrite=True, base_dir=self.data)
                preview = writer.preview_pack_application(saved)
                self.assertTrue(preview["ok"], preview)
                result = writer.apply_pack_atomic(saved, base_dir=self.data)
                self.assertTrue(result["verified"], result)
                readback = self.cfg.read_user_config_raw()
                self.assertEqual(readback, preview["preview_after"])
                self.assertIn(GOOGLE["provider"], str(readback))
                for value in CODEX["base_url"], CODEX["api_mode"], CODEX["provider"]:
                    self.assertNotIn(value, str(readback))
