import type {
  AuxSlotConfig, DelegationConfig, FallbackProviderEntry, MoaReferenceModel,
  ModelMapRouteOption, ModelSectionConfig, ReasoningEffortValue, ServiceTierValue
} from './types'

export interface ModelSelection {
  provider: string
  model: string
  reasoning_effort?: ReasoningEffortValue
  service_tier?: ServiceTierValue
}

// Catalog, manual and preset inputs must supply the entire identity. Model IDs
// (even namespaced ones) are not unique across providers.
export function explicitRoute(provider: unknown, model: unknown): ModelSelection | undefined {
  if (typeof provider !== 'string' || typeof model !== 'string') return
  const p = provider.trim()
  const m = model.trim()
  if (p && p.toLowerCase() !== 'auto' && m) return { provider: p, model: m }
}

type Routes = {
  model: ModelSectionConfig
  auxiliary: AuxSlotConfig
  delegation: DelegationConfig
  option: ModelMapRouteOption
  fallback: FallbackProviderEntry
  moa: MoaReferenceModel
}

export type RouteKind = keyof Routes

// Rebuild on a destination change rather than trying to enumerate every vendor
// alias, header or credential field. Independent child routes keep their bindings.
const PORTABLE: Record<keyof Routes, readonly string[]> = {
  model: [],
  auxiliary: [
    'timeout', 'download_timeout', 'no_progress_timeout', 'enabled', 'model_upgrade_enabled',
    'prefer_fast_model', 'language', 'max_input_tokens', 'fallback_chain'
  ],
  delegation: [
    'backend', 'backends', 'fallback_providers', 'max_concurrent_children', 'max_iterations',
    'max_spawn_depth', 'child_timeout_seconds', 'max_summary_chars', 'inherit_mcp_toolsets'
  ],
  option: ['name', 'description', 'fallback_providers'],
  fallback: [],
  moa: ['enabled']
}

function portableFields<K extends keyof Routes>(kind: K, current: Routes[K]) {
  return Object.fromEntries(Object.entries(current).filter(([key]) => PORTABLE[kind].includes(key)))
}

// Match core/routes.py on stock endpoints and protocols. Never infer a provider
// from the model name, a substring of a proxy URL, or a custom gateway's mode.
const GOOGLE = ['google', 'gemini', 'google-ai-studio', 'google-ai-ultra', 'google-gemini-cli', 'vertex', 'vertex-ai']
const CODEX = ['openai-codex', 'codex']
const OPENAI = ['openai', 'openai-api']
const ANTHROPIC = ['anthropic', 'claude', 'anthropic-oauth']
const HOSTS = new Map([
  ['chatgpt.com', CODEX], ['chat.openai.com', CODEX], ['api.openai.com', OPENAI], ['api.anthropic.com', ANTHROPIC],
  ['openrouter.ai', ['openrouter']], ['api.deepseek.com', ['deepseek']], ['api.x.ai', ['xai', 'x-ai']],
  ['api.groq.com', ['groq']], ['api.mistral.ai', ['mistral']], ['api.together.xyz', ['together', 'together-ai']]
])

export function isWireAlias(key: string): boolean {
  if (key === 'base_url' || key === 'api_mode') return false
  return /^(baseurl|url|apibase|apibaseurl|apiurl|endpoint|endpointurl|apimode|api|transport)$/.test(
    key.toLowerCase().replace(/[^a-z0-9]/g, '')
  )
}

