import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRegistryJSON } from '../../registry/verify.mts'

const parse = (json:string) => parseRegistryJSON(Buffer.from(json))

test('registry JSON distinguishes boolean values from exponents',()=>{
  const config = {native:true,actions:[{pagination:null}],enabled:false,metadata:['false','1e2',0,Number.MAX_SAFE_INTEGER]}
  assert.deepEqual(parse(JSON.stringify(config)),config)
  for (const literal of ['1e2','1E+2','1e-2','1.0','-0','-1','9007199254740992'])
    assert.throws(()=>parse('[false,'+literal+',true]'),/invalid numeric literal/)
  assert.throws(()=>parse('{"native":true,"n\\u0061tive":false}'),/duplicate field/)
  assert.throws(()=>parse('{"native":truee}'),SyntaxError)
})
