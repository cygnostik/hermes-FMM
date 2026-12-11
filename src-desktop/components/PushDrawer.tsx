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

import { stripSecrets } from '../pack-utils'
import {
  detectRequiredPluginsForPack,
  evaluateTargetPreflight,
  inspectTarget,
  loadTargetGroups,
  pushPackToFleet,
  saveTargetGroups
} from '../transport'
import type {
  AgentPluginRow,
  FallbackProviderEntry,
  ModelMatrixPack,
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
  inspections: TargetInspection[]
  loadingFleet?: boolean
  sourceAgentKey?: string
  sourceMainModel?: Record<string, unknown>
  sourceFallbacks?: FallbackProviderEntry[]
  sourcePlugins: AgentPluginRow[]
  simpleMode?: boolean
  dirty: boolean
  onRefreshFleet: () => void
  onInspectionsUpdated?: (fresh: TargetInspection[]) => void
  onPushCompleted: () => void
}

function defaultDecision(selected: boolean): PushTargetDecision {
  return {
    selected,
    skipPlanes: {},
    keepDefaultDelegation: false,
    providerRemap: {}
  }
}

export function PushDrawer({
  ctx,
  open,
  onOpenChange,
  pack,
  inspections,
  loadingFleet = false,
  sourceAgentKey,
  sourceMainModel,
  sourceFallbacks,
  sourcePlugins,
  simpleMode,
  dirty,
  onRefreshFleet,
  onInspectionsUpdated,
  onPushCompleted
}: PushDrawerProps) {
  const t = usePluginI18n('fleet-model-matrix')
  const [decisions, setDecisions] = useState<Record<string, PushTargetDecision>>({})
  const [autoEnablePlugins, setAutoEnablePlugins] = useState(true)
  const [copyMainModel, setCopyMainModel] = useState(false)
  const [copyFallbacks, setCopyFallbacks] = useState(false)
  const [groups, setGroups] = useState<TargetGroup[]>(() => loadTargetGroups(ctx))
  const [newGroupName, setNewGroupName] = useState('')
  const [running, setRunning] = useState(false)
  const [outcomes, setOutcomes] = useState<Record<string, PushTargetOutcome>>({})

  useEffect(() => {
    if (!open) return
    setCopyMainModel(Boolean(pack.scope.model))
    setCopyFallbacks(Boolean(pack.scope.fallback_providers))
  }, [open, pack.scope.model, pack.scope.fallback_providers])

  const effectivePushPack = useMemo<ModelMatrixPack>(() => {
    if (!simpleMode) return pack
    const nextScope = {
      ...pack.scope,
      model: copyMainModel,
      fallback_providers: copyFallbacks
    }
    const next: ModelMatrixPack = {
      ...pack,
      scope: nextScope
    }
    if (copyMainModel) {
      next.model =
        pack.model ??
        (sourceMainModel ? (stripSecrets(sourceMainModel) as ModelMatrixPack['model']) : undefined)
    }
    if (copyFallbacks) {
      next.fallback_providers =
        pack.fallback_providers ??
        (Array.isArray(sourceFallbacks)
          ? (stripSecrets(sourceFallbacks) as ModelMatrixPack['fallback_providers'])
          : [])
    }
    return next
  }, [simpleMode, copyMainModel, copyFallbacks, pack, sourceMainModel, sourceFallbacks])

  const effectiveAutoEnable = simpleMode ? true : autoEnablePlugins

  const requiredPlugins = useMemo(
    () => detectRequiredPluginsForPack(effectivePushPack, effectivePushPack.scope, sourcePlugins),
    [effectivePushPack, sourcePlugins]
  )

  useEffect(() => {
    if (!open) return
    const okCount = inspections.filter(i => i.ok).length
    const next: Record<string, PushTargetDecision> = {}
    for (const insp of inspections) {
      const preselected =
        insp.ok && (dirty || !sourceAgentKey || okCount <= 1 || insp.target.key !== sourceAgentKey)
      next[insp.target.key] = defaultDecision(preselected)
    }
    setDecisions(next)
    setOutcomes({})
  }, [open, inspections, sourceAgentKey, dirty])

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

  const selectedCount = Object.values(decisions).filter(d => d.selected).length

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
    setRunning(true)
    setOutcomes({})
    try {
      const results = await pushPackToFleet(
        ctx,
        inspections,
        effectivePushPack,
        decisions,
        outcome => {
          setOutcomes(prev => ({ ...prev, [outcome.targetKey]: outcome }))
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
      onPushCompleted()
    } finally {
      setRunning(false)
    }
  }

  const outcomeList = Object.values(outcomes)

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="fmm-dialog-wide">
        <DialogHeader>
          <DialogTitle>{t('push.title')}</DialogTitle>
          <DialogDescription>
            {pack.title} · {t('push.subtitle')}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="fmm-push-scroll">
          {/* Required Plugins Auto-Enable */}
          {requiredPlugins.length > 0 ? (
            simpleMode ? (
              <div className="fmm-banner-info mb-4">
                <Codicon name="info" size="0.9rem" />
                <span>
                  Required plugins ({requiredPlugins.map(p => p.name).join(', ')}) will be installed and enabled automatically on selected agents.
                </span>
              </div>
            ) : (
              <div className="fmm-flat-group mb-4">
                <div className="fmm-flat-row">
                  <div className="w-full">
                    <ToggleRow
                      checked={autoEnablePlugins}
                      description={`Ensures ${requiredPlugins.map(p => p.name).join(', ')} are installed and enabled on selected agents before applying settings.`}
                      disabled={running}
                      label="Auto-install & enable required plugins on destination agents"
                      onChange={setAutoEnablePlugins}
                    />
                  </div>
                </div>
              </div>
            )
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
                  All Other Agents
                </Button>
              ) : null}
              <Button disabled={running} onClick={() => selectPreset('all')} size="xs" type="button" variant="outline">
                All Agents
              </Button>
              <Button disabled={running} onClick={() => selectPreset('none')} size="xs" type="button" variant="ghost">
                Clear
              </Button>
              {groups.length > 0 ? (
                <Select onValueChange={applyGroup}>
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
                <span>Refresh Agents</span>
              </Button>
            </div>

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
                      const issues = (preflightMap.get(tInfo.key) ?? []).filter(
                        i => i.severity === 'error' || i.code === 'missing_credentials' || i.code === 'missing_advanced_delegation'
                      )
                      const outcome = outcomes[tInfo.key]
                      const isSource = tInfo.key === sourceAgentKey

                      return (
                        <div className="fmm-flat-row" key={tInfo.key}>
                          <div className="w-full">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Checkbox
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

                            {/* Actionable blockers / credential remaps only */}
                            {dec.selected && issues.length > 0 ? (
                              <div className="mt-2 space-y-1.5 pl-7">
                                {issues.map((issue, idx) => (
                                  <div
                                    className={issue.severity === 'error' ? 'fmm-banner-danger' : 'fmm-banner-warn'}
                                    key={idx}
                                  >
                                    <span className="min-w-0 flex-1">{issue.message}</span>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      {issue.canSkipPlane ? (
                                        <Button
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
                                      {issue.code === 'missing_credentials' && issue.provider ? (
                                        <Select
                                          onValueChange={newProv =>
                                            setDecisions(prev => ({
                                              ...prev,
                                              [tInfo.key]: {
                                                ...dec,
                                                providerRemap: { ...dec.providerRemap, [issue.provider!]: newProv }
                                              }
                                            }))
                                          }
                                          value={dec.providerRemap[issue.provider] ?? ''}
                                        >
                                          <SelectTrigger className="w-36" size="sm">
                                            <SelectValue placeholder="Remap provider…" />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {insp.authenticatedProviders.map(ap => (
                                              <SelectItem key={ap} value={ap}>
                                                Use {ap}
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      ) : null}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : null}

                            {/* Outcome Message */}
                            {outcome?.message && outcome.status !== 'skipped' ? (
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
          <Button disabled={running} onClick={() => onOpenChange(false)} type="button" variant="outline">
            Close
          </Button>
          <Button disabled={running || selectedCount === 0} onClick={executePush} type="button">
            <Codicon name={running ? 'loading' : 'cloud-upload'} size="0.85rem" spinning={running} />
            <span>{running ? t('push.pushing') : `${t('push.runPush')} (${selectedCount})`}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
