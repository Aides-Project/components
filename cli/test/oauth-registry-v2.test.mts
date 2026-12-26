import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pack, sha256 } from '../lib/archive.mts'
import { describe } from '../../registry/package.mts'
import { signed, signedEnvelope, signingKey } from '../../registry/sign.mts'
import { packagePath } from '../../registry/verify.mts'
import { oauthPointer, signedOAuth, verifyOAuth } from '../../registry/oauth.mts'
import source from '../../conformance/oauth/source.json' with {type:'json'}
import legacy from '../../conformance/oauth/payload.json' with {type:'json'}
import payload from '../../conformance/oauth/v2/payload.json' with {type:'json'}
import manifest from '../../conformance/oauth/v2/component.json' with {type:'json'}
import connector from '../../conformance/oauth/v2/connector.json' with {type:'json'}

const {privateKey,publicKey} = generateKeyPairSync('ed25519')
const keys = {demo:publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64')}
const signer = signingKey(privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),'demo',keys)
const {issuedAt,expiresAt} = payload
const now = Date.parse(issuedAt)
const bytes = (value:unknown) => Buffer.from(JSON.stringify(value))
const read = (document:Buffer,previous?:Buffer) => verifyOAuth(document,keys,previous,now).payload
const profile = payload.profiles[0]
const previous = signedEnvelope(bytes(legacy),signer)

function reviewed(dir:string) {
  return reviewArchive(pack(new Map([
    ['component.json',readFileSync(dir+'/component.json')],
    ['connector/demo.json',readFileSync(dir+'/connector.json')]
  ])))
}
function reviewArchive(zip:Buffer) {
  const entry = describe(zip,{...source,commit:sha256(zip)})
  const catalog = signed({schemaVersion:2,revision:1,issuedAt,expiresAt,entries:[entry]},signer,now)
  return {catalog,packages:new Map([[packagePath(entry),zip]])}
}
const input = reviewed('conformance/oauth/v2')
const upgraded = {...payload,revision:2,profiles:[{...profile,revision:2}]}
const current = signedOAuth(bytes(upgraded),signer,{...input,previous},now,[source])

test('v2 promotion checks every exposed operation against the current reviewed ZIP',()=>{
  assert.deepEqual(read(current,previous),upgraded)
  assert.deepEqual(read(current,current),upgraded)
  assert.throws(()=>signedOAuth(bytes(payload),signer,reviewed('conformance/oauth'),now,[source]),{code:'oauth'})
  assert.throws(()=>signedOAuth(bytes(payload),signer,{...input,catalog:previous},now,[source]))
  assert.throws(()=>signedOAuth(bytes(payload),signer,input,now,[{...source,paused:true}]),/withdrawn/)
  const [list,rename] = profile.actions
  for (const actions of [[list,{...rename,operation:'other'}],[list,{...rename,fields:['id']}],
    [{...list,callers:['view']},rename]]) {
    const candidate = {...payload,profiles:[{...profile,actions}]}
    // Each configuration is valid alone. Its operation table does not cover this ZIP.
    assert.deepEqual(read(signedEnvelope(bytes(candidate),signer)),candidate)
    assert.throws(()=>signedOAuth(bytes(candidate),signer,input,now,[source]),{code:'oauth'})
  }
})

