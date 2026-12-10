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
  ErrorState,
  host,
  Input,
  ListRow,
  PanelBody,
  PanelDetail,
  PanelEmpty,
  PanelHeader,
  PanelList,
  PanelListRow,
  PanelPill,
  PanelSectionLabel,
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
  ToggleRow,
  usePluginI18n,
  useQuery,
  useQueryClient,
  useValue,
  type WritableAtom
} from '@hermes/plugin-sdk'
import { useEffect, useMemo, useState } from 'react'

import {
  capturePackFromConfig,
  createBlankPack,
  deepClone,
  parsePackText,
  serializePack,
  validatePack
} from '../pack-utils'
import {
  deleteStoredPack,
  discoverFleetTargets,
  getStoredActivePackName,
  inspectTarget,
  listAllSnapshots,
  listStoredPacks,
  loadStoredPack,
  saveStoredPack,
  setStoredActivePackName
} from '../transport'
import type {
  MergeMode,
  ModelMatrixPack,
  PackSummary,
  PlaneKey,
  TargetInspection
} from '../types'
import { AuxiliaryEditor } from './AuxiliaryEditor'
import { DelegationEditor } from './DelegationEditor'
import { DriftMatrix } from './DriftMatrix'
import { MoaEditor } from './MoaEditor'
import { PushDrawer } from './PushDrawer'
import { SnapshotHistory } from './SnapshotHistory'

interface MatrixWorkspaceProps {
  ctx: PluginContext
  pushDrawerAtom: WritableAtom<boolean>
}

type MainTab = 'auxiliary' | 'delegation' | 'moa' | 'drift'
type RailMode = 'packs' | 'history'

