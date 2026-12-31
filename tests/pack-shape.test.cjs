const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { buildSync } = require('esbuild')
const { loadTransport } = require('./desktop-harness.cjs')

const utils = { exports: {} }
const code = buildSync({ entryPoints: [path.resolve(__dirname, '../src-desktop/pack-utils.ts')],
  platform: 'node', bundle: true, write: false, format: 'cjs' }).outputFiles[0].text
require('node:vm').runInThisContext('(function(module){' + code + '\n})')(utils)
const { capturePackFromConfig, createBlankPack, normalizePack, parsePackText, serializePack, validatePack } = utils.exports

const fallback = { provider: 'openai-codex', model: 'backup' }
const before = { auxiliary: { vision: { timeout: 20 } }, fallback_providers: [fallback] }
const scope = { auxiliary: true, delegation: false, moa: false, model: false, providers: false, fallback_providers: true }
const decision = { selected: true, skipPlanes: {}, providerRemap: {} }
function pack(fields = {}, mode = 'replace') {
  return { version: 1, name: 'shape', scope: { ...scope }, merge_mode: { auxiliary: 'patch', fallback_providers: mode },
    auxiliary: { vision: { timeout: 45 } }, ...fields }
}

// Real storage and Tier B code; the SDK, mirrors, snapshots and CLI target live only in memory.
function fixture(stored, remote = false) {
  const config = structuredClone(before)
  const writes = [], files = new Map(), cache = new Map()
  if (stored && !remote) files.set('pack--shape.json', JSON.stringify(stored))
  const ctx = {
    storage: { get: (key, d) => cache.get(key) ?? d, set(key, value) { writes.push(key); cache.set(key, structuredClone(value)) } },
    files: { readText: async (_, key) => ({ ok: files.has(key), text: files.get(key) }),
      async writeText(_, key, value) { writes.push(key); files.set(key, value); return { ok: true } } }
  }
  let mtime = 1
  const route = { connectionId: 'lab', targetProfile: 'worker', mode: 'remote', profile: 'gateway' }
  const info = { target: { ...route, route, key: 'lab::worker', handle: '@worker', reachable: true },
    ok: true, tier: 'B', mtime, rawConfig: structuredClone(before), lockedSections: [], preflightIssues: [],
    advancedDelegationActive: true, availableProfilesOnMachine: [], catalogProviders: [] }
  const api = loadTransport({
    async request(method, params) {
      if (method.endsWith('.get_pack')) return { ok: true, profile: 'default', pack: remote ? stored : null }
      writes.push(method)
      return { ok: true, profile: 'default', pack: params.pack }
    },
    async requestProfile(_, method, params) {
      if (method === 'config.get') return params.key === 'mtime' ? { mtime } : { config: structuredClone(config) }
      writes.push(method)
      assert.equal(method, 'cli.exec')
      const [key, text] = params.argv.slice(-2)
      config[key] = JSON.parse(text)
      mtime++
      return { code: 0 }
    }
  })
  return { config, writes, save: value => api.saveStoredPack(ctx, value), load: () => api.loadStoredPack(ctx, 'shape'),
    preview: value => api.previewTargetChanges(info, value, decision),
    push: (value, choice = decision) => api.pushPackToTarget(ctx, info, value, choice) }
}

const bad = [{}, ...[null, fallback, '[]', false, [fallback, null]].map(fallback_providers => ({ fallback_providers }))]
for (const fmt of ['json', 'yaml']) {
  test(`${fmt}: import cannot turn a missing or malformed scoped replacement into a clear`, async () => {
    const app = fixture()
    for (const fields of bad) {
      const text = serializePack(pack(fields), fmt)
      await assert.rejects(async () => app.save(parsePackText(text)), /fallback/i)
      assert.deepEqual(app.writes, [])
    }
  })
}

test('normalization rejects invalid replacement intent, including default replace', () => {
  for (const fields of bad) {
    const raw = pack(fields)
    delete raw.merge_mode
    assert.throws(() => normalizePack(raw), /fallback_providers/)
  }
})

