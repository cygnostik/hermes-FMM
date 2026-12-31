const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./desktop-harness.cjs')
const { buildSync } = require('esbuild')
const utils = { exports: {} }
const code = buildSync({ entryPoints: [require.resolve('../src-desktop/pack-utils.ts')],
  platform: 'node', bundle: true, write: false, format: 'cjs' }).outputFiles[0].text
require('node:vm').runInThisContext('(function(module){' + code + '\n})')(utils)
const { capturePackFromConfig, collectPackProviders } = utils.exports
const route = { connectionId: 'desk', mode: 'local', profile: 'default', targetProfile: 'default' }
const target = { ...route, key: 'desk::default', route, reachable: true, handle: 'default-this-device' }
const model = { provider: 'custom:desk', default: 'Qwen' }
const saved = { model, auxiliary: { vision: { provider: 'custom:desk', model: 'vision' } } }
const builtIn = { presets: { default: { enabled: true, reference_models: [
  { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' }],
  aggregator: { provider: 'openrouter', model: 'anthropic/claude-opus-4.8' } } } }
function app(full, inspect, ping = false) {
  const calls = []
  const api = loadTransport({ async requestProfile(dest, method, params) {
    calls.push([method, params]); assert.deepEqual(dest, route)
    if (method === 'config.get' && params.key === 'full') return { config: full }
    if (method === 'config.get' && params.key === 'mtime') return { mtime: 7 }
    if (method === 'config.get' && params.key === 'provider' && full.model) return { provider: model.provider }
    if (method.endsWith('.ping') && ping) return { ok: true, profile: 'default' }
    if (method.endsWith('.inspect_profile') && inspect) return inspect
    if (method === 'cli.exec') {
      const merged = { ...saved, moa: builtIn, providers: {}, fallback_providers: [], delegation: {} }
      return { code: 0, output: JSON.stringify(merged[params.argv[4]]) }
    }
    if (method === 'model.options') return { providers: [{ slug: 'custom:desk', configured: true }] }
    if (method.endsWith('.preview_pack') && params.pack.name === 'route-guard-check') return {
      ok: false, code: 'routing_credential_conflict',
      issues: [{ severity: 'error', code: 'invalid_route_binding', path: 'model.provider' }] }
    if (method.endsWith('.preview_pack')) return { ok: true, mtime: 7, preview_after: {
      ...params.pack, ...(params.pack.moa ? { moa: { ...params.pack.moa,
        ...utils.exports.buildFlattenedMoaFields(params.pack.moa) } } : {}) },
      diff: { added: [], changed: [], removed: [], total_changes: 0 } }
    throw Error('Method not found')
  } })
  return { calls, api, read: quick => api.inspectTarget(target, { foreground: true, quick }) }
}
const report = { ok: true, profile: 'default', mtime: 7, ...saved, routing_layer: 'user' }
const capture = info => capturePackFromConfig(info.rawConfig, { name: 'source' })

test('a standalone model-only source does not acquire CLI defaults', async () => {
  const f = app({ model })
  const info = await f.read(true)
  assert.equal(info.ok, true, info.error)
  assert.equal(capture(info).scope.moa, false)
  assert.deepEqual(capture(info).moa.presets, {})
  assert.equal(info.rawConfig.model.provider, model.provider)
  assert.equal(f.calls.some(([m]) => m === 'cli.exec'), false)
})

test('a projected gateway can still inspect and preview via the owner if ping is unavailable', async () => {
  const f = app({ display: {}, voice: {} }, report)
  const info = await f.read(false)
  assert.equal(info.ok, true, info.error)
  assert.equal(info.tier, 'A')
  const pack = capture(info)
  assert.equal(pack.scope.moa, false)
  assert.deepEqual(collectPackProviders(pack), ['custom:desk'])
  assert.deepEqual(await f.api.previewTargetChanges(info, pack, { selected: true, skipPlanes: {} }), [])
  assert.equal(f.calls.at(-1)[0], 'plugin.fleet-model-matrix.preview_pack')
  assert.equal(f.calls.some(([m]) => m === 'cli.exec'), false)
})

test('a presentation view alone cannot load merged CLI defaults as saved settings', async () => {
  for (const quick of [false, true]) {
    const f = app({ display: {}, voice: {} })
    const info = await f.read(quick)
    assert.equal(info.ok, false)
    assert.match(info.error, /Fleet Model Matrix/)
    assert.deepEqual(info.rawConfig, {})
    assert.equal(f.calls.some(([m]) => m === 'cli.exec'), false)
  }
})

test('an older inspector cannot inject inherited routes into a source', async () => {
  const old = { ...report, routing_layer: undefined, moa: builtIn }
  const f = app({ display: {}, voice: {} }, old, true)
  const info = await f.read(true)
  assert.equal(info.ok, false)
  assert.match(info.error, /update/i)
})

test('an explicitly saved provider survives capture and comparison even when unavailable on the destination', async () => {
  const f = app({ display: {} }, { ...report, moa: builtIn }, true)
  const info = await f.read(false)
  const pack = capture(info)
  assert.equal(pack.scope.moa, true)
  const issues = f.api.evaluateTargetPreflight(info, pack, [], { selected: true, skipPlanes: {} })
  assert.match(issues.find(i => i.provider === 'openrouter').message, /moa.presets.default/)
  await f.api.previewTargetChanges(info, pack, { selected: true, skipPlanes: {} })
  const sent = f.calls.at(-1)[1].pack
  assert.equal(sent.moa.presets.default.aggregator.provider, 'openrouter')
  assert.equal(sent.auxiliary.vision.provider, 'custom:desk')
})
