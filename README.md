# Fleet Model Matrix (`fleet-model-matrix`)

![Fleet Model Matrix Banner](docs/screenshots/banner-1200x600.png)

Unified multi-profile and cross-machine model-routing manager for Hermes Agent (`>=1.0.0`). Capture, edit, diff, push atomically, verify on read-back, and roll back **Auxiliary** task slots, **Delegation** (`model_map` routes & presets, `profile_routes`), and **Mixture-of-Agents (MoA)** presets across every local profile and connected remote machine (`Local`, `Remote HTTP(S)`, `SSH`, `Hermes Cloud`).

---

## Three Routing Planes + Opt-In Overrides

Model Matrix Packs (`version: 1`) organize Hermes model configuration into three core routing planes plus three opt-in overrides (off by default so specialist agents keep their primary identity):

1. **Plane A — `auxiliary` (19 Built-In Slots + Plugin Tasks)**
   - **Core Turn Operations:** `vision`, `compression`, `approval`, `title_generation`, `background_review`
   - **Code & Quality:** `review`, `curator`, `mcp`
   - **Multi-Agent & Kanban:** `triage_specifier`, `kanban_decomposer`, `profile_describer`, `goal_judge`, `group_router`
   - **Voice & Monitoring:** `voice_chat`, `tts_audio_tags`, `memory_query_rewrite`, `monitor`, `moa_reference`, `moa_aggregator`
   - **Global Auxiliary Options:** `transient_retries` (`0..6`), `free_only`, `openrouter_model`, `stream_only_base_urls`, plus dynamic plugin-registered task slots.
   - **Safety Invariants:** Retired legacy slots (`web_extract`, `session_search`, `skills_hub`) are stripped cleanly; resetting a slot to **Auto** preserves operational flags (`timeout`, `enabled`, `download_timeout`, `no_progress_timeout`, `prefer_fast_model`, `language`); model-family thinking bounds are enforced for Gemini 4 (`low..xhigh` on Hydrogen/Neon vs `low..high` on Carbon/Argon) and Codex GPT-6 Astra/Sol/Luna/Daybreak models.

2. **Plane B — `delegation` (`default`, `model_map`, `profile_routes`)**
   - Manages `delegation.backend`, `delegation.model` / `provider` (never persisting literal `"auto"`), concurrency/iteration bounds (`max_concurrent_children`, `max_iterations`, `max_spawn_depth`, `child_timeout_seconds`, `max_summary_chars`, `inherit_mcp_toolsets`), `delegation.backends.model_map.options[]` (with `name`, `description`, `provider`, `model`, `reasoning_effort`, `service_tier`, `daybreak`, `fallback_providers`), **list-shaped** `delegation.backends.model_map.presets[]` (`[{ name, default, options }]`) + `active_preset`, and `delegation.backends.profile_routes`.
   - **Fail-Closed Preflight Check:** Verifies `advanced-delegation` is active on each target profile before switching `delegation.backend` to `model_map` or `profile_routes`, offering `Keep backend: default` or `Skip delegation` if missing.

3. **Plane C — `moa` (Mixture-of-Agents)**
   - Manages **dict-shaped** `moa.presets.<name>`, `default_preset`, `active_preset`, `privacy_filter` (`""`, `"display"`, `"full"`), advisor `reference_models[]`, `aggregator`, `reference_temperature`, `aggregator_temperature`, `reference_timeout`, `degraded_reference_policy` (`"loud"` / `"silent"`), and `fanout` cadence (`"user_turn"`, `"per_iteration"`, `"every_n:<N>"`).
   - Rejects recursive MoA (`provider: "moa"`) and mirrors flattened compatibility keys from `presets[default_preset]`.
   - In **Authoritative Replace** mode, deleted `moa.presets` and `model_map.options` / `presets` keys are removed cleanly rather than resurrected by deep-merge.

4. **Opt-In Planes (Unchecked by Default)**
   - `model` (primary model/provider), `fallback_providers`, and non-secret `providers` endpoint stubs (`api`, `base_url`, `api_mode`, `models`, `discover_models`, `key_env`, `headers`, `tls`, `verify_ssl`).