export function MatrixWorkspace({ ctx, pushDrawerAtom }: MatrixWorkspaceProps) {
  const t = usePluginI18n('fleet-model-matrix')
  const qc = useQueryClient()
  const activeProfile = useValue(host.state.profile)
  const activeConnId = useValue(host.state.connectionId)
  const pushOpen = useValue(pushDrawerAtom)

  const [railMode, setRailMode] = useState<RailMode>('packs')
  const [searchText, setSearchText] = useState('')
  const [activeTab, setActiveTab] = useState<MainTab>('auxiliary')
  const [pack, setPack] = useState<ModelMatrixPack>(() => createBlankPack('fleet-prod', 'Fleet Production'))
  const [dirty, setDirty] = useState(false)
  const [pushPreselectKeys, setPushPreselectKeys] = useState<string[] | undefined>(undefined)

  // Modals
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureSourceKey, setCaptureSourceKey] = useState('')
  const [captureName, setCaptureName] = useState('fleet-capture')
  const [captureTitle, setCaptureTitle] = useState('Captured Fleet Pack')
  const [captureIncludeModel, setCaptureIncludeModel] = useState(false)

  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState<string | null>(null)

  const [exportPack, setExportPack] = useState<ModelMatrixPack | null>(null)
  const [exportFormat, setExportFormat] = useState<'yaml' | 'json'>('yaml')

  const [deleteTargetName, setDeleteTargetName] = useState<string | null>(null)

  const packsQuery = useQuery({
    queryKey: ['fmm-packs'],
    queryFn: () => listStoredPacks(ctx)
  })

  const fleetQuery = useQuery({
    queryKey: ['fmm-fleet-targets'],
    queryFn: async () => {
      const { targets, unreachableSources } = await discoverFleetTargets()
      const inspections = await Promise.all(targets.map(tgt => inspectTarget(tgt)))
      return { targets, inspections, unreachableSources }
    },
    staleTime: 20_000
  })

  const targets = fleetQuery.data?.targets ?? []
  const inspections = fleetQuery.data?.inspections ?? []

  const snapshotsQuery = useQuery({
    queryKey: ['fmm-snapshots', targets.map(x => x.key).join(',')],
    queryFn: () => listAllSnapshots(ctx, targets),
    enabled: railMode === 'history' || targets.length > 0
  })

  // Load initial pack on first mount
  useEffect(() => {
    let cancelled = false
    const storedName = getStoredActivePackName(ctx)
    const list = packsQuery.data ?? []
    const toLoad = storedName && list.some(p => p.name === storedName) ? storedName : list[0]?.name
    if (toLoad && !dirty) {
      loadStoredPack(ctx, toLoad).then(loaded => {
        if (!cancelled && loaded) {
          setPack(loaded)
          setDirty(false)
        }
      })
    }
    return () => {
      cancelled = true
    }
  }, [ctx, packsQuery.data]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectPack = async (summary: PackSummary) => {
    const loaded = await loadStoredPack(ctx, summary.name)
    if (loaded) {
      setPack(loaded)
      setDirty(false)
      setStoredActivePackName(ctx, loaded.name)
    }
  }

  const updatePack = (updater: (prev: ModelMatrixPack) => ModelMatrixPack) => {
    setPack(prev => updater(prev))
    setDirty(true)
  }

  const handleSavePack = async () => {
    try {
      const saved = await saveStoredPack(ctx, pack)
      setPack(saved)
      setDirty(false)
      setStoredActivePackName(ctx, saved.name)
      await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
      await qc.invalidateQueries({ queryKey: ['fmm-fleet-targets'] })
      host.notify({ kind: 'success', title: 'Pack Saved', message: `Saved pack "${saved.title}"` })
    } catch (err) {
      host.notifyError(err, 'Could not save pack')
    }
  }

  useEffect(() => {
    if (captureOpen && !captureSourceKey) {
      const firstOk = inspections.find(i => i.ok)
      if (firstOk) setCaptureSourceKey(firstOk.target.key)
    }
  }, [captureOpen, captureSourceKey, inspections])

  const handleCapture = async () => {
    const insp = inspections.find(i => i.target.key === captureSourceKey && i.ok)
    if (!insp) return
    try {
      const cleanName = captureName.trim().replace(/[^a-zA-Z0-9._-]/g, '-') || 'fleet-capture'
      const captured = capturePackFromConfig(insp.rawConfig, {
        name: cleanName,
        title: captureTitle.trim() || cleanName,
        source_hint: insp.target.handle,
        scope: { model: captureIncludeModel }
      })
      const saved = await saveStoredPack(ctx, captured)
      setPack(saved)
      setDirty(false)
      setStoredActivePackName(ctx, saved.name)
      setCaptureOpen(false)
      await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
      await qc.invalidateQueries({ queryKey: ['fmm-fleet-targets'] })
      host.notify({
        kind: 'success',
        title: 'Pack Captured',
        message: `Captured secret-free pack from ${insp.target.handle}`
      })
    } catch (err) {
      host.notifyError(err, 'Could not capture pack')
    }
  }

  const handleImport = async () => {
    try {
      setImportError(null)
      const parsed = parsePackText(importText)
      const saved = await saveStoredPack(ctx, parsed)
      setPack(saved)
      setDirty(false)
      setStoredActivePackName(ctx, saved.name)
      setImportOpen(false)
      setImportText('')
      await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
      await qc.invalidateQueries({ queryKey: ['fmm-fleet-targets'] })
      host.notify({ kind: 'success', title: 'Pack Imported', message: `Imported pack "${saved.title}"` })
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

  const toggleScope = (plane: PlaneKey) => {
    updatePack(prev => ({
      ...prev,
      scope: { ...prev.scope, [plane]: !prev.scope[plane] }
    }))
  }

  const globalMergeMode: MergeMode =
    pack.merge_mode.moa === 'patch' && pack.merge_mode.delegation === 'patch' ? 'patch' : 'replace'

  const setGlobalMergeMode = (mode: MergeMode) => {
    updatePack(prev => ({
      ...prev,
      merge_mode: {
        ...prev.merge_mode,
        auxiliary: mode === 'replace' ? 'replace' : 'patch',
        delegation: mode,
        moa: mode
      }
    }))
  }

  const availableProfilesOnActive = useMemo(
    () =>
      inspections
        .filter(i => i.target.connectionId === (activeConnId || 'local'))
        .map(i => i.target.targetProfile),
    [activeConnId, inspections]
  )

  return (
    <div className="fmm-root">
      {/* Top Stage Header (native PanelHeader adapts to Portal Redesign & Classic shells) */}
      <PanelHeader
        actions={
          <div className="fmm-header-controls">
            <Button onClick={handleSavePack} size="sm" type="button" variant={dirty ? 'secondary' : 'outline'}>
              <Codicon name="save" size="0.85rem" />
              <span>{t('workspace.savePack')}</span>
            </Button>
            <Button
              disabled={errorIssues.length > 0}
              onClick={() => {
                setPushPreselectKeys(undefined)
                pushDrawerAtom.set(true)
              }}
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
          ) : (
            <span className="fmm-mono text-xs text-muted-foreground">{pack.name}</span>
          )
        }
        subtitle={
          pack.source_hint
            ? `${t('plugin.subtitle')} · captured from ${pack.source_hint}`
            : t('plugin.subtitle')
        }
        title={pack.title || t('plugin.title')}
      />

      {/* Plane Scope Toggles & Merge Mode */}
      <div className="fmm-scope-bar">
        <div className="fmm-scope-pills">
          <span className="fmm-signal mr-1">{t('workspace.scopeLabel')}</span>
          {(
            [
              ['auxiliary', 'Auxiliary'],
              ['delegation', 'Delegation Routes'],
              ['moa', 'MoA Presets']
            ] as const
          ).map(([key, label]) => (
            <button
              className="fmm-scope-chip"
              data-active={pack.scope[key] ? 'true' : 'false'}
              key={key}
              onClick={() => toggleScope(key)}
              type="button"
            >
              <Codicon name={pack.scope[key] ? 'check' : 'circle-outline'} size="0.75rem" />
              <span>{label}</span>
            </button>
          ))}

          <Separator className="mx-1 h-4" orientation="vertical" />

          {(
            [
              ['model', 'Main Model (Opt-in)'],
              ['fallback_providers', 'Fallbacks (Opt-in)'],
              ['providers', 'Provider Stubs (Opt-in)']
            ] as const
          ).map(([key, label]) => (
            <button
              className="fmm-scope-chip"
              data-active={pack.scope[key] ? 'true' : 'false'}
              data-optin="true"
              key={key}
              onClick={() => toggleScope(key)}
              type="button"
            >
              <Codicon name={pack.scope[key] ? 'check' : 'add'} size="0.75rem" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="fmm-signal">{t('workspace.mergeLabel')}</span>
          <SegmentedControl
            onChange={setGlobalMergeMode}
            options={[
              { id: 'replace', label: t('workspace.mergeReplace') },
              { id: 'patch', label: t('workspace.mergePatch') }
            ]}
            sizing="content"
            value={globalMergeMode}
          />
        </div>
      </div>

      {/* Validation Banner */}
      {errorIssues.length > 0 ? (
        <div className="px-5 pt-3">
          <div className="fmm-banner-danger">
            <div>
              <strong>{errorIssues.length} validation error(s) must be resolved before pushing:</strong>{' '}
              {errorIssues[0].message}
            </div>
          </div>
        </div>
      ) : null}

      {/* Master-Detail Body using native PanelBody + PanelList + PanelDetail */}
      <PanelBody className="fmm-panel-body">
        {/* Left Column: Pack Library & Rollback History */}
        <div className="fmm-rail-col">
          <div className="fmm-rail-actions">
            <Button
              onClick={() => {
                const firstOk = inspections.find(i => i.ok)
                if (firstOk) setCaptureSourceKey(firstOk.target.key)
                setCaptureOpen(true)
              }}
              size="sm"
              type="button"
              variant="secondary"
            >
              <Codicon name="device-camera" size="0.85rem" />
              <span>{t('library.captureBtn')}</span>
            </Button>

            <div className="flex items-center gap-1.5">
              <Button
                className="flex-1"
                onClick={() => {
                  const n = `pack-${(packsQuery.data?.length ?? 0) + 1}`
                  setPack(createBlankPack(n, `New Pack ${(packsQuery.data?.length ?? 0) + 1}`))
                  setDirty(true)
                }}
                size="xs"
                type="button"
                variant="outline"
              >
                <Codicon name="add" size="0.75rem" />
                <span>New</span>
              </Button>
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
                      active={pack.name === summary.name}
                      icon="layers"
                      menuItems={[
                        {
                          icon: 'export',
                          label: 'Export YAML / JSON',
                          onSelect: async () => {
                            const loaded = await loadStoredPack(ctx, summary.name)
                            if (loaded) setExportPack(loaded)
                          }
                        },
                        {
                          icon: 'trash',
                          label: 'Delete Pack',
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
                      onSelect={() => selectPack(summary)}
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
                  key={snap.snapshot_id}
                  meta={`Tier ${snap.tier}`}
                  onSelect={() => setActiveTab('drift')}
                  rowKey={snap.snapshot_id}
                  title={`${snap.handle || snap.profile} · ${snap.pack_name}`}
                />
              ))
            )}
          </PanelList>
        </div>

        {/* Center/Main Stage */}
        <PanelDetail>
          <div className="fmm-tabs-bar">
            <Tabs onValueChange={v => setActiveTab(v as MainTab)} value={activeTab}>
              <TabsList>
                <TabsTrigger value="auxiliary">{t('workspace.tabAuxiliary')}</TabsTrigger>
                <TabsTrigger value="delegation">{t('workspace.tabDelegation')}</TabsTrigger>
                <TabsTrigger value="moa">{t('workspace.tabMoa')}</TabsTrigger>
                <TabsTrigger value="drift">{t('workspace.tabDrift')}</TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex items-center gap-2">
              <Button
                onClick={() => setExportPack(pack)}
                size="xs"
                type="button"
                variant="ghost"
              >
                <Codicon name="export" size="0.8rem" />
                <span>{t('library.exportBtn')}</span>
              </Button>
            </div>
          </div>

          <div className="pt-2">
            {activeTab === 'auxiliary' ? (
              <AuxiliaryEditor
                auxiliary={pack.auxiliary}
                disabled={!pack.scope.auxiliary}
                onChange={nextAux => updatePack(prev => ({ ...prev, auxiliary: nextAux }))}
                ownerConnectionId={activeConnId ?? undefined}
                profile={activeProfile}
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
              />
            ) : null}

            {activeTab === 'moa' ? (
              <MoaEditor
                disabled={!pack.scope.moa}
                moa={pack.moa}
                onChange={nextMoa => updatePack(prev => ({ ...prev, moa: nextMoa }))}
                ownerConnectionId={activeConnId ?? undefined}
                profile={activeProfile}
              />
            ) : null}

            {activeTab === 'drift' ? (
              <div className="space-y-6">
                {fleetQuery.error ? (
                  <ErrorState
                    description={String(fleetQuery.error)}
                    title="Could not enumerate connected fleet"
                  />
                ) : (
                  <DriftMatrix
                    inspections={inspections}
                    loading={fleetQuery.isFetching}
                    onOpenPushForTarget={targetKey => {
                      setPushPreselectKeys([targetKey])
                      pushDrawerAtom.set(true)
                    }}
                    onPullTargetIntoPack={(insp: TargetInspection) => {
                      const pulled = capturePackFromConfig(insp.rawConfig, {
                        name: pack.name,
                        title: pack.title,
                        source_hint: insp.target.handle,
                        scope: pack.scope
                      })
                      setPack(pulled)
                      setDirty(true)
                      host.notify({
                        kind: 'info',
                        title: 'Pulled Live Routing',
                        message: `Pulled routing state from ${insp.target.handle} into "${pack.title}"`
                      })
                    }}
                    onRefresh={() => fleetQuery.refetch()}
                    pack={pack}
                  />
                )}

                <div className="fmm-section">
                  <div className="fmm-section-head">
                    <h3 className="fmm-section-title">Rollback History</h3>
                    <Button onClick={() => snapshotsQuery.refetch()} size="xs" type="button" variant="ghost">
                      <Codicon name="refresh" size="0.8rem" />
                      <span>Refresh</span>
                    </Button>
                  </div>
                  <SnapshotHistory
                    onRestored={() => {
                      fleetQuery.refetch()
                      snapshotsQuery.refetch()
                    }}
                    snapshots={snapshotsQuery.data ?? []}
                    targets={targets}
                  />
                </div>
              </div>
            ) : null}

            {/* Pack Metadata Section at bottom of editor tabs */}
            {activeTab !== 'drift' ? (
              <div className="fmm-section mt-6">
                <PanelSectionLabel className="mb-2">Pack Identity</PanelSectionLabel>
                <div className="fmm-flat-group">
                  <div className="fmm-flat-row">
                    <div className="w-full">
                      <ListRow
                        action={
                          <Input
                            className="w-64"
                            onChange={e => updatePack(prev => ({ ...prev, title: e.target.value }))}
                            value={pack.title}
                          />
                        }
                        description="Display title shown in Pack Library and Push Drawer"
                        title="Pack Title"
                      />
                    </div>
                  </div>
                  <div className="fmm-flat-row">
                    <div className="w-full">
                      <ListRow
                        action={
                          <Input
                            className="fmm-mono w-64"
                            onChange={e =>
                              updatePack(prev => ({
                                ...prev,
                                name: e.target.value.replace(/[^a-zA-Z0-9._-]/g, '-')
                              }))
                            }
                            value={pack.name}
                          />
                        }
                        description="Unique slug used by CLI and RPC (^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$)"
                        title="Pack Slug"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </PanelDetail>
      </PanelBody>

      {/* Capture from Live Agent Dialog */}
      <Dialog onOpenChange={setCaptureOpen} open={captureOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('library.captureBtn')}</DialogTitle>
            <DialogDescription>
              Reads Auxiliary, Delegation, and MoA config from any live agent while stripping all API keys and secrets.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <div className="fmm-signal mb-1">Source Agent</div>
              <Select onValueChange={setCaptureSourceKey} value={captureSourceKey}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose a reachable agent…" />
                </SelectTrigger>
                <SelectContent>
                  {inspections
                    .filter(i => i.ok)
                    .map(i => (
                      <SelectItem key={i.target.key} value={i.target.key}>
                        {i.target.handle} ({i.target.connectionLabel})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="fmm-signal mb-1">Pack Title</div>
              <Input onChange={e => setCaptureTitle(e.target.value)} value={captureTitle} />
            </div>
            <div>
              <div className="fmm-signal mb-1">Pack Slug</div>
              <Input
                className="fmm-mono"
                onChange={e => setCaptureName(e.target.value)}
                value={captureName}
              />
            </div>
            <ToggleRow
              checked={captureIncludeModel}
              description="Keep OFF by default so specialist agents preserve their primary model."
              label="Include Primary Model (Opt-in)"
              onChange={setCaptureIncludeModel}
            />
          </div>
          <DialogFooter>
            <Button onClick={() => setCaptureOpen(false)} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={!captureSourceKey} onClick={handleCapture} type="button">
              Capture Pack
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
              Paste YAML or JSON pack content. Literal secrets are automatically stripped on import.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Textarea
              className="fmm-mono fmm-textarea-import"
              onChange={e => setImportText(e.target.value)}
              placeholder="Paste Model Matrix Pack YAML or JSON…"
              value={importText}
            />
            {importError ? <div className="fmm-banner-danger">{importError}</div> : null}
          </div>
          <DialogFooter>
            <Button onClick={() => setImportOpen(false)} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={!importText.trim()} onClick={handleImport} type="button">
              Import Pack
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export YAML/JSON Dialog */}
      <Dialog onOpenChange={open => !open && setExportPack(null)} open={exportPack !== null}>
        <DialogContent className="fmm-dialog-md">
          <DialogHeader>
            <DialogTitle>Export Pack · {exportPack?.title}</DialogTitle>
            <DialogDescription>
              Secret-free portable bundle (raw API keys removed; only symbolic ${'{ENV_VAR}'} refs kept).
            </DialogDescription>
          </DialogHeader>
          {exportPack ? (
            <div className="space-y-3 py-2">
              <div className="flex items-center justify-between">
                <SegmentedControl
                  onChange={v => setExportFormat(v)}
                  options={[
                    { id: 'yaml', label: 'YAML' },
                    { id: 'json', label: 'JSON' }
                  ]}
                  sizing="content"
                  value={exportFormat}
                />
                <CopyButton
                  appearance="button"
                  label="Copy Bundle"
                  showLabel
                  text={serializePack(exportPack, exportFormat)}
                />
              </div>
              <Textarea
                className="fmm-mono fmm-textarea-export"
                readOnly
                value={serializePack(exportPack, exportFormat)}
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setExportPack(null)} type="button" variant="outline">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Pack Confirm */}
      <ConfirmDialog
        confirmLabel="Delete Pack"
        description={
          deleteTargetName
            ? `Permanently remove "${deleteTargetName}" from your saved pack library?`
            : undefined
        }
        destructive
        onClose={() => setDeleteTargetName(null)}
        onConfirm={async () => {
          if (!deleteTargetName) return
          await deleteStoredPack(ctx, deleteTargetName)
          await qc.invalidateQueries({ queryKey: ['fmm-packs'] })
          if (pack.name === deleteTargetName) {
            setPack(createBlankPack('fleet-prod', 'Fleet Production'))
            setDirty(false)
          }
          setDeleteTargetName(null)
        }}
        open={deleteTargetName !== null}
        title="Delete Matrix Pack?"
      />

      {/* Push Drawer Modal */}
      <PushDrawer
        ctx={ctx}
        initialSelectedKeys={pushPreselectKeys}
        inspections={inspections}
        onOpenChange={nextOpen => pushDrawerAtom.set(nextOpen)}
        onPushCompleted={() => {
          void qc.invalidateQueries({ queryKey: ['fmm-fleet-targets'] })
          void qc.invalidateQueries({ queryKey: ['fmm-snapshots'] })
          void fleetQuery.refetch()
          void snapshotsQuery.refetch()
        }}
        onRefreshFleet={() => fleetQuery.refetch()}
        open={pushOpen}
        pack={deepClone(pack)}
      />
    </div>
  )
}
