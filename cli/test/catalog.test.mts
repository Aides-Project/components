import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verify, validatePayload, packagePath, limit } from '../../registry/verify.mts'
import { describe } from '../../registry/package.mts'
import {legacyObservations} from '../../conformance/registry/legacy.mts'
import { pack } from '../lib/archive.mts'
import vectors from '../../conformance/registry/vectors.json' with {type:'json'}

const now = Date.parse(vectors.now)
for (const item of vectors.cases) test('catalog / ' + item.name, () => {
  const load = () => verify(Buffer.from(item.document),vectors.keys,item.previous,now)
  if (!item.valid) assert.throws(load)
  else assert.equal(load().payload.revision,2)
})
const document = Buffer.from(vectors.cases[0].document)
test('canonical projection includes script reads and fixed destinations', () => {
  const {payload} = verify(document,vectors.keys,undefined,now)
  const zip = pack(legacyObservations())
  assert.deepEqual(describe(zip,payload.entries[0]),payload.entries[0])
  assert.equal(packagePath(payload.entries[0]),'packages/observations/1.0.1/observations-1.0.1.zip')
  assert.ok(payload.entries[0].capabilities.some(c=>c.destination === 'https://example.org'))
})
test('invalid bytes, oversized documents, duplicate operations and invalid types fail closed', () => {
  for (const bytes of [Buffer.alloc(limit+1), Buffer.from([0xff]),Buffer.concat([Buffer.from([239,187,191]),document])])
    assert.throws(()=>verify(bytes,vectors.keys))
  const {payload} = verify(document,vectors.keys,undefined,now)
  const entry = payload.entries[0]
  for (const change of [
    {capabilities:[...entry.capabilities,entry.capabilities[0]]},
    {entries:[]}, {commit:'0'}, {digest:entry.digest.toUpperCase()},
    {capabilities:[{...entry.capabilities[0],destination:'https://example.com/path'}]},
    {capabilities:[{...entry.capabilities[0],connector:'invalid'}]},
    {version:'1.2.9007199254740992',filename:'observations-1.2.9007199254740992.zip'}
  ]) assert.throws(()=>validatePayload({...payload,entries:[{...entry,...change}]},now))
})

import channels from '../../conformance/registry/channels.json' with {type:'json'}
test('the signed schema binds a catalog to one channel, even for identical legacy packages',()=>{
  const time = Date.parse(channels.now)
  for (const item of channels.cases) {
    for (const schema of [1,2] as const) {
      const load = () => verify(Buffer.from(item.document),channels.keys,undefined,time,schema)
      if (item.valid && schema === item.schemaVersion) assert.equal(load().payload.schemaVersion,schema)
      else assert.throws(load)
    }
  }
  const [legacy,current,host] = channels.cases.map(c=>Buffer.from(c.document))
  const first = verify(current,channels.keys,undefined,time,2)
  const previous = {revision:1,digest:first.digest}
  const watermark = {...previous,schemaVersion:2 as const}
  assert.deepEqual(first.payload.entries,verify(legacy,channels.keys,undefined,time).payload.entries)
  assert.throws(()=>verify(legacy,channels.keys,watermark,time),/watermark/)
  for (const old of [previous,{...previous,schemaVersion:1 as const}])
    assert.throws(()=>verify(host,channels.keys,old,time,2),/watermark/)
  assert.equal(verify(host,channels.keys,watermark,time,2).payload.revision,2)
  for (const revision of [1,2]) assert.throws(()=>verify(current,channels.keys,
    {...watermark,revision,digest:'f'.repeat(64)},time,2),/rollback/)
  assert.throws(()=>verify(host,channels.keys,undefined,time+15*86400000,2),/expired/)
})
