import assert from 'node:assert/strict'
import {test} from 'node:test'
import {parseOAuthSnapshot} from '../testing/index.mts'
import legacy from '../../conformance/oauth/payload.json' with {type:'json'}
import current from '../../conformance/oauth/v2/payload.json' with {type:'json'}

test('Build-time parser preserves mixed revisions and does not invent a v1 read for a v2 record',()=>{
  const retained={...legacy.profiles[0],id:'old',entry:'old',declaration:'old',callbackPath:'/oauth/old',status:'withdrawn'}
  const mixed={...current,profiles:[...current.profiles,retained]}
  assert.deepEqual(parseOAuthSnapshot(JSON.stringify(legacy)),legacy)
  const result=parseOAuthSnapshot(Buffer.from(JSON.stringify(mixed)))
  assert.equal(result.schemaVersion,2)
  assert.deepEqual(result,mixed)
  assert(!('read' in result.profiles[0]))
  assert(!('actions' in result.profiles[1]))
  for(const changed of [
    {...mixed,schemaVersion:1},{...mixed,profiles:[retained]},
    {...mixed,profiles:[{...current.profiles[0],read:retained.read}]}
  ]) assert.throws(()=>parseOAuthSnapshot(JSON.stringify(changed)),{code:'oauth'})
})

test('SDK parser rejects duplicate keys, unsafe literals, invalid UTF-8 and oversized input',()=>{
  const source=JSON.stringify(current)
  for(const body of [
    source.replace('"schemaVersion":2','"schemaVersion":1,"schemaVersion":2'),
    source.replace('"minimumCapability":2','"minimumCapability":2.0'),
    source.replace('"minimumCapability":2','"minimumCapability":2e0'),
    source.replace('"revision":1','"revision":9007199254740993'),
    Buffer.concat([Buffer.from([0xff]),Buffer.from(source)]),
    Buffer.concat([Buffer.from(source),Buffer.alloc(1<<20,32)])
  ]) assert.throws(()=>parseOAuthSnapshot(body),{code:'oauth'})
})
