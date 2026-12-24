const assert = require('node:assert/strict')
const { test } = require('node:test')
const path = require('node:path')
const { buildSync } = require('esbuild')
const { loadTransport } = require('./desktop-harness.cjs')

// Exercise the actual TSX editor -> picker -> SDK controller -> editor callback,
// with inert elements and local hooks instead of a desktop, catalog or React DOM.
const code = buildSync({
  stdin: { resolveDir: path.resolve(__dirname, '../src-desktop'), contents: `
    export * from './components/PrimaryModelEditor'
    export * from './components/AuxiliaryEditor'
    export * from './components/DelegationEditor'
    export * from './components/MoaEditor'
    export * from './components/ModelSlotPicker'
    export * from './components/MatrixWorkspace'
    export * from './pack-utils'
    export * from './model-route'
  ` },
  platform: 'node', bundle: true, write: false, format: 'cjs', jsx: 'automatic',
  external: ['@hermes/plugin-sdk', 'react']
}).outputFiles[0].text

function desktop(overrides = {}) {
  let cursor = 0
  const state = []
  const jsx = (type, props) => ({ type, props })
  const sdk = new Proxy({ ModelMenuCloseContext: { Provider: 'Provider' }, reasoningEffortLabel: String, ...overrides }, {
    get: (obj, key) => obj[key] ?? key
  })
  const modules = {
    '@hermes/plugin-sdk': sdk,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    react: {
      useMemo: fn => fn(), useCallback: fn => fn, useRef: current => ({ current }), useEffect() {},
      useState(initial) {
        const index = cursor++
        if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial
        return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value }]
      }
    }
  }
  const mod = { exports: {} }
  require('node:vm').runInThisContext('(function(module, require){' + code + '\n})')(mod, id => {
    assert.ok(Object.hasOwn(modules, id), id)
    return modules[id]
  })
  const api = mod.exports
  const render = (name, props) => {
    cursor = 0
    return api[name](props)
  }
  function controllers(tree) {
    return elements(tree, api.ModelSlotPicker).map(props =>
      elements(api.ModelSlotPicker(props), 'ModelCatalogMenu')[0].controller)
  }
  return { ...api, render, controllers }
}

function elements(node, type) {
  if (Array.isArray(node)) return node.flatMap(item => elements(item, type))
  if (!node?.props) return []
  const { children, action } = node.props
  return [...(node.type === type ? [node.props] : []), ...elements(children, type), ...elements(action, type)]
}

const codex = 'openai-codex'
const google = 'google-ai-ultra'
const gpt = 'gpt-6.3-astra'
const gemini = 'gemini-helium'
const endpoint = 'https://chatgpt.com/backend-api/codex'
const old = { provider: codex, default: gpt, base_url: endpoint, api_mode: 'codex_responses' }

function primary(sourceMainModel) {
  const app = desktop()
  const changes = []
  const tree = app.render('PrimaryModelEditor', {
    pack: app.createBlankPack(), sourceMainModel, onUpdateModel: value => changes.push(value)
  })
  return { app, changes, picker: app.controllers(tree)[0] }
}

test('primary catalog pick switches GPT/Codex to Gemini/Google without retaining the Codex URL or transport', () => {
  const { picker, changes } = primary(old)
  picker.select(gemini, google, picker.beginSelect())
  assert.equal(changes.length, 1)
  const { provider, default: model, base_url, api_mode } = changes[0]
  assert.deepEqual({ provider, model, base_url, api_mode }, { provider: google, model: gemini, base_url: '', api_mode: '' })
})

test('same model ID on two providers is a route change, including after a preset pick', () => {
  const source = { ...old, default: 'shared' }
  const { app, picker, changes } = primary(source)
  picker.applyPreset({ effort: 'high' }, { provider: google, model: 'shared' }, picker.beginSelect())
  assert.equal(changes.length, 1)
  const pack = app.normalizePack({ scope: { model: true, auxiliary: false, delegation: false, moa: false }, model: changes[0] })
  const diff = app.buildStructuralDiff({ model: source }, pack)
  assert.equal(diff.by_plane.model.changed, 1)
  assert.equal(diff.changed[0].after.provider, google)
  assert.equal(pack.model.default, 'shared')
  assert.equal(pack.model.base_url, '')
  assert.equal(pack.model.api_mode, '')
})

const wire = {
  base_url: endpoint, api_mode: 'codex_responses', api: 'codex_responses', transport: 'codex_responses',
  baseUrl: endpoint, url: endpoint, api_key: '${FIXTURE_KEY}', key_env: 'FIXTURE_KEY', api_key_env: 'FIXTURE_KEY',
  headers: { Authorization: '${FIXTURE_HEADER}' }, extra_headers: { 'X-Org': 'fixture' },
  extra_body: { store: true }, service_tier: 'fast', daybreak: true, provider_options: { codex: true }
}
const pinned = { ...wire, provider: codex, model: gpt, reasoning_effort: 'medium' }
const choice = { provider: google, model: gemini }

function assertSwitched(route, expected = choice) {
  assert.equal(route.provider, expected.provider)
  assert.equal(route.model ?? route.default, expected.model)
  for (const key of Object.keys(wire)) assert.ok(!route[key], `stale ${key}`)
}

test('unresolved, partial and Auto selections never combine with the old route', () => {
  const { picker, changes } = primary(old)
  for (const provider of ['', ' ', undefined, null, 'auto']) {
    picker.select(gemini, provider)
    picker.applyPreset({ effort: 'high' }, { model: gemini, provider })
    picker.setOptions({ effort: 'high' }, { provider, model: gemini, isActive: false })
  }
  picker.setOptions({ effort: 'high' }, { model: gpt, provider: '', isActive: true })
  picker.setOptions({ effort: 'high' }, { model: '', provider: google, isActive: true })
  picker.select(' ', google)
  assert.deepEqual(changes, [])
})

test('manual and options picks require the explicit pair; effort alone keeps an intentional override', () => {
  const source = { provider: 'custom:lab', default: 'shared', base_url: 'https://lab.invalid/v1', api_mode: 'codex_responses' }
  const { picker, changes } = primary(source)
  picker.setOptions({ effort: 'high' }, { isActive: true, model: '', provider: '' })
  picker.select(' new/model ', ' custom:lab ')
  picker.setOptions({ effort: 'low' }, { model: 'shared', provider: google, isActive: false })
  assert.deepEqual(changes[0], { ...source, reasoning_effort: 'high' })
  assert.deepEqual(changes[1], { ...source, default: 'new/model', reasoning_effort: '' })
  assertSwitched(changes[2], { provider: google, model: 'shared' })
  assert.equal(changes[2].reasoning_effort, 'low')
})