test('scope and mode errors are rejected before import, storage, preview, or writes', async () => {
  const app = fixture()
  for (const fields of [
    { scope: { ...scope, fallback_providers: 'false' } },
    { scope: { ...scope, auxiliary: 0 } },
    { merge_mode: { fallback_providers: 'merge' } },
    { merge_mode: 'patch' }
  ]) {
    const malformed = pack({ fallback_providers: [], ...fields })
    for (const format of ['json', 'yaml']) {
      assert.throws(() => parsePackText(serializePack(malformed, format)), /scope|merge_mode/)
    }
    await assert.rejects(app.save(malformed), /scope|merge_mode/)
    await assert.rejects(app.preview(malformed), /scope|merge_mode/)
    assert.equal((await app.push(malformed)).status, 'error')
  }
  assert.deepEqual(app.writes, [])
  assert.deepEqual(app.config, before)
})

test('plain YAML nulls and invalid documents are never imported as default presets or empty provider maps', () => {
  for (const invalid of ['[]', 'null', 'just text', '{}', 'name: invalid name', 'name: ok\nversion: 2']) {
    assert.throws(() => parsePackText(invalid), /name|version/)
  }
  const header = 'name: one\nscope:\n  providers: true\nmerge_mode:\n  providers: replace\n'
  for (const value of ['providers:', 'providers:\n  demo:']) {
    assert.throws(() => parsePackText(header + value), /providers/)
  }
  assert.deepEqual(parsePackText(header + 'providers: {}').providers, {})
})

test('YAML strings that PyYAML would convert to booleans or dates stay quoted', () => {
  const body = pack({ name: 'on', title: 'False', description: '2026-12-09',
    fallback_providers: [{ provider: 'yes', model: 'no' }] })
  const yaml = serializePack(body, 'yaml')
  for (const value of ['on', 'False', '2026-12-09', 'yes', 'no']) assert.ok(yaml.includes(JSON.stringify(value)))
  const reread = parsePackText(yaml)
  assert.equal(reread.name, body.name)
  assert.deepEqual(reread.fallback_providers, body.fallback_providers)
})

test('a sparse import or CLI preset never selects editor defaults for omitted sections', async () => {
  const raw = { name: 'shape', scope: { model: true }, model: { provider: 'custom:demo', default: 'one' } }
  for (const value of [parsePackText(JSON.stringify(raw)), await fixture(raw, true).load()]) {
    assert.deepEqual(Object.keys(value.scope).filter(key => value.scope[key]), ['model'])
    assert.deepEqual(value.model, raw.model)
  }
  assert.throws(() => parsePackText('name: empty'), /No selected section/)
})

test('raw save rejects before RPC or either mirror, and bad stored bodies cannot reopen as clears', async () => {
  for (const fields of bad) {
    const raw = pack(fields)
    for (const remote of [false, true]) {
      const app = fixture(raw, remote)
      await assert.rejects(app.save(raw), /fallback/i)
      await assert.rejects(app.load(), /fallback_providers/)
      assert.deepEqual(app.writes, [])
    }
  }
})

test('raw preview and push fail before any CLI change or snapshot, even with a valid auxiliary edit', async () => {
  for (const fields of bad) {
    const app = fixture()
    const raw = pack(fields)
    assert.ok(validatePack(raw).some(i => i.severity === 'error' && i.path.startsWith('fallback_providers')))
    await assert.rejects(app.preview(raw), /fallback/i)
    assert.equal((await app.push(raw)).status, 'error')
    assert.deepEqual(app.writes, [])
    assert.deepEqual(app.config, before)
  }
})

test('explicit [] survives import, save and reopen and really clears the CLI target', async () => {
  for (const fmt of ['json', 'yaml']) {
    const app = fixture()
    const parsed = parsePackText(serializePack(pack({ fallback_providers: [] }), fmt))
    await app.save(parsed)
    const loaded = await app.load()
    assert.deepEqual(loaded.fallback_providers, [])
    assert.ok((await app.preview(loaded)).some(row => row.path === 'fallback_providers'))
    const result = await app.push(loaded)
    assert.equal(result.status, 'verified', result.message)
    assert.deepEqual(app.config, { auxiliary: parsed.auxiliary, fallback_providers: [] })
  }
})

