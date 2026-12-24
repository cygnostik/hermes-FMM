const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./desktop-harness.cjs')

const claude = 'claude-subscription-directsdk-experimental'
const ultra = 'google-ai-ultra'
const google = { name: 'google', key: 'google', status: 'enabled' }
const subscription = { name: claude, key: claude, status: 'enabled', catalog_name: 'claude-subscription-directsdk' }
const advanced = { name: 'advanced-delegation', key: 'advanced-delegation', status: 'enabled' }
// plugins.manage list does not supply kind. Names alone collide across registries.
const collisions = [
  { name: 'openai-codex', key: 'image_gen/openai-codex', status: 'enabled' },
  { name: 'nous', key: 'dashboard_auth/nous', status: 'enabled' }
]
const source = [...collisions, google, subscription, advanced]
const route = { connectionId: 'lab', profile: 'gateway', mode: 'remote', targetProfile: 'worker' }
const target = { ...route, route, key: 'lab::worker', handle: '@worker', reachable: true }
const choice = { selected: true, skipPlanes: {}, providerRemap: {} }
const scope = { model: false, fallback_providers: false, providers: false, auxiliary: false, delegation: false, moa: false }
const model = provider => ({ provider, default: 'next' })
const fallback = provider => ({ provider, model: 'backup' })
function pack(sections) {
  return { name: 'bindings', version: 1, auxiliary: {}, delegation: { backend: 'default' }, moa: { presets: {} },
    scope: { ...scope, ...Object.fromEntries(Object.keys(sections).map(key => [key, true])) },
    merge_mode: { model: 'patch', fallback_providers: 'replace', delegation: 'patch', auxiliary: 'patch' }, ...sections }
}
const mixed = pack({ model: model(ultra), fallback_providers: ['openai-codex', 'gemini', 'nous', claude, ultra].map(fallback),
  delegation: { backend: 'model_map', backends: { model_map: { options: [] } } } })
const googleOnly = pack({ model: model(ultra) })
const ping = 'plugin.fleet-model-matrix.ping'
const apply = 'plugin.fleet-model-matrix.apply_pack'
const proof = requirements => ({ ok: true, plugin: 'fleet-model-matrix', profile: 'worker',
  live_requirements: requirements.map(row => ({ ...row, enabled: true, commands: 0, error: '' })) })

function fixture(incoming = googleOnly, opts = {}) {
  const calls = [], storage = new Map()
  const ctx = { storage: { get: (k, d) => storage.get(k) ?? d, set: (k, v) => storage.set(k, v) } }
  const config = Object.fromEntries(Object.keys(scope).filter(k => incoming.scope[k]).map(k => [k, structuredClone(incoming[k])]))
  if (config.model) config.model = { ...config.model, provider: opts.effective ?? config.model.provider, default: 'previous' }
  const info = { target, tier: opts.tier ?? 'A', ok: true, mtime: 7, rawConfig: structuredClone(config),
    lockedSections: [], preflightIssues: [], advancedDelegationActive: true, availableProfilesOnMachine: ['worker'],
    catalogProviders: [{ slug: 'openai-codex', configured: true }] }
  const api = loadTransport({ async requestProfile(dest, method, params) {
    calls.push({ dest, method, params: structuredClone(params) })
    assert.deepEqual(dest, route)
    if (method === 'plugins.manage') {
      if (params.action === 'list') return opts.list ? opts.list() : { plugins: opts.dest ?? [google] }
      return opts.mutate ? opts.mutate(params) : { ok: true, enabled: true }
    }
    if (method === ping) return opts.ping ? opts.ping(proof(params.live_requirements)) : proof(params.live_requirements)
    if (method.endsWith('.inspect_profile')) return { ok: true, profile: 'worker', mtime: 8, advanced_delegation_active: true, ...config }
    if (method === apply) return { ok: true, verified: true }
    if (method === 'config.get') return params.key === 'mtime' ? { mtime: 7 } : { config: structuredClone(config) }
    throw new Error('Unexpected RPC: ' + method)
  } })
  const decision = { ...choice, ...opts.decision }
  const options = { autoEnablePlugins: opts.auto ?? true, sourcePlugins: opts.source ?? source }
  return { calls, storage, push: () => api.pushPackToTarget(ctx, info, incoming, decision, options),
    warnings: () => api.evaluateTargetPreflight(info, incoming, ['worker'], decision, options)
      .filter(i => i.code === 'missing_credentials').map(i => i.provider),
    mutations: () => calls.filter(c => c.method === 'plugins.manage' && c.params.action !== 'list').map(c => c.params),
    proofs: () => calls.filter(c => c.method === ping).map(c => c.params),
    noApply() {
      assert.equal(calls.some(c => c.method === apply || c.method === 'cli.exec'), false)
      assert.equal(storage.size, 0)
    } }
}

