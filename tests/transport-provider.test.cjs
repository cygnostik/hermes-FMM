const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./desktop-harness.cjs')

const codex = { provider: 'openai-codex', model: 'shared', base_url: 'https://chatgpt.com/backend-api/codex', api_mode: 'codex_responses' }
const google = { provider: 'google-ai-ultra', model: 'shared' }
const primary = ({ model, ...rest }) => ({ ...rest, default: model })
const choice = { selected: true, skipPlanes: {}, providerRemap: {} }
const scope = { model: false, delegation: false, auxiliary: false, fallback_providers: false, providers: false, moa: false }
function pack(planes) {
  return { version: 1, name: 'sample', auxiliary: {}, delegation: { backend: 'default' }, moa: { presets: {} },
    scope: { ...scope, ...Object.fromEntries(Object.keys(planes).map(key => [key, true])) },
    merge_mode: Object.fromEntries(Object.keys(scope).map(key => [key, 'patch'])), ...planes }
}

// Only the in-memory SDK can observe a write, a backup or a plugin activation.
function fixture(tier, before, changes, previewReply, configMeta = {}) {
  const config = structuredClone(before)
  const calls = []
  const storage = new Map()
  const ctx = { storage: { get: (key, fallback) => storage.get(key) ?? fallback, set: (k, v) => storage.set(k, v) } }
  const route = { connectionId: 'lab', targetProfile: 'worker', mode: 'remote', profile: 'gateway' }
  const target = { ...route, route, key: 'lab::worker', handle: '@worker', reachable: true }
  const info = { target, ok: true, tier, mtime: 1, rawConfig: structuredClone(before), lockedSections: [],
    preflightIssues: [], advancedDelegationActive: true, availableProfilesOnMachine: [], catalogProviders: [] }
  let mtime = 1
  const api = loadTransport({ async requestProfile(destination, method, params) {
    calls.push({ destination, method, params })
    assert.deepEqual(destination, route)
    if (method === 'config.get') return params.key === 'mtime' ? { mtime } : { config: structuredClone(config), ...configMeta }
    if (method === 'cli.exec') {
      const [path, text] = params.argv.slice(-2)
      const parts = path.split('.')
      const key = parts.pop()
      let value = text
      try { value = JSON.parse(text) } catch { /* unquoted string */ }
      parts.reduce((obj, k) => obj[k], config)[key] = value
      mtime++
      return { code: 0 }
    }
    if (method.endsWith('.preview_pack')) return previewReply?.(params) ?? { ok: true, mtime, diff: { total_changes: 0, added: [], changed: [], removed: [] } }
    if (method.endsWith('.apply_pack')) return { ok: true, verified: true }
    if (method === 'plugins.manage') return params.action === 'list' ? { plugins: [] } : { ok: true, enabled: true }
    throw Error('Method not found')
  } })
  const incoming = pack(changes)
  return { calls, config, info, incoming, storage,
    inspect: async () => Object.assign(info, await api.inspectTarget(target)),
    rollback: snapshot => api.rollbackSnapshot(snapshot, [target]),
    preview: (decision = choice) => api.previewTargetChanges(info, incoming, decision),
    apply: (decision = choice, opts) => api.pushPackToTarget(ctx, info, incoming, decision, opts),
    assertNoWrites() {
      assert.equal(storage.size, 0)
      assert.deepEqual(calls.filter(c => c.method.endsWith('.apply_pack') || c.method === 'cli.exec' ||
        (c.method === 'plugins.manage' && c.params.action !== 'list')), [])
    } }
}

