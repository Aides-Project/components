import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { registered } from '../../registry/sources.mts'

test('pending sources are valid, distinct and excluded from publication', () => {
  const registry = join(import.meta.dirname, '../../registry')
  const active = registered()
  const pending = registered(join(registry, 'pending'))
  assert.deepEqual(active, registered(join(registry, 'entries')))
  const all = [...active, ...pending]
  assert.equal(new Set(all.map(source => source.id)).size, all.length)
  assert.equal(new Set(all.map(source => source.repositoryID)).size, all.length)
  for (const source of pending) {
    assert.equal(source.paused, undefined)
    assert.equal(source.retired, undefined)
    assert.equal(source.withdrawnThrough, undefined)
  }
})
