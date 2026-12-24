import { bindRoute, endpointIdentity, explicitRoute, hasForeignWire, isWireAlias, providerStubWire, resetRoute, type RouteKind } from './model-route'
import { AUX_GLOBAL_KEYS, deepClone, isPlainObject, stripSecrets } from './pack-utils'
import type { AuxSlotConfig, DelegationConfig, ModelMatrixPack, PackScope, PlaneKey } from './types'

type Row = Record<string, unknown>
type Sections = Partial<Record<PlaneKey, unknown>>
type Entry = { kind: RouteKind | 'stub'; row: Row; name: string }

// Compare identities, not array offsets for named routes, and never key by model ID.
// Include flattened MoA mirrors and provider stubs, which are not picker slots.
function routes(doc: Sections, scope?: PackScope, strict = false) {
  const entries = new Map<string, Entry>()
  const section = (key: PlaneKey) => !scope || scope[key] ? doc[key] : undefined
  function list(value: unknown): Row[] {
    if (value == null) return []
    if (Array.isArray(value) && value.every(isPlainObject)) return value
    if (strict) throw new Error('Invalid route or fallback list. Check each model and provider.')
    return []
  }
  function add(kind: Entry['kind'], row: unknown, ...path: string[]) {
    if (!isPlainObject(row)) {
      if (strict && row !== undefined) throw new Error(`Invalid ${kind} route.`)
      return
    }
    const key = JSON.stringify(path)
    if (strict && entries.has(key)) throw new Error('Ambiguous named model route.')
    entries.set(key, { kind, row, name: path[path.length - 1] })
    for (const chain of ['fallback_chain', 'fallback_providers']) {
      list(row[chain]).forEach((fb, i) => add('fallback', fb, ...path, chain, String(i)))
    }
  }
  add('model', section('model'), 'model')
  list(section('fallback_providers')).forEach((fb, i) => add('fallback', fb, 'fallback_providers', String(i)))
  for (const plane of ['auxiliary', 'providers'] as const) {
    const rows = section(plane)
    if (!isPlainObject(rows)) {
      if (strict && rows !== undefined) throw new Error(`Invalid ${plane} routes.`)
      continue
    }
    for (const [key, value] of Object.entries(rows)) {
      if (plane === 'auxiliary' && AUX_GLOBAL_KEYS.has(key)) continue
      add(plane === 'providers' ? 'stub' : 'auxiliary', value, plane, key)
    }
  }
  const delegation = section('delegation')
  add('delegation', delegation, 'delegation')
  const backends = isPlainObject(delegation) ? delegation.backends : undefined
  const mm = isPlainObject(backends) ? backends.model_map : undefined
  if (strict && ((backends !== undefined && !isPlainObject(backends)) || (mm !== undefined && !isPlainObject(mm)))) {
    throw new Error('Invalid delegation route map.')
  }
  if (isPlainObject(mm)) {
    const options = (block: Row, ...path: string[]) => list(block.options).forEach(o =>
      add('option', o, 'delegation', ...path, 'options', String(o.name ?? '').trim()))
    options(mm)
    for (const preset of list(mm.presets)) options(preset, 'presets', String(preset.name ?? '').trim())
  }
  const moa = section('moa')
  if (isPlainObject(moa)) {
    const block = (row: Row, ...path: string[]) => {
      add('moa', row.aggregator, 'moa', ...path, 'aggregator')
      list(row.reference_models).forEach((ref, i) => add('moa', ref, 'moa', ...path, 'reference_models', String(i)))
    }
    block(moa)
    if (isPlainObject(moa.presets)) for (const [key, preset] of Object.entries(moa.presets)) {
      if (isPlainObject(preset)) block(preset, 'presets', key)
    }
  }
  return entries
}

const provider = (row: Row) => String(row.provider ?? '').trim() || 'auto'
const endpoint = (value: unknown) => endpointIdentity(value) ?? String(value ?? '')

function invalidWire({ kind, row, name }: Entry): boolean {
  if (kind !== 'stub') return hasForeignWire(kind, provider(row), row)
  return !providerStubWire(name, row)
}

const urlKeys = ['api', 'url', 'base_url']
const modeKeys = ['api_mode', 'transport']

