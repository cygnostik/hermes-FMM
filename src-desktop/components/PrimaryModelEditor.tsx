import {
  Badge,
  Button,
  Codicon,
  Input,
  ListRow,
  PanelSectionLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch
} from '@hermes/plugin-sdk'
import { useState } from 'react'

import { bindRoute, editWire, isWireAlias, providerStubWire, safeStubMode } from '../model-route'
import { deepClone, sanitizeProviderStubs, stripSecrets } from '../pack-utils'
import type {
  ApiModeValue,
  FallbackProviderEntry,
  ModelMatrixPack,
  ModelSectionConfig,
  ProviderStubConfig
} from '../types'
import { ModelSlotPicker } from './ModelSlotPicker'

interface PrimaryModelEditorProps {
  pack: ModelMatrixPack
  sourceMainModel?: Record<string, unknown>
  sourceFallbacks?: FallbackProviderEntry[]
  sourceProviders?: Record<string, ProviderStubConfig>
  ownerConnectionId?: string
  profile?: string
  simpleMode?: boolean
  onTogglePlane: (plane: 'model' | 'fallback_providers' | 'providers') => void
  onUpdateModel: (next: ModelSectionConfig) => void
  onUpdateFallbacks: (next: FallbackProviderEntry[]) => void
  onUpdateProviders: (next: Record<string, ProviderStubConfig>) => void
}

const API_MODE_OPTIONS: ReadonlyArray<{ value: ApiModeValue | '__default__'; label: string }> = [
  { value: '__default__', label: 'Default API mode' },
  { value: 'chat_completions', label: 'chat_completions' },
  { value: 'anthropic_messages', label: 'anthropic_messages' },
  { value: 'codex_responses', label: 'codex_responses' }
]

const STUB_ALIASES = { base_url: ['api', 'url', 'base_url'], api_mode: ['api_mode', 'transport'] }
type StubField = keyof typeof STUB_ALIASES

// Native priority determines the displayed spelling, not the normalized URL
// used for comparisons. Edit all populated mirrors, including on clear.
function stubAliases(stub: ProviderStubConfig, field: StubField): string[] {
  const keys = STUB_ALIASES[field]
  const active = keys.filter(key => stub[key] !== undefined && stub[key] !== '')
  return active.length ? active : [keys.find(key => Object.hasOwn(stub, key)) ?? field]
}

function editStubWire(slug: string, stub: ProviderStubConfig, field: StubField, value: string): ProviderStubConfig {
  const next = { ...stub }
  for (const key of stubAliases(stub, field)) next[key] = value
  const before = providerStubWire(slug, stub)
  const after = providerStubWire(slug, next)
  if (before && after && before.base_url === after.base_url && before.api_mode === after.api_mode) return next

  // Never redirect keys, headers or TLS policy. Keep the other field intact,
  // even if invalid: editing a mode cannot silently repair an unsafe URL.
  return Object.fromEntries(Object.entries(next).filter(([key]) =>
    isWireAlias(key) || ['base_url', 'api_mode', 'models', 'discover_models', 'name', 'default_model'].includes(key)))
}

