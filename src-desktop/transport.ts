import {
  catalogProviderMatches,
  host,
  type ModelOptionsResult,
  type PluginContext,
  type PluginProfileRoute,
  randomUuid
} from '@hermes/plugin-sdk'

import {
  AUX_GLOBAL_KEYS,
  buildFlattenedMoaFields,
  buildStructuralDiff,
  collectPackProviders,
  computeTargetPackView,
  deepClone,
  defaultScope,
  isPlainObject,
  normalizeAuxiliary,
  normalizeDelegation,
  normalizeMoa,
  normalizePack,
  sanitizeProviderStubs,
  stripSecrets,
  summarizePack,
  validatePack
} from './pack-utils'
import type {
  AuxSlotConfig,
  FleetTarget,
  ModelMatrixPack,
  PackScope,
  PackSummary,
  PlaneKey,
  PreflightIssue,
  PushTargetDecision,
  PushTargetOutcome,
  RollbackSnapshot,
  TargetGroup,
  TargetInspection
} from './types'

const MAX_CONCURRENT_PER_CONNECTION = 3
const TARGET_GROUPS_STORAGE_KEY = 'target_groups'
const ACTIVE_PACK_STORAGE_KEY = 'active_pack_name'

const PRESERVED_SECRET_FIELDS = new Set([
  'api_key',
  'token',
  'secret',
  'password',
  'client_secret',
  'private_key',
  'access_token',
  'refresh_token',
  'auth_token'
])

function isMethodNotFoundError(err: unknown): boolean {
  if (!err) return false
  const anyErr = err as { code?: unknown; message?: unknown }
  if (anyErr.code === -32601) return true
  const msg = String(anyErr.message ?? err).toLowerCase()
  return msg.includes('-32601') || msg.includes('method not found') || msg.includes('unknown method')
}

function isManagedLockError(err: unknown): boolean {
  if (!err) return false
  const anyErr = err as { code?: unknown; message?: unknown }
  if (anyErr.code === 4030) return true
  const msg = String(anyErr.message ?? err).toLowerCase()
  return msg.includes('4030') || msg.includes('managed') || msg.includes('locked')
}

function resolveRouteArg(route: PluginProfileRoute): PluginProfileRoute | string {
  if (typeof window !== 'undefined' && !('hermesDesktop' in window) && route.mode === 'local') {
    return route.targetProfile
  }
  return route
}

async function retainRouteSocket(
  route: PluginProfileRoute,
  options?: { spawnPriority?: 'background' | 'foreground' }
): Promise<() => void> {
  if (typeof host.retainProfileSocket !== 'function') {
    return () => {}
  }
  const res = await host.retainProfileSocket(resolveRouteArg(route), options)
  return typeof res === 'function' ? res : () => {}
}

async function fetchCliJsonConfig(
  route: PluginProfileRoute,
  options?: { spawnPriority?: 'background' | 'foreground' }
): Promise<Record<string, unknown> | null> {
  const sections = ['auxiliary', 'delegation', 'moa', 'model'] as const
  const combined: Record<string, unknown> = {}
  let foundAny = false
  const routeArg = resolveRouteArg(route)

  await Promise.all(
    sections.map(async section => {
      try {
        const res = await host.requestProfile<{
          code?: number
          output?: string
          stdout?: string
          blocked?: boolean
        }>(
          routeArg,
          'cli.exec',
          { argv: ['-p', route.targetProfile, 'config', 'get', section, '--json'] },
          15_000,
          options
        )
        const text = typeof res?.output === 'string' ? res.output : typeof res?.stdout === 'string' ? res.stdout : ''
        if (res?.blocked || res?.code !== 0 || !text) return
        const raw = text.trim()
        const objStart = raw.indexOf('{')
        const arrStart = raw.indexOf('[')
        let start = -1
        if (objStart >= 0 && arrStart >= 0) start = Math.min(objStart, arrStart)
        else start = Math.max(objStart, arrStart)
        if (start < 0) return
        const parsed = JSON.parse(raw.slice(start))
        if (parsed !== null && parsed !== undefined) {
          combined[section] = parsed
          foundAny = true
        }
      } catch {
        // Section may be unset or CLI unavailable
      }
    })
  )

  return foundAny ? combined : null
}

export function findPreferredTarget(
  targets: FleetTarget[],
  activeConnId?: string | null,
  activeProfile?: string | null
): FleetTarget | null {
  if (!targets.length) return null
  const conn = activeConnId || 'local'
  const prof = activeProfile || 'default'
  const reachable = targets.filter(t => t.reachable)
  const pool = reachable.length > 0 ? reachable : targets

  return (
    pool.find(t => t.connectionId === conn && t.targetProfile === prof) ??
    pool.find(t => t.connectionId === 'local' && t.targetProfile === prof) ??
    pool.find(t => t.connectionId === 'local' && t.targetProfile === 'default') ??
    pool.find(t => t.connectionId === 'local') ??
    pool[0] ??
    null
  )
}

export async function inspectFleetTargetsBatched(
  targets: FleetTarget[],
  activeConnId?: string | null,
  activeProfile?: string | null,
  maxConcurrency = 4
): Promise<TargetInspection[]> {
  if (targets.length === 0) return []
  const preferred = findPreferredTarget(targets, activeConnId, activeProfile)
  const preferredKey = preferred?.key ?? ''

  const indexed = targets.map((target, index) => ({
    target,
    index,
    priority:
      target.key === preferredKey
        ? 0
        : target.connectionId === 'local' || target.connectionKind === 'local'
          ? 1
          : 2
  }))
  indexed.sort((a, b) => a.priority - b.priority || a.index - b.index)

  const results: TargetInspection[] = new Array(targets.length)
  let cursor = 0
  const workerCount = Math.min(Math.max(1, maxConcurrency), indexed.length)

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < indexed.length) {
      const item = indexed[cursor]
      cursor += 1
      results[item.index] = await inspectTarget(item.target, {
        foreground: item.target.key === preferredKey
      })
    }
  })

  await Promise.all(workers)
  return results
}