test('Tier B previews and writes the same clean pair in each patchable section, without losing operational fields', async () => {
  const old = { ...codex, service_tier: 'fast', daybreak: true, extra_body: { old: true } }
  const app = fixture('B', { model: primary(old), auxiliary: { vision: { ...old, timeout: 77 } },
    delegation: { ...old, backend: 'default', max_iterations: 27 } },
  { model: primary(google), auxiliary: { vision: google }, delegation: { ...google, backend: 'default' } })
  const before = structuredClone(app.incoming)
  const preview = await app.preview()
  assert.ok(preview.some(row => row.plane === 'model' && row.after.provider === google.provider))
  const result = await app.apply()
  assert.equal(result.status, 'verified', result.message)
  for (const row of [app.config.model, app.config.auxiliary.vision, app.config.delegation]) {
    assert.equal(row.provider, google.provider)
    assert.equal(row.default ?? row.model, google.model)
    for (const key of ['base_url', 'api_mode', 'service_tier', 'daybreak', 'extra_body']) assert.ok(!row[key], key)
  }
  assert.equal(app.config.auxiliary.vision.timeout, 77)
  assert.equal(app.config.delegation.max_iterations, 27)
  assert.deepEqual(app.incoming, before)
})

const routePlanes = {
  model: row => ({ model: primary(row) }),
  auxiliary: row => ({ auxiliary: { vision: row } }),
  fallback_providers: row => ({ fallback_providers: [row] })
}

for (const [plane, wrap] of Object.entries(routePlanes)) {
  for (const empty of [{ api_key: '' }, { headers: {} }]) {
    test(`Tier B omits inert ${Object.keys(empty)[0]} on ${plane} changes and rollback`, async () => {
      for (const next of [google, { ...codex, model: 'other' }]) {
        const before = { auxiliary: {}, ...wrap({ ...codex, ...empty }) }
        const app = fixture('B', before, wrap(next))
        const info = await app.inspect()
        assert.equal(info.tier, 'B')
        assert.ok((await app.preview()).length)
        const result = await app.apply()
        assert.equal(result.status, 'verified', result.message)
        const writes = () => app.calls.filter(c => c.method === 'cli.exec')
        assert.equal(writes().length, 1)
        assert.equal(writes()[0].params.argv.at(-2), plane)
        const row = app.config.model ?? app.config.auxiliary.vision ?? app.config.fallback_providers.at(-1)
        assert.equal(row.provider, next.provider)
        assert.equal(row.default ?? row.model, next.model)
        const snapshot = [...app.storage.values()].find(x => x?.tier_b_changes)
        assert.equal((await app.rollback(snapshot)).ok, true)
        assert.deepEqual(app.config, { auxiliary: {}, ...wrap(codex) })
        assert.doesNotMatch(JSON.stringify([writes(), snapshot]), /api_key|headers/)
        assert.deepEqual(info.rawConfig, before)
      }
    })
  }
}

test('Tier B confirms empty defaults against the full target, including indirect endpoint redirects', async () => {
  const indirect = { provider: 'custom:demo', default: 'm' }
  for (const binding of [{ api_key: '***' }, { api_key: '[redacted]' }, { api_key: 'fixture-private' },
    { headers: { Authorization: '[redacted]' } }]) {
    const cases = Object.values(routePlanes).map(wrap => [wrap({ ...codex, ...binding }), wrap(google)])
    cases.push([{ model: { ...indirect, ...binding }, providers: { demo: { api: 'https://old.invalid/v1' } } },
      { providers: { demo: { url: 'https://new.invalid/v1' } } }])
    for (const [source, change] of cases) {
      const before = { auxiliary: {}, ...source }
      const app = fixture('B', before, change)
      await app.inspect() // The inspection scrubs both masks and literal keys to ''.
      await assert.rejects(app.preview(), /credential|redacted/i)
      assert.equal((await app.apply()).status, 'error')
      app.assertNoWrites()
      assert.deepEqual(app.config, before)
      assert.doesNotMatch(JSON.stringify([app.info, app.calls]), /fixture-private/)
    }
  }
})

