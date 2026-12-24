const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { buildSync } = require('esbuild')
const { loadTransport } = require('./desktop-harness.cjs')

const root = path.resolve(__dirname, '..')
const safety = { exports: {} }
const code = buildSync({ entryPoints: [path.join(root, 'src-desktop/route-safety.ts')],
  platform: 'node', bundle: true, write: false, format: 'cjs', external: ['@hermes/plugin-sdk'] }).outputFiles[0].text
require('node:vm').runInThisContext('(function(module, require){' + code + '\n})')(safety, () => ({}))
const { mergeFallbacks, checkDestinations } = safety.exports
const old = { provider: 'openai-codex', model: 'gemini-helium' }
const google = { provider: 'google-ai-ultra', model: old.model }
const url = 'https://provider.example/v1'
const stub = { api: url, transport: 'chat_completions', models: ['m'], discover_models: false }
const choice = { selected: true, skipPlanes: {}, providerRemap: {} }
const scope = { model: false, auxiliary: false, providers: false, fallback_providers: false, delegation: false, moa: false }

// Exercise both Python writer entry points, including the negative route-guard probe.
// The only backend is the isolated fixture used by test_atomic_writer.py.
const python = `
import json, sys, tempfile
from pathlib import Path
from core import writer
from tests.test_atomic_writer import FakeHermesConfigModule
method, params, before = json.load(sys.stdin)
with tempfile.TemporaryDirectory() as tmp:
    cfg = writer._hermes_config = FakeHermesConfigModule(Path(tmp))
    cfg._persist(cfg.config_path, before)
    cfg.backend.override_version = (1000000000,)
    opts = dict(scope=params['scope'], merge_mode=params.get('merge_mode'))
    if method.endswith('.preview_pack'):
        result = writer.preview_pack_application(params['pack'], **opts)
    else:
        result = writer.apply_pack_atomic(params['pack'], expected_mtime=params['expected_mtime'],
                                          base_dir=Path(tmp) / 'data', **opts)
    print(json.dumps([result, cfg.read_user_config_raw()]))
`
function target(tier, before, changes, mode = 'patch', inspected = before) {
  const route = { connectionId: 'lab', targetProfile: 'worker', mode: 'remote', profile: 'gateway' }
  const info = { target: { ...route, route, key: 'lab::worker', handle: '@worker', reachable: true },
    ok: true, tier, mtime: 1, rawConfig: structuredClone(inspected), lockedSections: [], preflightIssues: [],
    advancedDelegationActive: true, availableProfilesOnMachine: [], catalogProviders: [] }
  const pack = { version: 1, name: 'interop', auxiliary: {}, delegation: { backend: 'default' }, moa: { presets: {} },
    scope: { ...scope, ...Object.fromEntries(Object.keys(changes).map(k => [k, true])) },
    merge_mode: Object.fromEntries(Object.keys(scope).map(k => [k, mode])), ...changes }
  const storage = new Map(), writes = []
  const state = { config: structuredClone(before), mtime: 1, storage, writes }
  const api = loadTransport({ async requestProfile(_, method, params) {
    if (method === 'config.get') return params.key === 'mtime' ? { mtime: state.mtime } : { config: structuredClone(state.config) }
    if (method === 'cli.exec') {
      writes.push(params.argv)
      const [key, text] = params.argv.slice(-2)
      state.config[key] = JSON.parse(text)
      state.mtime++
      return { code: 0 }
    }
    assert.match(method, /\.(preview|apply)_pack$/)
    if (method.endsWith('.apply_pack')) writes.push(params.pack)
    const [result, after] = JSON.parse(execFileSync('python3', ['-E', '-B', '-S', '-c', python],
      { input: JSON.stringify([method, params, state.config]), cwd: root }))
    state.config = after
    return result
  } })
  return { state, preview: () => api.previewTargetChanges(info, pack, choice),
    apply: () => api.pushPackToTarget({ storage: {
      get: (k, fallback) => storage.get(k) ?? fallback, set: (k, value) => storage.set(k, value)
    } }, info, pack, choice) }
}

async function verified(app) {
  assert.ok((await app.preview()).length)
  const result = await app.apply()
  assert.equal(result.status, 'verified', result.message)
  assert.equal(app.state.writes.length, 1)
  assert.doesNotMatch(JSON.stringify([app.state.writes, ...app.state.storage.values()]), /local-fixture/)
  return app.state.config
}

