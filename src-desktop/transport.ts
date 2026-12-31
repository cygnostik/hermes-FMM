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
  collectPackProviderUses,
  computeTargetPackView,
  deepClone,
  defaultScope,
  getAuxPluginSlots,
  isPlainObject,
  normalizeAuxiliary,
  normalizeDelegation,
  normalizeMoa,
  normalizePack,
  RETIRED_AUX_SLOTS,
  sanitizeProviderStubs,
  stripSecrets,
  summarizePack,
  validatePack
} from './pack-utils'
import { checkDestinations, checkRouteInputs, mergeFallbacks, mergeRoute, mergeStub, protectedConfigKey, restoreLocalBindings, safeStubAlias } from './route-safety'
import type {
  AgentPluginRow,
  DiffItem,
  FleetTarget,
  ModelMatrixPack,
  PackScope,
  PackSummary,
  PlaneKey,
  PreflightIssue,
  ProviderAccessPlan,
  PushTargetDecision,
  PushTargetOutcome,
  RequiredPluginSpec,
  RollbackSnapshot,
  TargetGroup,
  TargetInspection
} from './types'

const MAX_CONCURRENT_PER_CONNECTION = 3
const TARGET_GROUPS_STORAGE_KEY = 'target_groups'
const ACTIVE_PACK_STORAGE_KEY = 'active_pack_name'

function failedPackRpc(reply: Record<string, unknown>) {
  return reply.ok === false || reply.success === false || reply.error || reply.blocked || reply.timed_out ||
    reply.timedOut || reply.timeout || reply.pending || reply.partial
}