// api and transport are private on a model, but native wire fields on a
// provider stub. Never grant that exception to a nested or malformed value.
export function safeStubAlias(slug: string, row: Row, field: string): boolean {
  return ['api', 'url', 'transport'].includes(field) && Boolean(providerStubWire(slug, row))
}

export function mergeStub(slug: string, prior: Row, patch: Row): Row {
  const old = providerStubWire(slug, prior), next = providerStubWire(slug, patch)
  if (!old || !next) throw new Error('Invalid provider endpoint or transport alias.')
  const merged = { ...prior, ...patch }
  const moved = urlKeys.some(k => k in patch) && endpoint(old.base_url) !== endpoint(next.base_url)
  const modeChanged = modeKeys.some(k => k in patch) && old.api_mode !== next.api_mode
  // Replace only the changed alias family. A URL patch does not reset the
  // transport; equivalent aliases retain the target's spelling.
  for (const key of [...urlKeys, ...modeKeys]) {
    const changed = modeKeys.includes(key) ? modeChanged : moved
    const source = changed ? patch : prior
    if (key in source) merged[key] = source[key]
    else delete merged[key]
  }
  return merged
}

// Match core.diff_engine._fallback_route_key, not the looser wire equivalence.
function fallbackKey(row: Row): string {
  return JSON.stringify([String(row.provider ?? '').trim(), String(row.model ?? '').trim(),
    String(row.base_url ?? '').trim().replace(/\/+$/, '')])
}

// Resolve locally only: a target key belongs to one unambiguous route, never
// to a matching model name, a new array position or a different transport.
export function mergeFallbacks(previous: unknown, incoming: unknown[], mode: unknown): unknown[] {
  const prior = previous ?? []
  if (!Array.isArray(prior) || !prior.every(isPlainObject) || !incoming.every(isPlainObject)) {
    throw new Error('Invalid fallback list. Check each model and provider.')
  }
  const patch = mode === 'patch'
  const result: Row[] = patch ? deepClone(prior) : []
  const positions = new Map<string, number>()
  const keyed = new Set<string>()
  for (const [index, row] of prior.entries()) {
    const key = fallbackKey(row)
    if (keyed.has(key) || (positions.has(key) && row.api_key)) throw new Error('Ambiguous fallback credential.')
    if (row.api_key) keyed.add(key)
    positions.set(key, index)
  }
  const restored = new Set<string>()
  for (const row of stripSecrets(incoming)) {
    const key = fallbackKey(row)
    const index = positions.get(key)
    const slot = patch && index !== undefined ? index : result.length
    if (keyed.has(key)) {
      const old = prior[slot]
      if (index !== slot || restored.has(key) || typeof old.api_key !== 'string' ||
          (row.api_key && row.api_key !== old.api_key) || endpoint(old.base_url) !== endpoint(row.base_url) ||
          (old.api_mode || '') !== (row.api_mode || '')) throw new Error('Cannot move or duplicate a fallback credential.')
      row.api_key = old.api_key
      restored.add(key)
    } else if (row.api_key === '') delete row.api_key
    result[slot] = row
    if (patch) positions.set(key, slot)
  }
  if (!patch && restored.size !== keyed.size) throw new Error('Cannot remove a local fallback credential.')
  return result
}

// Check the unnormalized selection as well as validatePack: normalization may
// erase malformed rows, fill in defaults or project only a subset of fields.
export function checkRouteInputs(pack: ModelMatrixPack): void {
  for (const entry of routes(pack, pack.scope, true).values()) {
    const { kind, row } = entry
    const key = kind === 'model' ? 'default' : 'model'
    if (invalidWire(entry)) throw new Error(`Incompatible ${kind} provider, endpoint or transport. Reselect the model.`)
    if (kind === 'stub') continue
    if (['provider', key].some(k => k in row && typeof row[k] !== 'string')) throw new Error('Invalid model or provider.')
    if (explicitRoute(row.provider, row[key])) continue
    const tuning = !(key in row) && !('provider' in row) && ['model', 'auxiliary', 'delegation'].includes(kind)
    const reset = (kind === 'auxiliary' || kind === 'delegation') && (row.provider === 'auto' || row.provider === '') && !row[key]
    if ((!tuning && !reset) || row.base_url || row.api_mode) throw new Error(`Select both model and provider for ${kind}.`)
  }
}

