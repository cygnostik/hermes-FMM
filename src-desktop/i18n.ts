import type { PluginLocaleBundles, PluginShellWording } from '@hermes/plugin-sdk'

export const MATRIX_BASE_BUNDLES: PluginLocaleBundles = {
  en: {
    plugin: {
      title: 'Fleet Model Matrix',
      subtitle: 'Load any agent’s model routing, tweak if needed, and push it to your fleet',
      navLabel: 'Model Matrix',
      paletteOpen: 'Open Fleet Model Matrix',
      palettePush: 'Fleet Model Matrix: Push to Agents',
      targetSingular: 'Profile',
      targetPlural: 'Profiles',
      machineSingular: 'Gateway',
      machinePlural: 'Gateways'
    },
    library: {
      title: 'Saved Profiles',
      searchPlaceholder: 'Filter profiles or backups…',
      captureBtn: 'Load Agent…',
      newPackBtn: 'New Blank Profile',
      importBtn: 'Import YAML / JSON',
      exportBtn: 'Export',
      packsTab: 'Profiles',
      historyTab: 'Backups',
      emptyPacks: 'No saved profiles yet',
      emptyPacksDesc: 'Load any agent above, tweak its models, and click Save Profile to keep a reusable preset.',
      emptySnapshots: 'No backups recorded yet',
      emptySnapshotsDesc: 'A backup is saved automatically before every push.'
    },
    workspace: {
      scopeLabel: 'Sync sections',
      mergeLabel: 'Sync Mode',
      mergeReplace: 'Exact Sync',
      mergePatch: 'Merge Only',
      pushCta: 'Push to Agents…',
      savePack: 'Save Profile…',
      unsavedChanges: 'Edited',
      saved: 'Saved',
      tabPrimary: 'Main & Fallbacks',
      tabAuxiliary: 'Auxiliary',
      tabDelegation: 'Delegation',
      tabMoa: 'Mixture of Agents',
      tabDrift: 'Fleet',
      optInWarning: 'Opt-in identity planes modify primary identity if enabled',
      activeSessionNote:
        'Changes apply immediately to new sessions and auxiliary calls; active chat sessions pick up updated delegation routes on /new or /reset.'
    },
    push: {
      title: 'Push Settings to Agents',
      subtitle: 'Choose which agents should receive these model routing settings.',
      targetsHeading: 'Destination Agents',
      groupsLabel: 'Groups',
      saveGroupBtn: 'Save Group',
      preflightHeading: 'Readiness',
      diffHeading: 'Summary',
      runPush: 'Push to Selected Agents',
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
