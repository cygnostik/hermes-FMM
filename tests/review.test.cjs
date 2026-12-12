const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./desktop-harness.cjs')

function setup(respond = () => ({ ok: true, verified: true })) {
  const calls = []
  const api = loadTransport({
    async requestProfile(route, method, params) {
      calls.push({ method, params })
      assert.equal(route.targetProfile, 'studio')
      return respond(method, params)
    }
  })
  const target = { key: 'one::studio', handle: '@studio', targetProfile: 'studio',
    route: { connectionId: 'one', targetProfile: 'studio', mode: 'remote' } }
  const info = { ok: true, tier: 'A', target, mtime: 7, lockedSections: [],
    rawConfig: { auxiliary: { vision: { provider: 'google', model: 'old' } } },
    preflightIssues: [], catalogProviders: [], availableProfilesOnMachine: ['studio'] }
  const choice = { selected: true, skipPlanes: {} }
  const pack = { name: 'studio', version: 1, delegation: { backend: 'default' },
    auxiliary: { vision: { provider: 'google', model: 'new' } }, moa: { presets: {} },
    scope: { auxiliary: true }, merge_mode: { auxiliary: 'patch' } }
  const apply = opts => api.pushPackToTarget({}, info, pack, choice, opts)
  const preview = () => api.previewTargetChanges(info, pack, choice)
  return { calls, info, pack, choice, apply, preview, api, target }
}

test('a locked or unselected destination cannot receive a write', async () => {
  const app = setup()
  app.info.lockedSections = ['auxiliary']
  assert.equal((await app.apply()).status, 'error')
  app.info.lockedSections = []
  app.info.managedError = 'Managed profile'
  assert.equal((await app.apply()).status, 'error')
  app.choice.selected = false
  assert.equal((await app.apply()).status, 'skipped')
  assert.equal(app.calls.length, 0)
})

test('missing delegation is a blocker without explicit consent', async () => {
  const app = setup()
  app.pack.scope = { delegation: true }
  app.pack.delegation = { backend: 'model_map' }
  const res = await app.apply()
  assert.equal(res.status, 'error')
  assert.match(res.message, /advanced-delegation/)
  assert.equal(app.calls.length, 0)
})

test('a declined or unconfirmed plugin install never retries with CLI', async () => {
  for (const result of [{ ok: false }, {}, { ok: true, enabled: false }, new Error('Declined')]) {
    const app = setup((method, params) => {
      if (params.action === 'list') return { plugins: [] }
      if (result instanceof Error) throw result
      return result
    })
    await assert.rejects(app.api.ensureRequiredPluginsOnTarget(app.target.route, [{ name: 'extra' }]))
    assert.deepEqual(app.calls.map(c => c.method), ['plugins.manage', 'plugins.manage'])
    assert.deepEqual(app.calls[1].params, { action: 'install', enable: true, catalog_name: 'extra' })
  }
})

test('preview requires the reviewed revision, complete rows and redacted values', async () => {
  const diff = { total_changes: 1, added: [], removed: [], changed: [
    { section: 'auxiliary', path: 'auxiliary.vision', before: { model: 'old', api_key: 'literal' }, after: { model: 'new' } }
  ] }
  const response = { ok: true, mtime: 7, diff }
  const app = setup(() => response)
  const rows = await app.preview()
  assert.equal(app.calls[0].method, 'plugin.fleet-model-matrix.preview_pack')
  assert.equal(rows[0].path, 'auxiliary.vision')
  assert.equal(rows[0].after.model, 'new')
  assert.equal(JSON.stringify(rows).includes('literal'), false)
  response.mtime = 8
  await assert.rejects(app.preview(), /changed/)
  response.mtime = 7
  diff.total_changes = 2
  await assert.rejects(app.preview(), /Incomplete/)
  response.ok = false
  await assert.rejects(app.preview(), /Could not preview/)
})

test('a plugin activation cannot legitimize concurrent routing edits', async () => {
  const app = setup((method, params) => {
    if (params.action === 'list') return { plugins: [] }
    if (params.action === 'install') return { ok: true, enabled: true }
    if (method.endsWith('inspect_profile')) return {
      ok: true, profile: 'studio', mtime: 8, advanced_delegation_active: true,
      delegation: { backend: 'model_map' }
    }
    throw Error('Unexpected write')
  })
  app.pack.scope = { delegation: true }
  app.pack.delegation = { backend: 'profile_routes', backends: { profile_routes: { profiles: [{ name: 'studio' }] } } }
  app.info.rawConfig.delegation = { backend: 'default' }
  const result = await app.apply({ autoEnablePlugins: true })
  assert.equal(result.status, 'conflict', result.message)
  assert.equal(app.calls.at(-1).method, 'plugin.fleet-model-matrix.inspect_profile')
})

test('a failed or unverified direct write never downgrades to CLI', async () => {
  for (const result of [{ ok: true }, { ok: false }, new Error('Method not found'), { ok: true, verified: true }]) {
    const app = setup(() => {
      if (result instanceof Error) throw result
      return result
    })
    assert.equal((await app.apply()).status, result.verified ? 'verified' : 'error')
    assert.equal(app.calls.length, 1)
    assert.equal(app.calls[0].method, 'plugin.fleet-model-matrix.apply_pack')
    assert.equal(app.calls[0].params.expected_mtime, 7)
  }
})

test('backup discovery includes all agents and keeps matching IDs on different machines', async () => {
  const targets = Array.from({ length: 16 }, (_, n) => ({
    connectionId: String(n), targetProfile: 'studio', reachable: true,
    route: { connectionId: String(n), targetProfile: 'studio', mode: 'remote' }
  }))
  let active = 0
  const api = loadTransport({
    async requestProfile(route) {
      active++
      assert.ok(active <= 3)
      await new Promise(resolve => setImmediate(resolve))
      active--
      return { snapshots: [
        { snapshot_id: 'same-id', created_at: '2026-01-01', profile: 'studio' },
        { snapshot_id: 'wrong', created_at: '2026-01-01', profile: 'other' }
      ] }
    }
  })
  const rows = await api.listAllSnapshots({ storage: { get: () => [] } }, targets)
  assert.equal(rows.length, targets.length)
  assert.deepEqual(new Set(rows.map(r => r.connection_id)), new Set(targets.map(t => t.connectionId)))
})
