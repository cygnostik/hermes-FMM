import type { PluginLocaleBundles, PluginShellWording } from '@hermes/plugin-sdk'

export const MATRIX_BASE_BUNDLES: PluginLocaleBundles = {
  en: {
    plugin: {
      title: 'Fleet Model Matrix',
      subtitle: 'Sync Auxiliary, Delegation routes, and MoA presets across your fleet',
      navLabel: 'Model Matrix',
      paletteOpen: 'Open Fleet Model Matrix',
      palettePush: 'Fleet Model Matrix: Preview & Push to Fleet',
      targetSingular: 'Profile',
      targetPlural: 'Profiles',
      machineSingular: 'Gateway',
      machinePlural: 'Gateways'
    },
    library: {
      title: 'Matrix Packs',
      searchPlaceholder: 'Filter packs or snapshots…',
      captureBtn: 'Capture from Live Profile…',
      newPackBtn: 'New Blank Pack',
      importBtn: 'Import YAML / JSON',
      exportBtn: 'Export',
      packsTab: 'Saved Packs',
      historyTab: 'Rollback History',
      emptyPacks: 'No Matrix Packs yet',
      emptyPacksDesc: 'Capture a live profile or create a pack to start syncing.',
      emptySnapshots: 'No rollback snapshots recorded',
      emptySnapshotsDesc: 'Snapshots are saved with 0600 permissions before every push.'
    },
    workspace: {
      scopeLabel: 'Planes',
      mergeLabel: 'Merge',
      mergeReplace: 'Authoritative Replace',
      mergePatch: 'Patch / Upsert',
      pushCta: 'Preview & Push to Fleet…',
      savePack: 'Save Pack',
      unsavedChanges: 'Unsaved edits',
      saved: 'Saved',
      tabAuxiliary: 'Auxiliary Tasks',
      tabDelegation: 'Delegation Routing',
      tabMoa: 'Mixture of Agents',
      tabDrift: 'Fleet Drift Matrix',
      optInWarning: 'Opt-in identity planes modify primary identity if enabled',
      activeSessionNote:
        'Changes apply immediately to new sessions and auxiliary calls; active chat sessions keep cached delegate_task tool schemas until /new or /reset.'
    },
    push: {
      title: 'Preview & Push to Fleet',
      subtitle: 'Select targets, review preflight & structural diff, and verify readback.',
      targetsHeading: 'Fleet Targets',
      groupsLabel: 'Target Groups',
      saveGroupBtn: 'Save Group',
      preflightHeading: 'Preflight Readiness',
      diffHeading: 'Structural Diff',
      runPush: 'Push to Selected Targets',
      pushing: 'Pushing & verifying…',
      tierABadge: 'Tier A · Atomic RPC',
      tierBBadge: 'Tier B · Standard RPC Fallback · Install plugin on remote for atomic snapshots'
    }
  }
}

export const MATRIX_SHELL_WORDING: PluginShellWording = {
  redesign: {
    en: {
      plugin: {
        targetSingular: 'Agent',
        targetPlural: 'Agents',
        machineSingular: 'Machine',
        machinePlural: 'Machines'
      },
      library: {
        captureBtn: 'Capture from Live Agent…'
      }
    }
  }
}
