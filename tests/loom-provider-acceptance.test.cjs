// Independent behavior acceptance tests for the reported complaint:
// a pack saved from profile "security-ops" (no OpenRouter anywhere in it) is
// pushed to two existing destinations on the same machine: "default" and
// "admin". Uses the real Desktop transport through tests/desktop-harness.cjs
// with an offline mock host. No network, no live profiles, no credentials.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { buildSync } = require('esbuild')
const { loadTransport } = require('./desktop-harness.cjs')

const utils = { exports: {} }
const code = buildSync({ entryPoints: [require.resolve('../src-desktop/pack-utils.ts')],
  platform: 'node', bundle: true, write: false, format: 'cjs' }).outputFiles[0].text
require('node:vm').runInThisContext('(function(module){' + code + '\n})')(utils)
const { capturePackFromConfig, collectPackProviders } = utils.exports

const MACHINE = 'ops-box'
function dest(profile) {
  const route = { mode: 'local', connectionId: MACHINE, profile, targetProfile: profile }
  return { route, key: `${MACHINE}::${profile}`, connectionId: MACHINE, targetProfile: profile,
    handle: `@${profile}`, connectionLabel: 'Ops Box', reachable: true }
}
const DESTINATIONS = ['default', 'admin']

// The saved security-ops source routes. No openrouter anywhere, by design.
const SOURCE_SETTINGS = {
  model: { provider: 'anthropic', default: 'claude-opus-4-1' },
  auxiliary: { vision: { provider: 'anthropic', model: 'claude-haiku-4-1' } }
}
function sourcePack(settings = SOURCE_SETTINGS, name = 'security-ops') {
  return capturePackFromConfig(JSON.parse(JSON.stringify(settings)), { name, scope: { model: true } })
}
const sourceInfo = { ok: true, tier: 'A', target: dest('security-ops'), mtime: 9 }

function destPlanes(model = { provider: 'google', default: 'gemini-3-pro' }) {
  return { model, auxiliary: {}, delegation: {}, providers: {}, fallback_providers: [], moa: { presets: {} } }
}

// Offline host for inspect/preview flows. `specs` keys are destination
// profiles; each may override providers (model.options rows), full config,
// tier-A inspect reply, ping and modelOptions failure.
function app(specs) {
  const calls = []
  const api = loadTransport({ async requestProfile(route, method, params) {
    const profile = route.targetProfile || route.profile
    calls.push({ profile, method, params })
    const spec = specs[profile] || {}
    if (spec.unreachable) throw Error('offline test double: host error')
    if (method === 'config.get' && params.key === 'full') {
      if (spec.fullError) throw Error('unreadable')
      return { config: spec.full ?? destPlanes() }
    }
    if (method === 'config.get' && params.key === 'mtime') return { mtime: spec.mtime ?? 5 }
    if (method === 'config.get' && params.key === 'provider') {
      return spec.providerQuery === undefined ? {} : { provider: spec.providerQuery }
    }
    if (method === 'model.options') {
      if (spec.optionsError) throw Error('catalog unavailable')
      return { providers: spec.providers ?? [] }
    }
    if (method === 'runtime.describe') return {}
    if (method.endsWith('.ping')) return spec.noPlugin ? null : { ok: true, profile }
    if (method.endsWith('.inspect_profile')) {
      if (spec.noPlugin || spec.inspect === 'throw') throw Error('inspect failed')
      if (spec.inspect) return { ...spec.inspect, ok: true, profile }
      return { ok: true, profile, mtime: spec.mtime ?? 5, routing_layer: 'user', ...destPlanes() }
    }
    if (method.endsWith('.preview_pack') && params.pack.name === 'route-guard-check') return {
      ok: false, code: 'routing_credential_conflict',
      issues: [{ severity: 'error', code: 'invalid_route_binding', path: 'model.provider' }] }
    if (method.endsWith('.preview_pack')) return { ok: true, mtime: spec.mtime ?? 5,
      preview_after: { ...params.pack, ...(params.pack.moa ? { moa: { ...params.pack.moa,
        ...utils.exports.buildFlattenedMoaFields(params.pack.moa) } } : {}) },
      diff: { added: [], removed: [], changed: [
        { section: 'model', path: 'model.provider', before: 'google', after: 'anthropic' },
        { section: 'model', path: 'model.default', before: 'gemini-3-pro', after: 'claude-opus-4-1' }
      ], total_changes: 2 } }
    throw Error(`Method not found: ${method}`)
  } })
  return { calls, api }
}