test('an older preset completion cannot undo the most recent selection', () => {
  const { picker, changes } = primary(old)
  const stale = picker.beginSelect()
  picker.select(gemini, google, picker.beginSelect())
  picker.applyPreset({ effort: 'low' }, { provider: codex, model: gpt }, stale)
  assert.equal(changes.length, 1)
  assertSwitched(changes[0])
})

test('reselecting an already mixed route repairs known foreign URL and wire aliases, not custom endpoints', () => {
  for (const bad of [{ base_url: endpoint }, { api_mode: 'codex_responses' }, { api: 'codex_responses' }, { transport: 'codex_responses' }, wire]) {
    const { picker, changes } = primary({ ...bad, provider: google, default: gemini })
    picker.select(gemini, google)
    assertSwitched(changes[0])
    assert.equal(changes[0].base_url, '')
    assert.equal(changes[0].api_mode, '')
  }
  const source = { provider: google, default: gemini, base_url: 'https://proxy.invalid/v1', api_mode: 'chat_completions' }
  const { picker, changes } = primary(source)
  picker.select('other', google)
  assert.deepEqual(changes[0], { ...source, default: 'other', reasoning_effort: '' })
})

test('fallback selection replaces only the chosen route; manual endpoint edits never move key references', () => {
  const app = desktop()
  const sibling = { provider: 'custom:two', model: gpt, base_url: 'https://two.invalid/v1' }
  const changes = []
  const tree = app.render('PrimaryModelEditor', { pack: app.createBlankPack(), sourceFallbacks: [pinned, sibling],
    onUpdateFallbacks: v => changes.push(v) })
  app.controllers(tree)[1].select(gemini, google)
  assertSwitched(changes[0][0])
  assert.deepEqual(changes[0][1], sibling)
  elements(tree, 'Input').find(i => i.value === endpoint).onChange({ target: { value: 'https://new.invalid' } })
  assert.equal(changes[1][0].base_url, 'https://new.invalid')
  assert.equal(changes[1][0].provider, codex)
  assert.ok(!changes[1][0].headers && !changes[1][0].api_key && !changes[1][0].key_env)
  assert.equal(pinned.base_url, endpoint)
})

test('auxiliary selection and reset retain operational flags but not provider settings', () => {
  const app = desktop()
  const flags = { timeout: 241, enabled: false, download_timeout: 47, fallback_chain: [{ provider: 'custom:lab', model: 'backup' }] }
  const changes = []
  const tree = app.render('AuxiliaryEditor', { auxiliary: { vision: { ...pinned, ...flags } }, onChange: v => changes.push(v.vision) })
  app.controllers(tree)[0].applyPreset({ effort: 'high' }, choice)
  elements(tree, app.ModelSlotPicker)[0].onResetAuto()
  assertSwitched(changes[0])
  assertSwitched(changes[1], { provider: 'auto', model: '' })
  assert.equal(changes[1].reasoning_effort, '')
  for (const route of changes) for (const [key, value] of Object.entries(flags)) assert.deepEqual(route[key], value)
})

function button(tree, text) {
  const match = elements(tree, 'Button').find(b => b.children === text || elements(b.children, 'span').some(s => s.children === text))
  assert.ok(match, `missing button ${text}`)
  return match
}

test('bulk assign uses route changes per slot, keeps pinned overrides and forbids MoA slot effort', () => {
  for (const mode of ['Assign side-jobs…', 'Set all unpinned…']) {
    const app = desktop()
    let result
    const auxiliary = { title_generation: { ...pinned, language: 'en' }, approval: { ...wire, provider: 'auto', model: '' } }
    const render = () => app.render('AuxiliaryEditor', { auxiliary, onChange: v => { result = v } })
    button(render(), mode).onClick()
    app.controllers(render()).at(-1).applyPreset({ effort: 'low' }, choice)
    button(render(), 'Apply to Slots').onClick()
    assertSwitched(result.approval)
    assert.equal(result.approval.reasoning_effort, 'low')
    if (mode === 'Assign side-jobs…') {
      assertSwitched(result.title_generation)
      assert.equal(result.title_generation.language, 'en')
    } else {
      assert.deepEqual(result.title_generation, auxiliary.title_generation)
      assertSwitched(result.moa_reference)
      assert.equal(Object.hasOwn(result.moa_reference, 'reasoning_effort'), false)
    }
  }
})

test('delegation default selection and Auto reset preserve backend settings', () => {
  const app = desktop()
  const changes = []
  const tree = app.render('DelegationEditor', { delegation: { ...pinned, backend: 'default', max_iterations: 72 }, onChange: v => changes.push(v) })
  app.controllers(tree)[0].select(gemini, google)
  elements(tree, app.ModelSlotPicker)[0].onResetAuto()
  assertSwitched(changes[0])
  assertSwitched(changes[1], { provider: '', model: '' })
  for (const route of changes) {
    assert.equal(route.backend, 'default')
    assert.equal(route.max_iterations, 72)
  }
})

test('a named route leaves Daybreak and speed behind; the new provider survives preset save and load', () => {
  const app = desktop()
  const option = { ...pinned, name: 'worker', description: 'test worker' }
  let delegation = app.normalizeDelegation({ backend: 'model_map', backends: { model_map: { default: 'worker', options: [option] } } })
  const render = () => app.render('DelegationEditor', { delegation, onChange: value => { delegation = value } })
  const picker = app.controllers(render())[0]
  assert.ok(!picker.presetFor(google, gpt).serviceTier)
  picker.select(gemini, google)
  const named = delegation.backends.model_map.options[0]
  assertSwitched(named)
  assert.equal(named.description, option.description)
  button(render(), 'Save Current as Preset…').onClick()
  elements(render(), 'Input').find(i => i.placeholder.startsWith('Preset name')).onChange({ target: { value: 'new' } })
  button(render(), 'Save Preset').onClick()
  delegation = app.normalizeDelegation(delegation)
  assertSwitched(delegation.backends.model_map.presets[0].options[0])
  app.controllers(render())[0].select(gpt, codex)
  assert.equal(delegation.backends.model_map.options[0].provider, codex)
  button(render(), delegation.backends.model_map.active_preset ? 'Re-Apply' : 'Load Preset').onClick()
  assertSwitched(delegation.backends.model_map.options[0])
})

