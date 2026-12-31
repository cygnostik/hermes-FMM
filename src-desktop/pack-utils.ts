import {
  bindRoute, editWire, endpointIdentity, explicitRoute, hasForeignWire, isWireAlias, providerStubWire,
  resetRoute, safeStubMode, type RouteKind
} from './model-route'
import type {
  AuxSlotConfig,
  AuxiliaryConfig,
  DelegationConfig,
  DiffItem,
  MergeMode,
  MoaConfig,
  MoaPreset,
  ModelMapPreset,
  ModelMapRouteOption,
  ModelMatrixPack,
  PackMergeMode,
  PackScope,
  PackSummary,
  PlaneKey,
  ReasoningEffortValue,
  StructuralDiff,
  ValidationIssue
} from './types'

export const AUX_CATEGORIES: ReadonlyArray<{
  id: string
  label: string
  slots: readonly string[]
}> = [
  {
    id: 'core',
    label: 'Core Turn Operations',
    slots: ['vision', 'compression', 'approval', 'title_generation', 'background_review']
  },
  {
    id: 'code',
    label: 'Code & Quality',
    slots: ['review', 'curator', 'mcp']
  },
  {
    id: 'agents',
    label: 'Multi-Agent & Kanban',
    slots: ['triage_specifier', 'kanban_decomposer', 'profile_describer', 'goal_judge', 'group_router']
  },
  {
    id: 'voice',
    label: 'Voice & Monitoring',
    slots: ['voice_chat', 'tts_audio_tags', 'memory_query_rewrite', 'monitor', 'moa_reference', 'moa_aggregator']
  }
]

export const BUILTIN_AUX_SLOTS: readonly string[] = AUX_CATEGORIES.flatMap(c => c.slots)
export const AUX_GLOBAL_KEYS = new Set(['transient_retries', 'free_only', 'openrouter_model', 'stream_only_base_urls'])
export const RETIRED_AUX_SLOTS = new Set(['web_extract', 'session_search', 'skills_hub'])
const AUX_TIMEOUT_DEFAULTS: Partial<Record<string, number>> = {
  approval: 30,
  curator: 600,
  goal_judge: 60,
  group_router: 20,
  kanban_decomposer: 180,
  mcp: 30,
  memory_query_rewrite: 8,
  moa_aggregator: 900,
  moa_reference: 900,
  monitor: 60,
  profile_describer: 60,
  title_generation: 30,
  tts_audio_tags: 30
}

export const AUX_SLOT_LABELS: Record<string, { label: string; description: string }> = {
  vision: { label: 'Vision', description: 'Image and screenshot analysis fallback model' },
  compression: { label: 'Context Compression', description: 'Summarizes long conversations before context limit' },
  approval: { label: 'Command Approval', description: 'Assesses shell/tool risk when smart approval is active' },
  title_generation: { label: 'Title Generation', description: 'Generates concise session titles after first turns' },
  background_review: { label: 'Background Review', description: 'Async post-turn quality & memory review' },
  review: { label: 'Code / Output Review', description: 'Async reviewer subagent model and API mode' },
  curator: { label: 'Skill Curator', description: 'Extracts and refines reusable skills from transcripts' },
  mcp: { label: 'MCP Tool Helper', description: 'Auxiliary model for MCP schema/output processing' },
  triage_specifier: { label: 'Triage Specifier', description: 'Structures incoming issues and task specs' },
  kanban_decomposer: { label: 'Kanban Decomposer', description: 'Breaks board tasks into actionable subtasks' },
  profile_describer: { label: 'Profile Describer', description: 'Summarizes agent capabilities for routing' },
  goal_judge: { label: 'Goal Judge', description: 'Evaluates task completion criteria' },
  group_router: { label: 'Group Router', description: 'Routes multi-agent group chat turns' },
  voice_chat: { label: 'Voice Chat', description: 'Low-latency conversational voice turn model' },
  tts_audio_tags: { label: 'TTS Audio Tags', description: 'Adds expressive speech tags for TTS synthesis' },
  memory_query_rewrite: { label: 'Memory Query Rewrite', description: 'Expands memory search queries' },
  monitor: { label: 'Session Monitor', description: 'Checks background loop health and stall states' },
  moa_reference: { label: 'MoA Reference Default', description: 'Fallback reference timeout & base settings for MoA' },
  moa_aggregator: { label: 'MoA Aggregator Default', description: 'Fallback aggregator base settings for MoA' }
}

export const SIDE_JOB_SLOTS: readonly string[] = [
  'title_generation',
  'approval',
  'memory_query_rewrite',
  'group_router',
  'monitor'
]

export const EFFORT_LADDER: readonly ReasoningEffortValue[] = [
  '',
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra'
]

const SECRET_KEYS = new Set([
  'api_key',
  'token',
  'bearer_token',
  'secret',
  'secret_key',
  'password',
  'client_secret',
  'private_key',
  'access_token',
  'refresh_token',
  'auth_token',
  'agent_key',
  'authorization',
  'credentials',
  'cookie',
  'bearer',
  'passwd',
  'jwt'
].map(key => key.replaceAll('_', '')))

const ALLOWED_PROVIDER_STUB_KEYS = new Set([
  'api',
  'url',
  'base_url',
  'api_mode',
  'transport',
  'models',
  'discover_models',
  'key_env',
  'headers',
  'tls',
  'verify_ssl'
])

const ENV_VAR_TEMPLATE_RE = /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/
const PACK_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/
const ROUTE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
const SLOT_KEY_RE = /^[a-zA-Z0-9_]+$/

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

// Detached inspection rows with native catalog metadata also enter through
// the single-argument API. Only recognize them at the boundary, never while
// walking nested objects. An isolated `api` value alone is always private.
function catalogStub(row: unknown): boolean {
  return isPlainObject(row) && !('model' in row || 'default' in row || 'provider' in row) &&
    (Array.isArray(row.models) || isPlainObject(row.models) || typeof row.discover_models === 'boolean')
}

// For a detached plane or providers.<slug> diff row without catalog metadata,
// pass 'providers' or 'stub' explicitly. Never classify a URL by its contents.
export function stripSecrets<T>(input: T, context?: 'providers' | 'stub'): T {
  if (!context && isPlainObject(input)) {
    if (catalogStub(input)) context = 'stub'
    else if (Object.entries(input).every(([key, value]) =>
      !Object.hasOwn(defaultScope(), key) && !SECRET_KEYS.has(key.toLowerCase().replace(/[^a-z0-9]/g, '')) &&
      !isWireAlias(key) && catalogStub(value))) context = 'providers'
  }
  return scrub(input, context)
}

function scrub<T>(input: T, context?: 'providers' | 'stub'): T {
  if (Array.isArray(input)) {
    return input.map(item => scrub(item)) as unknown as T
  }
  if (!isPlainObject(input)) {
    return input
  }
  if (context === 'providers') {
    return Object.fromEntries(Object.entries(input).map(([slug, stub]) => [slug, scrub(stub, 'stub')])) as T
  }
  const out: Record<string, unknown> = {}
  const route = context === 'stub' || 'provider' in input || 'model' in input || 'default' in input ||
    'api' in input || 'base_url' in input || 'api_mode' in input
  for (const [k, v] of Object.entries(input)) {
    const field = k.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (field === 'keyenv' || field === 'apikeyenv') {
      // A mask is neither an environment name nor a request to clear one.
      if (typeof v === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) out[k] = v
      continue
    }
    if (context === 'stub' && (k === 'api' || k === 'url' || k === 'base_url')) {
      out[k] = v === '' || endpointIdentity(v) ? v : '[redacted endpoint]'
      continue
    }
    if (context === 'stub' && (k === 'api_mode' || k === 'transport')) {
      out[k] = v === '' || safeStubMode(v) ? v : '[redacted transport]'
      continue
    }
    if ((field === 'transport' || field === 'api') && v != null && v !== '') {
      // Retain a non-portable marker for validation and explicit repair only.
      out[k] = '[redacted transport]'
      continue
    }
    if ((k === 'base_url' || isWireAlias(k)) && v != null && v !== '' && !endpointIdentity(v)) {
      out[k] = '[redacted endpoint]'
      continue
    }
    const authHeader = /(?:auth|authorization|key|bearer|token|credential)headers?$/.test(field)
    if (SECRET_KEYS.has(field) || authHeader || /^(auth|oauth|passphrase)$/.test(field) ||
        (route && /^key$|(?:apikey|accesskey|token|password|secret|credential|authorization|auth)$/.test(field))) {
      if (typeof v === 'string' && ENV_VAR_TEMPLATE_RE.test(v.trim())) {
        out[k] = v.trim()
      } else {
        out[k] = ''
      }
      continue
    }
    if (/headers?$/.test(field)) {
      const cleanHeaders: Record<string, unknown> = {}
      for (const [hk, hv] of Object.entries(isPlainObject(v) ? v : {})) {
        if (/auth|key|token|secret|cookie|bearer|credential|password/i.test(hk)) {
          cleanHeaders[hk] = typeof hv === 'string' && ENV_VAR_TEMPLATE_RE.test(hv.trim()) ? hv.trim() : ''
        } else {
          cleanHeaders[hk] = scrub(hv)
        }
      }
      out[k] = cleanHeaders
      continue
    }
    out[k] = scrub(v, k === 'providers' && isPlainObject(v) ? 'providers' : undefined)
  }
  return out as T
}

export function allowedEffortsForModel(provider: string, model: string): readonly ReasoningEffortValue[] {
  const p = provider.trim().toLowerCase()
  const m = model.trim().toLowerCase()
  const bareModel = m.includes('/') ? m.slice(m.lastIndexOf('/') + 1) : m

  if (
    p === 'google-ai-ultra' ||
    p === 'gemini' ||
    p === 'vertex' ||
    m.startsWith('google/gemini-4') ||
    bareModel.startsWith('gemini-4')
  ) {
    if (bareModel.startsWith('gemini-4-hydrogen') || bareModel.startsWith('gemini-4-neon')) {
      return ['', 'low', 'medium', 'high', 'xhigh']
    }
    if (bareModel.startsWith('gemini-4-carbon') || bareModel.startsWith('gemini-4-argon')) {
      return ['', 'low', 'medium', 'high']
    }
    if (bareModel.startsWith('gemini-4')) {
      return ['', 'low', 'medium', 'high']
    }
  }

  if (p === 'openai-codex' || bareModel.startsWith('gpt-')) {
    if (bareModel.startsWith('gpt-6-astra') || bareModel.startsWith('gpt-6.2-') || bareModel.startsWith('gpt-6.1-sol')) {
      return ['', 'low', 'medium', 'high', 'xhigh', 'max']
    }
    if (
      bareModel.startsWith('gpt-5.6') ||
      bareModel.startsWith('gpt-6-sol') ||
      bareModel.startsWith('gpt-6-luna') ||
      bareModel.startsWith('gpt-daybreak-blue')
    ) {
      return ['', 'none', 'low', 'medium', 'high', 'xhigh', 'max']
    }
    if (p === 'openai-codex') {
      return ['', 'none', 'low', 'medium', 'high', 'xhigh']
    }
  }

  return EFFORT_LADDER
}

