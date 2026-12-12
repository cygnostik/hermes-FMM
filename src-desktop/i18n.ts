import type { PluginLocaleBundles, PluginShellWording } from '@hermes/plugin-sdk'

export const MATRIX_BASE_BUNDLES: PluginLocaleBundles = {
  en: {
    plugin: {
      title: 'Fleet Model Matrix',
      subtitle: 'Compare and sync model settings across your Hermes agents.',
      navLabel: 'Model Matrix',
      paletteOpen: 'Open Fleet Model Matrix',
      palettePush: 'Fleet Model Matrix: Review changes',
      targetSingular: 'Profile',
      targetPlural: 'Profiles',
      machineSingular: 'Gateway',
      machinePlural: 'Gateways'
    },
    library: {
      title: 'Saved presets',
      searchPlaceholder: 'Filter presets or backups…',
      captureBtn: 'Load Agent…',
      newPackBtn: 'New preset',
      importBtn: 'Import YAML / JSON',
      exportBtn: 'Export',
      packsTab: 'Presets',
      historyTab: 'Backups',
      emptyPacks: 'No saved presets yet',
      emptyPacksDesc: 'Load any agent above, tweak its models, and choose Save preset to keep a reusable preset.',
      emptySnapshots: 'No backups recorded yet',
      emptySnapshotsDesc: 'A backup is saved automatically before every push.'
    },
    workspace: {
      scopeLabel: 'Sync sections',
      mergeLabel: 'Sync Mode',
      mergeReplace: 'Exact Sync',
      mergePatch: 'Merge Only',
      pushCta: 'Review changes…',
      savePack: 'Save preset…',
      unsavedChanges: 'Edited',
      saved: 'Saved',
      tabPrimary: 'Main & Fallbacks',
      tabAuxiliary: 'Auxiliary',
      tabDelegation: 'Delegation',
      tabMoa: 'Mixture of Agents',
      tabDrift: 'Fleet',
      optInWarning: 'Include the main model only if you want to change how an agent replies.',
      activeSessionNote:
        'Use /new or /reset to pick up new delegation routes in an existing chat.'
    },
    push: {
      title: 'Review changes',
      subtitle: 'Select agents to compare their current settings.',
      targetsHeading: 'Destination agents',
      groupsLabel: 'Groups',
      saveGroupBtn: 'Save group',
      preflightHeading: 'Readiness',
      diffHeading: 'Summary',
      runPush: 'Apply changes',
      pushing: 'Syncing…',
      tierABadge: 'Direct',
      tierBBadge: 'CLI'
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
