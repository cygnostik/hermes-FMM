![Fleet Model Matrix. Compare and sync model settings across your Hermes agents.](docs/screenshots/banner-1200x600.png)

# Fleet Model Matrix

One of your Hermes agents has the vision model you want. Six others still use the old one. Load the first agent, compare the settings on each destination, and apply the changes you want. You can keep each agent's main chat model and credentials in place.

Fleet Model Matrix works with local profiles and machines you already connect to through Hermes. Save a combination of settings as a **preset** to reuse it later. A preset doesn't create another Hermes profile. Each model keeps its provider. A runtime example such as the stock Mixture of Agents preset is excluded unless explicitly saved. Re-capture older packs that include unwanted defaults.

## Install

Requires Hermes Agent 1.0.0 or later. Run this in the profile you want to manage.

```bash
hermes plugins install cygnostik/hermes-FMM --enable
```

In Hermes Desktop or the web app, open **Hermes Market → Installed**, enable **Fleet Model Matrix** if needed, then open **Model Matrix** in the sidebar. For direct comparisons, verified writes and backups, install and enable the plugin on each destination profile too. Restart the gateway if Hermes asks.

## Check an existing preset after changing providers

Earlier versions could show the new provider and model but keep the old endpoint or API mode. Updating the plugin does not rewrite saved presets or settings already applied. If a gateway only shares display settings, enable or update Matrix on that agent and refresh. Matrix won't guess at saved routes from the runtime defaults in `hermes config get`.

Before using an affected agent, check its current settings as well as the preset. Select the model under the intended provider again, save the preset, and reopen it. Compare the **provider and model together** on one destination. Check that the endpoint and API mode belong to that provider or use its defaults. If you use a custom gateway, verify its address yourself. Never move an existing credential to a different endpoint to clear a warning.

Apply to one agent first, then reload its settings and verify the route before continuing. If a preset is rejected, correct it or create a new one from known-good settings. Don't force it through an older plugin.

## Make your first change

1. **Choose a source.** Select a connected agent or a saved preset. Editing here changes a draft.
2. **Pick the settings.** In **Simple**, adjust a task such as Vision or Context Compression. For a first rollout, use **Advanced** to select just **Auxiliary** and choose **Merge**. A freshly loaded agent starts in **Replace** mode, which can remove extra routes or presets.
3. **Review changes.** Select a destination and expand **Compare settings** to see its current and proposed values. Start with one agent. Resolve any errors before applying.
4. **Apply and verify.** The button shows how many agents will change. Check each result separately. If an agent changed after the preview, refresh and compare again.

![Review changes for one agent, showing the current and proposed vision settings and two other changes.](docs/screenshots/02-fleet-diff-preview.png)

**To undo a change**, open **Advanced → Backups**, select the backup for the original agent and confirm the restore. A restore replaces the affected sections and can undo later edits in them. The original machine and profile must be available. Restoring settings leaves installed plugins in place.

## What can I sync?

| Section | What it controls |
| --- | --- |
| Auxiliary | Which models handle tasks such as image analysis, context compression and chat titles |
| Delegation | How a subagent gets its model or profile. Named model and profile routes require **Advanced Delegation** on the destination |
| Mixture of Agents (MoA) | Which models contribute answers and which model combines them |
| Main Model, Fallbacks, Providers | Optional settings for the main chat model, fallback order and provider endpoints. New captures exclude these by default |

**Merge** keeps extra routes and presets on each agent. **Replace** can remove entries missing from your source. Check the preview, particularly when loading an imported preset, which can include optional settings. To pick up new delegation routes in an existing chat, start a new session with `/new`.

![Advanced mode with the source agent, selected sections, routing mode and auxiliary task models.](docs/screenshots/01-matrix-overview-dark.png)

[See the delegation editor](docs/screenshots/03-moa-and-delegation-editor.png) · [See Simple mode in the light theme](docs/screenshots/04-light-theme.png)

The screenshots show the plugin in a test shell with sample agents and settings.

## Permissions and recovery

- Fleet Model Matrix reads model settings and plugin availability from connected agents through Hermes. It writes selected sections on the destinations you choose. It runs on demand, with no background sync.
- **Install and enable required plugins** starts off. Turning it on for a push allows Hermes to enable existing plugins or download catalog plugins on those destinations. Hermes can require additional consent. If activation fails, resolve it in Hermes Market before retrying. For model-provider plugins, Matrix checks the requested provider ID on the destination. An enabled plugin is not proof that the provider registered or that you are signed in. If Hermes can’t confirm registration, update Matrix on both ends and check the provider on that agent before retrying.
- **Copy missing provider access** is off by default and applies to one review. It requires the updated Matrix plugin on the destination and a live source on the same machine. Existing credentials are never replaced, and no keys or vault references enter packs, exports, logs, or Desktop. Changing the selection resets the option, and model rollback does not undo copied access or plugin installation.
  - **Local API keys:** Copies missing bundled provider API keys from the source profile to the destination via Hermes's public credential writer.
  - **Shared 1Password references:** When both profiles share the same explicitly configured 1Password account, links an existing `op://` reference into the destination's `config.yaml`.
  - **OAuth / subscription logins:** Normal Hermes profiles already inherit root `~/.hermes/auth.json` logins automatically and require no extra step. For a bare isolated profile with `auth.inherit_default_logins: false`, opting in can re-enable default login inheritance when that provider is signed in on `default` without copying refresh tokens.
  - Matrix verifies the destination's authentication status through Hermes after copying; this is not a paid test call to the vendor.