export function clampThinkingEffort(provider: string, model: string, effort: unknown): ReasoningEffortValue {
  const raw = effort === false ? 'none' : typeof effort === 'string' ? effort.trim().toLowerCase() : ''
  if (!raw) return ''
  const allowed = allowedEffortsForModel(provider, model)
  if ((allowed as readonly string[]).includes(raw)) {
    return raw as ReasoningEffortValue
  }
  const ladderIdx = EFFORT_LADDER.indexOf(raw as ReasoningEffortValue)
  const nonEmptyAllowed = allowed.filter(x => x !== '')
  if (nonEmptyAllowed.length === 0) return ''
  // When clamping an enabled thinking level (e.g. 'minimal'), prefer enabled levels over turning thinking off ('none')
  const enabledAllowed = raw !== 'none' ? nonEmptyAllowed.filter(x => x !== 'none') : nonEmptyAllowed
  const pool = enabledAllowed.length > 0 ? enabledAllowed : nonEmptyAllowed
  if (ladderIdx < 0) return pool[0]
  // Find nearest allowed level
  let best = pool[0]
  let bestDist = Infinity
  for (const candidate of pool) {
    const dist = Math.abs(EFFORT_LADDER.indexOf(candidate) - ladderIdx)
    if (dist < bestDist) {
      bestDist = dist
      best = candidate
    }
  }
  return best
}

export function validateThinkingEffort(
  provider: string,
  model: string,
  effort: unknown,
  path: string
): ValidationIssue[] {
  if (effort === undefined || effort === null || effort === '' || effort === false) {
    return []
  }
  const raw = String(effort).trim().toLowerCase()
  if (!(EFFORT_LADDER as readonly string[]).includes(raw)) {
    return [
      {
        severity: 'error',
        path,
        code: 'invalid_reasoning_effort',
        message: `Unsupported reasoning_effort "${raw}".`
      }
    ]
  }
  const allowed = allowedEffortsForModel(provider, model)
  if (!(allowed as readonly string[]).includes(raw)) {
    const suggested = clampThinkingEffort(provider, model, raw)
    return [
      {
        severity: 'warning',
        path,
        code: 'thinking_bounds',
        message: `Model "${model || provider}" clamps reasoning_effort="${raw}" to "${suggested}" at request time (allowed: ${allowed
          .filter(Boolean)
          .join(', ')}).`,
        suggested_effort: suggested
      }
    ]
  }
  return []
}

export function defaultScope(): PackScope {
  return {
    auxiliary: true,
    delegation: true,
    moa: true,
    model: false,
    fallback_providers: false,
    providers: false
  }
}

export function defaultMergeMode(): PackMergeMode {
  return {
    auxiliary: 'patch',
    delegation: 'replace',
    moa: 'replace',
    model: 'patch',
    fallback_providers: 'replace',
    providers: 'patch'
  }
}

export function defaultAuxSlot(slotKey: string): AuxSlotConfig {
  if (slotKey === 'review') {
    return { provider: 'auto', model: '', base_url: '', api_key: '', api_mode: '' }
  }
  const base: AuxSlotConfig = {
    provider: 'auto',
    model: '',
    base_url: '',
    api_key: '',
    timeout: AUX_TIMEOUT_DEFAULTS[slotKey] ?? 120,
    extra_body: {}
  }
  if (slotKey === 'vision') base.download_timeout = 30
  if (slotKey === 'compression') base.no_progress_timeout = null
  if (slotKey === 'title_generation') {
    base.enabled = true
    base.model_upgrade_enabled = true
    base.prefer_fast_model = false
    base.language = ''
  }
  if (slotKey === 'background_review') {
    base.enabled = true
  }
  if (slotKey !== 'memory_query_rewrite' && slotKey !== 'moa_reference' && slotKey !== 'moa_aggregator') {
    base.reasoning_effort = ''
  }
  return base
}

export function resetAuxSlotToAuto(slotKey: string, current: AuxSlotConfig): AuxSlotConfig {
  const next = resetRoute('auxiliary', current)
  if (slotKey === 'moa_reference' || slotKey === 'moa_aggregator') {
    delete next.reasoning_effort
  }
  return next
}

function normalizeSingleAuxSlot(slotKey: string, rawSlot: Record<string, unknown>, includeDefaults: boolean): AuxSlotConfig {
  const base = includeDefaults ? defaultAuxSlot(slotKey) : {}
  const merged: AuxSlotConfig = { ...base, ...stripSecrets(rawSlot) } as AuxSlotConfig
  if ('provider' in merged) {
    const provider = typeof merged.provider === 'string' ? merged.provider.trim() : ''
    merged.provider = !provider || provider.toLowerCase() === 'auto' ? 'auto' : provider
  }
  for (const key of ['model', 'base_url'] as const) {
    if (key in merged) {
      const value = merged[key]
      merged[key] = typeof value === 'string' ? value.trim() : ''
    }
  }
  if (merged.reasoning_effort === false) {
    merged.reasoning_effort = 'none'
  }
  if (slotKey === 'moa_reference' || slotKey === 'moa_aggregator') {
    delete merged.reasoning_effort
  }
  return merged
}

export function normalizeAuxiliary(
  raw: unknown,
  opts?: { includeBuiltinDefaults?: boolean }
): AuxiliaryConfig {
  const includeDefaults = Boolean(opts?.includeBuiltinDefaults)
  const src = isPlainObject(raw) ? stripSecrets(raw) : {}
  const out: AuxiliaryConfig = {}

  if (includeDefaults || 'transient_retries' in src) {
    const retriesRaw = src.transient_retries
    const retries =
      typeof retriesRaw === 'number' && Number.isFinite(retriesRaw)
        ? Math.max(0, Math.min(6, Math.trunc(retriesRaw)))
        : 2
    if (includeDefaults || retries !== 2 || 'transient_retries' in src) {
      out.transient_retries = retries
    }
  }
  if (includeDefaults || 'free_only' in src) {
    out.free_only = Boolean(src.free_only ?? false)
  }
  if (includeDefaults || 'openrouter_model' in src) {
    out.openrouter_model = typeof src.openrouter_model === 'string' ? src.openrouter_model.trim() : ''
  }
  if (includeDefaults || 'stream_only_base_urls' in src) {
    out.stream_only_base_urls = Array.isArray(src.stream_only_base_urls)
      ? src.stream_only_base_urls.flatMap(x => (typeof x === 'string' && x.trim() ? [x.trim()] : []))
      : []
  }

  if (includeDefaults) {
    for (const slot of BUILTIN_AUX_SLOTS) {
      const rawSlot = isPlainObject(src[slot]) ? src[slot] : {}
      out[slot] = normalizeSingleAuxSlot(slot, rawSlot, true)
    }
  } else {
    for (const slot of BUILTIN_AUX_SLOTS) {
      if (isPlainObject(src[slot])) {
        out[slot] = normalizeSingleAuxSlot(slot, src[slot] as Record<string, unknown>, false)
      }
    }
  }

  for (const [key, val] of Object.entries(src)) {
    if (AUX_GLOBAL_KEYS.has(key) || RETIRED_AUX_SLOTS.has(key) || BUILTIN_AUX_SLOTS.includes(key)) {
      continue
    }
    if (SLOT_KEY_RE.test(key) && isPlainObject(val)) {
      out[key] = normalizeSingleAuxSlot(key, val, false)
    }
  }

  return out
}

export function getAuxPluginSlots(aux: AuxiliaryConfig): string[] {
  return Object.keys(aux).filter(
    k => !AUX_GLOBAL_KEYS.has(k) && !RETIRED_AUX_SLOTS.has(k) && !BUILTIN_AUX_SLOTS.includes(k) && isPlainObject(aux[k])
  )
}

// Keep endpoint overrides for routes whose normalizers otherwise project only
// the model and effort. Do not start copying credential or header fields.
function routeOverrides(raw: object) {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') continue
    if (key === 'base_url' || key === 'api_mode' || isWireAlias(key)) out[key] = value.trim()
  }
  return out
}

function normalizeModelMapOption(raw: unknown): ModelMapRouteOption | null {
  if (!isPlainObject(raw)) return null
  const opt = deepClone(stripSecrets(raw)) as Record<string, unknown>
  const name = typeof opt.name === 'string' ? opt.name.trim() : ''
  const model = typeof opt.model === 'string' ? opt.model.trim() : ''
  const provider = typeof opt.provider === 'string' ? opt.provider.trim() : ''
  const daybreak = opt.daybreak === true
  const normalized: ModelMapRouteOption = {
    ...opt,
    name,
    description: typeof opt.description === 'string' ? opt.description : '',
    provider,
    model,
    base_url: typeof opt.base_url === 'string' ? opt.base_url : '',
    api_mode: (typeof opt.api_mode === 'string' ? opt.api_mode : '') as ModelMapRouteOption['api_mode'],
    reasoning_effort: (opt.reasoning_effort === false
      ? 'none'
      : typeof opt.reasoning_effort === 'string'
        ? opt.reasoning_effort
        : '') as ReasoningEffortValue,
    service_tier: (typeof opt.service_tier === 'string' ? opt.service_tier : '') as ModelMapRouteOption['service_tier'],
    daybreak
  }
  if (Array.isArray(opt.fallback_providers)) {
    normalized.fallback_providers = opt.fallback_providers
      .filter(isPlainObject)
      .map(fb => ({
        ...routeOverrides(fb),
        provider: typeof fb.provider === 'string' ? fb.provider : '',
        model: typeof fb.model === 'string' ? fb.model : '',
        base_url: typeof fb.base_url === 'string' ? fb.base_url : '',
        reasoning_effort: (typeof fb.reasoning_effort === 'string' ? fb.reasoning_effort : '') as ReasoningEffortValue
      }))
  }
  return normalized
}

