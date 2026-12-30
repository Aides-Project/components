import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pack, sha256 } from '../lib/archive.mts'
import { signed, signedEnvelope, signingKey } from '../../registry/sign.mts'
import { packagePath, verify } from '../../registry/verify.mts'
import { describe } from '../../registry/package.mts'
import { signedOAuth, verifyOAuth } from '../../registry/oauth.mts'
import payload from '../../conformance/oauth/payload.json' with {type:'json'}
import source from '../../conformance/oauth/source.json' with {type:'json'}

const files = new Map([
  ['component.json',readFileSync('conformance/oauth/component.json')],
  ['connector/demo.json',readFileSync('conformance/oauth/connector.json')]
])
const zip = pack(files)
const entry = describe(zip,{...source,commit:'1'.repeat(40)})
const now = Date.parse(payload.issuedAt)
const {privateKey,publicKey} = generateKeyPairSync('ed25519')
const keys = {demo:publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64')}
const signer = signingKey(privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),'demo',keys)
const {issuedAt,expiresAt} = payload
const catalog = signed({schemaVersion:2,revision:7,issuedAt,expiresAt,entries:[entry]},signer,now)
const input = {catalog,packages:new Map([[packagePath(entry),zip]])}
const bytes = (value:unknown) => Buffer.from(JSON.stringify(value))
const sign = (value:unknown) => signedEnvelope(bytes(value),signer)
const parse = (document:Buffer, previous?:Buffer) => verifyOAuth(document,keys,previous,now)
const first = signedOAuth(bytes(payload),signer,input,now,[source])
const profile = payload.profiles[0]
const change = (revision:number,edit:object) => ({...payload,revision,profiles:[{...profile,...edit}]})

test('OAuth authentication covers the exact bytes, validates its own schema and never authorizes catalog fallback',()=>{
  assert.deepEqual(parse(first),{payload,digest:sha256(bytes(payload)),keyId:'demo'})
  assert.deepEqual(parse(first,first),parse(first))
  for (const channel of [1,2] as const) assert.throws(()=>verify(first,keys,undefined,now,channel))
  assert.throws(()=>parse(catalog))
  assert.throws(()=>verifyOAuth(first,{},undefined,now),/unknown key/)
  const envelope = JSON.parse(first.toString())
  assert.throws(()=>parse(bytes({...envelope,payload:bytes(change(2,{})).toString('base64')})),/signature/)
  assert.throws(()=>parse(bytes({...envelope,trust:true})))
  assert.throws(()=>parse(Buffer.from(first.toString().replace('{','{"keyId":"demo",'))))
  assert.throws(()=>parse(signedEnvelope(Buffer.from(JSON.stringify(payload).replace('{','{"kind":"aides.oauth",')),signer)))
  assert.throws(()=>parse(sign({...payload,clientSecret:'forbidden'})))
  assert.throws(()=>parse(Buffer.alloc((2<<20)+1)),/Oversized/)
  assert.throws(()=>parse(signedEnvelope(Buffer.concat([bytes(payload),Buffer.alloc(1<<20,32)]),signer)))
  assert.throws(()=>verifyOAuth(first,keys,undefined,now-300_001),/future/)
  assert.equal(verifyOAuth(first,keys,undefined,now-300_000).payload.revision,1)
  assert.throws(()=>verifyOAuth(first,keys,undefined,Date.parse(expiresAt)),/expired/)
})

