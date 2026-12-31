"""Offline tests: no external vault, provider request or stored credential."""
import copy
import unittest
from types import SimpleNamespace

from core import provider_access as access


class ProviderAccessTest(unittest.TestCase):
    def setUp(self):
        self.ref = "op://TestVault/Provider/key"
        self.env = "DEEPSEEK_API_KEY"
        self.row = SimpleNamespace(name="deepseek", auth_type="api_key", env_vars=(self.env,),
                                   aliases=(), base_url_env_var="DEEPSEEK_BASE_URL")
        self.target = {"secrets": {"onepassword": {"enabled": True, "account": "test", "env": {}}}}
        self.source = copy.deepcopy(self.target)
        self.source["secrets"]["onepassword"]["env"][self.env] = self.ref
        self.source["auxiliary"] = {"vision": {"provider": "deepseek", "model": "example"}}

    def plan(self, **kw):
        return access.reference_patch(self.source, self.target, ["deepseek"], [self.row], **kw)

    def test_copies_only_selected_binding_no_secret_or_provider_rewrite(self):
        self.source["secrets"]["onepassword"]["env"]["SPARE_API_KEY"] = "op://TestVault/Other/key"
        self.assertEqual(self.plan(), {"secrets.onepassword.env.DEEPSEEK_API_KEY": self.ref})
        self.assertEqual(self.target["secrets"]["onepassword"]["env"], {})

    def test_existing_keys_pools_and_vault_mappings_are_never_overwritten(self):
        for opts in ({"configured": {"deepseek"}}, {"present": {self.env}}):
            with self.assertRaises(access.Unavailable):
                self.plan(**opts)
        self.target["secrets"]["onepassword"]["env"][self.env] = "op://X/Y/Z"
        with self.assertRaises(access.Unavailable):
            self.plan()

    def test_no_inline_keys_oauth_invalid_or_missing_account(self):
        for value in ("", "not-a-vault-reference", "op://vault/item/key?query", "${INHERIT}"):
            self.source["secrets"]["onepassword"]["env"][self.env] = value
            with self.assertRaises(access.Unavailable):
                self.plan()
        self.source["secrets"]["onepassword"]["env"][self.env] = self.ref
        self.row.auth_type = "oauth_external"
        with self.assertRaises(access.Unavailable):
            self.plan()
        self.row.auth_type = "api_key"
        for account in ("", "different"):
            self.target["secrets"]["onepassword"]["account"] = account
            with self.assertRaises(access.Unavailable):
                self.plan()

    def test_redirects_aliases_and_elevated_env_names_are_not_supported(self):
        for overrides in ({"providers": {"deepseek": {"api": "https://example.invalid"}}},
                          {"model": {"provider": "deepseek", "base_url": "https://example.invalid"}},
                          {"auxiliary": {"a": {"provider": "deepseek", "api_key": "${BOUND}"}}}):
            with self.assertRaises(access.Unavailable):
                access.reference_patch(self.source, {**self.target, **overrides}, ["deepseek"], [self.row])
        with self.assertRaises(access.Unavailable):
            self.plan(present={"DEEPSEEK_BASE_URL"})
        self.row.env_vars = ("ADMIN_TOKEN",)
        with self.assertRaises(access.Unavailable):
            self.plan()
    def test_link_requires_a_real_destination_route_and_no_vault_redirect(self):
        with self.assertRaises(access.Unavailable):
            self.plan(link=True)
        self.target["notes"] = {"provider": "deepseek"}
        with self.assertRaises(access.Unavailable):
            self.plan(link=True)
        self.target["auxiliary"] = copy.deepcopy(self.source["auxiliary"])
        self.assertTrue(self.plan(link=True))
        self.target["secrets"]["onepassword"]["env"]["DEEPSEEK_BASE_URL"] = "op://TestVault/Server/endpoint"
        with self.assertRaises(access.Unavailable):
            self.plan(link=True)