export function normalizeDelegation(raw: unknown): DelegationConfig {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {}
  const rawBackends = isPlainObject(src.backends) ? src.backends : {}
  const rawModelMap = isPlainObject(rawBackends.model_map) ? rawBackends.model_map : {}
  const rawProfileRoutes = isPlainObject(rawBackends.profile_routes) ? rawBackends.profile_routes : {}

  const options: ModelMapRouteOption[] = Array.isArray(rawModelMap.options)
    ? rawModelMap.options.map(normalizeModelMapOption).filter((x): x is ModelMapRouteOption => x !== null)
    : []

  const presets: ModelMapPreset[] = []
  if (Array.isArray(rawModelMap.presets)) {
    for (const p of rawModelMap.presets) {
      if (!isPlainObject(p)) continue
      const pName = typeof p.name === 'string' ? p.name.trim() : ''
      if (!pName) continue
      const pOptions = Array.isArray(p.options)
        ? p.options.map(normalizeModelMapOption).filter((x): x is ModelMapRouteOption => x !== null)
        : []
      presets.push({
        name: pName,
        default: typeof p.default === 'string' ? p.default : '',
        options: pOptions
      })
    }
  } else if (isPlainObject(rawModelMap.presets)) {
    // Gracefully coerce legacy dict shapes into list-shaped presets
    for (const [pName, pVal] of Object.entries(rawModelMap.presets)) {
      if (!isPlainObject(pVal)) continue
      const pOptions = Array.isArray(pVal.options)
        ? pVal.options.map(normalizeModelMapOption).filter((x): x is ModelMapRouteOption => x !== null)
        : []
      presets.push({
        name: pName,
        default: typeof pVal.default === 'string' ? pVal.default : '',
        options: pOptions
      })
    }
  }

  const profiles = Array.isArray(rawProfileRoutes.profiles)
    ? rawProfileRoutes.profiles
        .filter(isPlainObject)
        .map(pr => ({
          name: typeof pr.name === 'string' ? pr.name.trim() : '',
          description: typeof pr.description === 'string' ? pr.description : ''
        }))
        .filter(pr => pr.name !== '')
    : []

  const out: DelegationConfig = {
    ...routeOverrides(src),
    backend: typeof src.backend === 'string' && src.backend.trim() ? src.backend.trim() : 'default',
    max_concurrent_children: typeof src.max_concurrent_children === 'number' ? src.max_concurrent_children : undefined,
    max_iterations: typeof src.max_iterations === 'number' ? src.max_iterations : undefined,
    max_spawn_depth: typeof src.max_spawn_depth === 'number' ? src.max_spawn_depth : undefined,
    child_timeout_seconds: typeof src.child_timeout_seconds === 'number' ? src.child_timeout_seconds : undefined,
    max_summary_chars: typeof src.max_summary_chars === 'number' ? src.max_summary_chars : undefined,
    inherit_mcp_toolsets: typeof src.inherit_mcp_toolsets === 'boolean' ? src.inherit_mcp_toolsets : undefined,
    backends: {
      ...deepClone(rawBackends),
      model_map: {
        default: typeof rawModelMap.default === 'string' ? rawModelMap.default : '',
        active_preset: typeof rawModelMap.active_preset === 'string' ? rawModelMap.active_preset : '',
        options,
        presets
      },
      profile_routes: {
        default: typeof rawProfileRoutes.default === 'string' ? rawProfileRoutes.default : '',
        profiles
      }
    }
  }
  // A missing selection is not Auto. In particular, editing a named route or
  // an effort must not generate a reset for the destination's default route.
  if ('provider' in src) {
    const provider = typeof src.provider === 'string' ? src.provider.trim() : ''
    out.provider = provider.toLowerCase() === 'auto' ? '' : provider
  }
  if ('model' in src) out.model = typeof src.model === 'string' ? src.model.trim() : ''
  if ('reasoning_effort' in src) {
    out.reasoning_effort = (src.reasoning_effort === false ? 'none' :
      typeof src.reasoning_effort === 'string' ? src.reasoning_effort : '') as ReasoningEffortValue
  }
  if ('fallback_providers' in src) {
    out.fallback_providers = Array.isArray(src.fallback_providers) ? src.fallback_providers : null
  }
  return out
}

export function normalizeMoaFanout(raw: unknown): string {
  if (typeof raw === 'string') {
    const v = raw.trim()
    if (v === 'user_turn' || v === 'per_iteration') return v
    const m = /^every_n:(\d+)$/.exec(v)
    if (m) {
      const n = Number(m[1])
      if (n <= 1) return 'per_iteration'
      return `every_n:${n}`
    }
    return 'user_turn'
  }
  if (isPlainObject(raw)) {
    const mode = typeof raw.mode === 'string' ? raw.mode.trim() : 'user_turn'
    if (mode === 'per_iteration') return 'per_iteration'
    if (mode === 'every_n') {
      const n = typeof raw.n === 'number' ? Math.trunc(raw.n) : 2
      return n <= 1 ? 'per_iteration' : `every_n:${n}`
    }
  }
  return 'user_turn'
}

export function defaultMoaPreset(): MoaPreset {
  return {
    enabled: true,
    reference_models: [{ provider: '', model: '', reasoning_effort: '', enabled: true }],
    aggregator: { provider: '', model: '', reasoning_effort: '' },
    reference_temperature: null,
    aggregator_temperature: null,
    reference_timeout: null,
    degraded_reference_policy: 'loud',
    fanout: 'user_turn'
  }
}

function hasFlatMoa(src: Record<string, unknown>): boolean {
  return (Array.isArray(src.reference_models) && src.reference_models.length > 0) ||
    (isPlainObject(src.aggregator) && Object.keys(src.aggregator).length > 0)
}

export function normalizeMoa(raw: unknown): MoaConfig {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {}
  const presets: Record<string, MoaPreset> = {}
  if (isPlainObject(src.presets)) {
    for (const [k, v] of Object.entries(src.presets)) {
      if (!isPlainObject(v)) continue
      const refs = Array.isArray(v.reference_models)
        ? v.reference_models.filter(isPlainObject).map(r => ({
            ...routeOverrides(r),
            provider: typeof r.provider === 'string' ? r.provider.trim() : '',
            model: typeof r.model === 'string' ? r.model.trim() : '',
            reasoning_effort: (r.reasoning_effort === false
              ? 'none'
              : typeof r.reasoning_effort === 'string'
                ? r.reasoning_effort
                : '') as ReasoningEffortValue,
            enabled: r.enabled !== false
          }))
        : []
      const rawAgg = isPlainObject(v.aggregator) ? v.aggregator : {}
      const extraPresetKeys: Record<string, unknown> = {}
      for (const [ek, ev] of Object.entries(v)) {
        if (
          ek !== 'enabled' &&
          ek !== 'reference_models' &&
          ek !== 'aggregator' &&
          ek !== 'reference_temperature' &&
          ek !== 'aggregator_temperature' &&
          ek !== 'reference_timeout' &&
          ek !== 'degraded_reference_policy' &&
          ek !== 'fanout'
        ) {
          extraPresetKeys[ek] = stripSecrets(ev)
        }
      }
      presets[k] = {
        ...extraPresetKeys,
        enabled: v.enabled !== false,
        reference_models: refs,
        aggregator: {
          ...routeOverrides(rawAgg),
          provider: typeof rawAgg.provider === 'string' ? rawAgg.provider.trim() : '',
          model: typeof rawAgg.model === 'string' ? rawAgg.model.trim() : '',
          reasoning_effort: (rawAgg.reasoning_effort === false
            ? 'none'
            : typeof rawAgg.reasoning_effort === 'string'
              ? rawAgg.reasoning_effort
              : '') as ReasoningEffortValue
        },
        reference_temperature:
          typeof v.reference_temperature === 'number' && Number.isFinite(v.reference_temperature)
            ? v.reference_temperature
            : null,
        aggregator_temperature:
          typeof v.aggregator_temperature === 'number' && Number.isFinite(v.aggregator_temperature)
            ? v.aggregator_temperature
            : null,
        reference_timeout:
          typeof v.reference_timeout === 'number' && Number.isFinite(v.reference_timeout) && v.reference_timeout > 0
            ? v.reference_timeout
            : null,
        degraded_reference_policy: v.degraded_reference_policy === 'silent' ? 'silent' : 'loud',
        fanout: normalizeMoaFanout(v.fanout)
      }
    }
  }

  if (!Object.keys(presets).length && hasFlatMoa(src)) {
    // Legacy flattened presets must not acquire suggested editor routes.
    const refs = Array.isArray(src.reference_models)
      ? src.reference_models.filter(isPlainObject).map(r => ({
          ...routeOverrides(r),
          provider: typeof r.provider === 'string' ? r.provider.trim() : '',
          model: typeof r.model === 'string' ? r.model.trim() : '',
          reasoning_effort: (r.reasoning_effort === false ? 'none' : typeof r.reasoning_effort === 'string' ? r.reasoning_effort : '') as ReasoningEffortValue,
          enabled: r.enabled !== false
        }))
      : []
    const rawAgg = isPlainObject(src.aggregator) ? src.aggregator : {}
    presets.default = {
      enabled: src.enabled !== false,
      reference_models: refs,
      aggregator: {
        ...routeOverrides(rawAgg),
        provider: typeof rawAgg.provider === 'string' ? rawAgg.provider.trim() : '',
        model: typeof rawAgg.model === 'string' ? rawAgg.model.trim() : '',
        reasoning_effort: (rawAgg.reasoning_effort === false ? 'none' : typeof rawAgg.reasoning_effort === 'string' ? rawAgg.reasoning_effort : '') as ReasoningEffortValue
      },
      reference_temperature:
        typeof src.reference_temperature === 'number' ? src.reference_temperature : null,
      aggregator_temperature:
        typeof src.aggregator_temperature === 'number' ? src.aggregator_temperature : null,
      reference_timeout: typeof src.reference_timeout === 'number' ? src.reference_timeout : null,
      degraded_reference_policy: src.degraded_reference_policy === 'silent' ? 'silent' : 'loud',
      fanout: normalizeMoaFanout(src.fanout)
    }
  }

  const presetNames = Object.keys(presets)
  const defaultPreset =
    typeof src.default_preset === 'string' && presetNames.includes(src.default_preset)
      ? src.default_preset
      : presetNames[0] ?? ''
  const activePreset =
    typeof src.active_preset === 'string' && presetNames.includes(src.active_preset) ? src.active_preset : ''

  let privacyFilter: '' | 'display' | 'full' = ''
  if (src.privacy_filter === true || src.privacy_filter === 'full') privacyFilter = 'full'
  else if (src.privacy_filter === 'display') privacyFilter = 'display'

  return {
    default_preset: defaultPreset,
    active_preset: activePreset,
    privacy_filter: privacyFilter,
    ...(typeof src.save_traces === 'boolean' ? { save_traces: src.save_traces } : {}),
    ...(typeof src.trace_dir === 'string' ? { trace_dir: src.trace_dir } : {}),
    presets
  }
}

export function sanitizeProviderStubs(raw: unknown): ModelMatrixPack['providers'] {
  if (!isPlainObject(raw)) return {}
  const out: NonNullable<ModelMatrixPack['providers']> = {}
  for (const [slug, val] of Object.entries(raw)) {
    if (!isPlainObject(val)) continue
    const stub = Object.fromEntries(Object.entries(val).filter(([k]) => ALLOWED_PROVIDER_STUB_KEYS.has(k)))
    // Do not let projection erase an unsupported wire alias and silently pick
    // a different destination. Keep the stub repairable but block its use.
    if (!providerStubWire(slug, val) && providerStubWire(slug, stub)) stub.base_url = '[redacted endpoint]'
    out[slug] = stripSecrets(stub, 'stub')
  }
  return out
}

// A quoted "false" is truthy in JavaScript and Python. Refuse ambiguous
// selections and merge modes before either runtime can silently change intent.
function packOptionIssues(scope: unknown, mode: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const invalid = (path: string, reason: string) => {
    issues.push({ severity: 'error', path, code: 'invalid_pack_option', message: `${path} ${reason}` })
  }
  if (scope !== undefined && !isPlainObject(scope)) invalid('scope', 'must be a mapping.')
  if (mode !== undefined && !isPlainObject(mode)) invalid('merge_mode', 'must be a mapping.')
  for (const key of Object.keys(defaultScope())) {
    if (isPlainObject(scope) && Object.hasOwn(scope, key) && typeof scope[key] !== 'boolean') {
      invalid(`scope.${key}`, 'must be a boolean.')
    }
    if (isPlainObject(mode) && Object.hasOwn(mode, key)) {
      const value = mode[key]
      if (typeof value !== 'string' || !['patch', 'replace'].includes(value.trim().toLowerCase())) {
        invalid(`merge_mode.${key}`, 'must be patch or replace.')
      }
    }
  }
  return issues
}

