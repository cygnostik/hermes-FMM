import {
  AgentOrb,
  Badge,
  Button,
  Checkbox,
  Codicon,
  ConnectionGlyph,
  CopyButton,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DisclosureCaret,
  Input,
  type PluginContext,
  randomUuid,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusDot,
  usePluginI18n
} from '@hermes/plugin-sdk'
import { useEffect, useMemo, useState } from 'react'

import { buildStructuralDiff, computeTargetPackView } from '../pack-utils'
import {
  evaluateTargetPreflight,
  loadTargetGroups,
  pushPackToFleet,
  saveTargetGroups
} from '../transport'
import type {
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
  initialSelectedKeys?: string[]
  onRefreshFleet: () => void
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
  initialSelectedKeys,
  onRefreshFleet,
  onPushCompleted
}: PushDrawerProps) {
  const t = usePluginI18n('fleet-model-matrix')
  const [decisions, setDecisions] = useState<Record<string, PushTargetDecision>>({})
  const [expandedDiffs, setExpandedDiffs] = useState<Record<string, boolean>>({})
  const [groups, setGroups] = useState<TargetGroup[]>(() => loadTargetGroups(ctx))
  const [newGroupName, setNewGroupName] = useState('')
  const [running, setRunning] = useState(false)
  const [outcomes, setOutcomes] = useState<Record<string, PushTargetOutcome>>({})

  useEffect(() => {
    if (!open) return
    const next: Record<string, PushTargetDecision> = {}
    for (const insp of inspections) {
      const preselected = initialSelectedKeys
        ? initialSelectedKeys.includes(insp.target.key)
        : insp.ok
      next[insp.target.key] = defaultDecision(preselected && insp.ok)
    }
    setDecisions(next)
    setOutcomes({})
  }, [open, inspections, initialSelectedKeys])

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
      map.set(insp.target.key, evaluateTargetPreflight(insp, pack, machineProfiles, dec))
    }
    return map
  }, [decisions, inspections, pack, profilesByMachine])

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
      await pushPackToFleet(ctx, inspections, pack, decisions, outcome => {
        setOutcomes(prev => ({ ...prev, [outcome.targetKey]: outcome }))
      })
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
          {/* Target Groups Toolbar */}
          <div className="fmm-toolbar-strip">
            <div className="flex flex-wrap items-center gap-2">
              <span className="fmm-signal">{t('push.groupsLabel')}</span>
              {groups.length > 0 ? (
                <Select onValueChange={applyGroup}>
                  <SelectTrigger className="w-48" size="sm">
                    <SelectValue placeholder="Load saved target group…" />
                  </SelectTrigger>
                  <SelectContent>
                    {groups.map(g => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name} ({g.targetKeys.length})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-xs text-muted-foreground">No saved target groups yet</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                className="h-7 w-40 text-xs"
                onChange={e => setNewGroupName(e.target.value)}
                placeholder="Group name…"
                value={newGroupName}
              />
              <Button disabled={!newGroupName.trim() || selectedCount === 0} onClick={saveGroup} size="xs" type="button" variant="outline">
                {t('push.saveGroupBtn')}
              </Button>
            </div>
          </div>

          {/* Machine & Agent Target Tree */}
          <div className="fmm-section">
            <div className="fmm-section-head">
              <h3 className="fmm-section-title">
                {t('push.targetsHeading')} ({selectedCount} selected)
              </h3>
              <Button disabled={running} onClick={onRefreshFleet} size="xs" type="button" variant="ghost">
                <Codicon name="refresh" size="0.8rem" />
                <span>Re-run Preflight</span>
              </Button>
            </div>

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
                      <span className="fmm-mono text-xs text-muted-foreground">({machine.kind})</span>
                    </div>
                    <span className="fmm-signal">
                      {selectedInMachine.length}/{machine.items.length}
                    </span>
                  </div>

                  <div className="fmm-flat-group">
                    {machine.items.map(insp => {
                      const tInfo = insp.target
                      const dec = decisions[tInfo.key] ?? defaultDecision(false)
                      const issues = preflightMap.get(tInfo.key) ?? []
                      const { pack: effPack, effectiveScope } = computeTargetPackView(pack, dec)
                      const diff = insp.ok ? buildStructuralDiff(insp.rawConfig, effPack, effectiveScope) : null
                      const diffOpen = Boolean(expandedDiffs[tInfo.key])
                      const outcome = outcomes[tInfo.key]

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
                                    <span className="fmm-mono text-xs font-medium">{tInfo.handle}</span>
                                    {tInfo.primaryModel ? (
                                      <span className="fmm-mono fmm-meta-caption">
                                        {tInfo.primaryModel}
                                      </span>
                                    ) : null}
                                    <Badge size="xs" variant={insp.tier === 'A' ? 'default' : 'muted'}>
                                      {insp.tier === 'A' ? t('push.tierABadge') : t('push.tierBBadge')}
                                    </Badge>
                                  </div>
                                  {insp.ok ? (
                                    <div className="fmm-mono fmm-meta-micro">
                                      mtime {insp.mtime} · {diff?.total_changes ?? 0} structural change(s)
                                    </div>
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
                                        ? `Verified (${outcome.tier})`
                                        : outcome.status}
                                    </span>
                                  </Badge>
                                ) : null}

                                {insp.ok && diff ? (
                                  <Button
                                    onClick={() =>
                                      setExpandedDiffs(prev => ({ ...prev, [tInfo.key]: !diffOpen }))
                                    }
                                    size="xs"
                                    type="button"
                                    variant="ghost"
                                  >
                                    <DisclosureCaret open={diffOpen} />
                                    <span>Diff ({diff.total_changes})</span>
                                  </Button>
                                ) : null}
                              </div>
                            </div>

                            {/* Preflight Issues */}
                            {dec.selected && issues.length > 0 ? (
                              <div className="mt-2 space-y-1.5 pl-7">
                                {issues.map((issue, idx) => (
                                  <div
                                    className={issue.severity === 'error' ? 'fmm-banner-danger' : 'fmm-banner-warn'}
                                    key={idx}
                                  >
                                    <span className="min-w-0 flex-1">{issue.message}</span>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      {issue.canKeepDefaultDelegation ? (
                                        <Button
                                          onClick={() =>
                                            setDecisions(prev => ({
                                              ...prev,
                                              [tInfo.key]: { ...dec, keepDefaultDelegation: true }
                                            }))
                                          }
                                          size="xs"
                                          type="button"
                                          variant="outline"
                                        >
                                          Keep backend: default
                                        </Button>
                                      ) : null}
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

                            {/* Outcome Message & Snapshot Copy */}
                            {outcome?.message ? (
                              <div className="mt-2 flex items-center justify-between pl-7 text-xs text-muted-foreground">
                                <span>{outcome.message}</span>
                                {outcome.snapshotId ? (
                                  <CopyButton
                                    appearance="button"
                                    buttonSize="xs"
                                    label={`Snap ${outcome.snapshotId}`}
                                    showLabel
                                    text={outcome.snapshotId}
                                  />
                                ) : null}
                              </div>
                            ) : null}

                            {/* Collapsible Structural Diff */}
                            {diffOpen && diff ? (
                              <div className="mt-2 pl-7">
                                {diff.total_changes === 0 ? (
                                  <div className="py-1 text-xs text-muted-foreground">
                                    Already in sync with pack.
                                  </div>
                                ) : (
                                  [...diff.added, ...diff.changed, ...diff.removed].slice(0, 50).map((d, idx) => (
                                    <div className="fmm-diff-line" key={`${d.path}-${idx}`}>
                                      <span
                                        className={
                                          d.kind === 'added'
                                            ? 'fmm-diff-added'
                                            : d.kind === 'removed'
                                              ? 'fmm-diff-removed'
                                              : 'fmm-diff-changed'
                                        }
                                      >
                                        {d.kind.toUpperCase()}
                                      </span>
                                      <span className="truncate">{d.path}</span>
                                      <span className="truncate text-muted-foreground">
                                        {d.before === undefined ? '—' : JSON.stringify(d.before)}
                                      </span>
                                      <span className="truncate">
                                        {d.after === undefined ? '—' : JSON.stringify(d.after)}
                                      </span>
                                    </div>
                                  ))
                                )}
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
