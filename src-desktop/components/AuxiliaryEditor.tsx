import {
  Badge,
  Button,
  Codicon,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DisclosureCaret,
  Input,
  ListRow,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleRow
} from '@hermes/plugin-sdk'
import { useMemo, useState } from 'react'

import { bindRoute, editWire, type ModelSelection } from '../model-route'
import {
  AUX_CATEGORIES,
  AUX_SLOT_LABELS,
  BUILTIN_AUX_SLOTS,
  deepClone,
  defaultAuxSlot,
  getAuxPluginSlots,
  isPlainObject,
  resetAuxSlotToAuto,
  SIDE_JOB_SLOTS
} from '../pack-utils'
import type { ApiModeValue, AuxSlotConfig, AuxiliaryConfig } from '../types'
import { ModelSlotPicker } from './ModelSlotPicker'

interface AuxiliaryEditorProps {
  auxiliary: AuxiliaryConfig
  disabled?: boolean
  ownerConnectionId?: string
  profile?: string
  simpleMode?: boolean
  onChange: (next: AuxiliaryConfig) => void
}

export function AuxiliaryEditor({
  auxiliary,
  disabled = false,
  ownerConnectionId,
  profile,
  simpleMode = false,
  onChange
}: AuxiliaryEditorProps) {
  const [expandedSlot, setExpandedSlot] = useState<string | null>(null)
  const [bulkMode, setBulkMode] = useState<'unpinned' | 'side_jobs' | null>(null)
  const [bulkPick, setBulkPick] = useState<ModelSelection>({
    provider: 'auto',
    model: ''
  })
  const [newPluginSlot, setNewPluginSlot] = useState('')
  const [showAddPluginSlot, setShowAddPluginSlot] = useState(false)
  const [slotFilter, setSlotFilter] = useState<'configured' | 'all'>('configured')
  const [showGlobalOpts, setShowGlobalOpts] = useState(() =>
    Boolean(
      (auxiliary.transient_retries !== undefined && auxiliary.transient_retries !== 2) ||
        auxiliary.free_only ||
        (auxiliary.openrouter_model && auxiliary.openrouter_model.trim() !== '')
    )
  )

  const pluginSlots = getAuxPluginSlots(auxiliary)

  const isSlotConfigured = (slotKey: string): boolean => {
    const raw = auxiliary[slotKey]
    if (!isPlainObject(raw)) return false
    const prov = typeof raw.provider === 'string' ? raw.provider.trim().toLowerCase() : ''
    return Boolean(prov && prov !== 'auto')
  }

  const configuredBuiltinCount = useMemo(
    () => BUILTIN_AUX_SLOTS.filter(s => isSlotConfigured(s)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auxiliary]
  )
  const configuredTotal = configuredBuiltinCount + pluginSlots.filter(s => isSlotConfigured(s)).length
  const effectiveFilter: 'configured' | 'all' = configuredTotal === 0 ? 'all' : slotFilter

  const updateSlot = (slotKey: string, nextSlot: AuxSlotConfig) => {
    onChange({ ...auxiliary, [slotKey]: nextSlot })
  }

  const pickSlot = (key: string, slot: AuxSlotConfig, picked: ModelSelection) => {
    const next = bindRoute('auxiliary', slot, picked)
    if (key === 'moa_reference' || key === 'moa_aggregator') delete next.reasoning_effort
    return next
  }

  const applyBulkAssign = () => {
    if (!bulkMode || !bulkPick.provider || bulkPick.provider === 'auto' || !bulkPick.model) {
      setBulkMode(null)
      return
    }
    const next = deepClone(auxiliary)
    const targets = bulkMode === 'side_jobs' ? SIDE_JOB_SLOTS : BUILTIN_AUX_SLOTS
    for (const key of targets) {
      const cur = isPlainObject(next[key]) ? (next[key] as AuxSlotConfig) : defaultAuxSlot(key)
      if (bulkMode === 'unpinned' && cur.provider && cur.provider !== 'auto' && cur.model) {
        continue
      }
      next[key] = pickSlot(key, cur, bulkPick)
    }
    onChange(next)
    setBulkMode(null)
  }

  const resetAllToAuto = () => {
    const next = deepClone(auxiliary)
    for (const key of [...BUILTIN_AUX_SLOTS, ...pluginSlots]) {
      const cur = isPlainObject(next[key]) ? (next[key] as AuxSlotConfig) : defaultAuxSlot(key)
      next[key] = resetAuxSlotToAuto(key, cur)
    }
    onChange(next)
  }

  const addPluginSlot = () => {
    const clean = newPluginSlot.trim().replace(/[^a-zA-Z0-9_]/g, '_')
    if (!clean || clean in auxiliary) return
    onChange({ ...auxiliary, [clean]: defaultAuxSlot(clean) })
    setNewPluginSlot('')
    setShowAddPluginSlot(false)
    setExpandedSlot(clean)
  }

  const renderSlotRow = (slotKey: string, isCustom = false) => {
    const slot: AuxSlotConfig = isPlainObject(auxiliary[slotKey])
      ? (auxiliary[slotKey] as AuxSlotConfig)
      : defaultAuxSlot(slotKey)
    const meta = AUX_SLOT_LABELS[slotKey] ?? {
      label: slotKey,
      description: isCustom ? 'Plugin-registered auxiliary task slot' : 'Auxiliary task slot'
    }
    const isOpen = expandedSlot === slotKey
    const isMoaFallbackSlot = slotKey === 'moa_reference' || slotKey === 'moa_aggregator'

    return (
      <div className="fmm-flat-row" key={slotKey}>
        <div className="w-full">
          <ListRow
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                <ModelSlotPicker
                  allowAuto
                  disabled={disabled}
                  label={`${meta.label} model`}
                  model={slot.model || ''}
                  onChange={picked => updateSlot(slotKey, pickSlot(slotKey, slot, picked))}
                  onResetAuto={() => updateSlot(slotKey, resetAuxSlotToAuto(slotKey, slot))}
                  ownerConnectionId={ownerConnectionId}
                  profile={profile}
                  provider={slot.provider || 'auto'}
                  reasoningEffort={isMoaFallbackSlot ? '' : slot.reasoning_effort}
                />
                {!simpleMode ? (
                  <Button
                    aria-label={`Configure ${meta.label} options`}
                    onClick={() => setExpandedSlot(isOpen ? null : slotKey)}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <DisclosureCaret open={isOpen} />
                  </Button>
                ) : null}
              </div>
            }
            description={meta.description}
            hint={
              <span className="flex flex-wrap items-center gap-2">
                <span>auxiliary.{slotKey}</span>
                {typeof slot.timeout === 'number' ? <span>timeout {slot.timeout}s</span> : null}
                {slot.enabled === false ? <Badge size="xs" variant="muted">disabled</Badge> : null}
              </span>
            }
            title={
              <span className="flex items-center gap-2">
                <span>{meta.label}</span>
                {isCustom ? (
                  <Badge size="xs" variant="outline">
                    Plugin
                  </Badge>
                ) : null}
              </span>
            }
          />

          {!simpleMode && isOpen ? (
            <div className="mt-2 grid gap-3 pb-2 pl-2 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <div className="fmm-signal mb-1">Base URL Override</div>
                <Input
                  disabled={disabled}
                  onChange={e => updateSlot(slotKey, editWire('auxiliary', slot, { base_url: e.target.value }))}
                  placeholder="Optional custom endpoint URL"
                  value={slot.base_url ?? ''}
                />
              </div>

              {slotKey !== 'review' ? (
                <div>
                  <div className="fmm-signal mb-1">Timeout (seconds)</div>
                  <Input
                    disabled={disabled}
                    min={1}
                    onChange={e => {
                      const n = Number(e.target.value)
                      updateSlot(slotKey, {
                        ...slot,
                        timeout: Number.isFinite(n) && n > 0 ? Math.trunc(n) : 120
                      })
                    }}
                    type="number"
                    value={slot.timeout ?? 120}
                  />
                </div>
              ) : (
                <div>
                  <div className="fmm-signal mb-1">API Mode</div>
                  <Select
                    disabled={disabled}
                    onValueChange={val =>
                      updateSlot(slotKey, editWire('auxiliary', slot, { api_mode: (val === '__default__' ? '' : val) as ApiModeValue }))
                    }
                    value={slot.api_mode || '__default__'}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Default" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__default__">Default</SelectItem>
                      <SelectItem value="chat_completions">chat_completions</SelectItem>
                      <SelectItem value="anthropic_messages">anthropic_messages</SelectItem>
                      <SelectItem value="codex_responses">codex_responses</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {slotKey === 'vision' ? (
                <div>
                  <div className="fmm-signal mb-1">Download Timeout (s)</div>
                  <Input
                    disabled={disabled}
                    min={1}
                    onChange={e =>
                      updateSlot(slotKey, {
                        ...slot,
                        download_timeout: Math.max(1, Number(e.target.value) || 30)
                      })
                    }
                    type="number"
                    value={slot.download_timeout ?? 30}
                  />
                </div>
              ) : null}

              {slotKey === 'compression' ? (
                <div>
                  <div className="fmm-signal mb-1">No-Progress Timeout (s)</div>
                  <Input
                    disabled={disabled}
                    min={1}
                    onChange={e =>
                      updateSlot(slotKey, {
                        ...slot,
                        no_progress_timeout: e.target.value ? Math.max(1, Number(e.target.value)) : null
                      })
                    }
                    placeholder="null (disabled)"
                    type="number"
                    value={slot.no_progress_timeout ?? ''}
                  />
                </div>
              ) : null}

              {slotKey === 'title_generation' ? (
                <>
                  <div className="flex items-center gap-2 pt-4">
                    <Button
                      onClick={() => updateSlot(slotKey, { ...slot, enabled: !(slot.enabled !== false) })}
                      size="xs"
                      type="button"
                      variant={slot.enabled !== false ? 'default' : 'outline'}
                    >
                      Enabled: {slot.enabled !== false ? 'On' : 'Off'}
                    </Button>
                    <Button
                      onClick={() => updateSlot(slotKey, { ...slot, prefer_fast_model: !slot.prefer_fast_model })}
                      size="xs"
                      type="button"
                      variant={slot.prefer_fast_model ? 'default' : 'outline'}
                    >
                      Prefer Fast: {slot.prefer_fast_model ? 'On' : 'Off'}
                    </Button>
                  </div>
                  <div>
                    <div className="fmm-signal mb-1">Language</div>
                    <Input
                      disabled={disabled}
                      onChange={e => updateSlot(slotKey, { ...slot, language: e.target.value })}
                      placeholder="Auto"
                      value={slot.language ?? ''}
                    />
                  </div>
                </>
              ) : null}

              {slotKey === 'background_review' ? (
                <div className="flex items-center gap-2 pt-4">
                  <Button
                    onClick={() => updateSlot(slotKey, { ...slot, enabled: !(slot.enabled !== false) })}
                    size="xs"
                    type="button"
                    variant={slot.enabled !== false ? 'default' : 'outline'}
                  >
                    Enabled: {slot.enabled !== false ? 'On' : 'Off'}
                  </Button>
                </div>
              ) : null}

              {isCustom ? (
                <div className="flex items-end">
                  <Button
                    onClick={() => {
                      const next = deepClone(auxiliary)
                      delete next[slotKey]
                      onChange(next)
                    }}
                    size="xs"
                    type="button"
                    variant="destructiveOutline"
                  >
                    Remove Custom Slot
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div>
      {/* Quick Filter & Bulk Assign Bar */}
      <div className="fmm-toolbar-strip">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            onChange={v => setSlotFilter(v)}
            options={[
              { id: 'configured', label: `Configured (${configuredTotal})` },
              { id: 'all', label: `All Slots (${BUILTIN_AUX_SLOTS.length + pluginSlots.length})` }
            ]}
            sizing="content"
            value={effectiveFilter}
          />
          {!simpleMode ? (
            <>
              <Button
                disabled={disabled}
                onClick={() => {
                  setBulkPick({ provider: 'auto', model: '' })
                  setBulkMode('unpinned')
                }}
                size="xs"
                type="button"
                variant="outline"
              >
                <Codicon name="layers" size="0.8rem" />
                <span>Set all unpinned…</span>
              </Button>
              <Button
                disabled={disabled}
                onClick={() => {
                  setBulkPick({ provider: 'auto', model: '' })
                  setBulkMode('side_jobs')
                }}
                size="xs"
                type="button"
                variant="outline"
              >
                <Codicon name="zap" size="0.8rem" />
                <span>Assign side-jobs…</span>
              </Button>
            </>
          ) : null}
        </div>
        <Button disabled={disabled} onClick={resetAllToAuto} size="xs" type="button" variant="ghost">
          <Codicon name="discard" size="0.8rem" />
          <span>Reset all to Auto</span>
        </Button>
      </div>

      {/* Categorized Built-In Slot Groups */}
      {AUX_CATEGORIES.map(cat => {
        const visibleSlots =
          effectiveFilter === 'configured' ? cat.slots.filter(s => isSlotConfigured(s)) : cat.slots
        if (visibleSlots.length === 0) return null
        return (
          <div className="fmm-section" key={cat.id}>
            <div className="fmm-section-head">
              <h3 className="fmm-section-title">{cat.label}</h3>
              <span className="fmm-signal">
                {visibleSlots.length} {visibleSlots.length === 1 ? 'slot' : 'slots'}
              </span>
            </div>
            <div className="fmm-flat-group">{visibleSlots.map(slot => renderSlotRow(slot, false))}</div>
          </div>
        )
      })}

      {effectiveFilter === 'configured' && configuredBuiltinCount < BUILTIN_AUX_SLOTS.length ? (
        <div className="mb-4">
          <Button onClick={() => setSlotFilter('all')} size="xs" type="button" variant="ghost">
            <Codicon name="add" size="0.8rem" />
            <span>
              Show {BUILTIN_AUX_SLOTS.length - configuredBuiltinCount} more built-in Auto slot(s)
            </span>
          </Button>
        </div>
      ) : null}

      {/* Dynamic Plugin-Registered Tasks */}
      {(pluginSlots.length > 0 || (!simpleMode && (effectiveFilter === 'all' || showAddPluginSlot))) ? (
        <div className="fmm-section">
          <div className="fmm-section-head">
            <h3 className="fmm-section-title">Plugin Auxiliary Tasks</h3>
            {!simpleMode ? (
              <Button
                disabled={disabled}
                onClick={() => setShowAddPluginSlot(v => !v)}
                size="xs"
                type="button"
                variant="outline"
              >
                <Codicon name="add" size="0.8rem" />
                <span>Add Plugin Slot</span>
              </Button>
            ) : null}
          </div>

          {!simpleMode && showAddPluginSlot ? (
            <div className="fmm-toolbar-strip">
              <Input
                onChange={e => setNewPluginSlot(e.target.value)}
                placeholder="Slot key (e.g. custom_summarizer)"
                value={newPluginSlot}
              />
              <div className="flex items-center gap-2">
                <Button onClick={addPluginSlot} size="xs" type="button">
                  Add
                </Button>
                <Button onClick={() => setShowAddPluginSlot(false)} size="xs" type="button" variant="ghost">
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}

          {pluginSlots.length > 0 ? (
            <div className="fmm-flat-group">{pluginSlots.map(slot => renderSlotRow(slot, true))}</div>
          ) : (
            <div className="fmm-flat-group">
              <div className="fmm-flat-row">
                <span className="text-xs text-muted-foreground">
                  No custom plugin auxiliary slots configured.
                </span>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Global Auxiliary Options (collapsed by default unless non-default) */}
      {!simpleMode ? (
        <div className="fmm-section">
          <div className="fmm-section-head">
            <Button
              onClick={() => setShowGlobalOpts(v => !v)}
              size="xs"
              type="button"
              variant="ghost"
            >
              <DisclosureCaret open={showGlobalOpts} />
              <span>Global Retry &amp; Fallback Options</span>
            </Button>
          </div>
          {showGlobalOpts ? (
            <div className="fmm-flat-group">
              <div className="fmm-flat-row">
                <div className="w-full">
                  <ListRow
                    action={
                      <Input
                        className="w-24"
                        disabled={disabled}
                        max={6}
                        min={0}
                        onChange={e =>
                          onChange({
                            ...auxiliary,
                            transient_retries: Math.max(0, Math.min(6, Math.trunc(Number(e.target.value) || 0)))
                          })
                        }
                        type="number"
                        value={auxiliary.transient_retries ?? 2}
                      />
                    }
                    description="Automatic retry count for transient auxiliary provider failures (0–6)"
                    hint="auxiliary.transient_retries"
                    title="Transient Retries"
                  />
                </div>
              </div>
              <div className="fmm-flat-row">
                <div className="w-full">
                  <ToggleRow
                    checked={Boolean(auxiliary.free_only)}
                    description="Skip OpenRouter auto-fallback unless model carries :free"
                    disabled={disabled}
                    hint="auxiliary.free_only"
                    label="Free-Only Auto-Fallback"
                    onChange={checked => onChange({ ...auxiliary, free_only: checked })}
                  />
                </div>
              </div>
              <div className="fmm-flat-row">
                <div className="w-full">
                  <ListRow
                    action={
                      <Input
                        className="w-64"
                        disabled={disabled}
                        onChange={e => onChange({ ...auxiliary, openrouter_model: e.target.value })}
                        placeholder="e.g. google/gemini-3.5-flash-lite"
                        value={auxiliary.openrouter_model ?? ''}
                      />
                    }
                    description="Optional OpenRouter fallback slug when auto-routing"
                    hint="auxiliary.openrouter_model"
                    title="OpenRouter Fallback Model"
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Bulk Assign Dialog */}
      <Dialog onOpenChange={open => !open && setBulkMode(null)} open={bulkMode !== null}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bulkMode === 'side_jobs' ? 'Bulk-Assign Side-Jobs' : 'Assign All Unpinned Auxiliary Slots'}
            </DialogTitle>
            <DialogDescription>
              {bulkMode === 'side_jobs'
                ? 'Updates Title Generation, Command Approval, Memory Rewrite, Group Router, and Monitor together.'
                : 'Assigns every slot currently set to Auto without touching slots you already pinned.'}
            </DialogDescription>
          </DialogHeader>
          <div className="py-3">
            <ModelSlotPicker
              allowAuto={false}
              model={bulkPick.model}
              onChange={setBulkPick}
              ownerConnectionId={ownerConnectionId}
              profile={profile}
              provider={bulkPick.provider}
              reasoningEffort={bulkPick.reasoning_effort}
            />
          </div>
          <DialogFooter>
            <Button onClick={() => setBulkMode(null)} type="button" variant="outline">
              Cancel
            </Button>
            <Button
              disabled={!bulkPick.model || bulkPick.provider === 'auto'}
              onClick={applyBulkAssign}
              type="button"
            >
              Apply to Slots
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
