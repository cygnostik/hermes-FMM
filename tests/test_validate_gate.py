"""Hermes plugin validation gate, desktop surface lint, and catalog structural checks."""

from __future__ import annotations

import json
import re
import shutil
import struct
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
        media_root = f"{entry['repo']}/releases/download/v{manifest['version']}/"
        self.assertEqual(entry["image"], media_root + "catalog-banner-1200x600.webp")
        self.assertEqual(entry["screenshots"], [
            media_root + name for name in (
                "01-matrix-overview-dark.png", "02-fleet-diff-preview.png",
                "03-moa-and-delegation-editor.png", "04-light-theme.png",
            )
        ])
        caps = entry["capabilities"]
        self.assertEqual(caps.get("provides_tools"), manifest["provides_tools"])
        self.assertEqual(caps.get("provides_hooks"), manifest["provides_hooks"])
        self.assertEqual(caps.get("provides_middleware", []), [])
        self.assertEqual(caps.get("requires_env"), manifest["requires_env"])

    def test_catalog_media_dimensions_and_safe_band(self) -> None:
        shots_dir = PLUGIN_ROOT / "docs" / "screenshots"
        expected_dims = {
            "banner-1200x600.png": (1200, 600),
            "catalog-banner-1200x600.png": (1200, 600),
            "01-matrix-overview-dark.png": (2880, 1800),
            "02-fleet-diff-preview.png": (2880, 1800),
            "03-moa-and-delegation-editor.png": (2880, 1800),
            "04-light-theme.png": (2880, 1800),
        }
        for filename, (exp_w, exp_h) in expected_dims.items():
            path = shots_dir / filename
            self.assertTrue(path.is_file(), f"Missing media asset: {path}")
            raw = path.read_bytes()
            self.assertEqual(raw[:8], b"\x89PNG\r\n\x1a\n", f"Invalid PNG header: {filename}")
            width, height = struct.unpack(">II", raw[16:24])
            self.assertEqual((width, height), (exp_w, exp_h), f"Unexpected PNG dimensions for {filename}")

        readme_text = (PLUGIN_ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("docs/screenshots/banner-1200x600.png", readme_text)

        catalog_path = PLUGIN_ROOT / "plugin-catalog" / "fleet-model-matrix.yaml"
        if catalog_path.is_file():
            webp = (shots_dir / "catalog-banner-1200x600.webp").read_bytes()
            self.assertEqual(webp[:4], b"RIFF")
            self.assertEqual(webp[8:12], b"WEBP")

        try:
            from PIL import Image  # type: ignore[import-untyped]
        except ImportError:
            return

        # Shared Hermes Marketplace safe band surviving 360x180 card, 1134x359 wide-hero,
        # 900x359 medium-hero, and 390x194 narrow-hero centered object-fit: cover crops.
        safe_left, safe_top, safe_right, safe_bottom = 60, 130, 1140, 470
        im = Image.open(shots_dir / "catalog-banner-1200x600.webp").convert("RGB")
        self.assertEqual(im.size, (1200, 600))
        w, h = im.size
        px = im.load()
        fg_rows = [y for y in range(h) if any(max(px[x, y]) > 65 for x in range(w))]
        fg_cols = [x for x in range(w) if any(max(px[x, y]) > 65 for y in range(h))]
        self.assertTrue(fg_rows and fg_cols, "Catalog banner has no detectable foreground content")
        self.assertGreaterEqual(min(fg_cols), safe_left)
        self.assertLessEqual(max(fg_cols), safe_right)
        self.assertGreaterEqual(min(fg_rows), safe_top)
        self.assertLessEqual(max(fg_rows), safe_bottom)


if __name__ == "__main__":
    unittest.main()
