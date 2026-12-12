"""Unit tests for core.schema and core.diff_engine."""

from __future__ import annotations

import copy
import unittest
from unittest import mock

import core.schema as schema_mod
from core.diff_engine import build_diff_summary, compute_section_patch
from core.schema import (
    AUX_CATEGORIES,
    BUILTIN_AUX_SLOTS,
    EFFORT_LADDER,
    RETIRED_AUX_SLOTS,
    capture_pack_from_config,
    normalize_auxiliary,
    normalize_delegation,
    normalize_moa,
    normalize_pack,
    reset_aux_slot_to_auto,
    strip_secrets,
    validate_auxiliary,
    validate_delegation,
    validate_moa,
    validate_pack,
    validate_thinking_effort,
)


def _valid_moa_block() -> dict:
    return {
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
                    },
                    {
                        "provider": "google-ai-ultra",
                        "model": "gemini-4-hydrogen",
                        "reasoning_effort": "xhigh",
                        "enabled": True,
                    },
                ],
                "aggregator": {
                    "provider": "google-ai-ultra",
                    "model": "gemini-4-carbon",
                    "reasoning_effort": "high",
                },
                "reference_temperature": 0.2,
                "aggregator_temperature": 0.1,
                "reference_timeout": 45.0,
                "degraded_reference_policy": "loud",
                "fanout": {"mode": "every_n", "n": 3},
            }
        },
    }


def _valid_delegation_block() -> dict:
    return {
        "backend": "model_map",
        "provider": "auto",
        "model": "",
        "max_concurrent_children": 6,
        "backends": {
            "model_map": {
                "default": "Research",
                "active_preset": "fleet-prod",
                "options": [
                    {
                        "name": "Research",
                        "description": "Deep synthesis and citation.",
                        "provider": "google-ai-ultra",
                        "model": "gemini-4-hydrogen",
                        "reasoning_effort": "xhigh",
                        "service_tier": "normal",
                        "custom_tag": "keep-me",
                    },
                    {
                        "name": "Terra",
                        "description": "Fast GUI and visual verification.",
                        "provider": "openrouter",
                        "model": "gpt-6.1-terra",
                        "daybreak": True,
                        "service_tier": "fast",
                        "fallback_providers": [
                            {"provider": "openrouter", "model": "openai/gpt-5-mini"}
                        ],
                    },
                ],
                "presets": [
                    {
                        "name": "fleet-prod",
                        "default": "Research",
                        "options": [
                            {
                                "name": "Research",
                                "description": "Deep synthesis and citation.",
                                "provider": "google-ai-ultra",
                                "model": "gemini-4-hydrogen",
                                "reasoning_effort": "high",
                            }
                        ],
                    }
                ],
            },
            "profile_routes": {
                "default": "drone",
                "profiles": [
                    {"name": "drone", "description": "Fast research helper."}
                ],
            },
        },
    }