test('an omitted patch stays omitted; inactive or skipped fallbacks never clear the target', async () => {
  const patch = normalizePack(pack({}, 'patch'))
  assert.equal(Object.hasOwn(patch, 'fallback_providers'), false)
  // core.schema.normalize_merge_mode accepts case and surrounding whitespace.
  const emptyPatch = parsePackText(JSON.stringify(pack({ fallback_providers: [] }, ' PATCH ')))
  assert.equal(emptyPatch.merge_mode.fallback_providers, 'patch')
  assert.throws(() => normalizePack(pack({ fallback_providers: null }, 'patch')), /fallback_providers/)
  const inactive = normalizePack(pack({ scope: { ...scope, fallback_providers: false }, fallback_providers: fallback }))
  for (const [value, choice] of [[patch], [emptyPatch], [inactive], [pack(), { ...decision, skipPlanes: { fallback_providers: true } }]]) {
    const app = fixture()
    const result = await app.push(value, choice)
    assert.equal(result.status, 'verified', result.message)
    assert.deepEqual(app.config, { ...before, auxiliary: value.auxiliary })
  }
})

test('blank, sparse and captured defaults are valid; only a capture can supply an absent chain as []', () => {
  for (const value of [createBlankPack(), normalizePack({}), capturePackFromConfig({}, { name: 'shape' })]) {
    assert.deepEqual(validatePack(value), [])
    assert.equal(value.fallback_providers, undefined)
  }
  const capture = config => capturePackFromConfig(config, { name: 'shape', scope })
  assert.deepEqual(capture({}).fallback_providers, [])
  assert.deepEqual(capture(before).fallback_providers, [fallback])
  assert.throws(() => capture({ fallback_providers: fallback }), /fallback_providers/)
})

test('scope toggles can copy a live source but cannot invent or refill a selected payload', async () => {
  const { withFallbackScope } = utils.exports
  const off = normalizePack(pack({ scope: { ...scope, fallback_providers: false } }))
  assert.deepEqual(withFallbackScope(off, true, []).fallback_providers, [])
  assert.deepEqual(withFallbackScope(off, true, [fallback]).fallback_providers, [fallback])
  const clear = normalizePack(pack({ fallback_providers: [] }))
  assert.deepEqual(withFallbackScope(withFallbackScope(clear, false), true, [fallback]).fallback_providers, [])
  const app = fixture()
  for (const invalid of [withFallbackScope(off, true), withFallbackScope(pack(), true, [fallback])]) {
    await assert.rejects(app.save(invalid), /fallback_providers/)
  }
  assert.deepEqual(app.writes, [])
  const patch = withFallbackScope(normalizePack(pack({}, 'patch')), true, [fallback])
  await app.save(patch)
  assert.equal(Object.hasOwn(await app.load(), 'fallback_providers'), false)
})

test('scoped route collections cannot silently drop malformed rows or substitute defaults', async () => {
  const option = { name: 'one', description: 'One', ...fallback }
  const mm = model_map => ({ backends: { model_map } })
  const preset = { aggregator: fallback, reference_models: [fallback] }
  for (const [plane, value] of [
    ['providers', []], ['providers', { lab: null }], ['auxiliary', { vision: 'invalid' }],
    ['auxiliary', { vision: { fallback_chain: [fallback, false] } }],
    ['auxiliary', { stream_only_base_urls: ['https://example.test', false] }],
    ['delegation', { fallback_providers: fallback }], ['delegation', mm({ options: {} })],
    ['delegation', mm({ options: [option, null] })], ['delegation', mm({ presets: { one: { options: [] } } })],
    ['delegation', mm({ presets: [{ name: 'one', options: [{ ...option, fallback_providers: [null] }] }] })],
    ['delegation', { backends: { profile_routes: { profiles: [{ name: 'one' }, {}] } } }],
    ['moa', { presets: [preset] }], ['moa', { presets: { one: preset, two: null } }],
    ['moa', { presets: { one: { ...preset, reference_models: [fallback, null] } } }]
  ]) {
    const raw = pack({ scope: { ...scope, fallback_providers: false, [plane]: true }, [plane]: value })
    const app = fixture()
    assert.throws(() => parsePackText(JSON.stringify(raw)), new RegExp(plane))
    await assert.rejects(app.save(raw))
    assert.deepEqual(app.writes, [])
    raw.scope[plane] = false
    assert.doesNotThrow(() => normalizePack(raw))
  }
})