// Inspect selected collections before the editor normalizers can filter rows,
// supply a default preset, or turn a malformed replacement into an empty one.
// Preview and push can also receive raw packs, after per-target scope skips.
function routeCollectionIssues(
  src: Partial<Record<PlaneKey, unknown>>, scope: PackScope, mode: Partial<PackMergeMode> = {}
): ValidationIssue[] {
  type Row = Record<string, unknown>
  const issues: ValidationIssue[] = []
  const invalid = (path: string, reason: string, code = 'invalid_route_collection') => {
    issues.push({ severity: 'error', path, code, message: `${path} ${reason}` })
  }
  const mapping = (value: unknown, path: string): Row => {
    if (isPlainObject(value)) return value
    invalid(path, 'must be a mapping.')
    return {}
  }
  const rows = (value: unknown, path: string, visit?: (row: Row, path: string) => void) => {
    if (!Array.isArray(value)) {
      if (path === 'fallback_providers') {
        invalid(path, 'must be a list. Use [] to clear it in Replace mode.', 'invalid_fallback_providers')
      } else invalid(path, 'must be a list.')
      return
    }
    for (const [i, row] of value.entries()) {
      if (!isPlainObject(row)) {
        invalid(`${path}[${i}]`, 'must be a mapping.', path === 'fallback_providers' ? 'invalid_fallback_entry' : undefined)
      } else visit?.(row, `${path}[${i}]`)
    }
  }
  const chains = (route: Row, path: string) => {
    for (const key of ['fallback_chain', 'fallback_providers']) {
      if (route[key] != null) rows(route[key], `${path}.${key}`)
    }
  }
  const named = (row: Row, path: string) => {
    if (typeof row.name !== 'string' || !row.name.trim()) invalid(`${path}.name`, 'is required.')
  }

  // An omitted patch is a no-op. Replace (the default) requires explicit intent.
  if (scope.model && src.model !== undefined) mapping(src.model, 'model')
  if (scope.fallback_providers && (mode.fallback_providers !== 'patch' || Object.hasOwn(src, 'fallback_providers'))) {
    rows(src.fallback_providers, 'fallback_providers', chains)
  }
  if (scope.providers && (src.providers !== undefined || mode.providers === 'replace')) {
    for (const [slug, stub] of Object.entries(mapping(src.providers, 'providers'))) mapping(stub, `providers.${slug}`)
  }
  if (scope.auxiliary && src.auxiliary !== undefined) {
    const aux = mapping(src.auxiliary, 'auxiliary')
    const urls = aux.stream_only_base_urls
    if (urls !== undefined && (!Array.isArray(urls) || urls.some(url => typeof url !== 'string'))) {
      invalid('auxiliary.stream_only_base_urls', 'must be a list of strings.', 'invalid_stream_only_base_urls')
    }
    for (const [key, slot] of Object.entries(aux)) {
      if (AUX_GLOBAL_KEYS.has(key) || RETIRED_AUX_SLOTS.has(key)) continue
      const path = `auxiliary.${key}`
      if (!SLOT_KEY_RE.test(key)) invalid(path, 'is not a valid slot.')
      chains(mapping(slot, path), path)
    }
  }
  if (scope.delegation && src.delegation !== undefined) {
    const delegation = mapping(src.delegation, 'delegation')
    chains(delegation, 'delegation')
    const backends = delegation.backends === undefined ? {} : mapping(delegation.backends, 'delegation.backends')
    const options = (block: Row, path: string) => {
      if (block.options !== undefined) rows(block.options, `${path}.options`, chains)
    }
    if (backends.model_map !== undefined) {
      const path = 'delegation.backends.model_map'
      const mm = mapping(backends.model_map, path)
      options(mm, path)
      if (mm.presets !== undefined) rows(mm.presets, `${path}.presets`, (preset, p) => {
        named(preset, p)
        options(preset, p)
      })
    }
    if (backends.profile_routes !== undefined) {
      const path = 'delegation.backends.profile_routes'
      const pr = mapping(backends.profile_routes, path)
      if (pr.profiles !== undefined) rows(pr.profiles, `${path}.profiles`, named)
    }
  }
  if (scope.moa && src.moa !== undefined) {
    const moa = mapping(src.moa, 'moa')
    if (moa.reference_models !== undefined) rows(moa.reference_models, 'moa.reference_models')
    if (moa.presets !== undefined) {
      const presets = mapping(moa.presets, 'moa.presets')
      if (!Object.keys(presets).length) invalid('moa.presets', 'must contain a named preset.', 'empty_moa_presets')
      for (const [name, value] of Object.entries(presets)) {
        const path = `moa.presets.${name}`
        rows(mapping(value, path).reference_models, `${path}.reference_models`)
      }
    }
  }
  return issues
}

export function normalizePack(raw: unknown): ModelMatrixPack {
  const src = isPlainObject(raw) ? stripSecrets(raw) : {}
  const [badOption] = packOptionIssues(src.scope, src.merge_mode)
  if (badOption) throw new Error(badOption.message)
  const now = new Date().toISOString()
  const rawScope = isPlainObject(src.scope) ? src.scope : {}
  const rawMerge = isPlainObject(src.merge_mode) ? src.merge_mode : {}

  const scope: PackScope = {
    // An editor needs defaults to render every tab. They must not become
    // selected payloads when reopening a sparse CLI preset or import.
    auxiliary: rawScope.auxiliary !== false && src.auxiliary !== undefined,
    delegation: rawScope.delegation !== false && src.delegation !== undefined,
    moa: rawScope.moa !== false && src.moa !== undefined,
    model: Boolean(rawScope.model ?? false),
    fallback_providers: Boolean(rawScope.fallback_providers ?? false),
    providers: Boolean(rawScope.providers ?? false)
  }

  const pickMerge = (k: PlaneKey, fallback: MergeMode): MergeMode => {
    // Match core.schema.normalize_merge_mode: a padded Patch must not become Replace.
    const value = rawMerge[k]
    const mode = typeof value === 'string' ? value.trim().toLowerCase() : ''
    return mode === 'replace' || mode === 'patch' ? mode : fallback
  }

  const merge_mode: PackMergeMode = {
    auxiliary: pickMerge('auxiliary', 'patch'),
    delegation: pickMerge('delegation', 'replace'),
    moa: pickMerge('moa', 'replace'),
    model: pickMerge('model', 'patch'),
    fallback_providers: pickMerge('fallback_providers', 'replace'),
    providers: pickMerge('providers', 'patch')
  }

  const [invalid] = routeCollectionIssues(src, scope, merge_mode)
  if (invalid) throw new Error(invalid.message)

  const rawName = typeof src.name === 'string' && PACK_NAME_RE.test(src.name.trim()) ? src.name.trim() : 'new-pack'

  const pack: ModelMatrixPack = {
    version: 1,
    name: rawName,
    title: typeof src.title === 'string' && src.title.trim() ? src.title.trim() : rawName,
    description: typeof src.description === 'string' ? src.description : '',
    created_at: typeof src.created_at === 'string' && src.created_at ? src.created_at : now,
    updated_at: typeof src.updated_at === 'string' && src.updated_at ? src.updated_at : now,
    source_hint: typeof src.source_hint === 'string' ? src.source_hint : '',
    scope,
    merge_mode,
    auxiliary: normalizeAuxiliary(src.auxiliary),
    delegation: normalizeDelegation(src.delegation),
    moa: normalizeMoa(src.moa)
  }

  if (scope.model && isPlainObject(src.model)) {
    pack.model = stripSecrets(src.model) as ModelMatrixPack['model']
  }
  if (scope.fallback_providers && Array.isArray(src.fallback_providers)) {
    pack.fallback_providers = src.fallback_providers as ModelMatrixPack['fallback_providers']
  }
  if (scope.providers && isPlainObject(src.providers)) {
    pack.providers = sanitizeProviderStubs(src.providers)
  }

  return pack
}

export function createBlankPack(name = 'fleet-pack', title = 'New Model Matrix Pack'): ModelMatrixPack {
  return normalizePack({
    version: 1,
    name,
    title,
    description: 'Modular Auxiliary, Delegation model_map, and MoA routing bundle.',
    scope: { ...defaultScope(), moa: false },
    merge_mode: defaultMergeMode(),
    auxiliary: {},
    delegation: { backend: 'default', backends: { model_map: { default: '', active_preset: '', options: [], presets: [] }, profile_routes: { default: '', profiles: [] } } },
    moa: { presets: {} }
  })
}

// Only a new opt-in can copy a live source. Never backfill an already selected
// plane: missing means either an omitted patch or an invalid replacement.
export function withFallbackScope(
  pack: ModelMatrixPack, enabled: boolean, source?: ModelMatrixPack['fallback_providers']
): ModelMatrixPack {
  const next = { ...pack, scope: { ...pack.scope, fallback_providers: enabled } }
  if (enabled && !pack.scope.fallback_providers && pack.fallback_providers === undefined && Array.isArray(source)) {
    next.fallback_providers = stripSecrets(source)
  }
  return next
}

export function capturePackFromConfig(
  config: Record<string, unknown>,
  opts: {
    name: string
    title?: string
    description?: string
    source_hint?: string
    scope?: Partial<PackScope>
    merge_mode?: Partial<PackMergeMode>
  }
): ModelMatrixPack {
  const rawMoa = isPlainObject(config.moa) ? config.moa : {}
  const hasNamed = isPlainObject(rawMoa.presets) && Object.keys(rawMoa.presets).length > 0
  const hasFlat = hasFlatMoa(rawMoa)
  const scope: PackScope = {
    ...defaultScope(),
    ...opts.scope,
    // As in CLI capture, selecting all sections cannot create an absent preset.
    moa: (hasNamed || hasFlat) && (opts.scope?.moa ?? true)
  }
  const merge_mode: PackMergeMode = {
    ...defaultMergeMode(),
    ...opts.merge_mode
  }
  return normalizePack({
    version: 1,
    name: opts.name,
    title: opts.title || opts.name,
    description: opts.description || `Captured from ${opts.source_hint || 'live agent'}`,
    source_hint: opts.source_hint || '',
    scope,
    merge_mode,
    auxiliary: config.auxiliary,
    delegation: config.delegation,
    // Hermes also accepts a saved flat preset alongside an empty named map.
    moa: hasFlat && !hasNamed && isPlainObject(rawMoa.presets) ? { ...rawMoa, presets: undefined } : config.moa,
    model: scope.model ? config.model : undefined,
    // Only a source capture knows that an absent setting means no configured fallbacks.
    fallback_providers: scope.fallback_providers ? config.fallback_providers ?? [] : undefined,
    providers: scope.providers ? config.providers ?? {} : undefined
  })
}

export function summarizePack(pack: ModelMatrixPack): PackSummary {
  const auxCount = Object.entries(pack.auxiliary).filter(([k, v]) => {
    if (AUX_GLOBAL_KEYS.has(k) || !isPlainObject(v)) return false
    return v.provider && v.provider !== 'auto'
  }).length
  const routesCount = pack.delegation.backends?.model_map?.options?.length ?? 0
  const moaCount = Object.keys(pack.moa.presets ?? {}).length
  return {
    name: pack.name,
    title: pack.title,
    description: pack.description,
    updated_at: pack.updated_at,
    source_hint: pack.source_hint,
    scope: pack.scope,
    aux_configured_count: auxCount,
    routes_count: routesCount,
    moa_presets_count: moaCount
  }
}