class TestAuxiliarySchema(unittest.TestCase):
    def test_19_builtin_slots_and_categories(self) -> None:
        self.assertEqual(len(BUILTIN_AUX_SLOTS), 19)
        cat_union = [slot for group in AUX_CATEGORIES.values() for slot in group]
        self.assertEqual(len(cat_union), 19)
        self.assertEqual(set(cat_union), set(BUILTIN_AUX_SLOTS))

    def test_retired_slots_stripped_and_plugin_tasks_preserved(self) -> None:
        raw_aux = {
            "transient_retries": 3,
            "free_only": True,
            "openrouter_model": "openai/gpt-5-mini",
            "stream_only_base_urls": ["https://stream.example.com/v1"],
            "web_extract": {"provider": "openrouter", "model": "foo"},
            "session_search": {"provider": "openrouter", "model": "bar"},
            "skills_hub": {"provider": "openrouter", "model": "baz"},
            "custom_plugin_task_1": {
                "provider": "openai-codex",
                "model": "gpt-6-luna",
                "timeout": 45,
            },
            "vision": {
                "provider": "google-ai-ultra",
                "model": "gemini-4-carbon",
                "download_timeout": 20,
                "api_key": "sk-literal-secret",
            },
            "compression": {
                "provider": "openai-codex",
                "model": "gpt-6-luna-900k",
                "no_progress_timeout": 90,
                "reasoning_effort": "low",
            },
            "review": {
                "provider": "openai-codex",
                "model": "gpt-6.1-sol",
                "api_mode": "codex_responses",
            },
            "title_generation": {
                "enabled": True,
                "model_upgrade_enabled": False,
                "prefer_fast_model": True,
                "language": "en",
                "provider": "auto",
            },
            "background_review": {
                "enabled": True,
                "max_input_tokens": 32000,
                "provider": "auto",
            },
        }
        issues = validate_auxiliary(raw_aux)
        self.assertEqual([i for i in issues if i.severity == "error"], [])

        norm = normalize_auxiliary(raw_aux)
        for retired in RETIRED_AUX_SLOTS:
            self.assertNotIn(retired, norm)
        self.assertIn("custom_plugin_task_1", norm)
        self.assertEqual(norm["vision"]["api_key"], "")
        self.assertEqual(norm["vision"]["download_timeout"], 20)
        self.assertEqual(norm["compression"]["no_progress_timeout"], 90)
        self.assertEqual(norm["review"]["api_mode"], "codex_responses")

    def test_reset_to_auto_preserves_operational_keys(self) -> None:
        reset_vision = reset_aux_slot_to_auto(
            "vision",
            {
                "provider": "google-ai-ultra",
                "model": "gemini-4-carbon",
                "base_url": "https://custom.endpoint",
                "timeout": 90,
                "download_timeout": 42,
                "api_key": "${VISION_KEY}",
            },
        )
        self.assertEqual(reset_vision["provider"], "auto")
        self.assertEqual(reset_vision["model"], "")
        self.assertEqual(reset_vision["base_url"], "")
        self.assertEqual(reset_vision["timeout"], 90)
        self.assertEqual(reset_vision["download_timeout"], 42)
        self.assertEqual(reset_vision["api_key"], "${VISION_KEY}")

        reset_title = reset_aux_slot_to_auto(
            "title_generation",
            {
                "provider": "openai-codex",
                "model": "gpt-6-luna",
                "enabled": False,
                "prefer_fast_model": True,
                "model_upgrade_enabled": False,
                "language": "es",
            },
        )
        self.assertEqual(reset_title["provider"], "auto")
        self.assertFalse(reset_title["enabled"])
        self.assertTrue(reset_title["prefer_fast_model"])
        self.assertFalse(reset_title["model_upgrade_enabled"])
        self.assertEqual(reset_title["language"], "es")

    def test_rejects_non_empty_reasoning_on_moa_aux_and_bad_retries(self) -> None:
        issues = validate_auxiliary(
            {
                "transient_retries": True,
                "moa_reference": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna",
                    "reasoning_effort": "high",
                },
                "moa_aggregator": {
                    "provider": "google-ai-ultra",
                    "model": "gemini-4-carbon",
                    "reasoning_effort": "low",
                },
            }
        )
        codes = {i.code for i in issues if i.severity == "error"}
        self.assertIn("invalid_transient_retries", codes)
        self.assertIn("moa_aux_reasoning_effort_forbidden", codes)

        ok_issues = validate_auxiliary(
            {
                "moa_reference": {"provider": "auto", "reasoning_effort": False},
                "moa_aggregator": {"provider": "auto", "reasoning_effort": ""},
            }
        )
        self.assertEqual(ok_issues, [])

    def test_effort_ladder_always_includes_none_and_voice_chat_false_normalizes(self) -> None:
        live_hermes_efforts = ("minimal", "low", "medium", "high", "xhigh", "max", "ultra")
        rebuilt = schema_mod._build_effort_ladder(live_hermes_efforts)
        self.assertIn("none", rebuilt)
        self.assertIn("none", EFFORT_LADDER)
        with mock.patch.object(schema_mod, "EFFORT_LADDER", rebuilt):
            raw_aux = {
                "voice_chat": {
                    "provider": "auto",
                    "model": "",
                    "reasoning_effort": False,
                }
            }
            self.assertEqual(
                [i for i in validate_auxiliary(raw_aux) if i.severity == "error"],
                [],
            )
            norm = normalize_auxiliary(raw_aux)
            self.assertEqual(norm["voice_chat"]["reasoning_effort"], "none")
            self.assertEqual(
                [i for i in validate_auxiliary(norm) if i.severity == "error"],
                [],
            )