test('MoA reference and aggregator changes are atomic and preserve unrelated custom routes on reopen', () => {
  const app = desktop()
  const custom = { model: 'shared', provider: 'custom:lab', base_url: 'https://lab.invalid/v1', api_mode: 'chat_completions' }
  let moa = { default_preset: 'work', presets: { work: { enabled: true, reference_models: [{ ...pinned, enabled: false }, custom], aggregator: pinned } } }
  const render = () => app.render('MoaEditor', { moa, onChange: value => { moa = value } })
  app.controllers(render())[0].select(gemini, google)
  assertSwitched(moa.presets.work.reference_models[0])
  assert.equal(moa.presets.work.reference_models[0].enabled, false)
  app.controllers(render()).at(-1).applyPreset({ effort: 'high' }, choice)
  const flat = app.buildFlattenedMoaFields(app.normalizeMoa(moa))
  assertSwitched(flat.aggregator)
  assertSwitched(flat.reference_models[0])
  assert.equal(flat.reference_models[1].base_url, custom.base_url)
  assert.equal(flat.reference_models[1].api_mode, custom.api_mode)
})

test('the stored primary, RPC payload, export and reopened picker all use the selected route', async () => {
  const { app, picker, changes } = primary({ ...wire, ...old })
  picker.select(gemini, google)
  const pack = app.normalizePack({ name: 'binding', scope: { model: true }, model: changes[0] })
  const disk = new Map()
  const ctx = { storage: { get: (key, fallback) => disk.get(key) ?? fallback, set: (key, value) => disk.set(key, structuredClone(value)) } }
  const calls = []
  const api = loadTransport({ request: async (method, params) => {
    calls.push([method, params.pack])
    return { ok: true, pack: structuredClone(params.pack) }
  } })
  await api.saveStoredPack(ctx, pack)
  assert.equal(calls[0][0], 'plugin.fleet-model-matrix.save_pack')
  const offline = loadTransport({ request: async () => { throw Error('Gateway disconnected') } })
  const reopened = await offline.loadStoredPack(ctx, pack.name)
  assert.equal(calls.length, 1)
  for (const copy of [calls[0][1], reopened, ...['json', 'yaml'].map(fmt => app.parsePackText(app.serializePack(pack, fmt)))]) {
    assertSwitched(copy.model)
    assert.equal(copy.model.base_url, '')
    assert.equal(copy.model.api_mode, '')
    assert.ok(!JSON.stringify(copy.model).includes('FIXTURE'))
  }
  const current = app.controllers(app.render('PrimaryModelEditor', { pack: reopened, sourceMainModel: old }))[0].current
  assert.equal(current.provider, google)
  assert.equal(current.model, gemini)
})

test('provider-only remap reaches nested preset and fallback bindings once, without mutation or stale metadata', () => {
  const app = desktop()
  const option = { ...pinned, name: 'work', description: 'worker', fallback_providers: [pinned] }
  const pack = app.normalizePack({
    scope: { model: true, fallback_providers: true }, model: { ...wire, ...old }, fallback_providers: [pinned],
    auxiliary: { vision: { ...pinned, fallback_chain: [pinned], timeout: 99 } },
    delegation: { ...pinned, backend: 'default', fallback_providers: [pinned], backends: { model_map: {
      options: [option], presets: [{ name: 'p', options: [option] }]
    } } },
    moa: { presets: { main: { reference_models: [pinned], aggregator: pinned } } }
  })
  const before = structuredClone(pack)
  const { pack: mapped } = app.computeTargetPackView(pack, { providerRemap: { [codex]: google, [google]: 'another' } })
  const mm = mapped.delegation.backends.model_map
  const preset = mapped.moa.presets.main
  for (const route of [mapped.model, mapped.fallback_providers[0], mapped.auxiliary.vision, mapped.auxiliary.vision.fallback_chain[0],
    mapped.delegation, mapped.delegation.fallback_providers[0], mm.options[0], mm.options[0].fallback_providers[0],
    mm.presets[0].options[0], mm.presets[0].options[0].fallback_providers[0], preset.reference_models[0], preset.aggregator]) {
    assertSwitched(route, { provider: google, model: gpt })
    assert.equal(route.reasoning_effort, route === mapped.model ? undefined : 'medium')
  }
  assert.equal(mapped.model.base_url, '')
  assert.equal(mapped.model.api_mode, '')
  assert.equal(mapped.auxiliary.vision.timeout, 99)
  assert.deepEqual(pack, before)
  assert.deepEqual(app.collectPackProviders(mapped), [google])
  assert.deepEqual(app.collectPackProviders(mapped, { fallback_providers: true }), [google])
})

test('preflight identifies unresolved and incompatible routes without rewriting older packs or guessing provider by model', () => {
  const app = desktop()
  const errors = raw => app.validatePack(app.normalizePack(raw)).filter(i => i.severity === 'error')
  for (const model of [{ default: gpt }, { provider: codex }, { provider: 'auto', default: gpt },
    { ...old, provider: google }, { provider: google, default: gemini, transport: 'codex_responses' }]) {
    assert.ok(errors({ scope: { model: true }, model }).length)
  }
  for (const model of [{ ...old, default: gemini }, { provider: google, default: gpt }, { reasoning_effort: 'medium' },
    { provider: 'custom:lab', default: gemini, base_url: 'http://localhost:5000', api_mode: 'codex_responses' }]) {
    assert.deepEqual(errors({ scope: { model: true }, model }), [])
  }
  const stale = { ...choice, base_url: endpoint }
  const mixed = app.normalizePack({ auxiliary: { review: stale }, delegation: { ...stale, fallback_providers: [stale] } })
  assert.equal(mixed.auxiliary.review.base_url, endpoint)
  const paths = errors(mixed).map(i => i.path)
  for (const p of ['auxiliary.review', 'delegation', 'delegation.fallback_providers[0]']) assert.ok(paths.includes(p), p)
  assert.deepEqual(errors({ auxiliary: { review: { provider: 'auto', model: '' }, vision: { timeout: 90 } } }), [])
})

test('the structural diff detects provider alone, delegated wire repairs, and no stale auxiliary fields in the proposal', () => {
  const app = desktop()
  const common = { default: 'shared', reasoning_effort: 'high' }
  const prev = { model: { ...common, provider: codex }, auxiliary: { vision: pinned }, delegation: { ...choice, base_url: endpoint } }
  const pack = app.normalizePack({ scope: { model: true, moa: false }, model: { ...common, provider: google },
    auxiliary: { vision: { ...choice, base_url: '', api_mode: '' } }, delegation: { ...choice, base_url: '', api_mode: '' } })
  const diff = app.buildStructuralDiff(prev, pack)
  assert.equal(diff.by_plane.model.changed, 1)
  assertSwitched(diff.changed.find(i => i.path === 'auxiliary.vision').after)
  assert.ok([...diff.changed, ...diff.removed].some(i => i.path === 'delegation.base_url'))
  assert.equal(app.buildStructuralDiff(pack, pack).total_changes, 0)
})

