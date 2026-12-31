const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./desktop-harness.cjs')

const decision = { selected: true, skipPlanes: {}, providerRemap: {} }
const scope = { auxiliary: false, delegation: false, moa: false, model: false, fallback_providers: false, providers: false }
const a = 'https://a.invalid/v1', b = 'https://b.invalid/v1'
const model = { provider: 'custom:lab', default: 'shared' }
const lab = { provider: model.provider, model: model.default }
const providers = api => ({ lab: { api } })

// Only JSON-round-tripped desktop storage and the mock CLI can change state.
function fixture(before, changes, mode = 'patch') {
  const route = { connectionId: 'lab', targetProfile: 'worker', mode: 'remote', profile: 'gateway' }
  const target = { ...route, route, key: 'lab::worker', handle: '@worker', reachable: true }
  const info = { target, ok: true, tier: 'B', mtime: 1, rawConfig: structuredClone(before), lockedSections: [],
    advancedDelegationActive: true, availableProfilesOnMachine: [], catalogProviders: [], preflightIssues: [] }
  const storage = new Map()
  const ctx = { storage: { get: (k, d) => storage.get(k) ?? d, set: (k, v) => storage.set(k, JSON.parse(JSON.stringify(v))) } }
  const app = { config: structuredClone(before), writes: [], mtime: 1 }
  const api = loadTransport({ async requestProfile(dest, method, { key, argv }) {
    assert.deepEqual(dest, route)
    if (method === 'config.get' && key === 'mtime') return { mtime: app.mtime }
    if (method === 'config.get' && key === 'full') return app.read?.() ?? { config: structuredClone(app.config) }
    assert.equal(method, 'cli.exec')
    app.writes.push(argv)
    if (app.failWrite === app.writes.length) return { code: 1 }
    const unset = argv[3] === 'unset'
    const parts = argv.at(unset ? -1 : -2).split('.')
    const leaf = parts.pop()
    const parent = parts.reduce((obj, k) => obj[k], app.config)
    if (unset) delete parent[leaf]
    else parent[leaf] = JSON.parse(argv.at(-1))
    app.mtime++
    return { code: 0 }
  } })
  let pack = { version: 1, name: 'recovery', auxiliary: {}, delegation: { backend: 'default' }, moa: { presets: {} },
    scope: { ...scope, ...Object.fromEntries(Object.keys(changes).map(k => [k, true])) },
    merge_mode: Object.fromEntries(Object.keys(scope).map(k => [k, mode])), ...changes }
  return Object.assign(app, {
    async reopen() {
      await api.saveStoredPack(ctx, pack)
      pack = await api.loadStoredPack(ctx, pack.name)
    },
    preview: () => api.previewTargetChanges(info, pack, decision),
    push: () => api.pushPackToTarget(ctx, info, pack, decision),
    snapshot: () => [...storage.values()].find(s => s?.tier_b_changes),
    rollback: () => api.rollbackSnapshot(app.snapshot(), [target])
  })
}

async function push(app) {
  const result = await app.push()
  assert.equal(result.status, 'verified', result.message)
  assert.equal(app.snapshot().snapshot_id, result.snapshotId)
  app.writes.length = 0
}

async function refused(app) {
  const before = structuredClone(app.config)
  const result = await app.rollback()
  assert.equal(result.ok, false, result.message)
  assert.deepEqual(app.writes, [])
  assert.deepEqual(app.config, before)
  assert.doesNotMatch(JSON.stringify([app.snapshot(), result]), /private-fixture|Some changes may have been restored/)
}

const redirect = () => fixture({ model, providers: providers(a) }, { providers: providers(b) })

test('Tier B cannot undo a stub redirect under a new local, masked or symbolic binding', async () => {
  for (const binding of [{ api_key: 'private-fixture' }, { api_key: '***' }, { api_key: '[redacted]' },
    { headers: { Authorization: 'private-fixture' } }, { key_env: 'LOCAL_KEY' }, { token_env: 'LOCAL_TOKEN' },
    { api_key: null }, { headers: [] }]) {
    const app = redirect()
    await push(app)
    assert.deepEqual(app.config.providers, providers(b))
    Object.assign(app.config.model, binding)
    await refused(app)
  }
})

