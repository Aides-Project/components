import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { aboutHint, discover, ledger, repositories } from '../../registry/discover.mts'
import { ownerID } from '../../registry/verify.mts'

const repo = (id = 'observations', number = 7) => ({
  name:'comp-' + id, full_name:'Aides-Project/comp-' + id, id:number, owner:{login:'Aides-Project',id:ownerID,type:'Organization'},
  private:false, visibility:'public', archived:false, fork:false, disabled:false, is_template:false, default_branch:'main',
  description:'Record short observations.'
})
const sample = readFileSync('examples/observations/component.json')
const source = {id:'observations',category:'knowledge',repositoryID:7}
const scan = async (r = repo(), records = ledger([],[]), bytes:Buffer|null = sample) =>
  (await discover([r],records,async()=>bytes ?? undefined)).rows[0]

test('public pages must be complete and unambiguous before any candidates are emitted',async()=>{
  const page = Array.from({length:100},(_,i)=>({...repo('x'+i,100+i),name:'other-'+i}))
  const all = await repositories(async n=>n === 1 ? {items:page,more:true} : {items:[repo()],more:false})
  assert.deepEqual(all,[repo()])
  await assert.rejects(repositories(async()=>({items:[repo()],more:true})),/Incomplete/)
  await assert.rejects(repositories(async n=>({items:n===1?page:[],more:n===1})),/Incomplete/)
  for (const r of [repo('other',7),repo('observations',9)]) {
    await assert.rejects(repositories(async()=>({items:[repo(),r],more:false})),/duplicate/)
  }
  await assert.rejects(repositories(async()=>({items:[],more:false})),/No public/)
  await assert.rejects(discover([repo()],ledger([],[]),async()=>{throw Error('rate limit')}),/rate limit/)
})

test('default registration sets are disjoint and rediscovery cannot authorize or reassign an ID',async()=>{
  assert.ok(ledger().byID.size)
  assert.throws(()=>ledger([source],[{...source,id:'replacement'}]),/Conflicting/)
  assert.throws(()=>ledger([source],[{...source,repositoryID:8}]),/Conflicting/)
  const first = await scan()
  assert.equal(first.status,'candidate')
  assert.deepEqual(first,await scan())
  const records = ledger([source],[])
  assert.equal((await scan(repo(),records)).status,'registered')
  assert.equal((await scan(repo(),ledger([],[source]))).status,'pending')
  for (const r of [repo('replacement'),repo('observations',8)])
    assert.equal((await scan(r,records)).status,'conflict')
  assert.equal((await discover([],records)).rows[0].status,'missing')
  for (const paused of [true,false]) {
    const r = ledger([{...source,withdrawnThrough:'1.0.0',paused}],[])
    const report = await discover([repo()],r,async()=>{throw Error('should not read')})
    assert.equal(report.rows[0].status,paused?'paused':'withdrawal-floor')
  }
})

test('forks, renamed, disabled, private, archived, template and foreign sources are reported without reading files',async()=>{
  for (const changes of [{fork:true},{name:'comp-../bad'},{disabled:true},{private:true},{archived:true},{is_template:true},
    {owner:{...repo().owner,id:ownerID+1}},{default_branch:'master'},{full_name:'another/comp-observations'}]) {
    const result = await discover([{...repo(),...changes}],ledger([],[]),async()=>{throw Error('unexpected read')})
    assert.equal(result.rows[0].status,'excluded')
  }
})

test('retirement keeps the numeric identity reserved even after archiving',async()=>{
  const records=ledger([{...source,withdrawnThrough:'1.0.2',retired:true}],[])
  for (const archived of [false,true]) {
    const row={...repo(),archived}
    const report=await discover([row],records,async()=>assert.fail('No retired manifest read'))
    assert.deepEqual(report.rows,[{id:source.id,repository:row.name,repositoryID:7,status:'retired',archived,withdrawnThrough:'1.0.2'}])
    assert.equal((await scan({...row,id:8},records)).status,'conflict')
    assert.equal((await scan({...row,fork:true},records)).status,'excluded')
  }
  assert.equal((await discover([],records)).rows[0].status,'missing')
})

test('About and manifest omissions block new sources without affecting existing registrations',async()=>{
  const missing = {...repo(),description:'  '}
  assert.equal((await scan(missing)).status,'blocked')
  const existing = await scan(missing,ledger([source],[]))
  assert.equal(existing.status,'registered')
  assert.deepEqual(existing.issues,[aboutHint])
  const writing = readFileSync('examples/writing/component.json')
  assert.equal((await scan(repo('writing'),undefined,writing)).status,'blocked')
  for (const bytes of [null,writing,Buffer.from('{"id":"observations","id":"observations"}'),Buffer.from('{}')]) {
    assert.equal((await scan(repo(),undefined,bytes)).status,'blocked')
  }
})

test('candidate reconciliation is read-only, centrally pinned and separate from publication',()=>{
  const yml = readFileSync('.github/workflows/discovery.yml','utf8')
  assert.match(yml,/schedule:/)
  assert.match(yml,/workflow_dispatch:/)
  assert.match(yml,/github\.ref_protected/)
  assert.match(yml,/persist-credentials: false/)
  assert.match(yml,/contents: read/)
  assert.match(yml,/upload-artifact@/)
  assert.doesNotMatch(yml,/write|secrets\.|environment:|registry\/generate|pull_request/)
  for (const use of yml.matchAll(/uses: (.+)/g)) assert.match(use[1],/@[a-f0-9]{40}$/)
})