const decision = { selected: true, skipPlanes: {} }

async function inspectAll(api, specs, opts = { foreground: true }) {
  const out = {}
  for (const profile of DESTINATIONS) out[profile] = await api.inspectTarget(dest(profile), opts)
  return out
}

test('security-ops saved pack names only its own providers (no openrouter)', () => {
  const pack = sourcePack()
  assert.deepEqual(collectPackProviders(pack), ['anthropic'])
  assert.equal(/openrouter/i.test(JSON.stringify(pack)), false,
    'the saved security-ops pack must not reference openrouter')
})

test('pushing to default and admin never references or injects openrouter', async () => {
  const { api, calls } = app({
    default: { providers: [{ slug: 'google', configured: true }, { slug: 'openrouter', configured: true }] },
    admin: { providers: [{ slug: 'google', authenticated: true }, { slug: 'openrouter', authenticated: true }] }
  })
  const pack = sourcePack()
  const infos = await inspectAll(api)
  for (const profile of DESTINATIONS) {
    const info = infos[profile]
    assert.equal(info.ok, true, `${profile} inspection failed: ${info.error}`)
    assert.equal(info.tier, 'A')
    const issues = api.evaluateTargetPreflight(info, pack, DESTINATIONS, decision)
    const openrouterIssues = issues.filter(i => i.provider === 'openrouter' || /openrouter/i.test(JSON.stringify(i)))
    assert.deepEqual(openrouterIssues, [], `openrouter leakage in ${profile} preflight`)
    await api.previewTargetChanges(info, pack, decision)
    const preview = calls.filter(c => c.profile === profile && c.method.endsWith('.preview_pack'))
      .filter(c => c.params.pack.name !== 'route-guard-check').at(-1)
    const sent = JSON.stringify(preview.params.pack)
    assert.equal(/openrouter/i.test(sent), false, `openrouter injected into ${profile} preview payload`)
    assert.equal(preview.params.pack.model.provider, 'anthropic',
      `saved provider must reach ${profile} unchanged`)
  }
})

test('a missing provider is flagged as itself, never remapped to a destination provider', async () => {
  const { api, calls } = app({
    admin: { providers: [{ slug: 'openrouter', authenticated: true, configured: true }] }
  })
  const info = await api.inspectTarget(dest('admin'), { foreground: true })
  assert.equal(info.ok, true, info.error)
  const issues = api.evaluateTargetPreflight(info, sourcePack(), DESTINATIONS, decision)
  const flagged = issues.filter(i => i.code === 'missing_credentials')
  assert.ok(flagged.some(i => i.provider === 'anthropic'),
    'anthropic must be flagged as unconfirmed on admin; got ' + JSON.stringify(flagged))
  assert.ok(!flagged.some(i => i.provider === 'openrouter'),
    'an available destination provider must not be reported as missing')
  assert.ok(!issues.some(i => i.provider && i.provider !== 'anthropic'),
    'no other provider id may appear in preflight output')
  await api.previewTargetChanges(info, sourcePack(), decision)
  const sent = calls.filter(c => c.method.endsWith('.preview_pack') && c.params.pack.name !== 'route-guard-check').at(-1)
  assert.equal(sent.params.pack.model.provider, 'anthropic',
    'a missing provider must never be silently rewritten to openrouter')
  assert.equal(sent.params.pack.auxiliary.vision.provider, 'anthropic')
})

