const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./desktop-harness.cjs')
const route = { mode: 'local', connectionId: 'desk', profile: 'worker', targetProfile: 'worker' }
const worker = { ...route, route, key: 'desk::worker', handle: '@worker' }
const source = { ...worker, key: 'desk::studio', targetProfile: 'studio', route: { ...route, targetProfile: 'studio' } }
const scope = { auxiliary: true, model: false, delegation: false, providers: false, fallback_providers: false, moa: false }
const pack = { version: 1, name: 'example', scope, merge_mode: { auxiliary: 'patch' },
  auxiliary: { vision: { provider: 'deepseek', model: 'one' } }, model: { default: 'two', provider: 'openrouter' } }
function setup() {
  const calls = []
  const api = loadTransport({async requestProfile(dest, method, body) {
    calls.push({dest,method,body})
    if (!method.endsWith('.provider_access')) throw Error('unexpected call')
    return { ok: true, profile: 'worker', source: 'studio', providers: ['deepseek'],
      mechanism:'vault', action: body.action, mtime: body.action === 'preview' ? 12 : 13 }
  }})
  const info = { ok: true, tier: 'A', target: worker, mtime: 12, catalogProviders: [{slug:'deepseek',configured:false}] }
  const src = { ok:true, target:source, mtime:7 }
  const dec = { selected:true, skipPlanes:{} }
  return { api, calls, info, src, dec }
}

test('off, skipped and configured routes issue no access calls', async () => {
  const {api, calls, info, src, dec} = setup()
  for (const [opt, choice, dst] of [[false,dec,info], [true,{ ...dec, selected:false },info],
      [true,{...dec,skipPlanes:{auxiliary:true}},info], [true,dec,{...info,catalogProviders:[{slug:'deepseek',configured:true}]}]]) {
    assert.equal(await api.previewProviderAccess(opt,src,dst,pack,choice),undefined)
  }
  assert.deepEqual(calls,[])
})

test('only reviewed provider names cross RPC; consent is bound to exact source, target and revisions',async () => {
  const {api, calls, info, src, dec} = setup()
  const plan = await api.previewProviderAccess(true,src,info,pack,dec)
  assert.deepEqual(plan.providers,['deepseek'])
  assert.equal(calls.length,1)
  assert.deepEqual(calls[0].body,{ action:'preview', source:'studio',profile:'worker',providers:['deepseek'],source_mtime:7,expected_mtime:12 })
  assert.equal(await api.applyProviderAccess(plan,info,pack,dec,12),13)
  assert.deepEqual(calls[1].body,{...calls[0].body,action:'link',mechanism:'vault'})
  for (const altered of [{...info,mtime:18},{...info,target:{...worker,key:'desk::other'}}]) {
    await assert.rejects(api.applyProviderAccess(plan,altered,pack,dec,12))
  }
  await assert.rejects(api.applyProviderAccess(plan,info,pack,{...dec,skipPlanes:{auxiliary:true}},12))
  assert.equal(calls.length,2)
})

test('same-profile, unknown source, other machine or unavailable plugin cannot grant access', async () => {
  const {api, calls, info, src, dec} = setup()
  for (const from of [undefined,info,{...src,target:{...source,connectionId:'elsewhere'}}]) {
    await assert.rejects(api.previewProviderAccess(true,from,info,pack,dec))
  }
  await assert.rejects(api.previewProviderAccess(true,src,{...info,tier:'B'},pack,dec))
  assert.equal(calls.length,0)
})
function workflow({mechanism='env', changed=false, unavailable=false, failApply=false, failLink=false, failAccessAfterWrite=false, catalog={providers:[{slug:'deepseek', authenticated:true}]}} = {}) {
  const {info, src, dec} = setup()
  Object.assign(info, {lockedSections:[], preflightIssues:[], availableProfilesOnMachine:['worker'],
    rawConfig:{auxiliary:{vision:{provider:'deepseek',model:changed ? 'previous' : 'one'}}}})
  const steps = []
  const api = loadTransport({ async requestProfile(dest, method, body) {
    const step = body.action || method.split('.').pop()
    steps.push([step,body.expected_mtime])
    if (step === 'options') {
      assert.equal(body.profile,'worker')
      assert.equal(body.include_unconfigured,true)
      return catalog
    }
    if (step === 'preview_pack') {
      const rows = changed ? [{section:'auxiliary',path:'vision.model',before:'previous',after:'one'}] : []
      return {ok:true,mtime:12,diff:{added:[],removed:[],changed:rows,total_changes:rows.length}}
    }
    if (step === 'apply') {
      assert.equal(method,'plugin.fleet-model-matrix.provider_access')
      assert.equal(body.mechanism,mechanism)
      assert.deepEqual(body.providers,['deepseek'])
      assert.equal(body.profile,'worker')
      assert.equal(body.source,'studio')
      assert.equal(body.source_mtime,7)
      assert.ok(!JSON.stringify(body.write.pack).includes('accessPlan'))
      if (failLink) return {ok:false,code:'access_unavailable',detail:'Provider access unavailable. Model settings were not changed.'}
      if (failAccessAfterWrite) return {ok:true,verified:true,new_mtime:14,access_verified:false,snapshot_id:'before'}
      return {ok:true,verified:!failApply,new_mtime:15,access_verified:true,snapshot_id:'before'}
    }
    if (step === 'apply_pack') {
      assert.equal(body.pack.accessPlan,undefined)
      assert.ok(!JSON.stringify(body).includes('source_mtime'))
      return {ok:true,verified:!failApply,new_mtime:14,snapshot_id:'before'}
    }
    if ((unavailable && steps.length > 1) || (failLink && step==='link')) return {ok:false}
    return {ok:true,profile:'worker',source:'studio',providers:['deepseek'],mechanism,action:step,mtime:step==='link'?15:12}
  }})
  return {steps,run:async () => {
    const accessPlan = await api.previewProviderAccess(true,src,info,pack,dec)
    return api.pushPackToTarget({},info,pack,{...dec,accessPlan})
  }}
}