class TestThinkingEffortBounds(unittest.TestCase):
    def test_gemini4_bounds(self) -> None:
        self.assertEqual(
            validate_thinking_effort("google-ai-ultra", "gemini-4-hydrogen", "xhigh"),
            [],
        )
        self.assertEqual(
            validate_thinking_effort("google-ai-ultra", "gemini-4-neon-exp", "xhigh"),
            [],
        )
        for bad in ("none", "minimal", "max", "ultra"):
            issues = validate_thinking_effort("google-ai-ultra", "gemini-4-hydrogen", bad)
            self.assertTrue(issues, f"Expected error for hydrogen {bad}")

        for bad in ("none", "minimal", "xhigh", "max"):
            issues = validate_thinking_effort("google-ai-ultra", "gemini-4-carbon", bad)
            self.assertTrue(issues, f"Expected error for carbon {bad}")
            issues_argon = validate_thinking_effort("vertex", "google/gemini-4-argon", bad)
            self.assertTrue(issues_argon, f"Expected error for argon {bad}")

        self.assertEqual(
            validate_thinking_effort("google-ai-ultra", "gemini-4-carbon", "high"),
            [],
        )

    def test_codex_bounds(self) -> None:
        for model in ("gpt-6-astra", "gpt-6.1-sol", "gpt-6.2-mini"):
            self.assertEqual(validate_thinking_effort("openai-codex", model, "max"), [])
            self.assertEqual(validate_thinking_effort("openai-codex", model, "low"), [])
            self.assertTrue(validate_thinking_effort("openai-codex", model, "none"))
            self.assertTrue(validate_thinking_effort("openai-codex", model, "minimal"))

        for model in ("gpt-5.6-codex", "gpt-6-sol", "gpt-6-luna-900k", "gpt-daybreak-blue"):
            self.assertEqual(validate_thinking_effort("openai-codex", model, "none"), [])
            self.assertEqual(validate_thinking_effort("openai-codex", model, "max"), [])
            self.assertTrue(validate_thinking_effort("openai-codex", model, "minimal"))

        # Legacy codex rejects minimal and max
        self.assertEqual(validate_thinking_effort("openai-codex", "gpt-5.2-codex", "xhigh"), [])
        self.assertTrue(validate_thinking_effort("openai-codex", "gpt-5.2-codex", "minimal"))
        self.assertTrue(validate_thinking_effort("openai-codex", "gpt-5.2-codex", "max"))


