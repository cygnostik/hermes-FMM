const assert = require('node:assert/strict')
const { test } = require('node:test')
const { loadTransport } = require('./desktop-harness.cjs')

function fixture(initial, options = {}) {
  const target = { key: 'first::worker', connectionId: 'first', targetProfile: 'worker', handle: '@worker', reachable: true,
    route: { connectionId: 'first', mode: 'remote', profile: 'worker', targetProfile: 'worker' } }
  const config = structuredClone(initial)
  const calls = []
  const storage = new Map()
  let mtime = 1
  let writes = 0
  const transport = loadTransport({
    requestProfile: async (route, method, params) => {
      calls.push([method, params])
      assert.equal(route.connectionId, target.connectionId)
      if (method === 'config.get') {
        assert.equal(params.profile, target.targetProfile)
        if (params.key === 'mtime') return { mtime }
        if (params.key === 'full') return { config: structuredClone(config) }
        if (params.key === 'provider' && !options.projection) return { provider: 'openrouter' }
      }
      if (method === 'plugin.fleet-model-matrix.rollback_snapshot') {
        if (options.rollbackError) throw new Error('Method not found')
        return { ok: true }
      }
      if (method === 'cli.exec') {
        const [flag, profile, object, command, ...args] = params.argv
        assert.deepEqual([flag, profile, object], ['-p', target.targetProfile, 'config'])
        writes += 1
        if (writes === options.failWrite) return { blocked: true, code: -1 }
        if (options.skipMutation) return { code: 0, blocked: false }
        const [key, text] = command === 'unset' ? args : args.slice(-2)
        const parts = key.split('.')
        const leaf = parts.pop()
        const parent = parts.reduce((obj, part) => obj[part], config)
        if (command === 'unset') delete parent[leaf]
        else {
          let value = text
          try { value = JSON.parse(text) } catch { /* Ordinary CLI strings stay strings. */ }
          parent[leaf] = value
        }
        mtime += 1
        return { code: 0, blocked: false }
      }
      throw new Error(`Unexpected RPC ${method}`)
    }
  })
  const ctx = { storage: { get: (key, fallback) => storage.get(key) ?? fallback, set: (key, value) => storage.set(key, value) } }
  const inspection = { target, ok: true, tier: 'B', mtime, rawConfig: structuredClone(config),
    availableProfilesOnMachine: ['worker'], catalogProviders: [], preflightIssues: [], lockedSections: [] }
  const pack = { version: 1, name: 'test-pack', auxiliary: {}, delegation: { backend: 'default' },
    moa: { presets: {} }, scope: { model: true }, merge_mode: { model: 'patch', auxiliary: 'patch' },
    model: { provider: 'openrouter', default: 'new-model' } }
  const decision = { selected: true, skipPlanes: {}, providerRemap: {} }
  const push = () => transport.pushPackToTarget(ctx, inspection, pack, decision)
  const snapshot = () => [...storage.values()].find(value => value?.snapshot_id)
  const cliCalls = () => calls.filter(([method]) => method === 'cli.exec').map(([, params]) => params.argv)
  return { config, target, pack, calls, cliCalls, push, snapshot, rollback: transport.rollbackSnapshot }
}

test('Tier B changes safe settings beside credentials and restores the original value', async () => {
  const apiKey = 'target-only-secret'
  const app = fixture({ model: { provider: 'openrouter', default: 'old-model', api_key: apiKey } })
  const outcome = await app.push()
  assert.equal(outcome.status, 'verified', outcome.message)
  assert.equal(app.config.model.default, 'new-model')
  assert.equal(app.config.model.api_key, apiKey)
  const snap = app.snapshot()
  assert.equal(JSON.stringify(snap).includes(apiKey), false)
  assert.equal(JSON.stringify(app.cliCalls()).includes(apiKey), false)
  const result = await app.rollback(snap, [app.target])
  assert.equal(result.ok, true, result.message)
  assert.equal(app.config.model.default, 'old-model')
  assert.equal(app.config.model.api_key, apiKey)
})

test('Tier B refuses to move credentials to another provider', async () => {
  const app = fixture({ model: { provider: 'openrouter', default: 'old-model', api_key: '***' } })
  app.pack.model.provider = 'anthropic'
  const outcome = await app.push()
  assert.equal(outcome.status, 'error')
  assert.match(outcome.message, /credentials or redacted/)
  assert.deepEqual(app.cliCalls(), [])
})

