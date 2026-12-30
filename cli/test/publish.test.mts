import { test } from 'node:test'
import hosts from '../../conformance/host.json' with {type:'json'}
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { signed, signingKey, signingID } from '../../registry/sign.mts'
import { protectedJob, assertPublisher, notification, publicHistory } from '../../registry/generate.mts'
import { publish, readHeads } from '../../registry/publish.mts'
import { verify, packagePath, lifetime, validatePayload } from '../../registry/verify.mts'
import { describe } from '../../registry/package.mts'
import { pointer as index, signedRequest, type Store, type Stored } from '../../registry/r2.mts'
import { folder, pack, sha256 } from '../lib/archive.mts'
import { resolveChannels, toolsCommit } from '../../registry/sources.mts'

const pointer = index(1)
const epoch = Date.parse('2026-01-01T00:00:00Z')
const now = () => epoch
function key(id:string) {
  const {publicKey,privateKey} = generateKeyPairSync('ed25519')
  const raw = publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64')
  const encoded = privateKey.export({type:'pkcs8',format:'der'}).toString('base64')
  assert.throws(()=>signingKey(encoded),/pinned/)
  return signingKey(encoded,id,{[id]:raw})
}
const signer = key('test')
const source = {id:'writing',repositoryID:123,category:'demo'}
const zip = pack(folder('examples/writing'))
const entry = describe(zip,{...source,commit:'0'.repeat(40)})
const legacy = {entry,zip,runID:75,toolsCommit}
const resolve = async () => ({1:legacy,2:legacy})
const first = 'v1/snapshots/1.json'
function memory() {
  const objects = new Map<string,Stored>()
  const confirmed: string[] = []
  const store: Store = {
    async get(path) {return objects.get(path)},
    async put(path,bytes,etag) {
      if (objects.get(path)?.etag !== etag) return false
      if (etag) assert.ok(path===pointer || path===index(2))
      objects.set(path,{bytes,etag:sha256(bytes)})
      return true
    },
    async confirm(path,bytes) {
      assert.deepEqual(objects.get(path)?.bytes,bytes)
      confirmed.push(path)
    }
  }
  const run = async (clock=now) => (await publish(store,signer,[source],resolve,clock))[0]
  return {run,store,objects,confirmed}
}