test('effective model requirements use exact provider IDs and never infer by a bare name collision', () => {
  const api = loadTransport({})
  const rows = api.detectRequiredPluginsForPack(mixed, mixed.scope, source)
  assert.deepEqual(rows.map(r => r.name), [advanced.name, 'google', claude])
  assert.deepEqual(rows[1].providers, [ultra, 'gemini'])
  assert.deepEqual(rows[2].providers, [claude])
  assert.equal(rows[2].catalogName, 'claude-subscription-directsdk')
  for (const row of [...collisions, { ...google, key: 'image_gen/google' }, { ...google, kind: 'dashboard_auth' },
    { ...google, status: 'disabled' }, { ...google, name: 'ordinary', key: 'ordinary' },
    { ...google, name: 'ordinary', key: 'model_provider/different' }]) {
    const sample = pack({ model: model(row.name === 'google' ? ultra : row.name) })
    assert.deepEqual(api.detectRequiredPluginsForPack(sample, sample.scope, [row]), [])
  }
})

test('auto-enable toggles only the backing key, installs by catalog, then proves all and only model registrations', async () => {
  const app = fixture(mixed, { dest: [...collisions, { ...google, status: 'disabled' }, advanced] })
  const result = await app.push()
  assert.equal(result.status, 'verified', result.message)
  assert.deepEqual(app.mutations(), [{ action: 'toggle', key: 'google', enable: true },
    { action: 'install', enable: true, catalog_name: 'claude-subscription-directsdk' }])
  assert.deepEqual(app.proofs(), [{ profile: 'worker', live_requirements: [
    { name: 'google', key: 'google', providers: [ultra, 'gemini'] }, { name: claude, key: claude, providers: [claude] }
  ] }])
  assert.deepEqual(result.enabledPlugins, ['google', claude])
  assert.ok(app.calls.findLastIndex(c => c.method === 'plugins.manage') < app.calls.findIndex(c => c.method === ping))
  assert.equal(app.calls.at(-1).method, apply)
  assert.equal(app.calls.at(-1).params.expected_mtime, 8)
  assert.ok(app.calls.every(c => c.dest === route))
})

test('remaps and plane skips determine proof; enabled model plugins still require registration and credentials', async () => {
  const incoming = pack({ model: model('openai-codex'), fallback_providers: [fallback(claude)] })
  const app = fixture(incoming, { effective: 'gemini', decision: { providerRemap: { 'openai-codex': 'gemini' }, skipPlanes: { fallback_providers: true } } })
  assert.deepEqual(app.warnings(), ['gemini'])
  assert.equal((await app.push()).status, 'verified')
  assert.deepEqual(app.mutations(), [])
  assert.deepEqual(app.proofs(), [{ profile: 'worker', live_requirements: [{ name: 'google', key: 'google', providers: ['gemini'] }] }])
  assert.equal(app.calls.at(-1).params.pack.model.provider, 'gemini')
  assert.deepEqual(fixture(mixed).warnings(), [ultra, 'gemini', 'nous', claude])
})

test('model-provider namespace is preserved on the target and unrelated namespaces never qualify', async () => {
  const row = { name: 'example', key: 'model_provider/example', status: 'active' }
  const app = fixture(pack({ model: model('example') }), { source: [row], dest: [{ ...row, status: 'disabled' }] })
  assert.equal((await app.push()).status, 'verified')
  assert.deepEqual(app.mutations(), [{ action: 'toggle', key: row.key, enable: true }])
  assert.deepEqual(app.proofs()[0].live_requirements, [{ name: row.name, key: row.key, providers: ['example'] }])
})

test('catalog names do not replace plugin identities; proof uses the destination model-providers key', async () => {
  const nested = { ...google, key: 'model-providers/google', status: 'disabled' }
  const namespaced = { ...subscription, key: `model-providers/${claude}` }
  const app = fixture(mixed, { source: [advanced, google, namespaced], dest: [advanced, nested, subscription],
    ping: p => ({ ...p, live_requirements: p.live_requirements.reverse().map(r => ({ ...r, providers: [...r.providers].reverse() })) }) })
  const result = await app.push()
  assert.equal(result.status, 'verified', result.message)
  assert.deepEqual(app.mutations(), [{ action: 'toggle', key: nested.key, enable: true }])
  assert.deepEqual(app.proofs()[0].live_requirements, [
    { name: 'google', key: nested.key, providers: [ultra, 'gemini'] }, { name: claude, key: claude, providers: [claude] }
  ])
  const install = fixture(pack({ model: model(claude) }), { source: [{ ...subscription, catalog_name: claude }], dest: [] })
  assert.equal((await install.push()).status, 'verified')
  assert.deepEqual(install.mutations(), [{ action: 'install', enable: true, catalog_name: 'claude-subscription-directsdk' }])
})

