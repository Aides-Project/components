import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pointer, r2, signedRequest, snapshot } from '../../registry/r2.mts'

const account = 'a'.repeat(32)
const body = Buffer.from('example')
const write = (path: string, tag?: string) => signedRequest(path, body, tag, account, 'example', 'test')

test('pointer replacement preserves a single bounded strong ETag and signs the exact condition', () => {
  for (const channel of [1,2] as const) {
    const path = pointer(channel)
    for (const tag of ['"abcd"', '"AbCD-12"', '"opaque_1.2"', '"' + 'x'.repeat(128) + '"']) {
      const {headers} = write(path, tag)
      assert.equal(headers['if-match'], tag)
      assert.match(headers.authorization, /if-match/)
      assert.equal(headers['if-none-match'], undefined)
    }
    for (const tag of ['', '""', '*', '"*"', 'abc', 'W/"hex"', 'w/"weak"', ' "abc"', '"a b"',
      '"a","b"', '"a", *', '"a,b"', '"a\\b"', '"a\nb"', '"a"\r\nIf-Match: *', '"a"\n',
      '"a\u0000b"', '"é"', '"' + 'x'.repeat(129) + '"']) {
      assert.throws(() => write(path,tag), /pointer condition/)
    }
    for (const immutable of [snapshot(channel,2), 'packages/example/1.0.0/example-1.0.0.zip']) {
      assert.throws(() => write(immutable, '"abcdef"'), /pointer condition/)
      assert.equal(write(immutable).headers['if-none-match'], '*')
    }
  }
})

test('origin pointer reads request identity before conditional renewal and never retry unconditionally', async t => {
  t.mock.property(process, 'env', {
    R2_ACCESS_KEY_ID:'test', R2_SECRET_ACCESS_KEY:'test', CLOUDFLARE_ACCOUNT_ID:account, GITHUB_ACTIONS:'true'
  })
  const annotations: string[] = []
  t.mock.method(console,'error',(message: string) => annotations.push(message))
  let weak = false
  let status = 412
  let writes = 0
  t.mock.method(globalThis,'fetch',async (_url: string, init: RequestInit) => {
    const headers = new Headers(init.headers)
    if (init.method === 'GET') {
      const compressed = weak || headers.get('accept-encoding') !== 'identity'
      return new Response('example',{headers:{etag:compressed ? 'W/"sensitive"' : '"Strong-2"'}})
    }
    assert.equal(init.method, 'PUT')
    assert.equal(headers.get('if-match'), '"Strong-2"')
    assert.equal(headers.has('if-none-match'), false)
    writes++
    return new Response('private service response',{status})
  })
  const store = r2()
  const replace = async (path: string) => {
    const existing = await store.get(path)
    assert.ok(existing)
    return store.put(path,body,existing.etag)
  }
  for (const channel of [1,2] as const) assert.equal(await replace(pointer(channel)),false)
  assert.equal(writes,2)
  assert.deepEqual(annotations,[])
  status = 200
  assert.equal(await replace(pointer(1)),true)
  status = 403
  await assert.rejects(replace(pointer(1)),/Object write failed/)
  weak = true
  await assert.rejects(replace(pointer(2)),/pointer condition/)
  await assert.rejects(store.put(pointer(1),body,'*'),/Invalid pointer condition/)
  assert.equal(writes,4)
  assert.deepEqual(annotations,[
    '::error::Registry storage: Object write failed (403)',
    '::error::Registry storage: Weak pointer condition',
    '::error::Registry storage: Invalid pointer condition'
  ])
})