// Tier B must replace the destination in a single command. Retain operational
// fields, never an old provider's extras or implicit transport defaults.
export function mergeRoute(kind: 'model' | 'auxiliary' | 'delegation' | 'option', old: Row, patch: Row, replace = false): Row {
  const pick = explicitRoute(patch.provider, kind === 'model' ? patch.default : patch.model)
  const reset = !pick && 'provider' in patch && (kind === 'auxiliary' || kind === 'delegation')
  let base = old
  if (replace && (pick || reset)) base = {}
  else if (reset) base = resetRoute(kind, old as AuxSlotConfig | DelegationConfig)
  else if (pick && provider(old) !== pick.provider) base = bindRoute(kind, old, pick)
  const next = { ...base, ...patch }
  if (reset) next.model = ''
  if ('base_url' in patch && endpoint(old.base_url) !== endpoint(patch.base_url) && !('api_mode' in patch) && old.api_mode) {
    next.api_mode = ''
  }
  if (!next.api_key && old.api_key && provider(old) === provider(next) && endpoint(old.base_url) === endpoint(next.base_url) &&
      (old.api_mode || '') === (next.api_mode || '')) next.api_key = old.api_key
  if (!next.api_key) delete next.api_key
  return next
}

export function protectedConfigKey(key: string): boolean {
  const id = key.toLowerCase().replace(/[^a-z0-9]/g, '')
  return /^(key|passwd|jwt|passphrase|credentials|cookie|keyenv|apikeyenv)$|^(auth|oauth|bearer)|(?:apikey|token|password|secret|credential|authorization|auth|headers?|privatekey|agentkey|accesskey)$/.test(id) ||
    /[_-]key$/i.test(key) || isWireAlias(key)
}

function bound(row: Row, stub?: string, nested = false): boolean {
  return Object.entries(row).some(([key, value]) => {
    if (!nested && (key === 'backends' || (['fallback_chain', 'fallback_providers'].includes(key) && Array.isArray(value)))) return false
    if (stub && safeStubAlias(stub, row, key)) return false
    // Match Python's _credential_overrides. An empty default is not a key;
    // a mask, template, or nonempty headers mapping is still a binding.
    if (protectedConfigKey(key)) return value !== '' && value !== null &&
      !(Array.isArray(value) && !value.length) && !(isPlainObject(value) && !Object.keys(value).length)
    if (Array.isArray(value)) return value.some(item => isPlainObject(item) && bound(item, undefined, true))
    return isPlainObject(value) && bound(value, undefined, true)
  })
}

const hasBindings = (entry: Entry) => bound(entry.row, entry.kind === 'stub' ? entry.name : undefined)
const slug = (name: string) => name.trim().toLowerCase().replace(/^custom:/, '')

function namedProvider(entry: Entry, config: Sections): Row | undefined {
  if (entry.kind === 'stub' || !isPlainObject(config.providers)) return
  const id = slug(provider(entry.row))
  const names = Object.keys(config.providers).filter(name => slug(name) === id)
  if (names.length > 1) throw new Error('Ambiguous provider stub. Resolve duplicate aliases on the target.')
  const value = names.length ? config.providers[names[0]] : undefined
  if (isPlainObject(value)) return value
}

function destination(entry: Entry, config: Sections) {
  const { kind, row, name } = entry
  if (kind === 'stub') {
    const wire = providerStubWire(name, row)
    return wire && JSON.stringify([name, endpoint(wire.base_url), wire.api_mode])
  }
  const stub = namedProvider(entry, config)
  const inherited = stub && providerStubWire(provider(row), stub)
  if (stub && !inherited) return undefined
  return JSON.stringify([provider(row), endpoint(row.base_url), row.api_mode || '',
    endpoint(row.base_url || inherited?.base_url), row.api_mode || inherited?.api_mode || ''])
}