test('Tier B refuses a partial inspection and push even with complete-looking unbound routes', async () => {
  const before = { auxiliary: { vision: codex } }
  const app = fixture('B', before, { auxiliary: { vision: google } }, undefined, { partial: true })
  const inspection = await app.inspect()
  assert.equal(inspection.ok, false)
  assert.match(inspection.error, /complete target config/)
  await assert.rejects(app.preview(), /Invalid target route or revision/)
  const direct = fixture('B', before, { auxiliary: { vision: google } }, undefined, { partial: true })
  assert.equal((await direct.apply()).status, 'error')
  app.assertNoWrites()
  direct.assertNoWrites()
})

test('Tier B never treats an explicitly projected config or other empty shapes as proven defaults', async () => {
  for (const [extra, meta] of [[{ api_key: '' }, { redacted: true }], [{ headers: {} }, { partial: true }],
    [{ api_key: ' ' }], [{ api_key: null }], [{ headers: [] }], [{ headers: { Authorization: '' } }],
    [{ extra_headers: {} }], [{ nested: { api_key: '' } }], [{ api_key: '', key_env: 'PRIVATE_KEY' }]]) {
    const app = fixture('B', { model: { ...primary(codex), ...extra } }, { model: primary(google) }, undefined, meta)
    await assert.rejects(app.preview())
    assert.equal((await app.apply()).status, 'error')
    app.assertNoWrites()
  }
})

test('an incomplete full read cannot prove a blank on a route using a redirected stub', async () => {
  const providers = { demo: { api: 'https://old.invalid/v1' } }
  const app = fixture('B', { model: { provider: 'custom:demo', default: 'm', api_key: '' }, providers },
    { providers: { demo: { url: 'https://new.invalid/v1' } } }, undefined, { config: { providers } })
  await assert.rejects(app.preview())
  assert.notEqual((await app.apply()).status, 'verified')
  app.assertNoWrites()
})

test('Tier B can change an unbound endpoint but cannot roll back over a later binding', async () => {
  const route = { provider: 'custom:lab', default: 'm', base_url: 'https://old.invalid/v1' }
  const next = { ...route, base_url: 'https://new.invalid/v1' }
  const app = fixture('B', { model: { ...route, api_key: '', headers: {} } }, { model: next })
  assert.ok((await app.preview()).length)
  assert.equal((await app.apply()).status, 'verified')
  assert.deepEqual(app.config.model, next)
  const snapshot = [...app.storage.values()].find(x => x?.tier_b_changes)
  app.config.model.api_key = 'fixture-private'
  assert.equal((await app.rollback(snapshot)).ok, false)
  assert.deepEqual(app.config.model, { ...next, api_key: 'fixture-private' })
  assert.equal(app.calls.filter(c => c.method === 'cli.exec').length, 1)
})

test('empty incoming fields cannot clear local keys or headers or redirect them on the same provider', async () => {
  const model = { provider: 'custom:lab', default: 'm', base_url: 'https://lab.invalid', api_key: 'fixture-private',
    headers: { Authorization: 'fixture-private' } }
  for (const base_url of [model.base_url, 'https://other.invalid']) {
    const app = fixture('B', { model }, { model: { provider: model.provider, default: 'next', base_url, api_key: '', headers: {} } })
    if (base_url === model.base_url) {
      assert.ok((await app.preview()).length)
      assert.equal((await app.apply()).status, 'verified')
      assert.deepEqual(app.config.model, { ...model, default: 'next' })
      assert.doesNotMatch(JSON.stringify([app.calls, ...app.storage.values()]), /fixture-private|api_key|headers/)
    } else {
      await assert.rejects(app.preview())
      assert.equal((await app.apply()).status, 'error')
      app.assertNoWrites()
    }
  }
})