test('Tier B preflights every inverse before restoring even an unrelated first CLI path', async () => {
  const stubs = api => ({ ...providers(api), other: { api }, fixed: { key_env: 'FIXED_KEY' } })
  const app = fixture({ providers: stubs(a) }, { providers: { ...providers(b), other: { api: b } } })
  await push(app)
  assert.deepEqual(app.snapshot().tier_b_changes.map(c => c.key), ['providers.lab', 'providers.other'])
  app.config.delegation = { backends: { model_map: { presets: [{ name: 'local', options: [
    { name: 'worker', ...lab, fallback_providers: [{ ...lab, api_key: 'private-fixture' }] }
  ] }] } } }
  await refused(app)
})

test('Tier B refuses an otherwise exact rollback read marked partial', async () => {
  const app = redirect()
  await push(app)
  app.read = () => ({ config: structuredClone(app.config), partial: true })
  await refused(app)
  app.read = undefined
  assert.equal((await app.rollback()).ok, true)
})

test('Tier B refuses projected or incomplete recovery reads even if the written stub is visible', async () => {
  const app = redirect()
  await push(app)
  app.config.model.api_key = 'private-fixture'
  for (const meta of [{ partial: true }, { redacted: true }, { masked: true }, { projection: true },
    { complete: false }, { hidden: true }, { projected: true }]) {
    app.read = () => ({ config: { model: { ...model, api_key: '' }, providers: providers(b) }, ...meta })
    await refused(app)
  }
  for (const context of [{}, { model: '[redacted]' }, { model: null }]) {
    app.read = () => ({ config: { ...context, providers: providers(b) } })
    await refused(app)
  }
})

test('an obscured provider, endpoint or nested consumer cannot prove a stub restore safe', async () => {
  for (const context of [
    { model: { ...model, provider: '[redacted]', api_key: '***' } },
    { model: { ...model, base_url: '***', api_key: 'private-fixture' } },
    { auxiliary: { vision: { fallback_chain: ['[redacted]', { ...lab, api_key: 'private-fixture' }] } } },
    { delegation: { backends: { model_map: { options: [
      { name: 'worker', ...lab, api_key: 'private-fixture' }, { name: 'worker', ...lab }
    ] } } } }
  ]) {
    const app = redirect()
    await push(app)
    Object.assign(app.config, context)
    await refused(app)
  }
})

test('Tier B model recovery cannot override a provider that acquired its own binding after push', async () => {
  const app = fixture({ model: { ...model, base_url: a }, providers: providers(b) },
    { model: { ...model, base_url: '' } })
  await push(app)
  app.config.providers.lab.key_env = 'LOCAL_KEY'
  await refused(app)
})

test('an unbound multi-plane recovery restores the previous model, endpoint and missing fallback list', async () => {
  const before = { model, providers: providers(a) }
  const app = fixture(before, { model: { ...model, default: 'other' }, fallback_providers: [lab], providers: providers(b) })
  await push(app)
  const result = await app.rollback()
  assert.equal(result.ok, true, result.message)
  assert.deepEqual(app.config, before)
  assert.equal(app.writes.length, 3)
  assert.equal((await app.rollback()).ok, true)
  assert.equal(app.writes.length, 3)
})

test('Tier B checks indirect consumer drift again at the write boundary, even at the same revision', async () => {
  const app = redirect()
  await push(app)
  let reads = 0
  app.read = () => {
    const config = structuredClone(app.config)
    if (++reads > 1) config.model.api_key = 'private-fixture'
    return { config }
  }
  await refused(app)
})

test('Tier B allows unbound rollback and leaves independently pinned credentials alone', async () => {
  const app = redirect()
  await push(app)
  Object.assign(app.config.model, { api_key: '', headers: {} })
  app.config.auxiliary = { vision: { ...lab, base_url: b, api_key: 'private-fixture' } }
  const before = structuredClone(app.config)
  const result = await app.rollback()
  assert.equal(result.ok, true, result.message)
  assert.deepEqual(app.config, { ...before, providers: providers(a) })
  assert.doesNotMatch(JSON.stringify([app.writes, app.snapshot()]), /private-fixture/)
})

test('Tier B partial push recovery checks the applied subset, including stub removal', async () => {
  const app = fixture({ model, providers: { fixed: { key_env: 'FIXED_KEY' } } },
    { providers: { ...providers(b), other: { api: b } } })
  app.failWrite = 2
  const result = await app.push()
  assert.equal(result.status, 'error')
  assert.equal(result.snapshotId, app.snapshot().snapshot_id)
  assert.deepEqual(app.config.providers.lab, { api: b })
  app.writes.length = 0
  app.config.model.api_key = 'private-fixture'
  await refused(app)
  delete app.config.model.api_key
  assert.equal((await app.rollback()).ok, true)
  assert.deepEqual(app.config.providers, { fixed: { key_env: 'FIXED_KEY' } })
  assert.equal(app.writes.length, 1)
})