test('access-only push does not rewrite identical model settings', async () => {
  const w = workflow(), result = await w.run()
  assert.equal(result.status,'verified',result.message)
  assert.deepEqual(w.steps.map(x=>x[0]),['preview','preview','preview_pack','link','options'])
  assert.equal(w.steps.at(-2)[1],12)
})

test('stock-Hermes env, vault, and inherit mechanisms gate model writes atomically; pre-check failure never mutates models', async () => {
  for (const mechanism of ['env', 'vault', 'inherit']) {
    for (const failLink of [false, true]) {
      const w = workflow({changed:true, mechanism, failLink}), result = await w.run()
      assert.equal(result.status, failLink ? 'error' : 'verified', result.message)
      assert.deepEqual(w.steps.map(x=>x[0]), ['preview','preview','preview_pack','apply',...(failLink?[]:['options'])])
      if (failLink) { assert.equal(result.snapshotId, undefined); assert.match(result.message, /not changed/) }
      else assert.equal(result.newMtime, 15)
    }
  }
})

test('grant without confirmed authentication is not success, and an applied model retains recovery',async () => {
  const ok = {slug:'deepseek',authenticated:true}
  for (const changed of [true,false]) for (const catalog of [null,{}, {providers:[]},
      {providers:[{...ok,authenticated:false,configured:true}]}, {providers:[{slug:'deepseek',configured:true}]},
      {providers:[ok,ok]}, {providers:[ok],profile:'studio'}, {providers:[ok],complete:false}]) {
    const result = await workflow({changed,catalog}).run()
    assert.equal(result.status,'error')
    assert.notEqual(result.verified,true)
    assert.match(result.message,/not verified/i)
    if (changed) { assert.equal(result.writeVerified,true); assert.equal(result.snapshotId,'before') }
  }
})

test('lost permission stops the push; failed routing never links; failed post-write access preserves recovery', async () => {
  for (const flag of ['unavailable','failApply','failAccessAfterWrite']) {
    const w = workflow({changed:true,[flag]:true}), result = await w.run()
    assert.notEqual(result.status,'verified')
    if (flag === 'unavailable') assert.deepEqual(w.steps.map(x=>x[0]),['preview','preview'])
    if (flag !== 'failAccessAfterWrite') assert.ok(!w.steps.some(x=>x[0]==='options'))
    else { assert.equal(result.snapshotId,'before'); assert.match(result.message,/Model settings saved/) }
  }
})
test('use profile-scoped Hermes authentication flags, including missing and inherited access', async () => {
  let requested
  const api = loadTransport({ async requestProfile(dest, method, body) {
    if (method === 'model.options') {
      requested = body
      return { providers: [{slug:'deepseek',authenticated:false,configured:true},
        {slug:'google',authenticated:true}, {slug:'legacy',configured:false}] }
    }
    if (method.endsWith('.ping')) return {ok:true,profile:'worker'}
    if (method.endsWith('.inspect_profile')) return {ok:true,profile:'worker',mtime:12,routing_layer:'user',auxiliary:{}}
    return {}
  }})
  const info = await api.inspectTarget({...worker,reachable:true},{foreground:true})
  assert.ok(info.ok,info.error)
  assert.deepEqual(info.authenticatedProviders,['google'])
  assert.equal(requested.profile,'worker')
  assert.equal(requested.include_unconfigured,true)
  assert.notEqual(requested.explicit_only,true)
  const issues = api.evaluateTargetPreflight(info,pack,['worker'],{selected:true,skipPlanes:{}})
  assert.ok(issues.some(i=>i.code==='missing_credentials' && i.provider==='deepseek'))
  assert.ok(!issues.some(i=>i.provider==='openrouter'))
})

test('sign-ins and unknown providers never get submitted for linking, even in a mixed pack', async () => {
  const {api,info,src,dec,calls} = setup()
  info.catalogProviders.push({slug:'openai-codex',configured:false,auth_type:'oauth_external'})
  const mixed = {...pack,auxiliary:{...pack.auxiliary,compression:{provider:'openai-codex',model:'two'},
    title:{provider:'unknown-provider',model:'three'}}}
  const reviewed = await api.previewProviderAccess(true,src,info,mixed,dec)
  assert.deepEqual(reviewed.providers,['deepseek'])
  assert.deepEqual(calls[0].body.providers,['deepseek'])
  const none = await api.previewProviderAccess(true,src,{...info,catalogProviders:[]},mixed,dec)
  assert.equal(none,undefined)
  assert.equal(calls.length,1)
})