test('Tier B same-provider sparse edits preserve intentional overrides and leave local auth out of writes and backups', async () => {
  const model = { provider: 'custom:lab', default: 'previous', api_key: 'fixture-private',
    base_url: 'https://lab.invalid/v1', api_mode: 'codex_responses' }
  const app = fixture('B', { model }, { model: { provider: model.provider, default: 'next' } })
  const preview = await app.preview()
  assert.equal(preview[0].after.base_url, model.base_url)
  const result = await app.apply()
  assert.equal(result.status, 'verified', result.message)
  assert.deepEqual(app.config.model, { ...model, default: 'next' })
  assert.doesNotMatch(JSON.stringify([preview, app.calls, ...app.storage.values()]), /fixture-private/)
})

test('incomplete and mixed legacy routes never reach either preview or apply, including nested and aliased routes', async () => {
  const mixed = { ...google, base_url: codex.base_url }
  const incomplete = { model: 'missing-provider' }
  const bad = [ { model: { default: 'missing-provider' } }, { model: { provider: google.provider } },
    { model: { ...primary(google), api_mode: codex.api_mode } }, { model: { ...primary(google), endpointUrl: codex.base_url } },
    { auxiliary: { vision: { ...google, fallback_chain: [incomplete] } } },
    { fallback_providers: [mixed] }, { delegation: { backend: 'default', fallback_providers: ['bad'] } },
    { delegation: { backend: 'default', backends: { model_map: { options: [], presets: [{ name: 'p', options: [{ name: 'worker', ...mixed }] }] } } } },
    { moa: { presets: { one: { enabled: true, reference_models: [google], aggregator: mixed } } } },
    { providers: { [google.provider]: { base_url: codex.base_url } } } ]
  for (const tier of ['A', 'B']) for (const planes of bad) {
    const app = fixture(tier, { model: primary(codex) }, planes)
    await assert.rejects(app.preview(), /model|provider|endpoint|route|fallback/i, JSON.stringify(planes))
    assert.equal((await app.apply()).status, 'error')
    app.assertNoWrites()
    assert.equal(app.calls.length, 0)
  }
})

test('Tier B rejects unsafe switches before plugin changes, backups or CLI, even with a scrubbed inspection', async () => {
  const opts = { autoEnablePlugins: true, sourcePlugins: [{ name: google.provider }] }
  for (const extra of [{ apiKey: 'fixture-private' }, { key_env: 'OLD_KEY' }, { transport: { opaque: 'fixture-private' } },
    { extra_headers: { Cookie: 'fixture-private' } }, { extra_body: { proxy_auth: 'fixture-private' } }]) {
    const app = fixture('B', { model: { ...primary(codex), ...extra } }, { model: primary(google) })
    await assert.rejects(app.preview(), /credentials|provider|route/i)
    app.info.rawConfig.model = primary(codex)
    const result = await app.apply(choice, opts)
    assert.notEqual(result.status, 'verified')
    app.assertNoWrites()
    assert.doesNotMatch(JSON.stringify([app.calls, result]), /fixture-private/)
  }
})

test('old proxy reuse and indirect credential redirects through provider stubs fail closed', async () => {
  const base_url = 'https://proxy.invalid/v1'
  for (const app of [
    fixture('B', { model: { ...primary(codex), base_url } }, { model: { ...primary(google), base_url: 'https://PROXY.invalid:443/v1/' } }),
    fixture('B', { providers: { lab: { base_url } }, model: { provider: 'custom:lab', default: 'shared', api_key: 'fixture-private' } },
      { providers: { lab: { base_url: 'https://new.invalid' } } })
  ]) {
    await assert.rejects(app.preview(), /provider|credentials|endpoint/i)
    assert.equal((await app.apply()).status, 'error')
    app.assertNoWrites()
  }
})