// A permission failure, rejection or uncertain write is not an offline save.
function packRpcUnavailable(err: unknown): boolean {
  const failure = isPlainObject(err) ? err : {}
  if (failedPackRpc(failure)) return false
  const msg = String(failure.message ?? err).trim()
  if (/denied|forbidden|managed|locked|unauthorized|permission|timeout|timed out|reject/i.test(`${msg} ${failure.detail ?? ''}`)) return false
  if (failure.code != null) return String(failure.code) === '-32601'
  return msg === '-32601' || /^(?:\[?-32601\]?[: ]+)?(?:method not found|unknown method)(?:[: ]+[\w.-]+)?\.?$/i.test(msg) ||
    /^(?:(?:gateway|websocket|connection|client|server|socket) (?:is )?)?(?:disconnected|not connected|offline|closed)[.!]?$/i.test(msg)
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

// `hermes config get` includes runtime defaults, so it cannot establish
// which routes a user chose. Accept a full user-layer read or its owner RPC.
function incompleteProfile(target: FleetTarget) {
  return new Error(`Hermes did not return the complete target config for ${target.handle}. Enable or update Fleet Model Matrix on that agent, then refresh.`)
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
  maxConcurrency = 2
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
  opts?: { foreground?: boolean; quick?: boolean }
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
  const quick = Boolean(opts?.quick)

  const release = await retainRouteSocket(target.route, reqOpts)
  try {
    const profile = target.targetProfile
    const [fullRes, mtimeRes, modelOptsRes, runtimeRes, pingRes] = await Promise.all([
      host.requestProfile<{ config?: Record<string, unknown> }>(
        routeArg, 'config.get', { key: 'full', profile }, fullTimeout, reqOpts
      ).catch(() => null),
      host.requestProfile<{ mtime?: number }>(
        routeArg, 'config.get', { key: 'mtime', profile }, 10_000, reqOpts
      ).catch(() => null),
      quick ? null : host.requestProfile<ModelOptionsResult & Record<string, unknown>>(
        // Ask the addressed profile about usable access, not the UI's short
        // list of explicitly configured picker entries. Include signed-out rows.
        routeArg, 'model.options', { profile, include_unconfigured: true }, optsTimeout, reqOpts
      ).catch(() => null),
      quick ? null : host.requestProfile<{ capabilities?: string[]; plugins?: unknown }>(
        routeArg, 'runtime.describe', {}, 5_000, reqOpts
      ).catch(() => null),
      quick ? null : host.requestProfile<{
        ok?: boolean; profile?: string; advanced_delegation_active?: boolean; supports_file_tooling?: boolean
      }>(routeArg, 'plugin.fleet-model-matrix.ping', { profile }, 5_000, reqOpts).catch(() => null)
    ])

    const rawConfig = isPlainObject(fullRes?.config) ? fullRes.config : {}
    let mtime = typeof mtimeRes?.mtime === 'number' ? mtimeRes.mtime : 0
    let safeConfig = stripSecrets(rawConfig)

    // Optional Tier-A rich inspection for managed/locked & profile state
    type TierAInspectResult = {
      ok?: boolean
      profile?: string
      mtime?: number
      routing_layer?: string
      auxiliary?: unknown
      delegation?: Record<string, unknown> & { advanced_delegation_active?: boolean }
      moa?: unknown
      model?: unknown
      fallback_providers?: unknown
      providers?: unknown
      managed?: string | boolean | null
      locked_sections?: string[]
      advanced_delegation_active?: boolean
    }
    let tierAState: TierAInspectResult | null = null
    const hasPluginRpc = pingRes?.ok && pingRes.profile === target.targetProfile
    const needsRouting = !TIER_B_PLANES.some(key => Object.hasOwn(safeConfig, key))
    if (hasPluginRpc || needsRouting) {
      const candidate = await host.requestProfile<TierAInspectResult & { code?: string }>(
        routeArg,
        'plugin.fleet-model-matrix.inspect_profile',
        { profile: target.targetProfile },
        quick ? 8_000 : 10_000,
        reqOpts
      ).catch(() => null)
      if (candidate?.ok === true && candidate.profile === target.targetProfile) {
        if (incompleteSettings(candidate, target) || !TIER_B_PLANES.some(key => Object.hasOwn(candidate, key))) {
          throw new Error('Incomplete profile settings. Refresh before syncing.')
        }
        // Pre-fix inspectors exported runtime presets. They may own a target
        // write, but their settings are never an authoritative source pack.
        if (quick && candidate.routing_layer !== 'user') throw incompleteProfile(target)
        tierAState = candidate
        if (typeof candidate.mtime === 'number') mtime = candidate.mtime
        const sections: Record<string, unknown> = {}
        for (const key of TIER_B_PLANES) {
          if (candidate[key] !== undefined) sections[key] = candidate[key]
        }
        safeConfig = stripSecrets(sections)
      } else if (hasPluginRpc || candidate?.ok || candidate?.code === 'inspect_error') {
        throw new Error('The agent did not return its routing settings. Refresh before syncing.')
      }
    }

    if (!tierAState) {
      if (fullRes) requireCompleteTierBRead(fullRes, target)
      if (!fullRes || !isPlainObject(fullRes.config)) throw incompleteProfile(target)
      if (needsRouting) {
        // An empty legacy profile is valid as a destination, not as a source.
        if (quick || !(await hasFullConfigBackend(target))) throw incompleteProfile(target)
      }
      if (typeof safeConfig.model === 'string') safeConfig.model = { default: safeConfig.model }
    }
    const rows = modelOptsRes && !incompleteSettings(modelOptsRes, target) && Array.isArray(modelOptsRes.providers)
      ? modelOptsRes.providers.filter(p => typeof p?.slug === 'string' && p.slug) : []
    const catalogProviders = rows.map(p => ({
      slug: p.slug,
      name: p.name,
      aliases: p.aliases,
      configured: p.authenticated ?? p.configured,
      auth_type: p.auth_type
    }))

    const authenticatedProviders = catalogProviders
      .filter(p => p.configured === true)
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
      tier: tierAState ? 'A' : 'B',
      mtime,
      rawConfig: safeConfig,
      normalizedAux: normalizeAuxiliary(safeConfig.auxiliary),
      normalizedDelegation: normalizeDelegation(safeConfig.delegation),
      normalizedMoa: normalizeMoa(safeConfig.moa),
      authenticatedProviders,
      catalogProviders,
      providerCatalogUnavailable: !quick && !catalogProviders.length,
      advancedDelegationActive,
      availableProfilesOnMachine: [],
      managedError:
        typeof tierAState?.managed === 'string' && tierAState.managed
          ? tierAState.managed
          : tierAState?.managed === true
            ? 'Configuration is managed by system policy.'
            : null,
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

// A failed inventory is not an empty destination: installing on that basis
// could bypass an existing plugin's identity or a gateway refusal.
async function listManagedPlugins(route: PluginProfileRoute): Promise<AgentPluginRow[]> {
  const res = await host.requestProfile<Record<string, unknown>>(
    resolveRouteArg(route), 'plugins.manage', { action: 'list' }, 12_000
  )
  if (!isPlainObject(res) || failedPackRpc(res) || res.code || (res.ok !== undefined && res.ok !== true) ||
      (res.profile !== undefined && res.profile !== route.targetProfile) || !Array.isArray(res.plugins) ||
      !res.plugins.every(p => isPlainObject(p) && typeof p.name === 'string' && p.name.trim())) {
    throw new Error('Could not confirm installed plugins. Refresh agents before applying.')
  }
  return res.plugins
}

export async function fetchAgentPluginInventory(route: PluginProfileRoute): Promise<AgentPluginRow[]> {
  const routeArg = resolveRouteArg(route)
  try {
    return await listManagedPlugins(route)
  } catch (err) {
    // Only read legacy source inventories via CLI, never retry a denial.
    if (!packRpcUnavailable(err)) return []
  }

  try {
    const res = await host.requestProfile<{
      code?: number
      output?: string
      stdout?: string
      blocked?: boolean
    }>(
      routeArg,
      'cli.exec',
      { argv: ['-p', route.targetProfile, 'plugins', 'list', '--json'] },
      15_000
    )
    const text = typeof res?.output === 'string' ? res.output : typeof res?.stdout === 'string' ? res.stdout : ''
    if (res?.blocked || res?.code !== 0 || !text) return []
    const raw = text.trim()
    const arrStart = raw.indexOf('[')
    const objStart = raw.indexOf('{')
    const start =
      arrStart >= 0 && objStart >= 0 ? Math.min(arrStart, objStart) : Math.max(arrStart, objStart)
    if (start < 0) return []
    const parsed = JSON.parse(raw.slice(start))
    if (Array.isArray(parsed)) return parsed as AgentPluginRow[]
    if (isPlainObject(parsed) && Array.isArray(parsed.plugins)) return parsed.plugins as AgentPluginRow[]
  } catch {
    // Non-fatal
  }
  return []
}

function inferPluginNameFromAuxSlot(slotKey: string): string | null {
  const lower = slotKey.toLowerCase()
  if (lower.startsWith('hermes_switchyard_')) return 'hermes-switchyard'
  if (lower.startsWith('alchemy_task_')) return 'alchemy-task'
  if (lower.startsWith('hermes_mini_')) return 'hermes-mini'
  const parts = lower.split('_').filter(Boolean)
  if (parts.length >= 3 && (parts[0] === 'hermes' || parts[1] === 'task')) {
    return `${parts[0]}-${parts[1]}`
  }
  return null
}

const SUBSCRIPTION_PLUGIN = 'claude-subscription-directsdk-experimental'

function modelPluginName(provider: string) {
  return provider === 'google-ai-ultra' || provider === 'gemini' ? 'google' : provider
}

function modelPluginCatalog(name: string) {
  return name === SUBSCRIPTION_PLUGIN ? 'claude-subscription-directsdk' : name
}

function namespacedModelKey(key: string | undefined, name: string) {
  return key === `model-providers/${name}` || key === `model-provider/${name}` || key === `model_provider/${name}`
}

// plugins.manage normally omits kind. A bare key only identifies a known
// model plugin; other registries can have the very same display name.
function matchesModelPlugin(row: AgentPluginRow, name: string) {
  if (row.name !== name || !/^[a-z0-9][a-z0-9._-]*$/.test(name)) return false
  const modelKind = row.kind === 'model_provider' || row.kind === 'model-provider'
  if (row.kind !== undefined && !modelKind) return false
  return namespacedModelKey(row.key, name) ||
    (row.key === name && (name === 'google' || name === SUBSCRIPTION_PLUGIN || modelKind))
}

export function detectRequiredPluginsForPack(
  pack: ModelMatrixPack,
  effectiveScope: PackScope,
  sourcePlugins: AgentPluginRow[] = []
): RequiredPluginSpec[] {
  const found = new Map<string, RequiredPluginSpec>()
  const byName = new Map<string, AgentPluginRow>()
  for (const row of sourcePlugins) {
    // A provider or a foreign registry entry is not an auxiliary slot owner.
    if (!row.name || (row.key && row.key !== row.name) || matchesModelPlugin(row, row.name)) continue
    byName.set(row.name, row)
  }

  const addSpec = (name: string, reason: string, row?: AgentPluginRow, providers?: string[]) => {
    // A slot-name match must never hide a required provider registration.
    if (!name || (found.has(name) && !providers)) return
    found.set(name, {
      name,
      key: row?.key,
      ...(providers && { providers }),
      catalogName: providers ? modelPluginCatalog(name) : row?.catalog_name || name,
      repo: row?.repo,
      sha: row?.installed_sha || row?.pinned_sha,
      reason
    })
  }

  // 1. Delegation backend (model_map / profile_routes) requires advanced-delegation
  if (
    effectiveScope.delegation &&
    (pack.delegation.backend === 'model_map' || pack.delegation.backend === 'profile_routes')
  ) {
    const advRow = byName.get('advanced-delegation')
    addSpec('advanced-delegation', `Delegation (${pack.delegation.backend})`, advRow)
  }

  // 2. Custom plugin-registered auxiliary slots
  if (effectiveScope.auxiliary) {
    const sortedPlugins = [...byName.values()].sort((a, b) => b.name.length - a.name.length)

    for (const slotKey of getAuxPluginSlots(pack.auxiliary)) {
      const slot = pack.auxiliary[slotKey]
      if (!isPlainObject(slot)) continue
      const prov = typeof slot.provider === 'string' ? slot.provider.trim().toLowerCase() : ''
      if (!prov || prov === 'auto') continue

      const lowerKey = slotKey.toLowerCase()
      const matched = sortedPlugins.find(p => {
        const norm = p.name.toLowerCase().replace(/-/g, '_')
        return lowerKey === norm || lowerKey.startsWith(`${norm}_`)
      })
      if (matched) {
        if (matched.status === 'disabled') continue
        addSpec(matched.name, `Auxiliary (${slotKey})`, matched)
      } else {
        const inferred = inferPluginNameFromAuxSlot(slotKey)
        if (inferred) {
          const inferredRow = byName.get(inferred)
          if (inferredRow?.status === 'disabled') continue
          addSpec(inferred, `Auxiliary (${slotKey})`, inferredRow)
        }
      }
    }
  }

  // 3. Group effective routes by backing plugin, not by catalog alias. The
  // destination must register each distinct ID that the pack will actually use.
  const groups = new Map<string, string[]>()
  for (const id of collectPackProviders(pack, effectiveScope)) {
    const name = modelPluginName(id)
    const ids = groups.get(name) ?? []
    ids.push(id)
    groups.set(name, ids)
  }
  for (const [name, ids] of groups) {
    const rows = sourcePlugins.filter(row => matchesModelPlugin(row, name))
    if (rows.length === 1 && (rows[0].status === 'enabled' || rows[0].status === 'active')) {
      addSpec(name, `Provider (${ids.join(', ')})`, rows[0], ids)
    }
  }

  return [...found.values()]
}

type ModelRequirement = { name: string; key: string; providers: string[] }

async function verifyModelRegistrations(route: PluginProfileRoute, required: ModelRequirement[]) {
  const failure = new Error('Could not confirm model provider registration on this profile. Update Matrix and check Hermes Market before applying.')
  let reply: unknown
  try {
    reply = await host.requestProfile(
      resolveRouteArg(route), 'plugin.fleet-model-matrix.ping',
      { profile: route.targetProfile, live_requirements: deepClone(required) }, 12_000, { spawnPriority: 'foreground' }
    )
  } catch {
    throw failure
  }
  if (!isPlainObject(reply)) throw failure
  const { live_requirements: rows, ...identity } = reply
  if (!settingsMatch(identity, { ok: true, plugin: 'fleet-model-matrix', profile: route.targetProfile }) ||
      !Array.isArray(rows) || rows.length !== required.length) throw failure

  // The proof has a closed shape. Allow reordering, not duplicates, additional
  // status flags or a registration for an alias other than the selected ID.
  const pending = new Map(required.map(req => [req.name, req]))
  for (const row of rows) {
    if (!isPlainObject(row) || typeof row.name !== 'string') throw failure
    const req = pending.get(row.name)
    const { providers, ...evidence } = row
    if (!req || !settingsMatch(evidence, { name: req.name, key: req.key, enabled: true, commands: 0, error: '' }) ||
        !Array.isArray(providers) || providers.length !== req.providers.length ||
        !req.providers.every(id => providers.includes(id))) throw failure
    pending.delete(row.name)
  }
}

export async function ensureRequiredPluginsOnTarget(
  route: PluginProfileRoute,
  required: RequiredPluginSpec[]
): Promise<string[]> {
  if (required.length === 0) return []
  const routeArg = resolveRouteArg(route)
  const destPlugins = await listManagedPlugins(route).catch(() => {
    throw new Error('Could not confirm installed plugins. Refresh agents before applying.')
  })
  const activated: string[] = []
  const registrations: ModelRequirement[] = []

  // Resolve the entire plan before the first toggle. A name/catalog collision
  // is not permission to mutate a different key or to install over it.
  const ambiguous = new Error('Could not identify the required plugin. Check Hermes Market before applying.')
  const plan = required.map(req => {
    const catalogName = req.providers ? modelPluginCatalog(req.name) : req.catalogName || req.name
    const identities = new Set([req.name])
    if (req.providers) identities.add(catalogName)
    const candidates = destPlugins.filter(p => identities.has(p.name) ||
      (p.key && (p.key === req.key || identities.has(p.key))) ||
      (p.catalog_name && identities.has(p.catalog_name)) ||
      (req.providers && namespacedModelKey(p.key, req.name)))
    const existing = candidates[0]
    if (candidates.length > 1) throw ambiguous
    if (req.providers) {
      const key = existing ? existing.key : req.key
      if (!key || (key !== req.name && !namespacedModelKey(key, req.name))) throw ambiguous
      if (existing && (!matchesModelPlugin(existing, req.name) ||
          !['enabled', 'active', 'disabled'].includes(existing.status ?? ''))) throw ambiguous
      if (!req.providers.length || req.providers.some(id => modelPluginName(id) !== req.name) ||
          new Set(req.providers).size !== req.providers.length) throw ambiguous
      registrations.push({ name: req.name, key, providers: req.providers })
    } else if (existing && (existing.key || existing.name) !== (req.key || req.name)) {
      throw ambiguous
    }
    return { req, existing, catalogName }
  })

  for (const { req, existing, catalogName } of plan) {
    if (existing && (existing.status === 'enabled' || existing.status === 'active')) {
      continue
    }

    // Respect the gateway's capability, consent and activation decisions. A
    // rejection is final. Never retry an install via a less restrictive CLI.
    const action = existing ? 'toggle' : 'install'
    const res = await host.requestProfile<Record<string, unknown>>(
      routeArg,
      'plugins.manage',
      existing
        ? { action, key: existing.key || existing.name, enable: true }
        : { action, enable: true, catalog_name: catalogName },
      existing ? 20_000 : 60_000,
      { spawnPriority: 'foreground' }
    ).catch(() => null)
    if (res?.ok !== true || failedPackRpc(res) || res.code ||
        (res.enabled !== undefined && res.enabled !== true) ||
        (res.restart_required !== undefined && res.restart_required !== false) ||
        (res.profile !== undefined && res.profile !== route.targetProfile)) {
      throw new Error('Check ' + req.name + ' in Hermes Market, then refresh agents before applying.')
    }
    activated.push(req.name)
  }

  // Enabled is an inventory state, not proof of live registration.
  if (registrations.length) await verifyModelRegistrations(route, registrations)
  return activated
}

// Validate after per-target skips and remaps, before sending anything to the
// target. A partial scope must not enable implicit defaults on the Python side.
function targetView(inspection: TargetInspection, pack: ModelMatrixPack, decision?: PushTargetDecision) {
  const { target, tier, mtime } = inspection
  const route = target.route
  if (!inspection.ok || (tier !== 'A' && tier !== 'B') || !Number.isFinite(mtime) || mtime < 0 ||
      !route?.targetProfile || route.targetProfile !== target.targetProfile ||
      target.key !== `${route.connectionId}::${route.targetProfile}` ||
      (target.connectionId !== undefined && target.connectionId !== route.connectionId)) {
    throw new Error('Invalid target route or revision. Refresh the selected profile.')
  }
  const view = computeTargetPackView(pack, decision)
  for (const key of TIER_B_PLANES) view.effectiveScope[key] = view.effectiveScope[key] === true
  view.pack.scope = view.effectiveScope
  checkRouteInputs(view.pack)
  return view
}

function bindingKey(key: string) {
  return protectedConfigKey(key) || /(?:secretkey|credentials|(?:key|token|secret|credential|password)env)$/.test(
    key.toLowerCase().replace(/[^a-z0-9]/g, '')
  )
}

// A preset can keep symbolic bindings on its owning desktop. Neither the
// save RPC nor a cross-profile preview/apply should copy those bindings.
function withoutProviderBindings(pack: ModelMatrixPack): ModelMatrixPack {
  const clean = stripSecrets(pack)
  const stubs = new Set(Object.values(clean.providers ?? {}))
  return JSON.parse(JSON.stringify(clean, function (key, value) {
    // These are user-chosen identifiers, not fields on a route.
    if (this === clean.providers || this === clean.auxiliary || this === clean.moa?.presets) return value
    if (stubs.has(this) && ['api', 'url', 'transport'].includes(key)) return value
    if (/headers$/i.test(key) && isPlainObject(value)) {
      const safe = Object.entries(value).filter(([name, v]) =>
        !/auth|key|token|secret|cookie|bearer|credential|password/i.test(name) && !hasProtectedConfig(v))
      return safe.length ? Object.fromEntries(safe) : undefined
    }
    return bindingKey(key) ? undefined : value
  }))
}

function rpcPack(pack: ModelMatrixPack) {
  const payload: Partial<ModelMatrixPack> = withoutProviderBindings(pack)
  for (const plane of TIER_B_PLANES) if (!pack.scope[plane]) delete payload[plane]
  return payload
}

export function evaluateTargetPreflight(
  inspection: TargetInspection,
  pack: ModelMatrixPack,
  allTargetsOnMachine: string[],
  decision?: PushTargetDecision,
  opts?: { autoEnablePlugins?: boolean; sourcePlugins?: AgentPluginRow[] }
): PreflightIssue[] {
  if (!inspection.ok) {
    return inspection.preflightIssues
  }
  const issues: PreflightIssue[] = [...inspection.preflightIssues]
  let view: ReturnType<typeof targetView>
  let validation: ReturnType<typeof validatePack>
  try {
    view = targetView(inspection, pack, decision)
    validation = validatePack(view.pack)
  } catch (err) {
    return [...issues, { severity: 'error', code: 'thinking_bounds',
      message: err instanceof Error ? err.message : 'Invalid model route.' }]
  }
  const { pack: effectivePack, effectiveScope } = view
  const autoEnable = opts?.autoEnablePlugins === true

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
  const usedProviders = collectPackProviderUses(effectivePack, effectiveScope)
  if (inspection.catalogProviders.length > 0 || inspection.providerCatalogUnavailable) {
    for (const [providerId, path] of usedProviders) {
      // Enabling a plugin does not configure the provider's credentials.
      const matches = inspection.catalogProviders.filter(cp => catalogProviderMatches(cp, providerId))
      const match = matches.length === 1 ? matches[0] : undefined
      if (match?.configured !== true) {
        issues.push({
          severity: 'warning',
          code: 'missing_credentials',
          provider: providerId,
          canLinkAccess: linkCandidate(inspection, providerId),
          message: match?.auth_type && match.auth_type !== 'api_key'
            ? `${path} uses "${providerId}". Sign in on ${inspection.target.handle} to use that provider.`
            : match
            ? `${path} uses "${providerId}". Set up this provider on ${inspection.target.handle} before using it.`
            : `${path} uses "${providerId}". Hermes could not confirm access on ${inspection.target.handle}.`
        })
      }
    }
  }

  // 2. Delegation backend availability check (suppressed when auto-enabling required plugins)
  if (
    !autoEnable &&
    effectiveScope.delegation &&
    (effectivePack.delegation.backend === 'model_map' || effectivePack.delegation.backend === 'profile_routes') &&
    !inspection.advancedDelegationActive
  ) {
    issues.push({
      severity: 'error',
      code: 'missing_advanced_delegation',
      plane: 'delegation',
      canSkipPlane: 'delegation',
      canKeepDefaultDelegation: true,
      message: `Enable advanced-delegation on ${inspection.target.handle}, use default delegation or skip this section.`
    })
  }

  // 3. Profile routes existence check
  if (effectiveScope.delegation && effectivePack.delegation.backend === 'profile_routes') {
    const profileRoutes = effectivePack.delegation.backends?.profile_routes?.profiles ?? []
    for (const pr of profileRoutes) {
      if (allTargetsOnMachine.length > 0 && !allTargetsOnMachine.includes(pr.name)) {
        issues.push({
          severity: 'error',
          code: 'missing_profile_route',
          plane: 'delegation',
          canSkipPlane: 'delegation',
          message: `Profile "${pr.name}" referenced by profile_routes does not exist on ${inspection.target.connectionLabel}.`
        })
      }
    }
  }

  // 4. Pack validation / thinking bounds
  for (const vIssue of validation) {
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

// Resolve one connection/profile pair for both local preset storage and routed
// preset RPC calls so focusing agent B while gateway A is active never mixes
// their presets. Only local/default owns legacy storage paths.
function packOwner() {
  const focused = host.state?.focusedSessionOwner?.get?.()
  if (focused && typeof focused.connectionId === 'string' && focused.connectionId &&
      typeof focused.profile === 'string' && focused.profile) {
    return { connectionId: focused.connectionId, profile: focused.profile }
  }
  const connectionId = host.state?.connectionId?.get() ?? 'local'
  const profile = host.state?.profile?.get() ?? 'default'
  return { connectionId, profile }
}

export function currentPackOwnerKey() {
  const owner = packOwner()
  return `${owner.connectionId}::${owner.profile}`
}

function isActiveGatewayOwner(owner: { connectionId: string; profile: string }) {
  const connectionId = host.state?.connectionId?.get() ?? 'local'
  const profile = host.state?.profile?.get() ?? 'default'
  return owner.connectionId === connectionId && owner.profile === profile
}

async function resolveOwnerPackRoute(owner: { connectionId: string; profile: string }): Promise<PluginProfileRoute | null> {
  try {
    const routes = typeof host.profileRoutes === 'function' ? await host.profileRoutes() : []
    return Array.isArray(routes)
      ? routes.find(r => r.connectionId === owner.connectionId && r.targetProfile === owner.profile) ?? null
      : null
  } catch {
    return null
  }
}

async function requestOwnerPackRpc(
  owner: { connectionId: string; profile: string },
  method: string,
  params: Record<string, unknown>
): Promise<{ reply: unknown; available: boolean }> {
  const payload = { ...params, profile: owner.profile }
  const route = await resolveOwnerPackRoute(owner)
  if (route && typeof host.requestProfile === 'function') {
    const reply = await host.requestProfile(resolveRouteArg(route), method, payload, 8_000)
    return { reply, available: true }
  }
  if (isActiveGatewayOwner(owner) && typeof host.request === 'function') {
    const reply = await host.request(method, payload, 8_000)
    return { reply, available: true }
  }
  return { reply: null, available: false }
}

function validPackName(name: string) {
  return typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(name) && !name.includes('..')
}

async function packFiles() {
  const owner = packOwner()
  const activeGateway = isActiveGatewayOwner(owner)
  const check = () => {
    if (!settingsMatch(owner, packOwner())) throw new Error('Active connection or profile changed. Refresh presets.')
  }
  const legacy = activeGateway && owner.connectionId === 'local' && owner.profile === 'default'
  let prefix = ''
  if (!legacy) {
    // Fixed ASCII length, independent of Unicode, case, separators and ID length.
    const bytes = new TextEncoder().encode(JSON.stringify(owner))
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    prefix = `v2-${Array.from(hash.subarray(0, 20), b => b.toString(16).padStart(2, '0')).join('')}--`
  }
  check()
  return {
    owner, activeGateway, check, legacy,
    index: legacy ? PACKS_INDEX_FILE : `${prefix}packs-index.json`,
    file(name: string) {
      if (!validPackName(name)) throw new Error('Invalid preset name.')
      // packs/index.json is the catalog, never the body of a preset called index.
      if (legacy && name !== 'index') return `packs/${name}.json`
      return `${prefix}pack--${name}.json`
    },
    trusted(reply: unknown): reply is Record<string, unknown> {
      if (!isPlainObject(reply) || (reply.ok !== true && reply.ok !== undefined) || reply.code || failedPackRpc(reply)) {
        return false
      }
      // Reject replies whose owner identity cannot be established.
      const profiles = [reply.profile, reply.targetProfile, reply.target_profile].filter(v => v != null)
      if (profiles.length === 0 || !profiles.every(v => v === owner.profile)) return false
      const conns = [reply.connectionId, reply.connection_id].filter(v => v != null)
      return conns.every(v => v === owner.connectionId)
    }
  }
}

type PackFiles = Awaited<ReturnType<typeof packFiles>>

// Compare actual revisions before normalizePack supplies a synthetic "now".
// The Python store writes microseconds, which Date.parse alone would truncate.
function revision(pack: { updated_at?: unknown }): number {
  const stamp = pack.updated_at
  if (typeof stamp !== 'string' || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d))?$/.test(stamp)) return -Infinity
  const ms = Date.parse(stamp)
  const fraction = stamp.match(/\.(\d+)/)?.[1] ?? ''
  return Number.isFinite(ms) ? ms * 1000 + Number(fraction.padEnd(6, '0').slice(3, 6)) : -Infinity
}

async function packMirrors(ctx: PluginContext, paths: PackFiles, path: string) {
  paths.check()
  const native = await readJsonFile<unknown>(ctx, path, null)
  paths.check()
  // A failed native write can leave a readable but stale pack or index.
  return [native, ctx.storage.get<unknown>(`files_fallback:${path}`, null)]
}

function namedPack(value: unknown, name: string): value is ModelMatrixPack {
  return isPlainObject(value) && value.name === name
}

async function localPack(ctx: PluginContext, paths: PackFiles, name: string) {
  const [native, cached] = await packMirrors(ctx, paths, paths.file(name))
  const file = namedPack(native, name) ? native : undefined
  if (namedPack(cached, name)) return file && revision(file) > revision(cached) ? file : cached
  // Failed native trash: ignore only the deleted revision and older copies.
  if (file && isPlainObject(cached) && typeof cached.deletedThrough === 'string' &&
      revision(file) <= revision({ updated_at: cached.deletedThrough })) return
  return file
}

// Only for indexing and optional binding overlays. Opening the winning body
// must still propagate validation errors, never try an older copy.
function optionalLocalPack(raw: ModelMatrixPack) {
  try { return normalizePack(raw) } catch { return null }
}

async function localPackIndex(ctx: PluginContext, paths: PackFiles) {
  const index = new Map<string, PackSummary>()
  const invalid = new Set<string>()
  for (const mirror of await packMirrors(ctx, paths, paths.index)) {
    if (!isPlainObject(mirror)) continue
    for (const raw of Object.values(mirror)) {
      const item = normalizePackSummary(raw)
      if (item && validPackName(item.name)) index.set(item.name, item)
    }
  }
  for (const [name, prior] of index) {
    const raw = await localPack(ctx, paths, name)
    if (!raw) {
      index.delete(name)
      continue
    }
    // Keep a damaged entry discoverable for repair on subsequent index writes.
    // Its body revision still outranks older remote summaries and mirrors.
    const pack = optionalLocalPack(raw)
    if (!pack) invalid.add(name)
    const summary = pack ? summarizePack(pack) : prior
    index.set(name, { ...summary, updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '' })
  }
  paths.check()
  return { index, invalid }
}

export async function listStoredPacks(ctx: PluginContext): Promise<PackSummary[]> {
  const paths = await packFiles()
  const { index: merged, invalid } = await localPackIndex(ctx, paths)
  paths.check()
  try {
    const { reply: res, available } = await requestOwnerPackRpc(paths.owner, 'plugin.fleet-model-matrix.list_packs', {})
    if (available && paths.trusted(res) && Array.isArray(res.packs)) {
      for (const raw of res.packs) {
        const item = normalizePackSummary(raw)
        if (!item || !validPackName(item.name)) continue
        const current = merged.get(item.name)
        if (!current || revision(item) >= revision(current)) {
          merged.set(item.name, item)
          invalid.delete(item.name)
        }
      }
    }
  } catch { /* Offline: expose only this owner's local presets. */ }
  paths.check()
  for (const name of invalid) merged.delete(name)
  return [...merged.values()].sort((a, b) => revision(b) - revision(a))
}

export async function loadStoredPack(ctx: PluginContext, name: string): Promise<ModelMatrixPack | null> {
  const paths = await packFiles()
  const local = await localPack(ctx, paths, name)
  paths.check()
  let res: unknown
  let available = false
  try {
    const out = await requestOwnerPackRpc(paths.owner, 'plugin.fleet-model-matrix.get_pack', { name })
    res = out.reply
    available = out.available
  } catch (err) {
    paths.check()
    // The dashboard API has no connection/profile routing — only active local/default may use it.
    if (paths.legacy && paths.activeGateway && typeof ctx.rest === 'function' && packRpcUnavailable(err)) {
      try {
        res = await ctx.rest(`/packs/${encodeURIComponent(name)}`)
        available = true
      } catch { /* Optional API. */ }
    }
  }
  if (!available && paths.legacy && paths.activeGateway && typeof ctx.rest === 'function') {
    try {
      res = await ctx.rest(`/packs/${encodeURIComponent(name)}`)
      available = true
    } catch { /* Optional API. */ }
  }
  paths.check()
  const remote = available && paths.trusted(res) && namedPack(res.pack, name) ? res.pack : null
  if (!remote || (local && revision(local) > revision(remote))) return local ? normalizePack(local) : null
  const server = normalizePack(remote)
  if (!local || (remote.created_at && local.created_at && remote.created_at !== local.created_at)) return server
  const overlay = optionalLocalPack(local)
  return overlay ? restoreLocalBindings(server, overlay, remote) : server
}

// Only an unavailable RPC permits a local-only mutation. A missing response,
// rejection, ambiguous result or wrong owner must leave both mirrors intact.
async function mutateStoredPack(paths: PackFiles, method: 'save_pack' | 'delete_pack', params: Record<string, unknown>) {
  paths.check()
  let reply: unknown
  let available = false
  try {
    const out = await requestOwnerPackRpc(paths.owner, `plugin.fleet-model-matrix.${method}`, params)
    reply = out.reply
    available = out.available
  } catch (err) {
    paths.check()
    if (!packRpcUnavailable(err)) throw err
    return
  }
  if (!available) return
  paths.check()
  if (!paths.trusted(reply) || reply.ok !== true) {
    throw new Error(isPlainObject(reply) && typeof reply.detail === 'string' ? reply.detail : 'Preset change was not confirmed.')
  }
  return reply
}

export async function saveStoredPack(ctx: PluginContext, pack: ModelMatrixPack): Promise<ModelMatrixPack> {
  const paths = await packFiles()
  const file = paths.file(pack.name)
  checkRouteInputs(pack)
  const clean = normalizePack({ ...pack, updated_at: new Date().toISOString() })
  checkRouteInputs(clean)
  const invalid = validatePack(clean).find(issue => issue.severity === 'error')
  if (invalid || clean.name !== pack.name) throw new Error(invalid?.message || 'Invalid preset name.')
  const reply = await mutateStoredPack(paths, 'save_pack', { pack: withoutProviderBindings(clean), overwrite: true })
  let saved = clean
  if (reply) {
    if (!namedPack(reply.pack, clean.name) || !Number.isFinite(revision(reply.pack))) {
      throw new Error('Preset save did not return a matching revision.')
    }
    checkRouteInputs(reply.pack)
    const canonical = normalizePack(reply.pack)
    checkRouteInputs(canonical)
    saved = restoreLocalBindings(canonical, clean, reply.pack)
  }
  const { index } = await localPackIndex(ctx, paths)
  paths.check()
  await writeJsonFile(ctx, file, saved)
  paths.check()
  index.set(saved.name, summarizePack(saved))
  await writeJsonFile(ctx, paths.index, Object.fromEntries(index))
  paths.check()
  return saved
}

export async function deleteStoredPack(ctx: PluginContext, name: string): Promise<void> {
  const paths = await packFiles()
  const file = paths.file(name)
  const reply = await mutateStoredPack(paths, 'delete_pack', { name })
  if (reply && typeof reply.deleted !== 'boolean') throw new Error('Preset deletion was not confirmed.')
  const { index } = await localPackIndex(ctx, paths)
  const prior = index.get(name) ?? await localPack(ctx, paths, name)
  paths.check()
  index.delete(name)
  await writeJsonFile(ctx, paths.index, Object.fromEntries(index))
  paths.check()
  let removed = !ctx.files
  try {
    if (typeof ctx.files?.trash === 'function') removed = (await ctx.files.trash('data', toFlatDataFilename(file))).ok
    else if (typeof ctx.files?.delete === 'function') {
      await ctx.files.delete('data', file)
      removed = true
    }
  } catch { /* Absent or unsupported. */ }
  paths.check()
  const key = `files_fallback:${file}`
  if (removed) ctx.storage.remove(key)
  else if (prior) ctx.storage.set(key, { deletedThrough: prior.updated_at ?? '' })
}

let pendingSnapshotIndexWrite: Promise<void> = Promise.resolve()

export async function saveClientSnapshot(ctx: PluginContext, snap: RollbackSnapshot): Promise<void> {
  const sanitized: RollbackSnapshot = {
    ...snap,
    sections: stripSecrets(snap.sections)
  }
  await writeJsonFile(ctx, `snapshots/${sanitized.snapshot_id}.json`, sanitized)
  const updateIndex = pendingSnapshotIndexWrite.then(async () => {
    const index = await readJsonFile<RollbackSnapshot[]>(ctx, SNAPSHOTS_INDEX_FILE, [])
    const next = [sanitized, ...index.filter(s => s.snapshot_id !== sanitized.snapshot_id)].slice(0, 100)
    await writeJsonFile(ctx, SNAPSHOTS_INDEX_FILE, next)
  })
  pendingSnapshotIndexWrite = updateIndex.catch(() => {})
  await updateIndex
}

export async function listAllSnapshots(
  ctx: PluginContext,
  targets: FleetTarget[]
): Promise<RollbackSnapshot[]> {
  const localList = await readJsonFile<RollbackSnapshot[]>(ctx, SNAPSHOTS_INDEX_FILE, [])
  const key = (snap: RollbackSnapshot) => JSON.stringify([snap.connection_id, snap.profile, snap.snapshot_id])
  const byId = new Map<string, RollbackSnapshot>(localList.map(s => [key(s), s]))
  const reachable = targets.filter(t => t.reachable)
  let cursor = 0
  // Limit concurrent reads, not the number of agents whose backups are visible.
  await Promise.all(Array.from({ length: Math.min(3, reachable.length) }, async () => {
    while (cursor < reachable.length) {
      const target = reachable[cursor++]
      try {
        const res = await host.requestProfile<{ snapshots?: RollbackSnapshot[] }>(
          resolveRouteArg(target.route),
          'plugin.fleet-model-matrix.list_snapshots',
          { profile: target.targetProfile },
          8_000
        )
        for (const snap of res?.snapshots ?? []) {
          if (snap.profile !== target.targetProfile || !snap.snapshot_id) continue
          const routed = { ...snap, connection_id: target.connectionId, handle: target.handle, tier: 'A' as const }
          byId.set(key(routed), routed)
        }
      } catch {
        // The target may only support local CLI backups.
      }
    }
  }))

  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export function loadTargetGroups(ctx: PluginContext): TargetGroup[] {
  return ctx.storage.get<TargetGroup[]>(TARGET_GROUPS_STORAGE_KEY, [])
}

export function saveTargetGroups(ctx: PluginContext, groups: TargetGroup[]): void {
  ctx.storage.set(TARGET_GROUPS_STORAGE_KEY, groups)
}

function activePackKey() {
  const owner = packOwner()
  return owner.connectionId === 'local' && owner.profile === 'default'
    ? ACTIVE_PACK_STORAGE_KEY : `${ACTIVE_PACK_STORAGE_KEY}:${JSON.stringify(owner)}`
}

export function getStoredActivePackName(ctx: PluginContext): string {
  return ctx.storage.get<string>(activePackKey(), '')
}

export function setStoredActivePackName(ctx: PluginContext, name: string): void {
  ctx.storage.set(activePackKey(), name)
}

type DelegationRow = Record<string, unknown>

function delegationRows(value: unknown, field: string) {
  const rows = new Map<string, DelegationRow>()
  if (value === undefined) return rows
  if (!Array.isArray(value)) throw new Error(`Expected a list of delegation ${field}.`)
  for (const row of value) {
    if (!isPlainObject(row) || typeof row.name !== 'string' || !row.name.trim() || rows.has(row.name.trim())) {
      throw new Error(`Delegation ${field} require unique, nonempty names.`)
    }
    rows.set(row.name.trim(), row)
  }
  return rows
}

// Like core.diff_engine, upsert in target order, appending only new names.
// A supplied preset is authoritative for its own options even in patch mode.
function mergeDelegationRows(
  field: 'options' | 'presets' | 'profiles', current: unknown, incoming: unknown, patch: boolean
): DelegationRow[] {
  const existing = delegationRows(current, field)
  const result = patch ? new Map(existing) : new Map<string, DelegationRow>()
  for (const [name, row] of delegationRows(incoming, field)) {
    const old = existing.get(name)
    if (field === 'options') {
      const option = mergeRoute('option', old ?? {}, row, !patch)
      if (old && Array.isArray(row.fallback_providers)) {
        option.fallback_providers = mergeFallbacks(old.fallback_providers, row.fallback_providers, 'replace')
      }
      result.set(name, option)
    } else if (field === 'presets') {
      result.set(name, { ...row, options: mergeDelegationRows('options', old?.options, row.options, false) })
    } else {
      result.set(name, patch ? { ...old, ...row } : row)
    }
  }
  return [...result.values()]
}

function buildSectionCommands(
  pack: ModelMatrixPack,
  effectiveScope: PackScope,
  rawBefore: Record<string, unknown>
): Array<{ key: string; value: unknown; force: boolean }> {
  const commands: Array<{ key: string; value: unknown; force: boolean }> = []

  // Plane A: auxiliary — single merged section write with target api_key preservation
  if (effectiveScope.auxiliary) {
    const curAux = isPlainObject(rawBefore.auxiliary) ? deepClone(rawBefore.auxiliary as Record<string, unknown>) : {}
    for (const retired of RETIRED_AUX_SLOTS) delete curAux[retired]
    const packAux = deepClone(pack.auxiliary as Record<string, unknown>)
    for (const retired of RETIRED_AUX_SLOTS) delete packAux[retired]

    const nextAux: Record<string, unknown> = pack.merge_mode.auxiliary === 'replace' ? {} : curAux
    for (const gk of AUX_GLOBAL_KEYS) {
      if (gk in packAux && packAux[gk] !== undefined) {
        nextAux[gk] = packAux[gk]
      } else if (pack.merge_mode.auxiliary === 'replace' && gk in curAux) {
        nextAux[gk] = curAux[gk]
      }
    }
    for (const [slotKey, slotVal] of Object.entries(packAux)) {
      if (AUX_GLOBAL_KEYS.has(slotKey) || !isPlainObject(slotVal)) continue
      const existingSlot = isPlainObject(curAux[slotKey]) ? (curAux[slotKey] as Record<string, unknown>) : undefined
      nextAux[slotKey] = mergeRoute('auxiliary', existingSlot ?? {}, slotVal, pack.merge_mode.auxiliary === 'replace')
    }
    commands.push({ key: 'auxiliary', value: nextAux, force: true })
  }

  // Plane B: delegation — single merged section write preserving target route api_key & custom backends
  if (effectiveScope.delegation) {
    const curDel = isPlainObject(rawBefore.delegation) ? deepClone(rawBefore.delegation as Record<string, unknown>) : {}
    const { backends, ...fields } = deepClone(pack.delegation)
    const nextDel = mergeRoute('delegation', curDel, fields)
    if (nextDel.provider === 'auto') nextDel.provider = ''
    const curBackends = isPlainObject(curDel.backends) ? curDel.backends : {}
    const patch = pack.merge_mode.delegation === 'patch'
    // Saving a sparse selection supplies both empty editor templates. A
    // template has no named upserts and must not reset local selectors.
    const templates = patch ? normalizeDelegation({}).backends : undefined
    const mm = backends?.model_map
    if (isPlainObject(mm) && !settingsMatch(mm, templates?.model_map)) {
      const prior = isPlainObject(curBackends.model_map) ? curBackends.model_map : {}
      const next: Record<string, unknown> = { ...prior, ...mm }
      for (const field of ['options', 'presets'] as const) {
        if (!patch || field in mm) next[field] = mergeDelegationRows(field, prior[field], mm[field], patch)
      }
      for (const field of ['default', 'active_preset'] as const) {
        if (!patch || field in mm) next[field] = String(mm[field] ?? '').trim()
      }
      curBackends.model_map = next
    }
    const routes = backends?.profile_routes
    if (isPlainObject(routes) && !settingsMatch(routes, templates?.profile_routes)) {
      const prior = isPlainObject(curBackends.profile_routes) ? curBackends.profile_routes : {}
      const next: Record<string, unknown> = patch ? { ...prior } : { ...routes }
      if ('profiles' in routes) next.profiles = mergeDelegationRows('profiles', prior.profiles, routes.profiles, patch)
      if (patch && 'default' in routes) next.default = String(routes.default ?? '').trim()
      curBackends.profile_routes = next
    }
    if (Object.keys(curBackends).length) nextDel.backends = curBackends
    commands.push({ key: 'delegation', value: nextDel, force: true })
  }

  // Plane C: moa — single merged section write preserving save_traces/trace_dir & flattened mirrors
  if (effectiveScope.moa) {
    const curMoa = isPlainObject(rawBefore.moa) ? deepClone(rawBefore.moa as Record<string, unknown>) : {}
    const nextMoa: Record<string, unknown> = { ...curMoa }
    const nextPresets: Record<string, unknown> =
      pack.merge_mode.moa === 'patch' && isPlainObject(curMoa.presets)
        ? { ...deepClone(curMoa.presets as Record<string, unknown>), ...deepClone(pack.moa.presets) }
        : deepClone(pack.moa.presets)

    nextMoa.default_preset = pack.moa.default_preset
    nextMoa.active_preset = pack.moa.active_preset
    nextMoa.privacy_filter = pack.moa.privacy_filter
    nextMoa.presets = nextPresets
    Object.assign(nextMoa, buildFlattenedMoaFields({ ...pack.moa, presets: nextPresets as ModelMatrixPack['moa']['presets'] }))
    commands.push({ key: 'moa', value: nextMoa, force: true })
  }

  // Opt-in planes
  if (effectiveScope.model && pack.model) {
    const curM = isPlainObject(rawBefore.model) ? deepClone(rawBefore.model as Record<string, unknown>) : {}
    const nextM = mergeRoute('model', curM, deepClone(pack.model), pack.merge_mode.model === 'replace')
    commands.push({ key: 'model', value: nextM, force: true })
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    const nextFb = mergeFallbacks(rawBefore.fallback_providers, pack.fallback_providers, pack.merge_mode.fallback_providers)
    commands.push({ key: 'fallback_providers', value: nextFb, force: true })
  }
  if (effectiveScope.providers && pack.providers) {
    const curP = isPlainObject(rawBefore.providers) ? deepClone(rawBefore.providers as Record<string, unknown>) : {}
    const cleanStubs = sanitizeProviderStubs(pack.providers) ?? {}
    const nextP: Record<string, unknown> = pack.merge_mode.providers === 'replace' ? {} : curP
    for (const [slug, stub] of Object.entries(cleanStubs)) {
      const ex = isPlainObject(curP[slug]) ? (curP[slug] as Record<string, unknown>) : undefined
      nextP[slug] = pack.merge_mode.providers === 'patch' && ex ? mergeStub(slug, ex, stub) : deepClone(stub)
    }
    commands.push({ key: 'providers', value: nextP, force: true })
  }

  return commands
}

const TIER_B_PLANES: PlaneKey[] = ['auxiliary', 'delegation', 'moa', 'model', 'fallback_providers', 'providers']
const TIER_B_FOREGROUND = { spawnPriority: 'foreground' as const }
const SAFE_CONFIG_SEGMENT = /^[A-Za-z0-9_-]+$/
type TierBChange = NonNullable<RollbackSnapshot['tier_b_changes']>[number]
// Presence only, never the contents of out-of-scope routes. Older snapshots
// still get the live destination check but cannot identify an omitted plane.
type TierBSnapshot = RollbackSnapshot & { tier_b_context?: PlaneKey[] }

function tierBRouteMatches(target: FleetTarget): boolean {
  return target.route.connectionId === target.connectionId && target.route.targetProfile === target.targetProfile
}

function settingsMatch(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => settingsMatch(v, b[i]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a)
    return keys.length === Object.keys(b).length && keys.every(k =>
      Object.hasOwn(b, k) && settingsMatch(a[k], b[k])
    )
  }
  return false
}

// Only these exact route defaults are equivalent to absence. Omit them from
// both sides of Tier B changes, never whitelist protected paths or CLI values.
// Preserve identity when there is nothing for a scrubbed preview to confirm.
function tierBSettings<T extends Partial<Record<PlaneKey, unknown>>>(source: T): T {
  let changed = false
  function route(row: unknown) {
    if (!isPlainObject(row)) return row
    const headers = row.headers
    const emptyHeaders = isPlainObject(headers) && Object.getPrototypeOf(headers) === Object.prototype &&
      Reflect.ownKeys(headers).length === 0
    if (row.api_key !== '' && !emptyHeaders) return row
    const copy = { ...row }
    if (row.api_key === '') delete copy.api_key
    if (emptyHeaders) delete copy.headers
    changed = true
    return copy
  }
  const next = { ...source }
  if (isPlainObject(source.model)) next.model = route(source.model)
  if (isPlainObject(source.auxiliary)) {
    next.auxiliary = Object.fromEntries(Object.entries(source.auxiliary).map(([slot, row]) =>
      [slot, AUX_GLOBAL_KEYS.has(slot) ? row : route(row)]))
  }
  if (Array.isArray(source.fallback_providers)) next.fallback_providers = source.fallback_providers.map(route)
  return changed ? next : source
}

function hasProtectedConfig(value: unknown, path = ''): boolean {
  if (Array.isArray(value)) return value.some(item => hasProtectedConfig(item))
  if (isPlainObject(value)) {
    const stub = /^providers\.([^.]+)$/.exec(path)?.[1]
    return Object.entries(value).some(([key, child]) => {
      if (stub && safeStubAlias(stub, value, key)) return hasProtectedConfig(child)
      return bindingKey(key) || hasProtectedConfig(child, path === 'providers' ? `providers.${key}` : '')
    })
  }
  return typeof value === 'string' &&
    /\*{3}|\[redacted|⟨redacted|\$\{|^[^\s]{4}\.\.\.[^\s]{4}$|:\/\/[^/\s]+@|[?&](?:[^=&]*key|[^=&]*token|[^=&]*secret|password)=/i.test(value)
}

function validTierBPath(key: string): boolean {
  const [plane, ...parts] = key.split('.')
  return TIER_B_PLANES.includes(plane as PlaneKey) &&
    parts.every(part => SAFE_CONFIG_SEGMENT.test(part) &&
      !bindingKey(part) && !['__proto__', 'constructor', 'prototype'].includes(part))
}

function planTierBChanges(key: string, before: unknown, after: unknown): TierBChange[] {
  if (settingsMatch(before, after)) return []
  const leaf = key.split('.').at(-1) ?? ''
  if (bindingKey(leaf) && (before === '' || before == null) && (after === '' || after == null)) return []
  if (validTierBPath(key) && !hasProtectedConfig(before, key) && !hasProtectedConfig(after, key)) {
    return [{ key, before, after }]
  }

  // Update safe siblings in place, leaving opaque credentials in Hermes. Refuse array
  // replacements and provider/endpoint changes in blocks that carry credentials.
  if (validTierBPath(key) && isPlainObject(before) && isPlainObject(after) &&
    settingsMatch(before.provider, after.provider) && settingsMatch(before.base_url, after.base_url) &&
    settingsMatch(before.api_mode, after.api_mode)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    if ([...keys].every(part => SAFE_CONFIG_SEGMENT.test(part))) {
      return [...keys].flatMap(part => planTierBChanges(`${key}.${part}`, before[part], after[part]))
    }
  }
  throw new Error(`Tier B cannot safely change ${key} because it contains credentials or redacted values.`)
}

function tierBValueAt(config: Record<string, unknown>, key: string): unknown {
  let value: unknown = tierBSettings(config)
  for (const part of key.split('.')) {
    if (!isPlainObject(value) || !Object.hasOwn(value, part)) return undefined
    value = value[part]
  }
  return value
}

function tierBAddressIsUnambiguous(config: Record<string, unknown>, key: string): boolean {
  let value: unknown = config
  for (const part of key.split('.')) {
    if (!isPlainObject(value) || Object.keys(value).some(k => k.startsWith(`${part}.`))) return false
    value = Object.hasOwn(value, part) ? value[part] : undefined
  }
  return true
}

async function readTierBRevision(target: FleetTarget): Promise<number> {
  const res = await host.requestProfile<{ mtime?: number }>(
    resolveRouteArg(target.route), 'config.get', { key: 'mtime', profile: target.targetProfile }, 15_000, TIER_B_FOREGROUND
  )
  if (typeof res?.mtime !== 'number' || !Number.isFinite(res.mtime) || res.mtime < 0) {
    throw new Error('Target config revision could not be read.')
  }
  return res.mtime
}

function incompleteSettings(res: Record<string, unknown>, target: FleetTarget) {
  return failedPackRpc(res) || res.truncated || res.redacted || res.masked || res.hidden || res.projection ||
    res.projected || res.complete === false || (res.profile !== undefined && res.profile !== target.targetProfile)
}

function requireCompleteTierBRead(res: Record<string, unknown>, target: FleetTarget) {
  if (incompleteSettings(res, target)) {
    throw incompleteProfile(target)
  }
}

// Only the legacy full-config backend supports this getter. A display-only
// gateway must not be confused with an empty writable profile.
async function hasFullConfigBackend(target: FleetTarget) {
  const res = await host.requestProfile<Record<string, unknown>>(
    resolveRouteArg(target.route), 'config.get', { key: 'provider', profile: target.targetProfile }, 15_000, TIER_B_FOREGROUND
  ).catch(() => null)
  return res && !incompleteSettings(res, target) && typeof res.provider === 'string'
}

async function readTierBState(target: FleetTarget, checkProjection = false): Promise<{
  config: Record<string, unknown>
  mtime: number
}> {
  const mtime = await readTierBRevision(target)
  const route = resolveRouteArg(target.route)
  const res = await host.requestProfile<Record<string, unknown>>(
    route, 'config.get', { key: 'full', profile: target.targetProfile }, 25_000, TIER_B_FOREGROUND
  )
  const config = res?.config
  if (!isPlainObject(config)) throw new Error('Target config could not be read.')
  requireCompleteTierBRead(res, target)
  if (checkProjection && !TIER_B_PLANES.some(plane => Object.hasOwn(config, plane)) &&
      !(await hasFullConfigBackend(target))) throw incompleteProfile(target)
  if (await readTierBRevision(target) !== mtime) throw new Error('Target config changed during readback. Refresh and retry.')
  return { config, mtime }
}

function tierBCliArgs(route: PluginProfileRoute, key: string, value: unknown): string[] {
  if (!validTierBPath(key) || hasProtectedConfig(value, key)) throw new Error(`Unsafe Tier-B config path ${key}.`)
  const prefix = ['-p', route.targetProfile, 'config']
  if (value === undefined) return [...prefix, 'unset', key]
  const serialized = typeof value === 'string' ? value : JSON.stringify(value)
  return [...prefix, 'set', '--force', ...(serialized.startsWith('-') ? ['--'] : []), key, serialized]
}

// The destination check tolerates sparse live settings, skipping malformed
// rows. For an inverse provider edit those rows could hide a bound consumer.
// Check the route containers without requiring a full, exportable pack.
function checkTierBRecoveryContext(config: Record<string, unknown>, changes: TierBChange[], context: PlaneKey[] = []) {
  const incomplete = new Error('Tier B requires a complete target config read.')
  const object = (value: unknown) => {
    if (!isPlainObject(value)) throw incomplete
    return value
  }
  function routes(value: unknown) {
    if (!Array.isArray(value)) throw incomplete
    for (const item of value) route(item)
  }
  function route(value: unknown) {
    const row = object(value)
    for (const key of ['provider', 'base_url', 'api_mode']) {
      if (key in row && (typeof row[key] !== 'string' || hasProtectedConfig(row[key]))) throw incomplete
    }
    // Unknown binding aliases and malformed credentials are not proof of
    // an empty default. Known bindings are checked per destination below.
    if (('api_key' in row && typeof row.api_key !== 'string') || ('headers' in row && !isPlainObject(row.headers)) ||
        Object.keys(row).some(key => bindingKey(key) && !protectedConfigKey(key))) throw incomplete
    if (row.fallback_chain != null) routes(row.fallback_chain)
    if (row.fallback_providers != null) routes(row.fallback_providers)
    return row
  }
  if (context.some(plane => !Object.hasOwn(config, plane))) throw incomplete
  if ('providers' in config) {
    for (const stub of Object.values(object(config.providers))) route(stub)
  }
  if (!changes.some(change => change.key.split('.')[0] === 'providers')) return
  if ('model' in config) route(config.model)
  if ('fallback_providers' in config) routes(config.fallback_providers)
  if ('auxiliary' in config) {
    for (const [name, slot] of Object.entries(object(config.auxiliary))) if (!AUX_GLOBAL_KEYS.has(name)) route(slot)
  }
  if ('delegation' in config) {
    const { backends } = route(config.delegation)
    const map = backends === undefined ? undefined : object(backends).model_map
    if (map !== undefined) {
      const mm = object(map)
      for (const group of [mm, ...delegationRows(mm.presets, 'presets').values()]) {
        for (const option of delegationRows(group.options, 'options').values()) route(option)
      }
    }
  }
  if ('moa' in config) {
    const moa = object(config.moa)
    const presets = moa.presets === undefined ? [] : Object.values(object(moa.presets)).map(object)
    for (const block of [moa, ...presets]) {
      if ('aggregator' in block) route(block.aggregator)
      if ('reference_models' in block) routes(block.reference_models)
    }
  }
}

// Simulate actual CLI set/unset operations in recovery order. Copy only the
// path being restored; the rest of the live routes (including keys omitted
// from the snapshot) must participate in each destination check.
function tierBRestoreStep(config: Record<string, unknown>, change: TierBChange): Record<string, unknown> {
  const { key, before, after } = change
  const current = tierBValueAt(config, key)
  if (settingsMatch(current, before)) return config // Already restored, or a push that stopped early.
  if (!settingsMatch(current, after) || !tierBAddressIsUnambiguous(config, key)) {
    throw new Error(`Cannot restore ${key} because it changed after the snapshot.`)
  }
  const next = { ...config }
  const parts = key.split('.')
  const leaf = parts.pop()!
  let parent = next
  for (const part of parts) {
    const child = parent[part]
    if (!isPlainObject(child)) throw new Error('Ambiguous Tier B config path.')
    const copy = { ...child }
    parent[part] = copy
    parent = copy
  }
  if (before === undefined) delete parent[leaf]
  else parent[leaf] = before
  return next
}

function tierBRoutesMatch(actual: Record<string, unknown>, expected: Record<string, unknown>) {
  const live = tierBSettings(actual)
  return TIER_B_PLANES.every(plane => settingsMatch(live[plane], expected[plane]))
}

async function applyTierBChanges(
  target: FleetTarget,
  changes: TierBChange[],
  state: { config: Record<string, unknown>; mtime: number },
  direction: 'push' | 'rollback',
  onWrite?: () => void
): Promise<{ config: Record<string, unknown>; mtime: number }> {
  // Recovery has no incoming pack selection. Compare the complete, unsanitized
  // live destinations, not a normalized pack or the changed planes alone.
  const recovery = direction === 'rollback' && normalizePack({ scope: { auxiliary: false, delegation: false, moa: false } })
  let projected = tierBSettings(state.config)
  const commands = changes.map(change => {
    const before = direction === 'push' ? change.before : change.after
    const after = direction === 'push' ? change.after : change.before
    const argv = tierBCliArgs(target.route, change.key, after)
    if (recovery) {
      const next = tierBRestoreStep(projected, change)
      if (next !== projected) checkDestinations(projected, next, 'B', recovery)
      projected = next
    }
    return { key: change.key, before, after, argv, expected: recovery && projected }
  })
  for (const command of commands) {
    const plane = command.key.split('.')[0]
    const fresh = await readTierBState(target, true)
    if (fresh.mtime !== state.mtime || (recovery
      ? !tierBRoutesMatch(fresh.config, tierBSettings(state.config))
      : !settingsMatch(fresh.config[plane], state.config[plane]))) {
      throw new Error(`Target config changed before writing ${command.key}.`)
    }
    state = fresh
    const current = tierBValueAt(state.config, command.key)
    if (settingsMatch(current, command.after)) continue
    if (!settingsMatch(current, command.before) || !tierBAddressIsUnambiguous(state.config, command.key)) {
      throw new Error(`Target config changed before writing ${command.key}.`)
    }
    let result: { blocked?: boolean; code?: number }
    onWrite?.()
    try {
      result = await host.requestProfile<typeof result>(
        resolveRouteArg(target.route), 'cli.exec', { argv: command.argv, timeout: 25 }, 30_000, TIER_B_FOREGROUND
      )
    } catch {
      throw new Error(`Tier-B CLI write for ${command.key} did not return a result.`)
    }
    if (result?.blocked || result?.code !== 0) throw new Error(`Tier-B CLI refused the write for ${command.key}.`)
    state = await readTierBState(target, true)
    if (!settingsMatch(tierBValueAt(state.config, command.key), command.after) ||
        (command.expected && !tierBRoutesMatch(state.config, command.expected))) {
      throw new Error(`Readback verification failed for ${command.key}.`)
    }
  }
  if (commands.some(c => !settingsMatch(tierBValueAt(state.config, c.key), c.after))) {
    throw new Error(`Config changed before ${direction} verification.`)
  }
  return state
}

// Only the Tier B planner sees the target's local values. Never serialize its
// resolved configuration as a pack for a different profile (or for Tier A).
function planTarget(pack: ModelMatrixPack, before: Record<string, unknown>, tier: 'A' | 'B') {
  if (tier === 'B') {
    before = tierBSettings(before)
    pack = tierBSettings(pack)
  }
  const commands = buildSectionCommands(pack, pack.scope, before)
  const sections = Object.fromEntries(commands.map(({ key, value }) => [key, value]))
  const after = { ...before, ...sections }
  const moved = checkDestinations(before, after, tier, pack)
  const changes = tier === 'B'
    ? commands.flatMap(({ key, value }) => planTierBChanges(key, before[key], value))
    : []
  for (const change of changes) {
    if (!tierBAddressIsUnambiguous(before, change.key)) throw new Error('Ambiguous Tier B config path.')
  }
  const resolved = { ...pack, ...sections }
  // The structural diff normalizes the live delegation side. Match that view
  // for preview/readback only; keep local row metadata in the actual commands.
  if (tier === 'B' && pack.scope.delegation) resolved.delegation = normalizeDelegation(after.delegation)
  return { moved, changes, before, after, resolved }
}

function reviewedSettingsChanged(inspection: TargetInspection, config: Record<string, unknown>, scope: PackScope): boolean {
  return TIER_B_PLANES.some(plane => {
    // A Tier B stub edit can redirect a consumer outside the selected planes.
    // Check both sides of that relationship before trusting a full read.
    const dependency = inspection.tier === 'B' && (scope.providers || plane === 'providers')
    if (!scope[plane] && !dependency) return false
    const context = plane === 'providers' ? 'providers' : undefined
    return !settingsMatch(stripSecrets(config[plane], context), stripSecrets(inspection.rawConfig[plane], context))
  })
}

/** Compare only the effective scope, after per-agent skips and provider remapping. */
export async function previewTargetChanges(
  inspection: TargetInspection, pack: ModelMatrixPack, decision: PushTargetDecision
): Promise<DiffItem[]> {
  const { pack: proposed, effectiveScope } = targetView(inspection, pack, decision)
  if (!Object.values(effectiveScope).some(Boolean)) return []
  const invalid = validatePack(proposed).find(issue => issue.severity === 'error')
  if (invalid) throw new Error(invalid.message)
  const plan = planTarget(proposed, inspection.rawConfig, inspection.tier)
  if (inspection.tier === 'B') {
    // inspectTarget also renders real API keys as ''. Never authorize a blank
    // from that projection alone, including routes redirected by a stub edit.
    if (plan.before !== inspection.rawConfig) {
      const live = await readTierBState(inspection.target, true)
      if (live.mtime !== inspection.mtime || reviewedSettingsChanged(inspection, live.config, effectiveScope)) {
        throw new Error('Target config changed since inspection. Refresh and retry.')
      }
      planTarget(proposed, live.config, 'B')
    }
    const diff = buildStructuralDiff(stripSecrets(plan.before), stripSecrets(plan.resolved), effectiveScope)
    return [...diff.changed, ...diff.added, ...diff.removed]
  }
  const release = await retainRouteSocket(inspection.target.route, { spawnPriority: 'foreground' })
  try {
    return await previewTierA(inspection, proposed, plan)
  } finally {
    release()
  }
}

// The original 1.1.0 RPC has no guard bit. A read-only empty selection must
// fail both schema validation AND the shared preview/apply patch builder.
// Neither a version string nor an optimistic `ok` proves either capability.
async function requireRouteGuard(target: FleetTarget) {
  const scope = { auxiliary: false, delegation: false, moa: false, model: true, providers: false, fallback_providers: false }
  const probe = await host.requestProfile<{
    ok: boolean; code?: string; issues?: { severity: string; code: string; path: string }[]
  }>(resolveRouteArg(target.route), 'plugin.fleet-model-matrix.preview_pack', {
    profile: target.targetProfile, scope, pack: { name: 'route-guard-check', version: 1, scope, model: { default: '' } }
  }, 15_000, TIER_B_FOREGROUND)
  if (probe?.ok !== false || probe.code !== 'routing_credential_conflict' || !probe.issues?.some(issue =>
    issue.severity === 'error' && issue.code === 'invalid_route_binding' && issue.path === 'model.provider')) {
    throw new Error('Update Fleet Model Matrix on this target before switching provider or endpoint. Route guards not confirmed.')
  }
}

async function previewTierA(inspection: TargetInspection, proposed: ModelMatrixPack, plan: ReturnType<typeof planTarget>): Promise<DiffItem[]> {
  const { target } = inspection
  if (plan.moved) await requireRouteGuard(target)
  type Row = { section: PlaneKey; path: string; before?: unknown; after?: unknown }
  const result = await host.requestProfile<{
    ok: boolean; detail?: string; managed_error?: string; issues?: {message: string}[]
    preview_after?: Record<string, unknown>
    mtime: number; diff?: { added: Row[]; changed: Row[]; removed: Row[]; total_changes: number }
  }>(resolveRouteArg(target.route), 'plugin.fleet-model-matrix.preview_pack', {
    profile: target.targetProfile, pack: rpcPack(proposed), scope: proposed.scope, merge_mode: proposed.merge_mode
  }, 15_000, TIER_B_FOREGROUND)
  if (result?.ok !== true || !result.diff) {
    throw new Error(result?.detail || result?.managed_error || result?.issues?.[0]?.message ||
      'Could not preview changes. Refresh the agent and try again.')
  }
  if (!Number.isFinite(result.mtime) || result.mtime !== inspection.mtime) {
    throw new Error('Settings changed since the last scan. Refresh agents before applying.')
  }
  if (plan.moved) {
    if (!isPlainObject(result.preview_after)) throw new Error('Missing provider route preview. Update the target.')
    checkDestinations(inspection.rawConfig, plan.after, 'A', proposed, result.preview_after)
  }
  const rows: DiffItem[] = []
  for (const kind of ['changed', 'added', 'removed'] as const) {
    for (const row of result.diff[kind]) {
      const context = row.section === 'providers' ? 'stub' : undefined
      rows.push({ plane: row.section, path: row.path, kind,
        before: stripSecrets(row.before, context), after: stripSecrets(row.after, context) })
    }
  }
  if (rows.length !== result.diff.total_changes) throw new Error('Incomplete change preview. Refresh agents.')
  return rows
}

type TierAWriteReply = {
  ok?: boolean
  verified?: boolean
  write_verified?: boolean
  code?: string
  detail?: string
  snapshot_id?: string
}

function tierAWriteFailure(reply: TierAWriteReply | undefined, fallback: string) {
  const snapshotId = typeof reply?.snapshot_id === 'string' ? reply.snapshot_id.trim() : ''
  if (!snapshotId && reply?.code !== 'readback_mismatch') return { message: reply?.detail || fallback }
  return {
    snapshotId: snapshotId || undefined,
    writeVerified: reply?.write_verified === true,
    message: [
      reply?.detail,
      reply?.write_verified ? 'Refresh and compare before retrying.' : 'Settings may have changed. Refresh and compare before retrying.',
      snapshotId && `Recovery snapshot ${snapshotId}`
    ].filter(Boolean).join(' ')
  }
}

// Session notices are identifiers only. Never retain the inspection, config,
// RPC detail or backup contents after the push dialog closes.
export function recoveryNotice(owner: string | null, target: FleetTarget, outcome: PushTargetOutcome) {
  if (!owner || outcome.status !== 'error' || !outcome.snapshotId || target.key !== outcome.targetKey) return null
  return {
    key: JSON.stringify([owner, target.connectionId, target.targetProfile, outcome.snapshotId]),
    owner, targetKey: target.key, connectionId: target.connectionId, profile: target.targetProfile,
    handle: target.handle, machine: target.connectionLabel || target.connectionId,
    snapshotId: outcome.snapshotId, writeVerified: outcome.writeVerified === true
  }
}

// An access plan belongs to one review only. Never attach it to a model pack,
// preset, backup, saved group or an unselected agent.
function linkCandidate(info: TargetInspection, id: string) {
  const rows = info.catalogProviders.filter(p => catalogProviderMatches(p, id))
  // An absent, ambiguous or signed-in row is not proof of a missing credential.
  if (rows.length !== 1 || rows[0].configured !== false) return false
  if (!rows[0].auth_type || rows[0].auth_type === 'api_key') return true
  const auth = info.rawConfig?.auth
  return !!auth && typeof auth === 'object' && (auth as Record<string, unknown>).inherit_default_logins === false
}

function validAccessMechanism(value: unknown): value is 'env' | 'vault' | 'inherit' {
  return value === 'env' || value === 'vault' || value === 'inherit'
}

function missingProviders(info: TargetInspection, pack: ModelMatrixPack, choice: PushTargetDecision) {
  const view = computeTargetPackView(pack, choice)
  return collectPackProviders(view.pack, view.effectiveScope).filter(id => linkCandidate(info, id))
}

function accessTarget(info: TargetInspection) {
  const t = info.target
  return info.ok && info.tier === 'A' && t.route?.connectionId === t.connectionId &&
    t.route.targetProfile === t.targetProfile && t.key === `${t.connectionId}::${t.targetProfile}` &&
    Number.isFinite(info.mtime) && info.mtime > 0
}

async function accessRpc(info: TargetInspection, plan: ProviderAccessPlan, action: 'preview' | 'link', expected: number) {
  const target = info.target
  const result = await host.requestProfile<Record<string, unknown>>(
    resolveRouteArg(target.route), 'plugin.fleet-model-matrix.provider_access', {
      action, profile: target.targetProfile, source: plan.source, providers: [...plan.providers],
      source_mtime: plan.sourceMtime, expected_mtime: expected,
      ...(action === 'link' ? { mechanism: plan.mechanism } : {})
    }, action === 'link' ? 45_000 : 15_000, TIER_B_FOREGROUND
  ).catch(() => null)
  const mechanism = result?.mechanism
  if (!validAccessMechanism(mechanism) || (plan.mechanism && mechanism !== plan.mechanism) ||
      !result || result.ok !== true || result.profile !== target.targetProfile || result.source !== plan.source ||
      result.action !== action || incompleteSettings(result, target) || typeof result.mtime !== 'number' ||
      !Number.isFinite(result.mtime) || result.mtime <= 0 || (action === 'preview' && result.mtime !== expected) ||
      JSON.stringify(result.providers) !== JSON.stringify(plan.providers)) {
    throw new Error(action === 'preview'
      ? `Cannot copy access for ${plan.providers.join(', ')} to ${target.handle}. Make sure the source profile has a local API key or shared 1Password reference on this machine, or turn off access copying to sync models only.`
      : `Could not verify provider access on ${target.handle}. Refresh before retrying.`)
  }
  return { mtime: result.mtime, mechanism } as const
}

export async function previewProviderAccess(enabled: boolean, source: TargetInspection | undefined,
  info: TargetInspection, pack: ModelMatrixPack, decision: PushTargetDecision): Promise<ProviderAccessPlan | undefined> {
  if (!enabled || !decision.selected) return
  const providers = missingProviders(info, pack, decision)
  if (!providers.length) return
  if (!source?.ok || !accessTarget(info) || source.target.key === info.target.key ||
      source.target.connectionId !== info.target.connectionId || source.target.route?.connectionId !== info.target.connectionId ||
      source.target.route.targetProfile !== source.target.targetProfile ||
      source.target.key !== `${source.target.connectionId}::${source.target.targetProfile}` ||
      !Number.isFinite(source.mtime) || source.mtime <= 0) {
    throw new Error('Load a different live source on this machine and enable the updated Matrix plugin on the destination.')
  }
  const plan = { source: source.target.targetProfile, sourceMtime: source.mtime,
    targetKey: info.target.key, targetMtime: info.mtime, providers }
  const { mechanism } = await accessRpc(info, plan, 'preview', info.mtime)
  return { ...plan, mechanism }
}

function checkAccessPlan(plan: ProviderAccessPlan, info: TargetInspection, pack: ModelMatrixPack, decision: PushTargetDecision) {
  if (!validAccessMechanism(plan.mechanism) ||
      !decision.selected || !accessTarget(info) || info.target.key !== plan.targetKey || info.mtime !== plan.targetMtime ||
      info.target.targetProfile === plan.source || !plan.providers.length ||
      JSON.stringify(missingProviders(info, pack, decision)) !== JSON.stringify(plan.providers)) {
    throw new Error('The reviewed provider list or destination changed. Refresh and review again.')
  }
}

export async function applyProviderAccess(plan: ProviderAccessPlan, info: TargetInspection,
  pack: ModelMatrixPack, decision: PushTargetDecision, expected: number) {
  checkAccessPlan(plan, info, pack, decision)
  if (!Number.isFinite(expected) || expected <= 0) throw new Error('Missing revision for provider access.')
  return (await accessRpc(info, plan, 'link', expected)).mtime
}

async function verifyAccess(target: FleetTarget, plan: ProviderAccessPlan) {
  // Saving a reference does not guarantee the destination resolved it. Ask
  // that exact profile again, without fetching catalogs from external vendors.
  const reply = await host.requestProfile<ModelOptionsResult & Record<string, unknown>>(
    resolveRouteArg(target.route), 'model.options', { profile: target.targetProfile, include_unconfigured: true },
    15_000, TIER_B_FOREGROUND
  ).catch(() => null)
  if (!reply || incompleteSettings(reply, target) || !Array.isArray(reply.providers) || !plan.providers.every(id => {
    const rows = reply.providers.filter(p => p?.slug === id)
    return rows.length === 1 && rows[0].authenticated === true
  })) throw new Error('Provider access was not verified. Reload the agent and check access before retrying.')
}

export async function pushPackToTarget(
  ctx: PluginContext,
  inspection: TargetInspection,
  pack: ModelMatrixPack,
  decision: PushTargetDecision,
  opts?: { autoEnablePlugins?: boolean; sourcePlugins?: AgentPluginRow[] }
): Promise<PushTargetOutcome> {
  const target = inspection.target
  if (!decision.selected) {
    return { targetKey: target.key, handle: target.handle, status: 'skipped', message: 'Not selected' }
  }
  if (!inspection.ok) {
    return { targetKey: target.key, handle: target.handle, status: 'error', message: inspection.error || 'Target offline' }
  }

  const blocker = evaluateTargetPreflight(
    inspection, pack, inspection.availableProfilesOnMachine, decision, opts
  ).find(issue => issue.severity === 'error')
  if (blocker) {
    return { targetKey: target.key, handle: target.handle, status: 'error', tier: inspection.tier, message: blocker.message }
  }
  const { pack: targetPack, effectiveScope } = targetView(inspection, pack, decision)
  const enabledPlanes = TIER_B_PLANES.filter(p => effectiveScope[p])
  if (enabledPlanes.length === 0) {
    return { targetKey: target.key, handle: target.handle, status: 'skipped', message: 'All planes skipped for this target' }
  }

  const routeArg = resolveRouteArg(target.route)
  const release = await retainRouteSocket(target.route, { spawnPriority: 'foreground' })
  try {
    // Direct pushes do not necessarily pass through the review UI. Complete all
    // route and credential checks before plugin activation or snapshot creation.
    if (inspection.tier === 'B' && !tierBRouteMatches(target)) throw new Error('Tier-B route does not match the selected target.')
    let live = inspection.tier === 'B' ? await readTierBState(target, true)
      : { config: inspection.rawConfig, mtime: inspection.mtime }
    const drifted = () => reviewedSettingsChanged(inspection, live.config, effectiveScope)
    if (live.mtime !== inspection.mtime || drifted()) {
      return { targetKey: target.key, handle: target.handle, status: 'conflict', tier: inspection.tier,
        message: 'Target config changed since preview. Refresh and retry.' }
    }
    let plan = planTarget(targetPack, live.config, inspection.tier)
    const access = decision.accessPlan
    if (access) {
      checkAccessPlan(access, inspection, pack, decision)
      await accessRpc(inspection, access, 'preview', inspection.mtime)
    }
    const reviewed = inspection.tier === 'A' && (plan.moved || access)
      ? await previewTierA(inspection, targetPack, plan) : undefined

    let enabledPlugins: string[] = []
    if (opts?.autoEnablePlugins === true) {
      const requiredPlugins = detectRequiredPluginsForPack(
        targetPack,
        effectiveScope,
        opts?.sourcePlugins ?? []
      )
      if (requiredPlugins.length > 0) {
        enabledPlugins = await ensureRequiredPluginsOnTarget(target.route, requiredPlugins)
      }
    }

    // Enabling a plugin may change the config revision. Never silently accept a
    // concurrent edit to reviewed settings while refreshing that revision.
    let expectedMtime = inspection.mtime
    if (enabledPlugins.length > 0) {
      if (inspection.tier === 'A') {
        const refreshed = await host.requestProfile<Record<string, unknown>>(
          routeArg, 'plugin.fleet-model-matrix.inspect_profile',
          { profile: target.targetProfile }, 10_000, { spawnPriority: 'foreground' }
        )
        if (refreshed?.ok !== true || refreshed.profile !== target.targetProfile ||
            typeof refreshed.mtime !== 'number' || !Number.isFinite(refreshed.mtime) ||
            refreshed.managed || enabledPlanes.some(plane =>
              !Object.hasOwn(refreshed, plane) ||
              !settingsMatch(stripSecrets(refreshed[plane], plane === 'providers' ? 'providers' : undefined), inspection.rawConfig[plane]) ||
              (Array.isArray(refreshed.locked_sections) && refreshed.locked_sections.includes(plane))
            )) {
          return { targetKey: target.key, handle: target.handle, status: 'conflict', tier: 'A',
            message: 'Could not confirm the reviewed settings after plugin activation. Refresh agents.' }
        }
        if (enabledPlugins.includes('advanced-delegation') && refreshed.advanced_delegation_active !== true) {
          throw new Error('Advanced delegation is not active yet. Reload the agent and try again.')
        }
        expectedMtime = refreshed.mtime
        if (plan.moved) await previewTierA({ ...inspection, mtime: expectedMtime }, targetPack, plan)
      } else {
        live = await readTierBState(target, true)
        if (drifted()) {
          return { targetKey: target.key, handle: target.handle, status: 'conflict', tier: 'B',
            message: 'Settings changed during plugin activation. Refresh agents.' }
        }
        plan = planTarget(targetPack, live.config, 'B')
      }
    }

    const syncedMsg =
      enabledPlugins.length > 0 ? `Synced (enabled ${enabledPlugins.join(', ')})` : 'Synced'

    // Only change access after model routing has been verified. Access-only
    // pushes must not rewrite a matching model or create a spurious backup.
    if (access && reviewed?.length === 0) {
      const newMtime = await applyProviderAccess(access, inspection, pack, decision, expectedMtime)
      await verifyAccess(target, access)
      return { targetKey: target.key, handle: target.handle, tier: 'A', status: 'verified', verified: true,
        newMtime, enabledPlugins, verifiedChanges: 0,
        message: `Hermes reports authenticated: ${access.providers.join(', ')}.` }
    }

    // Try Tier-A atomic plugin RPC first
    if (inspection.tier === 'A') {
      try {
        // When provider access is opted in, validate access BEFORE applying
        // model changes in one server-side step. No secrets enter the pack.
        const atomicAccess = access && validAccessMechanism(access.mechanism) ? access : undefined
        const write = {
          pack: rpcPack(targetPack), merge_mode: targetPack.merge_mode, scope: effectiveScope,
          snapshot_label: `Pre-push: ${targetPack.title || targetPack.name}`
        }
        const res = await host.requestProfile<TierAWriteReply & {
          new_mtime?: number
          access_verified?: boolean
          verified_diff?: { total_changes?: number }
        }>(
          routeArg,
          atomicAccess ? 'plugin.fleet-model-matrix.provider_access' : 'plugin.fleet-model-matrix.apply_pack',
          {
            profile: target.targetProfile, expected_mtime: expectedMtime,
            ...(atomicAccess ? {
              action: 'apply', mechanism: atomicAccess.mechanism, source: atomicAccess.source,
              source_mtime: atomicAccess.sourceMtime, providers: [...atomicAccess.providers], write
            } : { ...write, dry_run: false })
          },
          45_000,
          { spawnPriority: 'foreground' }
        )

        if (res?.ok && res.verified === true) {
          let newMtime = res.new_mtime
          if (access) {
            try {
              if (atomicAccess) {
                if (res.access_verified !== true) throw new Error('Access copy not verified')
              } else {
                newMtime = await applyProviderAccess(access, inspection, pack, decision, newMtime ?? 0)
              }
              await verifyAccess(target, access)
            } catch {
              return { targetKey: target.key, handle: target.handle, tier: 'A', status: 'error',
                snapshotId: res.snapshot_id, enabledPlugins, newMtime, writeVerified: true,
                message: 'Model settings saved. Provider access was not verified. Refresh before retrying.' }
            }
          }
          return {
            targetKey: target.key,
            handle: target.handle,
            status: 'verified',
            tier: 'A',
            verified: true,
            snapshotId: res.snapshot_id,
            newMtime,
            verifiedChanges: res.verified_diff?.total_changes ?? 0,
            enabledPlugins,
            message: access ? `${syncedMsg}. Hermes reports authenticated: ${access.providers.join(', ')}.` : syncedMsg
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
          ...tierAWriteFailure(res, 'The agent did not verify the write. Refresh and compare before retrying.')
        }
      } catch (err) {
        return {
          targetKey: target.key,
          handle: target.handle,
          status: 'error',
          tier: 'A',
          message: err instanceof Error ? err.message : String(err)
        }
      }
    }

    const { changes, resolved } = plan
    if (changes.length === 0) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: 'skipped',
        tier: 'B',
        message: 'Target already matches the selected settings.'
      }
    }

    const snapshotId = `snap_${new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)}_${randomUuid().slice(0, 6)}`
    const snap: TierBSnapshot = {
      version: 1,
      snapshot_id: snapshotId,
      created_at: new Date().toISOString(),
      connection_id: target.connectionId,
      profile: target.targetProfile,
      handle: target.handle,
      label: `Pre-push: ${targetPack.title || targetPack.name}`,
      pack_name: targetPack.name,
      tier: 'B',
      mtime_before: live.mtime,
      sections: {},
      had_keys: [...new Set(changes.map(change => change.key.split('.')[0]))],
      tier_b_changes: changes,
      tier_b_context: TIER_B_PLANES.filter(plane => (effectiveScope.providers || plane === 'providers') &&
        Object.hasOwn(live.config, plane))
    }
    await saveClientSnapshot(ctx, snap)

    try {
      const after = await applyTierBChanges(target, changes, live, 'push')
      const remainingDiff = buildStructuralDiff(tierBSettings(after.config), resolved, effectiveScope)
      if (remainingDiff.total_changes > 0) {
        throw new Error(`Readback verification found ${remainingDiff.total_changes} remaining difference(s).`)
      }
      return {
        targetKey: target.key,
        handle: target.handle,
        status: 'verified',
        tier: 'B',
        verified: true,
        snapshotId,
        newMtime: after.mtime,
        verifiedChanges: 0,
        enabledPlugins,
        message: syncedMsg
      }
    } catch (err) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: 'error',
        tier: 'B',
        verified: false,
        snapshotId,
        message: `${err instanceof Error ? err.message : 'Tier-B push failed.'} Some changes may have been written. Snapshot ${snapshotId} is available for rollback.`
      }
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
  onProgress: (outcome: PushTargetOutcome) => void,
  opts?: { autoEnablePlugins?: boolean; sourcePlugins?: AgentPluginRow[] }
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
          const availableProfilesOnMachine = inspections
            .filter(other => other.target.connectionId === insp.target.connectionId)
            .map(other => other.target.targetProfile)
          const outcome = await pushPackToTarget(
            ctx, { ...insp, availableProfilesOnMachine }, pack, decisions[insp.target.key], opts
          ).catch((err): PushTargetOutcome => ({
            targetKey: insp.target.key, handle: insp.target.handle, status: 'error',
            message: err instanceof Error ? err.message : String(err)
          }))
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
  if (!snapshot.connection_id) {
    return { ok: false, message: 'This snapshot does not identify its original connection.' }
  }
  const matches = targets.filter(t =>
    t.connectionId === snapshot.connection_id && t.targetProfile === snapshot.profile
  )
  if (matches.length !== 1) {
    const problem = matches.length === 0 ? 'is absent' : 'has multiple matching routes'
    return { ok: false, message: `The original target for profile "${snapshot.profile}" ${problem}.` }
  }
  const target = matches[0]
  if (!target.reachable || !tierBRouteMatches(target)) {
    return { ok: false, message: 'The original snapshot target is unavailable.' }
  }

  let release = () => {}
  let restoreStarted = false
  try {
    release = await retainRouteSocket(target.route, TIER_B_FOREGROUND)
    if (snapshot.tier === 'A') {
      const res = await host.requestProfile<TierAWriteReply>(
        resolveRouteArg(target.route),
        'plugin.fleet-model-matrix.rollback_snapshot',
        { profile: target.targetProfile, snapshot_id: snapshot.snapshot_id },
        30_000,
        TIER_B_FOREGROUND
      )
      if (res?.ok === true && res.verified === true) {
        return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id}.` }
      }
      return { ok: false, ...tierAWriteFailure(res, 'Target backend did not verify the rollback.') }
    }

    const changes = snapshot.tier_b_changes
    if (!Array.isArray(changes) || changes.length === 0 || changes.some(change =>
      !change || typeof change.key !== 'string' || !validTierBPath(change.key) ||
      hasProtectedConfig(change.before, change.key) || hasProtectedConfig(change.after, change.key) ||
      settingsMatch(change.before, change.after)
    )) {
      return { ok: false, message: 'This Tier-B snapshot lacks safe before-and-after values for rollback.' }
    }
    const state = await readTierBState(target, true)
    checkTierBRecoveryContext(state.config, changes, (snapshot as TierBSnapshot).tier_b_context)
    await applyTierBChanges(target, [...changes].reverse(), state, 'rollback', () => { restoreStarted = true })
    return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id} and verified the settings.` }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Rollback failed.'
    return { ok: false, message: restoreStarted ? `${message} Some changes may have been restored.` : message }
  } finally {
    release()
  }
}