test('Tier B refuses the presentation-only config projection', async () => {
  const app = fixture({ display: {} }, { projection: true })
  const outcome = await app.push()
  assert.equal(outcome.status, 'error')
  assert.match(outcome.message, /complete target config/)
  assert.deepEqual(app.cliCalls(), [])
})

test('Tier B preserves the recovery snapshot for a failed second write and restores the first', async () => {
  const app = fixture({ model: { provider: 'openrouter', default: 'old-model' } }, { failWrite: 2 })
  app.pack.scope.auxiliary = true
  app.pack.auxiliary = { vision: { provider: 'openrouter', model: 'vision-model' } }
  const outcome = await app.push()
  assert.equal(outcome.status, 'error')
  const snap = app.snapshot()
  assert.equal(outcome.snapshotId, snap.snapshot_id)
  assert.ok(app.config.auxiliary)
  const result = await app.rollback(snap, [app.target])
  assert.equal(result.ok, true, result.message)
  assert.equal(app.config.auxiliary, undefined)
  assert.equal(app.config.model.default, 'old-model')
})

test('Tier B requires observed writes on push and rollback', async () => {
  const app = fixture({ model: { provider: 'openrouter', default: 'old-model' } }, { skipMutation: true })
  const outcome = await app.push()
  assert.equal(outcome.status, 'error')
  assert.match(outcome.message, /Readback verification failed/)
  app.config.model.default = 'new-model'
  const result = await app.rollback(app.snapshot(), [app.target])
  assert.equal(result.ok, false)
  assert.match(result.message, /Readback verification failed/)
})

test('rollback refuses missing or ambiguous original targets and unverified Tier A replies', async () => {
  const app = fixture({})
  const snapshot = { profile: 'worker', connection_id: 'first', tier: 'A', snapshot_id: 'snap_fixture' }
  assert.equal((await app.rollback(snapshot, [{ ...app.target, connectionId: 'other' }])).ok, false)
  assert.equal((await app.rollback(snapshot, [app.target, app.target])).ok, false)
  assert.equal((await app.rollback({ ...snapshot, connection_id: undefined }, [app.target])).ok, false)
  assert.deepEqual(app.calls, [])
  assert.equal((await app.rollback(snapshot, [app.target])).ok, false)
  assert.deepEqual(app.cliCalls(), [])
  const unavailable = fixture({}, { rollbackError: true })
  assert.equal((await unavailable.rollback(snapshot, [unavailable.target])).ok, false)
  assert.deepEqual(unavailable.cliCalls(), [])
})

test('rollback refuses to overwrite settings edited after the snapshot', async () => {
  const app = fixture({ model: { provider: 'openrouter', default: 'old-model' } })
  const outcome = await app.push()
  assert.equal(outcome.status, 'verified', outcome.message)
  app.config.model.default = 'manual-edit'
  const result = await app.rollback(app.snapshot(), [app.target])
  assert.equal(result.ok, false)
  assert.match(result.message, /changed after the snapshot/)
  assert.equal(app.config.model.default, 'manual-edit')
  assert.equal(app.cliCalls().length, 1)
})

test('concurrent client snapshots all remain discoverable for recovery', async () => {
  const { listAllSnapshots, saveClientSnapshot } = loadTransport({})
  const disk = new Map()
  const stored = new Map()
  const ctx = {
    storage: { get: (key, fallback) => stored.get(key) ?? fallback, set: (key, value) => stored.set(key, value) },
    files: {
      readText: async (_folder, name) => ({ ok: disk.has(name), text: disk.get(name) }),
      writeText: async (_folder, name, text) => {
        await new Promise(resolve => setImmediate(resolve))
        disk.set(name, text)
        return { ok: true }
      }
    }
  }
  const ids = ['one', 'two', 'three']
  await Promise.all(ids.map(snapshot_id => saveClientSnapshot(ctx, {
    version: 1, snapshot_id, created_at: '2026-12-12', connection_id: 'first', profile: 'worker',
    tier: 'B', pack_name: 'test-pack', label: 'Before push', mtime_before: 1, sections: {}, had_keys: []
  })))
  assert.deepEqual((await listAllSnapshots(ctx, [])).map(snap => snap.snapshot_id).sort(), ['one', 'three', 'two'])
})
