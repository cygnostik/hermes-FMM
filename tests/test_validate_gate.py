"""Hermes plugin validation gate, desktop surface lint, and catalog structural checks."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

PLUGIN_ROOT = Path(__file__).resolve().parent.parent

ALLOWED_DESKTOP_IMPORTS = {
    "@hermes/plugin-sdk",
    "react",
    "react/jsx-runtime",
}
IMPORT_SPECIFIER_RE = re.compile(
    r"""^\s*import\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']""",
    re.MULTILINE,
)
DYNAMIC_IMPORT_RE = re.compile(r"""\bimport\s*\(\s*["']([^"']+)["']""")
HEX_COLOR_RE = re.compile(r"#[0-9a-fA-F]{3,8}\b")
FORBIDDEN_DESKTOP_PATTERNS = (
    re.compile(r"\beval\s*\("),
    re.compile(r"\bnew\s+Function\s*\("),
    re.compile(r"<script\b", re.IGNORECASE),
    re.compile(r"""createElement\s*\(\s*["']script["']"""),
    re.compile(r"\bwebview\b"),
    re.compile(r"MutationObserver"),
)
REVIEW_DESKTOP_PATTERNS = (
    re.compile(r"\b(?:window|globalThis|self)\.hermesDesktop\b"),
    re.compile(r"\[data-(?:slot|tour|sidebar|testid|tree-|pane-host|titlebar-cluster)"),
)


def _find_hermes_bin() -> str | None:
    found = shutil.which("hermes")
    if found:
        return found
    candidate = Path.home() / ".local" / "bin" / "hermes"
    if candidate.is_file():
        return str(candidate)
    return None


class TestValidateGate(unittest.TestCase):
    def test_hermes_plugins_validate_and_doctor(self) -> None:
        hermes_bin = _find_hermes_bin()
        if not hermes_bin:
            self.skipTest("hermes CLI not found on PATH")

        val_proc = subprocess.run(
            [hermes_bin, "plugins", "validate", str(PLUGIN_ROOT), "--install-deps", "--json"],
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
        self.assertEqual(
            val_proc.returncode,
            0,
            f"hermes plugins validate failed:\nSTDOUT:\n{val_proc.stdout}\nSTDERR:\n{val_proc.stderr}",
        )
        payload = json.loads(val_proc.stdout)
        self.assertTrue(payload.get("ok"), f"validate ok!=True: {payload}")
        self.assertEqual(
            payload.get("warnings", []),
            [],
            f"validate emitted warnings: {payload.get('warnings')}",
        )
        for check in payload.get("checks", []):
            self.assertTrue(check.get("ok"), f"Check failed: {check}")
        isolation = payload.get("isolation", {})
        self.assertEqual(isolation.get("verdict"), "host", f"Isolation verdict: {isolation}")
        self.assertTrue(isolation.get("host_ready"), f"Isolation host_ready: {isolation}")

        doc_proc = subprocess.run(
            [hermes_bin, "plugins", "doctor", "--ci", str(PLUGIN_ROOT)],
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
        self.assertEqual(
            doc_proc.returncode,
            0,
            f"hermes plugins doctor --ci failed:\nSTDOUT:\n{doc_proc.stdout}\nSTDERR:\n{doc_proc.stderr}",
        )
        combined = (doc_proc.stdout + "\n" + doc_proc.stderr).lower()
        self.assertNotIn("warning:", combined)
        self.assertNotIn("error:", combined)

    def test_desktop_bundle_static_checks_when_present(self) -> None:
        bundle_path = PLUGIN_ROOT / "desktop" / "plugin.js"
        if not bundle_path.exists():
            self.skipTest("desktop/plugin.js not built yet (M3)")

        content = bundle_path.read_text(encoding="utf-8")
        self.assertLess(bundle_path.stat().st_size, 1024 * 1024)

        static_imports = set(IMPORT_SPECIFIER_RE.findall(content))
        dynamic_imports = set(DYNAMIC_IMPORT_RE.findall(content))
        all_imports = static_imports | dynamic_imports
        disallowed = all_imports - ALLOWED_DESKTOP_IMPORTS
        self.assertEqual(
            disallowed,
            set(),
            f"Disallowed imports in desktop/plugin.js: {sorted(disallowed)}",
        )

        hex_hits = HEX_COLOR_RE.findall(content)
        self.assertEqual(
            hex_hits,
            [],
            f"Hardcoded hex color literals found in desktop/plugin.js: {hex_hits[:10]}",
        )

        for pat in FORBIDDEN_DESKTOP_PATTERNS:
            self.assertIsNone(
                pat.search(content),
                f"Forbidden desktop SDK pattern matched: {pat.pattern}",
            )
        for pat in REVIEW_DESKTOP_PATTERNS:
            self.assertIsNone(
                pat.search(content),
                f"Review-flagged desktop SDK pattern matched: {pat.pattern}",
            )

    def test_catalog_entry_structural_schema_when_present(self) -> None:
        catalog_path = PLUGIN_ROOT / "plugin-catalog" / "fleet-model-matrix.yaml"
        if not catalog_path.exists():
            self.skipTest("plugin-catalog/fleet-model-matrix.yaml not created yet (M4)")

        try:
            import yaml  # type: ignore[import-untyped]
        except ImportError:
            self.skipTest("PyYAML not available to parse catalog YAML")

        entry = yaml.safe_load(catalog_path.read_text(encoding="utf-8"))
        manifest = yaml.safe_load((PLUGIN_ROOT / "plugin.yaml").read_text(encoding="utf-8"))

        self.assertIsInstance(entry, dict)
        for req_key in (
            "name",
            "title",
            "repo",
            "sha",
            "description",
            "maintainer",
            "tier",
            "category",
            "requires_hermes",
            "version",
            "image",
            "screenshots",
            "capabilities",
        ):
            self.assertIn(req_key, entry, f"Missing catalog key '{req_key}'")

        self.assertEqual(entry["name"], manifest["name"])
        self.assertEqual(entry["version"], manifest["version"])
        self.assertEqual(entry["requires_hermes"], manifest["requires_hermes"])
        self.assertIn("Disclosure —", entry["description"])
        caps = entry["capabilities"]
        self.assertEqual(caps.get("provides_tools"), manifest["provides_tools"])
        self.assertEqual(caps.get("provides_hooks"), manifest["provides_hooks"])
        self.assertEqual(caps.get("provides_middleware", []), [])
        self.assertEqual(caps.get("requires_env"), manifest["requires_env"])


if __name__ == "__main__":
    unittest.main()