test('signed publication verifies package and snapshot before current, deduplicates, renews and withdraws',async()=>{
  const {run,store,confirmed,objects} = memory()
  assert.equal((await run()).revision,1)
  const initial = objects.get(first)!.bytes
  assert.deepEqual(objects.get(pointer)?.bytes, initial)
  assert.deepEqual(confirmed,[packagePath(entry),first,'v2/snapshots/1.json',pointer,index(2)])
  assert.equal((await run()).changed,false)
  assert.equal((await run(()=>epoch+lifetime/2)).revision,2)
  const withdrawn = [{...source,paused:true,withdrawnThrough:'1.0.0'}]
  const clock = () => epoch+lifetime/2
  const remove = async () => (await publish(store,signer,withdrawn,resolveChannels,clock))[0]
  assert.equal((await remove()).revision,3)
  assert.equal((await remove()).changed,false)
  assert.deepEqual(verify(objects.get(pointer)!.bytes,signer.keys,undefined,clock()).payload.entries,[])
  assert.deepEqual(objects.get(first)?.bytes,initial)
  assert.ok(objects.has(packagePath(entry)))
})
test('an untagged new registration blocks renewal before either catalog is written',async()=>{
  const {run,store,objects}=memory()
  await run()
  const before=new Map(objects)
  const pending={id:'pending',repositoryID:456,category:'demo'}
  const repo='Aides-Project/comp-pending'
  const sha='a'.repeat(64)
  const clock=()=>epoch+lifetime/2
  for (const tags of [[],[{name:'v1.0.0-rc',commit:{sha}}]]) {
    const get=async (path:string)=>{
      if (path==='/repos/'+repo) return {
        id:pending.repositoryID,full_name:repo,owner:{id:368857922,type:'Organization'},
        private:false,archived:false,fork:false,default_branch:'main'
      }
      if (path==='/repos/'+repo+'/branches/main') return {protected:true,commit:{sha}}
      if (path==='/repos/'+repo+'/tags?per_page=100&page=1') return tags
      throw new Error('Unexpected request '+path)
    }
    for (const v2 of [false,true]) {
      await assert.rejects(publish(store,signer,[source,pending],
        (s,prior)=>s.id===source.id ? resolve() : resolveChannels(s,prior,get),
        clock,undefined,{v2,requireLegacy:true}),/Source pending .*no stable release/)
      assert.deepEqual(objects,before)
    }
  }
  assert.equal((await run(clock)).revision,2)
})
test('rotation verifies the previous signature with the retained key',async()=>{
  const {run,store,objects} = memory()
  await run()
  const fresh = key('future')
  await assert.rejects(publish(store,fresh,[source],resolve,now),/unknown key/)
  fresh.keys = {...fresh.keys,...signer.keys}
  assert.equal((await publish(store,fresh,[source],resolve,now))[0].revision,2)
  assert.equal(verify(objects.get(pointer)!.bytes,fresh.keys,undefined,epoch).keyId,'future')
})
test('worker interruptions and a losing compare-and-set never overwrite immutable objects',async()=>{
  const {run,store,objects} = memory()
  let checks = 0
  await assert.rejects(publish(store,signer,[source],resolve,now,async()=>{if (++checks===2) throw new Error('stale release')}),/stale/)
  const original = objects.get(first)!.bytes
  assert.ok(!objects.has(pointer))
  const put = store.put
  let conflict = true
  store.put = async (path,...args) => {
    if (path===pointer && conflict) { conflict=false; return false }
    return put(path,...args)
  }
  assert.equal((await run(()=>epoch+60_000)).revision,1)
  assert.deepEqual(objects.get(pointer)?.bytes,original)
})
test('concurrent jobs make one change and stale notifications rescan',async()=>{
  const {run,objects} = memory()
  const results = await Promise.all([run(),run(),run()])
  assert.equal(results.filter(r=>r.changed).length,1)
  assert.equal(objects.size,5)
})
test('immutable conflict, invalid upstream and failed public read preserve previous pointer',async()=>{
  const {run,store,objects} = memory()
  objects.set(packagePath(entry),{bytes:Buffer.from('different'),etag:'other'})
  await assert.rejects(run(),/conflict/)
  assert.ok(!objects.has(pointer))
  objects.clear()
  await run()
  const before = objects.get(pointer)
  await assert.rejects(publish(store,signer,[source],async()=>{throw new Error('transport')},now),/transport/)
  store.confirm = async path => { if(path === 'v1/snapshots/2.json') throw new Error('cdn') }
  await assert.rejects(run(()=>epoch+lifetime/2),/cdn/)
  assert.deepEqual(objects.get(pointer),before)
})
test('R2 signs exact bucket, payload, cache policies and write conditions',()=>{
  const make = (path:string,etag?:string) => signedRequest(path,zip,etag,'a'.repeat(32),'example','test',new Date(epoch))
  const asset = make(packagePath(entry))
  assert.equal(asset.method,'PUT')
  assert.equal(asset.headers['if-none-match'],'*')
  assert.equal(asset.headers['content-type'],'application/zip')
  assert.match(asset.headers['cache-control'],/immutable/)
  assert.equal(asset.headers['x-amz-content-sha256'],sha256(zip))
  assert.match(asset.url,/\.r2\.cloudflarestorage\.com\/aides-registry\/packages\/writing\//)
  assert.match(asset.headers.authorization,/auto\/s3\/aws4_request.*if-none-match/)
  const index = make(pointer,'"1234"')
  assert.equal(index.headers['if-match'],'"1234"')
  assert.match(index.headers.authorization,/if-match/)
  assert.match(index.headers['cache-control'],/max-age=60,/)
  assert.throws(()=>make(packagePath(entry),'"1234"'))
  assert.throws(()=>make('v1/../other'))
})

test('recovery after expiry preserves the origin revision and still requires a fresh source scan',async()=>{
  const {run,objects,store} = memory()
  await run()
  const late = () => epoch+lifetime+1
  const original = objects.get(pointer)!.bytes
  assert.throws(()=>verify(original,signer.keys,undefined,late()),/expired/)
  await assert.rejects(publish(store,signer,[source],async()=>{throw new Error('unavailable')},late),/unavailable/)
  assert.deepEqual(objects.get(pointer)!.bytes,original)
  assert.equal((await run(late)).revision,2)
  assert.equal(verify(objects.get(pointer)!.bytes,signer.keys,undefined,late()).payload.revision,2)
  assert.throws(()=>verify(original,signer.keys,undefined,late()),/expired/)
})

test('Host operations survive signed test projection and stay out of the legacy production catalog',async()=>{
  const sample=hosts.find(v=>v.name==='service.read')!
  const manifest={id:'demo',name:'Demo',schemaVersion:1,minAidesVersion:sample.minimum,version:'1.0.0',
    connectors:[{id:'demo',name:'Demo',entry:'connector/demo.json'}]}
  const files=new Map([['component.json',Buffer.from(JSON.stringify(manifest))],
    ['connector/demo.json',Buffer.from(JSON.stringify({...sample.connector,resources:[{id:'extra'}]}))]])
  const zip=pack(files)
  const origin={...source,id:'demo'}
  const entry=describe(zip,{...origin,commit:'1'.repeat(40)})
  assert.deepEqual(entry.capabilities,[{connector:'demo',operation:'run',adapter:'host',effects:['read','outbound'],
    availability:['view','agent','widget'],resources:[],connection:'account',destination:'https://example.org'}])
  const candidate=async()=>({1:{entry,zip,runID:75,toolsCommit}})
  const {store,objects}=memory()
  await assert.rejects(publish(store,key(signingID),[origin],candidate,now),/Incompatible v1/)
  assert.equal(objects.size,0)
  await assert.rejects(publish(store,signer,[origin],candidate,now),/Incompatible v1/)
  await publish(store,signer,[origin],async()=>({2:{entry,zip,runID:75,toolsCommit}}),now)
  const {payload}=verify(objects.get(index(2))!.bytes,signer.keys,undefined,epoch,2)
  assert.deepEqual(verify(objects.get(pointer)!.bytes,signer.keys,undefined,epoch).payload.entries,[])
  assert.throws(()=>signed({...payload,schemaVersion:1},signer,epoch),/require catalog v2/)
  assert.deepEqual(payload.entries,[entry])
  assert.equal(entry.minAidesVersion,'0.8.0')
  const check=(minAidesVersion:string)=>validatePayload({...payload,entries:[{...entry,minAidesVersion}]},epoch,2)
  for(const version of ['0.7.999','0.7.4'])
    assert.throws(()=>check(version),/require 0\.8\.0/)
  assert.throws(()=>check('0.8.0-beta.1'))
  for(const version of ['0.8.0','0.8.1','0.10.0','1.0.0']) assert.doesNotThrow(()=>check(version))
})

test('both R2 pointer keys alone support conditional replacement and short caching',()=>{
  const make = (path:string,etag?:string) => signedRequest(path,zip,etag,'a'.repeat(32),'example','test',new Date(epoch))
  for (const channel of [1,2] as const) {
    const path = index(channel), archive = 'v'+channel+'/snapshots/42.json'
    assert.equal(make(path).headers['if-none-match'],'*')
    assert.equal(make(path,'"1234"').headers['if-match'],'"1234"')
    assert.match(make(path).headers['cache-control'],/max-age=60,/)
    assert.match(make(archive).headers['cache-control'],/immutable/)
    assert.throws(()=>make(archive,'"1234"'))
  }
  for (const path of ['v3/index.json','v2/snapshots/0.json','v2/index.json?x','v2/../v1/index.json'])
    assert.throws(()=>make(path))
})

test('credentialed commands require the official protected main identity',async()=>{
  const env = {GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'Aides-Project/components',GITHUB_REPOSITORY_ID:'1497383246',
    GITHUB_REPOSITORY_OWNER_ID:'368857922',GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true',
    GITHUB_SHA:'a'.repeat(40),GITHUB_EVENT_NAME:'workflow_dispatch'}
  const head = {protected:true,commit:{sha:env.GITHUB_SHA}}
  await assertPublisher(env,async()=>head)
  await assert.rejects(assertPublisher(env,async()=>({...head,protected:false})),/changed/)
  await assert.rejects(assertPublisher(env,async()=>({...head,commit:{sha:'d'.repeat(40)}})),/changed/)
  for (const name of Object.keys(env)) assert.throws(()=>protectedJob({...env,[name]:'invalid'}))
  for (const name of ['schedule','repository_dispatch','workflow_dispatch'])
    assert.doesNotThrow(()=>protectedJob({...env,GITHUB_EVENT_NAME:name}))
})

test('v2 opt-in, independent renewals and withdrawal never change immutable packages',async()=>{
  const {store,objects} = memory()
  const oldOnly = {v2:false,requireLegacy:false}
  await assert.rejects(readHeads(store,signer.keys,epoch),/Missing production v1/)
  const run = async (v2:boolean,time:number) => publish(store,signer,[source],resolve,()=>time,undefined,{v2,requireLegacy:true})
  await publish(store,signer,[source],resolve,now,undefined,oldOnly)
  assert.equal(objects.has(index(2)),false)
  const week = lifetime/2
  assert.deepEqual((await run(false,epoch+week)).map(e=>e.revision),[2])
  assert.deepEqual((await run(true,epoch+week+10000)).map(e=>e.revision),[2,1])
  assert.deepEqual((await run(true,epoch+2*week)).map(e=>e.revision),[3,1])
  assert.deepEqual((await run(true,epoch+2*week+10000)).map(e=>e.revision),[3,2])
  const withdrawn = {...source,paused:true,withdrawnThrough:'1.0.0'}
  await publish(store,signer,[withdrawn],resolveChannels,()=>epoch+2*week+20000)
  const heads = await readHeads(store,signer.keys,epoch+2*week+20000)
  for (const head of Object.values(heads)) assert.deepEqual(head.prior.payload.entries,[])
  assert.deepEqual(objects.get(packagePath(entry))?.bytes,zip)
})

test('retirement survives staggered v1/v2 renewals, preserves history and leaves other sources live',async()=>{
  const {store,objects}=memory()
  const retired={...source,retired:true as const,withdrawnThrough:entry.version}
  const sibling={id:'sibling',repositoryID:124,category:'demo'}
  const files=folder('examples/writing')
  files.set('component.json',Buffer.from(JSON.stringify({...JSON.parse(files.get('component.json')!.toString()),id:sibling.id})))
  const siblingZip=pack(files)
  const other={...legacy,zip:siblingZip,entry:describe(siblingZip,{...sibling,commit:'c'.repeat(40)})}
  await publish(store,signer,[sibling,source],async s=>s.id===sibling.id ? {1:other,2:other} : resolve(),now)
  const original=new Map(objects)
  const checked=async (s:typeof source)=>{
    assert.equal(s.id,sibling.id,'Retired repositories must never reach a resolver')
    return {1:other,2:other}
  }
  for (const bad of [{...retired,repositoryID:888},{...retired,withdrawnThrough:'0.9.9'}]) {
    await assert.rejects(publish(store,signer,[sibling,bad],checked,now),/replacement|floor below/)
    assert.deepEqual(objects,original)
  }
  const renew=(v2:boolean,at=epoch)=>publish(store,signer,[sibling,retired],checked,()=>at,undefined,{v2,requireLegacy:true})
  assert.deepEqual((await renew(false)).map(e=>e.revision),[2])
  assert.equal(objects.get(index(2)),original.get(index(2)))
  assert.deepEqual((await renew(true)).map(e=>e.revision),[2,2])
  assert.deepEqual((await renew(true)).map(e=>e.changed),[false,false])
  const later=epoch+lifetime/2
  assert.deepEqual((await renew(true,later)).map(e=>e.revision),[3,3])
  for(const channel of [1,2] as const) {
    const archived=objects.get('v'+channel+'/snapshots/1.json')!.bytes
    assert.deepEqual(archived,original.get(index(channel))!.bytes)
    const current=verify(objects.get(index(channel))!.bytes,signer.keys,undefined,later,channel)
    assert.deepEqual(current.payload.entries,[other.entry])
    assert.deepEqual(verify(archived,signer.keys,undefined,epoch,channel).payload.entries,[other.entry,entry])
  }
  assert.deepEqual(objects.get(packagePath(entry))?.bytes,zip)
})

test('swapped pointers, unmatched snapshots and unplanned removal block both writes',async()=>{
  const {store,objects,run} = memory()
  await run()
  const initial = new Map(objects)
  const v2 = index(2)
  objects.set(v2,objects.get(pointer)!)
  await assert.rejects(run(),/schema/)
  objects.set(v2,initial.get(v2)!)
  objects.set('v2/snapshots/1.json',initial.get(first)!)
  await assert.rejects(run(),/snapshot/)
  objects.set('v2/snapshots/1.json',initial.get(v2)!)
  await assert.rejects(publish(store,signer,[source],async()=>({1:legacy}),now),/Unplanned removal/)
  await assert.rejects(publish(store,signer,[source],async()=>({2:legacy}),now),/Unplanned removal/)
  assert.deepEqual(objects,initial)
})

test('both snapshots precede either pointer and a partial commit reuses the prepared v2 bytes',async()=>{
  const {run,store,objects} = memory()
  const put = store.put
  const second = 'v2/snapshots/1.json'
  store.put = async (path,...args) => {
    if (path===pointer) assert.ok(objects.has(second))
    if (path===index(2)) throw new Error('service unavailable')
    return put(path,...args)
  }
  await assert.rejects(run(),/service unavailable/)
  const committed = objects.get(pointer)
  const prepared = objects.get(second)
  assert.ok(committed && prepared)
  assert.equal(objects.has(index(2)),false)
  store.put = put
  const events = await publish(store,signer,[source],resolve,()=>epoch+60000)
  assert.deepEqual(events.map(e=>e.changed),[false,true])
  assert.deepEqual(objects.get(pointer),committed)
  assert.deepEqual(objects.get(index(2)),prepared)
  assert.equal(objects.size,5)
})

test('occupied v2 snapshot from the wrong channel is skipped and never replaced',async()=>{
  const {run,objects} = memory()
  await run()
  const slot = 'v2/snapshots/2.json', original = objects.get(first)!
  objects.set(slot,original)
  const time = epoch+lifetime/2
  await run(()=>time)
  assert.deepEqual(objects.get(slot),original)
  assert.equal(verify(objects.get(index(2))!.bytes,signer.keys,undefined,time,2).payload.revision,3)
  assert.equal(verify(objects.get(pointer)!.bytes,signer.keys,undefined,time).payload.revision,2)
})

test('preflight uses public history only and only v2 may bootstrap',async()=>{
  const {objects,run} = memory()
  await run()
  const publicRead: typeof fetch = async (url,options) => {
    assert.deepEqual(Object.keys(options!).sort(),['redirect','signal'])
    assert.equal(options!.redirect,'error')
    const u = new URL(String(url))
    assert.equal(u.origin,'https://registry.aides.dev')
    const bytes = objects.get(u.pathname.slice(1))?.bytes
    return bytes ? new Response(new Uint8Array(bytes)) : new Response('',{status:404})
  }
  const preflight = ()=>publicHistory(publicRead,signer.keys,epoch)
  assert.deepEqual(Object.keys(await preflight()),['1','2'])
  objects.delete('v2/snapshots/1.json')
  await assert.rejects(preflight(),/Missing public/)
  objects.delete(index(2))
  assert.deepEqual(Object.keys(await preflight()),['1'])
  objects.delete(pointer)
  await assert.rejects(preflight(),/Missing public/)
})

test('website receives v2 revision only after v2 is enabled and changed',async()=>{
  const {store} = memory()
  const initial = await publish(store,signer,[source],resolve,now,undefined,{v2:false,requireLegacy:false})
  assert.deepEqual(notification(initial)?.client_payload,{revision:1})
  const events = await publish(store,signer,[source],resolve,now)
  assert.deepEqual(notification(events)?.client_payload,{schemaVersion:2,revision:1})
  assert.equal(notification(await publish(store,signer,[source],resolve,now)),undefined)
})
