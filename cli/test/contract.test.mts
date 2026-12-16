import { test } from 'node:test'
import assert from 'node:assert/strict'
import { folder, pack, unzip } from '../lib/archive.mts'
import { validate } from '../lib/validator.mts'
import negatives from '../../conformance/invalid/manifest.json' with {type:'json'}
const files = folder('examples/writing')
const {manifest} = validate(files)
test('Writing is reproducible across directory orders',()=>{
  const b = pack(files)
  assert.deepEqual(validate(unzip(b)).manifest,manifest)
  assert.deepEqual(b,pack(new Map([...files].reverse())))
})
for (const {set,code,field} of negatives) test(field+' '+code,()=>{
  const bad = new Map(files)
  bad.set('component.json',Buffer.from(JSON.stringify({...manifest,...set})))
  assert.throws(()=>validate(unzip(pack(bad))),{code,field})
})
test('Reject mutations outside or inside the ZIP directory',()=>{
  for (const i of [0,55,-39,-1]) {
    const b = pack(files)
    b[i<0?b.length+i:i] ^= 1
    assert.throws(()=>unzip(b))
  }
})
import positives from '../../conformance/valid/hashes.json' with {type:'json'}
import security from '../../conformance/security/archive.json' with {type:'json'}
import prototype from '../../conformance/compatibility/prototype.json' with {type:'json'}
import {sha256} from '../lib/archive.mts'
for (const [name,digest] of Object.entries(positives)) test('Frozen ZIP digest for '+name,()=>{
  assert.equal(sha256(pack(folder('examples/'+name))),digest)
})
for (const {add,size,code} of security) test('Archive rejects '+add,()=>{
  const bad = new Map(files)
  bad.set(add,Buffer.alloc(size??1))
  assert.throws(()=>validate(unzip(pack(bad))),{code})
})
test('Reject prototype even at schemaVersion 1',()=>{
  const bad = new Map(files)
  bad.set('component.json',Buffer.from(JSON.stringify(prototype)))
  assert.throws(()=>validate(bad),{code:'version',field:'component.json#/minAidesVersion'})
})