test('workspace marks a provider-only edit dirty and saves the new route, not the loaded preset', async () => {
  const disk = new Map()
  const ctx = { storage: { get: (key, fallback) => disk.get(key) ?? fallback, set: (key, value) => disk.set(key, structuredClone(value)) } }
  const host = { state: {}, request: async () => { throw Error('Method not found') }, notify() {}, notifyError(err) { throw err } }
  // The plugin supplies one writable drawer atom for the workspace lifetime.
  let pushOpen = false
  const pushDrawerAtom = { get: () => pushOpen, set: value => { pushOpen = value } }
  const api = loadTransport(host)
  const app = desktop({
    host, usePluginI18n: () => key => key, useValue: atom => atom?.get() ?? null,
    useQueryClient: () => ({ invalidateQueries: async () => {} }),
    useQuery: ({ queryKey }) => queryKey[0] === 'fmm-packs' ? { data: [{ name: 'binding', title: 'binding' }] } : {}
  })
  await api.saveStoredPack(ctx, app.normalizePack({ name: 'binding', scope: { model: true }, model: { ...old, default: 'shared' } }))
  const render = () => app.render('MatrixWorkspace', { ctx, pushDrawerAtom })
  const header = () => elements(render(), 'PanelHeader')[0]
  elements(render(), 'Select').find(s => elements(s.children, 'SelectValue').some(v => v.placeholder === 'Load saved preset…')).onValueChange('binding')
  await new Promise(setImmediate)
  elements(render(), 'Tabs')[0].onValueChange('primary')
  const edit = () => app.controllers(app.PrimaryModelEditor(elements(render(), app.PrimaryModelEditor)[0]))[0]
  const picker = edit()
  assert.equal(picker.current.provider, codex)
  picker.select('shared', '')
  assert.notEqual(header().meta?.props.children, 'workspace.unsavedChanges')
  picker.select('shared', google)
  assert.equal(header().meta.props.children, 'workspace.unsavedChanges')
  button(header().actions, 'workspace.savePack').onClick()
  await button(render(), 'Save preset').onClick()
  assert.notEqual(header().meta?.props.children, 'workspace.unsavedChanges')
  assert.equal(edit().current.provider, google)
  const saved = await api.loadStoredPack(ctx, 'binding')
  assert.equal(saved.scope.model, true)
  assertSwitched(saved.model, { provider: google, model: 'shared' })
})

test('explicit reselect repairs old aliases, reverse mixes and invalid endpoints without guessing from proxy paths', () => {
  for (const [provider, bad] of [
    [google, { base_url: 'https://CHAT.OPENAI.COM./v1' }], [google, { endpoint_url: endpoint }],
    [google, { api: '[local transport]' }], [google, { model: gpt }], [google, { api_mode: 'responses' }],
    [codex, { base_url: 'https://cloudcode-pa.googleapis.com' }], [codex, { api_mode: 'chat_completions' }],
    [codex, { base_url: 'https://api.openai.com/v1' }], [codex, { base_url: 'https://proxy.invalid/v1?extra=1' }]
  ]) {
    const { app, picker, changes } = primary({ ...bad, provider, default: 'shared' })
    const errors = model => app.validatePack(app.normalizePack({ scope: { model: true }, model })).filter(i => i.path === 'model')
    assert.ok(errors({ ...bad, provider, default: 'shared' }).length, JSON.stringify(bad))
    picker.select('shared', provider)
    assert.deepEqual(changes[0], { provider, default: 'shared', api_mode: '', base_url: '', reasoning_effort: '' })
    assert.deepEqual(errors(changes[0]), [])
  }
  const source = { ...old, base_url: 'https://chatgpt.com.example.invalid/googleapis.com' }
  const { picker, changes } = primary(source)
  picker.select('shared', codex)
  assert.equal(changes[0].base_url, source.base_url)
  assert.equal(changes[0].api_mode, source.api_mode)
})

test('legacy Auto endpoints remain inspectable but preflight requires an explicit provider before reuse', () => {
  const app = desktop()
  const errors = raw => app.validatePack(app.normalizePack(raw)).filter(i => i.severity === 'error')
  const base_url = 'https://proxy.invalid/v1'
  const legacy = { auxiliary: { vision: { provider: 'auto', model: 'replacement', base_url } } }
  const captured = app.normalizePack(legacy)
  assert.deepEqual(captured.auxiliary.vision, legacy.auxiliary.vision)
  assert.equal(app.buildStructuralDiff(legacy, captured).by_plane.auxiliary.changed, 0)
  assert.ok(errors(captured).some(i => i.path === 'auxiliary.vision' && i.code === 'incomplete_route'))
  assert.deepEqual(errors({ auxiliary: { vision: { provider: 'custom:lab', model: 'replacement', base_url } } }), [])
  assert.ok(errors({ auxiliary: { vision: { provider: 'auto', model: '', base_url } } }).length)
  assert.ok(errors({ scope: { model: true }, model: { base_url } }).length)
  assert.ok(errors({ scope: { model: true }, model: { provider: '', default: '' } }).length)
  const delegation = app.normalizeDelegation({ backend: 'model_map', backends: { model_map: { options: [
    { name: 'worker', description: 'worker', model: gpt, daybreak: true }
  ] } } })
  assert.equal(delegation.backends.model_map.options[0].provider, '')
  assert.ok(errors({ delegation }).length)
  const mixed = { ...choice, name: 'worker', description: 'worker', daybreak: true }
  assert.ok(errors({ delegation: { backend: 'model_map', backends: { model_map: { options: [mixed] } } } })
    .some(i => i.code === 'incompatible_route'))
})

test('captured routes cannot persist opaque transport, header, credential aliases or credential-bearing URLs', () => {
  const app = desktop()
  const pack = app.normalizePack({ scope: { model: true }, model: {
    ...old, apiKey: 'fixture-literal', api_key_env: 'FIXTURE_KEY', api_key: '${FIXTURE_KEY}',
    transport: { session: 'fixture-literal' }, extra_headers: { Cookie: 'fixture-literal', 'X-Org': 'allowed' },
    auth_header: { name: 'X-Private', value: 'fixture-literal' }, provider_options: { auth: 'fixture-literal' },
    proxy_auth: 'fixture-literal', api_key_header: { value: 'fixture-literal' },
    base_url: 'https://proxy.invalid/v1?token=fixture-literal'
  } })
  assert.ok(!JSON.stringify(pack).includes('fixture-literal'))
  assert.equal(pack.model.api_key_env, 'FIXTURE_KEY')
  assert.equal(pack.model.api_key, '${FIXTURE_KEY}')
  assert.equal(pack.model.extra_headers['X-Org'], 'allowed')
  assert.ok(app.validatePack(pack).some(i => i.code === 'incompatible_route'))
})

