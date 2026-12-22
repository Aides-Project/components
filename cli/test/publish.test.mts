import { test } from 'node:test'
import hosts from '../../conformance/host.json' with {type:'json'}
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { signed, signingKey, signingID } from '../../registry/sign.mts'
import { publish } from '../../registry/generate.mts'
import { verify, packagePath, lifetime, validatePayload } from '../../registry/verify.mts'
import { describe } from '../../registry/package.mts'
import { pointer, signedRequest, type Store, type Stored } from '../../registry/r2.mts'
import { folder, pack, sha256 } from '../lib/archive.mts'
import { resolveSource, toolsCommit } from '../../registry/sources.mts'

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
const resolve = async () => ({entry,zip,runID:75,toolsCommit})
const first = 'v1/snapshots/1.json'
function memory() {
  const objects = new Map<string,Stored>()
  const confirmed: string[] = []
  const store: Store = {
    async get(path) {return objects.get(path)},
    async put(path,bytes,etag) {
      if (objects.get(path)?.etag !== etag) return false
      if (etag) assert.equal(path,pointer)
      objects.set(path,{bytes,etag:sha256(bytes)})
      return true
    },
    async confirm(path,bytes) {
      assert.deepEqual(objects.get(path)?.bytes,bytes)
      confirmed.push(path)
    }
  }
  const run = (clock=now) => publish(store,signer,[source],resolve,clock)
  return {run,store,objects,confirmed}
}

test('signed publication verifies package and snapshot before current, deduplicates, renews and withdraws',async()=>{
  const {run,store,confirmed,objects} = memory()
  assert.equal((await run()).revision,1)
  const initial = objects.get(first)!.bytes
  assert.deepEqual(objects.get(pointer)?.bytes, initial)
  assert.deepEqual(confirmed,[packagePath(entry),first,pointer])
  assert.equal((await run()).changed,false)
  assert.equal((await run(()=>epoch+lifetime/2)).revision,2)
  const withdrawn = [{...source,paused:true,withdrawnThrough:'1.0.0'}]
  const clock = () => epoch+lifetime/2
  const remove = () => publish(store,signer,withdrawn,resolveSource,clock)
  assert.equal((await remove()).revision,3)
  assert.equal((await remove()).changed,false)
  assert.deepEqual(verify(objects.get(pointer)!.bytes,signer.keys,undefined,clock()).payload.entries,[])
  assert.deepEqual(objects.get(first)?.bytes,initial)
  assert.ok(objects.has(packagePath(entry)))
})
test('rotation verifies the previous signature with the retained key',async()=>{
  const {run,store,objects} = memory()
  await run()
  const fresh = key('future')
  await assert.rejects(publish(store,fresh,[source],resolve,now),/unknown key/)
  fresh.keys = {...fresh.keys,...signer.keys}
  assert.equal((await publish(store,fresh,[source],resolve,now)).revision,2)
  assert.equal(verify(objects.get(pointer)!.bytes,fresh.keys,undefined,epoch).keyId,'future')
})
test('worker interruptions and a losing compare-and-set never overwrite immutable objects',async()=>{
  const {run,store,objects} = memory()
  await assert.rejects(publish(store,signer,[source],resolve,now,async()=>{throw new Error('stale release')}),/stale/)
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
  assert.equal(objects.size,3)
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
  const candidate=async()=>({entry,zip,runID:75,toolsCommit})
  const {store,objects}=memory()
  await assert.rejects(publish(store,key(signingID),[origin],candidate,now),/require catalog v2/)
  assert.equal(objects.size,0)
  await assert.rejects(publish(store,signer,[origin],candidate,now),/require catalog v2/)
  const bytes=signed({schemaVersion:2,revision:1,entries:[entry],
    issuedAt:'2026-01-01T00:00:00Z',expiresAt:'2026-01-15T00:00:00Z'},signer,epoch)
  const {payload}=verify(bytes,signer.keys,undefined,epoch,2)
  assert.deepEqual(payload.entries,[entry])
  assert.equal(entry.minAidesVersion,'0.8.0')
  const check=(minAidesVersion:string)=>validatePayload({...payload,entries:[{...entry,minAidesVersion}]},epoch,2)
  for(const version of ['0.7.999','0.7.4'])
    assert.throws(()=>check(version),/require 0\.8\.0/)
  assert.throws(()=>check('0.8.0-beta.1'))
  for(const version of ['0.8.0','0.8.1','0.10.0','1.0.0']) assert.doesNotThrow(()=>check(version))
})