test('signed OAuth heads keep one history through migration, mixed snapshots and withdrawal',()=>{
  const alias = {...profile,id:'extra',entry:'extra',declaration:'extra',callbackPath:'/oauth/extra',status:'disabled'}
  const mixed = {...payload,revision:2,profiles:[...legacy.profiles,alias]}
  const mixedHead = signedOAuth(bytes(mixed),signer,{...reviewed('conformance/oauth'),previous},now,[source])
  assert.deepEqual(read(mixedHead,previous),mixed)
  const rollback = {...legacy,revision:3,profiles:[{...legacy.profiles[0],revision:3}]}
  const demotion = {...payload,revision:3,profiles:[...rollback.profiles,alias]}
  const unchanged = {...payload,revision:3,profiles:[{...profile,revision:2,refreshPolicy:'rotate'}]}
  for (const [candidate,reason] of [[rollback,/schema downgrade/],[demotion,/profile downgrade/],
    [unchanged,/profile rollback/],[{...payload,revision:3,profiles:[alias]},/Keep/]] as const) {
    assert.throws(()=>read(signedEnvelope(bytes(candidate),signer),current),reason)
    assert.throws(()=>signedOAuth(bytes(candidate),signer,{...input,previous:current},now,[source]),reason)
  }
  const off = {...payload,revision:3,profiles:[{...profile,status:'withdrawn',revision:3}]}
  const withdrawn = signedOAuth(bytes(off),signer,{previous:current},now,[{...source,paused:true}])
  assert.deepEqual(read(withdrawn,current),off)
  assert.throws(()=>read(current,withdrawn),/rollback/)
  assert.throws(()=>signedOAuth(bytes({...payload,revision:4}),signer,{...input,previous:withdrawn},now,[source]),/profile rollback/)
})

test('native action tables need explicit boolean opt-in and cannot supply HTTP routes',()=>{
  const native = {...profile,id:'todoist',entry:'todoist',declaration:'todoist',callbackPath:'/oauth/todoist',
    native:true,actions:profile.actions.map(({operation,action,scopes,callers,uses})=>({operation,action,scopes,callers,uses}))}
  const candidate = {...payload,profiles:[native]}
  // Exercise only the package and table binding. A native host separately checks
  // the provider, exact routes and grants before a real operation is possible.
  const c = structuredClone(connector), m = structuredClone(manifest)
  m.connectors[0].id = c.connections[0].id = native.id
  m.connectors[0].entry = 'connector/'+native.id+'.json'
  for (const op of c.operations) op.connection = op.execution.profile.id = native.id
  const reviewedNative = reviewArchive(pack(new Map([
    ['component.json',bytes(m)],[m.connectors[0].entry,bytes(c)]
  ])))
  assert.deepEqual(read(signedOAuth(bytes(candidate),signer,reviewedNative,now,[source])),candidate)
  assert.throws(()=>signedOAuth(bytes(candidate),signer,input,now,[source]),{code:'oauth'})
  for (const edit of [{native:false},{native:1},{native:'true'},{actions:profile.actions}])
    assert.throws(()=>read(signedEnvelope(bytes({...payload,profiles:[{...native,...edit}]}),signer)),{code:'oauth'})
})

test('v2 mirror changes one non-default scope without dropping other grants or action rules',t=>{
  const dir = mkdtempSync(join(tmpdir(),'oauth-table-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const output = join(dir,'mirror')
  const proposal = join(dir,'payload.json'), zip = join(dir,'demo.zip')
  const [list,rename] = profile.actions
  const service = {...profile,scopes:{list:'items.summary',write:'items.preview'},
    actions:[{...list,scopes:['list']},rename]}
  writeFileSync(proposal,bytes({...payload,profiles:[service]}))
  writeFileSync(zip,[...input.packages.values()][0])
  execFileSync(process.execPath,['registry/oauth-mirror.mts',proposal,'conformance/oauth/source.json',zip,output,'--series'])
  const load = (file:string)=>readFileSync(join(output,file))
  const localKeys = JSON.parse(load('keys.json').toString())
  const heads = [1,2,3,4,5].map(n=>load('oauth/v1/snapshots/'+n+'.json'))
  assert.deepEqual(load(oauthPointer),heads[0])
  const profiles = heads.map((doc,i)=>{
    const {payload} = verifyOAuth(doc,localKeys,heads[i-1])
    assert.equal(payload.schemaVersion,2)
    assert.equal(payload.revision,i+1)
    return payload.profiles[0]
  })
  const display = {...service,name:'Preview',revision:2}
  const changed = {...display,scopes:{list:'items.preview1',write:'items.preview'},revision:3}
  assert.deepEqual(profiles,[service,display,changed,{...changed,status:'withdrawn',revision:4},{...service,revision:5}])
})