test('auxiliary diff shows alias-only repair and does not attach the old key to a new URL', () => {
  const app = desktop()
  const prev = { auxiliary: { vision: { ...choice, api: 'codex_responses' }, review: {
    ...choice, base_url: 'https://old.invalid', api_key: '${FIXTURE_KEY}', key_env: 'FIXTURE_KEY'
  } } }
  const next = app.normalizePack({ scope: { delegation: false, moa: false }, auxiliary: {
    vision: { ...choice, base_url: '', api_mode: '' }, review: { ...choice, base_url: 'https://new.invalid' }
  } })
  const diff = app.buildStructuralDiff(prev, next)
  assert.ok(diff.changed.some(d => d.path === 'auxiliary.vision'))
  const changed = diff.changed.find(d => d.path === 'auxiliary.review')
  assert.ok(!changed.after.key_env && !changed.after.api_key)
})

test('manual selection and Auto reset cancel earlier catalog requests, including when repairing legacy Auto', () => {
  for (const current of [pinned, { ...choice, provider: 'auto' }]) {
    const app = desktop()
    const changes = []
    const tree = app.render('AuxiliaryEditor', { auxiliary: { vision: current }, onChange: v => changes.push(v.vision) })
    const slot = app.ModelSlotPicker(elements(tree, app.ModelSlotPicker)[0])
    const picker = elements(slot, 'ModelCatalogMenu')[0].controller
    const first = picker.beginSelect()
    picker.select(gemini, google)
    picker.applyPreset({}, { model: gpt, provider: codex }, first)
    assert.equal(changes.length, 1)
    assertSwitched(changes[0])
    const second = picker.beginSelect()
    elements(slot, 'Button').find(b => b['aria-label'] === 'Reset to Auto').onClick()
    picker.applyPreset({}, { model: gpt, provider: codex }, second)
    assert.equal(changes.length, 2)
    assertSwitched(changes[1], { provider: 'auto', model: '' })
  }
})

test('manual API mode edit retains the intended gateway, not its key or header bindings', () => {
  const app = desktop()
  const review = { ...pinned, provider: 'custom:review', base_url: 'https://review.invalid' }
  let changed
  const render = () => app.render('AuxiliaryEditor', { auxiliary: { review }, onChange: v => { changed = v.review } })
  elements(render(), 'Button').find(b => b['aria-label'] === 'Configure Code / Output Review options').onClick()
  elements(render(), 'Select').find(s => s.value === 'codex_responses').onValueChange('chat_completions')
  assert.equal(changed.base_url, review.base_url)
  assert.equal(changed.api_mode, 'chat_completions')
  assert.equal(changed.provider, review.provider)
  assert.ok(!changed.api_key && !changed.key_env && !changed.headers && !changed.transport)
})

test('primary drift projects sparse edits on the current binding only, including tuning-only updates', () => {
  const app = desktop()
  const source = { provider: 'custom:lab', default: 'shared', base_url: 'https://lab.invalid/v1', api_mode: 'codex_responses' }
  const scope = { model: true, auxiliary: false, delegation: false, moa: false }
  const diff = (model, mode = 'patch') => app.buildStructuralDiff({ model: source }, app.normalizePack({ scope, model, merge_mode: { model: mode } }))
  assert.equal(diff({ provider: source.provider, default: source.default }).total_changes, 0)
  assert.deepEqual(diff({ provider: source.provider, default: 'other' }).changed[0].after, { ...source, default: 'other' })
  for (const mode of ['patch', 'replace']) {
    assert.deepEqual(diff({ reasoning_effort: 'high' }, mode).changed[0].after, { ...source, reasoning_effort: 'high' })
  }
  assert.deepEqual(diff({ provider: google, default: 'shared' }).changed[0].after, { provider: google, default: 'shared' })
  const moved = { provider: source.provider, default: source.default, base_url: 'https://elsewhere.invalid' }
  assert.deepEqual(diff(moved).changed[0].after, moved)
})

test('manual provider endpoint changes cannot repoint the stub’s symbolic key or headers', () => {
  const app = desktop()
  const stub = { base_url: 'https://lab.invalid/v1', key_env: 'FIXTURE_KEY', headers: { Authorization: 'fixture-literal' }, discover_models: true }
  const changes = []
  const tree = app.render('PrimaryModelEditor', { pack: app.createBlankPack(), sourceProviders: { lab: stub }, onUpdateProviders: next => changes.push(next.lab) })
  elements(tree, 'Input').find(i => i.value === stub.base_url).onChange({ target: { value: 'https://new.invalid' } })
  assert.equal(changes[0].base_url, 'https://new.invalid')
  assert.equal(changes[0].discover_models, true)
  assert.ok(!changes[0].key_env && !changes[0].headers)
  assert.ok(!JSON.stringify(app.sanitizeProviderStubs({ lab: stub })).includes('fixture-literal'))
})

test('normalizing delegation keeps tuning-only patches distinct from an explicit reset and exposes alias repairs', () => {
  const app = desktop()
  const original = { backend: 'default', provider: 'custom:lab', model: 'shared', base_url: 'https://lab.invalid', api_mode: 'codex_responses' }
  const make = delegation => app.normalizePack({ scope: { auxiliary: false, moa: false }, merge_mode: { delegation: 'patch' }, delegation })
  const tuning = make({ reasoning_effort: 'high' })
  for (const key of ['provider', 'model', 'base_url', 'api_mode', 'fallback_providers']) {
    assert.equal(Object.hasOwn(tuning.delegation, key), false, key)
  }
  const diff = (before, after) => app.buildStructuralDiff({ delegation: before }, after)
  assert.deepEqual(diff(original, tuning).added.map(d => d.path), ['delegation.reasoning_effort'])
  assert.equal(diff(original, tuning).total_changes, 1)
  assert.equal(diff(original, make({ provider: original.provider, model: original.model })).total_changes, 0)
  const reset = make({ provider: 'auto', model: '' })
  assert.equal(reset.delegation.provider, '')
  assert.ok(diff(original, reset).removed.some(d => d.path === 'delegation.base_url'))
  assert.ok(diff({ ...choice, transport: 'codex_responses' }, make({ ...choice, base_url: '', api_mode: '' }))
    .removed.some(d => d.path === 'delegation.transport'))
})