// Match core.routes.endpoint. Validate the authority before URL can repair it.
// Compare the original path (URL would also resolve dot segments), allowing
// only the same trailing slash, host case and default-port equivalences.
export function endpointIdentity(value: unknown): string | undefined {
  if (typeof value !== 'string' || /[\s\p{C}\\@?#]|\$\{/u.test(value)) return
  const match = /^https?:\/\/([a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d+)?(\/.*)?$/i.exec(value)
  if (!match) return
  try {
    const url = new URL(value)
    const host = match[1].toLowerCase().replace(/\.+$/, '')
    if (host) return `${url.protocol}//${host}${url.port ? ':' + url.port : ''}${(match[2] ?? '').replace(/\/$/, '')}`
  } catch {
    return undefined
  }
}

const STUB_MODES = new Set([
  'chat_completions', 'anthropic_messages', 'codex_responses', 'responses', 'google_genai', 'gemini', 'google_generative_ai'
])

export function safeStubMode(value: unknown): value is string {
  return typeof value === 'string' && STUB_MODES.has(value)
}

/**
 * Only for providers.<slug>. Use for the stub itself AND routes resolved via
 * that slug. Returns the effective native fields for comparison, not a patch:
 * preserve the original aliases on save. Empty fields mean no override;
 * undefined means reject the entire wire (never fall back to a lower alias).
 * model.api is a credential, not an endpoint.
 */
export function providerStubWire(slug: string, stub: Record<string, unknown>): { base_url: string; api_mode: string } | undefined {
  const urls = [stub.api, stub.url, stub.base_url].filter(v => v !== undefined && v !== '').map(endpointIdentity)
  const modes = [stub.api_mode, stub.transport].filter(v => v !== undefined && v !== '')
  if (urls.includes(undefined) || !modes.every(safeStubMode) || new Set(urls).size > 1 || new Set(modes).size > 1) return
  if (Object.entries(stub).some(([key, value]) => isWireAlias(key) && !['api', 'url', 'transport'].includes(key) && value !== '')) return
  const wire = { base_url: urls[0] ?? '', api_mode: modes[0] ?? '' }
  if (!hasForeignWire('fallback', slug.trim().toLowerCase().replace(/^custom:/, ''), wire)) return wire
}

// A legacy pack can already name the selected provider while retaining the
// previous provider's wire. Explicit reselection must repair that case too.
export function hasForeignWire(kind: RouteKind, provider: string, route: object): boolean {
  const p = provider.toLowerCase()
  if (kind === 'model' && 'model' in route && route.model) return true
  if ('daybreak' in route && route.daybreak === true && p !== 'openai-codex') return true
  if (Object.entries(route).some(([key, v]) => v != null && v !== '' && isWireAlias(key))) return true
  if ('base_url' in route && route.base_url !== '') {
    const url = endpointIdentity(route.base_url)
    if (!url) return true
    const host = new URL(url).hostname
    const owners = host.endsWith('.googleapis.com') ? GOOGLE : HOSTS.get(host)
    if (owners && !owners.includes(p) && p !== 'custom' && p !== 'local') return true
  }
  if (!('api_mode' in route) || route.api_mode === '') return false
  const mode = route.api_mode
  if (typeof mode !== 'string' || !/^[a-z][a-z0-9_]*$/.test(mode)) return true
  if (CODEX.includes(p)) return mode !== 'codex_responses'
  if (GOOGLE.includes(p)) return !['chat_completions', 'google_genai', 'gemini', 'google_generative_ai'].includes(mode)
  if (OPENAI.includes(p)) return !['chat_completions', 'codex_responses', 'responses'].includes(mode)
  if (ANTHROPIC.includes(p)) return mode !== 'anthropic_messages'
  return mode === 'codex_responses' && [...HOSTS.values()].some(owners => owners.includes(p))
}

function freshRoute<K extends keyof Routes>(kind: K, current: Routes[K]) {
  // These sections are merged by older writers. Omission would keep the old wire.
  const patchable = kind === 'model' || kind === 'auxiliary' || kind === 'delegation'
  return { ...portableFields(kind, current), ...(patchable ? { base_url: '', api_mode: '' } : {}) }
}

export function bindRoute<K extends keyof Routes>(kind: K, current: Routes[K], pick: ModelSelection): Routes[K] {
  const route = explicitRoute(pick.provider, pick.model)
  if (!route) return current
  const keep = typeof current.provider === 'string' && current.provider.trim() === route.provider &&
    !hasForeignWire(kind, route.provider, current)
  const next = keep ? current : freshRoute(kind, current)
  return {
    ...next,
    provider: route.provider,
    ...(kind === 'model' ? { default: route.model } : { model: route.model }),
    ...(pick.reasoning_effort !== undefined ? { reasoning_effort: pick.reasoning_effort } : {}),
    ...(kind === 'option' && pick.service_tier !== undefined ? { service_tier: pick.service_tier } : {})
  } as Routes[K]
}

export function resetRoute<K extends 'auxiliary' | 'delegation'>(kind: K, current: Routes[K]): Routes[K] {
  return {
    ...freshRoute(kind, current), provider: kind === 'auxiliary' ? 'auto' : '', model: '',
    ...('reasoning_effort' in current ? { reasoning_effort: '' } : {})
  } as Routes[K]
}

// A manual endpoint change, even under the same slug, is not permission to
// redirect a key. Never carry an implicit protocol across a new URL either.
export function editWire<K extends 'model' | 'auxiliary' | 'delegation' | 'fallback'>(
  kind: K, current: Routes[K], patch: { base_url?: unknown; api_mode?: unknown }
): Routes[K] {
  const priorMode = 'api_mode' in current ? current.api_mode : ''
  const url = typeof patch.base_url === 'string' ? patch.base_url : current.base_url
  const moved = (url ?? '') !== (current.base_url ?? '')
  const mode = typeof patch.api_mode === 'string' ? patch.api_mode : moved ? '' : priorMode
  if (!moved && (mode ?? '') === (priorMode ?? '')) return current
  const identity = kind === 'model' ? { default: (current as ModelSectionConfig).default } : { model: current.model }
  return {
    ...portableFields(kind, current), provider: current.provider, ...identity,
    ...('reasoning_effort' in current ? { reasoning_effort: current.reasoning_effort } : {}),
    base_url: url ?? '', api_mode: mode ?? ''
  } as Routes[K]
}
