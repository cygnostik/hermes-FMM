import {
  AgentMark,
  Badge,
  Button,
  Codicon,
  ConnectionGlyph,
  EmptyState,
  Loader,
  profileColor,
  StatusDot
} from '@hermes/plugin-sdk'
import { Fragment, useState } from 'react'

import { buildStructuralDiff } from '../pack-utils'
import type { ModelMatrixPack, TargetInspection } from '../types'

interface DriftMatrixProps {
  pack: ModelMatrixPack
  inspections: TargetInspection[]
  loading: boolean
  onRefresh: () => void
  onPullTargetIntoPack: (inspection: TargetInspection) => void
  onOpenPushForTarget: (targetKey: string) => void
}

export function DriftMatrix({
  pack,
  inspections,
  loading,
  onRefresh,
  onPullTargetIntoPack,
  onOpenPushForTarget
}: DriftMatrixProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null)

  if (loading && inspections.length === 0) {
    return <Loader label="Scanning connected fleet targets…" />
  }

  if (inspections.length === 0) {
    return (
      <EmptyState
        action={
          <Button onClick={onRefresh} size="sm" type="button" variant="outline">
            Scan Fleet
          </Button>
        }
        description="No reachable machines or profiles discovered yet."
        title="No Fleet Targets Found"
      />
    )
  }

  return (
    <div>
      <div className="fmm-toolbar-strip">
        <div className="flex items-center gap-2">
          <span className="fmm-signal">Live Fleet Comparison</span>
          <Badge variant="muted">{inspections.length} targets</Badge>
        </div>
        <Button disabled={loading} onClick={onRefresh} size="xs" type="button" variant="outline">
          <Codicon name="refresh" size="0.8rem" spinning={loading} />
          <span>Refresh Fleet State</span>
        </Button>
      </div>

      <div className="fmm-table-wrap">
        <table className="fmm-table">
          <thead>
            <tr>
              <th>Target</th>
              <th>Machine</th>
              <th>Status</th>
              <th>Delegation / MoA</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {inspections.map(insp => {
              const t = insp.target
              const diff = insp.ok ? buildStructuralDiff(insp.rawConfig, pack, pack.scope) : null
              const inSync = Boolean(diff && diff.total_changes === 0)
              const isOpen = expandedKey === t.key
              const fallbackSwatch = profileColor(t.targetProfile)

              return (
                <Fragment key={t.key}>
                  <tr>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <AgentMark
                          connectionId={t.connectionId}
                          fallback={
                            <span
                              className="inline-block size-5 rounded-full"
                              style={{ background: fallbackSwatch || 'var(--portal-surface-brand)' }}
                            />
                          }
                          profile={t.targetProfile}
                          size={22}
                        />
                        <div className="min-w-0">
                          <div className="fmm-mono truncate text-xs font-medium">{t.handle}</div>
                          <div className="fmm-meta-caption truncate">
                            {t.displayName}
                            {t.primaryModel ? ` · ${t.primaryModel}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ConnectionGlyph connection={{ kind: t.connectionKind }} />
                        <span>{t.connectionLabel}</span>
                      </div>
                    </td>
                    <td>
                      {!insp.ok ? (
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <StatusDot tone="bad" />
                          <span>Offline</span>
                        </span>
                      ) : inSync ? (
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <StatusDot tone="good" />
                          <span>In Sync</span>
                        </span>
                      ) : (
                        <button
                          className="inline-flex cursor-pointer items-center gap-1.5 text-xs underline-offset-4 hover:underline"
                          onClick={() => setExpandedKey(isOpen ? null : t.key)}
                          type="button"
                        >
                          <StatusDot tone="warn" />
                          <span>{diff?.total_changes ?? 0} diffs</span>
                        </button>
                      )}
                    </td>
                    <td>
                      {insp.ok ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge size="xs" variant="outline">
                            {insp.normalizedDelegation.backend}
                          </Badge>
                          <Badge size="xs" variant="muted">
                            MoA: {insp.normalizedMoa.default_preset}
                          </Badge>
                          <Badge size="xs" variant="muted">
                            Tier {insp.tier}
                          </Badge>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">{insp.error}</span>
                      )}
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        {insp.ok && !inSync ? (
                          <Button
                            onClick={() => setExpandedKey(isOpen ? null : t.key)}
                            size="xs"
                            type="button"
                            variant="ghost"
                          >
                            {isOpen ? 'Hide Diff' : 'Inspect Diff'}
                          </Button>
                        ) : null}
                        {insp.ok ? (
                          <Button
                            onClick={() => onPullTargetIntoPack(insp)}
                            size="xs"
                            type="button"
                            variant="outline"
                          >
                            Pull into Pack
                          </Button>
                        ) : null}
                        {insp.ok && !inSync ? (
                          <Button
                            onClick={() => onOpenPushForTarget(t.key)}
                            size="xs"
                            type="button"
                            variant="default"
                          >
                            Sync
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                  {isOpen && diff ? (
                    <tr key={`${t.key}-diff`}>
                      <td colSpan={5}>
                        <div className="py-1">
                          {[...diff.added, ...diff.changed, ...diff.removed].slice(0, 40).map((d, idx) => (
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
                          ))}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
