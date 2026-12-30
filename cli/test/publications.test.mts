import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync} from 'node:crypto'
import {folder,pack} from '../lib/archive.mts'
import {describe} from '../../registry/package.mts'
import {verifiedPublications, publicReceipts, receiptJob, type Receipt} from '../../registry/publications.mts'
import {signed} from '../../registry/sign.mts'
import {packagePath,verify, type Entry, type Channel} from '../../registry/verify.mts'
import {origin,pointer,snapshot} from '../../registry/r2.mts'

const {publicKey,privateKey} = generateKeyPairSync('ed25519')
const keys = {test:publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64')}
const signer = {keyId:'test',keys,privateKey}
const day = 86400_000
const now = Date.parse('2026-12-26T12:00:00Z')
const date = (at:number)=>new Date(at).toISOString().replace('.000Z','Z')
const source = {id:'writing',category:'demo',repositoryID:71}

function fixture() {
  const objects = new Map<string,Buffer>()
  const commits = new Map<string,string>()
  const repo = {id:source.repositoryID,full_name:'Aides-Project/comp-writing',owner:{type:'Organization',id:368857922},
    fork:false,private:false,is_template:false,archived:false,default_branch:'main'}
  function add(version:string,letter:string) {
    const files = folder('examples/writing')
    const manifest = JSON.parse(files.get('component.json')!.toString())
    files.set('component.json',Buffer.from(JSON.stringify({...manifest,version})))
    const zip = pack(files)
    const entry = describe(zip,{...source,commit:letter.repeat(64)})
    commits.set(version,entry.commit)
    objects.set(packagePath(entry),zip)
    return entry
  }
  function publish(channel:Channel,revision:number,entries:Entry[],at=now-day,live=true): Receipt {
    const doc = signed({schemaVersion:channel,revision,entries,issuedAt:date(at),expiresAt:date(at+2*day)},signer,at)
    if (live) objects.set(pointer(channel),doc)
    objects.set(snapshot(channel,revision),doc)
    const {digest}=verify(doc,keys,undefined,at,channel)
    return {schemaVersion:channel,revision,digest,publishedAt:date(at+1000),runID:revision+10}
  }
  const reads:string[] = []
  const request = async (url:string | URL | Request,init?:RequestInit)=>{
    assert.equal(init?.redirect,'error')
    assert.equal(init?.credentials,'omit')
    assert.equal(init?.headers,undefined)
    assert.ok(String(url).startsWith(origin))
    const path = String(url).slice(origin.length)
    const bytes = objects.get(path)
    reads.push(path)
    return bytes ? new Response(new Uint8Array(bytes),{headers:{'Last-Modified':date(now-day+1000)}}) : new Response(null,{status:404})
  }
  const get = async (path:string)=>{
    const root = '/repos/' + repo.full_name
    if (path === root) return repo
    if (path === root + '/branches/main') return {protected:true}
    if (path.startsWith(root + '/git/ref/tags/v')) {
      const version = path.split('/v').at(-1)!
      return {ref:'refs/tags/v' + version,object:version === '1.0.0' ? {type:'tag',sha:'c'.repeat(40)} : {type:'commit',sha:commits.get(version)}}
    }
    if (path.startsWith(root + '/git/tags/')) {
      return {sha:'c'.repeat(40),object:{type:'commit',sha:commits.get('1.0.0')}}
    }
    throw new Error('Unexpected read at ' + path)
  }
  const entry = add('1.0.0','a')
  const receipts:Receipt[] = [publish(1,1,[entry]),publish(2,1,[entry])]
  const options = {keys,request,get,now,sources:[source],receipts}
  return {objects,entry,receipts,reads,commits,publish,add,repo,options,scan:()=>verifiedPublications(options)}
}

test('public changed event must match a live, signed, byte-identical public snapshot',async()=>{
  const f=fixture(), event={...f.receipts[0],changed:true}
  assert.deepEqual(await publicReceipts([event],event.runID,f.options),[f.receipts[0]])
  assert.deepEqual(await publicReceipts([{...event,changed:false}],event.runID,f.options),[])
  await assert.rejects(publicReceipts([{...event,digest:'f'.repeat(64)}],event.runID,f.options),/not publicly confirmed/)
  f.objects.set(snapshot(1,1),f.objects.get(pointer(2))!)
  await assert.rejects(publicReceipts([event],event.runID,f.options),/snapshot/)
  await assert.rejects(f.scan,/snapshot/)
  f.objects.delete(pointer(1))
  await assert.rejects(f.scan,/lookup failed/)
})

test('cross-channel duplicates and renewals retain the first confirmed activation and fetch one ZIP',async()=>{
  const f=fixture()
  const prior=f.publish(1,1,[f.entry],now-6*day,false)
  f.receipts[0]=prior
  f.publish(1,2,[f.entry])
  const result=await f.scan()
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.entries,[{...f.entry,current:true,publishedAt:prior.publishedAt}])
  assert.equal(f.reads.filter(p=>p.endsWith('.zip')).length,1)
  f.receipts[0]={...prior,digest:'0'.repeat(64)}
  await assert.rejects(f.scan,/signed history/)
  f.receipts[0]={...prior,revision:3}
  await assert.rejects(f.scan,/rollback/)
})