---

## Installation & Local Symlink Development

### Install from Hermes Market / Git
```bash
hermes plugins install fleet-model-matrix
# Or install directly from GitHub:
hermes plugins install https://github.com/cygnostik/hermes-FMM
hermes plugins enable fleet-model-matrix
```
Because both halves of a unified package default to **OFF** on install (`GHSA-mcfc-hp25-cjv7`), also toggle **Fleet Model Matrix** ON under **Hermes Market -> Installed** (or **Settings -> Capabilities -> Plugins** in Classic mode) in Hermes Desktop or `hermes webapp`.

### Local Symlink Development Workflow
```bash
# 1. Symlink your local checkout into Hermes plugins
ln -s /abs/path/to/fleet_model_matrix ~/.hermes/plugins/fleet-model-matrix

# 2. Enable the Python backend and verify manifest + desktop surface
hermes plugins enable fleet-model-matrix
hermes plugins validate /abs/path/to/fleet_model_matrix --install-deps
hermes plugins doctor --ci /abs/path/to/fleet_model_matrix

# 3. Rebuild desktop/plugin.js after editing src-desktop/
npm install --no-audit
npm run typecheck
npm run build
```
A symlinked checkout is marked `"linked": true` in Hermes Desktop so edits to `desktop/plugin.js` hot-reload automatically.

---

## Desktop & Webapp `/model-matrix` 3-Step Workflow

Open **Model Matrix** from the sidebar, `Settings -> Plugins -> Fleet Model Matrix`, or `Cmd/Ctrl+K` (`Model Matrix` / `Preview & Push to Fleet`).

1. **Step 1 — Capture or Select a Pack (Left Rail):**
   - Click **Capture from Live Agent…** to snapshot any reachable `(Machine · Agent)` into a secret-free Pack, **New** to compose from scratch, or **Import** to paste YAML/JSON.
   - Toggle between **Packs** and **Rollback** history in the rail.
2. **Step 2 — Edit Planes & Choose Scope / Merge Mode (Center Stage):**
   - Select which planes to include (`Auxiliary`, `Delegation Routes`, `MoA Presets`, plus optional opt-ins) and pick **Authoritative Replace** or **Patch / Upsert**.
   - Edit slots across **Auxiliary Tasks** (with category groups and bulk assignment bar), **Delegation Routing** (`Default` | `Model Routes` | `Profile Routes` + list-shaped presets & quick diff), **Mixture of Agents** (advisors -> aggregator visual flow), and **Fleet Drift Matrix** (live cross-machine sync status with 1-click pull-from-target).
3. **Step 3 — Preflight, Structural Diff Preview & Verified Push (`Preview & Push to Fleet…`):**
   - Targets are grouped by machine (`ConnectionGlyph` + `AgentOrb` `@agent-machine` handles) with saved **Target Groups**.
   - Live preflight flags missing provider credentials (with per-target **Skip** or **Remap provider…**), missing `advanced-delegation`, missing `profile_routes` profiles, and managed/locked sections (`/etc/hermes/config.yaml`).
   - Expand any row's **Diff** to inspect exact `ADDED` / `CHANGED` / `REMOVED` paths before pushing.

### Tier-A Atomic RPC vs Tier-B `cli.exec` Remote Fallback

| Tier | When Used | Mechanism |
| :--- | :--- | :--- |
| **Tier A (Preferred)** | Target has `fleet-model-matrix` Python backend enabled (`plugin.fleet-model-matrix.ping` succeeds). | Single atomic `plugin.fleet-model-matrix.apply_pack` RPC with `expected_mtime` optimistic CAS check, `0600` section-scoped server snapshot, `atomic_config_replace` / `atomic_config_write`, post-write read-back verification, and `pack.applied` event broadcast. |
| **Tier B (Zero-Install Fallback)** | Connected remote/SSH/Cloud host does not have the plugin's Python half installed (`-32601 Method not found`). | Re-verifies `config.get { key: "mtime" }`, stores a secret-redacted client-side rollback snapshot in `ctx.files` (`'data'`), applies non-secret dotted keys via `cli.exec` (`config set`) over `host.requestProfile`, and verifies every field via `config.get { key: "full" }` read-back. |