test('per-target remaps neither validate nor send skipped primary and fallback bindings', () => {
  const app = desktop()
  const pack = app.normalizePack({ scope: { model: true, fallback_providers: true }, model: { default: 'unresolved' },
    fallback_providers: [pinned], auxiliary: { review: pinned } })
  const view = app.computeTargetPackView(pack, { skipPlanes: { model: true, fallback_providers: true }, providerRemap: { [codex]: google } })
  assert.deepEqual(view.pack.scope, view.effectiveScope)
  assert.equal(view.pack.model, undefined)
  assert.equal(view.pack.fallback_providers, undefined)
  assertSwitched(view.pack.auxiliary.review, { provider: google, model: gpt })
  assert.deepEqual(app.validatePack(view.pack).filter(i => i.severity === 'error'), [])
  assert.equal(pack.model.default, 'unresolved')
  assert.equal(pack.fallback_providers[0].provider, codex)
})

const nativeStub = { api: 'https://provider.example/v1', models: ['m'], discover_models: false }
const inspectedStub = { ...nativeStub, transport: 'chat_completions', key_env: '***', default_model: 'm', name: 'Demo' }
const stubScope = { providers: true, auxiliary: false, delegation: false, moa: false }
const stubPack = demo => ({ name: 'native', scope: stubScope, providers: { demo } })

function stubEditor(app, demo, fromSource = false) {
  const changes = []
  const tree = app.render('PrimaryModelEditor', {
    pack: fromSource ? app.createBlankPack() : stubPack(demo), sourceProviders: { demo },
    onUpdateProviders: next => changes.push(next.demo)
  })
  const input = label => elements(tree, 'Input').find(i => i.placeholder?.startsWith(label))
  const url = input('Base URL')
  const mode = elements(tree, 'Select')[0]
  return { url, mode, changes, env: input('API key env var') }
}

test('stub editor displays native api and transport; a mode-only edit keeps the URL through normalization and reopen', () => {
  const app = desktop()
  const next = { ...nativeStub, transport: 'anthropic_messages' }
  for (const fromSource of [true, false]) {
    const editor = stubEditor(app, fromSource ? inspectedStub : app.normalizePack(stubPack(inspectedStub)).providers.demo, fromSource)
    editor.mode.onValueChange('anthropic_messages')
    const pack = app.normalizePack(stubPack(editor.changes[0]))
    assert.deepEqual({ url: editor.url.value, mode: editor.mode.value, changes: editor.changes, saved: pack.providers.demo },
      { url: nativeStub.api, mode: 'chat_completions', changes: [next], saved: next })
    assert.deepEqual(app.validatePack(pack), [])
    const reopened = stubEditor(app, app.parsePackText(app.serializePack(pack, 'yaml')).providers.demo)
    assert.equal(reopened.url.value, nativeStub.api)
    assert.equal(reopened.mode.value, next.transport)
  }
})

test('stub editor updates each alias in place without moving credentials or discarding the untouched field', () => {
  const app = desktop()
  const url = 'https://PROVIDER.example:443/v1/'
  const moved = 'https://other.example/v1'
  for (const endpoint of ['api', 'url', 'base_url']) for (const mode of ['api_mode', 'transport']) {
    const settings = { [endpoint]: url, [mode]: 'chat_completions', models: ['m'], discover_models: false, name: 'Demo', default_model: 'm' }
    const stub = { ...settings, key_env: 'DEMO_KEY', headers: { 'X-Tenant': 'demo' }, tls: { client: 'local' }, verify_ssl: false }
    const editor = stubEditor(app, stub)
    assert.equal(editor.url.value, url)
    assert.equal(editor.mode.value, 'chat_completions')
    editor.url.onChange({ target: { value: moved } })
    editor.mode.onValueChange('anthropic_messages')
    editor.env.onChange({ target: { value: 'NEW_KEY' } })
    editor.url.onChange({ target: { value: nativeStub.api } })
    assert.deepEqual(editor.changes, [
      { ...settings, [endpoint]: moved }, { ...settings, [mode]: 'anthropic_messages' },
      { ...stub, key_env: 'NEW_KEY' }, { ...stub, [endpoint]: nativeStub.api }
    ])
    assert.equal(stub[endpoint], url)
    assert.equal(stub[mode], 'chat_completions')
  }
})

test('stub editor respects empty aliases, resets mirrors together and does not invent absent fields', () => {
  const app = desktop()
  const both = { api: '', url: nativeStub.api, base_url: nativeStub.api, api_mode: '', transport: 'chat_completions' }
  const editor = stubEditor(app, both)
  assert.equal(editor.url.value, nativeStub.api)
  assert.equal(editor.mode.value, both.transport)
  editor.mode.onValueChange('anthropic_messages')
  editor.url.onChange({ target: { value: '' } })
  assert.deepEqual(editor.changes[0], { ...both, transport: 'anthropic_messages' })
  assert.deepEqual(app.providerStubWire('demo', editor.changes[1]), { base_url: '', api_mode: both.transport })
  const mirrored = stubEditor(app, { ...both, api_mode: both.transport })
  mirrored.mode.onValueChange('__default__')
  assert.deepEqual(app.providerStubWire('demo', mirrored.changes[0]), { base_url: nativeStub.api, api_mode: '' })
  const sparse = stubEditor(app, { transport: 'chat_completions' })
  sparse.mode.onValueChange('anthropic_messages')
  assert.deepEqual(sparse.changes[0], { transport: 'anthropic_messages' })
  const bare = stubEditor(app, nativeStub)
  bare.url.onChange({ target: { value: 'http://localhost:5000' } })
  assert.deepEqual(bare.changes[0], { ...nativeStub, api: 'http://localhost:5000' })
})

