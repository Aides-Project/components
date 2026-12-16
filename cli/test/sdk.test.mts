import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mockDataset, mockHost } from '../../sdk/testing/index.mts'

test('Mock host checks capability on each invocation and counts only dispatches',()=>{
  let enabled = true
  const host = mockHost({limit:1,reads:['list'],allowed:()=>enabled,handlers:{
    list:({page})=>({items:[page]}),
    remove:()=>assert.fail('unreachable')
  }})
  assert.throws(()=>host.sdk.operations.read('remove',{}),/denied/)
  assert.deepEqual(host.sdk.operations.read('list',{page:1}),{items:[1]})
  enabled = false
  assert.throws(()=>host.sdk.operations.read('list',{page:2}),/denied/)
  enabled = true
  assert.throws(()=>host.sdk.storage.query('list',{}),/budget/)
  assert.equal(host.calls.length,1)
})
test('A proposal cannot mutate the saved fixture and failures leave the source intact',()=>{
  const db = mockDataset([{id:'one',amount:'1.10'}],r=>typeof r.amount==='string')
  const snapshot = db.snapshot()
  const p = mockHost().sdk.proposals.create('ledger',snapshot.records,0)
  p.records[0].amount = '2.80'
  assert.throws(()=>db.migrate(0,()=>[]),/invalid/)
  assert.deepEqual(db.snapshot(),snapshot)
  assert.equal(db.migrate(0,()=>p.records).revision,1)
  assert.throws(()=>db.migrate(0,()=>snapshot.records),/conflict/)
})
