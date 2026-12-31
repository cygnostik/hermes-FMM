const assert = require('node:assert/strict')
const { test } = require('node:test')
const { loadTransport } = require('./desktop-harness.cjs')

const older = '2026-10-01T06:00:00.123001Z'
const newer = '2026-10-01T06:00:00.123002Z'
const model = { provider: 'google-ai-ultra', default: 'shared' }
const pack = (title, updated_at, extra = {}) => ({ version: 1, name: 'sample', title, updated_at,
  scope: { model: true, delegation: false, moa: false, auxiliary: false }, model, ...extra })
function store(local, remote, host = {}) {
  const files = new Map()
  const cached = new Map()
  if (local) {
    files.set('pack--sample.json', JSON.stringify(local))
    files.set('packs-index.json', JSON.stringify({ sample: local }))
  }
  const ctx = { storage: { get: (k, d) => cached.get(k) ?? d, set: (k, v) => cached.set(k, structuredClone(v)), remove: k => cached.delete(k) },
    files: { readText: async (_, k) => ({ ok: files.has(k), text: files.get(k) }),
      writeText: async (_, k, v) => { files.set(k, v); return { ok: true } },
      trash: async (_, k) => ({ ok: files.delete(k) }) } }
  const api = loadTransport({ request: async method => method.endsWith('list_packs') ? { ok: true, profile: 'default', packs: [remote] } : { ok: true, profile: 'default', pack: remote }, ...host })
  return { cached, ctx, files, list: () => api.listStoredPacks(ctx), load: (name = 'sample') => api.loadStoredPack(ctx, name),
    save: value => api.saveStoredPack(ctx, value), remove: (name = 'sample') => api.deleteStoredPack(ctx, name) }
}

test('list and open choose the same real revision before normalization; server wins ties, missing and invalid dates', async () => {
  const stale = { provider: 'openai-codex', default: model.default, api_key: '${OLD_KEY}', api_mode: 'codex_responses' }
  for (const [a, b, expected] of [[older, newer, 'server'], [newer, older, 'desktop'], [newer, newer, 'server'],
    ['2026-10-01T07:00:00+02:00', older, 'server'], [undefined, older, 'server'], ['invalid', older, 'server'],
    [undefined, undefined, 'server'], [older, undefined, 'desktop']]) {
    const app = store(pack('desktop', a, { model: stale }), pack('server', b))
    assert.equal((await app.list())[0].title, expected)
    const loaded = await app.load()
    assert.equal(loaded.title, expected)
    assert.deepEqual(loaded.model, expected === 'server' ? model : stale)
  }
})

test('newer backend content keeps only compatible symbolic references, never stale destinations or siblings', async () => {
  const vision = { provider: 'custom:vision', model: 'same', base_url: 'https://example.invalid/v1' }
  const make = (title, time, slot, hint) => pack(title, time, { scope: { auxiliary: true, moa: false, delegation: false },
    auxiliary: { vision: slot }, source_hint: hint })
  const local = make('desktop', older, { ...vision, api_key: '${VISION_KEY}', timeout: 23 }, '@source')
  const loaded = await store(local, make('server', newer, vision)).load()
  assert.equal(loaded.title, 'server')
  assert.equal(loaded.source_hint, '@source')
  assert.deepEqual(loaded.auxiliary.vision, { ...vision, api_key: '${VISION_KEY}' })
  for (const patch of [{ model: 'other' }, { provider: 'custom:other' }, { base_url: 'https://new.invalid' },
    { api_mode: 'chat_completions' }, { api_key: '${SERVER_KEY}' }]) {
    const fresh = { ...vision, ...patch }
    const next = await store(local, make('server', newer, fresh)).load()
    assert.deepEqual(next.auxiliary.vision, fresh)
  }
  const other = await store(local, make('server', newer, vision, '@different')).load()
  assert.equal(other.source_hint, '@different')
  assert.deepEqual(other.auxiliary.vision, vision)
})