// One inventory for preflight, per-target remaps and validation. Only visit
// actual routes, never similarly named fields in provider stubs or extra_body.
function visitRoutes(
  pack: ModelMatrixPack, scope: PackScope,
  visit: (kind: RouteKind, route: Record<string, unknown>, path: string, active: boolean) => void
) {
  const entry = (kind: RouteKind, route: unknown, path: string, active = true) => {
    if (!isPlainObject(route)) return
    visit(kind, route, path, active)
    for (const chain of ['fallback_chain', 'fallback_providers']) {
      const fallbacks = route[chain]
      if (Array.isArray(fallbacks)) fallbacks.forEach((fb, i) => {
        if (isPlainObject(fb)) visit('fallback', fb, `${path}.${chain}[${i}]`, active)
      })
    }
  }
  if (scope.model) entry('model', pack.model, 'model')
  if (scope.fallback_providers && Array.isArray(pack.fallback_providers)) {
    pack.fallback_providers.forEach((fb, i) => entry('fallback', fb, `fallback_providers[${i}]`))
  }
  if (scope.auxiliary) {
    for (const [key, slot] of Object.entries(pack.auxiliary)) {
      if (!AUX_GLOBAL_KEYS.has(key)) entry('auxiliary', slot, `auxiliary.${key}`)
    }
  }
  if (scope.delegation) {
    entry('delegation', pack.delegation, 'delegation', pack.delegation.backend === 'default')
    const mm = pack.delegation.backends?.model_map
    const options = (rows: ModelMapRouteOption[] | undefined, path: string) => {
      if (Array.isArray(rows)) rows.forEach((opt, i) => entry('option', opt, `${path}.options[${i}]`))
    }
    options(mm?.options, 'delegation.backends.model_map')
    if (Array.isArray(mm?.presets)) mm.presets.forEach((p, i) => options(p.options, `delegation.backends.model_map.presets[${i}]`))
  }
  if (scope.moa) {
    for (const [name, preset] of Object.entries(pack.moa.presets ?? {})) {
      if (!isPlainObject(preset)) continue
      const path = `moa.presets.${name}`
      if (Array.isArray(preset.reference_models)) preset.reference_models.forEach((ref, i) =>
        entry('moa', ref, `${path}.reference_models[${i}]`, preset.enabled !== false && ref?.enabled !== false))
      entry('moa', preset.aggregator, `${path}.aggregator`, preset.enabled !== false)
    }
  }
}

export function validatePack(pack: ModelMatrixPack): ValidationIssue[] {
  const options = packOptionIssues(pack.scope, pack.merge_mode)
  if (options.length) return options
  const issues = routeCollectionIssues(pack, pack.scope, pack.merge_mode)
  if (issues.length) return issues
  if (pack.scope.providers) {
    for (const [slug, stub] of Object.entries(pack.providers ?? {})) {
      if (!isPlainObject(stub) || !providerStubWire(slug, stub)) {
        issues.push({ severity: 'error', path: `providers.${slug}`, code: 'invalid_provider_stub',
          message: 'Use one valid HTTP(S) provider endpoint without credentials, query or fragment, and a compatible API mode.' })
      }
    }
  }
  visitRoutes(pack, pack.scope, (kind, route, path) => {
    const key = kind === 'model' ? 'default' : 'model'
    const pair = explicitRoute(route.provider, route[key])
    const sparse = kind === 'model' || kind === 'auxiliary' || kind === 'delegation'
    const tuning = sparse && !(key in route) && !('provider' in route)
    const reset = (kind === 'auxiliary' || kind === 'delegation') &&
      (route.provider === 'auto' || route.provider === '') && !route[key]
    if (!pair && !((reset || tuning) && !route.base_url && !route.api_mode)) {
      issues.push({ severity: 'error', path, code: 'incomplete_route', message: `Select both provider and model for ${path}.` })
    } else if (hasForeignWire(kind, pair?.provider ?? 'auto', route)) {
      issues.push({ severity: 'error', path, code: 'incompatible_route', message: `Reselect the model for ${path} to clear incompatible endpoint settings.` })
    }
  })
  if (!PACK_NAME_RE.test(pack.name) || pack.name.includes('..')) {
    issues.push({
      severity: 'error',
      path: 'name',
      code: 'invalid_pack_name',
      message: 'Pack name must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$ without "..".'
    })
  }

  if (pack.scope.auxiliary) {
    if (
      pack.auxiliary.transient_retries !== undefined &&
      (typeof pack.auxiliary.transient_retries !== 'number' ||
        pack.auxiliary.transient_retries < 0 ||
        pack.auxiliary.transient_retries > 6)
    ) {
      issues.push({
        severity: 'error',
        path: 'auxiliary.transient_retries',
        code: 'invalid_transient_retries',
        message: 'transient_retries must be an integer between 0 and 6.'
      })
    }
    for (const [key, val] of Object.entries(pack.auxiliary)) {
      if (AUX_GLOBAL_KEYS.has(key) || !isPlainObject(val)) continue
      const slot = val as AuxSlotConfig
      if ((key === 'moa_reference' || key === 'moa_aggregator') && slot.reasoning_effort) {
        issues.push({
          severity: 'error',
          path: `auxiliary.${key}.reasoning_effort`,
          code: 'moa_slot_effort_forbidden',
          message: `auxiliary.${key} cannot set reasoning_effort; configure effort per MoA preset instead.`
        })
      }
      if (slot.provider && slot.provider !== 'auto') {
        issues.push(
          ...validateThinkingEffort(slot.provider, slot.model || '', slot.reasoning_effort, `auxiliary.${key}.reasoning_effort`)
        )
      }
    }
  }

  if (pack.scope.delegation) {
    const mm = pack.delegation.backends?.model_map
    if (mm) {
      if (mm.presets !== undefined && !Array.isArray(mm.presets)) {
        issues.push({
          severity: 'error',
          path: 'delegation.backends.model_map.presets',
          code: 'invalid_delegation_presets',
          message: 'delegation.backends.model_map.presets must be a list.'
        })
      }
      if (!Array.isArray(mm.options)) {
        issues.push({
          severity: 'error',
          path: 'delegation.backends.model_map.options',
          code: 'invalid_delegation_options',
          message: 'delegation.backends.model_map.options must be a list.'
        })
      } else {
        const seen = new Set<string>()
        for (let i = 0; i < mm.options.length; i += 1) {
          const opt = mm.options[i]
          const p = `delegation.backends.model_map.options[${i}]`
          if (!ROUTE_NAME_RE.test(opt.name)) {
            issues.push({ severity: 'error', path: `${p}.name`, code: 'invalid_route_name', message: `Invalid route name "${opt.name}".` })
          }
          if (seen.has(opt.name)) {
            issues.push({ severity: 'error', path: `${p}.name`, code: 'duplicate_route_name', message: `Duplicate route name "${opt.name}".` })
          }
          seen.add(opt.name)
          if (!opt.description.trim()) {
            issues.push({ severity: 'error', path: `${p}.description`, code: 'missing_route_description', message: `Route "${opt.name || i}" requires a description.` })
          }
          if (!opt.model.trim()) {
            issues.push({ severity: 'error', path: `${p}.model`, code: 'missing_route_model', message: `Route "${opt.name || i}" requires a model.` })
          }
          if (!opt.provider.trim()) {
            issues.push({ severity: 'error', path: `${p}.provider`, code: 'missing_route_provider', message: `Route "${opt.name || i}" requires an explicit provider.` })
          }
          issues.push(...validateThinkingEffort(opt.provider, opt.model, opt.reasoning_effort, `${p}.reasoning_effort`))
        }
        if (mm.default && !seen.has(mm.default)) {
          issues.push({
            severity: 'error',
            path: 'delegation.backends.model_map.default',
            code: 'unknown_default_route',
            message: `Default route "${mm.default}" does not match any route in options.`
          })
        }
      }
    }
  }

  if (pack.scope.moa) {
    if (!isPlainObject(pack.moa.presets)) {
      issues.push({
        severity: 'error',
        path: 'moa.presets',
        code: 'invalid_moa_presets',
        message: 'moa.presets must be a mapping/dict of preset objects.'
      })
    } else {
      const presetNames = Object.keys(pack.moa.presets)
      if (presetNames.length === 0) {
        issues.push({ severity: 'error', path: 'moa.presets', code: 'empty_moa_presets', message: 'At least one MoA preset is required.' })
      }
      if (!presetNames.includes(pack.moa.default_preset)) {
        issues.push({
          severity: 'error',
          path: 'moa.default_preset',
          code: 'unknown_moa_default_preset',
          message: `default_preset "${pack.moa.default_preset}" does not exist in moa.presets.`
        })
      }
      for (const [pName, preset] of Object.entries(pack.moa.presets)) {
        const basePath = `moa.presets.${pName}`
        if (!isPlainObject(preset)) {
          issues.push({ severity: 'error', path: basePath, code: 'invalid_moa_preset', message: `MoA preset "${pName}" must be an object.` })
          continue
        }
        const fanout = preset.fanout ?? 'user_turn'
        const validFanout =
          fanout === 'user_turn' ||
          fanout === 'per_iteration' ||
          (/^every_n:\d+$/.test(fanout) && Number(fanout.slice(8)) >= 2)
        if (!validFanout) {
          issues.push({
            severity: 'error',
            path: `${basePath}.fanout`,
            code: 'invalid_moa_fanout',
            message: `Invalid fanout "${String(fanout)}" in "${pName}"; expected user_turn, per_iteration, or every_n:<N> (N >= 2).`
          })
        }
        if (!Array.isArray(preset.reference_models) || !preset.reference_models.length) {
          issues.push({ severity: 'error', path: `${basePath}.reference_models`, code: 'empty_moa_refs', message: `MoA preset "${pName}" needs at least 1 reference model.` })
        } else {
          preset.reference_models.forEach((ref, idx) => {
            if (!isPlainObject(ref)) {
              issues.push({ severity: 'error', path: `${basePath}.reference_models[${idx}]`, code: 'incomplete_moa_ref', message: `Reference model #${idx + 1} in "${pName}" must be an object.` })
              return
            }
            if (String(ref.provider ?? '').trim().toLowerCase() === 'moa') {
              issues.push({
                severity: 'error',
                path: `${basePath}.reference_models[${idx}].provider`,
                code: 'recursive_moa_forbidden',
                message: `Recursive MoA forbidden: reference model in "${pName}" cannot use provider "moa".`
              })
            }
            if (!String(ref.provider ?? '').trim() || !String(ref.model ?? '').trim()) {
              issues.push({
                severity: 'error',
                path: `${basePath}.reference_models[${idx}]`,
                code: 'incomplete_moa_ref',
                message: `Reference model #${idx + 1} in "${pName}" requires both provider and model.`
              })
            }
            issues.push(...validateThinkingEffort(ref.provider, ref.model, ref.reasoning_effort, `${basePath}.reference_models[${idx}].reasoning_effort`))
          })
        }
        if (!isPlainObject(preset.aggregator)) {
          issues.push({ severity: 'error', path: `${basePath}.aggregator`, code: 'incomplete_moa_aggregator', message: `Aggregator in "${pName}" must be an object.` })
        } else {
          if (String(preset.aggregator.provider ?? '').trim().toLowerCase() === 'moa') {
            issues.push({
              severity: 'error',
              path: `${basePath}.aggregator.provider`,
              code: 'recursive_moa_forbidden',
              message: `Recursive MoA forbidden: aggregator in "${pName}" cannot use provider "moa".`
            })
          }
          if (!String(preset.aggregator.provider ?? '').trim() || !String(preset.aggregator.model ?? '').trim()) {
            issues.push({
              severity: 'error',
              path: `${basePath}.aggregator`,
              code: 'incomplete_moa_aggregator',
              message: `Aggregator in "${pName}" requires both provider and model.`
            })
          }
          issues.push(...validateThinkingEffort(preset.aggregator.provider, preset.aggregator.model, preset.aggregator.reasoning_effort, `${basePath}.aggregator.reasoning_effort`))
        }
      }
    }
  }

  if (pack.scope.fallback_providers) {
    pack.fallback_providers?.forEach((fb, idx) => {
      const fpath = `fallback_providers[${idx}]`
      const model = String(fb.model ?? '').trim()
      const provider = String(fb.provider ?? '').trim()
      if (!model) {
        issues.push({
          severity: 'error',
          path: `${fpath}.model`,
          code: 'missing_fallback_model',
          message: `Fallback #${idx + 1} requires a model.`
        })
      }
      if (!provider) {
        issues.push({
          severity: 'error',
          path: `${fpath}.provider`,
          code: 'missing_fallback_provider',
          message: `Fallback #${idx + 1} requires an explicit provider.`
        })
      }
      issues.push(...validateThinkingEffort(provider, model, fb.reasoning_effort, `${fpath}.reasoning_effort`))
    })
  }

  return issues
}

