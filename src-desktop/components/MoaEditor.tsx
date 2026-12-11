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
  Input,
  ListRow,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  ToggleRow
} from '@hermes/plugin-sdk'
import { useState } from 'react'

import { deepClone, defaultMoaPreset } from '../pack-utils'
import type { MoaConfig, MoaPreset, MoaReferenceModel } from '../types'
import { ModelSlotPicker } from './ModelSlotPicker'

interface MoaEditorProps {
  moa: MoaConfig
  disabled?: boolean
  ownerConnectionId?: string
  profile?: string
  simpleMode?: boolean
  onChange: (next: MoaConfig) => void
}

export function MoaEditor({
  moa,
  disabled = false,
  ownerConnectionId,
  profile,
  simpleMode = false,
  onChange
}: MoaEditorProps) {
  const presetNames = Object.keys(moa.presets)
  const [selectedName, setSelectedName] = useState<string>(moa.default_preset || presetNames[0] || 'default')
  const [newPresetOpen, setNewPresetOpen] = useState(false)
  const [newPresetName, setNewPresetName] = useState('')

  const activeName = presetNames.includes(selectedName)
    ? selectedName
    : moa.default_preset && presetNames.includes(moa.default_preset)
      ? moa.default_preset
      : presetNames[0]

  const currentPreset: MoaPreset = moa.presets[activeName] ?? defaultMoaPreset()

  const updatePreset = (patch: Partial<MoaPreset>) => {
    const nextPresets = deepClone(moa.presets)
    nextPresets[activeName] = { ...currentPreset, ...patch }
    onChange({ ...moa, presets: nextPresets })
  }

  const createPreset = () => {
    const clean = newPresetName.trim()
    if (!clean || clean in moa.presets) return
    const nextPresets = deepClone(moa.presets)
    nextPresets[clean] = deepClone(currentPreset)
    onChange({ ...moa, presets: nextPresets })
    setSelectedName(clean)
    setNewPresetName('')
    setNewPresetOpen(false)
  }

  const deletePreset = (name: string) => {
    if (presetNames.length <= 1) return
    const nextPresets = deepClone(moa.presets)
    delete nextPresets[name]
    const remaining = Object.keys(nextPresets)
    const nextDefault = moa.default_preset === name ? remaining[0] : moa.default_preset
    const nextActive = moa.active_preset === name ? '' : moa.active_preset
    onChange({
      ...moa,
      default_preset: nextDefault,
      active_preset: nextActive,
      presets: nextPresets
    })
    setSelectedName(nextDefault)
  }

  const addAdvisor = () => {
    const nextRefs: MoaReferenceModel[] = [
      ...currentPreset.reference_models,
      { provider: 'openai-codex', model: 'gpt-6.1-sol', reasoning_effort: 'medium', enabled: true }
    ]
    updatePreset({ reference_models: nextRefs })
  }

  const updateAdvisor = (idx: number, patch: Partial<MoaReferenceModel>) => {
    const nextRefs = deepClone(currentPreset.reference_models)
    nextRefs[idx] = { ...nextRefs[idx], ...patch }
    updatePreset({ reference_models: nextRefs })
  }

  const removeAdvisor = (idx: number) => {
    if (currentPreset.reference_models.length <= 1) return
    updatePreset({ reference_models: currentPreset.reference_models.filter((_, i) => i !== idx) })
  }

  const fanoutRaw = currentPreset.fanout || 'user_turn'
  const fanoutMode = fanoutRaw.startsWith('every_n:') ? 'every_n' : fanoutRaw
  const fanoutN = fanoutRaw.startsWith('every_n:') ? Math.max(2, Number(fanoutRaw.slice(8)) || 2) : 2

  return (
    <div>
      {/* Preset Pill Strip */}
      <div className="fmm-toolbar-strip">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="fmm-signal mr-1">MoA Presets</span>
          {presetNames.map(name => {
            const isSel = name === activeName
            const isDef = moa.default_preset === name
            return (
              <button
                className="fmm-scope-chip"
                data-active={isSel ? 'true' : 'false'}
                key={name}
                onClick={() => setSelectedName(name)}
                type="button"
              >
                <span className="fmm-mono">{name}</span>
                {isDef ? <Badge size="xs" variant="default">Default</Badge> : null}
                {!moa.presets[name]?.enabled ? <Badge size="xs" variant="muted">Off</Badge> : null}
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-1.5">
          {simpleMode && moa.default_preset !== activeName ? (
            <Button
              disabled={disabled}
              onClick={() => onChange({ ...moa, default_preset: activeName })}
              size="xs"
              type="button"
              variant="outline"
            >
              Set as Default
            </Button>
          ) : null}
          <Button disabled={disabled} onClick={() => setNewPresetOpen(true)} size="xs" type="button" variant="outline">
            <Codicon name="add" size="0.8rem" />
            <span>New Preset</span>
          </Button>
          {presetNames.length > 1 ? (
            <Button
              disabled={disabled}
              onClick={() => deletePreset(activeName)}
              size="xs"
              type="button"
              variant="ghost"
            >
              <Codicon name="trash" size="0.8rem" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Preset Controls & Cadence */}
      {!simpleMode ? (
        <div className="fmm-section">
          <div className="fmm-section-head">
            <h3 className="fmm-section-title">Preset · {activeName}</h3>
            <div className="flex items-center gap-2">
              <Button
                disabled={disabled || moa.default_preset === activeName}
                onClick={() => onChange({ ...moa, default_preset: activeName })}
                size="xs"
                type="button"
                variant={moa.default_preset === activeName ? 'secondary' : 'outline'}
              >
                {moa.default_preset === activeName ? 'Default Preset' : 'Set as Default'}
              </Button>
            </div>
          </div>
          <div className="fmm-flat-group">
            <div className="fmm-flat-row">
              <div className="w-full">
                <ToggleRow
                  checked={currentPreset.enabled !== false}
                  description="Allow this preset to be invoked when selected"
                  disabled={disabled}
                  hint={`moa.presets.${activeName}.enabled`}
                  label="Preset Enabled"
                  onChange={checked => updatePreset({ enabled: checked })}
                />
              </div>
            </div>

            <div className="fmm-flat-row">
              <div className="w-full">
                <ListRow
                  action={
                    <div className="flex items-center gap-2">
                      <SegmentedControl
                        disabled={disabled}
                        onChange={mode =>
                          updatePreset({
                            fanout: mode === 'every_n' ? `every_n:${fanoutN}` : mode
                          })
                        }
                        options={[
                          { id: 'user_turn', label: 'Once per user turn' },
                          { id: 'every_n', label: 'Every Nth iteration' },
                          { id: 'per_iteration', label: 'Every iteration' }
                        ]}
                        sizing="content"
                        value={fanoutMode as 'user_turn' | 'every_n' | 'per_iteration'}
                      />
                      {fanoutMode === 'every_n' ? (
                        <Input
                          className="w-16"
                          disabled={disabled}
                          min={2}
                          onChange={e =>
                            updatePreset({
                              fanout: `every_n:${Math.max(2, Math.trunc(Number(e.target.value) || 2))}`
                            })
                          }
                          type="number"
                          value={fanoutN}
                        />
                      ) : null}
                    </div>
                  }
                  description="How frequently advisor fan-out runs during multi-step tool loops"
                  hint={`moa.presets.${activeName}.fanout`}
                  title="Fan-Out Cadence"
                />
              </div>
            </div>

            <div className="fmm-flat-row">
              <div className="w-full">
                <ListRow
                  action={
                    <SegmentedControl
                      disabled={disabled}
                      onChange={val => onChange({ ...moa, privacy_filter: val === 'off' ? '' : val })}
                      options={[
                        { id: 'off', label: 'Off' },
                        { id: 'display', label: 'Display' },
                        { id: 'full', label: 'Full' }
                      ]}
                      sizing="content"
                      value={moa.privacy_filter || 'off'}
                    />
                  }
                  description="Redact PII / secrets before sending prompts to external MoA advisors"
                  hint="moa.privacy_filter"
                  title="Privacy Filter (Global)"
                />
              </div>
            </div>

            <div className="fmm-flat-row">
              <div className="w-full">
                <ListRow
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        disabled={disabled}
                        onValueChange={val =>
                          updatePreset({ degraded_reference_policy: val as 'loud' | 'silent' })
                        }
                        value={currentPreset.degraded_reference_policy ?? 'loud'}
                      >
                        <SelectTrigger className="w-36" size="sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="loud">Loud (warn)</SelectItem>
                          <SelectItem value="silent">Silent (skip)</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        className="w-28"
                        disabled={disabled}
                        min={1}
                        onChange={e =>
                          updatePreset({
                            reference_timeout: e.target.value ? Math.max(1, Number(e.target.value)) : null
                          })
                        }
                        placeholder="Timeout (s)"
                        type="number"
                        value={currentPreset.reference_timeout ?? ''}
                      />
                    </div>
                  }
                  description="Policy and timeout when a reference advisor fails or times out"
                  hint="degraded_reference_policy · reference_timeout"
                  title="Degraded Advisor Policy & Timeout"
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Visual Fan-Out Flow: Reference Advisors -> Aggregator */}
      <div className="fmm-section">
        <div className="fmm-section-head">
          <h3 className="fmm-section-title">
            1 · Reference Advisors ({currentPreset.reference_models.length})
          </h3>
          <Button disabled={disabled} onClick={addAdvisor} size="xs" type="button" variant="outline">
            <Codicon name="add" size="0.8rem" />
            <span>Add Advisor</span>
          </Button>
        </div>

        <div className="fmm-flat-group">
          {currentPreset.reference_models.map((ref, idx) => {
            const recursiveErr = ref.provider.trim().toLowerCase() === 'moa'
            return (
              <div className="fmm-flat-row" key={idx}>
                <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Switch
                      aria-label={`Enable advisor ${idx + 1}`}
                      checked={ref.enabled !== false}
                      disabled={disabled}
                      onCheckedChange={checked => updateAdvisor(idx, { enabled: checked })}
                    />
                    <div>
                      <div className="text-sm font-medium">Advisor #{idx + 1}</div>
                      {recursiveErr ? (
                        <div className="text-xs text-destructive">
                          Recursive MoA forbidden: provider cannot be "moa".
                        </div>
                      ) : (
                        <div className="fmm-mono text-xs text-muted-foreground">
                          {ref.provider || 'unset'} · {ref.model || 'unset'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <ModelSlotPicker
                      allowAuto={false}
                      disabled={disabled}
                      model={ref.model}
                      onChange={picked =>
                        updateAdvisor(idx, {
                          provider: picked.provider,
                          model: picked.model,
                          reasoning_effort: picked.reasoning_effort ?? ''
                        })
                      }
                      ownerConnectionId={ownerConnectionId}
                      profile={profile}
                      provider={ref.provider}
                      reasoningEffort={ref.reasoning_effort}
                    />
                    {currentPreset.reference_models.length > 1 ? (
                      <Button
                        disabled={disabled}
                        onClick={() => removeAdvisor(idx)}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Codicon name="trash" size="0.8rem" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="fmm-flow-connector">
          <span className="fmm-flow-line" />
          <Codicon name="arrow-down" size="0.85rem" />
          <span>Synthesized by Aggregator</span>
        </div>

        <div className="fmm-section-head">
          <h3 className="fmm-section-title">2 · Aggregator Model</h3>
        </div>
        <div className="fmm-flat-group">
          <div className="fmm-flat-row">
            <div className="w-full">
              <ListRow
                action={
                  <ModelSlotPicker
                    allowAuto={false}
                    disabled={disabled}
                    model={currentPreset.aggregator.model}
                    onChange={picked =>
                      updatePreset({
                        aggregator: {
                          provider: picked.provider,
                          model: picked.model,
                          reasoning_effort: picked.reasoning_effort ?? ''
                        }
                      })
                    }
                    ownerConnectionId={ownerConnectionId}
                    profile={profile}
                    provider={currentPreset.aggregator.provider}
                    reasoningEffort={currentPreset.aggregator.reasoning_effort}
                  />
                }
                description={
                  currentPreset.aggregator.provider.trim().toLowerCase() === 'moa'
                    ? 'Recursive MoA forbidden: aggregator provider cannot be "moa".'
                    : 'Merges advisor responses into the final reply'
                }
                hint={`moa.presets.${activeName}.aggregator`}
                title="Final Aggregator"
              />
            </div>
          </div>
        </div>
      </div>

      {/* New Preset Dialog */}
      <Dialog onOpenChange={setNewPresetOpen} open={newPresetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New MoA Preset</DialogTitle>
            <DialogDescription>
              Clones the current advisor and aggregator layout into a new key under moa.presets.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              onChange={e => setNewPresetName(e.target.value)}
              placeholder="e.g. Security, Business Reviews, Vision"
              value={newPresetName}
            />
          </div>
          <DialogFooter>
            <Button onClick={() => setNewPresetOpen(false)} type="button" variant="outline">
              Cancel
            </Button>
            <Button
              disabled={!newPresetName.trim() || newPresetName.trim() in moa.presets}
              onClick={createPreset}
              type="button"
            >
              Create Preset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
