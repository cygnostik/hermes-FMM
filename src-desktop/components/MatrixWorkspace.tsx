import {
  Badge,
  Button,
  Codicon,
  ConfirmDialog,
  CopyButton,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  host,
  Input,
  PanelBody,
  PanelDetail,
  PanelEmpty,
  PanelHeader,
  PanelList,
  PanelListRow,
  PanelPill,
  type PluginContext,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  usePluginI18n,
  useQuery,
  useQueryClient,
  useValue,
  type WritableAtom
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  capturePackFromConfig,
  createBlankPack,
  deepClone,
  getAuxPluginSlots,
  isPlainObject,
  parsePackText,
  sanitizeProviderStubs,
  serializePack,
  stripSecrets,
  validatePack,
  withFallbackScope
} from '../pack-utils'
import {
  deleteStoredPack,
  discoverFleetTargets,
  fetchAgentPluginInventory,
  findPreferredTarget,
  inspectFleetTargetsBatched,
  inspectTarget,
  listAllSnapshots,
  listStoredPacks,
  loadStoredPack,
  rollbackSnapshot,
  saveStoredPack,
  setStoredActivePackName
} from '../transport'
import type {
  AgentPluginRow,
  FallbackProviderEntry,
  FleetTarget,
  ModelMatrixPack,
  PackSummary,
  PlaneKey,
  ProviderStubConfig,
  RollbackSnapshot,
  TargetInspection
} from '../types'
import { AuxiliaryEditor } from './AuxiliaryEditor'
import { DelegationEditor } from './DelegationEditor'
import { MoaEditor } from './MoaEditor'
import { PrimaryModelEditor } from './PrimaryModelEditor'
import { PushDrawer } from './PushDrawer'

interface MatrixWorkspaceProps {
  ctx: PluginContext
  pushDrawerAtom: WritableAtom<boolean>
}

type MainTab = 'primary' | 'auxiliary' | 'delegation' | 'moa'
type RailMode = 'packs' | 'history'
type UiMode = 'simple' | 'advanced'

const UI_MODE_STORAGE_KEY = 'ui_mode'

const EXACT_SYNC_MERGE = {
  auxiliary: 'replace' as const,
  delegation: 'replace' as const,
  moa: 'replace' as const,
  model: 'patch' as const,
  fallback_providers: 'replace' as const,
  providers: 'patch' as const
}

function slugifyProfileName(title: string): string {
  const clean = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return clean && /^[a-z0-9]/.test(clean) ? clean : 'routing-profile'
}

function pruneDisabledPluginAuxSlots(
  pack: ModelMatrixPack,
  plugins: AgentPluginRow[]
): ModelMatrixPack {
  const disabledPrefixes = plugins
    .filter(p => p.status === 'disabled' && typeof p.name === 'string' && p.name.length > 0)
    .map(p => p.name.toLowerCase().replace(/-/g, '_'))
  if (disabledPrefixes.length === 0) return pack

  const customSlots = getAuxPluginSlots(pack.auxiliary)
  const toDrop = customSlots.filter(slotKey => {
    const lk = slotKey.toLowerCase()
    return disabledPrefixes.some(pref => lk === pref || lk.startsWith(`${pref}_`))
  })
  if (toDrop.length === 0) return pack

  const next = deepClone(pack)
  for (const k of toDrop) {
    delete next.auxiliary[k]
  }
  return next
}