test('stub editor shows supported native modes and keeps invalid or conflicting fields blocked until explicitly repaired', () => {
  const app = desktop()
  const blocked = demo => app.validatePack(app.normalizePack(stubPack(demo))).some(i => i.path === 'providers.demo' && i.severity === 'error')
  for (const transport of ['responses', 'google_genai', 'gemini', 'google_generative_ai']) {
    const { mode } = stubEditor(app, { ...nativeStub, transport })
    assert.equal(mode.value, transport)
    assert.ok(elements(mode.children, 'SelectItem').some(item => item.value === transport))
  }
  for (const invalid of [{ api: 'https://host.invalid?key=fixture-private' },
    { api: nativeStub.api, url: 'https://different.example' }]) {
    const broken = stubEditor(app, { ...invalid, transport: 'chat_completions' }, true)
    broken.mode.onValueChange('anthropic_messages')
    assert.ok(blocked(broken.changes[0]))
    assert.doesNotMatch(JSON.stringify([broken.url.value, broken.changes]), /fixture-private/)
    const repair = stubEditor(app, broken.changes[0])
    repair.url.onChange({ target: { value: 'https://' } })
    assert.ok(blocked(repair.changes[0]))
    repair.url.onChange({ target: { value: nativeStub.api } })
    assert.equal(blocked(repair.changes[1]), false)
  }
  for (const invalid of [{ transport: 'fixture-private' }, { transport: 'chat_completions', api_mode: 'codex_responses' }]) {
    const broken = stubEditor(app, { ...nativeStub, ...invalid }, true)
    broken.url.onChange({ target: { value: 'https://other.example' } })
    assert.ok(blocked(broken.changes[0]))
    assert.doesNotMatch(JSON.stringify([broken.mode, broken.changes]), /fixture-private/)
    const repair = stubEditor(app, broken.changes[0])
    repair.mode.onValueChange('anthropic_messages')
    assert.equal(blocked(repair.changes[0]), false)
  }
})

test('native api URL and discovery flags survive capture, nested redaction, target view and both exports unchanged', () => {
  const app = desktop()
  const raw = stubPack(nativeStub)
  const pack = app.capturePackFromConfig(raw, { name: raw.name, scope: raw.scope })
  const views = [pack, app.stripSecrets({ pack }).pack, app.computeTargetPackView(pack).pack,
    ...['yaml', 'json'].map(format => app.parsePackText(app.serializePack(pack, format)))]
  for (const view of views) {
    assert.deepEqual(view.providers, raw.providers)
    assert.deepEqual(app.validatePack(view), [])
  }
  assert.equal(app.buildStructuralDiff(stubPack(inspectedStub), pack).total_changes, 0)
})

test('explicit standalone provider and stub contexts retain native wire fields, never the inspected key mask', () => {
  const app = desktop()
  const live = structuredClone(inspectedStub)
  const wrapped = { providers: { demo: live } }
  for (const stub of [app.stripSecrets(wrapped).providers.demo, app.stripSecrets(wrapped.providers, 'providers').demo,
    app.stripSecrets(live, 'stub'), app.sanitizeProviderStubs(wrapped.providers).demo,
    app.normalizePack(stubPack(live)).providers.demo, app.computeTargetPackView(stubPack(live)).pack.providers.demo]) {
    assert.equal(stub.api, live.api)
    assert.equal(stub.transport, live.transport)
    assert.equal(Object.hasOwn(stub, 'key_env'), false)
    assert.deepEqual(stub.models, ['m'])
    assert.equal(stub.discover_models, false)
  }
  assert.deepEqual(live, inspectedStub)
  for (const format of ['yaml', 'json']) assert.doesNotMatch(app.serializePack(stubPack(live), format), /key_env|\*\*\*/)
  assert.equal(app.sanitizeProviderStubs({ demo: { ...nativeStub, key_env: 'DEMO_KEY' } }).demo.key_env, 'DEMO_KEY')
})

test('a model api is never a portable provider endpoint, even on a sparse or nested route', () => {
  const app = desktop()
  for (const api of ['fixture-private', 'openai', '${FIXTURE_KEY}', nativeStub.api]) {
    const input = { ...stubPack(nativeStub), scope: { ...stubScope, model: true }, model: { api } }
    for (const model of [app.stripSecrets({ api }), app.stripSecrets(input).model, app.normalizePack(input).model,
      app.stripSecrets({ auxiliary: { vision: { provider: 'demo', model: 'm', api } } }).auxiliary.vision]) {
      assert.notEqual(model.api, api)
    }
    assert.ok(app.validatePack(app.normalizePack(input)).some(issue => issue.path === 'model'))
    assert.equal(app.stripSecrets(input).providers.demo.api, nativeStub.api)
  }
})

test('only the direct stub wire is public, not adjacent keys or nested model credentials', () => {
  const app = desktop()
  const stub = { ...nativeStub, key: 'fixture-private', x_api_key: 'fixture-private',
    models: [{ id: 'm', api: 'fixture-private' }], headers: { Authorization: 'fixture-private' } }
  const input = stubPack(stub)
  for (const value of [app.stripSecrets(stub, 'stub'), app.stripSecrets(input), app.serializePack(input, 'json'),
    app.serializePack(input, 'yaml'), app.computeTargetPackView(input).pack]) {
    assert.doesNotMatch(JSON.stringify(value), /fixture-private/)
    assert.match(JSON.stringify(value), /provider\.example/)
  }
})

test('native URL and mode aliases resolve only in a stub and compare by destination, not spelling', () => {
  const app = desktop()
  const base_url = nativeStub.api
  const api_mode = 'chat_completions'
  const canonical = stubPack({ base_url, api_mode })
  for (const urlKey of ['api', 'url', 'base_url']) for (const modeKey of ['api_mode', 'transport']) {
    const stub = { [urlKey]: base_url, [modeKey]: api_mode }
    const pack = app.normalizePack(stubPack(stub))
    assert.deepEqual(pack.providers.demo, stub)
    assert.deepEqual(app.providerStubWire('demo', stub), { base_url, api_mode })
    assert.deepEqual(app.validatePack(pack), [])
    assert.equal(app.buildStructuralDiff(canonical, pack).total_changes, 0)
    assert.equal(app.buildStructuralDiff(stubPack({ base_url: 'https://other.example', api_mode }), pack).total_changes, 1)
  }
  assert.deepEqual(app.providerStubWire('demo', { api: '', url: base_url, api_mode: '', transport: api_mode }), { base_url, api_mode })
  assert.deepEqual(app.providerStubWire('demo', { api: base_url, url: base_url, base_url, api_mode, transport: api_mode }), { base_url, api_mode })
})