class TestDelegationAndMoaSchema(unittest.TestCase):
    def test_delegation_normalization_and_list_presets_check(self) -> None:
        raw = _valid_delegation_block()
        issues = validate_delegation(raw)
        self.assertEqual([i for i in issues if i.severity == "error"], [])

        norm = normalize_delegation(raw)
        self.assertEqual(norm["provider"], "")
        terra = [o for o in norm["backends"]["model_map"]["options"] if o["name"] == "Terra"][0]
        self.assertEqual(terra["provider"], "openai-codex")
        research = [o for o in norm["backends"]["model_map"]["options"] if o["name"] == "Research"][0]
        self.assertEqual(research["custom_tag"], "keep-me")
        self.assertIsInstance(norm["backends"]["model_map"]["presets"], list)

        bad_presets = copy.deepcopy(raw)
        bad_presets["backends"]["model_map"]["presets"] = {"fleet-prod": {"options": []}}
        bad_issues = validate_delegation(bad_presets)
        self.assertIn(
            "invalid_model_map_presets_type",
            {i.code for i in bad_issues if i.severity == "error"},
        )

    def test_moa_dict_presets_recursive_rejection_fanout_and_flattened(self) -> None:
        raw = _valid_moa_block()
        self.assertEqual([i for i in validate_moa(raw) if i.severity == "error"], [])
        norm = normalize_moa(raw)
        self.assertIsInstance(norm["presets"], dict)
        self.assertEqual(norm["presets"]["default"]["fanout"], "every_n:3")
        # Flattened compatibility keys populated from default_preset
        self.assertEqual(norm["fanout"], "every_n:3")
        self.assertEqual(norm["aggregator"]["model"], "gemini-4-carbon")
        self.assertEqual(len(norm["reference_models"]), 2)

        # Collapse every_n:1 -> per_iteration
        raw_n1 = copy.deepcopy(raw)
        raw_n1["presets"]["default"]["fanout"] = {"mode": "every_n", "n": 1}
        self.assertEqual(normalize_moa(raw_n1)["fanout"], "per_iteration")

        # List-shaped moa.presets rejected
        bad_list = copy.deepcopy(raw)
        bad_list["presets"] = [raw["presets"]["default"]]
        self.assertIn(
            "invalid_moa_presets_type",
            {i.code for i in validate_moa(bad_list) if i.severity == "error"},
        )

        # Recursive MoA rejected on reference_models and aggregator
        rec_ref = copy.deepcopy(raw)
        rec_ref["presets"]["default"]["reference_models"][0]["provider"] = "MoA"
        self.assertIn(
            "recursive_moa_forbidden",
            {i.code for i in validate_moa(rec_ref) if i.severity == "error"},
        )

        rec_agg = copy.deepcopy(raw)
        rec_agg["presets"]["default"]["aggregator"]["provider"] = "moa"
        self.assertIn(
            "recursive_moa_forbidden",
            {i.code for i in validate_moa(rec_agg) if i.severity == "error"},
        )


