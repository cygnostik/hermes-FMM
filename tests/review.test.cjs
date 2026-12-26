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

test('Tier A readback failures keep the snapshot and warning in the displayed progress message', async () => {
  const reply = { ok: false, code: 'readback_mismatch', snapshot_id: 'snap_20261226T114002Z_abc123',
    detail: "Post-write readback mismatch in section 'auxiliary'." }
  const app = setup(() => reply)
  const progress = []
  const [result] = await app.api.pushPackToFleet({}, [app.info], app.pack,
    { [app.target.key]: app.choice }, event => progress.push(event))
  assert.equal(result.status, 'error')
  assert.equal(result.snapshotId, reply.snapshot_id)
  assert.equal(progress.at(-1), result)
  assert.ok(result.message.includes(reply.detail))
  assert.ok(result.message.includes(reply.snapshot_id))
  assert.match(result.message, /settings may have changed/i)
  assert.equal(app.calls.length, 1)

  const restored = await app.api.rollbackSnapshot({
    tier: 'A', profile: 'studio', connection_id: 'one', snapshot_id: reply.snapshot_id
  }, [{ ...app.target, reachable: true, connectionId: 'one' }])
  assert.equal(restored.ok, false)
  assert.match(restored.message, /settings may have changed/i)
  assert.ok(restored.message.includes(reply.snapshot_id))
  assert.equal(app.calls.length, 2)
})

test('readback failures without an ID still warn, ordinary pre-write refusals do not', async () => {
  const failure = await setup(() => ({ ok: false, code: 'readback_mismatch' })).apply()
  assert.match(failure.message, /settings may have changed/i)
  assert.doesNotMatch(failure.message, /undefined|snapshot/i)
  const refusal = await setup(() => ({ ok: false, code: 'managed_or_locked', detail: 'Locked' })).apply()
  assert.equal(refusal.message, 'Locked')
  assert.equal(refusal.snapshotId, undefined)
})

function cliSource(overrides = {}, finalRevision = 7) {
  const target = { key: 'one::studio', connectionId: 'one', targetProfile: 'studio', reachable: true,
    route: { connectionId: 'one', targetProfile: 'studio', mode: 'remote' } }
  let revisions = 0
  const writes = []
  const api = loadTransport({ async requestProfile(route, method, params) {
    if (method === 'config.get' && params.key === 'mtime') return { mtime: ++revisions === 1 ? 7 : finalRevision }
    if (method === 'config.get') throw new Error('Timed out')
    if (method.endsWith('.inspect_profile')) throw new Error('Method not found')
    if (method !== 'cli.exec' || params.argv[3] !== 'get') {
      writes.push(method)
      throw new Error('Unexpected write')
    }
    const section = params.argv[4]
    const reply = overrides[section]
    if (reply instanceof Error) throw reply
    if (reply) return reply
    if (section === 'moa') return { code: 1, output: 'Config key not set: moa' }
    const values = { delegation: { backend: 'default' }, auxiliary: {}, providers: {},
      model: 'legacy-model', fallback_providers: [] }
    return { code: 0, stdout: JSON.stringify(values[section]) }
  } })
  return { api, writes, inspect: () => api.inspectTarget(target, { foreground: true, quick: true }) }
}

test('CLI source reads accept explicit missing keys, model shorthand and empty optional settings', async () => {
  const inspected = await cliSource().inspect()
  assert.equal(inspected.ok, true, inspected.error)
  assert.equal(inspected.rawConfig.model.default, 'legacy-model')
  assert.equal(Object.hasOwn(inspected.rawConfig, 'moa'), false)
  assert.deepEqual(inspected.rawConfig.fallback_providers, [])
  const empty = await cliSource({ model: { code: 0, output: 'null' },
    fallback_providers: { code: 0, output: 'null' } }).inspect()
  assert.equal(empty.ok, true, empty.error)
  assert.equal(empty.rawConfig.model, undefined)
  assert.equal(empty.rawConfig.fallback_providers, undefined)
})