test('native provider URLs are valid only on stubs, and are resolved before any indirect redirect', async () => {
  const api = 'https://lab.invalid/v1'
  const stub = { api, transport: 'chat_completions', models: ['one'] }
  const route = { provider: 'custom:lab', default: 'one' }
  const clean = fixture('B', { providers: { lab: stub } }, { providers: { lab: { url: 'https://new.invalid/v1' } } })
  assert.ok((await clean.preview()).length)
  assert.equal((await clean.apply()).status, 'verified')
  // Same provider: a URL-only patch replaces the old alias, not its independent transport.
  assert.deepEqual(clean.config.providers.lab, { url: 'https://new.invalid/v1', transport: 'chat_completions', models: ['one'] })
  const keyed = { ...stub, key_env: 'LAB_KEY' }
  const same = fixture('B', { providers: { lab: keyed } }, { providers: { lab: { base_url: api, models: ['two'] } } })
  assert.equal((await same.apply()).status, 'verified')
  assert.deepEqual(same.config.providers.lab, { ...keyed, models: ['two'] })
  assert.doesNotMatch(JSON.stringify([...same.storage.values(), ...same.calls]), /LAB_KEY/)
  for (const [before, change] of [
    [{ providers: { lab: keyed }, model: route }, { model: { ...route, base_url: 'https://other.invalid' } }],
    [{ providers: { lab: keyed }, model: route }, { model: { ...route, api_mode: 'anthropic_messages' } }],
    [{ providers: { 'custom:Lab': stub }, model: { ...route, key_env: 'LOCAL' } }, { providers: { 'custom:Lab': { transport: 'anthropic_messages' } } }],
    [{ providers: { [google.provider]: { api: codex.base_url } }, model: primary(codex) }, { model: primary(google) }],
    [{ model: primary(codex) }, { model: { ...primary(google), api } }]
  ]) {
    const app = fixture('B', before, change)
    await assert.rejects(app.preview(), /provider|endpoint|credentials/i)
    assert.equal((await app.apply()).status, 'error')
    app.assertNoWrites()
  }
})

test('legacy Tier A cannot claim a verified switch, including per-agent remaps, but same-provider edits still work', async () => {
  const app = fixture('A', { model: primary(codex) }, { model: primary(codex) })
  const remap = { ...choice, providerRemap: { [codex.provider]: google.provider } }
  await assert.rejects(app.preview(remap), /provider|guard|update/i)
  const result = await app.apply(remap, { autoEnablePlugins: true, sourcePlugins: [{ name: google.provider }] })
  assert.equal(result.status, 'error')
  app.assertNoWrites()
  app.incoming.model.default = 'next'
  assert.equal((await app.apply()).status, 'verified')
})

test('Tier A negotiates with the real offline Python preview and respects hidden target credentials', async () => {
  // No Hermes imports, real config, bytecode, storage, or apply calls in Python.
  const { execFileSync } = require('node:child_process')
  const preview = `
import json, sys
from types import SimpleNamespace
from core import writer
params, before = json.loads(sys.argv[1])
backend = SimpleNamespace(version=lambda _: (1000000000,), locked=lambda *_: False)
writer._hermes_config = SimpleNamespace(is_managed=lambda: False, get_config_path=lambda: 'unused',
    get_config_backend=lambda: backend, read_user_config_raw=lambda _: before)
print(json.dumps(writer.preview_pack_application(params['pack'], scope=params['scope'])))
`
  for (const [before, changes] of [
    [{ model: primary(codex) }, { model: primary(google) }],
    [{ auxiliary: { vision: codex } }, { auxiliary: { vision: google } }],
    [{ delegation: { ...codex, backend: 'default' } }, { delegation: { ...google, backend: 'default' } }]
  ]) for (const hidden of [false, true]) {
    const raw = structuredClone(before)
    const slot = raw.model ?? raw.auxiliary?.vision ?? raw.delegation
    if (hidden) slot.api_key = 'fixture-private'
    const app = fixture('A', before, changes, params => JSON.parse(execFileSync('python3',
      ['-E', '-B', '-S', '-', JSON.stringify([params, raw])], { input: preview, cwd: require('node:path').join(__dirname, '..') })))
    if (hidden) {
      await assert.rejects(app.preview(), /credential/i)
      app.assertNoWrites()
    } else assert.ok((await app.preview()).length > 0)
  }
})