class TestSecretStrippingAndDiffEngine(unittest.TestCase):
    def test_strip_secrets_and_capture_pack_defaults(self) -> None:
        cfg = {
            "agent": {"max_turns": 20},
            "model": {"default": "gpt-6.1-sol", "provider": "openai-codex", "api_key": "sk-main"},
            "fallback_providers": [{"provider": "openrouter", "model": "x", "api_key": "sk-fb"}],
            "providers": {
                "custom-vllm": {
                    "api": "openai",
                    "base_url": "http://localhost:8000/v1",
                    "key_env": "MY_VLLM_KEY",
                    "api_key": "sk-raw-provider",
                    "headers": {
                        "Authorization": "Bearer raw-secret-token",
                        "X-Custom": "safe-value",
                    },
                }
            },
            "auxiliary": {
                "vision": {
                    "provider": "google-ai-ultra",
                    "model": "gemini-4-carbon",
                    "api_key": "sk-vision-raw",
                },
                "approval": {
                    "provider": "openrouter",
                    "model": "openai/gpt-5-mini",
                    "api_key": "${OPENROUTER_API_KEY}",
                },
                "web_extract": {"provider": "openrouter", "model": "old"},
            },
            "delegation": _valid_delegation_block(),
            "moa": _valid_moa_block(),
        }

        pack = capture_pack_from_config(cfg, name="fleet-prod", title="Fleet Prod")
        self.assertEqual([i for i in validate_pack(pack) if i.severity == "error"], [])
        self.assertNotIn("model", pack)
        self.assertNotIn("fallback_providers", pack)
        self.assertNotIn("providers", pack)
        self.assertNotIn("web_extract", pack["auxiliary"])
        self.assertEqual(pack["auxiliary"]["vision"]["api_key"], "")
        self.assertEqual(pack["auxiliary"]["approval"]["api_key"], "${OPENROUTER_API_KEY}")

        # Opt-in providers stub strips api_key and Authorization header while keeping key_env
        pack_with_prov = capture_pack_from_config(
            cfg,
            name="fleet-with-prov",
            scope={"auxiliary": True, "delegation": True, "moa": True, "providers": True},
        )
        stub = pack_with_prov["providers"]["custom-vllm"]
        self.assertEqual(stub["key_env"], "MY_VLLM_KEY")
        self.assertNotIn("api_key", stub)
        self.assertNotIn("Authorization", stub["headers"])
        self.assertEqual(stub["headers"]["X-Custom"], "safe-value")

    def test_replace_deletes_omitted_presets_and_preserves_target_secrets(self) -> None:
        current_raw = {
            "agent": {"max_turns": 40},
            "auxiliary": {
                "vision": {
                    "provider": "google-ai-ultra",
                    "model": "old-vision",
                    "api_key": "sk-target-vision-key",
                    "download_timeout": 55,
                }
            },
            "delegation": {
                "backend": "model_map",
                "provider": "",
                "api_key": "sk-target-del-key",
                "backends": {
                    "model_map": {
                        "default": "DeletedRoute",
                        "active_preset": "legacy-preset",
                        "options": [
                            {
                                "name": "Research",
                                "description": "Old desc",
                                "provider": "google-ai-ultra",
                                "model": "gemini-4-hydrogen",
                                "api_key": "sk-target-route-key",
                            },
                            {
                                "name": "DeletedRoute",
                                "description": "Should be removed on replace",
                                "provider": "openrouter",
                                "model": "legacy/model",
                            },
                        ],
                        "presets": [
                            {
                                "name": "legacy-preset",
                                "default": "DeletedRoute",
                                "options": [
                                    {
                                        "name": "DeletedRoute",
                                        "description": "Old",
                                        "provider": "openrouter",
                                        "model": "legacy/model",
                                    }
                                ],
                            }
                        ],
                    },
                    "custom_backend": {"foo": "bar"},
                },
            },
            "moa": {
                "default_preset": "old_preset",
                "active_preset": "old_preset",
                "privacy_filter": "full",
                "save_traces": True,
                "trace_dir": "/tmp/moa-traces",
                "presets": {
                    "old_preset": _valid_moa_block()["presets"]["default"],
                    "default": _valid_moa_block()["presets"]["default"],
                },
            },
        }

        pack = normalize_pack(
            {
                "version": 1,
                "name": "prod-pack",
                "scope": {"auxiliary": True, "delegation": True, "moa": True},
                "merge_mode": {"auxiliary": "patch", "delegation": "replace", "moa": "replace"},
                "auxiliary": {
                    "vision": {
                        "provider": "google-ai-ultra",
                        "model": "gemini-4-carbon",
                        "api_key": "",
                    }
                },
                "delegation": _valid_delegation_block(),
                "moa": _valid_moa_block(),
            }
        )

        next_raw, diff = compute_section_patch(current_raw, pack)

        # Unrelated top-level and sibling operational keys preserved
        self.assertEqual(next_raw["agent"], {"max_turns": 40})
        self.assertTrue(next_raw["moa"]["save_traces"])
        self.assertEqual(next_raw["moa"]["trace_dir"], "/tmp/moa-traces")
        self.assertEqual(
            next_raw["delegation"]["backends"]["custom_backend"], {"foo": "bar"}
        )

        # Existing target api_keys preserved when pack has ""
        self.assertEqual(next_raw["auxiliary"]["vision"]["api_key"], "sk-target-vision-key")
        self.assertEqual(next_raw["auxiliary"]["vision"]["download_timeout"], 55)
        self.assertEqual(next_raw["delegation"]["api_key"], "sk-target-del-key")
        res_opt = [
            o
            for o in next_raw["delegation"]["backends"]["model_map"]["options"]
            if o["name"] == "Research"
        ][0]
        self.assertEqual(res_opt["api_key"], "sk-target-route-key")

        # Replace authoritatively removes deleted MoA presets & deleted model_map routes/presets
        self.assertEqual(list(next_raw["moa"]["presets"].keys()), ["default"])
        self.assertNotIn("old_preset", next_raw["moa"]["presets"])

        mm_opt_names = [
            o["name"] for o in next_raw["delegation"]["backends"]["model_map"]["options"]
        ]
        self.assertEqual(mm_opt_names, ["Research", "Terra"])
        self.assertNotIn("DeletedRoute", mm_opt_names)
        mm_preset_names = [
            p["name"] for p in next_raw["delegation"]["backends"]["model_map"]["presets"]
        ]
        self.assertEqual(mm_preset_names, ["fleet-prod"])

        # Diff summary detects removed preset/route and never leaks target secrets
        removed_paths = {item["path"] for item in diff["removed"]}
        self.assertIn("moa.presets.old_preset", removed_paths)
        self.assertIn("delegation.backends.model_map.options.DeletedRoute", removed_paths)
        self.assertNotIn("sk-target-vision-key", str(diff))
        self.assertNotIn("sk-target-route-key", str(diff))

    def test_build_diff_summary_deterministic_and_secret_free(self) -> None:
        before = {
            "auxiliary": {
                "vision": {"provider": "openrouter", "model": "a", "api_key": "sk-secret-1"}
            }
        }
        after = {
            "auxiliary": {
                "vision": {"provider": "openai-codex", "model": "b", "api_key": "sk-secret-2"}
            }
        }
        diff = build_diff_summary(before, after, {"auxiliary": True, "delegation": False, "moa": False})
        self.assertEqual(diff["total_changes"], 1)
        self.assertNotIn("sk-secret-1", str(diff))
        self.assertNotIn("sk-secret-2", str(diff))

    def test_capture_pack_from_fresh_profile_with_empty_moa_presets(self) -> None:
        fresh_cfg = {
            "auxiliary": {
                "vision": {"provider": "auto", "model": "", "reasoning_effort": ""},
                "voice_chat": {"provider": "auto", "model": "", "reasoning_effort": False},
            },
            "delegation": {"backend": "default", "model": "", "provider": ""},
            "moa": {
                "default_preset": "",
                "active_preset": "",
                "privacy_filter": "",
                "presets": {},
            },
        }
        pack = capture_pack_from_config(fresh_cfg, name="fresh-profile")
        self.assertFalse(pack["scope"]["moa"])
        self.assertNotIn("moa", pack)
        issues = validate_pack(pack)
        self.assertEqual([i for i in issues if i.severity == "error"], [])

        # Even if an empty moa dict is present while scope.moa is False, validate_pack passes
        pack_with_empty_moa = copy.deepcopy(pack)
        pack_with_empty_moa["moa"] = {"default_preset": "", "active_preset": "", "presets": {}}
        self.assertEqual(
            [i for i in validate_pack(pack_with_empty_moa) if i.severity == "error"],
            [],
        )

    def test_capture_live_default_profile_with_minimal_effort_and_custom_slots(self) -> None:
        """Real @default config with minimal effort on gpt-6-luna-900k, custom plugin aux slots,
        16 model_map routes, and spaced MoA preset names validates with 0 errors and saves cleanly."""
        import tempfile
        from pathlib import Path
        from core import storage

        live_default_cfg = {
            "model": {
                "provider": "google-ai-ultra",
                "default": "gemini-4-hydrogen",
                "reasoning_effort": "high",
            },
            "auxiliary": {
                "compression": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna-900k",
                    "reasoning_effort": "minimal",
                },
                "title_generation": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna",
                    "reasoning_effort": "minimal",
                },
                "hermes_switchyard_writer": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna",
                },
                "hermes_mini_narration": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna",
                },
                "alchemy_task_checkpoint": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna",
                },
            },
            "delegation": {
                "backend": "model_map",
                "max_iterations": 185,
                "max_spawn_depth": 2,
                "backends": {
                    "model_map": {
                        "default": "Sol",
                        "options": [
                            {
                                "name": f"Route{i}" if i > 0 else "Sol",
                                "description": f"Route {i}",
                                "provider": "openai-codex",
                                "model": "gpt-6.1-sol",
                                "reasoning_effort": "high",
                            }
                            for i in range(16)
                        ],
                    }
                },
            },
            "moa": {
                "default_preset": "default",
                "presets": {
                    name: _valid_moa_block()["presets"]["default"]
                    for name in [
                        "default",
                        "Business Reviews",
                        "Cross-Model Checks",
                        "Security",
                        "Vision",
                    ]
                },
            },
        }

        pack = capture_pack_from_config(live_default_cfg, name="default-live", title="Default Live")
        issues = validate_pack(pack)
        errors = [i for i in issues if i.severity == "error"]
        warnings = [i for i in issues if i.severity == "warning"]
        self.assertEqual(errors, [])
        self.assertTrue(any(w.code == "thinking_effort_out_of_bounds" for w in warnings))
        self.assertEqual(
            schema_mod.clamp_effort_for_model("openai-codex", "gpt-6-luna-900k", "minimal"),
            "low",
        )
        for w in warnings:
            if w.code == "thinking_effort_out_of_bounds":
                self.assertIn("low", w.message)

        self.assertIn("hermes_switchyard_writer", pack["auxiliary"])
        self.assertEqual(len(pack["delegation"]["backends"]["model_map"]["options"]), 16)
        self.assertIn("Business Reviews", pack["moa"]["presets"])

        with tempfile.TemporaryDirectory() as td:
            saved = storage.save_pack(pack, overwrite=True, base_dir=Path(td))
            self.assertEqual(saved["name"], "default-live")

    def test_golden_round_trip_zero_phantom_diffs_on_sparse_config(self) -> None:
        """Capturing an untouched sparse Hermes config (including MoA max_tokens passthrough)
        and diffing against itself must yield 0 phantom changes."""
        untouched = {
            "auxiliary": {
                "vision": {"provider": "google-ai-ultra", "model": "gemini-4-carbon"},
                "compression": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna-900k",
                    "reasoning_effort": "minimal",
                },
                "hermes_switchyard_writer": {
                    "provider": "openai-codex",
                    "model": "gpt-6-luna",
                },
            },
            "delegation": {
                "backend": "model_map",
                "max_iterations": 185,
                "backends": {
                    "model_map": {
                        "default": "Sol",
                        "options": [
                            {
                                "name": "Sol",
                                "description": "Primary route",
                                "provider": "openai-codex",
                                "model": "gpt-6.1-sol",
                            }
                        ],
                    }
                },
            },
            "moa": {
                "presets": {
                    "default": {
                        "reference_models": [
                            {"provider": "openai-codex", "model": "gpt-6.1-sol", "enabled": True}
                        ],
                        "aggregator": {"provider": "google-ai-ultra", "model": "gemini-4-carbon"},
                        "degraded_reference_policy": "loud",
                        "fanout": "user_turn",
                    },
                    "Business Reviews": {
                        "enabled": True,
                        "reference_models": [
                            {"provider": "openai-codex", "model": "gpt-6.1-sol", "enabled": True}
                        ],
                        "aggregator": {"provider": "google-ai-ultra", "model": "gemini-4-carbon"},
                        "max_tokens": 4096,
                        "fanout": "user_turn",
                    },
                }
            },
        }
        pack = capture_pack_from_config(untouched, name="golden-self")
        self.assertEqual(pack["moa"]["presets"]["Business Reviews"]["max_tokens"], 4096)
        _, self_diff = compute_section_patch(untouched, pack)
        self.assertEqual(self_diff["total_changes"], 0, self_diff)

        # Applying to an empty target and re-diffing must also yield 0 changes
        after_empty, _ = compute_section_patch({}, pack)
        _, post_diff = compute_section_patch(after_empty, pack)
        self.assertEqual(post_diff["total_changes"], 0, post_diff)


if __name__ == "__main__":
    unittest.main()
