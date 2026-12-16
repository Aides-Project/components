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
