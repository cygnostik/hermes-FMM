"""Routing behavior exercised through capture, diff, patch and snapshot restore."""

import unittest

from core.diff_engine import RoutingCredentialConflict, compute_section_patch, preserve_target_secrets_on_sections
from core.schema import capture_pack_from_config, normalize_pack, strip_secrets


class RoutingRegressions(unittest.TestCase):
    def test_capture_and_diff_preserve_auto_auxiliary_overrides(self) -> None:
        slot = {
            "provider": "auto",
            "model": "replacement-model",
            "base_url": "https://example.invalid/v1",
            "key_env": "FIXTURE_KEY",
        }
        pack = capture_pack_from_config({"auxiliary": {"compression": slot}}, name="auto-override")
        self.assertEqual(pack["auxiliary"]["compression"], slot)

        before = {"auxiliary": {"compression": {**slot, "model": "old-model"}}}
        after, diff = compute_section_patch(before, pack)
        self.assertEqual(after["auxiliary"]["compression"], slot)
        self.assertEqual([row["path"] for row in diff["changed"]], ["auxiliary.compression"])

    def test_sparse_auxiliary_patch_keeps_the_configured_route(self) -> None:
        slot = {"provider": "custom:inference", "model": "existing", "base_url": "https://example.invalid/v1"}
        before = {"auxiliary": {"compression": slot}}
        pack = normalize_pack({"name": "sparse", "auxiliary": {"compression": {"timeout": 240}}})
        after, diff = compute_section_patch(before, pack)
        self.assertEqual(after["auxiliary"]["compression"], {**slot, "timeout": 240})
        self.assertEqual(diff["changed"][0]["after"], {**slot, "timeout": 240})

    def test_auxiliary_diff_reports_transport_key_reference_and_timeout(self) -> None:
        before = {"auxiliary": {"approval": {"provider": "custom:inference"}}}
        changes = {"api_mode": "codex_responses", "api_key_env": "FIXTURE_KEY", "timeout": 120}
        pack = normalize_pack({"name": "transport", "auxiliary": {"approval": changes}})
        after, diff = compute_section_patch(before, pack)
        self.assertEqual(after["auxiliary"]["approval"], {"provider": "custom:inference", **changes})
        self.assertEqual(diff["changed"][0]["after"], {
            "provider": "custom:inference",
            "api_mode": "codex_responses",
            "key_env": "FIXTURE_KEY",
            "timeout": 120,
        })

    def test_fallback_patch_keeps_endpoints_and_their_own_credentials(self) -> None:
        route = {"provider": "custom", "model": "shared-model"}
        first = {**route, "base_url": "https://first.example.invalid/v1", "api_key": "fixture-first"}
        second = {**route, "base_url": "https://second.example.invalid/v1", "api_key": "fixture-second"}
        new = {**route, "base_url": "https://new.example.invalid/v1"}
        before = {"fallback_providers": [first, second]}
        pack = normalize_pack({
            "name": "fallback-endpoints",
            "scope": {"fallback_providers": True},
            "merge_mode": {"fallback_providers": "patch"},
            "fallback_providers": [{**second, "reasoning_effort": "high"}, new],
        })
        after, diff = compute_section_patch(before, pack)
        self.assertEqual(after["fallback_providers"], [first, {**second, "reasoning_effort": "high"}, new])
        self.assertNotIn("fixture-first", str(diff))
        self.assertNotIn("fixture-second", str(diff))

    def test_provider_rollback_recovers_surviving_scrubbed_credentials(self) -> None:
        original = {"providers": {"lab": {
            "base_url": "https://example.invalid/v1",
            "token": "fixture-token",
            "headers": {"Authorization": "fixture-auth", "Accept": "application/json"},
        }}}
        snapshot = strip_secrets(original)
        current = {"providers": {"lab": {
            **original["providers"]["lab"],
            "models": ["replacement"],
            "headers": {**original["providers"]["lab"]["headers"], "x-api-key": "${NEW_KEY}"},
        }}}
        self.assertEqual(preserve_target_secrets_on_sections(current, snapshot), original)

    def test_auxiliary_route_cannot_reuse_an_old_credential_on_a_new_destination(self) -> None:
        before = {"auxiliary": {"vision": {
            "provider": "custom:lab",
            "model": "existing",
            "base_url": "https://first.example.invalid/v1",
            "api_key": "fixture-secret",
        }}}
        for change in ({"provider": "custom:other"}, {"base_url": "https://second.example.invalid/v1"}):
            with self.subTest(change=change):
                raw_pack = {"name": "change-vision", "auxiliary": {"vision": change}}
                with self.assertRaises(RoutingCredentialConflict) as error:
                    compute_section_patch(before, normalize_pack(raw_pack))
                self.assertEqual(error.exception.path, "auxiliary.vision")
                self.assertNotIn("fixture-secret", str(error.exception))

        next_route = {"base_url": "https://second.example.invalid/v1", "api_key": "${FIXTURE_NEW_KEY}"}
        pack = normalize_pack({"name": "change-vision", "auxiliary": {"vision": next_route}})
        after, _ = compute_section_patch(before, pack)
        self.assertEqual(after["auxiliary"]["vision"]["api_key"], "${FIXTURE_NEW_KEY}")

    def test_provider_auth_header_and_delegation_key_ref_cannot_follow_endpoint_changes(self) -> None:
        url = "https://first.example.invalid/v1"
        new_url = "https://second.example.invalid/v1"
        for section, original, incoming, path in (
            (
                "providers",
                {"lab": {"base_url": url, "headers": {"Authorization": "fixture-header"}}},
                {"lab": {"base_url": new_url}},
                "providers.lab",
            ),
            (
                "delegation",
                {"provider": "openrouter", "base_url": url, "api_key": "${FIXTURE_OLD_KEY}"},
                {"base_url": new_url},
                "delegation",
            ),
        ):
            with self.subTest(section=section):
                pack = normalize_pack({"name": "switch-endpoint", "scope": {section: True}, section: incoming})
                with self.assertRaises(RoutingCredentialConflict) as error:
                    compute_section_patch({section: original}, pack)
                self.assertEqual(error.exception.path, path)

    def test_rollback_cannot_carry_a_current_key_back_to_a_different_provider(self) -> None:
        original = {"auxiliary": {"vision": {"provider": "openrouter", "api_key": "fixture-original"}}}
        current = {"auxiliary": {"vision": {"provider": "custom:lab", "api_key": "fixture-current"}}}
        with self.assertRaises(RoutingCredentialConflict) as error:
            preserve_target_secrets_on_sections(current, strip_secrets(original))
        self.assertEqual(error.exception.path, "auxiliary.vision")


if __name__ == "__main__":
    unittest.main()