test('expired heads cannot stand in for publication, arbitrary staged snapshots never count',async()=>{
  const f=fixture()
  f.publish(2,2,[f.add('2.0.0','d')],now-day,false)
  const {entries}=await f.scan()
  assert.deepEqual(entries.map(e=>e.version),['1.0.0'])
  assert.ok(!f.reads.includes(snapshot(2,2)))
  f.receipts[1]=f.publish(2,1,[f.entry],now-4*day)
  await assert.rejects(f.scan,/expired/)
})

test('tampering, replacement, moved tags, pending sources and conflicting signed editions are isolated',async()=>{
  for (const mutate of [
    f=>f.objects.get(packagePath(f.entry))![0] ^= 1,
    f=>f.commits.set('1.0.0','e'.repeat(64)),
    f=>f.repo.id++,f=>f.repo.owner.id++,f=>f.repo.archived=true,f=>f.options.sources=[],
    f=>f.receipts[1]=f.publish(2,1,[{...f.entry,commit:'d'.repeat(64)}]),
    f=>f.receipts[1]=f.publish(2,1,[{...f.entry,digest:'b'.repeat(64)}]),
    f=>f.receipts.splice(0,2,...([1,2] as const).map(c=>f.publish(c,1,[{...f.entry,name:'Incorrect projection'}])))
  ] as ((f:ReturnType<typeof fixture>)=>unknown)[]) {
    const f=fixture()
    mutate(f)
    const result=await f.scan()
    assert.deepEqual(result.entries,[])
    assert.equal(result.problems.length,1)
  }
})

test('withdrawal with a blocked ZIP can only mark a historical version, including during a pause',async()=>{
  const f=fixture()
  f.publish(1,2,[])
  f.publish(2,2,[])
  f.objects.delete(packagePath(f.entry))
  const sources=[{...source,withdrawnThrough:f.entry.version,paused:true}]
  const result=await verifiedPublications({...f.options,sources})
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.entries,[{...f.entry,publishedAt:f.receipts[0].publishedAt,withdrawn:true,paused:true,current:false}])
  assert.ok(!f.reads.some(p=>p.endsWith('.zip')))
})

test('Retired history retains activation proof and checks its identity without consulting an archived repository',async()=>{
  const f=fixture()
  f.publish(1,2,[])
  f.publish(2,2,[])
  f.repo.archived=true
  f.objects.delete(packagePath(f.entry))
  const retired={...source,withdrawnThrough:f.entry.version,retired:true as const}
  const scan=(s=retired)=>verifiedPublications({...f.options,sources:[s],
    get:async()=>assert.fail('No repository, branch or tag lookup')})
  const checked=await scan()
  assert.deepEqual(checked.problems,[])
  assert.deepEqual(checked.entries,[])
  assert.deepEqual(checked.receipts,f.receipts)
  assert.ok(!f.reads.some(p=>p.endsWith('.zip')))
  assert.match((await scan({...retired,repositoryID:8})).problems[0],/replaced/)
  assert.match((await scan({...retired,withdrawnThrough:'0.9.0'})).problems[0],/floor below/)
  f.receipts[1]=f.publish(2,1,[{...f.entry,commit:'d'.repeat(64)}])
  assert.match((await scan()).problems[0],/Conflicting immutable/)
  f.receipts[0]={...f.receipts[0],digest:'f'.repeat(64)}
  await assert.rejects(scan(),/signed history/)
})

test('An archived sibling leaves the active release check unchanged',async()=>{
  const f=fixture()
  const retired={id:'archived',category:'demo',repositoryID:97,withdrawnThrough:'1.0.0',retired:true as const}
  const files=folder('examples/writing')
  files.set('component.json',Buffer.from(JSON.stringify({...JSON.parse(files.get('component.json')!.toString()),id:retired.id})))
  const other=describe(pack(files),{...retired,commit:'d'.repeat(64)})
  for (const c of [1,2] as const) {
    f.receipts[c-1]=f.publish(c,1,[other,f.entry])
    f.publish(c,2,[f.entry])
  }
  const result=await verifiedPublications({...f.options,sources:[retired,source]})
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.entries,[{...f.entry,current:true,publishedAt:f.receipts[0].publishedAt}])
  assert.deepEqual(f.reads.filter(p=>p.endsWith('.zip')),[packagePath(f.entry)])
})

