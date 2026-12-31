// Regression tests for preset ownership across gateways/machines with identical
// profile and preset names (PR #175544 review requirement).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./desktop-harness.cjs')

const tOld = '2026-10-01T06:00:00.000001Z'
const tNew = '2026-10-01T06:00:00.000099Z'
const makePack = (title, updated_at, provider, model) => ({
  version: 1,
  name: 'prod',
  title,
  updated_at,
  scope: { model: true, auxiliary: false, delegation: false, providers: false, fallback_providers: false, moa: false },
  model: { provider, default: model }
})

function makeCtx() {
  const files = new Map()
  const cached = new Map()
  return {
    files,
    cached,
    ctx: {
      storage: {
        get: (k, d) => cached.get(k) ?? d,
        set: (k, v) => cached.set(k, structuredClone(v)),
        remove: k => cached.delete(k)
      },
      files: {
        readText: async (_, k) => ({ ok: files.has(k), text: files.get(k) }),
        writeText: async (_, k, v) => { files.set(k, v); return { ok: true } },
        trash: async (_, k) => ({ ok: files.delete(k) })
      }
    }
  }
}

test('two machines with identical profile and preset names never mix presets when gateway A is active and agent B is focused', async () => {
  const { ctx } = makeCtx()
  const packA = makePack('Machine A Newer', tNew, 'anthropic', 'claude-opus-4-1')
  const packB = makePack('Machine B Focused', tOld, 'deepseek', 'deepseek-v4')
  const routeA = { mode: 'remote', connectionId: 'machine-a', profile: 'default', targetProfile: 'default' }
  const routeB = { mode: 'remote', connectionId: 'machine-b', profile: 'default', targetProfile: 'default' }

  const activeCalls = []
  const routedCalls = []
  let focused = { connectionId: 'machine-b', profile: 'default' }

  const api = loadTransport({
    state: {
      connectionId: { get: () => 'machine-a' },
      profile: { get: () => 'default' },
      focusedSessionOwner: { get: () => focused }
    },
    profileRoutes: async () => [routeA, routeB],
    async request(method, params) {
      activeCalls.push({ method, params })
      // Gateway A has a NEWER preset with the exact same name and profile!
      if (method.endsWith('.list_packs')) return { ok: true, profile: 'default', connectionId: 'machine-a', packs: [packA] }
      if (method.endsWith('.get_pack')) return { ok: true, profile: 'default', connectionId: 'machine-a', pack: packA }
      return { ok: true, profile: 'default', connectionId: 'machine-a', pack: params.pack, deleted: true }
    },
    async requestProfile(dest, method, params) {
      routedCalls.push({ dest, method, params })
      const cid = dest.connectionId
      const body = cid === 'machine-b' ? packB : packA
      if (method.endsWith('.list_packs')) return { ok: true, profile: 'default', connectionId: cid, packs: [body] }
      if (method.endsWith('.get_pack')) return { ok: true, profile: 'default', connectionId: cid, pack: body }
      return { ok: true, profile: 'default', connectionId: cid, pack: params.pack, deleted: true }
    }
  })

  // 1. Focused on machine-b/default while gateway machine-a/default is active
  const savedB = await api.saveStoredPack(ctx, packB)
  assert.equal(savedB.title, 'Machine B Focused')
  assert.equal(activeCalls.length, 0, 'must never hit active gateway A when agent B is focused')
  assert.equal(routedCalls.at(-1).dest.connectionId, 'machine-b')
  assert.equal(routedCalls.at(-1).params.profile, 'default')

  const openedB = await api.loadStoredPack(ctx, 'prod')
  assert.equal(openedB.title, 'Machine B Focused')
  assert.equal(openedB.model.provider, 'deepseek')
  assert.equal(activeCalls.length, 0, 'opening B must never fall back to gateway A')

  const listedB = await api.listStoredPacks(ctx)
  assert.equal(listedB.length, 1)
  assert.equal(listedB[0].title, 'Machine B Focused')

  // 2. Switch focus to machine-a/default: completely separate storage and route
  focused = { connectionId: 'machine-a', profile: 'default' }
  const openedA = await api.loadStoredPack(ctx, 'prod')
  assert.equal(openedA.title, 'Machine A Newer')
  assert.equal(openedA.model.provider, 'anthropic')

  // 3. Deleting B's preset routes to machine-b only and leaves machine-a intact
  focused = { connectionId: 'machine-b', profile: 'default' }
  await api.deleteStoredPack(ctx, 'prod')
  assert.equal(routedCalls.at(-1).dest.connectionId, 'machine-b')
  assert.equal(routedCalls.at(-1).method, 'plugin.fleet-model-matrix.delete_pack')
  assert.equal(activeCalls.length, 0)
})