test('invalid and credential-bearing stub aliases never leak through standalone, nested, diff or export paths', () => {
  const app = desktop()
  const invalid = ['fixture-private', 'ftp://fixture-private.example', 'https://user:fixture-private@host.invalid/v1',
    'https://host.invalid?key=fixture-private', 'https://host.invalid/#fixture-private', 'https:///fixture-private',
    'https://host.invalid:99999/fixture-private', 'https://host.invalid\\fixture-private', 'https://host.invalid/\nfixture-private',
    { opaque: 'fixture-private' }]
  for (const field of ['api', 'url', 'base_url', 'transport', 'api_mode']) for (const value of invalid) {
    const stub = { [field]: value }
    const raw = stubPack(stub)
    const pack = app.normalizePack(raw)
    const views = [app.stripSecrets(stub, 'stub'), app.stripSecrets(raw.providers, 'providers'), app.stripSecrets({ raw }),
      app.sanitizeProviderStubs(raw.providers), pack, app.validatePack(pack), app.buildStructuralDiff(raw, app.normalizePack(stubPack(nativeStub))),
      app.serializePack(raw, 'json'), app.serializePack(raw, 'yaml')]
    assert.doesNotMatch(JSON.stringify(views), /fixture-private/, field)
    assert.ok(app.validatePack(pack).some(i => i.path === 'providers.demo' && i.severity === 'error'), field)
    assert.equal(app.providerStubWire('demo', stub), undefined)
  }
})

test('unsafe or conflicting stub aliases cannot fall through to an apparently valid alternative', () => {
  const app = desktop()
  for (const stub of [
    { api: 'openai', base_url: nativeStub.api }, { api: nativeStub.api, url: 'https://other.example' },
    { url: nativeStub.api, base_url: 'https://other.example' }, { ...nativeStub, api_mode: 'chat_completions', transport: 'codex_responses' },
    { ...nativeStub, transport: 'opaque' }, { ...nativeStub, endpoint_url: 'https://other.example' }
  ]) {
    assert.equal(app.providerStubWire('demo', stub), undefined)
    assert.ok(app.validatePack(app.normalizePack(stubPack(stub))).some(i => i.path === 'providers.demo' && i.severity === 'error'))
  }
  assert.equal(app.providerStubWire(google, { api: endpoint }), undefined)
  assert.equal(app.providerStubWire(google, { transport: 'codex_responses' }), undefined)
})

test('equivalent URL aliases are not rewritten; interpolation and ambiguous paths are not equivalent', () => {
  const app = desktop()
  const alias = 'https://PROVIDER.example:443/v1/'
  const stub = { ...nativeStub, url: alias, base_url: nativeStub.api }
  assert.deepEqual(app.providerStubWire('demo', stub), { base_url: nativeStub.api, api_mode: '' })
  const pack = app.normalizePack(stubPack(stub))
  assert.deepEqual(pack.providers.demo, stub)
  assert.equal(app.buildStructuralDiff(stubPack({ ...nativeStub, api: alias }), pack).total_changes, 0)
  assert.equal(app.providerStubWire('demo', { ...stub, url: 'https://provider.example/other/../v1' }), undefined)
  for (const key of ['api', 'url', 'base_url']) {
    const unsafe = { [key]: nativeStub.api + '/${FIXTURE_KEY}' }
    assert.equal(app.providerStubWire('demo', unsafe), undefined)
    assert.doesNotMatch(app.serializePack(stubPack(unsafe), 'json'), /FIXTURE_KEY/)
  }
})

test('detached inspected stubs survive the existing single-argument scrubber without granting model.api that exception', () => {
  const app = desktop()
  const expected = { ...nativeStub, transport: 'chat_completions', default_model: 'm', name: 'Demo' }
  assert.deepEqual(app.stripSecrets(inspectedStub), expected)
  assert.deepEqual(app.stripSecrets({ demo: inspectedStub }), { demo: expected })
  for (const config of [{ model: nativeStub }, { model: { ...nativeStub, default: 'm', provider: 'demo' } },
    { auxiliary: { vision: nativeStub } }, { extra_body: { nested: nativeStub } }]) {
    assert.ok(!JSON.stringify(app.stripSecrets(config)).includes(nativeStub.api))
  }
})

test('offline storage round trip keeps the named stub and never sends inspected key masks', async () => {
  const app = desktop()
  const disk = new Map()
  const ctx = { storage: { get: (key, fallback) => disk.get(key) ?? fallback, set: (key, value) => disk.set(key, structuredClone(value)) } }
  const sent = []
  const online = loadTransport({ request: async (method, params) => {
    assert.equal(method, 'plugin.fleet-model-matrix.save_pack')
    sent.push(structuredClone(params.pack))
    return { ok: true, pack: structuredClone(params.pack) }
  } })
  const offline = loadTransport({ request: async () => { throw Error('Gateway disconnected') } })
  for (const stub of [nativeStub, inspectedStub]) {
    const pack = app.normalizePack(stubPack(stub))
    const saved = await online.saveStoredPack(ctx, pack)
    const reopened = await offline.loadStoredPack(ctx, pack.name)
    const expected = stub === nativeStub ? nativeStub : { ...nativeStub, transport: 'chat_completions' }
    for (const copy of [sent.at(-1), saved, reopened]) assert.deepEqual(copy.providers, { demo: expected })
  }
  assert.equal(sent.length, 2)
})

test('a raw target view cannot forward a masked key from any route or a model api alongside a native stub', () => {
  const app = desktop()
  const route = { provider: 'demo', model: 'm', key_env: '***' }
  const raw = { ...stubPack(inspectedStub), scope: { ...stubScope, auxiliary: true, model: true, fallback_providers: true },
    model: { provider: 'demo', default: 'm', api: 'fixture-private', key_env: '***' },
    auxiliary: { vision: route }, fallback_providers: [route] }
  const view = app.computeTargetPackView(raw).pack
  assert.doesNotMatch(JSON.stringify(view), /fixture-private|key_env|\*\*\*/)
  assert.equal(view.providers.demo.api, nativeStub.api)
  assert.equal(raw.model.key_env, '***')
})

test('an explicit stub key mask on save or reopen is not a request to revive a cached symbolic key', async () => {
  const app = desktop()
  const local = app.normalizePack(stubPack({ ...inspectedStub, key_env: 'CACHED_KEY' }))
  const ctx = { storage: { get: (key, fallback) => fallback, set() {} },
    files: { readText: async () => ({ ok: true, text: JSON.stringify(local) }) } }
  for (const stub of [inspectedStub, { base_url: nativeStub.api, api_mode: inspectedStub.transport, key_env: '***' }]) {
    const remote = { ...local, title: 'remote', providers: { demo: stub } }
    const api = loadTransport({ request: async () => ({ ok: true, pack: remote }) })
    const reopened = await api.loadStoredPack(ctx, local.name)
    assert.equal(reopened.title, 'remote')
    assert.equal(Object.hasOwn(reopened.providers.demo, 'key_env'), false)
    const saved = await api.saveStoredPack(ctx, local)
    assert.equal(saved.title, 'remote')
    assert.equal(Object.hasOwn(saved.providers.demo, 'key_env'), false)
    assert.equal(local.providers.demo.key_env, 'CACHED_KEY')
  }
})
