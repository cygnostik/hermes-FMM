import {
  AgentOrb,
  Badge,
  Button,
  Checkbox,
  Codicon,
  ConnectionGlyph,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Loader,
  type PluginContext,
  randomUuid,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusDot,
  ToggleRow,
  usePluginI18n
} from '@hermes/plugin-sdk'
import { useEffect, useMemo, useState } from 'react'

import { stripSecrets, withFallbackScope } from '../pack-utils'
import {
  detectRequiredPluginsForPack,
  evaluateTargetPreflight,
  inspectTarget,
  loadTargetGroups,
  previewProviderAccess,
  previewTargetChanges,
  pushPackToFleet,
  recoveryNotice,
  saveTargetGroups
} from '../transport'
import type {
  DiffItem,
  AgentPluginRow,
  FallbackProviderEntry,
  ModelMatrixPack,
  ProviderAccessPlan,
  PushTargetDecision,
  PushTargetOutcome,
  TargetGroup,
  TargetInspection
} from '../types'

interface PushDrawerProps {
  ctx: PluginContext
  open: boolean
  onOpenChange: (open: boolean) => void
  pack: ModelMatrixPack
  recoveryOwner: string | null
  inspections: TargetInspection[]
  loadingFleet?: boolean
  sourceAgentKey?: string
  sourceInspection?: TargetInspection
  sourceMainModel?: Record<string, unknown>
  sourceFallbacks?: FallbackProviderEntry[]
  sourcePlugins: AgentPluginRow[]
  simpleMode?: boolean
  onRefreshFleet: () => void
  onInspectionsUpdated?: (fresh: TargetInspection[]) => void
  onPushCompleted: () => void
}

function defaultDecision(selected: boolean): PushTargetDecision {
  return {
    selected,
    skipPlanes: {},
    keepDefaultDelegation: false
  }
}

type RecoveryNotice = NonNullable<ReturnType<typeof recoveryNotice>>

type Preview = { changes: DiffItem[]; error?: string; accessPlan?: ProviderAccessPlan }
function renderValue(value: unknown) {
  if (value === undefined || value === null || value === '') return 'Unset'
  if (typeof value !== 'object') return String(value)
  return JSON.stringify(value, null, 2)
}

function ChangeList({ preview, fallback }: { preview?: Preview; fallback: boolean }) {
  if (!preview) return <div className="fmm-preview-note">Comparing settings…</div>
  if (preview.error) return <div role="alert" className="fmm-banner-danger">{preview.error}</div>
  if (!preview.changes.length && preview.accessPlan) return null
  if (!preview.changes.length) return <div className="fmm-preview-note">No changes</div>
  return (
    <details className="fmm-change-list">
      <summary>
        {preview.changes.length} {preview.changes.length === 1 ? 'change' : 'changes'}
        {fallback ? ' · Estimated from CLI settings' : ' · Compare settings'}
      </summary>
      <div className="fmm-comparison fmm-comparison-header">
        <span>Setting</span><span>Current</span><span>Proposed</span>
      </div>
      {preview.changes.map((item, i) => (
        <div className="fmm-comparison" key={item.path + i}>
          <div><strong>{item.path}</strong><small>{item.kind}</small></div>
          <pre aria-label="Current">{renderValue(item.before)}</pre>
          <pre aria-label="Proposed">{renderValue(item.after)}</pre>
        </div>
      ))}
    </details>
  )
}