// A change to a stub can redirect even a route outside the selected planes.
// Only a guarded Tier A can decide about credentials hidden by its projection.
export function checkDestinations(before: Sections, after: Sections, tier: 'A' | 'B', pack: ModelMatrixPack, preview?: Sections): boolean {
  const selected = routes(pack, pack.scope)
  const prior = routes(before)
  const proposed = routes(after)
  const observed = preview && { ...before, ...preview }
  const actual = observed && routes(observed)
  let changed = false
  for (const key of new Set([...prior.keys(), ...proposed.keys()])) {
    const a = prior.get(key), b = proposed.get(key)
    const previous = a && destination(a, before), next = b && destination(b, after)
    const entry = b ?? a!
    const model = entry.kind === 'model' ? 'default' : 'model'
    if (b && (selected.has(key) || previous !== next || !a || a.row[model] !== b.row[model]) && (!next || invalidWire(b))) {
      throw new Error('Cannot inherit an incompatible provider endpoint or transport.')
    }
    if (a && b && previous === next) continue
    if ((!a || !b) && provider(entry.row) === 'auto' && !entry.row.base_url && !entry.row.api_mode && entry.kind !== 'stub' && !hasBindings(entry)) continue
    changed = true
    if (actual && observed) {
      const found = actual.get(key)
      if (Boolean(found) !== Boolean(b) || (b && found && (
        destination(found, observed) !== next || (found.row[model] || '') !== (b.row[model] || '') ||
        invalidWire(found) || (a && provider(a.row) !== provider(found.row) && hasBindings(found))
      ))) throw new Error('Target preview did not confirm a clean model and provider transition.')
    }
    const stub = b && namedProvider(b, after)
    const wire = b && stub && providerStubWire(provider(b.row), stub)
    if (b && stub && bound(stub, provider(b.row)) && (!wire ||
        (b.row.base_url && endpoint(b.row.base_url) !== wire.base_url) || (b.row.api_mode && b.row.api_mode !== wire.api_mode))) {
      throw new Error('Cannot redirect provider credentials via a route override.')
    }
    if (a && b && provider(a.row) !== provider(b.row)) {
      const priorStub = namedProvider(a, before)
      const oldUrl = a.row.base_url || (priorStub && providerStubWire(provider(a.row), priorStub)?.base_url)
      if (oldUrl && endpoint(oldUrl) === endpoint(b.row.base_url || wire?.base_url)) {
        throw new Error('Cannot carry an endpoint to a different provider.')
      }
    }
    if (tier === 'B' && ((a && hasBindings(a)) || (b && hasBindings(b)))) {
      throw new Error('Tier B cannot change provider or endpoint with credentials or redacted values.')
    }
  }
  return changed
}

// Overlay only local symbolic bindings. The server owns every other field;
// in particular never spread a stale pack or a whole cached slot over it.
export function restoreLocalBindings(server: ModelMatrixPack, local: ModelMatrixPack, raw: ModelMatrixPack): ModelMatrixPack {
  if (server.name !== local.name || (server.source_hint && local.source_hint && server.source_hint !== local.source_hint)) return server
  // An explicit key mask is not an absent env reference. Normalization removes
  // masks, so check the original reply without copying any values from it.
  const original = routes(raw, server.scope)
  const cached = routes(local, local.scope)
  const incoming = routes(server, server.scope)
  let compatible = cached.size === incoming.size
  const bindings = ['api_key', 'key_env', 'api_key_env']
  for (const [path, current] of incoming) {
    const previous = cached.get(path)
    const { row, kind } = current
    const key = kind === 'model' ? 'default' : 'model'
    const wire = destination(current, server)
    if (!previous || previous.row[key] !== row[key] || invalidWire(previous) || invalidWire(current) ||
        !wire || destination(previous, local) !== wire) {
      compatible = false
      continue
    }
    if (kind !== 'stub' && !explicitRoute(row.provider, row[key])) continue
    const reply = original.get(path)
    if (!reply) continue
    const present = Object.fromEntries(Object.entries(reply.row).filter(([k, v]) => !(bindings.includes(k) && v === '')))
    if (bound(present, kind === 'stub' ? current.name : undefined)) continue
    for (const field of bindings) {
      const value = previous.row[field]
      const pattern = field === 'api_key' ? /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/ : /^[A-Za-z_][A-Za-z0-9_]*$/
      if (typeof value === 'string' && pattern.test(value)) row[field] = value
    }
  }
  if (compatible && !server.source_hint) server.source_hint = local.source_hint
  return server
}
