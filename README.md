![Fleet Model Matrix. Compare and sync model settings across your Hermes agents.](docs/screenshots/banner-1200x600.png)

# Fleet Model Matrix

One of your Hermes agents has the vision model you want. Six others still use the old one. Load the first agent, compare the settings on each destination, and apply the changes you want. You can keep each agent's main chat model and credentials in place.

Fleet Model Matrix works with local profiles and machines you already connect to through Hermes. Save a combination of settings as a **preset** to reuse it later. A preset doesn't create another Hermes profile.

## Install

Requires Hermes Agent 1.0.0 or later. Run this in the profile you want to manage.

```bash
hermes plugins install cygnostik/hermes-FMM --enable
```

In Hermes Desktop or the web app, open **Hermes Market → Installed**, enable **Fleet Model Matrix** if needed, then open **Model Matrix** in the sidebar. For direct comparisons, verified writes and backups, install and enable the plugin on each destination profile too. Restart the gateway if Hermes asks.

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
- **Install and enable required plugins** starts off. Turning it on for a push allows Hermes to enable existing plugins or download catalog plugins on those destinations. Hermes can require additional consent. If activation fails, resolve it in Hermes Market before retrying.
- Presets, exports and backups filter recognized credential fields. References such as `${ENV_VAR}` can remain. Configure credentials on each destination. If a provider or endpoint change would reuse an existing key, resolve the credential conflict there before retrying. Review custom headers, URLs and free-text notes before sharing a preset.
- The Python plugin stores presets and backups in profile-specific plugin data. It retains 25 backups per profile by default. Changes are verified per agent. A failure on one agent does not undo successful changes on others.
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

Use `--mode replace` for a full replacement of the selected routing sections. In chat, `/fleet-model-matrix status` shows the active settings and `/fleet-model-matrix presets` lists saved packs.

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