export async function discoverFleetTargets(): Promise<{
  targets: FleetTarget[]
  unreachableSources: Array<{ connectionId: string; label: string; error?: string }>
}> {
  const [connections, roster, routes] = await Promise.all([
    typeof host.connections === 'function'
      ? host.connections().catch(() => [{ id: 'local', label: 'This device', kind: 'local', primary: true }])
      : Promise.resolve([{ id: 'local', label: 'This device', kind: 'local', primary: true }]),
    typeof host.agents === 'function' ? host.agents().catch(() => null) : Promise.resolve(null),
    typeof host.profileRoutes === 'function'
      ? host.profileRoutes().catch(() => null)
      : Promise.resolve(null)
  ])

  const connMap = new Map(connections.map(c => [c.id, c]))
  const rosterByKey = new Map(
    (roster?.agents ?? []).map(a => [`${a.connectionId}::${a.targetProfile || a.profile}`, a])
  )
  const sourceStatus = new Map((roster?.sources ?? []).map(s => [s.connectionId, s]))

  let resolvedRoutes: PluginProfileRoute[] = routes ?? []
  if (!resolvedRoutes.length) {
    const listed = await host.profiles.list().catch(() => ({ profiles: [{ name: 'default' }] }))
    resolvedRoutes = (listed.profiles ?? [{ name: 'default' }]).map(p => ({
      connectionId: 'local',
      mode: 'local' as const,
      profile: p.name,
      targetProfile: p.name
    }))
  }

  const seen = new Set<string>()
  const targets: FleetTarget[] = []

  for (const route of resolvedRoutes) {
    const key = `${route.connectionId}::${route.targetProfile}`
    if (seen.has(key)) continue
    seen.add(key)
    const conn = connMap.get(route.connectionId)
    const rosterEntry = rosterByKey.get(key)
    const srcState = sourceStatus.get(route.connectionId)
    const reachable =
      rosterEntry?.reachable !== false && (srcState ? srcState.reachable !== false : true)
    const handle =
      rosterEntry?.handle ||
      `@${route.targetProfile}-${(conn?.label || route.connectionId).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    targets.push({
      key,
      connectionId: route.connectionId,
      connectionLabel: conn?.label || rosterEntry?.connectionLabel || route.connectionId,
      connectionKind: conn?.kind || rosterEntry?.connectionKind || (route.mode === 'remote' ? 'remote' : 'local'),
      profile: route.profile,
      targetProfile: route.targetProfile,
      handle,
      displayName:
        rosterEntry?.profileMetadata?.display_name ||
        rosterEntry?.profileMetadata?.title ||
        route.targetProfile,
      reachable,
      unreachableReason: !reachable ? srcState?.error || 'Machine unreachable' : undefined,
      primary: route.primary,
      route
    })
  }

  // Also include unreachable roster agents if any weren't in profileRoutes
  for (const agent of roster?.agents ?? []) {
    const tp = agent.targetProfile || agent.profile
    const key = `${agent.connectionId}::${tp}`
    if (seen.has(key)) continue
    seen.add(key)
    const srcState = sourceStatus.get(agent.connectionId)
    targets.push({
      key,
      connectionId: agent.connectionId,
      connectionLabel: agent.connectionLabel,
      connectionKind: agent.connectionKind,
      profile: agent.profile,
      targetProfile: tp,
      handle: agent.handle,
      displayName: agent.profileMetadata?.display_name || agent.profileMetadata?.title || tp,
      reachable: false,
      unreachableReason: srcState?.error || 'Target offline or sleeping',
      route: {
        connectionId: agent.connectionId,
        mode: agent.connectionKind === 'local' ? 'local' : 'remote',
        profile: agent.profile,
        targetProfile: tp
      }
    })
  }

  const unreachableSources = (roster?.sources ?? [])
    .filter(s => !s.reachable)
    .map(s => ({ connectionId: s.connectionId, label: s.label, error: s.error }))

  return { targets, unreachableSources }
}

export async function inspectTarget(
  target: FleetTarget,
  opts?: { foreground?: boolean }
): Promise<TargetInspection> {
  if (!target.reachable) {
    return {
      target,
      ok: false,
      error: target.unreachableReason || 'Target unreachable',
      tier: 'B',
      mtime: 0,
      rawConfig: {},
      normalizedAux: normalizeAuxiliary({}),
      normalizedDelegation: normalizeDelegation({}),
      normalizedMoa: normalizeMoa({}),
      authenticatedProviders: [],
      catalogProviders: [],
      advancedDelegationActive: false,
      availableProfilesOnMachine: [],
      managedError: null,
      lockedSections: [],
      preflightIssues: [
        {
          severity: 'error',
          code: 'unreachable',
          message: target.unreachableReason || `${target.handle} is offline or unreachable.`
        }
      ]
    }
  }

  const reqOpts = opts?.foreground ? { spawnPriority: 'foreground' as const } : undefined
  const routeArg = resolveRouteArg(target.route)
  const fullTimeout = opts?.foreground ? 25_000 : 15_000
  const optsTimeout = opts?.foreground ? 15_000 : 8_000

  const release = await retainRouteSocket(target.route, reqOpts)
  try {
    const [fullRes, mtimeRes, modelOptsRes, runtimeRes, pingRes] = await Promise.all([
      host.requestProfile<{ config?: Record<string, unknown> }>(
        routeArg,
        'config.get',
        { key: 'full' },
        fullTimeout,
        reqOpts
      ),
      host
        .requestProfile<{ mtime?: number }>(routeArg, 'config.get', { key: 'mtime' }, 10_000, reqOpts)
        .catch(() => null),
      host
        .requestProfile<ModelOptionsResult>(
          routeArg,
          'model.options',
          { explicit_only: true },
          optsTimeout,
          reqOpts
        )
        .catch(() => null),
      host
        .requestProfile<{ capabilities?: string[]; plugins?: unknown }>(
          routeArg,
          'runtime.describe',
          {},
          5_000,
          reqOpts
        )
        .catch(() => null),
      host
        .requestProfile<{
          ok?: boolean
          profile?: string
          advanced_delegation_active?: boolean
          supports_file_tooling?: boolean
        }>(
          routeArg,
          'plugin.fleet-model-matrix.ping',
          { profile: target.targetProfile },
          5_000,
          reqOpts
        )
        .catch(() => null)
    ])

    const rawConfig = isPlainObject(fullRes?.config) ? fullRes.config : {}
    let mtime = typeof mtimeRes?.mtime === 'number' ? mtimeRes.mtime : 0
    let safeConfig = stripSecrets(rawConfig)

    // Optional Tier-A rich inspection for managed/locked & profile state
    type TierAInspectResult = {
      ok?: boolean
      profile?: string
      mtime?: number
      auxiliary?: unknown
      delegation?: Record<string, unknown> & { advanced_delegation_active?: boolean }
      moa?: unknown
      model?: unknown
      fallback_providers?: unknown
      providers?: unknown
      managed?: string | null
      locked_sections?: string[]
      advanced_delegation_active?: boolean
    }
    let tierAState: TierAInspectResult | null = null
    const hasPluginRpc = Boolean(
      pingRes?.ok && (!pingRes.profile || pingRes.profile === target.targetProfile)
    )
    if (hasPluginRpc) {
      const candidate = await host
        .requestProfile<TierAInspectResult>(
          routeArg,
          'plugin.fleet-model-matrix.inspect_profile',
          { profile: target.targetProfile },
          10_000,
          reqOpts
        )
        .catch(() => null)
      if (candidate?.ok && (!candidate.profile || candidate.profile === target.targetProfile)) {
        tierAState = candidate
      }
    }

    if (tierAState) {
      if (typeof tierAState.mtime === 'number') mtime = tierAState.mtime
      const tierASections: Record<string, unknown> = {}
      for (const sec of ['auxiliary', 'delegation', 'moa', 'model', 'fallback_providers', 'providers'] as const) {
        if (tierAState[sec] !== undefined) {
          tierASections[sec] = tierAState[sec]
        }
      }
      safeConfig = { ...safeConfig, ...stripSecrets(tierASections) }
    } else if (!('auxiliary' in safeConfig) && !('delegation' in safeConfig) && !('moa' in safeConfig)) {
      // Tier-B fallback: gateway config.get(full) omits auxiliary/delegation/moa; read masked cli config get <section> --json
      const cliCfg = await fetchCliJsonConfig(target.route, reqOpts)
      if (cliCfg) {
        safeConfig = { ...safeConfig, ...stripSecrets(cliCfg) }
      }
    }

    const catalogProviders = (modelOptsRes?.providers ?? []).map(p => ({
      slug: p.slug,
      name: p.name,
      aliases: p.aliases,
      configured: p.configured,
      auth_type: p.auth_type
    }))

    const authenticatedProviders = catalogProviders
      .filter(p => p.configured !== false)
      .map(p => p.slug)

    const pluginsCfg = isPlainObject(rawConfig.plugins) ? rawConfig.plugins : {}
    const pluginEntries = isPlainObject(pluginsCfg.entries) ? pluginsCfg.entries : {}
    const runtimePluginList = Array.isArray(runtimeRes?.plugins) ? runtimeRes.plugins : []
    const advEntry = pluginEntries['advanced-delegation']
    const advFromConfig = isPlainObject(advEntry) ? advEntry.enabled !== false : false
    const advFromRuntime = runtimePluginList.some(
      p => p === 'advanced-delegation' || (isPlainObject(p) && p.name === 'advanced-delegation' && p.enabled !== false)
    )
    const advancedDelegationActive = Boolean(
      pingRes?.advanced_delegation_active ||
        tierAState?.advanced_delegation_active ||
        tierAState?.delegation?.advanced_delegation_active ||
        advFromConfig ||
        advFromRuntime
    )

    // Extract primary model for display badge
    const rawModel = isPlainObject(safeConfig.model) ? safeConfig.model : {}
    if (typeof rawModel.default === 'string' && rawModel.default) {
      target.primaryModel = rawModel.default
    }

    return {
      target,
      ok: true,
      tier: hasPluginRpc ? 'A' : 'B',
      mtime,
      rawConfig: safeConfig,
      normalizedAux: normalizeAuxiliary(safeConfig.auxiliary),
      normalizedDelegation: normalizeDelegation(safeConfig.delegation),
      normalizedMoa: normalizeMoa(safeConfig.moa),
      authenticatedProviders,
      catalogProviders,
      advancedDelegationActive,
      availableProfilesOnMachine: [],
      managedError: tierAState?.managed ?? null,
      lockedSections: Array.isArray(tierAState?.locked_sections) ? tierAState.locked_sections : [],
      preflightIssues: []
    }
  } catch (err) {
    return {
      target,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      tier: 'B',
      mtime: 0,
      rawConfig: {},
      normalizedAux: normalizeAuxiliary({}),
      normalizedDelegation: normalizeDelegation({}),
      normalizedMoa: normalizeMoa({}),
      authenticatedProviders: [],
      catalogProviders: [],
      advancedDelegationActive: false,
      availableProfilesOnMachine: [],
      managedError: isManagedLockError(err) ? String(err) : null,
      lockedSections: [],
      preflightIssues: [
        {
          severity: 'error',
          code: isManagedLockError(err) ? 'managed_or_locked' : 'unreachable',
          message: err instanceof Error ? err.message : String(err)
        }
      ]
    }
  } finally {
    release()
  }
}

export function evaluateTargetPreflight(
  inspection: TargetInspection,
  pack: ModelMatrixPack,
  allTargetsOnMachine: string[],
  decision?: PushTargetDecision
): PreflightIssue[] {
  if (!inspection.ok) {
    return inspection.preflightIssues
  }
  const issues: PreflightIssue[] = []
  const { pack: effectivePack, effectiveScope } = computeTargetPackView(pack, decision)

  if (inspection.managedError) {
    issues.push({
      severity: 'error',
      code: 'managed_or_locked',
      message: inspection.managedError
    })
  }
  for (const sec of inspection.lockedSections) {
    if (effectiveScope[sec as PlaneKey]) {
      issues.push({
        severity: 'error',
        code: 'managed_or_locked',
        plane: sec as PlaneKey,
        canSkipPlane: sec as PlaneKey,
        message: `Section "${sec}" is locked by managed scope on ${inspection.target.handle}.`
      })
    }
  }

  // 1. Provider credentials check via catalogProviderMatches
  const usedProviders = collectPackProviders(effectivePack, effectiveScope)
  if (inspection.catalogProviders.length > 0) {
    for (const providerId of usedProviders) {
      const match = inspection.catalogProviders.find(cp => catalogProviderMatches(cp, providerId))
      if (!match || match.configured === false) {
        issues.push({
          severity: 'warning',
          code: 'missing_credentials',
          provider: providerId,
          message: `Provider "${providerId}" is not configured/authenticated on ${inspection.target.handle}.`
        })
      }
    }
  }

  // 2. Delegation backend availability check
  if (
    effectiveScope.delegation &&
    (effectivePack.delegation.backend === 'model_map' || effectivePack.delegation.backend === 'profile_routes') &&
    !inspection.advancedDelegationActive
  ) {
    issues.push({
      severity: 'warning',
      code: 'missing_advanced_delegation',
      plane: 'delegation',
      canSkipPlane: 'delegation',
      canKeepDefaultDelegation: true,
      message: `advanced-delegation plugin is not active on ${inspection.target.handle}; core will fail closed on delegate_task unless backend stays "default".`
    })
  }

  // 3. Profile routes existence check
  if (effectiveScope.delegation && effectivePack.delegation.backend === 'profile_routes') {
    const profileRoutes = effectivePack.delegation.backends?.profile_routes?.profiles ?? []
    for (const pr of profileRoutes) {
      if (allTargetsOnMachine.length > 0 && !allTargetsOnMachine.includes(pr.name)) {
        issues.push({
          severity: 'warning',
          code: 'missing_profile_route',
          plane: 'delegation',
          canSkipPlane: 'delegation',
          message: `Profile "${pr.name}" referenced by profile_routes does not exist on ${inspection.target.connectionLabel}.`
        })
      }
    }
  }

  // 4. Pack validation / thinking bounds
  for (const vIssue of validatePack(effectivePack)) {
    if (vIssue.severity === 'error' || vIssue.severity === 'warning') {
      issues.push({
        severity: vIssue.severity,
        code: 'thinking_bounds',
        message: vIssue.message
      })
    }
  }

  return issues
}

// Client-side persistence (backed by ctx.files + Tier-A local RPC when available)
const PACKS_INDEX_FILE = 'packs/index.json'
const SNAPSHOTS_INDEX_FILE = 'snapshots/index.json'

function toFlatDataFilename(relPath: string): string {
  if (relPath === PACKS_INDEX_FILE) return 'packs-index.json'
  if (relPath === SNAPSHOTS_INDEX_FILE) return 'snapshots-index.json'
  if (relPath.startsWith('packs/')) return `pack--${relPath.slice('packs/'.length)}`
  if (relPath.startsWith('snapshots/')) return `snap--${relPath.slice('snapshots/'.length)}`
  return relPath.replace(/\//g, '--')
}

async function readJsonFile<T>(ctx: PluginContext, relPath: string, fallback: T): Promise<T> {
  if (ctx.files) {
    const flat = toFlatDataFilename(relPath)
    if (typeof ctx.files.readText === 'function') {
      try {
        const res = await ctx.files.readText('data', flat)
        if (res?.ok && typeof res.text === 'string' && res.text.trim()) {
          return JSON.parse(res.text) as T
        }
      } catch {
        // Fall through to legacy read / ctx.storage
      }
    }
    if (typeof ctx.files.read === 'function') {
      try {
        const raw = await ctx.files.read('data', relPath)
        if (raw) return JSON.parse(raw) as T
      } catch {
        // Fall back to ctx.storage mirror (e.g. webapp browser mode)
      }
    }
  }
  return ctx.storage.get<T>(`files_fallback:${relPath}`, fallback)
}

async function writeJsonFile(ctx: PluginContext, relPath: string, data: unknown): Promise<void> {
  ctx.storage.set(`files_fallback:${relPath}`, data)
  if (!ctx.files) return
  const serialized = JSON.stringify(data, null, 2)
  const flat = toFlatDataFilename(relPath)
  if (typeof ctx.files.writeText === 'function') {
    try {
      const res = await ctx.files.writeText('data', flat, serialized)
      if (res?.ok) return
    } catch {
      // Fall through to legacy write
    }
  }
  if (typeof ctx.files.write === 'function') {
    try {
      await ctx.files.write('data', relPath, serialized)
    } catch {
      // Non-fatal in browser/webapp mode where ctx.files may reject nested writes
    }
  }
}

function normalizePackSummary(raw: unknown): PackSummary | null {
  if (!isPlainObject(raw)) return null
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name) return null
  const counts = isPlainObject(raw.counts) ? raw.counts : {}
  const rawScope = isPlainObject(raw.scope) ? raw.scope : {}
  const baseScope = defaultScope()
  const scope: PackScope = {
    auxiliary: typeof rawScope.auxiliary === 'boolean' ? rawScope.auxiliary : baseScope.auxiliary,
    delegation: typeof rawScope.delegation === 'boolean' ? rawScope.delegation : baseScope.delegation,
    moa: typeof rawScope.moa === 'boolean' ? rawScope.moa : baseScope.moa,
    model: typeof rawScope.model === 'boolean' ? rawScope.model : baseScope.model,
    fallback_providers:
      typeof rawScope.fallback_providers === 'boolean' ? rawScope.fallback_providers : baseScope.fallback_providers,
    providers: typeof rawScope.providers === 'boolean' ? rawScope.providers : baseScope.providers
  }

  const toCount = (primary: unknown, fallback: unknown): number => {
    const n = Number(primary ?? fallback ?? 0)
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0
  }

  return {
    name,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : name,
    description: typeof raw.description === 'string' ? raw.description : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
    source_hint: typeof raw.source_hint === 'string' ? raw.source_hint : '',
    scope,
    aux_configured_count: toCount(raw.aux_configured_count, counts.aux_slots),
    routes_count: toCount(raw.routes_count, counts.delegation_routes),
    moa_presets_count: toCount(raw.moa_presets_count, counts.moa_presets)
  }
}

export async function listStoredPacks(ctx: PluginContext): Promise<PackSummary[]> {
  const index = await readJsonFile<Record<string, unknown>>(ctx, PACKS_INDEX_FILE, {})
  const localPacks = Object.values(index)
    .map(normalizePackSummary)
    .filter((p): p is PackSummary => p !== null)

  // Also check active route Tier-A pack store if running
  try {
    const res = await host.request<{ packs?: unknown[] }>('plugin.fleet-model-matrix.list_packs', {}, 8_000)
    if (Array.isArray(res?.packs)) {
      const merged = new Map<string, PackSummary>()
      for (const p of localPacks) merged.set(p.name, p)
      for (const rawItem of res.packs) {
        const norm = normalizePackSummary(rawItem)
        if (norm) merged.set(norm.name, norm)
      }
      return [...merged.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    }
  } catch {
    // Tier-A backend optional
  }

  return localPacks.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

export async function loadStoredPack(ctx: PluginContext, name: string): Promise<ModelMatrixPack | null> {
  const raw = await readJsonFile<ModelMatrixPack | null>(ctx, `packs/${name}.json`, null)
  if (raw) return normalizePack(raw)

  // Fall back to Tier-A get_pack RPC if registered
  try {
    const res = await host.request<{ ok?: boolean; pack?: ModelMatrixPack }>(
      'plugin.fleet-model-matrix.get_pack',
      { name },
      8_000
    )
    if (res?.pack) return normalizePack(res.pack)
  } catch (err) {
    if (!isMethodNotFoundError(err)) {
      // Non-fatal: still fall back to ctx.rest
    }
  }

  if (typeof ctx.rest === 'function') {
    try {
      const restRes = await ctx.rest<{ ok?: boolean; pack?: ModelMatrixPack }>(
        `/packs/${encodeURIComponent(name)}`
      )
      if (restRes?.pack) return normalizePack(restRes.pack)
    } catch {
      // Dashboard API optional
    }
  }

  return null
}

export async function saveStoredPack(ctx: PluginContext, pack: ModelMatrixPack): Promise<ModelMatrixPack> {
  const clean = normalizePack({ ...pack, updated_at: new Date().toISOString() })
  await writeJsonFile(ctx, `packs/${clean.name}.json`, clean)
  const index = await readJsonFile<Record<string, PackSummary>>(ctx, PACKS_INDEX_FILE, {})
  index[clean.name] = summarizePack(clean)
  await writeJsonFile(ctx, PACKS_INDEX_FILE, index)

  try {
    await host.request('plugin.fleet-model-matrix.save_pack', { pack: clean, overwrite: true }, 8_000)
  } catch {
    // Tier-A backend optional
  }
  return clean
}

export async function deleteStoredPack(ctx: PluginContext, name: string): Promise<void> {
  const index = await readJsonFile<Record<string, unknown>>(ctx, PACKS_INDEX_FILE, {})
  delete index[name]
  await writeJsonFile(ctx, PACKS_INDEX_FILE, index)
  ctx.storage.remove(`files_fallback:packs/${name}.json`)
  const flat = toFlatDataFilename(`packs/${name}.json`)
  if (typeof ctx.files?.trash === 'function') {
    try {
      await ctx.files.trash('data', flat)
    } catch {
      // Ignore if absent or unsupported
    }
  } else if (typeof ctx.files?.delete === 'function') {
    try {
      await ctx.files.delete('data', `packs/${name}.json`)
    } catch {
      // Ignore if absent or unsupported
    }
  }
  try {
    await host.request('plugin.fleet-model-matrix.delete_pack', { name }, 8_000)
  } catch {
    // Tier-A backend optional
  }
}

export async function saveClientSnapshot(ctx: PluginContext, snap: RollbackSnapshot): Promise<void> {
  const sanitized: RollbackSnapshot = {
    ...snap,
    sections: stripSecrets(snap.sections)
  }
  await writeJsonFile(ctx, `snapshots/${sanitized.snapshot_id}.json`, sanitized)
  const index = await readJsonFile<RollbackSnapshot[]>(ctx, SNAPSHOTS_INDEX_FILE, [])
  const next = [sanitized, ...index.filter(s => s.snapshot_id !== sanitized.snapshot_id)].slice(0, 100)
  await writeJsonFile(ctx, SNAPSHOTS_INDEX_FILE, next)
}

export async function listAllSnapshots(
  ctx: PluginContext,
  targets: FleetTarget[]
): Promise<RollbackSnapshot[]> {
  const localList = await readJsonFile<RollbackSnapshot[]>(ctx, SNAPSHOTS_INDEX_FILE, [])
  const byId = new Map<string, RollbackSnapshot>(localList.map(s => [s.snapshot_id, s]))

  // Query reachable targets for Tier-A snapshots in bounded batches
  const reachable = targets.filter(t => t.reachable).slice(0, 12)
  await Promise.all(
    reachable.map(async target => {
      try {
        const res = await host.requestProfile<{ snapshots?: RollbackSnapshot[] }>(
          resolveRouteArg(target.route),
          'plugin.fleet-model-matrix.list_snapshots',
          { profile: target.targetProfile },
          8_000
        )
        for (const snap of res?.snapshots ?? []) {
          if (!byId.has(snap.snapshot_id)) {
            byId.set(snap.snapshot_id, {
              ...snap,
              connection_id: target.connectionId,
              handle: target.handle,
              tier: 'A'
            })
          }
        }
      } catch {
        // Target may be Tier-B
      }
    })
  )

  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export function loadTargetGroups(ctx: PluginContext): TargetGroup[] {
  return ctx.storage.get<TargetGroup[]>(TARGET_GROUPS_STORAGE_KEY, [])
}

export function saveTargetGroups(ctx: PluginContext, groups: TargetGroup[]): void {
  ctx.storage.set(TARGET_GROUPS_STORAGE_KEY, groups)
}

export function getStoredActivePackName(ctx: PluginContext): string {
  return ctx.storage.get<string>(ACTIVE_PACK_STORAGE_KEY, '')
}

export function setStoredActivePackName(ctx: PluginContext, name: string): void {
  ctx.storage.set(ACTIVE_PACK_STORAGE_KEY, name)
}

function buildTierBCommands(
  targetProfile: string,
  pack: ModelMatrixPack,
  effectiveScope: PackScope,
  rawBefore: Record<string, unknown>
): Array<{ key: string; value: unknown; force?: boolean }> {
  const commands: Array<{ key: string; value: unknown; force?: boolean }> = []
  const pushCmd = (key: string, value: unknown, force = false) => {
    commands.push({ key, value, force })
  }

  // Plane A: auxiliary (strictly non-secret leaf keys; NEVER overwrite api_key!)
  if (effectiveScope.auxiliary) {
    for (const gk of AUX_GLOBAL_KEYS) {
      pushCmd(`auxiliary.${gk}`, pack.auxiliary[gk])
    }
    for (const [slotKey, slotVal] of Object.entries(pack.auxiliary)) {
      if (AUX_GLOBAL_KEYS.has(slotKey) || !isPlainObject(slotVal)) continue
      const slot = slotVal as AuxSlotConfig
      const leafOrder = [
        'provider',
        'model',
        'base_url',
        'timeout',
        'reasoning_effort',
        'extra_body',
        'fallback_chain',
        'enabled',
        'download_timeout',
        'no_progress_timeout',
        'prefer_fast_model',
        'model_upgrade_enabled',
        'language',
        'api_mode',
        'max_input_tokens'
      ]
      for (const leaf of leafOrder) {
        if (leaf in slot && slot[leaf] !== undefined) {
          pushCmd(`auxiliary.${slotKey}.${leaf}`, slot[leaf])
        }
      }
    }
  }

  // Plane B: delegation
  if (effectiveScope.delegation) {
    const d = pack.delegation
    pushCmd('delegation.backend', d.backend)
    if (d.model !== undefined) pushCmd('delegation.model', d.model)
    if (d.provider !== undefined && d.provider !== 'auto') pushCmd('delegation.provider', d.provider)
    if (d.base_url !== undefined) pushCmd('delegation.base_url', d.base_url)
    if (d.api_mode !== undefined) pushCmd('delegation.api_mode', d.api_mode)
    if (d.reasoning_effort !== undefined) pushCmd('delegation.reasoning_effort', d.reasoning_effort)
    if (d.max_concurrent_children !== undefined) pushCmd('delegation.max_concurrent_children', d.max_concurrent_children)
    if (d.max_iterations !== undefined) pushCmd('delegation.max_iterations', d.max_iterations)
    if (d.max_spawn_depth !== undefined) pushCmd('delegation.max_spawn_depth', d.max_spawn_depth)
    if (d.child_timeout_seconds !== undefined) pushCmd('delegation.child_timeout_seconds', d.child_timeout_seconds)
    if (d.max_summary_chars !== undefined) pushCmd('delegation.max_summary_chars', d.max_summary_chars)
    if (d.inherit_mcp_toolsets !== undefined) pushCmd('delegation.inherit_mcp_toolsets', d.inherit_mcp_toolsets)
    if (d.fallback_providers !== undefined && d.fallback_providers !== null) {
      const beforeDel = isPlainObject(rawBefore.delegation) ? rawBefore.delegation : {}
      const beforeFallbacks = Array.isArray(beforeDel.fallback_providers) ? beforeDel.fallback_providers : []
      const keyByRoute = new Map<string, string>()
      for (const bf of beforeFallbacks) {
        if (isPlainObject(bf) && typeof bf.api_key === 'string' && bf.api_key) {
          keyByRoute.set(`${String(bf.provider ?? '')}::${String(bf.model ?? '')}`, bf.api_key)
        }
      }
      const nextFallbacks = deepClone(stripSecrets(d.fallback_providers))
      for (const fb of nextFallbacks) {
        const existingKey = keyByRoute.get(`${String(fb.provider ?? '')}::${String(fb.model ?? '')}`)
        if (existingKey && !fb.api_key) {
          fb.api_key = existingKey
        } else if (!existingKey && !fb.api_key) {
          delete fb.api_key
        }
      }
      pushCmd('delegation.fallback_providers', nextFallbacks)
    }

    if (d.backends?.model_map) {
      // Preserve any existing target route api_key before writing model_map block
      const beforeMM =
        isPlainObject(rawBefore.delegation) &&
        isPlainObject((rawBefore.delegation as Record<string, unknown>).backends) &&
        isPlainObject(((rawBefore.delegation as Record<string, unknown>).backends as Record<string, unknown>).model_map)
          ? (((rawBefore.delegation as Record<string, unknown>).backends as Record<string, unknown>).model_map as Record<
              string,
              unknown
            >)
          : {}
      const beforeOpts = Array.isArray(beforeMM.options) ? beforeMM.options : []
      const secretKeyByRoute = new Map<string, string>()
      for (const bo of beforeOpts) {
        if (isPlainObject(bo) && typeof bo.name === 'string' && typeof bo.api_key === 'string' && bo.api_key) {
          secretKeyByRoute.set(bo.name, bo.api_key)
        }
      }
      const nextMM = deepClone(d.backends.model_map)
      for (const opt of nextMM.options) {
        if (PRESERVED_SECRET_FIELDS.has('api_key')) {
          const existingKey = secretKeyByRoute.get(opt.name)
          if (existingKey && !opt.api_key) {
            opt.api_key = existingKey
          } else if (!existingKey) {
            delete opt.api_key
          }
        }
      }
      pushCmd('delegation.backends.model_map', nextMM)
    }

    if (d.backends?.profile_routes) {
      pushCmd('delegation.backends.profile_routes', d.backends.profile_routes)
    }
  }

  // Plane C: moa
  if (effectiveScope.moa) {
    if (pack.merge_mode.moa === 'patch') {
      for (const [presetName, presetObj] of Object.entries(pack.moa.presets)) {
        pushCmd(`moa.presets.${presetName}`, presetObj)
      }
    } else {
      pushCmd('moa.presets', pack.moa.presets, true)
    }
    pushCmd('moa.default_preset', pack.moa.default_preset)
    pushCmd('moa.active_preset', pack.moa.active_preset)
    pushCmd('moa.privacy_filter', pack.moa.privacy_filter)
    const flattened = buildFlattenedMoaFields(pack.moa)
    for (const [k, v] of Object.entries(flattened)) {
      pushCmd(`moa.${k}`, v)
    }
  }

  // Opt-in planes
  if (effectiveScope.model && pack.model) {
    if (pack.model.default !== undefined) pushCmd('model.default', pack.model.default)
    if (pack.model.provider !== undefined) pushCmd('model.provider', pack.model.provider)
    if (pack.model.base_url !== undefined) pushCmd('model.base_url', pack.model.base_url)
    if (pack.model.reasoning_effort !== undefined) pushCmd('model.reasoning_effort', pack.model.reasoning_effort)
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    pushCmd('fallback_providers', stripSecrets(pack.fallback_providers), true)
  }
  if (effectiveScope.providers && pack.providers) {
    const cleanStubs = sanitizeProviderStubs(pack.providers) ?? {}
    for (const [slug, stub] of Object.entries(cleanStubs)) {
      for (const [leaf, val] of Object.entries(stub)) {
        if (!PRESERVED_SECRET_FIELDS.has(leaf.toLowerCase()) && val !== undefined) {
          pushCmd(`providers.${slug}.${leaf}`, val)
        }
      }
    }
  }

  void targetProfile
  return commands
}

async function execCliSet(
  route: PluginProfileRoute,
  cmd: { key: string; value: unknown; force?: boolean }
): Promise<void> {
  const serialized = typeof cmd.value === 'string' ? cmd.value : JSON.stringify(cmd.value)
  const argv = ['-p', route.targetProfile, 'config', 'set']
  if (cmd.force) argv.push('--force')
  argv.push(cmd.key, serialized)

  const res = await host.requestProfile<{
    blocked?: boolean
    code?: number
    output?: string
    stdout?: string
    stderr?: string
    error?: string
  }>(resolveRouteArg(route), 'cli.exec', { argv }, 30_000)

  if (res?.blocked || res?.code !== 0) {
    const detail =
      res?.stderr || res?.error || res?.output || res?.stdout || `cli.exec failed (code=${String(res?.code)})`
    throw new Error(`cli.exec config set ${cmd.key} aborted: ${detail}`)
  }
}

export async function pushPackToTarget(
  ctx: PluginContext,
  inspection: TargetInspection,
  pack: ModelMatrixPack,
  decision: PushTargetDecision
): Promise<PushTargetOutcome> {
  const target = inspection.target
  if (!decision.selected) {
    return { targetKey: target.key, handle: target.handle, status: 'skipped', message: 'Not selected' }
  }
  if (!inspection.ok) {
    return { targetKey: target.key, handle: target.handle, status: 'error', message: inspection.error || 'Target offline' }
  }

  const { pack: targetPack, effectiveScope } = computeTargetPackView(pack, decision)
  const enabledPlanes = (Object.keys(effectiveScope) as PlaneKey[]).filter(p => effectiveScope[p])
  if (enabledPlanes.length === 0) {
    return { targetKey: target.key, handle: target.handle, status: 'skipped', message: 'All planes skipped for this target' }
  }

  const routeArg = resolveRouteArg(target.route)
  const release = await retainRouteSocket(target.route, { spawnPriority: 'foreground' })
  try {
    // Try Tier-A atomic plugin RPC first
    if (inspection.tier === 'A') {
      try {
        const res = await host.requestProfile<{
          ok?: boolean
          code?: string
          detail?: string
          new_mtime?: number
          snapshot_id?: string
          verified?: boolean
          verified_diff?: { total_changes?: number }
        }>(
          routeArg,
          'plugin.fleet-model-matrix.apply_pack',
          {
            profile: target.targetProfile,
            pack: targetPack,
            expected_mtime: inspection.mtime,
            merge_mode: targetPack.merge_mode,
            scope: effectiveScope,
            dry_run: false,
            snapshot_label: `Pre-push: ${targetPack.title || targetPack.name}`
          },
          45_000,
          { spawnPriority: 'foreground' }
        )

        if (res?.ok) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: 'verified',
            tier: 'A',
            verified: true,
            snapshotId: res.snapshot_id,
            newMtime: res.new_mtime,
            verifiedChanges: res.verified_diff?.total_changes ?? 0,
            message: 'Atomic RPC applied & verified'
          }
        }
        if (res?.code === 'revision_conflict') {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: 'conflict',
            tier: 'A',
            message: res.detail || 'Target config.yaml changed since preview; re-run diff.'
          }
        }
        return {
          targetKey: target.key,
          handle: target.handle,
          status: 'error',
          tier: 'A',
          message: res?.detail || 'Tier-A apply_pack rejected'
        }
      } catch (err) {
        if (!isMethodNotFoundError(err)) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: isManagedLockError(err) ? 'error' : 'error',
            tier: 'A',
            message: err instanceof Error ? err.message : String(err)
          }
        }
        // Fall through transparently to Tier B on -32601
      }
    }

    // Tier B: Zero-Install Remote Fallback via cli.exec
    const mtimeCheck = await host.requestProfile<{ mtime?: number }>(
      routeArg,
      'config.get',
      { key: 'mtime' },
      15_000,
      { spawnPriority: 'foreground' }
    )
    const liveMtime = typeof mtimeCheck?.mtime === 'number' ? mtimeCheck.mtime : 0
    if (Math.abs(liveMtime - inspection.mtime) > 1e-6) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: 'conflict',
        tier: 'B',
        message: 'Target config.yaml changed since preview; re-run diff.'
      }
    }

    // Save client-side secret-redacted rollback snapshot before writing
    const snapshotId = `snap_${new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)}_${randomUuid().slice(0, 6)}`
    const sectionsBefore: Record<string, unknown> = {}
    const hadKeys: string[] = []
    for (const plane of enabledPlanes) {
      if (plane in inspection.rawConfig) {
        hadKeys.push(plane)
        sectionsBefore[plane] = stripSecrets(inspection.rawConfig[plane])
      }
    }
    const snap: RollbackSnapshot = {
      version: 1,
      snapshot_id: snapshotId,
      created_at: new Date().toISOString(),
      connection_id: target.connectionId,
      profile: target.targetProfile,
      handle: target.handle,
      label: `Pre-push: ${targetPack.title || targetPack.name}`,
      pack_name: targetPack.name,
      tier: 'B',
      mtime_before: liveMtime,
      sections: sectionsBefore,
      had_keys: hadKeys
    }
    await saveClientSnapshot(ctx, snap)

    // Fetch live config.get(full) solely in-memory to preserve existing target api_key values
    // during Tier-B writes (never persisted into snapshots or inspection.rawConfig).
    let liveRawForKeyPreservation: Record<string, unknown> = inspection.rawConfig
    try {
      const liveFull = await host.requestProfile<{ config?: Record<string, unknown> }>(
        routeArg,
        'config.get',
        { key: 'full' },
        15_000,
        { spawnPriority: 'foreground' }
      )
      if (isPlainObject(liveFull?.config)) {
        liveRawForKeyPreservation = liveFull.config
      }
    } catch {
      // Fall back to sanitized inspection.rawConfig if unavailable
    }

    const commands = buildTierBCommands(target.targetProfile, targetPack, effectiveScope, liveRawForKeyPreservation)
    for (const cmd of commands) {
      await execCliSet(target.route, cmd)
    }

    // Readback verification
    const [afterFull, afterMtime] = await Promise.all([
      host.requestProfile<{ config?: Record<string, unknown> }>(
        routeArg,
        'config.get',
        { key: 'full' },
        30_000,
        { spawnPriority: 'foreground' }
      ),
      host.requestProfile<{ mtime?: number }>(
        routeArg,
        'config.get',
        { key: 'mtime' },
        15_000,
        { spawnPriority: 'foreground' }
      )
    ])

    let afterCfg = isPlainObject(afterFull?.config) ? afterFull.config : {}
    if (!('auxiliary' in afterCfg) && !('delegation' in afterCfg) && !('moa' in afterCfg)) {
      const cliAfter = await fetchCliJsonConfig(target.route)
      if (cliAfter) afterCfg = { ...afterCfg, ...cliAfter }
    }
    const remainingDiff = buildStructuralDiff(afterCfg, targetPack, effectiveScope)
    const newMtime = typeof afterMtime?.mtime === 'number' ? afterMtime.mtime : liveMtime
    snap.mtime_after = newMtime
    await saveClientSnapshot(ctx, snap)

    if (remainingDiff.total_changes > 0) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: 'error',
        tier: 'B',
        verified: false,
        snapshotId,
        newMtime,
        verifiedChanges: remainingDiff.total_changes,
        message: `Readback verification failed: ${remainingDiff.total_changes} residual difference(s) remain.`
      }
    }

    return {
      targetKey: target.key,
      handle: target.handle,
      status: 'verified',
      tier: 'B',
      verified: true,
      snapshotId,
      newMtime,
      verifiedChanges: 0,
      message: 'Tier-B RPC applied & readback verified'
    }
  } catch (err) {
    return {
      targetKey: target.key,
      handle: target.handle,
      status: 'error',
      tier: inspection.tier,
      message: err instanceof Error ? err.message : String(err)
    }
  } finally {
    release()
  }
}

export async function pushPackToFleet(
  ctx: PluginContext,
  inspections: TargetInspection[],
  pack: ModelMatrixPack,
  decisions: Record<string, PushTargetDecision>,
  onProgress: (outcome: PushTargetOutcome) => void
): Promise<PushTargetOutcome[]> {
  // Group selected targets by connectionId and enforce <= 3 concurrent writes per connection
  const byConn = new Map<string, TargetInspection[]>()
  for (const insp of inspections) {
    const dec = decisions[insp.target.key]
    if (!dec?.selected) {
      onProgress({ targetKey: insp.target.key, handle: insp.target.handle, status: 'skipped', message: 'Not selected' })
      continue
    }
    const list = byConn.get(insp.target.connectionId) ?? []
    list.push(insp)
    byConn.set(insp.target.connectionId, list)
  }

  const results: PushTargetOutcome[] = []

  await Promise.all(
    [...byConn.values()].map(async connTargets => {
      let cursor = 0
      const workers = Array.from({ length: Math.min(MAX_CONCURRENT_PER_CONNECTION, connTargets.length) }, async () => {
        while (cursor < connTargets.length) {
          const idx = cursor
          cursor += 1
          const insp = connTargets[idx]
          onProgress({ targetKey: insp.target.key, handle: insp.target.handle, status: 'running', tier: insp.tier })
          const outcome = await pushPackToTarget(ctx, insp, pack, decisions[insp.target.key])
          results.push(outcome)
          onProgress(outcome)
        }
      })
      await Promise.all(workers)
    })
  )

  return results
}

export async function rollbackSnapshot(
  snapshot: RollbackSnapshot,
  targets: FleetTarget[]
): Promise<{ ok: boolean; message: string }> {
  const target =
    targets.find(
      t =>
        (snapshot.connection_id ? t.connectionId === snapshot.connection_id : true) &&
        t.targetProfile === snapshot.profile
    ) ?? targets[0]

  if (!target) {
    return { ok: false, message: `Target profile "${snapshot.profile}" not found in connected fleet.` }
  }

  const routeArg = resolveRouteArg(target.route)
  const release = await retainRouteSocket(target.route, { spawnPriority: 'foreground' })
  try {
    if (snapshot.tier === 'A') {
      try {
        const res = await host.requestProfile<{ ok?: boolean; detail?: string; verified?: boolean }>(
          routeArg,
          'plugin.fleet-model-matrix.rollback_snapshot',
          { profile: target.targetProfile, snapshot_id: snapshot.snapshot_id },
          30_000,
          { spawnPriority: 'foreground' }
        )
        if (res?.ok) {
          return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id}.` }
        }
        return { ok: false, message: res?.detail || 'Rollback rejected by target backend.' }
      } catch (err) {
        if (!isMethodNotFoundError(err)) {
          return { ok: false, message: err instanceof Error ? err.message : String(err) }
        }
      }
    }

    // Tier-B restore via cli.exec
    for (const sec of snapshot.had_keys) {
      if (sec in snapshot.sections) {
        const val = snapshot.sections[sec]
        if (sec === 'auxiliary' && isPlainObject(val)) {
          for (const [k, v] of Object.entries(val)) {
            if (isPlainObject(v)) {
              for (const [leaf, lv] of Object.entries(v)) {
                if (!PRESERVED_SECRET_FIELDS.has(leaf.toLowerCase())) {
                  await execCliSet(target.route, { key: `auxiliary.${k}.${leaf}`, value: lv })
                }
              }
            } else {
              await execCliSet(target.route, { key: `auxiliary.${k}`, value: v })
            }
          }
        } else {
          await execCliSet(target.route, { key: sec, value: val, force: true })
        }
      }
    }
    await host.requestProfile(routeArg, 'config.get', { key: 'full' }, 30_000, { spawnPriority: 'foreground' })
    return { ok: true, message: `Restored ${target.handle} via Tier-B snapshot ${snapshot.snapshot_id}.` }
  } finally {
    release()
  }
}