export function buildFlattenedMoaFields(moa: MoaConfig): Record<string, unknown> {
  const def = moa.presets[moa.default_preset] ?? Object.values(moa.presets)[0]
  if (!def) return {}
  return {
    enabled: def.enabled,
    reference_models: deepClone(def.reference_models),
    aggregator: deepClone(def.aggregator),
    reference_temperature: def.reference_temperature ?? null,
    aggregator_temperature: def.aggregator_temperature ?? null,
    reference_timeout: def.reference_timeout ?? null,
    degraded_reference_policy: def.degraded_reference_policy ?? 'loud',
    fanout: def.fanout ?? 'user_turn'
  }
}

function stableEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, idx) => stableEquals(item, b[idx]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a).sort()
    const kb = Object.keys(b).sort()
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && stableEquals(a[k], b[k]))
  }
  return false
}

// Compare the effective endpoint, not its spelling. This projection is never
// used to write a stub: on disk an unchanged native `api` must remain `api`.
function providerStubsForDiff(raw: unknown, patchBase?: Record<string, Record<string, unknown>>) {
  const result = { ...patchBase }
  for (const [slug, stub] of Object.entries(sanitizeProviderStubs(raw) ?? {})) {
    const wire = providerStubWire(slug, stub)
    if (!wire) {
      result[slug] = stub
      continue
    }
    const prior = patchBase?.[slug]
    const { api, url, base_url, api_mode, transport, ...rest } = stub
    const endpoint = api === undefined && url === undefined && base_url === undefined ? prior?.base_url : wire.base_url
    const moved = (endpoint || '') !== (prior?.base_url || '')
    const mode = !moved && api_mode === undefined && transport === undefined ? prior?.api_mode : wire.api_mode
    // Sparse patches preserve local settings only on the same destination.
    const same = !moved && (mode || '') === (prior?.api_mode || '')
    result[slug] = {
      ...(same ? prior : {}), ...rest,
      ...(endpoint ? { base_url: endpoint } : {}), ...(mode ? { api_mode: mode } : {})
    }
  }
  return result
}

export function computeTargetPackView(
  pack: ModelMatrixPack,
  opts?: { skipPlanes?: Partial<Record<PlaneKey, boolean>>; keepDefaultDelegation?: boolean }
): { pack: ModelMatrixPack; effectiveScope: PackScope } {
  const [badOption] = packOptionIssues(pack.scope, pack.merge_mode)
  if (badOption) throw new Error(badOption.message)
  // Raw inspections can enter here before normalization. Scrub the whole
  // pack so masks and model credentials never reach a target-specific view.
  const cloned = stripSecrets(pack)
  // Preflight and serialization both read the pack's own scope. Keep it in
  // lockstep with the view and omit opt-in bindings the target won't receive.
  const effectiveScope = cloned.scope
  if (opts?.skipPlanes) {
    for (const [k, v] of Object.entries(opts.skipPlanes)) {
      if (v) effectiveScope[k as PlaneKey] = false
    }
  }
  if (!effectiveScope.model) delete cloned.model
  if (!effectiveScope.fallback_providers) delete cloned.fallback_providers
  if (!effectiveScope.providers) delete cloned.providers
  if (opts?.keepDefaultDelegation && effectiveScope.delegation) {
    cloned.delegation.backend = 'default'
  }
  // Older open drawers may still submit a provider-only override. Refuse
  // rather than detaching a model from the account the user selected.
  if (opts && 'providerRemap' in opts && isPlainObject(opts.providerRemap) && Object.keys(opts.providerRemap).length) {
    throw new Error('Provider overrides are no longer supported. Refresh to review the original model and provider.')
  }
  return { pack: cloned, effectiveScope }
}

function canonicalAuxSlotForDiff(slotKey: string, raw: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(raw)) return undefined
  const s = stripSecrets(raw) as Record<string, unknown>
  const provRaw = typeof s.provider === 'string' ? s.provider.trim() : ''
  const prov = !provRaw || provRaw.toLowerCase() === 'auto' ? 'auto' : provRaw
  const out: Record<string, unknown> = { provider: prov }
  const model = typeof s.model === 'string' ? s.model.trim() : ''
  if (model) out.model = model
  for (const [key, value] of Object.entries(routeOverrides(s))) {
    if (value) out[key] = value
  }
  if (typeof s.api_key === 'string' && ENV_VAR_TEMPLATE_RE.test(s.api_key.trim())) {
    out.api_key = s.api_key.trim()
  }
  if (slotKey !== 'moa_reference' && slotKey !== 'moa_aggregator') {
    if (s.reasoning_effort === false) out.reasoning_effort = 'none'
    else if (typeof s.reasoning_effort === 'string' && s.reasoning_effort.trim()) {
      out.reasoning_effort = s.reasoning_effort.trim().toLowerCase()
    }
  }
  if (slotKey !== 'review') {
    const defT = BUILTIN_AUX_SLOTS.includes(slotKey) ? (AUX_TIMEOUT_DEFAULTS[slotKey] ?? 120) : undefined
    if (typeof s.timeout === 'number' && Number.isFinite(s.timeout) && s.timeout !== defT) {
      out.timeout = s.timeout
    }
  }
  if (slotKey === 'vision' && typeof s.download_timeout === 'number' && s.download_timeout !== 30) {
    out.download_timeout = s.download_timeout
  }
  if (slotKey === 'compression' && typeof s.no_progress_timeout === 'number') {
    out.no_progress_timeout = s.no_progress_timeout
  }
  if (s.enabled === false) out.enabled = false
  if (slotKey === 'title_generation') {
    if (s.model_upgrade_enabled === false) out.model_upgrade_enabled = false
    if (s.prefer_fast_model === true) out.prefer_fast_model = true
    if (typeof s.language === 'string' && s.language.trim()) out.language = s.language.trim()
  }
  const keyEnv = [s.key_env, s.api_key_env].find(value => typeof value === 'string' && value.trim())
  if (typeof keyEnv === 'string') out.key_env = keyEnv.trim()
  if (typeof s.max_input_tokens === 'number' && s.max_input_tokens > 0) {
    out.max_input_tokens = s.max_input_tokens
  }
  if (isPlainObject(s.extra_body) && Object.keys(s.extra_body).length > 0) {
    out.extra_body = s.extra_body
  }
  if (Array.isArray(s.fallback_chain) && s.fallback_chain.length > 0) {
    out.fallback_chain = s.fallback_chain
  }
  // Pure default auto slot is semantically equivalent to unset
  if (Object.keys(out).length === 1 && out.provider === 'auto') {
    return undefined
  }
  return out
}

function canonicalDelegationOptionForDiff(raw: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(raw)) return undefined
  const s = stripSecrets(raw) as Record<string, unknown>
  const out: Record<string, unknown> = {}
  const daybreak = Boolean(s.daybreak)
  for (const [k, v] of Object.entries(s)) {
    if (k === 'api_key') {
      if (typeof v === 'string' && ENV_VAR_TEMPLATE_RE.test(v.trim())) out[k] = v.trim()
      continue
    }
    if (k === 'daybreak') {
      if (daybreak) out.daybreak = true
      continue
    }
    if (k === 'provider') {
      const p = typeof v === 'string' ? v.trim() : ''
      if (p && p.toLowerCase() !== 'auto') out.provider = p
      continue
    }
    if (k === 'base_url' || k === 'api_mode' || k === 'reasoning_effort' || k === 'service_tier') {
      if (k === 'reasoning_effort' && v === false) out[k] = 'none'
      else if (typeof v === 'string' && v.trim()) {
        out[k] = k === 'reasoning_effort' || k === 'service_tier' ? v.trim().toLowerCase() : v.trim()
      }
      continue
    }
    if (k === 'fallback_providers') {
      if (Array.isArray(v) && v.length > 0) out[k] = v
      continue
    }
    if (v !== undefined && v !== null) {
      out[k] = typeof v === 'string' && (k === 'name' || k === 'description' || k === 'model') ? v.trim() : v
    }
  }
  return out
}

function canonicalMoaSlotForDiff(raw: unknown, includeEnabled: boolean): Record<string, unknown> {
  const s = isPlainObject(raw) ? (stripSecrets(raw) as Record<string, unknown>) : {}
  const out: Record<string, unknown> = {
    provider: typeof s.provider === 'string' ? s.provider.trim() : '',
    model: typeof s.model === 'string' ? s.model.trim() : ''
  }
  if (s.reasoning_effort === false) out.reasoning_effort = 'none'
  else if (typeof s.reasoning_effort === 'string' && s.reasoning_effort.trim()) {
    out.reasoning_effort = s.reasoning_effort.trim().toLowerCase()
  }
  if (includeEnabled) out.enabled = s.enabled !== false
  for (const [k, v] of Object.entries(s)) {
    if (k === 'provider' || k === 'model' || k === 'reasoning_effort' || k === 'enabled' || k === 'api_key') {
      continue
    }
    if (v !== undefined && v !== null) out[k] = v
  }
  return out
}

function canonicalMoaPresetForDiff(raw: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(raw)) return undefined
  const s = stripSecrets(raw) as Record<string, unknown>
  const refs = Array.isArray(s.reference_models)
    ? s.reference_models.filter(isPlainObject).map(r => canonicalMoaSlotForDiff(r, true))
    : []
  const agg = canonicalMoaSlotForDiff(s.aggregator, false)
  const out: Record<string, unknown> = {
    enabled: s.enabled !== false,
    reference_models: refs,
    aggregator: agg,
    degraded_reference_policy: s.degraded_reference_policy === 'silent' ? 'silent' : 'loud',
    fanout: normalizeMoaFanout(s.fanout)
  }
  for (const k of ['reference_temperature', 'aggregator_temperature', 'reference_timeout'] as const) {
    if (typeof s[k] === 'number' && Number.isFinite(s[k] as number)) {
      out[k] = s[k]
    }
  }
  for (const [k, v] of Object.entries(s)) {
    if (
      !(k in out) &&
      k !== 'reference_temperature' &&
      k !== 'aggregator_temperature' &&
      k !== 'reference_timeout' &&
      v !== undefined &&
      v !== null
    ) {
      out[k] = v
    }
  }
  return out
}