const option = (name, provider = 'openai-codex') => ({ name, description: name, provider, model: 'shared' })
const switched = name => option(name, 'google-ai-ultra')
const worker = { ...option('worker'), base_url: 'https://chatgpt.com/backend-api/codex', api_mode: 'codex_responses', daybreak: true }
const local = { name: 'local', default: 'worker', options: [worker] }
const spare = { name: 'spare', description: 'Local only' }
const destination = { backend: 'model_map', backends: {
  model_map: { default: 'worker', options: [worker, option('second')], presets: [local] },
  profile_routes: { profiles: [spare] }, custom: { enabled: true }
} }

test('reopened provider-only Merge leaves all destination routing collections and their selections intact', async () => {
  const before = { ...structuredClone(destination), ...lab, backend: 'default' }
  before.backends.model_map.active_preset = 'local'
  before.backends.profile_routes.default = 'spare'
  const app = fixture({ delegation: before }, { delegation: { ...lab, provider: 'custom:other', backend: 'default' } })
  await app.reopen()
  assert.deepEqual((await app.preview()).map(row => row.path), ['delegation.provider'])
  await push(app)
  assert.equal(app.config.delegation.provider, 'custom:other')
  assert.equal(app.config.delegation.model, lab.model)
  assert.deepEqual(app.config.delegation.backends, before.backends)
})

test('a provider change inside a named preset cannot redirect its local key', async () => {
  const before = structuredClone(destination)
  before.backends.model_map.presets[0].options[0].api_key = 'private-fixture'
  const app = fixture({ delegation: before }, { delegation: { backend: 'model_map', backends: {
    model_map: { options: [], presets: [{ ...local, options: [switched('worker')] }] }
  } } })
  await app.reopen()
  await assert.rejects(app.preview(), /credential|redacted/i)
  const result = await app.push()
  assert.equal(result.status, 'error')
  assert.doesNotMatch(result.message, /private-fixture/)
  assert.equal(app.snapshot(), undefined)
  assert.deepEqual(app.writes, [])
  assert.deepEqual(app.config.delegation, before)
})

test('reopened delegation-only Merge updates a same-model option in place without deleting presets or profiles', async () => {
  const app = fixture({ delegation: destination }, { delegation: { backend: 'model_map', backends: {
    model_map: { default: 'worker', options: [switched('worker')] }
  } } })
  await app.reopen()
  const preview = await app.preview()
  assert.deepEqual(preview.map(row => row.path), ['delegation.model_map.options.worker'])
  await push(app)
  const { model_map: mm, profile_routes: pr, custom } = app.config.delegation.backends
  assert.deepEqual(mm.options.map(row => row.name), ['worker', 'second'])
  assert.equal(mm.options[0].provider, 'google-ai-ultra')
  assert.ok(!mm.options[0].base_url && !mm.options[0].api_mode && !mm.options[0].daybreak)
  assert.deepEqual(mm.presets, [local])
  assert.deepEqual(pr.profiles, [spare])
  assert.deepEqual(custom, { enabled: true })
  assert.equal((await app.rollback()).ok, true)
  assert.deepEqual(app.config.delegation, destination)
})

for (const mode of ['patch', 'replace']) {
  test(`delegation ${mode} matches named rows by collection; each supplied preset owns its option list`, async () => {
    const before = structuredClone(destination)
    const { model_map: mm, profile_routes: pr } = before.backends
    mm.presets.unshift({ ...local, name: 'team', options: [worker, option('retired')] })
    pr.profiles.unshift({ name: 'first', description: 'Old', local_field: true })
    const incoming = { backend: 'model_map', backends: {
      model_map: { options: [option('new'), switched('worker')], default: 'worker', presets: [
        { name: 'added', default: 'new', options: [option('new')] },
        { name: 'team', default: 'worker', options: [switched('worker')] }
      ] }, profile_routes: { profiles: [{ name: 'added' }, { name: 'first', description: 'Updated' }] }
    } }
    const app = fixture({ delegation: before }, { delegation: incoming }, mode)
    await app.reopen()
    const preview = await app.preview()
    assert.ok(preview.some(row => row.path === 'delegation.model_map.presets'))
    await push(app)
    const { model_map: next, profile_routes: routes } = app.config.delegation.backends
    const names = rows => rows.map(r => r.name)
    const patch = mode === 'patch'
    assert.deepEqual(names(next.options), patch ? ['worker', 'second', 'new'] : ['new', 'worker'])
    assert.deepEqual(names(next.presets), patch ? ['team', 'local', 'added'] : ['added', 'team'])
    const team = next.presets.find(p => p.name === 'team')
    assert.deepEqual(names(team.options), ['worker'])
    assert.equal(team.options[0].provider, 'google-ai-ultra')
    assert.ok(!team.options[0].base_url && !team.options[0].api_mode && !team.options[0].daybreak)
    assert.deepEqual(names(routes.profiles), patch ? ['first', 'spare', 'added'] : ['added', 'first'])
    const profile = routes.profiles.find(p => p.name === 'first')
    assert.equal(profile.description, 'Updated')
    assert.equal(profile.local_field, patch ? true : undefined)
  })
}

