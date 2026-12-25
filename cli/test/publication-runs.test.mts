import {test} from 'node:test'
import assert from 'node:assert/strict'
import {activationReceipts} from '../../registry/publication-runs.mjs'

const time = (second:number) => '2026-12-25T10:00:' + String(second).padStart(2,'0') + 'Z'
const digest = 'a'.repeat(64)
const receipt = {schemaVersion:2, revision:8,digest,publishedAt:time(22),runID:42}
function fixture() {
  const src = {id:1497383246,full_name:'Aides-Project/components',owner:{id:368857922}}
  const passed = {status:'completed',conclusion:'success'}
  const ref = {head_branch:'main',head_sha:'b'.repeat(40),run_attempt:1,...passed}
  const run = {id:42,workflow_id:457630060,path:'.github/workflows/registry.yml',event:'schedule',...ref,
    repository:src,head_repository:{...src},run_started_at:time(1),updated_at:time(48)}
  const job = (name:string,title:string,start:number,end:number) => ({name,...ref,run_id:run.id,
    workflow_name:'Official registry',started_at:time(start),
    steps:[{name:title,...passed,started_at:time(start),completed_at:time(end)}]})
  const jobs = [
    job('reconcile','Rebuild from reviewed Git data and publish enabled channels',5,25),
    job('receipts','Collect public read-back evidence',30,32),
    job('Public registry v2/r8/' + digest + '/' + time(22),'marker',38,39)
  ]
  const index = {total_count:1,workflow_runs:[run]}
  const details = {total_count:3,jobs}
  const get = async (path:string)=>{
    if (path === '/repos/Aides-Project/components/actions/runs/42/attempts/1/jobs?per_page=100') return details
    assert.match(path,/^\/repos\/Aides-Project\/components\/actions\/workflows\/registry\.yml\/runs\?branch=main&status=success&created=/)
    return index
  }
  const scan = () => activationReceipts({get,after:Date.parse(time(15)),before:Date.parse(time(50))})
  return {run,jobs,index,details,scan}
}

test('only the official main publisher can attest successful public activation',async()=>{
  assert.deepEqual(await fixture().scan(),[receipt])
  for (const change of [
    {workflow_id:15},{head_branch:'untrusted'},{event:'pull_request'},{path:'another.yml'},
    {head_repository:{id:2}},{repository:{id:3}},{conclusion:'failure'}
  ]) {
    const {run,scan} = fixture()
    Object.assign(run,change)
    assert.deepEqual(await scan(),[])
  }
})

test('a job title alone, another attempt or activation outside the actual publish step proves nothing',async()=>{
  for (const mutate of [
    jobs=>jobs[0].steps[0].conclusion='skipped', jobs=>jobs[0].steps[0].started_at=time(24),
    jobs=>jobs[0].steps[0].completed_at=time(21),jobs=>jobs[1].run_attempt=2,
    jobs=>jobs[1].steps[0].name='not a read-back',jobs=>jobs[2].head_sha='c'.repeat(40),
    jobs=>jobs[2].name+='x',jobs=>jobs[2].started_at=time(31)
  ] as ((jobs:ReturnType<typeof fixture>['jobs'])=>unknown)[]) {
    const {jobs,scan}=fixture()
    mutate(jobs)
    assert.deepEqual(await scan(),[])
  }
})

test('incomplete job and workflow pagination fails closed',async()=>{
  for (const index of ['index','details'] as const) {
    const sample=fixture()
    sample[index].total_count++
    await assert.rejects(sample.scan,/Incomplete/)
  }
})
