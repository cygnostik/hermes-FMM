const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { buildSync } = require('esbuild')
const utils = { exports: {} }
const code = buildSync({ entryPoints: [require.resolve('../src-desktop/pack-utils.ts')],
  platform: 'node', bundle: true, write: false, format: 'cjs' }).outputFiles[0].text
require('node:vm').runInThisContext('(function(module){' + code + '\n})')(utils)
const { buildStructuralDiff, capturePackFromConfig, computeTargetPackView, parsePackText, serializePack, validatePack } = utils.exports

// Run the real inspector, storage and writer against the isolated file backend only.
const python = `
import json, sys, tempfile
from pathlib import Path
from core import storage, writer
from tests.test_atomic_writer import FakeHermesConfigModule
config, pack, substitute = json.load(sys.stdin)
with tempfile.TemporaryDirectory() as tmp:
    tempfile.tempdir = tmp  # keep the writer lock inside this fixture too
    cfg = writer._hermes_config = FakeHermesConfigModule(Path(tmp))
    cfg._persist(cfg.config_path, config)
    if pack is None:
        print(json.dumps(writer.inspect_profile_state()))
    else:
        data = Path(tmp) / 'data'
        storage.save_pack(pack, base_dir=data)
        saved = storage.get_pack(pack['name'], base_dir=data)
        preview = writer.preview_pack_application(saved)
        assert preview['ok'] and not cfg.write_calls, preview
        if substitute:
            def update(edit):
                document = edit(cfg.read_user_config_raw())
                document['model']['provider'] = config['model']['provider']
                cfg.atomic_config_replace(cfg.config_path, document)
            cfg.update_user_config = update
        result = writer.apply_pack_atomic(saved, expected_mtime=preview['mtime'], base_dir=data)
        print(json.dumps(dict(saved=saved, preview=preview, result=result, raw=cfg.read_user_config_raw(),
                              inspected=writer.inspect_profile_state(), writes=cfg.write_calls)))
`
function backend(config, pack = null, substitute = false) {
  return JSON.parse(execFileSync('python3', ['-E', '-B', '-S', '-c', python], {
    cwd: require('node:path').resolve(__dirname, '..'), input: JSON.stringify([config, pack, substitute]), stdio: 'pipe'
  }))
}

const model = 'deepseek/deepseek-v4-pro'
const router = { provider: 'openrouter', model }
const desk = { provider: 'custom:desk', model, base_url: 'https://desk.invalid/v1', api_mode: 'chat_completions' }
const primary = { provider: 'custom:desk', default: model, base_url: desk.base_url, api_mode: desk.api_mode }
const before = { model: { provider: 'openrouter', default: model } }
const preset = { reference_models: [router, desk], aggregator: { provider: 'openrouter', model: 'anthropic/claude-opus-4.8' } }
const capture = config => capturePackFromConfig(config, { name: 'roundtrip',
  scope: { model: true, moa: true, fallback_providers: true, providers: true } })

function roundtrip(source, target) {
  const captured = capture(backend(source))
  const reopened = parsePackText(serializePack(captured, 'yaml'))
  const { pack } = computeTargetPackView(reopened)
  assert.deepEqual(validatePack(pack), [])
  const run = backend(target, pack)
  assert.equal(run.result.verified, true, run.result.detail)
  assert.equal(run.writes.length, 1)
  assert.deepEqual(run.result.verified_diff, run.preview.diff)
  assert.equal(buildStructuralDiff(run.inspected, pack).total_changes, 0)
  return run
}

test('absent MoA stays unselected even with all sections requested; destination preset survives', () => {
  const moa = { presets: { local: preset } }
  const run = roundtrip({ model: primary }, { ...before, moa })
  assert.equal(run.saved.scope.moa, false)
  assert.ok(!('moa' in run.saved) && !('moa' in run.preview.preview_after))
  assert.deepEqual(run.raw.moa, moa)
  assert.deepEqual(run.raw.model, primary)
})

