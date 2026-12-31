---
name: fleet-model-sync
description: Inspect, diff, apply, and roll back Auxiliary task models, Delegation model_map routes/presets, and MoA presets across Hermes profiles and connected machines using Model Matrix Packs.
---

# Fleet Model Matrix (`fleet-model-sync`)

Use this skill when inspecting, comparing, updating, or rolling back the three Hermes model-routing planes:
1. **`auxiliary`** — 19 built-in task slots (`vision`, `compression`, `approval`, `review`, `mcp`, `title_generation`, `background_review`, `curator`, `triage_specifier`, `kanban_decomposer`, `profile_describer`, `goal_judge`, `group_router`, `voice_chat`, `tts_audio_tags`, `memory_query_rewrite`, `monitor`, `moa_reference`, `moa_aggregator`), global aux options, and dynamic plugin task slots.
2. **`delegation`** — `delegation.backend` (`default`, `model_map`, `profile_routes`), `delegation.backends.model_map.options` + list-shaped `presets`, and `delegation.backends.profile_routes`.
3. **`moa`** — dict-shaped `moa.presets`, `default_preset`, `active_preset`, `privacy_filter`, advisor `reference_models`, `aggregator`, and `fanout`.

## Safety Invariants

- **Preview diff & ask user approval before passing `--yes`:** Always run `diff` or `apply --dry-run` first and show the user the added, changed, and removed paths (calling out any opt-in `model`, `fallback_providers`, or `providers` changes explicitly). Mutating commands (`apply`, `rollback`, `pack delete`) refuse to prompt when stdin is not a TTY unless `--yes` is passed — pass `--yes` **only after the user explicitly agrees** to the previewed diff.
- **Main model protection:** Packs exclude `model`, `fallback_providers`, and `providers` by default (`scope.* = false`) unless explicitly opted in.
- **Secret-free packs & `0600` snapshots:** Never copy raw API keys into packs. Saved/exported packs strip credential literals (`""` or `${ENV_VAR}` references only), and applying a pack preserves any existing target `api_key` values. Pre-change snapshots are section-scoped and written with `0600` permissions.
- **Optimistic `expected_mtime` CAS:** Previewing returns `mtime`. Pass `expected_mtime` to `apply_pack` or `rollback_snapshot` so concurrent edits abort cleanly with `code: "revision_conflict"` instead of overwriting silently.
- **`advanced-delegation` prerequisite:** Before switching `delegation.backend` to `model_map` or `profile_routes`, check `inspect_profile` (`advanced_delegation_active`) or `preview_pack` warnings; Hermes core fails closed if `advanced-delegation` is not active.
- **Session schema note:** Config writes take effect immediately for new sessions and auxiliary calls. Already-running chat sessions keep their cached `delegate_task` tool schemas until `/new` or `/reset`.

- **Read saved routes, not runtime examples:** Use the source profile’s user-layer inspection. Don’t build a pack from `hermes config get` or merged defaults: they can supply an OpenRouter MoA example the user never selected. Preserve an explicitly saved OpenRouter route. A partial or display-only read is not a blank profile; refresh through the updated owner plugin before writing.
- **Provider access requires a separate decision:** Normal profiles inherit root Hermes logins automatically. In Desktop, opting in to **Copy missing provider access for this push** copies missing local API keys via Hermes's credential writer, links matching shared 1Password references, or re-enables `auth.inherit_default_logins` on bare isolated profiles — never overwriting existing keys, never copying OAuth refresh tokens, and never placing secrets in packs. Verify the exact destination reports the selected provider authenticated. A model rollback does not remove copied access.
- **Verify the complete route:** Each concrete model needs an explicit provider (`model.default` + `model.provider` for the primary; `model` + `provider` on nested routes). Check `base_url` and `api_mode` too. A model name is not proof of a provider. On a provider change, clear stale overrides or use the selected provider’s verified settings. Never copy a credential or point an existing key at a different destination.
- **Recheck older presets:** Earlier versions could retain the previous connection after a provider switch. Compare the reopened preset with the saved source, then check the proposed route and the agent’s readback after applying to one target. Stop on a missing provider, incompatible endpoint, credential conflict, or different revision. An upgrade alone does not repair existing settings.

## CLI Workflow (`hermes fleet-model-matrix`)

### 1. Capture or Inspect Packs
```bash
# List saved packs
hermes fleet-model-matrix pack list --json

# Capture active profile into a secret-free pack (auxiliary + delegation + moa)
hermes fleet-model-matrix pack save fleet-prod --title "Fleet Production" --json

# Show, export, or import packs
hermes fleet-model-matrix pack show fleet-prod --json
hermes fleet-model-matrix pack export fleet-prod --format yaml --output fleet-prod.yaml
hermes fleet-model-matrix pack import fleet-prod.yaml --overwrite --json
```

### 2. Diff & Confirm Before Applying
Always run `diff` (or `apply --dry-run`) first, show the structural diff and active scope planes to the user (explicitly calling out any opt-in `model`, `fallback_providers`, or `providers` scope changes), and wait for the user's agreement before writing:
```bash
hermes fleet-model-matrix diff fleet-prod --mode replace --json
hermes fleet-model-matrix apply fleet-prod --dry-run --json
```

### 3. Apply Atomically (After User Approval)
Pass `--yes --json` only after the user approves the previewed diff:
```bash
hermes fleet-model-matrix apply fleet-prod --mode replace --yes --json
```
- `--mode patch` merges incoming keys while preserving unspecified target keys.
- `--mode replace` authoritatively replaces `moa.presets` and `delegation.backends.model_map` routes/presets so deleted presets do not resurrect.

### 4. Inspect Snapshots & Roll Back
```bash
# List rollback snapshots (newest first)
hermes fleet-model-matrix rollback --list --json

# Restore a specific snapshot
hermes fleet-model-matrix rollback snap_20261210T220000Z_ab12cd --yes --json
```

## Gateway Plugin RPCs (`plugin.fleet-model-matrix.*`)

When driving a connected profile or remote machine over Gateway JSON-RPC (`host.requestProfile` / `plugin.fleet-model-matrix.*`):
1. `plugin.fleet-model-matrix.ping` `{}` -> check plugin availability and `advanced_delegation_active`.
2. `plugin.fleet-model-matrix.inspect_profile` `{}` -> read normalized secret-free `auxiliary`, `delegation`, `moa`, `mtime`, and `locked_sections`.
3. `plugin.fleet-model-matrix.preview_pack` `{ "pack_name": "fleet-prod" }` -> validate, check managed/locked guards, and inspect `diff` + `mtime`.
4. `plugin.fleet-model-matrix.apply_pack` `{ "pack_name": "fleet-prod", "expected_mtime": <mtime>, "snapshot_label": "Pre-push" }` -> atomic CAS write + `0600` snapshot + read-back verification.
5. `plugin.fleet-model-matrix.list_snapshots` `{}` and `plugin.fleet-model-matrix.rollback_snapshot` `{ "snapshot_id": "<id>" }` -> 1-click restore.

## In-Session Slash Command

Inside chat sessions:
- `/fleet-model-matrix status` — inspect active Auxiliary, Delegation, and MoA state
- `/fleet-model-matrix presets` — list saved packs and live delegation/MoA presets
- `/fleet-model-matrix use <pack>` — apply a saved pack atomically to the active profile
- `/fleet-model-matrix rollback [snapshot_id]` — restore the specified or latest snapshot
