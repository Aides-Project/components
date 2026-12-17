import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verify, validatePayload, packagePath, limit } from '../../registry/verify.mts'
import { describe } from '../../registry/package.mts'
import { folder, pack } from '../lib/archive.mts'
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
  const zip = pack(folder('examples/observations'))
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
