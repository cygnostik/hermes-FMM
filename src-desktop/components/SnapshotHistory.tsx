import {
  Badge,
  Button,
  Codicon,
  ConfirmDialog,
  EmptyState,
  host
} from '@hermes/plugin-sdk'
import { useState } from 'react'

import { rollbackSnapshot } from '../transport'
import type { FleetTarget, RollbackSnapshot } from '../types'

interface SnapshotHistoryProps {
  snapshots: RollbackSnapshot[]
  targets: FleetTarget[]
  onRestored: () => void
}

export function SnapshotHistory({ snapshots, targets, onRestored }: SnapshotHistoryProps) {
  const [confirmSnap, setConfirmSnap] = useState<RollbackSnapshot | null>(null)

  if (snapshots.length === 0) {
    return (
      <EmptyState
        description="Pre-change section-scoped 0600 snapshots appear here after each push."
        title="No Rollback Snapshots"
      />
    )
  }

  return (
    <div className="fmm-flat-group">
      {snapshots.map(snap => (
        <div className="fmm-flat-row" key={snap.snapshot_id}>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{snap.label || snap.pack_name}</span>
              <Badge size="xs" variant={snap.tier === 'A' ? 'default' : 'muted'}>
                Tier {snap.tier}
              </Badge>
              <span className="fmm-mono text-xs text-muted-foreground">
                {snap.handle || snap.profile}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="fmm-mono">{snap.snapshot_id}</span>
              <span>· {new Date(snap.created_at).toLocaleString()}</span>
              <span>· sections: {snap.had_keys.join(', ') || 'none'}</span>
            </div>
          </div>

          <Button onClick={() => setConfirmSnap(snap)} size="xs" type="button" variant="outline">
            <Codicon name="history" size="0.8rem" />
            <span>Restore</span>
          </Button>
        </div>
      ))}

      <ConfirmDialog
        confirmLabel="Restore Snapshot"
        description={
          confirmSnap
            ? `Restores sections (${confirmSnap.had_keys.join(', ')}) on ${confirmSnap.handle || confirmSnap.profile} while preserving existing target API keys.`
            : undefined
        }
        onClose={() => setConfirmSnap(null)}
        onConfirm={async () => {
          if (!confirmSnap) return
          const res = await rollbackSnapshot(confirmSnap, targets)
          if (!res.ok) {
            throw new Error(res.message)
          }
          host.notify({ kind: 'success', title: 'Rollback Verified', message: res.message })
          onRestored()
        }}
        open={confirmSnap !== null}
        title="Restore Pre-Push Snapshot?"
      />
    </div>
  )
}