test('OAuth profile signing requires reviewed registration, the current signed v2 package and matching declaration',()=>{
  assert.throws(()=>signedOAuth(bytes(payload),signer,input,now),/Unregistered/)
  assert.throws(()=>signedOAuth(bytes(payload),signer,input,now,[{...source,repositoryID:999}]),/Unregistered/)
  for (const restriction of [{paused:true},{withdrawnThrough:entry.version},{retired:true as const,withdrawnThrough:'0.9.0'}])
    assert.throws(()=>signedOAuth(bytes(payload),signer,input,now,[{...source,...restriction}]),/withdrawn/)
  const fork = signed({schemaVersion:2,revision:8,issuedAt,expiresAt,entries:[{...entry,repositoryID:999}]},signer,now)
  for (const alternate of [undefined,fork,first])
    assert.throws(()=>signedOAuth(bytes(payload),signer,{...input,catalog:alternate},now,[source]))
  const replacement = pack(new Map([...files,['licenses/extra.txt',Buffer.from('Changed')]]))
  for (const packages of [undefined,new Map([[packagePath(entry),replacement]])])
    assert.throws(()=>signedOAuth(bytes(payload),signer,{...input,packages},now,[source]),/package/)
  for (const edit of [{origin:'https://other.example.com'},{read:{...profile.read,operation:'other'}},
    {read:{...profile.read,fields:['extra']}}])
    assert.throws(()=>signedOAuth(bytes(change(1,edit)),signer,input,now,[source]))
  assert.throws(()=>signedOAuth(bytes(change(2,{})),signer,input,now,[source]),/previous head/)
})

test('same profile revision freezes display and authorization, withdrawal survives package loss and expiry',()=>{
  for (const edit of [{name:'New name'},{clientID:'changed'},{status:'disabled'}])
    assert.throws(()=>parse(sign(change(2,edit)),first),/profile rollback/)
  const revision = (v:number,status:string) => change(v,{revision:v,status})
  const withdrawal = revision(2,'withdrawn')
  const paused = {...source,paused:true,withdrawnThrough:entry.version}
  const disabled = signedOAuth(bytes(withdrawal),signer,{previous:first},now,[paused])
  const retired = {...source,retired:true as const,withdrawnThrough:entry.version}
  assert.deepEqual(signedOAuth(bytes(withdrawal),signer,{previous:first},now,[retired]),disabled)
  assert.equal(parse(disabled,first).payload.profiles[0].status,'withdrawn')
  assert.throws(()=>parse(first,disabled),/snapshot rollback/)
  assert.throws(()=>parse(sign(change(3,{})),disabled),/profile rollback/)
  assert.throws(()=>parse(sign({...payload,revision:3,profiles:[]}),disabled),/Keep/)
  assert.throws(()=>parse(signedEnvelope(Buffer.from(JSON.stringify(withdrawal,null,2)),signer),disabled),/revision conflict/)
  assert.throws(()=>parse(sign(revision(3,'active')),Buffer.from('untrusted')))
  const recovery = signedOAuth(bytes(revision(3,'active')),signer,{...input,previous:disabled},now,[source])
  assert.equal(parse(recovery,disabled).payload.profiles[0].status,'active')
  const late = Date.parse(expiresAt)
  const renewed = {...withdrawal,revision:3,issuedAt:expiresAt,expiresAt:new Date(late+86400000).toISOString().replace('.000Z','Z')}
  assert.equal(verifyOAuth(sign(renewed),keys,disabled,late).payload.revision,3)
  assert.throws(()=>verifyOAuth(sign({...renewed,profiles:[profile]}),keys,disabled,late),/profile rollback/)
})

test('Even a trusted envelope cannot enroll a dedicated service or alias its origin',()=>{
  for(const edit of [
    {id:'githubapp',entry:'githubapp',declaration:'githubapp',callbackPath:'/oauth/githubapp'},
    {origin:'https://api.github.com'},
    {issuer:'https://github.com',authorizationURL:'https://github.com/authorize',
      tokenURL:'https://github.com/token',revocationURL:'https://github.com/revoke'}
  ]) {
    const candidate=change(1,edit)
    assert.throws(()=>parse(sign(candidate)),{code:'oauth'})
    assert.throws(()=>signedOAuth(bytes(candidate),signer,input,now,[source]),{code:'oauth'})
  }
  assert.deepEqual(parse(first).payload,payload)
})