class RealStockHermesProviderAccessTests(unittest.TestCase):
    def _setup_profiles(self, root, *, src_env="", dst_env="", src_cfg="", dst_cfg=""):
        from pathlib import Path
        root = Path(root)
        (root / "profiles" / "studio").mkdir(parents=True)
        (root / "profiles" / "worker").mkdir(parents=True)
        (root / "config.yaml").write_text("model:\n  provider: openai-codex\n  default: gpt-6.3\n")
        (root / "profiles" / "studio" / "config.yaml").write_text(
            src_cfg or "model:\n  provider: deepseek\n  default: deepseek-v4\n"
        )
        (root / "profiles" / "worker" / "config.yaml").write_text(
            dst_cfg or "model:\n  provider: deepseek\n  default: deepseek-v4\n"
        )
        if src_env:
            (root / "profiles" / "studio" / ".env").write_text(src_env)
        if dst_env:
            (root / "profiles" / "worker" / ".env").write_text(dst_env)
        return root / "profiles" / "studio", root / "profiles" / "worker"

    def test_stock_hermes_env_copy_and_no_secret_leak(self):
        import os
        import tempfile
        import types
        from pathlib import Path
        from unittest import mock
        from hermes_cli import config as hconfig
        from hermes_constants import reset_hermes_home_override, set_hermes_home_override
        from core import writer

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src, dst = self._setup_profiles(root, src_env="DEEPSEEK_API_KEY=sk-real-fixture-secret-12345\n")
            prev_root = os.environ.get("HERMES_HOME")
            os.environ["HERMES_HOME"] = str(root)
            tok = set_hermes_home_override(dst)
            try:
                src_mtime = writer._version_token(hconfig.ConfigStore.for_home(src).cas_version())
                dst_mtime = writer._version_token(hconfig.ConfigStore.active().cas_version())
                ctx = types.SimpleNamespace(
                    sdk_profiles=lambda: (["default", "studio", "worker"], "worker"),
                    models=types.SimpleNamespace(providers=lambda: []),
                )
                with mock.patch("hermes_constants.get_default_hermes_root", return_value=root), \
                     mock.patch("hermes_constants.named_profile_is_live", return_value=True), \
                     mock.patch("agent.secret_scope.get_secret", return_value=None):
                    preview = access.provider_access(ctx, {
                        "action": "preview", "source": "studio", "profile": "worker",
                        "source_mtime": src_mtime, "expected_mtime": dst_mtime,
                        "providers": ["deepseek"],
                    })
                    self.assertTrue(preview.get("ok"), preview)
                    self.assertEqual(preview["mechanism"], "env")
                    self.assertNotIn("sk-real-fixture-secret", repr(preview))
                    self.assertNotIn("DEEPSEEK_API_KEY", repr(preview))

                    linked = access.provider_access(ctx, {
                        "action": "link", "source": "studio", "profile": "worker",
                        "source_mtime": src_mtime, "expected_mtime": dst_mtime,
                        "providers": ["deepseek"], "mechanism": "env",
                    })
                    self.assertTrue(linked.get("ok"), linked)
                    self.assertEqual(linked["mechanism"], "env")
                    self.assertNotIn("sk-real-fixture-secret", repr(linked))
                    self.assertEqual(hconfig.load_env().get("DEEPSEEK_API_KEY"), "sk-real-fixture-secret-12345")

                    # Existing destination key must never be overwritten.
                    again = access.provider_access(ctx, {
                        "action": "preview", "source": "studio", "profile": "worker",
                        "source_mtime": src_mtime, "expected_mtime": writer.get_config_mtime_token(),
                        "providers": ["deepseek"],
                    })
                    self.assertFalse(again.get("ok"))
            finally:
                reset_hermes_home_override(tok)
                if prev_root is None:
                    os.environ.pop("HERMES_HOME", None)
                else:
                    os.environ["HERMES_HOME"] = prev_root

    def test_bare_isolated_profile_can_reenable_default_oauth_inheritance(self):
        import os
        import tempfile
        import types
        from pathlib import Path
        from unittest import mock
        from hermes_cli import config as hconfig
        from hermes_constants import get_hermes_home, reset_hermes_home_override, set_hermes_home_override
        from core import writer

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src, dst = self._setup_profiles(
                root,
                src_cfg="model:\n  provider: openai-codex\n  default: gpt-6.3\n",
                dst_cfg="auth:\n  inherit_default_logins: false\nmodel:\n  provider: openai-codex\n  default: gpt-6.3\n",
            )
            prev_root = os.environ.get("HERMES_HOME")
            os.environ["HERMES_HOME"] = str(root)
            tok = set_hermes_home_override(dst)
            try:
                src_mtime = writer._version_token(hconfig.ConfigStore.for_home(src).cas_version())
                dst_mtime = writer._version_token(hconfig.ConfigStore.active().cas_version())
                def providers_for_home():
                    if Path(get_hermes_home()).resolve() == root.resolve():
                        return [types.SimpleNamespace(id="openai-codex")]
                    return []
                ctx = types.SimpleNamespace(
                    sdk_profiles=lambda: (["default", "studio", "worker"], "worker"),
                    models=types.SimpleNamespace(providers=providers_for_home),
                )
                with mock.patch("hermes_constants.get_default_hermes_root", return_value=root), \
                     mock.patch("hermes_constants.named_profile_is_live", return_value=True):
                    preview = access.provider_access(ctx, {
                        "action": "preview", "source": "studio", "profile": "worker",
                        "source_mtime": src_mtime, "expected_mtime": dst_mtime,
                        "providers": ["openai-codex"],
                    })
                    self.assertTrue(preview.get("ok"), preview)
                    self.assertEqual(preview["mechanism"], "inherit")
                    linked = access.provider_access(ctx, {
                        "action": "link", "source": "studio", "profile": "worker",
                        "source_mtime": src_mtime, "expected_mtime": dst_mtime,
                        "providers": ["openai-codex"], "mechanism": "inherit",
                    })
                    self.assertTrue(linked.get("ok"), linked)
                    after = hconfig.ConfigStore.active().read("raw", on_error="raise", backup=False)
                    self.assertIs(after["auth"]["inherit_default_logins"], True)
            finally:
                reset_hermes_home_override(tok)
                if prev_root is None:
                    os.environ.pop("HERMES_HOME", None)
                else:
                    os.environ["HERMES_HOME"] = prev_root


if __name__ == "__main__":
    unittest.main()