function formatModelRef(obj: Record<string, unknown>): string {
  const prov = typeof obj.provider === 'string' ? obj.provider : ''
  const model = typeof obj.model === 'string' ? obj.model : ''
  const eff = typeof obj.reasoning_effort === 'string' && obj.reasoning_effort ? ` (${obj.reasoning_effort})` : ''
  if (!prov || prov === 'auto') return 'Auto'
  return `${prov} / ${model || '(default)'}${eff}`
}

export function formatDiffSummary(item: DiffItem): { label: string; beforeText: string; afterText: string } {
  const fmtVal = (v: unknown): string => {
    if (v === undefined || v === null) return 'Auto / unset'
    if (typeof v === 'string') return v || 'unset'
    if (typeof v === 'number' || typeof v === 'boolean') return String(v)
    if (Array.isArray(v)) return `${v.length} item(s)`
    if (isPlainObject(v)) {
      if ('reference_models' in v && isPlainObject(v.aggregator)) {
        const refs = Array.isArray(v.reference_models) ? v.reference_models.length : 0
        const agg = formatModelRef(v.aggregator)
        return `${refs} advisor(s) → ${agg}`
      }
      if ('provider' in v || 'model' in v) {
        return formatModelRef(v)
      }
      return Object.entries(v)
        .slice(0, 3)
        .map(([k, val]) => `${k}=${typeof val === 'object' ? JSON.stringify(val) : String(val)}`)
        .join(', ')
    }
    return String(v)
  }

  let label = item.path
  if (item.path.startsWith('auxiliary.')) {
    const slot = item.path.slice('auxiliary.'.length)
    label = AUX_SLOT_LABELS[slot]?.label ? `Aux · ${AUX_SLOT_LABELS[slot].label}` : `Aux · ${slot}`
  } else if (item.path.startsWith('delegation.model_map.options.')) {
    label = `Route · ${item.path.slice('delegation.model_map.options.'.length)}`
  } else if (item.path.startsWith('moa.presets.')) {
    label = `MoA · ${item.path.slice('moa.presets.'.length)}`
  } else if (item.path === 'delegation.backend') {
    label = 'Delegation Backend'
  } else if (item.path === 'delegation.backends.model_map.default') {
    label = 'Default Route'
  } else if (item.path === 'moa.default_preset') {
    label = 'Default MoA Preset'
  }

  return {
    label,
    beforeText: item.before === undefined ? '—' : fmtVal(item.before),
    afterText: item.after === undefined ? '—' : fmtVal(item.after)
  }
}

export function buildStructuralDiff(
  currentConfig: Record<string, unknown>,
  pack: ModelMatrixPack,
  effectiveScope: PackScope = pack.scope
): StructuralDiff {
  const added: DiffItem[] = []
  const changed: DiffItem[] = []
  const removed: DiffItem[] = []
  let unchanged = 0

  const compareSlot = (plane: PlaneKey, path: string, before: unknown, after: unknown) => {
    const context = plane === 'providers' ? 'providers' : undefined
    const bClean = stripSecrets(before, context)
    const aClean = stripSecrets(after, context)
    if (bClean === undefined && aClean === undefined) {
      unchanged += 1
    } else if (bClean === undefined && aClean !== undefined) {
      added.push({ plane, path, kind: 'added', before: undefined, after: aClean })
    } else if (bClean !== undefined && aClean === undefined) {
      removed.push({ plane, path, kind: 'removed', before: bClean, after: undefined })
    } else if (!stableEquals(bClean, aClean)) {
      changed.push({ plane, path, kind: 'changed', before: bClean, after: aClean })
    } else {
      unchanged += 1
    }
  }

  // Plane A: auxiliary (canonical symmetric comparison; absent === default auto)
  if (effectiveScope.auxiliary) {
    const curAuxRaw = isPlainObject(currentConfig.auxiliary) ? (currentConfig.auxiliary as Record<string, unknown>) : {}
    const packAuxRaw = isPlainObject(pack.auxiliary) ? (pack.auxiliary as Record<string, unknown>) : {}

    const curRetries = typeof curAuxRaw.transient_retries === 'number' ? curAuxRaw.transient_retries : 2
    const packRetries = typeof packAuxRaw.transient_retries === 'number' ? packAuxRaw.transient_retries : 2
    if ('transient_retries' in packAuxRaw) {
      compareSlot('auxiliary', 'auxiliary.transient_retries', curRetries, packRetries)
    }

    const curFree = Boolean(curAuxRaw.free_only)
    const packFree = Boolean(packAuxRaw.free_only)
    if ('free_only' in packAuxRaw) {
      compareSlot('auxiliary', 'auxiliary.free_only', curFree, packFree)
    }

    const curOr = typeof curAuxRaw.openrouter_model === 'string' ? curAuxRaw.openrouter_model.trim() : ''
    const packOr = typeof packAuxRaw.openrouter_model === 'string' ? packAuxRaw.openrouter_model.trim() : ''
    if ('openrouter_model' in packAuxRaw) {
      compareSlot('auxiliary', 'auxiliary.openrouter_model', curOr, packOr)
    }

    const curUrls = Array.isArray(curAuxRaw.stream_only_base_urls) ? curAuxRaw.stream_only_base_urls : []
    const packUrls = Array.isArray(packAuxRaw.stream_only_base_urls) ? packAuxRaw.stream_only_base_urls : []
    if ('stream_only_base_urls' in packAuxRaw) {
      compareSlot('auxiliary', 'auxiliary.stream_only_base_urls', curUrls, packUrls)
    }

    const allSlots = new Set<string>([
      ...Object.keys(curAuxRaw).filter(
        k => !AUX_GLOBAL_KEYS.has(k) && !RETIRED_AUX_SLOTS.has(k) && isPlainObject(curAuxRaw[k])
      ),
      ...Object.keys(packAuxRaw).filter(
        k => !AUX_GLOBAL_KEYS.has(k) && !RETIRED_AUX_SLOTS.has(k) && isPlainObject(packAuxRaw[k])
      )
    ])

    for (const slot of allSlots) {
      const current = curAuxRaw[slot]
      const incoming = packAuxRaw[slot]
      const patch = pack.merge_mode.auxiliary === 'patch'
      if (patch && !isPlainObject(incoming)) {
        unchanged += 1
        continue
      }
      const bCanon = canonicalAuxSlotForDiff(slot, current)
      const prior = isPlainObject(current) ? current as AuxSlotConfig : undefined
      const pick = isPlainObject(incoming) ? explicitRoute(incoming.provider, incoming.model) : undefined
      const reset = isPlainObject(incoming) && incoming.provider === 'auto' && incoming.model === ''
      const bound = prior && (reset ? resetAuxSlotToAuto(slot, prior) : pick ? bindRoute('auxiliary', prior, pick) : prior)
      const base = bound && isPlainObject(incoming) ? editWire('auxiliary', bound, incoming) : bound
      const next = isPlainObject(incoming) ? { ...(patch ? base : {}), ...incoming } : undefined
      if (next && !next.api_key && prior && base?.api_key && next.base_url === prior.base_url) {
        next.api_key = prior.api_key
      }
      const aCanon = canonicalAuxSlotForDiff(slot, next)
      if (bCanon === undefined && aCanon === undefined) {
        unchanged += 1
      } else if (bCanon !== undefined && aCanon === undefined) {
        // Target had a pinned slot and pack resets it to Auto
        changed.push({
          plane: 'auxiliary',
          path: `auxiliary.${slot}`,
          kind: 'changed',
          before: bCanon,
          after: { provider: 'auto' }
        })
      } else {
        compareSlot('auxiliary', `auxiliary.${slot}`, bCanon, aCanon)
      }
    }
  }

  // Plane B: delegation
  if (effectiveScope.delegation) {
    const curDel = normalizeDelegation(currentConfig.delegation)
    compareSlot('delegation', 'delegation.backend', curDel.backend, pack.delegation.backend)
    if (pack.delegation.backend === 'default' || curDel.backend === 'default') {
      const incoming = pack.delegation
      const pick = explicitRoute(incoming.provider, incoming.model)
      const reset = incoming.provider === '' || incoming.provider === 'auto'
      const bound = reset ? resetRoute('delegation', curDel) : pick ? bindRoute('delegation', curDel, pick) : curDel
      const next: DelegationConfig = { ...editWire('delegation', bound, incoming), ...incoming }
      const wire = { ...routeOverrides(curDel), ...routeOverrides(next) }
      for (const key of ['provider', 'model', 'reasoning_effort', 'fallback_providers', ...Object.keys(wire)]) {
        compareSlot('delegation', `delegation.${key}`, curDel[key] || undefined, next[key] || undefined)
      }
    }
    for (const boundKey of [
      'max_concurrent_children',
      'max_iterations',
      'max_spawn_depth',
      'child_timeout_seconds',
      'max_summary_chars',
      'inherit_mcp_toolsets'
    ] as const) {
      const bVal = curDel[boundKey]
      const aVal = pack.delegation[boundKey]
      if (aVal !== undefined || (pack.merge_mode.delegation === 'replace' && bVal !== undefined)) {
        compareSlot('delegation', `delegation.${boundKey}`, bVal, aVal)
      }
    }
    const curMM = curDel.backends?.model_map
    const packMM = pack.delegation.backends?.model_map
    if (packMM) {
      compareSlot(
        'delegation',
        'delegation.backends.model_map.default',
        curMM?.default || undefined,
        packMM.default || undefined
      )
      compareSlot(
        'delegation',
        'delegation.backends.model_map.active_preset',
        curMM?.active_preset || undefined,
        packMM.active_preset || undefined
      )
      const curByName = new Map(
        (curMM?.options ?? []).map(o => [o.name, canonicalDelegationOptionForDiff(o)])
      )
      const packByName = new Map(
        packMM.options.map(o => [o.name, canonicalDelegationOptionForDiff(o)])
      )
      for (const [name, opt] of packByName) {
        const prev = curByName.get(name)
        compareSlot('delegation', `delegation.model_map.options.${name}`, prev, opt)
      }
      if (pack.merge_mode.delegation === 'replace') {
        for (const [name, prev] of curByName) {
          if (!packByName.has(name)) {
            compareSlot('delegation', `delegation.model_map.options.${name}`, prev, undefined)
          }
        }
      }
      const curPresets = (curMM?.presets ?? []).map(p => ({
        name: p.name,
        default: p.default,
        options: p.options.map(o => canonicalDelegationOptionForDiff(o))
      }))
      const packPresets = packMM.presets.map(p => ({
        name: p.name,
        default: p.default,
        options: p.options.map(o => canonicalDelegationOptionForDiff(o))
      }))
      if (!stableEquals(curPresets, packPresets)) {
        compareSlot('delegation', 'delegation.model_map.presets', curPresets, packPresets)
      }
    }
    const curPR = curDel.backends?.profile_routes
    const packPR = pack.delegation.backends?.profile_routes
    const curHasPR = Boolean(curPR && (curPR.default || curPR.profiles.length > 0))
    const packHasPR = Boolean(packPR && (packPR.default || packPR.profiles.length > 0))
    if ((curHasPR || packHasPR) && !stableEquals(curPR, packPR)) {
      compareSlot('delegation', 'delegation.profile_routes', curHasPR ? curPR : undefined, packHasPR ? packPR : undefined)
    }
  }

  // Plane C: moa (symmetric canonical comparison on both sides!)
  if (effectiveScope.moa) {
    const curMoa = normalizeMoa(currentConfig.moa)
    compareSlot('moa', 'moa.default_preset', curMoa.default_preset || undefined, pack.moa.default_preset || undefined)
    compareSlot('moa', 'moa.active_preset', curMoa.active_preset || undefined, pack.moa.active_preset || undefined)
    compareSlot('moa', 'moa.privacy_filter', curMoa.privacy_filter || undefined, pack.moa.privacy_filter || undefined)
    const curPresetsMap = curMoa.presets
    for (const [name, preset] of Object.entries(pack.moa.presets)) {
      compareSlot(
        'moa',
        `moa.presets.${name}`,
        canonicalMoaPresetForDiff(curPresetsMap[name]),
        canonicalMoaPresetForDiff(preset)
      )
    }
    if (pack.merge_mode.moa === 'replace') {
      for (const name of Object.keys(curPresetsMap)) {
        if (!(name in pack.moa.presets)) {
          compareSlot('moa', `moa.presets.${name}`, canonicalMoaPresetForDiff(curPresetsMap[name]), undefined)
        }
      }
    }
  }

  // Opt-in planes
  if (effectiveScope.model && pack.model) {
    const cleanModel = (raw: unknown) => {
      if (!isPlainObject(raw)) return undefined
      const s = stripSecrets(raw) as Record<string, unknown>
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(s)) {
        if (k === 'api_key' && !(typeof v === 'string' && ENV_VAR_TEMPLATE_RE.test(v.trim()))) continue
        if (v !== undefined && v !== null && v !== '') out[k] = v
      }
      return Object.keys(out).length > 0 ? out : undefined
    }
    const before = cleanModel(currentConfig.model)
    const pick = explicitRoute(pack.model.provider, pack.model.default)
    let next = pack.model
    if (before && !('provider' in next) && !('default' in next)) {
      // Effort-only edits never replace the selection, even in replace mode.
      next = { ...before, ...next }
    } else if (before && pick && pack.merge_mode.model === 'patch') {
      const bound = bindRoute('model', before, pick)
      next = { ...editWire('model', bound, next), ...next }
    }
    compareSlot('model', 'model', before, cleanModel(next))
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    compareSlot('fallback_providers', 'fallback_providers', stripSecrets(currentConfig.fallback_providers), stripSecrets(pack.fallback_providers))
  }
  if (effectiveScope.providers && pack.providers) {
    const before = providerStubsForDiff(currentConfig.providers)
    const after = providerStubsForDiff(pack.providers, pack.merge_mode.providers === 'patch' ? before : undefined)
    compareSlot('providers', 'providers', before, after)
  }

  const by_plane: StructuralDiff['by_plane'] = {
    auxiliary: { added: 0, changed: 0, removed: 0 },
    delegation: { added: 0, changed: 0, removed: 0 },
    moa: { added: 0, changed: 0, removed: 0 },
    model: { added: 0, changed: 0, removed: 0 },
    fallback_providers: { added: 0, changed: 0, removed: 0 },
    providers: { added: 0, changed: 0, removed: 0 }
  }
  for (const item of added) by_plane[item.plane].added += 1
  for (const item of changed) by_plane[item.plane].changed += 1
  for (const item of removed) by_plane[item.plane].removed += 1

  return {
    added,
    changed,
    removed,
    unchanged_count: unchanged,
    total_changes: added.length + changed.length + removed.length,
    by_plane
  }
}