export function PrimaryModelEditor({
  pack,
  sourceMainModel,
  sourceFallbacks,
  sourceProviders,
  ownerConnectionId,
  profile,
  simpleMode = false,
  onTogglePlane,
  onUpdateModel,
  onUpdateFallbacks,
  onUpdateProviders
}: PrimaryModelEditorProps) {
  const [newProviderSlug, setNewProviderSlug] = useState('')

  const effectiveModel: ModelSectionConfig =
    pack.model ??
    (sourceMainModel ? (stripSecrets(sourceMainModel) as ModelSectionConfig) : {})

  const effectiveFallbacks: FallbackProviderEntry[] =
    pack.fallback_providers ??
    (Array.isArray(sourceFallbacks) ? deepClone(stripSecrets(sourceFallbacks)) : [])

  const effectiveProviders: Record<string, ProviderStubConfig> =
    pack.providers ??
    (sourceProviders ? (sanitizeProviderStubs(sourceProviders) ?? {}) : {})

  const updateFallbackAt = (idx: number, route: FallbackProviderEntry) => {
    const next = [...effectiveFallbacks]
    next[idx] = route
    onUpdateFallbacks(next)
  }

  const moveFallback = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta
    if (targetIdx < 0 || targetIdx >= effectiveFallbacks.length) return
    const next = deepClone(effectiveFallbacks)
    const [moved] = next.splice(idx, 1)
    next.splice(targetIdx, 0, moved)
    onUpdateFallbacks(next)
  }

  const removeFallback = (idx: number) => {
    const next = effectiveFallbacks.filter((_, i) => i !== idx)
    onUpdateFallbacks(next)
  }

  const addFallback = () => {
    const next: FallbackProviderEntry[] = [
      ...deepClone(effectiveFallbacks),
      {
        provider: 'openai-codex',
        model: 'gpt-6.2-sol',
        reasoning_effort: ''
      }
    ]
    onUpdateFallbacks(next)
  }

  const updateProviderStub = (slug: string, field: StubField | 'key_env', value: string) => {
    const stub = effectiveProviders[slug]
    const next = field === 'key_env' ? { ...stub, key_env: value } : editStubWire(slug, stub, field, value)
    onUpdateProviders({ ...effectiveProviders, [slug]: next })
  }

  const removeProviderStub = (slug: string) => {
    const next = deepClone(effectiveProviders)
    delete next[slug]
    onUpdateProviders(next)
  }

  const addProviderStub = () => {
    const clean = newProviderSlug.trim().replace(/[^a-zA-Z0-9._-]/g, '-')
    if (!clean || clean in effectiveProviders) return
    const next = deepClone(effectiveProviders)
    next[clean] = {
      base_url: '',
      api_mode: '',
      key_env: '',
      discover_models: false
    }
    onUpdateProviders(next)
    setNewProviderSlug('')
  }

  const providerEntries = Object.entries(effectiveProviders).map(([slug, stub]) => {
    const url = stub[stubAliases(stub, 'base_url')[0]]
    const mode = stub[stubAliases(stub, 'api_mode')[0]]
    return {
      slug, stub, url: typeof url === 'string' ? url : '',
      mode: mode === undefined || mode === '' ? '__default__' : safeStubMode(mode) ? mode : '__invalid__'
    }
  })

  return (
    <div className="space-y-6">
      {/* Section 1: Primary Agent Model */}
      <div className="fmm-section">
        <div className="fmm-section-head">
          <div className="flex items-center gap-2">
            <PanelSectionLabel>Primary Agent Model</PanelSectionLabel>
            <Badge size="xs" variant={pack.scope.model ? 'default' : 'muted'}>
              {pack.scope.model ? 'Included in push' : 'Opt-in · Off'}
            </Badge>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <span>Include in push</span>
            <Switch
              aria-label="Include primary model in fleet push"
              checked={pack.scope.model}
              onCheckedChange={() => onTogglePlane('model')}
            />
          </label>
        </div>

        <div className="fmm-flat-group">
          <div className="fmm-flat-row">
            <div className="w-full">
              <ListRow
                action={
                  <ModelSlotPicker
                    allowAuto={false}
                    model={effectiveModel.default || ''}
                    onChange={picked => onUpdateModel(bindRoute('model', effectiveModel, picked))}
                    ownerConnectionId={ownerConnectionId}
                    profile={profile}
                    provider={effectiveModel.provider || ''}
                    reasoningEffort={effectiveModel.reasoning_effort || ''}
                  />
                }
                description={
                  pack.scope.model
                    ? 'This primary chat model will be pushed to selected destination agents.'
                    : 'Off by default so specialist agents keep their own primary model. Changing this picker automatically opts it in.'
                }
                title="Main Chat Model"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Primary Model Fallback List */}
      <div className="fmm-section">
        <div className="fmm-section-head">
          <div className="flex items-center gap-2">
            <PanelSectionLabel>Primary Model Fallbacks</PanelSectionLabel>
            <Badge size="xs" variant="muted">
              {effectiveFallbacks.length} {effectiveFallbacks.length === 1 ? 'fallback' : 'fallbacks'}
            </Badge>
            <Badge size="xs" variant={pack.scope.fallback_providers ? 'default' : 'muted'}>
              {pack.scope.fallback_providers ? 'Included in push' : 'Opt-in · Off'}
            </Badge>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <span>Include in push</span>
              <Switch
                aria-label="Include primary model fallbacks in fleet push"
                checked={pack.scope.fallback_providers}
                onCheckedChange={() => onTogglePlane('fallback_providers')}
              />
            </label>
            <Button onClick={addFallback} size="xs" type="button" variant="outline">
              <Codicon name="add" size="0.75rem" />
              <span>Add Fallback</span>
            </Button>
          </div>
        </div>

        <div className="fmm-flat-group">
          {effectiveFallbacks.length === 0 ? (
            <div className="fmm-flat-row">
              <div className="text-xs text-muted-foreground">
                No primary model fallbacks configured. Click <strong>Add Fallback</strong> to build an ordered failover chain when the main model fails or hits rate limits.
              </div>
            </div>
          ) : (
            effectiveFallbacks.map((fb, idx) => (
              <div className="fmm-flat-row" key={`fb-${idx}`}>
                <div className="w-full space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Badge size="xs" variant="outline">
                        #{idx + 1}
                      </Badge>
                      <span className="text-xs font-medium text-muted-foreground">
                        {idx === 0 ? 'First failover' : `Failover #${idx + 1}`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <ModelSlotPicker
                        allowAuto={false}
                        model={fb.model || ''}
                        onChange={picked => updateFallbackAt(idx, bindRoute('fallback', fb, picked))}
                        ownerConnectionId={ownerConnectionId}
                        profile={profile}
                        provider={fb.provider || ''}
                        reasoningEffort={fb.reasoning_effort || ''}
                      />

                      <Button
                        aria-label={`Move fallback ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={() => moveFallback(idx, -1)}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Codicon name="arrow-up" size="0.75rem" />
                      </Button>
                      <Button
                        aria-label={`Move fallback ${idx + 1} down`}
                        disabled={idx === effectiveFallbacks.length - 1}
                        onClick={() => moveFallback(idx, 1)}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Codicon name="arrow-down" size="0.75rem" />
                      </Button>
                      <Button
                        aria-label={`Remove fallback ${idx + 1}`}
                        onClick={() => removeFallback(idx)}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Codicon name="trash" size="0.75rem" />
                      </Button>
                    </div>
                  </div>

                  {!simpleMode || fb.base_url ? (
                    <div className="flex flex-wrap items-center gap-2 pl-8">
                      <span className="fmm-signal">Base URL</span>
                      <Input
                        className="fmm-mono h-7 flex-1 text-xs"
                        onChange={e => updateFallbackAt(idx, editWire('fallback', fb, { base_url: e.target.value }))}
                        placeholder="Optional custom endpoint URL (leave blank for provider default)"
                        value={fb.base_url || ''}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Section 3: Provider Endpoint Stubs (Advanced mode or when opted in) */}
      {!simpleMode || pack.scope.providers ? (
        <div className="fmm-section">
          <div className="fmm-section-head">
            <div className="flex items-center gap-2">
              <PanelSectionLabel>Custom Provider Stubs</PanelSectionLabel>
              <Badge size="xs" variant="muted">
                {providerEntries.length}
              </Badge>
              <Badge size="xs" variant={pack.scope.providers ? 'default' : 'muted'}>
                {pack.scope.providers ? 'Included in push' : 'Opt-in · Off'}
              </Badge>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <span>Include in push</span>
              <Switch
                aria-label="Include custom provider stubs in fleet push"
                checked={pack.scope.providers}
                onCheckedChange={() => onTogglePlane('providers')}
              />
            </label>
          </div>

          <div className="fmm-flat-group">
            {providerEntries.length === 0 ? (
              <div className="fmm-flat-row">
                <div className="text-xs text-muted-foreground">
                  No custom provider endpoint stubs configured. Secrets and raw API keys are never stored or synced — only endpoint URLs, API mode, and env var names.
                </div>
              </div>
            ) : (
              providerEntries.map(({ slug, stub, url, mode }) => (
                <div className="fmm-flat-row" key={slug}>
                  <div className="w-full space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="fmm-mono text-xs font-medium">{slug}</span>
                        {stub.key_env ? (
                          <Badge size="xs" variant="outline">
                            env: {stub.key_env}
                          </Badge>
                        ) : null}
                      </div>
                      <Button
                        aria-label={`Remove provider stub ${slug}`}
                        onClick={() => removeProviderStub(slug)}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Codicon name="trash" size="0.75rem" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <Input
                        className="fmm-mono h-7 text-xs"
                        onChange={e => updateProviderStub(slug, 'base_url', e.target.value)}
                        placeholder="Base URL (e.g. https://.../v1)"
                        value={url}
                      />
                      <Input
                        className="fmm-mono h-7 text-xs"
                        onChange={e => updateProviderStub(slug, 'key_env', e.target.value)}
                        placeholder="API key env var (e.g. MY_API_KEY)"
                        value={stub.key_env || ''}
                      />
                      <Select
                        onValueChange={v => updateProviderStub(slug, 'api_mode', v === '__default__' ? '' : v)}
                        value={mode}
                      >
                        <SelectTrigger className="h-7 text-xs" size="sm">
                          <SelectValue placeholder="API mode" />
                        </SelectTrigger>
                        <SelectContent>
                          {!API_MODE_OPTIONS.some(opt => opt.value === mode) && (
                            <SelectItem disabled={mode === '__invalid__'} value={mode}>
                              {mode === '__invalid__' ? 'Invalid API mode' : mode}
                            </SelectItem>
                          )}
                          {API_MODE_OPTIONS.map(opt => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              ))
            )}

            <div className="fmm-flat-row">
              <div className="flex w-full items-center gap-2">
                <Input
                  className="fmm-mono h-7 flex-1 text-xs"
                  onChange={e => setNewProviderSlug(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addProviderStub()
                    }
                  }}
                  placeholder="New provider slug (e.g. custom-vllm)"
                  value={newProviderSlug}
                />
                <Button
                  disabled={!newProviderSlug.trim()}
                  onClick={addProviderStub}
                  size="xs"
                  type="button"
                  variant="outline"
                >
                  <Codicon name="add" size="0.75rem" />
                  <span>Add Provider</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