> **Active-Session vs New-Session Note:** Config writes (`auxiliary`, `delegation`, `moa`) take effect immediately for **new sessions** and auxiliary calls. Already-running chat sessions keep their cached `delegate_task` tool schemas (`option` enum) until `/new` or `/reset` in order to preserve prompt caching.

---

## CLI & Slash Command Reference

### CLI (`hermes fleet-model-matrix`)
Mutating commands (`apply`, `rollback`, `pack delete`) require `--yes` when stdin is not a TTY (Rule 12) and support `--json` for automation:

```bash
# Pack management
hermes fleet-model-matrix pack list [--json]
hermes fleet-model-matrix pack save <name> [--title ...] [--description ...] [--include-model] [--include-fallbacks] [--include-providers] [--json]
hermes fleet-model-matrix pack show <name> [--json]
hermes fleet-model-matrix pack export <name> [--format yaml|json] [--output PATH]
hermes fleet-model-matrix pack import <file> [--name ...] [--overwrite] [--json]
hermes fleet-model-matrix pack delete <name> [--yes] [--json]

# Structural diff & atomic apply
hermes fleet-model-matrix diff <pack> [--mode patch|replace] [--json]
hermes fleet-model-matrix apply <pack> [--mode patch|replace] [--dry-run] [--yes] [--json]

# Section-scoped rollback
hermes fleet-model-matrix rollback --list [--json]
hermes fleet-model-matrix rollback [snapshot_id] [--yes] [--json]
```

### In-Session Slash Command (`/fleet-model-matrix`)
- `/fleet-model-matrix` — interactive choice prompt (or `status` when unattended)
- `/fleet-model-matrix status` — summary of active `auxiliary`, `delegation`, and `moa` state
- `/fleet-model-matrix presets` — list saved Model Matrix Packs
- `/fleet-model-matrix use <pack>` — apply a saved pack atomically to the active profile
- `/fleet-model-matrix rollback [snapshot_id]` — restore a section-scoped snapshot

---

## Disclosure

**Disclosure —** Fleet Model Matrix reads and writes the `auxiliary`, `delegation`, and `moa` sections (plus `model`, `fallback_providers`, and non-secret `providers` stubs only when explicitly toggled on) in selected profiles' `config.yaml` through public Hermes config APIs (`hermes_cli.config`) and Gateway JSON-RPC seams (`plugin.fleet-model-matrix.*`, `config.get`, `model.options`, `runtime.describe`, and `cli.exec` fallback) exclusively over machines already registered by the user in Hermes Desktop. It makes zero third-party network calls, runs no background daemons or update checkers, and never reads or opens `.env` or `auth.json`. Saved and exported Model Matrix Packs strip all literal credential fields (`api_key`, `token`, `secret`, `password`, auth headers) while keeping only symbolic `${ENV_VAR}` or `key_env` references, and writes preserve existing target `api_key` values. Pre-change rollback snapshots are scoped strictly to modified routing sections and stored locally under `plugin_data_dir("fleet-model-matrix")` (and `ctx.files` `'data'` for Tier-B targets) inside `0700` directories with `0600` file permissions.

---

## Screenshots

| View | Preview |
| :--- | :--- |
| **Workspace Overview (Dark Mode)** | ![Matrix Overview Dark](docs/screenshots/01-matrix-overview-dark.png) |
| **Fleet Preflight & Structural Diff Preview** | ![Fleet Diff Preview](docs/screenshots/02-fleet-diff-preview.png) |
| **Delegation & MoA Editors** | ![MoA and Delegation Editor](docs/screenshots/03-moa-and-delegation-editor.png) |
| **Light Theme** | ![Light Theme](docs/screenshots/04-light-theme.png) |