export function PushDrawer({
  ctx,
  open,
  onOpenChange,
  pack,
  recoveryOwner,
  inspections,
  loadingFleet = false,
  sourceAgentKey,
  sourceInspection,
  sourceMainModel,
  sourceFallbacks,
  sourcePlugins,
  simpleMode,
  onRefreshFleet,
  onInspectionsUpdated,
  onPushCompleted
}: PushDrawerProps) {
  const t = usePluginI18n('fleet-model-matrix')
  const [decisions, setDecisions] = useState<Record<string, PushTargetDecision>>({})
  const [autoEnablePlugins, setAutoEnablePlugins] = useState(false)
  const [copyMainModel, setCopyMainModel] = useState(false)
  const [copyFallbacks, setCopyFallbacks] = useState(false)
  const [groups, setGroups] = useState<TargetGroup[]>(() => loadTargetGroups(ctx))
  const [newGroupName, setNewGroupName] = useState('')
  const [running, setRunning] = useState(false)
  const [run, setRun] = useState<{ owner: string | null; outcomes: Record<string, PushTargetOutcome> }>()
  const outcomes = run && run.owner === recoveryOwner ? run.outcomes : {}
  // PushDrawer stays mounted for this workspace, including while its dialog is closed.
  const [notices, setNotices] = useState<Record<string, RecoveryNotice>>({})

  useEffect(() => {
    if (!open) return
    setCopyMainModel(Boolean(pack.scope.model))
    setCopyFallbacks(Boolean(pack.scope.fallback_providers))
  }, [open, pack.scope.model, pack.scope.fallback_providers])

  const effectivePushPack = useMemo<ModelMatrixPack>(() => {
    if (!simpleMode) return pack
    const next = withFallbackScope(pack, copyFallbacks, sourceFallbacks)
    next.scope.model = copyMainModel
    if (copyMainModel) {
      next.model =
        pack.model ??
        (sourceMainModel ? (stripSecrets(sourceMainModel) as ModelMatrixPack['model']) : undefined)
    }
    return next
  }, [simpleMode, copyMainModel, copyFallbacks, pack, sourceMainModel, sourceFallbacks])

  const effectiveAutoEnable = autoEnablePlugins

  const requiredPlugins = useMemo(
    () => detectRequiredPluginsForPack(effectivePushPack, effectivePushPack.scope, sourcePlugins),
    [effectivePushPack, sourcePlugins]
  )

  useEffect(() => {
    setRun(undefined)
    if (open) {
      setAutoEnablePlugins(false)
      setDecisions({})
    }
  }, [open])

  // A background refresh must never expand the user's selection or erase the last result.
  useEffect(() => {
    if (!open || loadingFleet || running) return
    setDecisions(prev => {
      const keep = new Set(inspections.filter(i => i.ok).map(i => i.target.key))
      return Object.keys(prev).some(k => !keep.has(k))
        ? Object.fromEntries(Object.entries(prev).filter(([key]) => keep.has(key)))
        : prev
    })
  }, [open, loadingFleet, running, inspections])

  const groupedByMachine = useMemo(() => {
    const map = new Map<
      string,
      {
        connectionId: string
        label: string
        kind: string
        items: TargetInspection[]
      }
    >()
    for (const insp of inspections) {
      const tInfo = insp.target
      const existing = map.get(tInfo.connectionId) ?? {
        connectionId: tInfo.connectionId,
        label: tInfo.connectionLabel,
        kind: tInfo.connectionKind,
        items: []
      }
      existing.items.push(insp)
      map.set(tInfo.connectionId, existing)
    }
    return [...map.values()]
  }, [inspections])

  const profilesByMachine = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const grp of groupedByMachine) {
      map.set(
        grp.connectionId,
        grp.items.map(i => i.target.targetProfile)
      )
    }
    return map
  }, [groupedByMachine])

  const preflightMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateTargetPreflight>>()
    for (const insp of inspections) {
      const dec = decisions[insp.target.key] ?? defaultDecision(false)
      const machineProfiles = profilesByMachine.get(insp.target.connectionId) ?? []
      map.set(
        insp.target.key,
        evaluateTargetPreflight(insp, effectivePushPack, machineProfiles, dec, {
          autoEnablePlugins: effectiveAutoEnable,
          sourcePlugins
        })
      )
    }
    return map
  }, [decisions, inspections, effectivePushPack, profilesByMachine, effectiveAutoEnable, sourcePlugins])

  const selection = useMemo(() => inspections.filter(i => i.ok && decisions[i.target.key]?.selected),
    [inspections, decisions])
  const selectedCount = selection.length
  const blocked = selection.some(i => preflightMap.get(i.target.key)?.some(v => v.severity === 'error'))
  // Consent belongs only to this open review, live source and exact set of
  // destinations and settings. A refresh or selection change invalidates it.
  const review = useMemo(() => ({ selection, pack: effectivePushPack, decisions, sourceInspection, open }),
    [selection, effectivePushPack, decisions, sourceInspection, open])
  const [approved, setApproved] = useState<typeof review>()
  const canLink = !!sourceInspection?.ok && selection.some(i => i.target.key !== sourceInspection.target.key &&
    preflightMap.get(i.target.key)?.some(issue => issue.canLinkAccess))
  const copyAccess = canLink && approved === review
  const request = useMemo(() => ({ ...review, copyAccess }), [review, copyAccess])
  const [comparison, setComparison] = useState<{ request: typeof request; byKey: Record<string, Preview> }>()
  const previews = comparison?.request === request ? comparison.byKey : {}
  useEffect(() => {
    if (!open || !request.selection.length || loadingFleet || running || blocked) return
    let cancelled = false
    let cursor = 0
    // Bound RPC fan-out. Discard stale responses after any change to targets or overrides.
    const compare = async () => {
      while (!cancelled && cursor < request.selection.length) {
        const inspection = request.selection[cursor++]
        const key = inspection.target.key
        let preview: Preview
        try {
          const changes = await previewTargetChanges(inspection, request.pack, request.decisions[key])
          const needsAccess = request.copyAccess && key !== request.sourceInspection?.target.key
          const accessPlan = await previewProviderAccess(needsAccess, request.sourceInspection,
            inspection, request.pack, request.decisions[key])
          preview = { changes, accessPlan }
        } catch (error) {
          preview = { changes: [], error: error instanceof Error ? error.message : 'Could not compare settings.' }
        }
        if (!cancelled) setComparison(prev => ({
          request, byKey: { ...(prev?.request === request ? prev.byKey : {}), [key]: preview }
        }))
      }
    }
    for (let i = 0; i < Math.min(3, request.selection.length); i++) void compare()
    return () => { cancelled = true }
  }, [open, request, loadingFleet, running, blocked])
  const ready = !loadingFleet && !blocked && selection.every(i => {
    const preview = previews[i.target.key]
    return preview && !preview.error
  })
  const changed = selection.filter(i => previews[i.target.key]?.changes.length || previews[i.target.key]?.accessPlan)
  const canApply = !running && ready && changed.length > 0
  const missingAccess = selection.some(i => preflightMap.get(i.target.key)?.some(issue =>
    issue.code === 'missing_credentials' && !previews[i.target.key]?.accessPlan?.providers.includes(issue.provider ?? '')))

  const toggleTarget = (key: string, checked: boolean) => {
    setDecisions(prev => ({
      ...prev,
      [key]: { ...(prev[key] ?? defaultDecision(false)), selected: checked }
    }))
  }

  const toggleMachineAll = (connectionId: string, checked: boolean) => {
    const grp = groupedByMachine.find(g => g.connectionId === connectionId)
    if (!grp) return
    setDecisions(prev => {
      const next = { ...prev }
      for (const item of grp.items) {
        if (!item.ok && checked) continue
        next[item.target.key] = { ...(next[item.target.key] ?? defaultDecision(false)), selected: checked }
      }
      return next
    })
  }

  const selectPreset = (mode: 'others' | 'all' | 'none') => {
    setDecisions(prev => {
      const next = { ...prev }
      for (const insp of inspections) {
        const selected =
          mode === 'none'
            ? false
            : mode === 'all'
              ? insp.ok
              : insp.ok && insp.target.key !== sourceAgentKey
        next[insp.target.key] = { ...(next[insp.target.key] ?? defaultDecision(false)), selected }
      }
      return next
    })
  }

  const saveGroup = () => {
    const name = newGroupName.trim()
    if (!name) return
    const targetKeys = Object.entries(decisions)
      .filter(([, d]) => d.selected)
      .map(([k]) => k)
    if (targetKeys.length === 0) return
    const nextGroup: TargetGroup = { id: randomUuid(), name, targetKeys }
    const next = [...groups.filter(g => g.name !== name), nextGroup]
    setGroups(next)
    saveTargetGroups(ctx, next)
    setNewGroupName('')
  }

  const applyGroup = (groupId: string) => {
    const grp = groups.find(g => g.id === groupId)
    if (!grp) return
    setDecisions(prev => {
      const next = { ...prev }
      for (const insp of inspections) {
        next[insp.target.key] = {
          ...(next[insp.target.key] ?? defaultDecision(false)),
          selected: insp.ok && grp.targetKeys.includes(insp.target.key)
        }
      }
      return next
    })
  }

  const executePush = async () => {
    if (!canApply) return
    const toApply = Object.fromEntries(changed.map(i => [i.target.key, {
      ...decisions[i.target.key], accessPlan: previews[i.target.key]?.accessPlan
    }]))
    setRunning(true)
    setRun(undefined)
    try {
      const results = await pushPackToFleet(
        ctx,
        inspections,
        effectivePushPack,
        toApply,
        outcome => {
          setRun(prev => ({
            owner: recoveryOwner,
            outcomes: { ...prev?.outcomes, [outcome.targetKey]: outcome }
          }))
          if (outcome.status !== 'error' || !outcome.snapshotId) return
          const destination = changed.find(i => i.target.key === outcome.targetKey)?.target
          const notice = destination && recoveryNotice(recoveryOwner, destination, outcome)
          if (notice) setNotices(prev => ({ ...prev, [notice.key]: notice }))
        },
        { autoEnablePlugins: effectiveAutoEnable, sourcePlugins }
      )
      const pushedKeys = new Set(
        results.filter(r => r.status === 'verified').map(r => r.targetKey)
      )
      if (pushedKeys.size > 0 && onInspectionsUpdated) {
        const pushedTargets = inspections
          .filter(i => pushedKeys.has(i.target.key))
          .map(i => i.target)
        const fresh = await Promise.all(
          pushedTargets.map(tgt => inspectTarget(tgt, { foreground: true }))
        )
        onInspectionsUpdated(fresh)
      }
      setDecisions({})
      onPushCompleted()
    } finally {
      setApproved(undefined)
      setRunning(false)
    }
  }

  const outcomeList = Object.values(outcomes)

  return (
    <Dialog onOpenChange={next => { if (!running) onOpenChange(next) }} open={open}>
      <DialogContent className="fmm-dialog-wide">
        <DialogHeader>
          <DialogTitle>{t('push.title')}</DialogTitle>
          <DialogDescription>
            {pack.title} · {t('push.subtitle')}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="fmm-push-scroll">
          {requiredPlugins.length > 0 || sourceInspection?.ok ? (
            <div className="fmm-flat-group mb-4">
              {requiredPlugins.length > 0 ? (
                <div className="fmm-flat-row">
                  <div className="w-full">
                    <ToggleRow
                      checked={autoEnablePlugins}
                      description={`Allow Hermes to install or enable ${requiredPlugins.map(p => p.name).join(', ')} on selected agents. Restoring model settings will leave plugins installed.`}
                      disabled={running}
                      label="Install and enable required plugins for this push"
                      onChange={setAutoEnablePlugins}
                    />
                  </div>
                </div>
              ) : null}
              {sourceInspection?.ok ? (
                <div className="fmm-flat-row">
                  <div className="w-full">
                    <ToggleRow
                      checked={copyAccess}
                      label="Copy missing provider access for this push"
                      description="Copy missing API keys, shared 1Password links, or default login inheritance from this machine. Existing keys stay in place."
                      disabled={running || !canLink}
                      onChange={checked => setApproved(checked ? review : undefined)}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Optional Primary Agent Model & Fallbacks Copy (Simple Mode) */}
          {simpleMode &&
          (sourceMainModel ||
            pack.model ||
            (sourceFallbacks && sourceFallbacks.length > 0) ||
            (pack.fallback_providers && pack.fallback_providers.length > 0) ||
            pack.scope.fallback_providers) ? (
            <div className="fmm-flat-group mb-4">
              {sourceMainModel || pack.model ? (
                <div className="fmm-flat-row">
                  <div className="w-full">
                    <ToggleRow
                      checked={copyMainModel}
                      description="Keep off if each destination agent should keep its own primary chat model."
                      disabled={running}
                      label="Also copy Primary Agent Model"
                      onChange={setCopyMainModel}
                    />
                  </div>
                </div>
              ) : null}
              {(sourceFallbacks && sourceFallbacks.length > 0) ||
              (pack.fallback_providers && pack.fallback_providers.length > 0) ||
              pack.scope.fallback_providers ? (
                <div className="fmm-flat-row">
                  <div className="w-full">
                    <ToggleRow
                      checked={copyFallbacks}
                      description={`Keep off if each destination agent should keep its own failover list (${(pack.fallback_providers ?? sourceFallbacks ?? []).length} configured).`}
                      disabled={running}
                      label="Also copy Primary Model Fallbacks"
                      onChange={setCopyFallbacks}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Quick Selection & Groups Toolbar */}
          <div className="fmm-toolbar-strip">
            <div className="flex flex-wrap items-center gap-1.5">
              {sourceAgentKey ? (
                <Button disabled={running} onClick={() => selectPreset('others')} size="xs" type="button" variant="outline">
                  All other agents
                </Button>
              ) : null}
              <Button disabled={running} onClick={() => selectPreset('all')} size="xs" type="button" variant="outline">
                All agents
              </Button>
              <Button disabled={running} onClick={() => selectPreset('none')} size="xs" type="button" variant="ghost">
                Clear
              </Button>
              {groups.length > 0 ? (
                <Select disabled={running} onValueChange={applyGroup}>
                  <SelectTrigger className="w-44" size="sm">
                    <SelectValue placeholder="Saved group…" />
                  </SelectTrigger>
                  <SelectContent>
                    {groups.map(g => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name} ({g.targetKeys.length})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>
            {!simpleMode ? (
              <div className="flex items-center gap-1.5">
                <Input
                  className="h-7 w-36 text-xs"
                  onChange={e => setNewGroupName(e.target.value)}
                  placeholder="Save selection…"
                  value={newGroupName}
                />
                <Button disabled={!newGroupName.trim() || selectedCount === 0} onClick={saveGroup} size="xs" type="button" variant="outline">
                  {t('push.saveGroupBtn')}
                </Button>
              </div>
            ) : null}
          </div>

          {/* Machine & Agent Target Tree */}
          <div className="fmm-section">
            <div className="fmm-section-head">
              <h3 className="fmm-section-title">
                {t('push.targetsHeading')} ({selectedCount} selected)
              </h3>
              <Button disabled={running} onClick={onRefreshFleet} size="xs" type="button" variant="ghost">
                <Codicon name="refresh" size="0.8rem" />
                <span>Refresh agents</span>
              </Button>
            </div>

            {/* A refresh can remove an unreachable agent from the tree after an uncertain write. */}
            {Object.values(notices).filter(n => n.owner === recoveryOwner).map(notice => {
              const target = inspections.find(i => i.target.connectionId === notice.connectionId &&
                i.target.targetProfile === notice.profile)
              const current = outcomes[notice.targetKey]
              const detail = current?.status === 'error' && current.snapshotId === notice.snapshotId && current.message
              const summary = notice.writeVerified
                ? 'Settings were written and verified. Check the backup before retrying.'
                : 'Settings may have changed. Refresh and compare before retrying.'
              return (
                <div className="fmm-banner-warn mb-2" key={notice.key} role="alert">
                  <span>
                    <strong>{notice.handle}</strong> · {notice.profile} on {notice.machine}
                    <br />{detail || `${summary} Recovery snapshot ${notice.snapshotId}`}
                    {!target?.ok || !target.target.reachable ? (
                      <><br />Original agent unavailable. Reconnect to check or restore the backup.</>
                    ) : null}
                  </span>
                  <Button type="button" size="xs" variant="outline" onClick={() => setNotices(prev => {
                    const next = { ...prev }
                    delete next[notice.key]
                    return next
                  })}>Dismiss</Button>
                </div>
              )
            })}

            {loadingFleet && inspections.length === 0 ? (
              <div className="py-6">
                <Loader label="Scanning destination agents…" />
              </div>
            ) : null}

            {groupedByMachine.map(machine => {
              const selectableInMachine = machine.items.filter(i => i.ok)
              const selectedInMachine = selectableInMachine.filter(i => decisions[i.target.key]?.selected)
              const allChecked =
                selectableInMachine.length > 0 && selectedInMachine.length === selectableInMachine.length
              const someChecked =
                selectedInMachine.length > 0 && selectedInMachine.length < selectableInMachine.length

              return (
                <div className="mb-4" key={machine.connectionId}>
                  <div className="mb-1.5 flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        aria-label={`Select all on ${machine.label}`}
                        checked={allChecked ? true : someChecked ? 'indeterminate' : false}
                        disabled={running || selectableInMachine.length === 0}
                        onCheckedChange={v => toggleMachineAll(machine.connectionId, v === true)}
                      />
                      <ConnectionGlyph connection={{ kind: machine.kind }} />
                      <span className="text-sm font-medium">{machine.label}</span>
                    </div>
                    <span className="fmm-signal">
                      {selectedInMachine.length}/{machine.items.length}
                    </span>
                  </div>

                  <div className="fmm-flat-group">
                    {machine.items.map(insp => {
                      const tInfo = insp.target
                      const dec = decisions[tInfo.key] ?? defaultDecision(false)
                      const preview = previews[tInfo.key]
                      const link = preview?.accessPlan
                      const issues = (preflightMap.get(tInfo.key) ?? []).filter(issue =>
                        !issue.canLinkAccess || !(link?.providers.includes(issue.provider ?? '') || (copyAccess && preview?.error)))
                      const outcome = outcomes[tInfo.key]
                      const isSource = tInfo.key === sourceAgentKey

                      return (
                        <div className="fmm-flat-row" key={tInfo.key}>
                          <div className="w-full">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Checkbox
                                  aria-label={`Select ${tInfo.handle}`}
                                  checked={dec.selected}
                                  disabled={running || !insp.ok}
                                  onCheckedChange={v => toggleTarget(tInfo.key, v === true)}
                                />
                                <AgentOrb connectionId={tInfo.connectionId} profile={tInfo.targetProfile} size={22} />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-medium">
                                      {tInfo.displayName || tInfo.targetProfile}
                                    </span>
                                    <span className="fmm-mono text-xs text-muted-foreground">{tInfo.handle}</span>
                                    {isSource ? (
                                      <Badge size="xs" variant="muted">
                                        Loaded source
                                      </Badge>
                                    ) : null}
                                  </div>
                                  {insp.ok ? (
                                    tInfo.primaryModel ? (
                                      <div className="fmm-mono fmm-meta-micro">{tInfo.primaryModel}</div>
                                    ) : null
                                  ) : (
                                    <div className="text-xs text-destructive">{insp.error}</div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                {outcome ? (
                                  <Badge
                                    variant={
                                      outcome.status === 'verified'
                                        ? 'success'
                                        : outcome.status === 'conflict'
                                          ? 'warn'
                                          : outcome.status === 'error'
                                            ? 'destructive'
                                            : 'muted'
                                    }
                                  >
                                    <StatusDot
                                      tone={
                                        outcome.status === 'verified'
                                          ? 'good'
                                          : outcome.status === 'conflict'
                                            ? 'warn'
                                            : outcome.status === 'error'
                                              ? 'bad'
                                              : 'muted'
                                      }
                                    />
                                    <span>
                                      {outcome.status === 'verified'
                                        ? 'Synced'
                                        : outcome.status === 'running'
                                          ? 'Syncing…'
                                          : outcome.status}
                                    </span>
                                  </Badge>
                                ) : null}
                              </div>
                            </div>

                            {dec.selected && !blocked && link ? (
                              <div className="fmm-preview-note">
                                {link.mechanism === 'env'
                                  ? 'Copy API key'
                                  : link.mechanism === 'vault'
                                    ? 'Link via 1Password'
                                    : 'Enable default login'}: {link.providers.join(', ')}
                              </div>
                            ) : null}
                            {dec.selected && issues.length > 0 ? (
                              <div className="mt-2 space-y-1.5 pl-7">
                                {issues.map((issue, idx) => (
                                  <div
                                    className={issue.severity === 'error' ? 'fmm-banner-danger' : 'fmm-banner-warn'}
                                    key={idx}
                                  >
                                    <span className="min-w-0 flex-1">{issue.message}</span>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {issue.canKeepDefaultDelegation ? (
                                        <Button disabled={running} size="xs" type="button" variant="outline"
                                          onClick={() => setDecisions(prev => ({
                                            ...prev, [tInfo.key]: { ...dec, keepDefaultDelegation: true }
                                          }))}>Use default delegation</Button>
                                      ) : null}
                                      {issue.canSkipPlane ? (
                                        <Button disabled={running}
                                          onClick={() =>
                                            setDecisions(prev => ({
                                              ...prev,
                                              [tInfo.key]: {
                                                ...dec,
                                                skipPlanes: { ...dec.skipPlanes, [issue.canSkipPlane!]: true }
                                              }
                                            }))
                                          }
                                          size="xs"
                                          type="button"
                                          variant="outline"
                                        >
                                          Skip {issue.canSkipPlane}
                                        </Button>
                                      ) : null}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : null}

                            {dec.selected && !blocked ? (
                              <ChangeList preview={previews[tInfo.key]} fallback={insp.tier === 'B'} />
                            ) : null}
                            {dec.selected && (dec.keepDefaultDelegation || Object.keys(dec.skipPlanes).length) ? (
                              <Button disabled={running} size="xs" variant="ghost" type="button"
                                onClick={() => setDecisions(prev => ({ ...prev, [tInfo.key]: defaultDecision(true) }))}>
                                Reset overrides
                              </Button>
                            ) : null}
                            {/* Outcome Message */}
                            {outcome?.message && outcome.status !== 'skipped' &&
                              !(recoveryOwner && outcome.status === 'error' && outcome.snapshotId) ? (
                              <div className="mt-1.5 pl-7 text-xs text-muted-foreground">
                                {outcome.message}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {outcomeList.some(o => o.status === 'verified') ? (
            <div className="fmm-banner-info">
              <Codicon name="info" size="0.9rem" />
              <span>{t('workspace.activeSessionNote')}</span>
            </div>
          ) : null}
        </ScrollArea>

        <DialogFooter>
          <span className="fmm-push-summary" role="status">
            {running ? 'Applying settings…' : blocked ? 'Resolve errors before applying.'
              : !selectedCount ? 'Select at least one destination.'
                : !ready ? 'Check the preview for each selected agent.'
                  : !changed.length && missingAccess ? 'Model settings match. Check provider access.'
                  : !changed.length ? 'All selected agents match.'
                    : selectedCount === 1 ? '1 agent will be updated.'
                      : `${changed.length} of ${selectedCount} agents will be updated.`}
          </span>
          <Button disabled={running} onClick={() => onOpenChange(false)} type="button" variant="outline">
            Close
          </Button>
          <Button disabled={!canApply} onClick={executePush} type="button">
            <Codicon name={running ? 'loading' : 'cloud-upload'} size="0.85rem" spinning={running} />
            <span>{running ? t('push.pushing') : ready && changed.length ? `Apply to ${changed.length} agent${changed.length === 1 ? '' : 's'}` : t('push.runPush')}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