test('failed, truncated or mixed-revision CLI reads cannot become a loaded source or push target', async () => {
  for (const failure of [new Error('private fixture'), { code: 1, output: '' },
    { code: 1, output: 'Config key not set: providers' }, { code: 0, output: '[]', blocked: true },
    { code: 0, output: '[]', timed_out: true }, { code: 0, output: '[]', partial: true },
    { code: 0, output: '[]', profile: 'other' }, { code: 0, output: '[' }, { code: 0, output: '{}' }]) {
    const app = cliSource({ fallback_providers: failure })
    const info = await app.inspect()
    assert.equal(info.ok, false, JSON.stringify(failure))
    assert.match(info.error, /fallback_providers/)
    assert.doesNotMatch(info.error, /private fixture/)
    assert.deepEqual(info.rawConfig, {})
    const outcome = await app.api.pushPackToTarget({}, info, {}, { selected: true })
    assert.equal(outcome.status, 'error')
    assert.deepEqual(app.writes, [])
  }
  const changed = await cliSource({}, 8).inspect()
  assert.equal(changed.ok, false)
  assert.match(changed.error, /changed/)
})

test('an explicit inspection error or partial report cannot silently fall back to CLI defaults', async () => {
  for (const outcome of [{ ok: false, code: 'inspect_error' }, { ok: true, profile: 'studio' },
    { ok: true, profile: 'studio', delegation: {}, partial: true }]) {
    const app = setup(method => {
      if (method.endsWith('.inspect_profile')) return outcome
      if (method === 'config.get') throw new Error('timeout')
      return { code: 0, output: '{}' }
    })
    const inspected = await app.api.inspectTarget({ ...app.target, reachable: true }, { quick: true })
    assert.equal(inspected.ok, false)
    assert.deepEqual(inspected.rawConfig, {})
    assert.equal(app.calls.filter(call => call.method === 'cli.exec').length, 0)
  }
})

test('a verified write with failed backup bookkeeping is not retried or reported as fully synced', async () => {
  const app = setup(() => ({ ok: false, code: 'snapshot_update_failed', write_verified: true,
    detail: 'Settings were written and verified, but the backup record could not be updated.', snapshot_id: 'snap_fixture' }))
  const outcome = await app.apply()
  assert.equal(app.calls.length, 1)
  assert.equal(outcome.status, 'error')
  assert.equal(outcome.writeVerified, true)
  assert.equal(outcome.snapshotId, 'snap_fixture')
  assert.match(outcome.message, /written and verified/)
  assert.match(outcome.message, /snap_fixture/)
  assert.doesNotMatch(outcome.message, /may have changed/i)
})

test('session warnings keep separate owners and destinations without retaining settings or RPC text', async () => {
  const app = setup(() => ({ ok: false, code: 'readback_mismatch', snapshot_id: 'snap_same',
    detail: 'private fixture' }))
  const outcome = await app.apply()
  const make = (owner, machine, profile, snapshotId = outcome.snapshotId) => {
    const key = [machine, profile].join('::')
    return app.api.recoveryNotice(owner, {
      key, connectionId: machine, targetProfile: profile, connectionLabel: 'Lab', handle: '@same',
      config: { private: 'private fixture' }
    }, { ...outcome, targetKey: key, snapshotId })
  }
  const notice = make('owner1', 'one', 'studio')
  assert.equal(notice.connectionId, 'one')
  assert.equal(notice.profile, 'studio')
  assert.equal(notice.snapshotId, outcome.snapshotId)
  assert.equal(notice.writeVerified, false)
  assert.doesNotMatch(JSON.stringify(notice), /private fixture|config|message|detail/)
  const others = [make('owner2', 'one', 'studio'), make('owner1', 'two', 'studio'),
    make('owner1', 'one', 'another'), make('owner1', 'one', 'studio', 'snap_later')]
  assert.equal(new Set([notice, ...others].map(n => n.key)).size, 5)
  assert.equal(make('owner1', 'one', 'studio').key, notice.key)
  assert.equal(make(null, 'one', 'studio'), null)
  assert.equal(app.api.recoveryNotice('owner1', { ...app.target, key: 'two::studio' }, outcome), null)
  assert.equal(app.api.recoveryNotice('owner1', app.target, { ...outcome, status: 'verified' }), null)
  assert.equal(app.api.recoveryNotice('owner1', app.target, { ...outcome, snapshotId: undefined }), null)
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