test('preset replies without established owner identity are rejected across list, load, save and delete', async () => {
  const { ctx } = makeCtx()
  const localB = makePack('Local B', tOld, 'deepseek', 'deepseek-v4')
  const foreignNewer = makePack('Unverified Foreign Newer', tNew, 'openrouter', 'x/y')

  // Seed local B offline first
  const offlineB = loadTransport({
    state: {
      connectionId: { get: () => 'machine-a' },
      profile: { get: () => 'default' },
      focusedSessionOwner: { get: () => ({ connectionId: 'machine-b', profile: 'default' }) }
    },
    profileRoutes: async () => []
  })
  await offlineB.saveStoredPack(ctx, localB)

  // Now attach a route whose server omits profile (no owner identity)
  const routeB = { mode: 'remote', connectionId: 'machine-b', profile: 'default', targetProfile: 'default' }
  const untrusted = loadTransport({
    state: {
      connectionId: { get: () => 'machine-a' },
      profile: { get: () => 'default' },
      focusedSessionOwner: { get: () => ({ connectionId: 'machine-b', profile: 'default' }) }
    },
    profileRoutes: async () => [routeB],
    async requestProfile(_, method, params) {
      if (method.endsWith('.list_packs')) return { ok: true, packs: [foreignNewer] } // missing profile!
      if (method.endsWith('.get_pack')) return { ok: true, pack: foreignNewer }      // missing profile!
      if (method.endsWith('.save_pack')) return { ok: true, pack: params.pack }      // missing profile!
      if (method.endsWith('.delete_pack')) return { ok: true, deleted: true }        // missing profile!
    }
  })

  // Reads ignore untrusted ownerless server replies and keep local B
  const listed = await untrusted.listStoredPacks(ctx)
  assert.equal(listed.length, 1)
  assert.equal(listed[0].title, 'Local B')

  const loaded = await untrusted.loadStoredPack(ctx, 'prod')
  assert.equal(loaded.title, 'Local B')
  assert.equal(loaded.model.provider, 'deepseek')

  // Mutations reject untrusted ownerless replies instead of mutating silently
  await assert.rejects(untrusted.saveStoredPack(ctx, localB), /not confirmed/i)
  await assert.rejects(untrusted.deleteStoredPack(ctx, 'prod'), /not confirmed/i)
})

test('when focused on agent B without a route, preset calls never fall back to active gateway A or ctx.rest', async () => {
  const { ctx } = makeCtx()
  const localB = makePack('Local B Only', tOld, 'google-ai-ultra', 'gemini-4-neon')
  let gatewayHits = 0
  let restHits = 0
  const ctxWithRest = {
    ...ctx,
    rest: async () => {
      restHits++
      return { ok: true, profile: 'default', pack: makePack('Gateway A Rest', tNew, 'openrouter', 'bad') }
    }
  }
  const api = loadTransport({
    state: {
      connectionId: { get: () => 'local' },
      profile: { get: () => 'default' },
      focusedSessionOwner: { get: () => ({ connectionId: 'machine-b', profile: 'default' }) }
    },
    profileRoutes: async () => [],
    async request() {
      gatewayHits++
      return { ok: true, profile: 'default', pack: makePack('Gateway A', tNew, 'openrouter', 'bad') }
    }
  })

  await api.saveStoredPack(ctxWithRest, localB)
  const loaded = await api.loadStoredPack(ctxWithRest, 'prod')
  assert.equal(loaded.title, 'Local B Only')
  assert.equal(gatewayHits, 0, 'unrouted active gateway must never be called for focused agent B')
  assert.equal(restHits, 0, 'ctx.rest must never be called for focused agent B')
})