- Presets, exports and backups filter recognized credential fields. References such as `${ENV_VAR}` can remain. If a provider or endpoint change would reuse an existing key, resolve the credential conflict there before retrying. Review custom headers, URLs and free-text notes before sharing a preset.
- The Python plugin stores presets and backups in profile-specific plugin data. It retains 25 backups per profile by default. Changes are verified per agent. A failure on one agent does not undo successful changes on others.
- After a failed push, reopen the push dialog in the same Matrix workspace to see the reported backup ID. The warning lasts until you dismiss it or leave the workspace. Server backups stay on the original machine. That machine and profile must be online to check or restore them.
- Some older gateways support a limited CLI fallback. Its preview is an estimate, and individual settings may be written separately. It requires complete, profile-specific settings. If Hermes only provides a partial view, install the Python plugin on the destination. Desktop keeps fallback backups locally and refuses to restore legacy backups without enough information to verify them.

## Command line

The CLI calls a preset a **pack**. These commands act on the current Hermes profile.

```bash
hermes fleet-model-matrix pack save baseline
hermes fleet-model-matrix pack list
hermes fleet-model-matrix pack export baseline --format yaml --output baseline.yaml

# Compare a reviewed preset file before applying it.
hermes fleet-model-matrix diff baseline.yaml --mode patch
hermes fleet-model-matrix apply baseline.yaml --mode patch --dry-run
hermes fleet-model-matrix apply baseline.yaml --mode patch

# Choose a snapshot ID from the list before restoring.
hermes fleet-model-matrix rollback --list
hermes fleet-model-matrix rollback <snapshot_id>
```

Use `--mode replace` for a full replacement of the selected routing sections. In chat, `/fleet-model-matrix status` shows the active settings and `/fleet-model-matrix presets` lists saved packs. Run `/fleet-model-matrix use <pack>` or `/fleet-model-matrix rollback [snapshot_id]` to review the affected paths and confirm the change. Without a confirmation prompt, chat leaves the profile unchanged.

## Changes in 1.1.4

- Preserves exact saved routes and providers across capture, save, preview, and apply without injecting stock `DEFAULT_CONFIG` MoA OpenRouter presets.
- Recognizes inherited Hermes authentication (including default OAuth logins and shared credential pools) via profile-scoped `model.options`, and adds an opt-in per-push switch to copy missing local API keys, link shared 1Password references, or re-enable default login inheritance on bare isolated profiles on the same machine.
- Resolves one connection/profile owner for local preset storage and routed `list_packs`, `get_pack`, `save_pack`, and `delete_pack` calls, rejecting server replies whose owner identity cannot be established.

## Changes in 1.1.3

Preview and apply reject incomplete provider rows and inconsistent section selections before changing settings. The CLI can capture settings from a fresh profile with no Mixture of Agents section. Desktop preserves the difference between a missing section and an explicit replacement.

Chat checks the reviewed profile revision before applying or restoring settings. Desktop rejects partial settings from older gateways during inspection.

## Tested versions

**Fleet Model Matrix 1.1.3** passed Hermes validation and plugin registration on 1.1.1 and on [development revision a482b7a](https://github.com/NousResearch/hermes-agent/tree/a482b7af419695dd4b0e8c2d6ad5eb61a1d650c7). Tests cover chat confirmation, changed settings between preview and apply, incomplete gateway responses and restoring earlier settings in an isolated profile.

Earlier checks for **Fleet Model Matrix 1.1.2** on macOS (Apple silicon), December 23, 2026, included the following runs.

- **[Hermes Agent 1.1.0](https://github.com/NousResearch/hermes-agent/releases/tag/v1.1.0)** with Python 3.14.9: a clean local install and an upgrade from **Fleet Model Matrix 1.1.0** both passed. Saved presets survived the upgrade. We verified preview, dry-run, apply, backup creation and settings after restart. Incomplete or conflicting routes were rejected without changing settings.
- **Hermes Agent development build `1.0.8+2111.gdaa5815.dirty`**: we checked provider switching, including two providers with the same model ID. In a separate Desktop test, we saved and reopened presets to check the provider, model, custom address and API mode.

These tests used isolated profiles and sample settings. They did not send requests to live model providers.

## Development

Use a disposable Hermes profile for testing. The Desktop bundle ships in the repository. Rebuild it after editing `src-desktop/`.

```bash
npm ci
npm run typecheck
npm test
npm run build
python -m unittest discover -s tests
hermes plugins validate . --install-deps
hermes plugins doctor --ci .
```

The media checks in `tests/test_validate_gate.py` cover the 1200 × 600 banners, the catalog's centered crop and the four 2880 × 1800 screenshots.

[MIT license](LICENSE)