test('blank redactions and equivalent aliases can recover env references, but a changed origin or stub cannot', async () => {
  const api = 'https://lab.invalid/v1'
  const route = { provider: 'custom:lab', default: 'one' }
  const scope = { model: true, providers: true, delegation: false, auxiliary: false, moa: false }
  const local = pack('local', older, { scope, created_at: older, model: { ...route, api_key: '${MODEL_KEY}' },
    providers: { lab: { api, transport: 'chat_completions', key_env: 'LAB_KEY' } } })
  const server = pack('remote', newer, { scope, created_at: older, model: { ...route, api_key: '' },
    providers: { lab: { base_url: api, api_mode: 'chat_completions' } } })
  const loaded = await store(local, server).load()
  assert.equal(loaded.model.api_key, '${MODEL_KEY}')
  assert.equal(loaded.providers.lab.key_env, 'LAB_KEY')
  assert.equal(loaded.providers.lab.api, undefined)
  for (const change of [{ created_at: newer }, { providers: { lab: { url: 'https://new.invalid' } } }]) {
    const next = await store(local, { ...server, ...change }).load()
    assert.doesNotMatch(JSON.stringify(next), /MODEL_KEY|LAB_KEY/)
  }
})

test('backend rejection or invalid import leaves both the pack and the index untouched', async () => {
  for (const request of [async () => ({ ok: false, detail: 'Rejected by policy' }), async () => { throw Error('Rejected by policy') },
    async () => ({ code: 'save_error', detail: 'Rejected by policy' }), async () => { throw Error('Rejected by policy: offline save disabled') }]) {
    const app = store(pack('original', older), null, { request })
    const before = new Map(app.files)
    await assert.rejects(app.save(pack('rejected', newer)), /Rejected by policy/)
    assert.deepEqual(app.files, before)
    assert.equal(app.cached.size, 0)
  }
  const app = store(null, null, { request: async () => { throw Error('Method not found') } })
  await assert.rejects(app.save(pack('invalid', newer, { model: { ...model, api_mode: 'codex_responses' } })), /model|route|provider/i)
  assert.equal(app.files.size, 0)
  assert.equal(app.cached.size, 0)
})

test('server save revision is mirrored only after acceptance; explicit offline and absent-method fallback remain usable', async () => {
  const canonical = pack('canonical', newer)
  const app = store(null, canonical)
  assert.equal((await app.save(pack('draft', older))).updated_at, newer)
  assert.equal(JSON.parse(app.files.get('pack--sample.json')).title, canonical.title)
  assert.equal(JSON.parse(app.files.get('packs-index.json')).sample.updated_at, newer)
  for (const message of ['Gateway disconnected', 'Method not found']) {
    const offline = store(null, null, { request: async () => { throw Error(message) } })
    await offline.save(pack('offline', older))
    assert.equal((await offline.load()).title, 'offline')
    assert.equal((await offline.list())[0].title, 'offline')
  }
})

test('a profile switch while the server processes a save cannot seed the other profile’s cache', async () => {
  let profile = 'one'
  const app = store(null, null, { state: { profile: { get: () => profile } }, request: async (_, { pack }) => {
    profile = 'two'
    return { ok: true, pack }
  } })
  await assert.rejects(app.save(pack('one', older)), /profile changed/)
  assert.equal(app.files.size, 0)
  assert.equal(app.cached.size, 0)
})

test('a disconnected local save is scoped by connection and profile, including on a shared desktop cache', async () => {
  let profile = 'worker', connection = 'one'
  const app = store(null, null, { state: { profile: { get: () => profile }, connectionId: { get: () => connection } },
    request: async () => { throw Error('Method not found') } })
  await app.save(pack('first', older, { model: { ...model, api_key: '${LOCAL_ONLY}' } }))
  profile = 'other'
  assert.equal(await app.load(), null)
  assert.deepEqual(await app.list(), [])
  await app.save(pack('second', newer))
  profile = 'worker'
  connection = 'two'
  assert.equal(await app.load(), null)
  connection = 'one'
  assert.equal((await app.load()).title, 'first')
})

const offline = (connectionId, profile) => ({
  state: { connectionId: { get: () => connectionId }, profile: { get: () => profile } },
  request: async () => { throw Error('-32601') }
})

test('local/default owns the original flat files and legacy fallback paths even with SDK atoms', async () => {
  for (const id of ['local', null]) {
    const app = store(pack('legacy', older), null, offline(id, 'default'))
    assert.equal((await app.list())[0]?.title, 'legacy')
    assert.equal((await app.load())?.title, 'legacy')
    await app.save(pack('edited', newer))
    assert.deepEqual([...app.files.keys()].sort(), ['pack--sample.json', 'packs-index.json'])
    assert.equal(JSON.parse(app.files.get('pack--sample.json')).title, 'edited')
    app.files.clear()
    assert.equal(app.cached.get('files_fallback:packs/index.json').sample.title, 'edited')
    assert.equal((await app.load()).title, 'edited')
  }
})

