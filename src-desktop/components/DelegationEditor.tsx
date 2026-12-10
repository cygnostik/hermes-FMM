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
  ToggleRow
} from '@hermes/plugin-sdk'
import { useState } from 'react'

import { deepClone } from '../pack-utils'
import type {
  DelegationConfig,
  ModelMapPreset,
  ModelMapRouteOption,
  ProfileRouteEntry,
  ServiceTierValue
} from '../types'
import { ModelSlotPicker } from './ModelSlotPicker'

interface DelegationEditorProps {
  delegation: DelegationConfig
  disabled?: boolean
  ownerConnectionId?: string
  profile?: string
  availableProfiles?: string[]
  onChange: (next: DelegationConfig) => void
}

type DelegationMode = 'default' | 'model_map' | 'profile_routes'

export function DelegationEditor({
  delegation,
  disabled = false,
  ownerConnectionId,
  profile,
  availableProfiles = [],
  onChange
}: DelegationEditorProps) {
  const [newPresetName, setNewPresetName] = useState('')
  const [showPresetModal, setShowPresetModal] = useState(false)
  const [diffPreset, setDiffPreset] = useState<ModelMapPreset | null>(null)

  const mode: DelegationMode =
    delegation.backend === 'model_map' || delegation.backend === 'profile_routes'
      ? delegation.backend
      : 'default'

  const modelMap = delegation.backends?.model_map ?? {
    default: '',
    active_preset: '',
    options: [],
    presets: []
  }

  const profileRoutes = delegation.backends?.profile_routes ?? {
    default: '',
    profiles: []
  }

  const updateModelMap = (nextMM: NonNullable<NonNullable<DelegationConfig['backends']>['model_map']>) => {
    onChange({
      ...delegation,
      backends: {
        ...(delegation.backends ?? {}),
        model_map: nextMM
      }
    })
  }

  const updateProfileRoutes = (nextPR: NonNullable<NonNullable<DelegationConfig['backends']>['profile_routes']>) => {
    onChange({
      ...delegation,
      backends: {
        ...(delegation.backends ?? {}),
        profile_routes: nextPR
      }
    })
  }

  const addRoute = () => {
    const idx = modelMap.options.length + 1
    const routeName = `Route-${idx}`
    const nextOption: ModelMapRouteOption = {
      name: routeName,
      description: 'Describe when the orchestrator should choose this model route.',
      provider: 'openai-codex',
      model: 'gpt-6.1-terra',
      reasoning_effort: 'medium',
      service_tier: 'normal',
      daybreak: false
    }
    updateModelMap({
      ...modelMap,
      options: [...modelMap.options, nextOption],
      default: modelMap.default || routeName
    })
  }

  const updateRoute = (idx: number, patch: Partial<ModelMapRouteOption>) => {
    const nextOpts = deepClone(modelMap.options)
    const prevName = nextOpts[idx].name
    const merged: ModelMapRouteOption = { ...nextOpts[idx], ...patch }
    if (merged.daybreak) {
      merged.provider = 'openai-codex'
    }
    nextOpts[idx] = merged
    let nextDefault = modelMap.default
    if (patch.name && prevName === modelMap.default) {
      nextDefault = patch.name
    }
    updateModelMap({ ...modelMap, options: nextOpts, default: nextDefault })
  }

  const removeRoute = (idx: number) => {
    const removed = modelMap.options[idx]
    const nextOpts = modelMap.options.filter((_, i) => i !== idx)
    const nextDefault = modelMap.default === removed?.name ? nextOpts[0]?.name ?? '' : modelMap.default
    updateModelMap({ ...modelMap, options: nextOpts, default: nextDefault })
  }

  const saveCurrentAsPreset = () => {
    const clean = newPresetName.trim()
    if (!clean) return
    const nextPreset: ModelMapPreset = {
      name: clean,
      default: modelMap.default,
      options: deepClone(modelMap.options)
    }
    const existingIdx = modelMap.presets.findIndex(p => p.name === clean)
    const nextPresets = deepClone(modelMap.presets)
    if (existingIdx >= 0) nextPresets[existingIdx] = nextPreset
    else nextPresets.push(nextPreset)
    updateModelMap({ ...modelMap, presets: nextPresets, active_preset: clean })
    setNewPresetName('')
    setShowPresetModal(false)
  }

  const applyPreset = (presetName: string) => {
    const preset = modelMap.presets.find(p => p.name === presetName)
    if (!preset) return
    updateModelMap({
      ...modelMap,
      active_preset: preset.name,
      default: preset.default,
      options: deepClone(preset.options)
    })
  }

  const deletePreset = (presetName: string) => {
    const nextPresets = modelMap.presets.filter(p => p.name !== presetName)
    updateModelMap({
      ...modelMap,
      presets: nextPresets,
      active_preset: modelMap.active_preset === presetName ? '' : modelMap.active_preset
    })
  }

  const addProfileRoute = (profileName = '') => {
    const candidate = profileName || availableProfiles.find(p => !profileRoutes.profiles.some(r => r.name === p)) || 'default'
    if (profileRoutes.profiles.some(p => p.name === candidate)) return
    const next: ProfileRouteEntry[] = [
      ...profileRoutes.profiles,
      { name: candidate, description: 'Specialist agent profile for delegated tasks.' }
    ]
    updateProfileRoutes({
      default: profileRoutes.default || candidate,
      profiles: next
    })
  }

  return (
    <div>
      {/* Backend Mode Segmented Control */}
      <div className="fmm-toolbar-strip">
        <div className="flex flex-wrap items-center gap-3">
          <span className="fmm-signal">Delegation Backend</span>
          <SegmentedControl
            disabled={disabled}
            onChange={nextMode => onChange({ ...delegation, backend: nextMode })}
            options={[
              { id: 'default', label: 'Default' },
              { id: 'model_map', label: 'Model Routes (model_map)' },
              { id: 'profile_routes', label: 'Profile Routes' }
            ]}
            sizing="content"
            value={mode}
          />
        </div>
        {(mode === 'model_map' || mode === 'profile_routes') ? (
          <Badge variant="outline">Requires advanced-delegation plugin on target</Badge>
        ) : null}
      </div>

      {/* Mode 1: Default single subagent model */}
      {mode === 'default' ? (
        <div className="fmm-section">
          <div className="fmm-section-head">
            <h3 className="fmm-section-title">Default Subagent Model</h3>
          </div>
          <div className="fmm-flat-group">
            <div className="fmm-flat-row">
              <div className="w-full">
                <ListRow
                  action={
                    <ModelSlotPicker
                      allowAuto
                      disabled={disabled}
                      model={delegation.model || ''}
                      onChange={picked =>
                        onChange({
                          ...delegation,
                          provider: picked.provider === 'auto' ? '' : picked.provider,
                          model: picked.model,
                          reasoning_effort: picked.reasoning_effort ?? ''
                        })
                      }
                      onResetAuto={() => onChange({ ...delegation, provider: '', model: '', reasoning_effort: '' })}
                      ownerConnectionId={ownerConnectionId}
                      profile={profile}
                      provider={delegation.provider || 'auto'}
                      reasoningEffort={delegation.reasoning_effort}
                    />
                  }
                  description="Single fallback model used by delegate_task when backend is default (empty inherits parent)"
                  hint="delegation.provider / delegation.model"
                  title="Subagent Model"
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Mode 2: Model Routes (model_map) */}
      {mode === 'model_map' ? (
        <>
          {/* Preset Switcher (list-shaped presets[]) */}
          <div className="fmm-section">
            <div className="fmm-section-head">
              <h3 className="fmm-section-title">Delegation Route Presets</h3>
              <Button disabled={disabled} onClick={() => setShowPresetModal(true)} size="xs" type="button" variant="outline">
                <Codicon name="save" size="0.8rem" />
                <span>Save Current as Preset…</span>
              </Button>
            </div>
            <div className="fmm-flat-group">
              {modelMap.presets.length === 0 ? (
                <div className="fmm-flat-row">
                  <span className="text-xs text-muted-foreground">
                    No saved delegation presets yet. Save your current routes as a reusable list-shaped preset.
                  </span>
                </div>
              ) : (
                modelMap.presets.map(preset => {
                  const isActive = modelMap.active_preset === preset.name
                  return (
                    <div className="fmm-flat-row" key={preset.name}>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="fmm-mono text-sm font-medium">{preset.name}</span>
                          {isActive ? <Badge variant="default">Active</Badge> : null}
                          <Badge variant="muted">{preset.options.length} routes</Badge>
                          {preset.default ? (
                            <span className="fmm-mono text-xs text-muted-foreground">default: {preset.default}</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button onClick={() => setDiffPreset(preset)} size="xs" type="button" variant="ghost">
                          Quick Diff
                        </Button>
                        <Button
                          disabled={disabled}
                          onClick={() => applyPreset(preset.name)}
                          size="xs"
                          type="button"
                          variant={isActive ? 'secondary' : 'outline'}
                        >
                          {isActive ? 'Re-Apply' : 'Load Preset'}
                        </Button>
                        <Button
                          disabled={disabled}
                          onClick={() => deletePreset(preset.name)}
                          size="icon-xs"
                          type="button"
                          variant="ghost"
                        >
                          <Codicon name="trash" size="0.8rem" />
                        </Button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* Model Map Options Table */}
          <div className="fmm-section">
            <div className="fmm-section-head">
              <h3 className="fmm-section-title">Named Subagent Routes ({modelMap.options.length})</h3>
              <Button disabled={disabled} onClick={addRoute} size="xs" type="button" variant="outline">
                <Codicon name="add" size="0.8rem" />
                <span>Add Route</span>
              </Button>
            </div>
            <div className="fmm-table-wrap">
              <table className="fmm-table">
                <thead>
                  <tr>
                    <th>Default</th>
                    <th>Route &amp; Description</th>
                    <th>Model &amp; Reasoning</th>
                    <th>Tier / Daybreak</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {modelMap.options.length === 0 ? (
                    <tr>
                      <td className="text-xs text-muted-foreground" colSpan={5}>
                        No routes configured yet. Click Add Route to define named subagent options.
                      </td>
                    </tr>
                  ) : (
                    modelMap.options.map((opt, idx) => {
                      const isDef = modelMap.default === opt.name
                      return (
                        <tr key={`${idx}-${opt.name}`}>
                          <td>
                            <Button
                              aria-label={`Set ${opt.name} as default`}
                              disabled={disabled}
                              onClick={() => updateModelMap({ ...modelMap, default: opt.name })}
                              size="icon-xs"
                              type="button"
                              variant={isDef ? 'default' : 'ghost'}
                            >
                              <Codicon name={isDef ? 'star-full' : 'star-empty'} size="0.85rem" />
                            </Button>
                          </td>
                          <td className="fmm-detail-min-w">
                            <div className="flex flex-col gap-1.5">
                              <Input
                                className="fmm-mono h-7 text-xs font-medium"
                                disabled={disabled}
                                onChange={e => updateRoute(idx, { name: e.target.value })}
                                placeholder="Route name (e.g. Terra)"
                                value={opt.name}
                              />
                              <Input
                                className="h-7 text-xs"
                                disabled={disabled}
                                onChange={e => updateRoute(idx, { description: e.target.value })}
                                placeholder="Agent-facing description (required)"
                                value={opt.description}
                              />
                            </div>
                          </td>
                          <td>
                            <ModelSlotPicker
                              allowAuto={false}
                              allowSpeed
                              disabled={disabled}
                              model={opt.model}
                              onChange={picked =>
                                updateRoute(idx, {
                                  provider: picked.provider,
                                  model: picked.model,
                                  reasoning_effort: picked.reasoning_effort ?? '',
                                  service_tier: picked.service_tier ?? opt.service_tier
                                })
                              }
                              ownerConnectionId={ownerConnectionId}
                              profile={profile}
                              provider={opt.provider}
                              reasoningEffort={opt.reasoning_effort}
                              serviceTier={opt.service_tier}
                            />
                          </td>
                          <td>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Select
                                disabled={disabled}
                                onValueChange={v =>
                                  updateRoute(idx, { service_tier: (v === 'none' ? '' : v) as ServiceTierValue })
                                }
                                value={opt.service_tier || 'none'}
                              >
                                <SelectTrigger className="w-24" size="sm">
                                  <SelectValue placeholder="Tier" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">Auto tier</SelectItem>
                                  <SelectItem value="normal">normal</SelectItem>
                                  <SelectItem value="fast">fast</SelectItem>
                                  <SelectItem value="ultrafast">ultrafast</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button
                                disabled={disabled}
                                onClick={() => updateRoute(idx, { daybreak: !opt.daybreak })}
                                size="xs"
                                type="button"
                                variant={opt.daybreak ? 'default' : 'outline'}
                              >
                                Daybreak
                              </Button>
                            </div>
                          </td>
                          <td>
                            <Button
                              aria-label={`Remove ${opt.name}`}
                              disabled={disabled}
                              onClick={() => removeRoute(idx)}
                              size="icon-xs"
                              type="button"
                              variant="ghost"
                            >
                              <Codicon name="trash" size="0.8rem" />
                            </Button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      {/* Mode 3: Profile Routes */}
      {mode === 'profile_routes' ? (
        <div className="fmm-section">
          <div className="fmm-section-head">
            <h3 className="fmm-section-title">Profile Routes ({profileRoutes.profiles.length})</h3>
            <Button disabled={disabled} onClick={() => addProfileRoute()} size="xs" type="button" variant="outline">
              <Codicon name="add" size="0.8rem" />
              <span>Add Profile Route</span>
            </Button>
          </div>
          <div className="fmm-flat-group">
            {profileRoutes.profiles.length === 0 ? (
              <div className="fmm-flat-row">
                <span className="text-xs text-muted-foreground">
                  No profile routes defined. Every profile name referenced here is verified on each target machine during preflight.
                </span>
              </div>
            ) : (
              profileRoutes.profiles.map((pr, idx) => {
                const isDef = profileRoutes.default === pr.name
                return (
                  <div className="fmm-flat-row" key={`${idx}-${pr.name}`}>
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <Button
                        disabled={disabled}
                        onClick={() => updateProfileRoutes({ ...profileRoutes, default: pr.name })}
                        size="icon-xs"
                        type="button"
                        variant={isDef ? 'default' : 'ghost'}
                      >
                        <Codicon name={isDef ? 'star-full' : 'star-empty'} size="0.8rem" />
                      </Button>
                      <Input
                        className="fmm-mono w-40"
                        disabled={disabled}
                        onChange={e => {
                          const next = deepClone(profileRoutes.profiles)
                          next[idx].name = e.target.value
                          updateProfileRoutes({ ...profileRoutes, profiles: next })
                        }}
                        placeholder="Profile name"
                        value={pr.name}
                      />
                      <Input
                        className="fmm-detail-min-w flex-1"
                        disabled={disabled}
                        onChange={e => {
                          const next = deepClone(profileRoutes.profiles)
                          next[idx].description = e.target.value
                          updateProfileRoutes({ ...profileRoutes, profiles: next })
                        }}
                        placeholder="Description"
                        value={pr.description ?? ''}
                      />
                    </div>
                    <Button
                      disabled={disabled}
                      onClick={() =>
                        updateProfileRoutes({
                          ...profileRoutes,
                          profiles: profileRoutes.profiles.filter((_, i) => i !== idx)
                        })
                      }
                      size="icon-xs"
                      type="button"
                      variant="ghost"
                    >
                      <Codicon name="trash" size="0.8rem" />
                    </Button>
                  </div>
                )
              })
            )}
          </div>
        </div>
      ) : null}

      {/* Concurrency & Limits */}
      <div className="fmm-section">
        <div className="fmm-section-head">
          <h3 className="fmm-section-title">Execution Bounds</h3>
        </div>
        <div className="fmm-flat-group">
          <div className="fmm-flat-row">
            <div className="w-full">
              <ListRow
                action={
                  <Input
                    className="w-24"
                    disabled={disabled}
                    min={1}
                    onChange={e =>
                      onChange({
                        ...delegation,
                        max_concurrent_children: e.target.value ? Math.max(1, Number(e.target.value)) : undefined
                      })
                    }
                    placeholder="Auto"
                    type="number"
                    value={delegation.max_concurrent_children ?? ''}
                  />
                }
                description="Maximum parallel subagents per turn"
                hint="delegation.max_concurrent_children"
                title="Max Concurrent Children"
              />
            </div>
          </div>
          <div className="fmm-flat-row">
            <div className="w-full">
              <ListRow
                action={
                  <Input
                    className="w-24"
                    disabled={disabled}
                    min={1}
                    onChange={e =>
                      onChange({
                        ...delegation,
                        max_iterations: e.target.value ? Math.max(1, Number(e.target.value)) : undefined
                      })
                    }
                    placeholder="Auto"
                    type="number"
                    value={delegation.max_iterations ?? ''}
                  />
                }
                description="Maximum tool-call turns granted to a delegated subagent"
                hint="delegation.max_iterations"
                title="Max Iterations"
              />
            </div>
          </div>
          <div className="fmm-flat-row">
            <div className="w-full">
              <ListRow
                action={
                  <Input
                    className="w-24"
                    disabled={disabled}
                    min={1}
                    onChange={e =>
                      onChange({
                        ...delegation,
                        max_spawn_depth: e.target.value ? Math.max(1, Number(e.target.value)) : undefined
                      })
                    }
                    placeholder="Auto"
                    type="number"
                    value={delegation.max_spawn_depth ?? ''}
                  />
                }
                description="Maximum nested subagent recursion depth"
                hint="delegation.max_spawn_depth"
                title="Max Spawn Depth"
              />
            </div>
          </div>
          <div className="fmm-flat-row">
            <div className="w-full">
              <ToggleRow
                checked={delegation.inherit_mcp_toolsets !== false}
                description="Allow child subagents to inherit parent MCP toolsets"
                disabled={disabled}
                hint="delegation.inherit_mcp_toolsets"
                label="Inherit MCP Toolsets"
                onChange={checked => onChange({ ...delegation, inherit_mcp_toolsets: checked })}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Save Preset Modal */}
      <Dialog onOpenChange={setShowPresetModal} open={showPresetModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save Delegation Preset</DialogTitle>
            <DialogDescription>
              Stores current model_map routes and default route inside delegation.backends.model_map.presets[].
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              onChange={e => setNewPresetName(e.target.value)}
              placeholder="Preset name (e.g. fleet-prod)"
              value={newPresetName}
            />
          </div>
          <DialogFooter>
            <Button onClick={() => setShowPresetModal(false)} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={!newPresetName.trim()} onClick={saveCurrentAsPreset} type="button">
              Save Preset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Preset Quick Diff Modal */}
      <Dialog onOpenChange={open => !open && setDiffPreset(null)} open={diffPreset !== null}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Preset Comparison · {diffPreset?.name}</DialogTitle>
            <DialogDescription>Comparing saved preset routes against current live model_map routes.</DialogDescription>
          </DialogHeader>
          {diffPreset ? (
            <div className="max-h-80 overflow-y-auto py-2">
              {diffPreset.options.map(po => {
                const live = modelMap.options.find(o => o.name === po.name)
                const changed =
                  !live ||
                  live.provider !== po.provider ||
                  live.model !== po.model ||
                  (live.reasoning_effort ?? '') !== (po.reasoning_effort ?? '')
                return (
                  <div className="fmm-diff-line" key={po.name}>
                    <span className={changed ? 'fmm-diff-changed' : 'text-muted-foreground'}>
                      {!live ? 'ADDED' : changed ? 'CHANGED' : 'SAME'}
                    </span>
                    <span>{po.name}</span>
                    <span className="truncate text-muted-foreground">
                      {live ? `${live.provider} · ${live.model}` : '—'}
                    </span>
                    <span className="truncate">
                      {po.provider} · {po.model}
                    </span>
                  </div>
                )
              })}
              {modelMap.options
                .filter(o => !diffPreset.options.some(po => po.name === o.name))
                .map(o => (
                  <div className="fmm-diff-line" key={`rem-${o.name}`}>
                    <span className="fmm-diff-removed">REMOVED</span>
                    <span>{o.name}</span>
                    <span className="truncate">
                      {o.provider} · {o.model}
                    </span>
                    <span className="text-muted-foreground">—</span>
                  </div>
                ))}
            </div>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setDiffPreset(null)} type="button" variant="outline">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
