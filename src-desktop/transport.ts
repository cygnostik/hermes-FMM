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
  capturePackFromConfig,
  collectPackProviders,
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
import type {
  AgentPluginRow,
  AuxSlotConfig,
  DiffItem,
  FleetTarget,
  ModelMatrixPack,
  PackScope,
  PackSummary,
  PlaneKey,
  PreflightIssue,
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
  const sections = ['delegation', 'auxiliary', 'moa', 'model', 'fallback_providers', 'providers'] as const
  const combined: Record<string, unknown> = {}
  let foundAny = false
  const routeArg = resolveRouteArg(route)

  // Throttle CLI spawns to max 2 concurrent so we never saturate the gateway RPC worker pool
  let cursor = 0
  const workers = Array.from({ length: 2 }, async () => {
    while (cursor < sections.length) {
      const section = sections[cursor]
      cursor += 1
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
          25_000,
          options
        )
        const text = typeof res?.output === 'string' ? res.output : typeof res?.stdout === 'string' ? res.stdout : ''
        if (res?.blocked || res?.code !== 0 || !text) continue
        const raw = text.trim()
        const objStart = raw.indexOf('{')
        const arrStart = raw.indexOf('[')
        let start = -1
        if (objStart >= 0 && arrStart >= 0) start = Math.min(objStart, arrStart)
        else start = Math.max(objStart, arrStart)
        if (start < 0) continue
        const parsed = JSON.parse(raw.slice(start))
        if (parsed !== null && parsed !== undefined) {
          combined[section] = parsed
          foundAny = true
        }
      } catch {
        // Section may be unset or CLI unavailable
      }
    }
  })
  await Promise.all(workers)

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
    const [fullRes, mtimeRes, modelOptsRes, runtimeRes, pingRes] = quick
      ? await Promise.all([
          host
            .requestProfile<{ config?: Record<string, unknown> }>(
              routeArg,
              'config.get',
              { key: 'full' },
              fullTimeout,
              reqOpts
            )
            .catch(() => null),
          host
            .requestProfile<{ mtime?: number }>(routeArg, 'config.get', { key: 'mtime' }, 10_000, reqOpts)
            .catch(() => null),
          Promise.resolve(null as ModelOptionsResult | null),
          Promise.resolve(null as { capabilities?: string[]; plugins?: unknown } | null),
          Promise.resolve(
            null as {
              ok?: boolean
              profile?: string
              advanced_delegation_active?: boolean
              supports_file_tooling?: boolean
            } | null
          )
        ])
      : await Promise.all([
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
      managed?: string | boolean | null
      locked_sections?: string[]
      advanced_delegation_active?: boolean
    }
    let tierAState: TierAInspectResult | null = null
    const hasPluginRpc = Boolean(
      pingRes?.ok && pingRes.profile === target.targetProfile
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
      if (candidate?.ok && candidate.profile === target.targetProfile) {
        tierAState = candidate
      }
    }

    if (hasPluginRpc && !tierAState) {
      throw new Error('The agent did not return its routing settings. Refresh before syncing.')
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
      // Fallback: if config.get(full) failed or omitted routing sections, try Tier-A inspect_profile (in quick mode) then CLI
      if (quick) {
        const candidate = await host
          .requestProfile<TierAInspectResult>(
            routeArg,
            'plugin.fleet-model-matrix.inspect_profile',
            { profile: target.targetProfile },
            8_000,
            reqOpts
          )
          .catch(() => null)
        if (candidate?.ok && candidate.profile === target.targetProfile) {
          tierAState = candidate
          if (typeof tierAState.mtime === 'number') mtime = tierAState.mtime
          const tierASections: Record<string, unknown> = {}
          for (const sec of ['auxiliary', 'delegation', 'moa', 'model', 'fallback_providers', 'providers'] as const) {
            if (tierAState[sec] !== undefined) {
              tierASections[sec] = tierAState[sec]
            }
          }
          safeConfig = { ...safeConfig, ...stripSecrets(tierASections) }
        }
      }
      if (!tierAState && !('auxiliary' in safeConfig) && !('delegation' in safeConfig) && !('moa' in safeConfig)) {
        const cliCfg = await fetchCliJsonConfig(target.route, reqOpts)
        if (cliCfg) {
          safeConfig = { ...safeConfig, ...stripSecrets(cliCfg) }
        } else {
          throw new Error(`Could not read config from ${target.handle} (gateway timed out and CLI fallback unavailable).`)
        }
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
      tier: tierAState ? 'A' : 'B',
      mtime,
      rawConfig: safeConfig,
      normalizedAux: normalizeAuxiliary(safeConfig.auxiliary),
      normalizedDelegation: normalizeDelegation(safeConfig.delegation),
      normalizedMoa: normalizeMoa(safeConfig.moa),
      authenticatedProviders,
      catalogProviders,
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

export async function fetchAgentPluginInventory(route: PluginProfileRoute): Promise<AgentPluginRow[]> {
  const routeArg = resolveRouteArg(route)
  try {
    const res = await host.requestProfile<{ plugins?: AgentPluginRow[] }>(
      routeArg,
      'plugins.manage',
      { action: 'list' },
      12_000
    )
    if (Array.isArray(res?.plugins)) {
      return res.plugins
    }
  } catch {
    // Fall back to CLI plugins list --json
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

export function detectRequiredPluginsForPack(
  pack: ModelMatrixPack,
  effectiveScope: PackScope,
  sourcePlugins: AgentPluginRow[] = []
): RequiredPluginSpec[] {
  const found = new Map<string, RequiredPluginSpec>()
  const byName = new Map<string, AgentPluginRow>()
  for (const row of sourcePlugins) {
    if (row.name) byName.set(row.name, row)
    if (row.key) byName.set(row.key, row)
  }

  const addSpec = (name: string, reason: string, row?: AgentPluginRow) => {
    if (!name || found.has(name)) return
    found.set(name, {
      name,
      key: row?.key,
      catalogName: row?.catalog_name || name,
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
    const sortedPlugins = [...sourcePlugins]
      .filter(p => typeof p.name === 'string' && p.name.length > 0)
      .sort((a, b) => b.name.length - a.name.length)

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

  // 3. Plugin-backed model providers (e.g. claude-subscription-directsdk-experimental)
  const usedProviders = collectPackProviders(pack, effectiveScope)
  for (const prov of usedProviders) {
    const row = byName.get(prov)
    if (row && row.status !== 'disabled') {
      addSpec(row.name, `Provider (${prov})`, row)
    }
  }

  return [...found.values()]
}

export async function ensureRequiredPluginsOnTarget(
  route: PluginProfileRoute,
  required: RequiredPluginSpec[]
): Promise<string[]> {
  if (required.length === 0) return []
  const routeArg = resolveRouteArg(route)
  const destPlugins = await fetchAgentPluginInventory(route)
  const activated: string[] = []

  for (const req of required) {
    const existing = destPlugins.find(
      p => p.name === req.name || (req.key && p.key === req.key) || p.catalog_name === req.name
    )
    if (existing && (existing.status === 'enabled' || existing.status === 'active')) {
      continue
    }

    // Respect the gateway's capability, consent and activation decisions. A
    // rejection is final. Never retry an install via a less restrictive CLI.
    const action = existing ? 'toggle' : 'install'
    const res = await host.requestProfile<{
      ok?: boolean; enabled?: boolean; restart_required?: boolean
    }>(
      routeArg,
      'plugins.manage',
      existing
        ? { action, key: existing.key || existing.name, enable: true }
        : { action, enable: true, catalog_name: req.catalogName || req.name },
      existing ? 20_000 : 60_000,
      { spawnPriority: 'foreground' }
    )
    if (res?.ok !== true || res.enabled === false || res.restart_required === true) {
      throw new Error('Check ' + req.name + ' in Hermes Market, then refresh agents before applying.')
    }
    activated.push(req.name)
  }

  return activated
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
  const { pack: effectivePack, effectiveScope } = computeTargetPackView(pack, decision)
  const autoEnable = opts?.autoEnablePlugins === true
  const autoPluginNames = new Set(
    autoEnable
      ? detectRequiredPluginsForPack(effectivePack, effectiveScope, opts?.sourcePlugins ?? []).map(p => p.name)
      : []
  )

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
      if (autoPluginNames.has(providerId)) continue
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

export function getStoredActivePackName(ctx: PluginContext): string {
  return ctx.storage.get<string>(ACTIVE_PACK_STORAGE_KEY, '')
}

export function setStoredActivePackName(ctx: PluginContext, name: string): void {
  ctx.storage.set(ACTIVE_PACK_STORAGE_KEY, name)
}

function preserveApiKey(incoming: Record<string, unknown>, existing: unknown): void {
  if (!isPlainObject(existing)) return
  const existingKey = existing.api_key
  if (typeof existingKey !== 'string' || !existingKey) return
  const incKey = incoming.api_key
  if (incKey === undefined || incKey === null || incKey === '') {
    incoming.api_key = existingKey
  }
}

function preserveFallbackChainKeys(incoming: unknown[], existing: unknown): void {
  if (!Array.isArray(existing)) return
  const keyByPair = new Map<string, string>()
  for (const item of existing) {
    if (isPlainObject(item) && typeof item.api_key === 'string' && item.api_key) {
      const pair = `${String(item.provider ?? '').trim()}::${String(item.model ?? '').trim()}`
      if (!keyByPair.has(pair)) keyByPair.set(pair, item.api_key)
    }
  }
  for (const item of incoming) {
    if (!isPlainObject(item)) continue
    const pair = `${String(item.provider ?? '').trim()}::${String(item.model ?? '').trim()}`
    const existingKey = keyByPair.get(pair)
    if (existingKey && (!item.api_key || item.api_key === '')) {
      item.api_key = existingKey
    } else if (!existingKey && item.api_key === '') {
      delete item.api_key
    }
  }
}

function buildTierBSectionCommands(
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
      const mergedSlot: Record<string, unknown> =
        pack.merge_mode.auxiliary === 'patch' && existingSlot ? { ...deepClone(existingSlot) } : {}
      for (const [k, v] of Object.entries(slotVal)) {
        if (k === 'api_key' && (v === '' || v === null || v === undefined)) continue
        if (v !== undefined) mergedSlot[k] = deepClone(v)
      }
      preserveApiKey(mergedSlot, existingSlot)
      if (Array.isArray(mergedSlot.fallback_chain) && existingSlot) {
        preserveFallbackChainKeys(mergedSlot.fallback_chain, existingSlot.fallback_chain)
      }
      if (mergedSlot.api_key === '') delete mergedSlot.api_key
      nextAux[slotKey] = mergedSlot
    }
    commands.push({ key: 'auxiliary', value: nextAux, force: true })
  }

  // Plane B: delegation — single merged section write preserving target route api_key & custom backends
  if (effectiveScope.delegation) {
    const curDel = isPlainObject(rawBefore.delegation) ? deepClone(rawBefore.delegation as Record<string, unknown>) : {}
    const d = deepClone(pack.delegation) as unknown as Record<string, unknown>
    const nextDel: Record<string, unknown> = { ...curDel }

    for (const [k, v] of Object.entries(d)) {
      if (k === 'backends') continue
      if (k === 'api_key' && (v === '' || v === null || v === undefined)) continue
      if (k === 'provider' && v === 'auto') {
        nextDel.provider = ''
        continue
      }
      if (v !== undefined) nextDel[k] = deepClone(v)
    }
    preserveApiKey(nextDel, curDel)
    if (Array.isArray(nextDel.fallback_providers)) {
      preserveFallbackChainKeys(nextDel.fallback_providers, curDel.fallback_providers)
    }

    const curBackends = isPlainObject(curDel.backends) ? deepClone(curDel.backends as Record<string, unknown>) : {}
    const incBackends = isPlainObject(d.backends) ? (d.backends as Record<string, unknown>) : {}

    if (isPlainObject(incBackends.model_map)) {
      const curMM = isPlainObject(curBackends.model_map) ? (curBackends.model_map as Record<string, unknown>) : {}
      const incMM = deepClone(incBackends.model_map as Record<string, unknown>)
      const curOpts = Array.isArray(curMM.options) ? curMM.options : []
      const secretByRoute = new Map<string, Record<string, unknown>>()
      for (const bo of curOpts) {
        if (isPlainObject(bo) && typeof bo.name === 'string') secretByRoute.set(bo.name, bo)
      }
      const incOpts = Array.isArray(incMM.options) ? incMM.options : []
      for (const opt of incOpts) {
        if (!isPlainObject(opt)) continue
        const ex = typeof opt.name === 'string' ? secretByRoute.get(opt.name) : undefined
        preserveApiKey(opt, ex)
        if (opt.api_key === '') delete opt.api_key
        if (Array.isArray(opt.fallback_providers) && ex) {
          preserveFallbackChainKeys(opt.fallback_providers, ex.fallback_providers)
        }
      }
      if (pack.merge_mode.delegation === 'patch') {
        const incNames = new Set(incOpts.filter(isPlainObject).map(o => String(o.name ?? '')))
        const kept = curOpts.filter(o => isPlainObject(o) && !incNames.has(String(o.name ?? '')))
        incMM.options = [...kept, ...incOpts]
      }
      curBackends.model_map = incMM
    }
    if (isPlainObject(incBackends.profile_routes)) {
      curBackends.profile_routes = deepClone(incBackends.profile_routes)
    }
    nextDel.backends = curBackends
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
    const nextM: Record<string, unknown> =
      pack.merge_mode.model === 'replace' ? deepClone(pack.model as Record<string, unknown>) : { ...curM, ...deepClone(pack.model as Record<string, unknown>) }
    preserveApiKey(nextM, curM)
    if (nextM.api_key === '') delete nextM.api_key
    commands.push({ key: 'model', value: nextM, force: true })
  }
  if (effectiveScope.fallback_providers && pack.fallback_providers) {
    const nextFb = deepClone(stripSecrets(pack.fallback_providers)) as unknown[]
    preserveFallbackChainKeys(nextFb, rawBefore.fallback_providers)
    commands.push({ key: 'fallback_providers', value: nextFb, force: true })
  }
  if (effectiveScope.providers && pack.providers) {
    const curP = isPlainObject(rawBefore.providers) ? deepClone(rawBefore.providers as Record<string, unknown>) : {}
    const cleanStubs = sanitizeProviderStubs(pack.providers) ?? {}
    const nextP: Record<string, unknown> = pack.merge_mode.providers === 'replace' ? {} : curP
    for (const [slug, stub] of Object.entries(cleanStubs)) {
      const ex = isPlainObject(curP[slug]) ? (curP[slug] as Record<string, unknown>) : undefined
      const merged: Record<string, unknown> =
        pack.merge_mode.providers === 'patch' && ex ? { ...deepClone(ex), ...deepClone(stub) } : deepClone(stub)
      preserveApiKey(merged, ex)
      if (merged.api_key === '') delete merged.api_key
      nextP[slug] = merged
    }
    commands.push({ key: 'providers', value: nextP, force: true })
  }

  return commands
}

const TIER_B_PLANES: PlaneKey[] = ['auxiliary', 'delegation', 'moa', 'model', 'fallback_providers', 'providers']
const TIER_B_FOREGROUND = { spawnPriority: 'foreground' as const }
const SAFE_CONFIG_SEGMENT = /^[A-Za-z0-9_-]+$/
type TierBChange = NonNullable<RollbackSnapshot['tier_b_changes']>[number]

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

function protectedConfigKey(key: string): boolean {
  const leaf = key.toLowerCase().replaceAll('-', '_')
  return PRESERVED_SECRET_FIELDS.has(leaf) ||
    /^(?:key|apikey|passwd|authorization|bearer|jwt|headers|key_env|api_key_env)$/.test(leaf) ||
    /_(?:key|token|secret|password)$/.test(leaf)
}

function hasProtectedConfig(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasProtectedConfig)
  if (isPlainObject(value)) {
    return Object.entries(value).some(([key, child]) => protectedConfigKey(key) || hasProtectedConfig(child))
  }
  return typeof value === 'string' &&
    /\*{3}|\[redacted|⟨redacted|\$\{|^[^\s]{4}\.\.\.[^\s]{4}$|:\/\/[^/\s]+@|[?&](?:[^=&]*key|[^=&]*token|[^=&]*secret|password)=/i.test(value)
}

function validTierBPath(key: string): boolean {
  const [plane, ...parts] = key.split('.')
  return TIER_B_PLANES.includes(plane as PlaneKey) &&
    parts.every(part => SAFE_CONFIG_SEGMENT.test(part) &&
      !protectedConfigKey(part) && !['__proto__', 'constructor', 'prototype'].includes(part))
}

function planTierBChanges(key: string, before: unknown, after: unknown): TierBChange[] {
  if (settingsMatch(before, after)) return []
  const leaf = key.split('.').at(-1) ?? ''
  if (protectedConfigKey(leaf) && (before === '' || before == null) && (after === '' || after == null)) return []
  if (validTierBPath(key) && !hasProtectedConfig(before) && !hasProtectedConfig(after)) {
    return [{ key, before, after }]
  }

  // Update safe siblings in place, leaving opaque credentials in Hermes. Refuse array
  // replacements and provider/endpoint changes in blocks that carry credentials.
  if (validTierBPath(key) && isPlainObject(before) && isPlainObject(after) &&
    settingsMatch(before.provider, after.provider) && settingsMatch(before.base_url, after.base_url)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    if ([...keys].every(part => SAFE_CONFIG_SEGMENT.test(part))) {
      return [...keys].flatMap(part => planTierBChanges(`${key}.${part}`, before[part], after[part]))
    }
  }
  throw new Error(`Tier B cannot safely change ${key} because it contains credentials or redacted values.`)
}

function tierBValueAt(config: Record<string, unknown>, key: string): unknown {
  let value: unknown = config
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

async function readTierBState(target: FleetTarget, checkProjection = false): Promise<{
  config: Record<string, unknown>
  mtime: number
}> {
  const mtime = await readTierBRevision(target)
  const route = resolveRouteArg(target.route)
  const res = await host.requestProfile<{ config?: Record<string, unknown> }>(
    route, 'config.get', { key: 'full', profile: target.targetProfile }, 25_000, TIER_B_FOREGROUND
  )
  const config = res?.config
  if (!isPlainObject(config)) throw new Error('Target config could not be read.')
  if (checkProjection && !TIER_B_PLANES.some(plane => Object.hasOwn(config, plane))) {
    // Empty legacy configs and the new presentation-only full projection can look alike.
    // The legacy provider getter identifies the full-config backend without exporting secrets.
    const legacy = await host.requestProfile<{ provider?: unknown }>(
      route, 'config.get', { key: 'provider', profile: target.targetProfile }, 15_000, TIER_B_FOREGROUND
    ).catch(() => null)
    if (typeof legacy?.provider !== 'string') throw new Error('Tier B requires a complete target config read.')
  }
  if (await readTierBRevision(target) !== mtime) throw new Error('Target config changed during readback. Refresh and retry.')
  return { config, mtime }
}

function tierBCliArgs(route: PluginProfileRoute, key: string, value: unknown): string[] {
  if (!validTierBPath(key) || hasProtectedConfig(value)) throw new Error(`Unsafe Tier-B config path ${key}.`)
  const prefix = ['-p', route.targetProfile, 'config']
  if (value === undefined) return [...prefix, 'unset', key]
  const serialized = typeof value === 'string' ? value : JSON.stringify(value)
  return [...prefix, 'set', '--force', ...(serialized.startsWith('-') ? ['--'] : []), key, serialized]
}

async function applyTierBChanges(
  target: FleetTarget,
  changes: TierBChange[],
  state: { config: Record<string, unknown>; mtime: number },
  direction: 'push' | 'rollback'
): Promise<{ config: Record<string, unknown>; mtime: number }> {
  const commands = changes.map(change => {
    const before = direction === 'push' ? change.before : change.after
    const after = direction === 'push' ? change.after : change.before
    return { key: change.key, before, after, argv: tierBCliArgs(target.route, change.key, after) }
  })
  for (const command of commands) {
    const plane = command.key.split('.')[0]
    const fresh = await readTierBState(target, true)
    if (fresh.mtime !== state.mtime || !settingsMatch(fresh.config[plane], state.config[plane])) {
      throw new Error(`Target config changed before writing ${command.key}.`)
    }
    state = fresh
    const current = tierBValueAt(state.config, command.key)
    if (settingsMatch(current, command.after)) continue
    if (!settingsMatch(current, command.before) || !tierBAddressIsUnambiguous(state.config, command.key)) {
      throw new Error(`Target config changed before writing ${command.key}.`)
    }
    let result: { blocked?: boolean; code?: number }
    try {
      result = await host.requestProfile<typeof result>(
        resolveRouteArg(target.route), 'cli.exec', { argv: command.argv, timeout: 25 }, 30_000, TIER_B_FOREGROUND
      )
    } catch {
      throw new Error(`Tier-B CLI write for ${command.key} did not return a result.`)
    }
    if (result?.blocked || result?.code !== 0) throw new Error(`Tier-B CLI refused the write for ${command.key}.`)
    state = await readTierBState(target, true)
    if (!settingsMatch(tierBValueAt(state.config, command.key), command.after)) {
      throw new Error(`Readback verification failed for ${command.key}.`)
    }
  }
  if (commands.some(c => !settingsMatch(tierBValueAt(state.config, c.key), c.after))) {
    throw new Error(`Config changed before ${direction} verification.`)
  }
  return state
}

/** Compare only the effective scope, after per-agent skips and provider remapping. */
export async function previewTargetChanges(
  inspection: TargetInspection, pack: ModelMatrixPack, decision: PushTargetDecision
): Promise<DiffItem[]> {
  const { pack: proposed, effectiveScope } = computeTargetPackView(pack, decision)
  if (!Object.values(effectiveScope).some(Boolean)) return []
  if (inspection.tier === 'B') {
    const diff = buildStructuralDiff(inspection.rawConfig, proposed, effectiveScope)
    return [...diff.changed, ...diff.added, ...diff.removed]
  }
  const target = inspection.target
  const release = await retainRouteSocket(target.route, { spawnPriority: 'foreground' })
  try {
    type Row = { section: PlaneKey; path: string; before?: unknown; after?: unknown }
    const result = await host.requestProfile<{
      ok: boolean; detail?: string; managed_error?: string; issues?: {message: string}[]
      mtime: number; diff?: { added: Row[]; changed: Row[]; removed: Row[]; total_changes: number }
    }>(resolveRouteArg(target.route), 'plugin.fleet-model-matrix.preview_pack', {
      profile: target.targetProfile, pack: proposed, scope: effectiveScope, merge_mode: proposed.merge_mode
    }, 15_000, { spawnPriority: 'foreground' })
    if (!result?.ok || !result.diff) {
      throw new Error(result?.detail || result?.managed_error || result?.issues?.[0]?.message ||
        'Could not preview changes. Refresh the agent and try again.')
    }
    if (!Number.isFinite(result.mtime) || result.mtime !== inspection.mtime) {
      throw new Error('Settings changed since the last scan. Refresh agents before applying.')
    }
    const rows: DiffItem[] = []
    for (const kind of ['changed', 'added', 'removed'] as const) {
      for (const row of result.diff[kind]) {
        rows.push({ plane: row.section, path: row.path, kind,
          before: stripSecrets(row.before), after: stripSecrets(row.after) })
      }
    }
    if (rows.length !== result.diff.total_changes) throw new Error('Incomplete change preview. Refresh agents.')
    return rows
  } finally {
    release()
  }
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

  const { pack: targetPack, effectiveScope } = computeTargetPackView(pack, decision)
  const blocker = evaluateTargetPreflight(
    inspection, pack, inspection.availableProfilesOnMachine, decision, opts
  ).find(issue => issue.severity === 'error')
  if (blocker) {
    return { targetKey: target.key, handle: target.handle, status: 'error', message: blocker.message }
  }
  const enabledPlanes = (Object.keys(effectiveScope) as PlaneKey[]).filter(p => effectiveScope[p])
  if (enabledPlanes.length === 0) {
    return { targetKey: target.key, handle: target.handle, status: 'skipped', message: 'All planes skipped for this target' }
  }

  const routeArg = resolveRouteArg(target.route)
  const release = await retainRouteSocket(target.route, { spawnPriority: 'foreground' })
  try {
    // 0. Automatically install/enable any required plugins on the destination agent before pushing settings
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
              !settingsMatch(stripSecrets(refreshed[plane]), inspection.rawConfig[plane]) ||
              (Array.isArray(refreshed.locked_sections) && refreshed.locked_sections.includes(plane))
            )) {
          return { targetKey: target.key, handle: target.handle, status: 'conflict', tier: 'A',
            message: 'Could not confirm the reviewed settings after plugin activation. Refresh agents.' }
        }
        if (enabledPlugins.includes('advanced-delegation') && refreshed.advanced_delegation_active !== true) {
          throw new Error('Advanced delegation is not active yet. Reload the agent and try again.')
        }
        expectedMtime = refreshed.mtime
      } else {
        expectedMtime = (await readTierBState(target, true)).mtime
      }
    }

    const syncedMsg =
      enabledPlugins.length > 0 ? `Synced (enabled ${enabledPlugins.join(', ')})` : 'Synced'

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
            expected_mtime: expectedMtime,
            merge_mode: targetPack.merge_mode,
            scope: effectiveScope,
            dry_run: false,
            snapshot_label: `Pre-push: ${targetPack.title || targetPack.name}`
          },
          45_000,
          { spawnPriority: 'foreground' }
        )

        if (res?.ok && res.verified === true) {
          return {
            targetKey: target.key,
            handle: target.handle,
            status: 'verified',
            tier: 'A',
            verified: true,
            snapshotId: res.snapshot_id,
            newMtime: res.new_mtime,
            verifiedChanges: res.verified_diff?.total_changes ?? 0,
            enabledPlugins,
            message: syncedMsg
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
          message: res?.detail || 'The agent did not verify the write. Refresh and compare before retrying.'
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

    if (!tierBRouteMatches(target)) throw new Error('Tier-B route does not match the selected target.')
    const live = await readTierBState(target, true)
    const drifted = enabledPlanes.some(plane => !settingsMatch(
      stripSecrets(live.config[plane]), stripSecrets(inspection.rawConfig[plane])
    ))
    if (live.mtime !== expectedMtime || drifted) {
      return {
        targetKey: target.key,
        handle: target.handle,
        status: 'conflict',
        tier: 'B',
        message: 'Target config changed since preview. Refresh and retry.'
      }
    }

    const commands = buildTierBSectionCommands(targetPack, effectiveScope, live.config)
    const changes = commands.flatMap(({ key, value }) => planTierBChanges(key, live.config[key], value))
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
      mtime_before: live.mtime,
      sections: {},
      had_keys: [...new Set(changes.map(change => change.key.split('.')[0]))],
      tier_b_changes: changes
    }
    await saveClientSnapshot(ctx, snap)

    try {
      const after = await applyTierBChanges(target, changes, live, 'push')
      const remainingDiff = buildStructuralDiff(after.config, targetPack, effectiveScope)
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
      const res = await host.requestProfile<{ ok?: boolean; detail?: string; verified?: boolean }>(
        resolveRouteArg(target.route),
        'plugin.fleet-model-matrix.rollback_snapshot',
        { profile: target.targetProfile, snapshot_id: snapshot.snapshot_id },
        30_000,
        TIER_B_FOREGROUND
      )
      if (res?.ok === true && res.verified === true) {
        return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id}.` }
      }
      return { ok: false, message: res?.detail || 'Target backend did not verify the rollback.' }
    }

    const changes = snapshot.tier_b_changes
    if (!Array.isArray(changes) || changes.length === 0 || changes.some(change =>
      !change || typeof change.key !== 'string' || !validTierBPath(change.key) ||
      hasProtectedConfig(change.before) || hasProtectedConfig(change.after) ||
      settingsMatch(change.before, change.after)
    )) {
      return { ok: false, message: 'This Tier-B snapshot lacks safe before-and-after values for rollback.' }
    }
    const state = await readTierBState(target, true)
    for (const change of changes) {
      const current = tierBValueAt(state.config, change.key)
      if (!settingsMatch(current, change.before) && !settingsMatch(current, change.after)) {
        return { ok: false, message: `Cannot restore ${change.key} because it changed after the snapshot.` }
      }
    }
    restoreStarted = true
    await applyTierBChanges(target, [...changes].reverse(), state, 'rollback')
    return { ok: true, message: `Restored ${target.handle} from ${snapshot.snapshot_id} and verified the settings.` }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Rollback failed.'
    return { ok: false, message: restoreStarted ? `${message} Some changes may have been restored.` : message }
  } finally {
    release()
  }
}