test('inherited-only authentication evidence does not count the provider as usable', async () => {
  // SDK reports legacy configured:true (inherited from elsewhere) but an
  // explicit authenticated:false for the destination profile itself.
  const { api } = app({ admin: { providers: [{ slug: 'anthropic', configured: true, authenticated: false }] } })
  const info = await api.inspectTarget(dest('admin'), { foreground: true })
  assert.equal(info.ok, true, info.error)
  assert.ok(!info.authenticatedProviders.includes('anthropic'),
    'an explicitly unauthenticated row must never count as authenticated')
  const row = info.catalogProviders.find(p => p.slug === 'anthropic')
  assert.equal(row.configured, false)
  const issues = api.evaluateTargetPreflight(info, sourcePack(), DESTINATIONS, decision)
  assert.ok(issues.some(i => i.code === 'missing_credentials' && i.provider === 'anthropic'),
    'inherited-only access must still be flagged before the route counts as usable')
})

test('an unavailable provider catalog cannot silently confirm access', async () => {
  const { api } = app({
    default: { optionsError: true },
    admin: { optionsError: true }
  })
  const pack = sourcePack()
  for (const profile of DESTINATIONS) {
    const info = await api.inspectTarget(dest(profile), { foreground: true })
    assert.equal(info.ok, true, info.error)
    const issues = api.evaluateTargetPreflight(info, pack, DESTINATIONS, decision)
    assert.ok(issues.some(i => i.code === 'missing_credentials' && i.provider === 'anthropic'),
      `${profile}: without catalog data the tool must not treat anthropic as confirmed; got ` +
      JSON.stringify(issues))
    assert.equal(info.authenticatedProviders.includes('anthropic'), false)
  }
})

test('a partial or unreadable destination config is not treated as default or saved', async () => {
  const partialView = { full: { display: {}, voice: {} }, noPlugin: true, providerQuery: undefined }
  for (const [label, spec, opts] of [
    ['presentation-only full config', partialView, { foreground: true }],
    ['presentation-only quick source read', partialView, { foreground: true, quick: true }],
    ['unreadable full config', { fullError: true, noPlugin: true }, { foreground: true }],
    ['unreadable full config as quick source', { fullError: true, noPlugin: true }, { foreground: true, quick: true }],
    ['failed tier-A inspection', { inspect: 'throw' }, { foreground: true }]
  ]) {
    const { api } = app({ admin: spec })
    const info = await api.inspectTarget(dest('admin'), opts)
    assert.equal(info.ok, false, `${label} must not succeed as a usable destination/source`)
    assert.deepEqual(info.rawConfig, {}, `${label} must not hand out default settings as if saved`)
    assert.equal(info.authenticatedProviders.length, 0)
    const issues = api.evaluateTargetPreflight(info, sourcePack(), DESTINATIONS, decision)
    assert.ok(issues.some(i => i.severity === 'error'), `${label} must surface an error, not defaults`)
    await assert.rejects(api.previewTargetChanges(info, sourcePack(), decision),
      undefined, `${label} must not produce a change preview from a partial read`)
  }
  // A partial tier-A read (only the model plane) must not grow default planes
  // when captured; only what was actually read may be in scope.
  const { api, calls } = app({ admin: { inspect: { mtime: 5, model: destPlanes().model } } })
  const info = await api.inspectTarget(dest('admin'), { foreground: true })
  assert.equal(info.ok, true, info.error)
  const captured = capturePackFromConfig(info.rawConfig, { name: 'partial-check', scope: { model: true } })
  // Editor placeholders are not payloads. Inspect the wire representation.
  await api.previewTargetChanges(info, captured, decision)
  assert.equal(captured.scope.model, true)
  for (const plane of ['auxiliary', 'delegation', 'providers', 'fallback_providers', 'moa']) {
    assert.equal(captured.scope[plane], false, `unread plane ${plane} must stay out of scope`)
    assert.equal(Object.hasOwn(calls.filter(x => x.method.endsWith('.preview_pack')).at(-1).params.pack, plane), false, `unread plane ${plane} must not be invented`)
  }
})