const savedRoute = { version: 1, name: 'lab', title: 'Lab', updated_at: '2026-10-01', model,
  scope: { ...scope, model: true, fallback_providers: true }, merge_mode: { fallback_providers: 'replace' },
  fallback_providers: [lab] }
const damaged = { ...savedRoute, updated_at: '2026-10-02', fallback_providers: null,
  source_hint: 'discard-me', model: { ...model, api_key: '${UNTRUSTED_KEY}' } }
const corrected = { ...savedRoute, title: 'Corrected', updated_at: '2026-10-03' }

function packLibrary(file, cache, server) {
  const indexKey = 'files_fallback:packs/index.json'
  const record = { name: 'lab', title: 'Keep this record', routes_count: 7, updated_at: '2099-01-01' }
  const memory = new Map([[indexKey, { lab: record }], ['files_fallback:packs/lab.json', cache]])
  const disk = new Map([['pack--lab.json', JSON.stringify(file)]])
  const ctx = {
    storage: { get: (k, d) => memory.get(k) ?? d, set: (k, v) => memory.set(k, structuredClone(v)), remove: k => memory.delete(k) },
    files: { readText: async (_, k) => ({ ok: disk.has(k), text: disk.get(k) }),
      writeText: async (_, k, text) => { disk.set(k, text); return { ok: true } },
      trash: async (_, k) => ({ ok: disk.delete(k) }) }
  }
  const api = loadTransport(server ? { request: async method => method.endsWith('.list_packs')
    ? { ok: true, profile: 'default', packs: [server] } : { ok: true, profile: 'default', pack: server } } : {})
  return { memory, disk, index: () => memory.get(indexKey), list: () => api.listStoredPacks(ctx),
    open: (name = 'lab') => api.loadStoredPack(ctx, name), save: pack => api.saveStoredPack(ctx, pack),
    remove: name => api.deleteStoredPack(ctx, name) }
}

test('damaged local pack does not block unrelated offline list, save or delete, or lose its index entry', async () => {
  const app = packLibrary(damaged, savedRoute)
  assert.deepEqual(await app.list(), [])
  await app.save({ ...savedRoute, name: 'independent' })
  assert.deepEqual((await app.list()).map(item => item.name), ['independent'])
  assert.deepEqual((await app.open('independent')).fallback_providers, [lab])
  await app.remove('independent')
  assert.equal(app.index().lab.title, 'Keep this record')
  assert.equal(app.index().lab.routes_count, 7)
  assert.deepEqual(JSON.parse(app.disk.get('packs-index.json')), app.index())
  assert.deepEqual(JSON.parse(app.disk.get('pack--lab.json')), damaged)
  assert.deepEqual(app.memory.get('files_fallback:packs/lab.json'), savedRoute)
  await assert.rejects(app.open(), /fallback_providers/)
})

test('damaged local pack cannot lend credentials or source to a winning server revision, including ties', async () => {
  for (const stamp of [corrected.updated_at, damaged.updated_at]) {
    const app = packLibrary(savedRoute, damaged, { ...corrected, updated_at: stamp })
    const before = structuredClone([app.memory, app.disk])
    const current = await app.open()
    assert.deepEqual(current.model, model)
    assert.deepEqual(current.fallback_providers, [lab])
    assert.equal(current.source_hint, '')
    assert.deepEqual((await app.list()).map(item => item.title), ['Corrected'])
    assert.deepEqual([app.memory, app.disk], before)
  }
})

test('damaged winning revision refuses open instead of substituting stale routes or an empty replacement', async () => {
  for (const app of [packLibrary(savedRoute, damaged, savedRoute), packLibrary(damaged, savedRoute)]) {
    await assert.rejects(app.open(), /fallback_providers/)
    assert.deepEqual(await app.list(), [])
  }
  await assert.rejects(packLibrary(savedRoute, savedRoute, damaged).open(), /fallback_providers/)
})