export function collectPackProviderUses(pack: ModelMatrixPack, scope: PackScope = pack.scope) {
  const providers = new Map<string, string>()
  visitRoutes(pack, scope, (_, route, path, active) => {
    const provider = typeof route.provider === 'string' ? route.provider.trim() : ''
    if (active && provider && provider !== 'auto' && provider !== 'moa' && !providers.has(provider)) {
      providers.set(provider, path)
    }
  })
  return providers
}

export function collectPackProviders(pack: ModelMatrixPack, scope: PackScope = pack.scope): string[] {
  return [...collectPackProviderUses(pack, scope).keys()]
}

// Lightweight deterministic YAML emitter + JSON/YAML parser (zero external npm deps)
function yamlScalar(v: unknown): string {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'boolean' || typeof v === 'number') return String(v)
  const s = String(v)
  if (s === '') return '""'
  // PyYAML also interprets yes/no, on/off and ISO dates as non-string values.
  if (/^[a-zA-Z_][a-zA-Z0-9_./-]*$/.test(s) && !/^(true|false|null|yes|no|on|off)$/i.test(s)) {
    return s
  }
  return JSON.stringify(s)
}

function toYamlLines(value: unknown, indent = 0): string[] {
  const pad = '  '.repeat(indent)
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${pad}[]`]
    const lines: string[] = []
    for (const item of value) {
      if (isPlainObject(item) || Array.isArray(item)) {
        const sub = toYamlLines(item, indent + 1)
        if (sub.length > 0) {
          lines.push(`${pad}- ${sub[0].trimStart()}`)
          lines.push(...sub.slice(1))
        } else {
          lines.push(`${pad}- {}`)
        }
      } else {
        lines.push(`${pad}- ${yamlScalar(item)}`)
      }
    }
    return lines
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined)
    if (entries.length === 0) return [`${pad}{}`]
    const lines: string[] = []
    for (const [k, v] of entries) {
      const keyStr = yamlScalar(k)
      if (Array.isArray(v)) {
        if (v.length === 0) {
          lines.push(`${pad}${keyStr}: []`)
        } else {
          lines.push(`${pad}${keyStr}:`)
          lines.push(...toYamlLines(v, indent + 1))
        }
      } else if (isPlainObject(v)) {
        if (Object.keys(v).length === 0) {
          lines.push(`${pad}${keyStr}: {}`)
        } else {
          lines.push(`${pad}${keyStr}:`)
          lines.push(...toYamlLines(v, indent + 1))
        }
      } else {
        lines.push(`${pad}${keyStr}: ${yamlScalar(v)}`)
      }
    }
    return lines
  }
  return [`${pad}${yamlScalar(value)}`]
}

export function serializePack(pack: ModelMatrixPack, format: 'yaml' | 'json'): string {
  const clean = stripSecrets(pack)
  if (format === 'json') {
    return JSON.stringify(clean, null, 2)
  }
  return toYamlLines(clean, 0).join('\n') + '\n'
}

function parseYamlScalar(raw: string): unknown {
  const s = raw.trim()
  if (s === '' || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false
  if (s === '[]') return []
  if (s === '{}') return {}
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try {
        return JSON.parse(s)
      } catch {
        return s.slice(1, -1)
      }
    }
    return s.slice(1, -1).replace(/''/g, "'")
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s)
    if (Number.isFinite(n)) return n
  }
  return s
}

function parseSimpleYaml(text: string): unknown {
  const rawLines = text
    .split(/\r?\n/)
    .map(l => {
      // Strip trailing comments outside quotes
      let inSingle = false
      let inDouble = false
      for (let i = 0; i < l.length; i += 1) {
        const ch = l[i]
        if (ch === "'" && !inDouble) inSingle = !inSingle
        else if (ch === '"' && !inSingle && l[i - 1] !== '\\') inDouble = !inDouble
        else if (ch === '#' && !inSingle && !inDouble && (i === 0 || l[i - 1] === ' ')) {
          return l.slice(0, i)
        }
      }
      return l
    })
    .filter(l => l.trim().length > 0)

  if (rawLines.length === 0) return {}

  interface LineNode {
    indent: number
    text: string
  }
  const lines: LineNode[] = rawLines.map(l => ({
    indent: l.length - l.trimStart().length,
    text: l.trim()
  }))

  let idx = 0

  const parseBlock = (minIndent: number): unknown => {
    if (idx >= lines.length) return {}
    if (lines[idx].text.startsWith('- ') || lines[idx].text === '-') {
      const arr: unknown[] = []
      const listIndent = lines[idx].indent
      while (idx < lines.length && lines[idx].indent === listIndent && (lines[idx].text.startsWith('- ') || lines[idx].text === '-')) {
        const rest = lines[idx].text.slice(1).trim()
        idx += 1
        if (!rest) {
          arr.push(parseBlock(listIndent + 1))
        } else {
          const colon = findKeyColon(rest)
          if (colon > 0) {
            const k = unquoteKey(rest.slice(0, colon))
            const vPart = rest.slice(colon + 1).trim()
            const obj: Record<string, unknown> = {}
            obj[k] = vPart ? parseYamlScalar(vPart) : parseBlock(listIndent + 2)
            if (idx < lines.length && lines[idx].indent > listIndent && !lines[idx].text.startsWith('- ')) {
              const tail = parseBlock(lines[idx].indent)
              if (isPlainObject(tail)) Object.assign(obj, tail)
            }
            arr.push(obj)
          } else {
            arr.push(parseYamlScalar(rest))
          }
        }
      }
      return arr
    }

    const obj: Record<string, unknown> = {}
    const objIndent = lines[idx].indent
    if (objIndent < minIndent) return {}
    while (idx < lines.length && lines[idx].indent === objIndent && !lines[idx].text.startsWith('- ')) {
      const lineText = lines[idx].text
      const colon = findKeyColon(lineText)
      if (colon <= 0) {
        idx += 1
        continue
      }
      const k = unquoteKey(lineText.slice(0, colon))
      const vPart = lineText.slice(colon + 1).trim()
      idx += 1
      if (vPart) {
        obj[k] = parseYamlScalar(vPart)
      } else if (idx < lines.length && lines[idx].indent > objIndent) {
        obj[k] = parseBlock(objIndent + 1)
      } else if (idx < lines.length && lines[idx].indent === objIndent && (lines[idx].text.startsWith('- ') || lines[idx].text === '-')) {
        obj[k] = parseBlock(objIndent)
      } else {
        // A blank YAML value is null. Only explicit {} means an empty map.
        obj[k] = null
      }
    }
    return obj
  }

  const findKeyColon = (s: string): number => {
    let inSingle = false
    let inDouble = false
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i]
      if (ch === "'" && !inDouble) inSingle = !inSingle
      else if (ch === '"' && !inSingle && s[i - 1] !== '\\') inDouble = !inDouble
      else if (ch === ':' && !inSingle && !inDouble && (i + 1 === s.length || s[i + 1] === ' ')) {
        return i
      }
    }
    return -1
  }

  const unquoteKey = (k: string): string => {
    const t = k.trim()
    if (t.startsWith('"') && t.endsWith('"')) {
      try {
        return String(JSON.parse(t))
      } catch {
        return t.slice(1, -1)
      }
    }
    if (t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1)
    return t
  }

  return parseBlock(0)
}

export function parsePackText(rawText: string): ModelMatrixPack {
  const trimmed = rawText.trim()
  let parsed: unknown
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    parsed = JSON.parse(trimmed)
  } else {
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      parsed = parseSimpleYaml(trimmed)
    }
  }
  if (!isPlainObject(parsed) || typeof parsed.name !== 'string' || !PACK_NAME_RE.test(parsed.name.trim()) ||
      parsed.name.includes('..')) throw new Error('Import requires a preset with a valid name.')
  if (parsed.version !== undefined && parsed.version !== 1) throw new Error('Pack version must be 1.')
  const pack = normalizePack(parsed)
  if (!(Object.keys(pack.scope) as PlaneKey[]).some(key => pack.scope[key] && Object.hasOwn(parsed, key))) {
    throw new Error('No selected section contains settings.')
  }
  return pack
}