test('a preset named index has an independent body in both mirrors, including on delete', async () => {
  const app = store(pack('other', older), null, { request: undefined })
  await app.save(pack('body', newer, { name: 'index' }))
  assert.equal(JSON.parse(app.files.get('pack--index.json')).title, 'body')
  assert.equal(app.cached.get('files_fallback:pack--index.json').title, 'body')
  assert.deepEqual((await app.list()).map(v => v.name).sort(), ['index', 'sample'])
  assert.equal((await app.load('index')).title, 'body')
  await app.remove('index')
  assert.equal(await app.load('index'), null)
  assert.deepEqual(Object.keys(JSON.parse(app.files.get('packs-index.json'))), ['sample'])
  assert.equal((await app.load()).title, 'other')
})

test('non-default owners never read legacy storage or REST and use exact bounded native filenames', async () => {
  const { createHash } = require('node:crypto')
  for (const [connectionId, profile] of [['local', 'worker'], ['remote', 'default'], ['長い/接続-%'.repeat(80), 'MiXeD-名']]) {
    const app = store(pack('wrong', older), null, offline(connectionId, profile))
    app.cached.set('files_fallback:packs/index.json', { sample: pack('wrong cache', newer) })
    app.cached.set('files_fallback:packs/sample.json', pack('wrong cache', newer))
    const reads = []
    const { readText } = app.ctx.files
    app.ctx.files.readText = (dir, key) => { reads.push(key); return readText(dir, key) }
    app.ctx.rest = async () => { reads.push('rest'); return { ok: true, pack: pack('wrong', newer) } }
    assert.equal(await app.load(), null)
    assert.deepEqual(await app.list(), [])
    const name = 'a'.repeat(64)
    await app.save(pack('isolated', newer, { name }))
    const digest = createHash('sha256').update(JSON.stringify({ connectionId, profile })).digest('hex').slice(0, 40)
    const prefix = `v2-${digest}--`
    assert.ok(reads.every(key => key.startsWith(prefix)))
    assert.ok(app.files.has(`${prefix}packs-index.json`))
    assert.ok(app.files.has(`${prefix}pack--${name}.json`))
    assert.ok([...app.files.keys()].every(key => /^[a-zA-Z0-9._-]{1,128}$/.test(key)))
    app.cached.clear()
    assert.equal((await app.load(name)).title, 'isolated')
    assert.deepEqual((await app.list()).map(v => v.name), [name])
  }
})

test('invalid preset paths never reach native storage or RPC', async () => {
  const calls = []
  const app = store(null, null, { request: async method => calls.push(method) })
  app.ctx.files.readText = async (_, k) => calls.push(k)
  for (const name of ['../index', 'a/b', 'invalid%20', 'x'.repeat(65)]) {
    await assert.rejects(app.load(name), /name/i)
    await assert.rejects(app.remove(name), /name/i)
  }
  assert.deepEqual(calls, [])
})

test('the actual body wins over stale disk and misleading index timestamps after native write failure', async () => {
  const app = store(pack('stale', older), null, offline('local', 'default'))
  app.ctx.files.writeText = async () => ({ ok: false })
  await app.save(pack('memory', newer))
  app.files.set('packs-index.json', JSON.stringify({ sample: pack('wrong', '2099-01-01'), ghost: { name: 'ghost' } }))
  assert.equal((await app.load())?.title, 'memory')
  assert.deepEqual((await app.list()).map(item => item.title), ['memory'])
  app.files.set('pack--sample.json', JSON.stringify(pack('new file', '2098-01-01')))
  assert.equal((await app.load()).title, 'new file')
  assert.equal((await app.list())[0].title, 'new file')
})

test('failed, ambiguous and wrong-owner server mutations never update local mirrors', async () => {
  for (const outcome of [null, {}, { ok: false }, { ok: true, partial: true }, { ok: true, blocked: true },
    { ok: true, profile: 'other' }, { ok: true, connection_id: 'elsewhere' }, new Error('Permission denied: method not found'),
    Object.assign(new Error('Gateway disconnected'), { code: 403 }), Object.assign(new Error('Forbidden'), { code: -32601 })]) {
    const app = store(pack('original', older), null, { request: async () => {
      if (outcome instanceof Error) throw outcome
      return outcome && { pack: pack('rejected', newer), deleted: true, ...outcome }
    } })
    const before = new Map(app.files)
    await assert.rejects(app.save(pack('draft', newer)))
    await assert.rejects(app.remove())
    assert.deepEqual(app.files, before)
    assert.equal(app.cached.size, 0)
  }
})