test('empty legacy MoA fields are not a preset, and an unpaired model cannot be silently copied', () => {
  const source = { model, moa: { reference_models: [], aggregator: {} } }
  assert.deepEqual(capturePackFromConfig(source, { name: 'sparse' }).moa.presets, {})
  const inspected = backend(source)
  assert.deepEqual(inspected.moa.presets, {})
  assert.deepEqual(inspected.model, { default: model })
  assert.ok(validatePack(capture(inspected)).some(i => i.path === 'model' && i.code === 'incomplete_route'))
})

test('the first saved preset wins without a selector, even if a later preset is named default', () => {
  const source = { model: { provider: desk.provider, default: model },
    moa: { presets: { local: { ...preset, aggregator: desk }, default: preset } } }
  const run = roundtrip(source, before)
  assert.equal(run.saved.moa.default_preset, capture(source).moa.default_preset)
  assert.equal(run.raw.moa.aggregator.provider, desk.provider)
  const changes = run.preview.diff.changed.filter(row => row.path.startsWith('model.'))
  assert.deepEqual(changes.map(row => [row.path, row.before, row.after]), [['model.provider', 'openrouter', desk.provider]])
})

test('a conflicting Daybreak flag cannot silently change a saved OpenRouter option to Codex', () => {
  const option = { name: 'work', description: 'Worker', ...router, daybreak: true }
  for (const map of [{ options: [option] }, { presets: [{ name: 'team', options: [option] }] }]) {
    assert.throws(() => backend({ delegation: { backends: { model_map: map } } }), /Daybreak.*provider/i)
  }
})

test('same model, distinct providers survive named routes, chains, explicit OpenRouter MoA and readback', () => {
  const option = { name: 'work', description: 'Worker', ...desk, fallback_providers: [router] }
  const source = { model: primary, providers: { desk: { api: desk.base_url, transport: desk.api_mode } },
    auxiliary: { vision: { ...router, fallback_chain: [desk] } }, fallback_providers: [desk, router],
    delegation: { ...desk, backend: 'default', backends: { model_map: { options: [option],
      presets: [{ name: 'team', default: 'work', options: [{ ...option, ...router, base_url: '', api_mode: '' }] }] } } },
    moa: { presets: { default: preset } } }
  const run = roundtrip(source, { ...before, auxiliary: { vision: desk } })
  const pairs = rows => rows.map(({ provider, model }) => [provider, model])
  for (const doc of [run.saved, run.preview.preview_after, run.raw, run.inspected]) {
    assert.deepEqual(doc.model, primary)
    assert.deepEqual(doc.providers, source.providers)
    assert.deepEqual(pairs(doc.fallback_providers), pairs([desk, router]))
    assert.deepEqual(pairs([doc.auxiliary.vision, ...doc.auxiliary.vision.fallback_chain]), pairs([router, desk]))
    const map = doc.delegation.backends.model_map
    assert.deepEqual(pairs([doc.delegation, ...map.options, ...map.options[0].fallback_providers,
      ...map.presets[0].options]), pairs([desk, desk, router, router]))
    for (const block of [doc.moa, doc.moa.presets.default]) {
      assert.deepEqual(pairs(block.reference_models), pairs([router, desk]))
      assert.deepEqual(pairs([block.aggregator]), pairs([preset.aggregator]))
    }
  }
})

test('saved flat MoA routes with an empty preset map survive both inspection paths', () => {
  const source = { model: primary, moa: { presets: {}, ...preset } }
  const inspected = backend(source)
  for (const config of [inspected, source]) {
    const pack = capture(config)
    assert.equal(pack.scope.moa, true)
    assert.equal(pack.moa.presets.default.aggregator.provider, 'openrouter')
    assert.equal(pack.moa.presets.default.aggregator.reasoning_effort, '')
    assert.deepEqual(buildStructuralDiff(config, pack).by_plane.moa, { added: 0, changed: 0, removed: 0 })
  }
  const run = roundtrip(source, before)
  assert.equal(run.raw.moa.reference_models[1].provider, desk.provider)
})

test('a backend changing just the provider in place cannot verify its own substitution', () => {
  const run = backend(before, capture({ model: primary }), true)
  assert.deepEqual(run.preview.preview_after.model, primary)
  assert.equal(run.raw.model.provider, 'openrouter')
  assert.equal(run.result.code, 'readback_mismatch')
  assert.ok(!run.result.verified && run.result.snapshot_id)
})
