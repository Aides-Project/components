import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pack, sha256 } from '../lib/archive.mts'
import { oauthPointer, verifyOAuth } from '../../registry/oauth.mts'
import { packagePath, verify } from '../../registry/verify.mts'
import source from '../../conformance/oauth/source.json' with {type:'json'}

const payload = 'conformance/oauth/payload.json'
const registration = 'conformance/oauth/source.json'
const tool = 'registry/oauth-mirror.mts'
const zip = pack(new Map([
  ['component.json',readFileSync('conformance/oauth/component.json')],
  ['connector/demo.json',readFileSync('conformance/oauth/connector.json')]
]))

test('isolated mirror signs the actual archive, a fresh profile and four reviewed transitions with one temporary key',t=>{
  const root = mkdtempSync(join(tmpdir(),'aides-oauth-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const output = join(root,'mirror'), path = join(root,'demo.zip')
  writeFileSync(path,zip)
  const args = [tool,payload,registration,path,output,'--series']
  execFileSync(process.execPath,args)
  const load = (file:string) => readFileSync(join(output,file))
  const keys = JSON.parse(load('keys.json').toString())
  assert.deepEqual(Object.keys(keys),['isolated-oauth'])
  assert.equal(Buffer.from(keys['isolated-oauth'],'base64').length,32)
  const {entries} = verify(load('v2/index.json'),keys,undefined,Date.now(),2).payload
  assert.equal(entries.length,1)
  assert.equal(entries[0].digest,sha256(zip))
  assert.equal(entries[0].repositoryID,source.repositoryID)
  assert.deepEqual(load(packagePath(entries[0])),zip)
  const snapshots = [1,2,3,4,5].map(i=>load('oauth/v1/snapshots/'+i+'.json'))
  assert.deepEqual(load(oauthPointer),snapshots[0])
  const profiles = snapshots.map((doc,i)=>{
    const {payload} = verifyOAuth(doc,keys,snapshots[i-1])
    assert.equal(payload.revision,i+1)
    assert.equal(payload.profiles[0].revision,i+1)
    return payload.profiles[0]
  })
  const [first,display,reduced,withdrawn,restored] = profiles
  assert.notEqual(display.name,first.name)
  assert.deepEqual(display,{...first,name:display.name,revision:2})
  assert.deepEqual(reduced,{...display,scopes:{read:'items.summary'},revision:3})
  assert.deepEqual(withdrawn,{...reduced,status:'withdrawn',revision:4})
  assert.deepEqual(restored,{...first,revision:5})
  assert.throws(()=>verifyOAuth(snapshots[0],keys,snapshots[3]),/rollback/)
  assert.equal(readdirSync(output,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).length,9)
  const result = spawnSync(process.execPath,['registry/generate.mts','--verify-oauth',join(output,oauthPointer)])
  assert.equal(result.status,1)
  assert.match(result.stderr.toString(),/unknown key/)
  assert.equal(spawnSync(process.execPath,args).status,1)
  assert.deepEqual(load(oauthPointer),snapshots[0])
  const second = join(root,'another')
  execFileSync(process.execPath,[tool,payload,registration,path,second])
  const newKeys = JSON.parse(readFileSync(join(second,'keys.json'),'utf8'))
  assert.throws(()=>verifyOAuth(snapshots[0],newKeys),/signature/)
  assert.equal(verifyOAuth(readFileSync(join(second,oauthPointer)),newKeys).payload.revision,1)
  assert.equal(existsSync(join(second,'oauth/v1/snapshots/2.json')),false)
})

test('the mirror refuses forged source metadata and produces no partial output',t=>{
  const root = mkdtempSync(join(tmpdir(),'aides-oauth-source-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const output = join(root,'mirror'), path = join(root,'demo.zip'), altered = join(root,'source.json')
  writeFileSync(path,zip)
  for (const change of [{ownerID:123},{repositoryID:999},{repository:'fork/comp-demo'},{paused:true}]) {
    writeFileSync(altered,JSON.stringify({...source,...change}))
    const result = spawnSync(process.execPath,[tool,payload,altered,path,output])
    assert.equal(result.status,1)
    assert.equal(existsSync(output),false)
  }
})