test('rejected RPC errors cannot impersonate a transport outage or missing method', async () => {
  for (const err of [Object.assign(Error('Gateway disconnected'), { ok: false }),
    Object.assign(Error('Method not found'), { blocked: true }), Object.assign(Error('Offline'), { timed_out: true }),
    Object.assign(Error('Method not found'), { code: -32601, detail: 'Permission denied' })]) {
    const app = store(pack('original', older), null, { request: async () => { throw err } })
    const before = new Map(app.files)
    await assert.rejects(app.save(pack('draft', newer)))
    await assert.rejects(app.remove())
    assert.deepEqual(app.files, before)
    assert.equal(app.cached.size, 0)
  }
})

test('only confirmed mutations can replace an offline copy, and wrong-owner reads do not supply bindings', async () => {
  const local = pack('local', older)
  for (const reply of [{ ok: true }, { ok: true, pack: pack('no revision') },
    { ok: true, pack: pack('other name', newer, { name: 'other' }) }]) {
    const app = store(local, null, { request: async () => reply })
    await assert.rejects(app.save(local))
    await assert.rejects(app.remove())
    assert.equal(app.cached.size, 0)
  }
  const wrong = pack('other', newer, { model: { ...model, key_env: 'WRONG_OWNER' } })
  const app = store(local, null, { request: async () => ({ ok: true, profile: 'other', pack: wrong, packs: [wrong] }) })
  assert.deepEqual((await app.list()).map(row => row.title), ['local'])
  assert.deepEqual((await app.load()).model, model)
})

test('a confirmed deletion is not resurrected by a failed native trash or stale disk index', async () => {
  const app = store(pack('old', older), null, { request: async method => {
    if (method.endsWith('delete_pack')) return { ok: true, profile: 'default', deleted: true }
    throw Error('Gateway disconnected')
  } })
  app.ctx.files.writeText = app.ctx.files.trash = async () => ({ ok: false })
  await app.remove()
  assert.equal(await app.load(), null)
  assert.deepEqual(await app.list(), [])
  app.files.set('pack--sample.json', JSON.stringify(pack('new revision', newer)))
  assert.equal((await app.load()).title, 'new revision')
})

test('last-used preset names belong to their connection and profile, not the shared desktop', () => {
  const { ctx, cached } = store(null, null)
  cached.set('active_pack_name', 'legacy')
  const other = loadTransport(offline('remote', 'default'))
  assert.equal(other.getStoredActivePackName(ctx), '')
  other.setStoredActivePackName(ctx, 'remote-preset')
  assert.equal(other.getStoredActivePackName(ctx), 'remote-preset')
  assert.equal(loadTransport(offline('remote', 'other')).getStoredActivePackName(ctx), '')
  assert.equal(loadTransport(offline('local', 'default')).getStoredActivePackName(ctx), 'legacy')
})

test('save sends portable routes only; local bindings survive a confirmed compatible reply', async () => {
  const sent = []
  const app = store(null, null, { request: async (_, params) => { sent.push(params.pack); return { ok: true, profile: 'default', pack: params.pack } } })
  const local = pack('bindings', older, { scope: { model: true, providers: true, delegation: false, auxiliary: false, moa: false },
    model: { provider: 'custom:lab', default: 'one', api_key: '${DESKTOP_KEY}', api_key_env: 'DESKTOP_ALIAS',
      extra_body: { key_env: '***', access_token: 'fixture-private' } },
    providers: { lab: { api: 'https://lab.invalid/v1', key_env: 'LAB_KEY' } } })
  const saved = await app.save(local)
  assert.doesNotMatch(JSON.stringify(sent), /key_env|DESKTOP_|LAB_KEY|\*\*\*|fixture-private/)
  assert.equal(sent[0].providers.lab.api, local.providers.lab.api)
  assert.equal(saved.providers.lab.key_env, 'LAB_KEY')
  assert.equal(saved.model.api_key, '${DESKTOP_KEY}')
  assert.equal(saved.model.api_key_env, 'DESKTOP_ALIAS')
  assert.equal(local.model.extra_body.key_env, '***')
})