export function MatrixWorkspace({ ctx, pushDrawerAtom }: MatrixWorkspaceProps) {
  const t = usePluginI18n('fleet-model-matrix')
  const qc = useQueryClient()
  const activeProfile = useValue(host.state.profile)
  const activeConnId = useValue(host.state.connectionId)
  // A multiplexed gateway can focus another machine's identically named profile.
  const focus = useValue<string | { connectionId: string; profile: string } | null>(
    host.state.focusedSessionOwner ?? host.state.profile
  )
  const recoveryOwner = typeof focus === 'string'
    ? JSON.stringify([activeConnId, focus])
    : focus?.connectionId && focus.profile ? JSON.stringify([focus.connectionId, focus.profile]) : null
  const pushOpen = useValue(pushDrawerAtom)

  const [uiMode, setUiModeState] = useState<UiMode>(() =>
    ctx.storage.get<UiMode>(UI_MODE_STORAGE_KEY, 'simple') === 'advanced' ? 'advanced' : 'simple'
  )
  const setUiMode = useCallback(
    (next: UiMode) => {
      setUiModeState(next)
      ctx.storage.set(UI_MODE_STORAGE_KEY, next)
    },
    [ctx]
  )

  const [railMode, setRailMode] = useState<RailMode>('packs')
  const [searchText, setSearchText] = useState('')
  const [activeTab, setActiveTab] = useState<MainTab>('auxiliary')
  const [pack, setPack] = useState<ModelMatrixPack>(() =>
    createBlankPack('live-routing', 'Loading Agent…')
  )
  const [hasSource, setHasSource] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [selectedAgentKey, setSelectedAgentKey] = useState('')
  const [loadingAgent, setLoadingAgent] = useState(false)
  const [sourcePlugins, setSourcePlugins] = useState<AgentPluginRow[]>([])
  const [liveSourceInspection, setLiveSourceInspection] = useState<TargetInspection | null>(null)
  const initialHydratedRef = useRef(false)
  const loadSeqRef = useRef(0)
  const dirtyRef = useRef(false)
  dirtyRef.current = dirty

  // Save preset dialog
  const [saveOpen, setSaveOpen] = useState(false)
  const [saveTitle, setSaveTitle] = useState('')
  const [saveDesc, setSaveDesc] = useState('')

  // Import / Export / Rename / Delete / Restore modals
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [exportPack, setExportPack] = useState<ModelMatrixPack | null>(null)
  const [exportFormat, setExportFormat] = useState<'yaml' | 'json'>('yaml')
  const [renameTarget, setRenameTarget] = useState<PackSummary | null>(null)
  const [renameTitle, setRenameTitle] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [deleteTargetName, setDeleteTargetName] = useState<string | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<RollbackSnapshot | null>(null)

  const packsQuery = useQuery({
    queryKey: ['fmm-packs'],
    queryFn: () => listStoredPacks(ctx)
  })

  const targetsQuery = useQuery({
    queryKey: ['fmm-targets'],
    queryFn: () => discoverFleetTargets(),
    staleTime: 20_000
  })

  const targets = targetsQuery.data?.targets ?? []
  const targetKeysSig = targets.map(x => x.key).join(',')

  const fleetQuery = useQuery({
    queryKey: ['fmm-fleet-targets', targetKeysSig],
    queryFn: async () => {
      const inspections = await inspectFleetTargetsBatched(targets, activeConnId, activeProfile)
      return {
        targets,
        inspections,
        unreachableSources: targetsQuery.data?.unreachableSources ?? []
      }
    },
    enabled: pushOpen && targets.length > 0,
    staleTime: 20_000
  })

  const inspections = fleetQuery.data?.inspections ?? []
  const preferredTarget = useMemo(
    () => findPreferredTarget(targets, activeConnId, activeProfile),
    [targets, activeConnId, activeProfile]
  )

  const snapshotsQuery = useQuery({
    queryKey: ['fmm-snapshots', targetKeysSig],
    queryFn: () => listAllSnapshots(ctx, targets),
    enabled: uiMode === 'advanced' && railMode === 'history' && targets.length > 0
  })

  const upsertInspections = useCallback(
    (freshList: TargetInspection[]) => {
      if (freshList.length === 0) return
      const byKey = new Map(freshList.map(i => [i.target.key, i]))
      const current = qc.getQueryData<{
        targets: FleetTarget[]
        inspections: TargetInspection[]
        unreachableSources: Array<{ connectionId: string; label: string; error?: string }>
      }>(['fmm-fleet-targets', targetKeysSig])
      if (!current) return
      const updated = current.inspections.map(existing => byKey.get(existing.target.key) ?? existing)
      qc.setQueryData(['fmm-fleet-targets', targetKeysSig], {
        ...current,
        inspections: updated
      })
    },
    [qc, targetKeysSig]
  )

  const loadAgentIntoDisplay = useCallback(
    async (target: FleetTarget, notify = false) => {
      const seq = ++loadSeqRef.current
      setLoadingAgent(true)
      try {
        // Fast foreground config load (~25ms) — never blocked on slow provider/plugin probes
        const insp = await inspectTarget(target, { foreground: true, quick: true })
        if (seq !== loadSeqRef.current) return
        if (!insp.ok) {
          host.notifyError(insp.error || `Could not read settings from ${target.handle}`, 'Load Failed')
          return
        }
        const title = target.displayName || target.targetProfile
        const captured = capturePackFromConfig(insp.rawConfig, {
          name: slugifyProfileName(title),
          title,
          source_hint: target.handle,
          merge_mode: EXACT_SYNC_MERGE
        })
        setSelectedAgentKey(target.key)
        setHasSource(true)
        setSourcePlugins([])
        setLiveSourceInspection(insp)
        upsertInspections([insp])
        setPack(captured)
        setDirty(false)
        if (notify) {
          host.notify({
            kind: 'success',
            title: 'Agent loaded',
            message: `Loaded live model routing from ${title} (${target.handle})`
          })
        }

        // Load plugin inventory in the background without blocking the UI
        void fetchAgentPluginInventory(target.route)
          .then(plugins => {
            if (seq !== loadSeqRef.current) return
            setSourcePlugins(plugins)
            if (!dirtyRef.current && plugins.length > 0) {
              setPack(prev => pruneDisabledPluginAuxSlots(prev, plugins))
            }
          })
          .catch(() => {})
      } catch (err) {
        if (seq === loadSeqRef.current) {
          host.notifyError(err, 'Could not load agent settings')
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setLoadingAgent(false)
        }
      }
    },
    [upsertInspections]
  )

  // Hydrate immediately from the active local agent on first open
  useEffect(() => {
    if (initialHydratedRef.current || !preferredTarget) return
    initialHydratedRef.current = true
    void loadAgentIntoDisplay(preferredTarget, false)
  }, [preferredTarget, loadAgentIntoDisplay])

  const readSavedProfile = (name: string, seq?: number) => loadStoredPack(ctx, name).catch(err => {
    if (seq === undefined || seq === loadSeqRef.current) host.notifyError(err, 'Could not load preset')
    return null
  })

  const selectSavedProfile = async (summary: PackSummary) => {
    const seq = ++loadSeqRef.current
    initialHydratedRef.current = true
    setLoadingAgent(false)
    const loaded = await readSavedProfile(summary.name, seq)
    if (loaded && seq === loadSeqRef.current) {
      setHasSource(true)
      setSourcePlugins([])
      setLiveSourceInspection(null)
      setPack({ ...loaded, merge_mode: { ...EXACT_SYNC_MERGE, ...loaded.merge_mode } })
      setDirty(false)
      setSelectedAgentKey('')
      setStoredActivePackName(ctx, loaded.name)
    }
  }

  const updatePack = (updater: (prev: ModelMatrixPack) => ModelMatrixPack) => {
    setPack(prev => updater(prev))
    setDirty(true)
  }

  const openSaveDialog = () => {
    setSaveTitle(pack.title || 'My routing preset')
    setSaveDesc(pack.description || '')
    setSaveOpen(true)
  }

  const handleConfirmSaveProfile = async () => {
    const cleanTitle = saveTitle.trim() || 'My routing preset'
    const slug = slugifyProfileName(cleanTitle)
    try {
      const toSave: ModelMatrixPack = {
        ...pack,
        name: slug,
        title: cleanTitle,
        description: saveDesc.trim() || pack.description
      }
      const saved = await saveStoredPack(ctx, toSave)
      setPack(saved)
      setDirty(false)
      setStoredActivePackName(ctx, saved.name)
      setSaveOpen(false)
      await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
      host.notify({ kind: 'success', title: 'Preset saved', message: `Saved "${saved.title}"` })
    } catch (err) {
      host.notifyError(err, 'Could not save preset')
    }
  }

  const openRenameDialog = (summary: PackSummary) => {
    setRenameTarget(summary)
    setRenameTitle(summary.title)
    setRenameError(null)
  }

  const handleConfirmRenameProfile = async () => {
    if (!renameTarget) return
    const cleanTitle = renameTitle.trim()
    if (!cleanTitle) {
      setRenameError('Enter a preset name.')
      return
    }
    const nextSlug = slugifyProfileName(cleanTitle)
    const existingList = packsQuery.data ?? []
    if (nextSlug !== renameTarget.name && existingList.some(p => p.name === nextSlug)) {
      setRenameError(`A saved preset named "${cleanTitle}" already exists.`)
      return
    }
    setRenaming(true)
    setRenameError(null)
    try {
      const loaded = await loadStoredPack(ctx, renameTarget.name)
      if (!loaded) {
        setRenameError('Could not load saved preset to rename.')
        return
      }
      const renamed = await saveStoredPack(ctx, {
        ...loaded,
        name: nextSlug,
        title: cleanTitle
      })
      if (nextSlug !== renameTarget.name) {
        await deleteStoredPack(ctx, renameTarget.name)
      }
      if (!selectedAgentKey && pack.name === renameTarget.name) {
        setPack(prev => ({ ...prev, name: renamed.name, title: renamed.title }))
        setStoredActivePackName(ctx, renamed.name)
      }
      await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
      host.notify({
        kind: 'success',
        title: 'Preset renamed',
        message: `Renamed "${renameTarget.title}" to "${renamed.title}"`
      })
      setRenameTarget(null)
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : String(err))
    } finally {
      setRenaming(false)
    }
  }

  const handleImport = async () => {
    try {
      setImportError(null)
      const parsed = parsePackText(importText)
      const saved = await saveStoredPack(ctx, parsed)
      ++loadSeqRef.current
      initialHydratedRef.current = true
      setLoadingAgent(false)
      setHasSource(true)
      setSourcePlugins([])
      setLiveSourceInspection(null)
      setPack(saved)
      setDirty(false)
      setSelectedAgentKey('')
      setStoredActivePackName(ctx, saved.name)
      setImportOpen(false)
      setImportText('')
      await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
      host.notify({ kind: 'success', title: 'Preset imported', message: `Imported "${saved.title}"` })
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err))
    }
  }

  const validationIssues = useMemo(() => validatePack(pack), [pack])
  const errorIssues = validationIssues.filter(i => i.severity === 'error')

  const filteredPacks = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    const list = packsQuery.data ?? []
    if (!q) return list
    return list.filter(
      p =>
        p.name.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    )
  }, [packsQuery.data, searchText])

  const filteredSnapshots = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    const list = snapshotsQuery.data ?? []
    if (!q) return list
    return list.filter(
      s =>
        s.label.toLowerCase().includes(q) ||
        s.snapshot_id.toLowerCase().includes(q) ||
        (s.handle || s.profile).toLowerCase().includes(q)
    )
  }, [snapshotsQuery.data, searchText])

  const toggleScope = (plane: PlaneKey, jumpToPrimaryOnEnable = false) => {
    const sourceInsp =
      (selectedAgentKey ? inspections.find(i => i.ok && i.target.key === selectedAgentKey) : undefined) ??
      liveSourceInspection ??
      (preferredTarget ? inspections.find(i => i.ok && i.target.key === preferredTarget.key) : undefined)

    const enabling = !pack.scope[plane]
    updatePack(prev => {
      if (plane === 'fallback_providers') return withFallbackScope(prev, enabling, sourceFallbacks)
      const next: ModelMatrixPack = {
        ...prev,
        scope: { ...prev.scope, [plane]: enabling }
      }
      if (enabling) {
        const raw = sourceInsp?.ok ? sourceInsp.rawConfig : {}
        if (plane === 'model' && !next.model) {
          next.model = isPlainObject(raw.model)
            ? (stripSecrets(raw.model) as ModelMatrixPack['model'])
            : { provider: '', default: '', reasoning_effort: '' }
        }
        if (plane === 'providers' && !next.providers) {
          next.providers = isPlainObject(raw.providers) ? sanitizeProviderStubs(raw.providers) : {}
        }
      }
      return next
    })
    if (
      jumpToPrimaryOnEnable &&
      enabling &&
      (plane === 'model' || plane === 'fallback_providers' || plane === 'providers')
    ) {
      setActiveTab('primary')
    }
  }

  const availableProfilesOnActive = useMemo(
    () =>
      targets
        .filter(tgt => tgt.connectionId === (activeConnId || 'local'))
        .map(tgt => tgt.targetProfile),
    [activeConnId, targets]
  )

  const reachableTargets = useMemo(() => targets.filter(tgt => tgt.reachable), [targets])
  const selectedTargetObj = useMemo(
    () => targets.find(tgt => tgt.key === selectedAgentKey) ?? null,
    [targets, selectedAgentKey]
  )
  const activeSourceInspection = useMemo(() => {
    return selectedAgentKey
      ? inspections.find(i => i.ok && i.target.key === selectedAgentKey) ??
        (liveSourceInspection?.ok && liveSourceInspection.target.key === selectedAgentKey
          ? liveSourceInspection
          : undefined)
      : liveSourceInspection
  }, [selectedAgentKey, inspections, liveSourceInspection])

  const sourceMainModel = useMemo(() => {
    const rawModel = activeSourceInspection?.rawConfig?.model
    return isPlainObject(rawModel) ? rawModel : undefined
  }, [activeSourceInspection])

  const sourceFallbacks = useMemo<FallbackProviderEntry[] | undefined>(() => {
    if (!activeSourceInspection?.ok) return undefined
    const rawFb = activeSourceInspection.rawConfig.fallback_providers ?? []
    if (!Array.isArray(rawFb) || rawFb.some(row => !isPlainObject(row) || typeof row.model !== 'string')) return undefined
    return stripSecrets(rawFb)
  }, [activeSourceInspection])

  const sourceProviders = useMemo<Record<string, ProviderStubConfig> | undefined>(() => {
    const rawProv = activeSourceInspection?.rawConfig?.providers
    return isPlainObject(rawProv) ? sanitizeProviderStubs(rawProv) : undefined
  }, [activeSourceInspection])

  return (
    <div className="fmm-root">
      {/* Top Stage Header */}
      <PanelHeader
        actions={
          <div className="fmm-header-controls">
            <SegmentedControl
              onChange={setUiMode}
              options={[
                { id: 'simple', label: 'Simple' },
                { id: 'advanced', label: 'Advanced' }
              ]}
              sizing="content"
              value={uiMode}
            />
            <Button disabled={!hasSource || loadingAgent} onClick={openSaveDialog} size="sm" type="button" variant={dirty ? 'secondary' : 'outline'}>
              <Codicon name="save" size="0.85rem" />
              <span>{t('workspace.savePack')}</span>
            </Button>
            <Button
              disabled={!hasSource || errorIssues.length > 0 || loadingAgent}
              onClick={() => pushDrawerAtom.set(true)}
              size="sm"
              type="button"
              variant="default"
            >
              <Codicon name="cloud-upload" size="0.85rem" />
              <span>{t('workspace.pushCta')}</span>
            </Button>
          </div>
        }
        meta={
          dirty ? (
            <Badge size="xs" variant="warn">
              {t('workspace.unsavedChanges')}
            </Badge>
          ) : loadingAgent ? (
            <Badge size="xs" variant="muted">
              Loading…
            </Badge>
          ) : hasSource ? (
            <Badge size="xs" variant="muted">{selectedAgentKey ? 'From agent' : 'Saved preset'}</Badge>
          ) : null
        }
        subtitle={
          pack.source_hint
            ? `Loaded from ${pack.source_hint}`
            : t('plugin.subtitle')
        }
        title={hasSource ? pack.title : t('plugin.title')}
      />

      {/* Source Agent Selector + Sections Strip */}
      <div className="fmm-scope-bar">
        <div className="flex flex-wrap items-center gap-2">
          <span className="fmm-signal">Agent</span>
          <Select
            disabled={loadingAgent || reachableTargets.length === 0}
            onValueChange={key => {
              const tgt = targets.find(x => x.key === key)
              if (tgt) void loadAgentIntoDisplay(tgt, true)
            }}
            value={selectedAgentKey}
          >
            <SelectTrigger className="w-60" size="sm">
              <SelectValue placeholder="Choose an agent to load…" />
            </SelectTrigger>
            <SelectContent>
              {reachableTargets.map(tgt => (
                <SelectItem key={tgt.key} value={tgt.key}>
                  {tgt.displayName || tgt.targetProfile} ({tgt.handle})
                  {tgt.connectionKind !== 'local' ? ` · ${tgt.connectionLabel}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            disabled={loadingAgent || !selectedTargetObj}
            onClick={() => selectedTargetObj && void loadAgentIntoDisplay(selectedTargetObj, true)}
            size="xs"
            type="button"
            variant="ghost"
          >
            <Codicon name={loadingAgent ? 'loading' : 'refresh'} size="0.8rem" spinning={loadingAgent} />
            <span>Reload</span>
          </Button>
        </div>

        {uiMode === 'simple' ? (
          (packsQuery.data?.length ?? 0) > 0 ? (
            <div className="flex items-center gap-2">
              <span className="fmm-signal">Saved preset</span>
              <Select
                onValueChange={name => {
                  const summary = (packsQuery.data ?? []).find(p => p.name === name)
                  if (summary) void selectSavedProfile(summary)
                }}
                value={!selectedAgentKey ? pack.name : ''}
              >
                <SelectTrigger className="w-52" size="sm">
                  <SelectValue placeholder="Load saved preset…" />
                </SelectTrigger>
                <SelectContent>
                  {(packsQuery.data ?? []).map(summary => (
                    <SelectItem key={summary.name} value={summary.name}>
                      {summary.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(() => {
                const activeSaved = !selectedAgentKey
                  ? (packsQuery.data ?? []).find(p => p.name === pack.name)
                  : undefined
                if (!activeSaved) return null
                return (
                  <div className="flex items-center gap-1">
                    <Button
                      aria-label="Rename saved preset"
                      onClick={() => openRenameDialog(activeSaved)}
                      size="icon-xs"
                      type="button"
                      variant="ghost"
                    >
                      <Codicon name="edit" size="0.8rem" />
                    </Button>
                    <Button
                      aria-label="Delete saved preset"
                      onClick={() => setDeleteTargetName(activeSaved.name)}
                      size="icon-xs"
                      type="button"
                      variant="ghost"
                    >
                      <Codicon name="trash" size="0.8rem" />
                    </Button>
                  </div>
                )
              })()}
            </div>
          ) : null
        ) : (
          <div className="fmm-scope-pills">
            <span className="fmm-signal mr-1">{t('workspace.scopeLabel')}</span>
            {(
              [
                ['auxiliary', 'Auxiliary'],
                ['delegation', 'Delegation'],
                ['moa', 'MoA']
              ] as const
            ).map(([key, label]) => (
              <button
                className="fmm-scope-chip"
                aria-pressed={Boolean(pack.scope[key])}
                data-active={pack.scope[key] ? 'true' : 'false'}
                key={key}
                onClick={() => toggleScope(key, true)}
                type="button"
              >
                <Codicon name={pack.scope[key] ? 'check' : 'circle-outline'} size="0.75rem" />
                <span>{label}</span>
              </button>
            ))}

            <Separator className="mx-1 h-4" orientation="vertical" />

            {(
              [
                ['model', 'Main Model'],
                ['fallback_providers', 'Fallbacks'],
                ['providers', 'Providers']
              ] as const
            ).map(([key, label]) => (
              <button
                className="fmm-scope-chip"
                aria-pressed={Boolean(pack.scope[key])}
                data-active={pack.scope[key] ? 'true' : 'false'}
                data-optin="true"
                key={key}
                onClick={() => toggleScope(key, true)}
                type="button"
              >
                <Codicon name={pack.scope[key] ? 'check' : 'add'} size="0.75rem" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {uiMode === 'advanced' && hasSource ? (
        <div className="fmm-sync-policy">
          <span className="fmm-signal">Routing mode</span>
          <Select
            value={new Set([pack.merge_mode.auxiliary, pack.merge_mode.delegation, pack.merge_mode.moa]).size > 1
              ? 'mixed' : pack.merge_mode.auxiliary}
            onValueChange={v => {
              if (v !== 'patch' && v !== 'replace') return
              updatePack(prev => ({ ...prev, merge_mode: { ...prev.merge_mode, auxiliary: v, delegation: v, moa: v } }))
            }}
          >
            <SelectTrigger size="sm" className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="patch">Merge</SelectItem>
              <SelectItem value="replace">Replace</SelectItem>
              <SelectItem disabled value="mixed">Mixed</SelectItem>
            </SelectContent>
          </Select>
          <span>Merge keeps extra routes and presets. Replace can remove them.</span>
        </div>
      ) : null}

      {/* Validation Banner (hard errors only) */}
      {errorIssues.length > 0 ? (
        <div className="px-5 pt-3">
          <div className="fmm-banner-danger">
            <div>
              <strong>{errorIssues.length} error(s) to fix before pushing:</strong>{' '}
              {errorIssues[0].message}
            </div>
          </div>
        </div>
      ) : null}

      {/* Master-Detail Body */}
      <PanelBody className="fmm-panel-body">
        {/* Left Column: Saved presets & Backups (Advanced mode only) */}
        {uiMode === 'advanced' ? (
          <div className="fmm-rail-col">
          <div className="fmm-rail-actions">
            <div className="flex items-center gap-1.5">
              <Button
                className="flex-1"
                onClick={() => {
                  setImportError(null)
                  setImportOpen(true)
                }}
                size="xs"
                type="button"
                variant="outline"
              >
                <Codicon name="cloud-download" size="0.75rem" />
                <span>Import</span>
              </Button>
              <Button
                className="flex-1"
                onClick={() => setExportPack(pack)}
                size="xs"
                type="button"
                variant="outline"
              >
                <Codicon name="export" size="0.75rem" />
                <span>Export</span>
              </Button>
            </div>

            <SegmentedControl
              className="w-full"
              onChange={setRailMode}
              options={[
                { id: 'packs', label: t('library.packsTab') },
                { id: 'history', label: t('library.historyTab') }
              ]}
              value={railMode}
            />
          </div>

          <PanelList
            className="fmm-panel-list"
            onSearchChange={setSearchText}
            searchPlaceholder={t('library.searchPlaceholder')}
            searchValue={searchText}
          >
            {railMode === 'packs' ? (
              filteredPacks.length === 0 ? (
                <PanelEmpty
                  description={t('library.emptyPacksDesc')}
                  icon="layers"
                  title={t('library.emptyPacks')}
                />
              ) : (
                filteredPacks.map(summary => (
                  <div className="mb-1" key={summary.name}>
                    <PanelListRow
                      active={!selectedAgentKey && pack.name === summary.name}
                      icon="layers"
                      menuItems={[
                        {
                          icon: 'export',
                          label: 'Export YAML / JSON',
                          onSelect: async () => {
                            const loaded = await readSavedProfile(summary.name)
                            if (loaded) setExportPack(loaded)
                          }
                        },
                        {
                          icon: 'edit',
                          label: 'Rename preset',
                          onSelect: () => openRenameDialog(summary)
                        },
                        {
                          icon: 'trash',
                          label: 'Delete preset',
                          tone: 'danger',
                          onSelect: () => setDeleteTargetName(summary.name)
                        }
                      ]}
                      meta={
                        <span className="flex items-center gap-1">
                          {summary.scope.auxiliary ? <PanelPill tone="muted">AUX {summary.aux_configured_count}</PanelPill> : null}
                          {summary.scope.delegation ? <PanelPill tone="muted">R {summary.routes_count}</PanelPill> : null}
                          {summary.scope.moa ? <PanelPill tone="muted">MOA {summary.moa_presets_count}</PanelPill> : null}
                        </span>
                      }
                      onSelect={() => void selectSavedProfile(summary)}
                      rowKey={summary.name}
                      title={summary.title}
                    />
                  </div>
                ))
              )
            ) : filteredSnapshots.length === 0 ? (
              <PanelEmpty
                description={t('library.emptySnapshotsDesc')}
                icon="history"
                title={t('library.emptySnapshots')}
              />
            ) : (
              filteredSnapshots.map(snap => (
                <PanelListRow
                  active={false}
                  icon="history"
                  key={JSON.stringify([snap.connection_id, snap.profile, snap.snapshot_id])}
                  meta="Restore"
                  onSelect={() => setRestoreTarget(snap)}
                  rowKey={JSON.stringify([snap.connection_id, snap.profile, snap.snapshot_id])}
                  title={`${snap.handle || snap.profile} · ${snap.pack_name}`}
                />
              ))
            )}
          </PanelList>
        </div>
        ) : null}

        {/* Center/Main Stage */}
        <PanelDetail>
          {!hasSource ? (
            <div className="fmm-banner-info" role="status">
              {loadingAgent || targetsQuery.isFetching ? 'Reading agent settings…'
                : 'Choose a connected agent or a saved preset to start. Use Advanced to import a preset.'}
            </div>
          ) : <>
          <div className="fmm-tabs-bar">
            <Tabs onValueChange={v => setActiveTab(v as MainTab)} value={activeTab}>
              <TabsList>
                <TabsTrigger value="primary">{t('workspace.tabPrimary')}</TabsTrigger>
                <TabsTrigger value="auxiliary">{t('workspace.tabAuxiliary')}</TabsTrigger>
                <TabsTrigger value="delegation">{t('workspace.tabDelegation')}</TabsTrigger>
                <TabsTrigger value="moa">{t('workspace.tabMoa')}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="pt-2">
            {activeTab === 'primary' ? (
              <PrimaryModelEditor
                onTogglePlane={plane => toggleScope(plane, false)}
                onUpdateFallbacks={nextFallbacks =>
                  updatePack(prev => ({
                    ...prev,
                    scope: { ...prev.scope, fallback_providers: true },
                    fallback_providers: nextFallbacks
                  }))
                }
                onUpdateModel={nextModel =>
                  updatePack(prev => ({
                    ...prev,
                    scope: { ...prev.scope, model: true },
                    model: nextModel
                  }))
                }
                onUpdateProviders={nextProviders =>
                  updatePack(prev => ({
                    ...prev,
                    scope: { ...prev.scope, providers: true },
                    providers: nextProviders
                  }))
                }
                ownerConnectionId={activeConnId ?? undefined}
                pack={pack}
                profile={activeProfile}
                simpleMode={uiMode === 'simple'}
                sourceFallbacks={sourceFallbacks}
                sourceMainModel={sourceMainModel}
                sourceProviders={sourceProviders}
              />
            ) : null}

            {activeTab === 'auxiliary' ? (
              <AuxiliaryEditor
                auxiliary={pack.auxiliary}
                disabled={!pack.scope.auxiliary}
                onChange={nextAux => updatePack(prev => ({ ...prev, auxiliary: nextAux }))}
                ownerConnectionId={activeConnId ?? undefined}
                profile={activeProfile}
                simpleMode={uiMode === 'simple'}
              />
            ) : null}

            {activeTab === 'delegation' ? (
              <DelegationEditor
                availableProfiles={availableProfilesOnActive}
                delegation={pack.delegation}
                disabled={!pack.scope.delegation}
                onChange={nextDel => updatePack(prev => ({ ...prev, delegation: nextDel }))}
                ownerConnectionId={activeConnId ?? undefined}
                profile={activeProfile}
                simpleMode={uiMode === 'simple'}
              />
            ) : null}

            {activeTab === 'moa' ? (
              <MoaEditor
                disabled={!pack.scope.moa}
                moa={pack.moa}
                onChange={nextMoa => updatePack(prev => ({ ...prev, moa: nextMoa }))}
                ownerConnectionId={activeConnId ?? undefined}
                profile={activeProfile}
                simpleMode={uiMode === 'simple'}
              />
            ) : null}
          </div>
          </>}
        </PanelDetail>
      </PanelBody>

      {/* Save preset Dialog */}
      <Dialog onOpenChange={setSaveOpen} open={saveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save preset</DialogTitle>
            <DialogDescription>
              Save these settings for reuse. Presets exclude credential values.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <div className="fmm-signal mb-1">Preset name</div>
              <Input
                onChange={e => setSaveTitle(e.target.value)}
                placeholder="e.g. Kosmos Standard"
                value={saveTitle}
              />
            </div>
            <div>
              <div className="fmm-signal mb-1">Notes (optional)</div>
              <Input
                onChange={e => setSaveDesc(e.target.value)}
                placeholder="Optional short description"
                value={saveDesc}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setSaveOpen(false)} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={!saveTitle.trim()} onClick={handleConfirmSaveProfile} type="button">
              Save preset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import YAML/JSON Dialog */}
      <Dialog onOpenChange={setImportOpen} open={importOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('library.importBtn')}</DialogTitle>
            <DialogDescription>
              Paste a YAML or JSON preset. Remove any private values before importing.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Textarea
              className="fmm-mono fmm-textarea-import"
              onChange={e => setImportText(e.target.value)}
              placeholder="Paste preset YAML or JSON…"
              value={importText}
            />
            {importError ? <div className="fmm-banner-danger">{importError}</div> : null}
          </div>
          <DialogFooter>
            <Button onClick={() => setImportOpen(false)} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={!importText.trim()} onClick={handleImport} type="button">
              Import preset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export YAML/JSON Dialog */}
      <Dialog onOpenChange={open => !open && setExportPack(null)} open={exportPack !== null}>
        <DialogContent className="fmm-dialog-md">
          <DialogHeader>
            <DialogTitle>Export preset · {exportPack?.title}</DialogTitle>
            <DialogDescription>
              Secret-free portable bundle (raw API keys removed; only symbolic ${'{ENV_VAR}'} refs kept).
            </DialogDescription>
          </DialogHeader>
          {exportPack ? (
            <div className="space-y-3 py-2">
              <div className="flex items-center justify-between">
                <SegmentedControl
                  onChange={setExportFormat}
                  options={[
                    { id: 'yaml', label: 'YAML' },
                    { id: 'json', label: 'JSON' }
                  ]}
                  sizing="content"
                  value={exportFormat}
                />
                <CopyButton
                  appearance="button"
                  buttonSize="xs"
                  label="Copy"
                  showLabel
                  text={serializePack(exportPack, exportFormat)}
                />
              </div>
              <pre className="fmm-export-pre">{serializePack(exportPack, exportFormat)}</pre>
            </div>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setExportPack(null)} type="button" variant="outline">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Saved preset Dialog */}
      <Dialog onOpenChange={open => !open && !renaming && setRenameTarget(null)} open={renameTarget !== null}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Saved preset</DialogTitle>
            <DialogDescription>
              Updates the name of "{renameTarget?.title ?? ''}". Live agent configs are not modified.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <div className="fmm-signal">New preset name</div>
            <Input
              autoFocus
              disabled={renaming}
              onChange={e => {
                setRenameTitle(e.target.value)
                if (renameError) setRenameError(null)
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' && renameTitle.trim() && !renaming) {
                  e.preventDefault()
                  void handleConfirmRenameProfile()
                }
              }}
              placeholder="e.g. Kosmos Standard"
              value={renameTitle}
            />
            {renameError ? <div className="fmm-banner-danger">{renameError}</div> : null}
          </div>
          <DialogFooter>
            <Button disabled={renaming} onClick={() => setRenameTarget(null)} type="button" variant="outline">
              Cancel
            </Button>
            <Button
              disabled={!renameTitle.trim() || renaming}
              onClick={() => void handleConfirmRenameProfile()}
              type="button"
            >
              {renaming ? 'Renaming…' : 'Rename preset'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete preset Confirmation */}
      <ConfirmDialog
        confirmLabel="Delete preset"
        description={`Remove saved preset "${deleteTargetName ?? ''}"? Live agent configs are not modified.`}
        destructive
        onClose={() => setDeleteTargetName(null)}
        onConfirm={async () => {
          if (!deleteTargetName) return
          await deleteStoredPack(ctx, deleteTargetName)
          await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
          host.notify({ kind: 'info', title: 'Preset deleted', message: `Deleted "${deleteTargetName}"` })
          setDeleteTargetName(null)
        }}
        open={deleteTargetName !== null}
        title="Delete saved preset?"
      />

      {/* Restore Backup Confirmation */}
      <ConfirmDialog
        confirmLabel="Restore Backup"
        description={
          restoreTarget
            ? `Restore ${restoreTarget.handle || restoreTarget.profile} to its backup from ${new Date(
                restoreTarget.created_at
              ).toLocaleString()}? This replaces the backed-up sections, including any later edits. It does not uninstall plugins.`
            : ''
        }
        onClose={() => setRestoreTarget(null)}
        onConfirm={async () => {
          if (!restoreTarget) return
          const res = await rollbackSnapshot(restoreTarget, targets)
          if (res.ok) {
            host.notify({ kind: 'success', title: 'Backup Restored', message: res.message })
            void fleetQuery.refetch()
            void snapshotsQuery.refetch()
          } else {
            host.notifyError(res.message, 'Restore Failed')
          }
          setRestoreTarget(null)
        }}
        open={restoreTarget !== null}
        title="Restore Agent Backup?"
      />

      {/* Push Settings to Agents Modal */}
      <PushDrawer
        ctx={ctx}
        inspections={inspections}
        loadingFleet={fleetQuery.isFetching}
        onInspectionsUpdated={upsertInspections}
        onOpenChange={open => pushDrawerAtom.set(open)}
        onPushCompleted={() => {
          void fleetQuery.refetch()
          void snapshotsQuery.refetch()
        }}
        onRefreshFleet={() => {
          void fleetQuery.refetch()
        }}
        open={pushOpen && hasSource && !loadingAgent}
        pack={pack}
        recoveryOwner={recoveryOwner}
        simpleMode={uiMode === 'simple'}
        sourceAgentKey={selectedAgentKey || undefined}
        sourceFallbacks={sourceFallbacks}
        sourceMainModel={sourceMainModel}
        sourcePlugins={sourcePlugins}
      />
    </div>
  )
}