test('after a failed provider setup the provider is never counted as working', async () => {
  const settings = {
    model: { provider: 'deepseek', default: 'deepseek-v4' },
    auxiliary: { vision: { provider: 'deepseek', model: 'deepseek-v4' } }
  }
  const pack = sourcePack(settings, 'security-ops-deepseek')
  const admin = dest('admin')
  const info = {
    ok: true, tier: 'A', target: admin, mtime: 12,
    catalogProviders: [{ slug: 'deepseek', configured: false }],
    authenticatedProviders: [], availableProfilesOnMachine: DESTINATIONS,
    lockedSections: [], preflightIssues: [], managedError: null, advancedDelegationActive: false,
    rawConfig: destPlanes({ provider: 'deepseek', default: 'old-chat' })
  }
  const steps = []
  const api = loadTransport({ async requestProfile(route, method, body) {
    const step = body?.action || method.split('.').pop()
    steps.push([step, body?.expected_mtime])
    assert.equal(route.targetProfile || route.profile, 'admin')
    if (step === 'preview_pack') {
      if (body.pack.name === 'route-guard-check') return {
        ok: false, code: 'routing_credential_conflict',
        issues: [{ severity: 'error', code: 'invalid_route_binding', path: 'model.provider' }] }
      return { ok: true, mtime: 12, preview_after: body.pack,
        diff: { added: [], removed: [], changed: [
          { section: 'model', path: 'model.default', before: 'old-chat', after: 'deepseek-v4' }
        ], total_changes: 1 } }
    }
    if (step === 'apply') {
      assert.ok(!JSON.stringify(body.write.pack).includes('source_mtime'),
        'saved model settings must not carry access bookkeeping')
      return { ok: true, verified: true, new_mtime: 14, access_verified: false, snapshot_id: 'snap-adm-1' }
    }
    if (step === 'preview') return { ok: true, profile: 'admin', source: 'security-ops',
      providers: ['deepseek'], mechanism: 'env', action: 'preview', mtime: 12 }
    throw Error('Method not found: ' + method)
  } })
  const plan = await api.previewProviderAccess(true, sourceInfo, info, pack, decision)
  assert.deepEqual(plan.providers, ['deepseek'])
  const result = await api.pushPackToTarget({}, info, pack, { ...decision, accessPlan: plan })
  assert.notEqual(result.status, 'verified',
    'a failed provider setup must never be reported as working: ' + JSON.stringify(result))
  assert.equal(result.status, 'error')
  assert.equal(result.snapshotId, 'snap-adm-1', 'recovery evidence must survive the failed setup')
  assert.match(result.message, /Provider access was not verified/)
  assert.deepEqual(steps.at(-1)[0], 'apply')

  // Re-inspection after the failed setup: the catalog still reports the
  // provider without credentials, so it must be flagged again — not counted.
  const issues = api.evaluateTargetPreflight({
    ...info, catalogProviders: [{ slug: 'deepseek', configured: false, authenticated: false }]
  }, pack, DESTINATIONS, decision)
  assert.ok(issues.some(i => i.code === 'missing_credentials' && i.provider === 'deepseek'),
    'a still unauthenticated provider must keep being flagged after a failed setup')

  // Even a row claiming legacy configured evidence plus explicit auth failure
  // must not round-trip into the authenticated list.
  const { api: recheck } = app({ admin: { providers: [{ slug: 'deepseek', configured: true, authenticated: false }] } })
  const again = await recheck.inspectTarget(admin, { foreground: true })
  assert.equal(again.ok, true, again.error)
  assert.ok(!again.authenticatedProviders.includes('deepseek'),
    'provider must not count as working while authentication still fails')
  assert.ok(recheck.evaluateTargetPreflight(again, pack, DESTINATIONS, decision)
    .some(i => i.code === 'missing_credentials' && i.provider === 'deepseek'))
})