test('a superseded version requires an independent publisher witness and its precise signed digest',async()=>{
  const f=fixture()
  const middle=f.add('1.1.0','d')
  const receipt=f.publish(2,2,[middle],now-day+10000,false)
  f.publish(2,3,[f.add('2.0.0','e')],now-day+20000)
  const time=Date.parse(receipt.publishedAt)
  const src={id:1497383246,full_name:'Aides-Project/components',owner:{id:368857922}}
  const ref={head_branch:'main',head_sha:'a'.repeat(40),run_attempt:1,status:'completed',conclusion:'success'}
  const run={id:receipt.runID,...ref,workflow_id:457630060,path:'.github/workflows/registry.yml',event:'schedule',
    repository:src,head_repository:src,run_started_at:date(time-2000),updated_at:date(time+5000)}
  const job=(name:string,title:string,offset:number)=>({name,...ref,run_id:run.id,workflow_name:'Official registry',
    started_at:date(time+offset),steps:[{name:title,...ref,started_at:date(time+offset),completed_at:date(time+offset+1000)}]})
  const jobs=[
    job('reconcile','Rebuild from reviewed Git data and publish enabled channels',-1000),
    job('receipts','Collect public read-back evidence',1000),
    job('Public registry v2/r2/' + receipt.digest + '/' + receipt.publishedAt,'marker',3000)
  ]
  const original=f.options.get
  f.options.get=async path=>{
    if (path.startsWith('/repos/Aides-Project/components/actions/workflows/')) return {total_count:1,workflow_runs:[run]}
    if (path.startsWith('/repos/Aides-Project/components/actions/runs/')) return {total_count:jobs.length,jobs}
    return original(path)
  }
  const result=await f.scan()
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.entries.map(e=>[e.version,e.current]),[['1.0.0',false],['1.1.0',false],['2.0.0',true]])
  assert.equal(result.entries[1].publishedAt,receipt.publishedAt)
  const single = await verifiedPublications({...f.options,component:'writing'})
  assert.deepEqual(single.entries,result.entries)
  assert.deepEqual(single.problems,[])
  jobs[2].name=jobs[2].name.replace(receipt.digest,'0'.repeat(64))
  await assert.rejects(f.scan,/signed history/)
  jobs[2].name=jobs[2].name.replace('0'.repeat(64),receipt.digest)
  f.objects.set(snapshot(2,2),Buffer.from('corrupt slot'))
  await assert.rejects(verifiedPublications({...f.options,component:'writing'}),/Unexpected token/)
  jobs.pop()
  const {entries}=await f.scan()
  assert.deepEqual(entries.map(e=>e.version),['1.0.0','2.0.0'])
  assert.equal(entries[1].publishedAt,undefined)
  const isolated = await verifiedPublications({...f.options,component:'writing'})
  assert.deepEqual(isolated.entries,entries)
})

test('single-repository mode verifies both heads but never looks up another repository or its package',async()=>{
  const f=fixture()
  const other={...f.entry,id:'unrelated',repository:'Aides-Project/comp-unrelated',filename:'unrelated-1.0.0.zip',repositoryID:999}
  f.receipts[1]=f.publish(2,1,[other,f.entry])
  const result=await verifiedPublications({...f.options,component:'writing'})
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.entries.map(e=>e.id),['writing'])
  assert.ok(f.reads.includes(pointer(1)) && f.reads.includes(pointer(2)))
  assert.ok(!f.reads.some(path=>path.includes('unrelated')))
  f.reads.length=0
  const missing=await verifiedPublications({...f.options,component:'pending'})
  assert.deepEqual(missing.entries,[])
  assert.ok(!f.reads.some(path=>path.endsWith('.zip')))
  await assert.rejects(verifiedPublications({...f.options,component:'../writing'}),/Invalid selected component/)
})

test('the actual publisher event with boolean flags emits only confirmed changed job outputs',async()=>{
  const f=fixture()
  const {schemaVersion,revision,digest,runID,publishedAt}=f.receipts[0]
  const env={
    REGISTRY_CHANGES:JSON.stringify([{schemaVersion,revision,digest,changed:true},{schemaVersion:2,changed:false}]),
    GITHUB_RUN_ID:String(runID),GITHUB_OUTPUT:join(mkdtempSync(join(tmpdir(),'aides-proofs-')),'output')
  }
  assert.deepEqual(await receiptJob(env,f.options),[f.receipts[0]])
  assert.equal(readFileSync(env.GITHUB_OUTPUT,'utf8'),'proofV1=v1/r1/' + digest + '/' + publishedAt + '\n')
})