test('Tier A accepts actual writer defaults on Codex to Google and keeps the named provider binding', async () => {
  const demo = { ...stub, key_env: 'DEMO_KEY', name: 'Demo', default_model: 'm' }
  const model = { provider: google.provider, default: google.model, base_url: 'https://generativelanguage.googleapis.com/v1beta', api_mode: '' }
  const before = { model: { provider: old.provider, default: old.model, base_url: 'https://chatgpt.com/backend-api/codex',
    api_mode: 'codex_responses', api_key: '', headers: {} }, providers: { demo } }
  const after = await verified(target('A', before, { model, providers: { demo: { api: url, models: ['m'], discover_models: false } } }))
  assert.deepEqual(after, { model: { ...model, api_key: '', headers: {} }, providers: { demo } })
})

test('explicit empty defaults are unbound, not masks or hidden bindings', async () => {
  const changes = { auxiliary: { vision: { ...google, api_key: '' } } }
  const before = { auxiliary: { vision: { ...old, api_key: '', headers: {} } } }
  const pack = { ...changes, scope: { ...scope, auxiliary: true } }
  assert.equal(checkDestinations(before, changes, 'B', pack), true)
  for (const binding of [{ api_key: '***' }, { api_key: '[redacted]' }, { headers: { Authorization: '' } }]) {
    const projected = { auxiliary: { vision: { ...google, ...binding } } }
    assert.throws(() => checkDestinations(before, changes, 'A', pack, projected), /clean model/)
    assert.throws(() => checkDestinations(before, projected, 'B', pack), /credentials/)
  }
  for (const tier of ['A', 'B']) {
    const after = await verified(target(tier, { auxiliary: { vision: old } }, changes))
    assert.equal(after.auxiliary.vision.provider, google.provider)
  }
})

test('partial-scope stub redirects cannot move hidden, masked, or redacted credentials on either tier', async () => {
  const inspected = { model: { provider: 'custom:demo', default: 'm', api_key: '' }, providers: { demo: stub } }
  for (const tier of ['A', 'B']) for (const api_key of ['***', '[redacted]', 'local-fixture']) {
    const raw = { ...inspected, model: { ...inspected.model, api_key } }
    const app = target(tier, raw, { providers: { demo: { url: 'https://new.example/v1' } } }, 'patch', inspected)
    const result = await app.apply()
    assert.equal(result.status, 'error')
    assert.match(result.message, /credential|redacted/i)
    assert.doesNotMatch(JSON.stringify(result), /local-fixture/)
    assert.deepEqual(app.state.config, raw)
    assert.deepEqual(app.state.writes, [])
    assert.equal(app.state.storage.size, 0)
  }
})

test('fallback helper upserts exact routes in place and never moves or duplicates a local key', () => {
  const keyed = { ...old, base_url: url + '/', api_key: 'local-fixture' }
  const updated = { ...old, base_url: url, api_key: '' }
  const before = [keyed, old], incoming = [updated, google]
  const initial = structuredClone([before, incoming])
  const restored = { ...keyed, base_url: url }
  assert.deepEqual(mergeFallbacks(before, incoming, 'patch'), [restored, old, google])
  assert.deepEqual(mergeFallbacks(before, incoming, 'replace'), [restored, google])
  assert.deepEqual([before, incoming], initial)
  assert.throws(() => mergeFallbacks([keyed, keyed], [updated], 'patch'))
  assert.throws(() => mergeFallbacks(before, [updated, updated], 'patch'))
  assert.throws(() => mergeFallbacks(before, [google, updated], 'replace'))
  assert.throws(() => mergeFallbacks(before, [{ ...updated, api_mode: 'responses' }], 'patch'))
})

for (const tier of ['A', 'B']) {
  test(`Tier ${tier} fallback patches append a same-ID different provider; replace is authoritative`, async () => {
    for (const mode of ['patch', 'replace']) {
      const app = target(tier, { fallback_providers: [old] }, { fallback_providers: [google] }, mode)
      assert.deepEqual((await verified(app)).fallback_providers, mode === 'patch' ? [old, google] : [google])
    }
  })
  test(`Tier ${tier} URL alias patch retains omitted transport and catalog fields`, async () => {
    const app = target(tier, { providers: { demo: stub } }, { providers: { demo: { url: 'https://new.example/v1' } } })
    const { api, ...rest } = stub
    assert.deepEqual((await verified(app)).providers.demo, { ...rest, url: 'https://new.example/v1' })
  })
}

test('guarded patch keeps a hidden fallback in place; Tier B refuses to put it in a list assignment', async () => {
  const raw = { fallback_providers: [{ ...old, api_key: 'local-fixture' }] }
  const inspected = { fallback_providers: [{ ...old, api_key: '' }] }
  const change = { fallback_providers: [google] }
  const after = await verified(target('A', raw, change, 'patch', inspected))
  assert.deepEqual(after.fallback_providers, [...raw.fallback_providers, google])
  const app = target('B', raw, change, 'patch', inspected)
  assert.notEqual((await app.apply()).status, 'verified')
  assert.deepEqual(app.state.writes, [])
  assert.equal(app.state.storage.size, 0)
})