test('wrong or ambiguous destination identities block the whole activation plan before any mutation', async () => {
  for (const invalid of [[{ ...subscription, key: 'image_gen/' + claude, status: 'disabled' }],
    [{ ...subscription, key: 'dashboard_auth/' + claude }], [{ ...subscription, name: 'different' }],
    [{ name: 'another', key: subscription.catalog_name, status: 'disabled' }], [{ ...subscription, key: undefined }],
    [{ ...subscription, kind: 'image_gen' }], [subscription, subscription]]) {
    const app = fixture(mixed, { dest: [advanced, { ...google, status: 'disabled' }, ...invalid] })
    assert.equal((await app.push()).status, 'error')
    assert.deepEqual(app.mutations(), [])
    app.noApply()
  }
})

test('manual, disabled-source, skipped and unrelated routes do not request provider activation or proof', async () => {
  for (const app of [fixture(mixed, { auto: false }), fixture(googleOnly, { source: [] }),
    fixture(googleOnly, { source: [{ ...google, status: 'disabled' }] }), fixture(pack({ model: model('nous') })),
    fixture(pack({ model: model('openai-codex') })), fixture(googleOnly, { decision: { selected: false } }),
    fixture(googleOnly, { decision: { skipPlanes: { model: true } } })]) {
    assert.ok(['skipped', 'verified'].includes((await app.push()).status))
    assert.deepEqual(app.calls.filter(c => c.method !== apply), [])
  }
  const legacy = fixture(pack({ delegation: mixed.delegation }), { dest: [] })
  assert.equal((await legacy.push()).status, 'verified')
  assert.deepEqual(legacy.mutations(), [{ action: 'install', enable: true, catalog_name: advanced.name }])
  assert.deepEqual(legacy.proofs(), [])
})

test('denied inventory or activation is final, never retried through CLI', async () => {
  for (const list of [() => { throw Error('Permission denied') }, () => ({ ok: false, plugins: [] }),
    () => ({ partial: true, plugins: [] }), () => ({ profile: 'other', plugins: [] }), () => ({})]) {
    const app = fixture(googleOnly, { list })
    assert.equal((await app.push()).status, 'error')
    assert.deepEqual(app.mutations(), [])
    app.noApply()
  }
  for (const mutate of [() => ({ ok: false }), () => ({ ok: true, blocked: true }), () => ({ ok: true, enabled: 'false' }),
    () => ({ ok: true, restart_required: 'yes' }), () => { throw Error('Declined') }]) {
    const app = fixture(googleOnly, { dest: [], mutate })
    assert.equal((await app.push()).status, 'error')
    assert.equal(app.mutations().length, 1)
    assert.deepEqual(app.proofs(), [])
    app.noApply()
  }
})

test('missing, malformed or ambiguous registration evidence blocks both atomic and CLI writes', async () => {
  const bad = [() => { throw Error('Method not found') }, () => null, () => ({ ok: true }),
    p => ({ ...p, profile: 'gateway' }), p => ({ ...p, plugin: 'other' }), p => ({ ...p, ok: false }),
    p => ({ ...p, partial: true }), p => ({ ...p, restart_required: true }), p => ({ ...p, live_requirements: [] }),
    p => ({ ...p, live_requirements: [...p.live_requirements, ...p.live_requirements] }),
    ...[null, { enabled: false }, { enabled: 'true' }, { error: 'not registered' }, { error: undefined },
      { profile: 'other' }, { loaded: false }, { status: 'disabled' }, { restart_required: true }, { commands: 1 },
      { commands: '0' }, { key: 'image_gen/google' }, { name: 'different' }, { providers: [] },
      { providers: 'google-ai-ultra' }, { providers: ['google'] }, { providers: [ultra, ultra] }, { providers: [ultra, 'extra'] }]
      .map(delta => p => ({ ...p, live_requirements: [delta && { ...p.live_requirements[0], ...delta }] }))]
  for (const tier of ['A', 'B']) for (const ping of bad) {
    const app = fixture(googleOnly, { tier, ping })
    assert.equal((await app.push()).status, 'error')
    assert.equal(app.proofs().length, 1)
    app.noApply()
  }
})

test('successful activation without registration cannot authorize a write or leak a backend error', async () => {
  const app = fixture(googleOnly, { dest: [{ ...google, status: 'disabled' }], ping: () => { throw Error('diagnostic sentinel') } })
  const result = await app.push()
  assert.equal(result.status, 'error')
  assert.doesNotMatch(result.message, /diagnostic sentinel/)
  assert.deepEqual(app.mutations(), [{ action: 'toggle', key: 'google', enable: true }])
  assert.equal(app.calls.at(-1).method, ping)
  app.noApply()
})

test('one valid registration cannot stand in for a second plugin or another provider ID', async () => {
  for (const ping of [p => ({ ...p, live_requirements: p.live_requirements.slice(0, 1) }),
    p => ({ ...p, live_requirements: [p.live_requirements[0], p.live_requirements[0]] }),
    p => ({ ...p, live_requirements: [{ ...p.live_requirements[0], providers: [ultra] }, p.live_requirements[1]] })]) {
    const app = fixture(mixed, { dest: [advanced, google, subscription], ping })
    assert.equal((await app.push()).status, 'error')
    app.noApply()
  }
})