test('Tier A checks both the target writer and the actual post-image before a direct push', async () => {
  const guard = { ok: false, valid: false, code: 'routing_credential_conflict',
    issues: [{ severity: 'error', path: 'model.provider', code: 'invalid_route_binding' }] }
  const valid = { ok: true, mtime: 1, diff: { total_changes: 1, added: [], removed: [],
    changed: [{ section: 'model', path: 'model', before: primary(codex), after: primary(google) }] },
  preview_after: { model: primary(google) } }
  for (const response of [{ ok: false, code: 'routing_credential_conflict' }, { ...valid, mtime: 2 },
    { ...valid, preview_after: {} }, { ...valid, preview_after: { model: { ...primary(google), api_mode: codex.api_mode } } }, valid]) {
    const app = fixture('A', { model: primary(codex) }, { model: primary(google) },
      params => params.pack.name === 'sample' ? response : guard)
    const result = await app.apply()
    if (response !== valid) {
      assert.notEqual(result.status, 'verified')
      app.assertNoWrites()
    } else {
      assert.equal(result.status, 'verified', result.message)
      const { params } = app.calls.at(-1)
      assert.deepEqual(params.pack.model, primary(google))
      assert.equal(params.expected_mtime, 1)
      assert.deepEqual(params.pack, app.calls.at(-2).params.pack)
      assert.equal((await app.preview()).length, 1)
    }
    assert.ok(app.calls.every(c => c.params.profile === 'worker'))
  }
})

test('Tier B never writes machine-specific binding aliases from a reopened pack', async () => {
  for (const key of ['key_env', 'api_key_env', 'token_env']) {
    const app = fixture('B', { model: primary(google) }, { model: { ...primary(google), default: 'next', [key]: 'DESKTOP_ONLY' } })
    await assert.rejects(app.preview(), /credential|redacted/i)
    assert.equal((await app.apply()).status, 'error')
    app.assertNoWrites()
  }
})

test('reopened desktop bindings do not cross profiles via Tier A preview or apply', async () => {
  const app = fixture('A', { model: primary(google) }, { model: { ...primary(google), default: 'next',
    key_env: 'DESKTOP_KEY', api_key_env: 'DESKTOP_ALIAS', api_key: '${LOCAL_API_KEY}',
    extra_headers: { 'X-Auth': '${DESKTOP_AUTH}', 'X-Project': '${DESKTOP_PROJECT}', 'X-Client': 'portable' },
    extra_body: { key_env: '***', secretKey: '${DESKTOP_SECRET}', token_env: 'DESKTOP_TOKEN' } } })
  await app.preview()
  assert.equal((await app.apply()).status, 'verified')
  assert.equal(app.calls.length, 2)
  for (const { params } of app.calls) {
    assert.doesNotMatch(JSON.stringify(params.pack), /DESKTOP_|LOCAL_API_KEY|key_env|\*\*\*/)
    assert.deepEqual(params.pack.model.extra_headers, { 'X-Client': 'portable' })
  }
  assert.equal(app.incoming.model.key_env, 'DESKTOP_KEY')
})

test('skipped invalid planes stay out of the effective RPC and mismatched target routes fail closed', async () => {
  const app = fixture('A', { auxiliary: { vision: google } }, { auxiliary: { vision: { ...google, model: 'new' } }, model: { default: 'broken' } })
  const skip = { ...choice, skipPlanes: { model: true } }
  await app.preview(skip)
  assert.equal((await app.apply(skip)).status, 'verified')
  for (const { params } of app.calls) {
    assert.equal(params.scope.model, false)
    assert.equal(params.pack.scope.model, false)
    assert.equal(params.pack.model, undefined)
  }
  app.info.target.targetProfile = 'other'
  app.calls.length = 0
  await assert.rejects(app.preview(skip), /target|profile|route/i)
  assert.equal((await app.apply(skip)).status, 'error')
  assert.deepEqual(app.calls, [])
})
