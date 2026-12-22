import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { folder, pack } from '../lib/archive.mts'
import { reviewedChecks, compare, resolveSource, toolsCommit, registered, bounded } from '../../registry/sources.mts'
import { scan } from '../../registry/generate.mts'

const files = folder('examples/observations')
const source = {id:'observations',repositoryID:42,category:'demo'}
const repository = 'Aides-Project/comp-observations'
function fixture(format = 'sha256') {
  const sha = 'a'.repeat(format === 'sha256' ? 64 : 40)
  const repo = {id:42,owner:{id:368857922,type:'Organization'},private:false,archived:false,fork:false,full_name:repository,default_branch:'main'}
  const branch = {protected:true,commit:{sha}}
  const tree = [...files].map(([path,b]) => ({
    path:'component/'+path,mode:'100644',type:'blob',size:b.length,
    sha:createHash(format).update('blob '+b.length+'\0').update(b).digest('hex')
  }))
  const run = {head_sha:sha,head_branch:'main',event:'push',path:'.github/workflows/check.yml',conclusion:'success',
    repository:{id:42},head_repository:{id:42},id:765,
    referenced_workflows:[{path:'Aides-Project/components/.github/workflows/check.yml@'+toolsCommit,sha:toolsCommit}]}
  const tags = [{name:'v1.0.0',commit:{sha:'b'.repeat(40)}},{name:'v1.0.1',commit:{sha}},{name:'v2.0.0-rc',commit:{sha}}]
  const history = {status:'ahead',merge_base_commit:{sha}}
  const get = async (path:string): Promise<any> => {
    const key = path.slice(('/repos/'+repository).length)
    if (key === '') return repo
    if (key === '/branches/main') return branch
    if (key.startsWith('/git/trees/')) return {truncated:false,tree}
    if (key.startsWith('/actions/workflows/')) return {workflow_runs:[run]}
    if (key.startsWith('/tags?')) return tags
    if (key.startsWith('/compare/')) return history
    throw new Error('Unexpected request '+path)
  }
  const read = async (repo:string,commit:string,path:string) => {
    assert.equal(commit,sha)
    assert.equal(repo,repository)
    return files.get(path.slice('component/'.length))!
  }
  return {get,read,tree,repo,run,tags,history,branch}
}

test('official scanner uses full Git IDs, protected main, trusted workflow and canonical package bytes',async()=>{
  const registrations = registered()
  assert.ok(registrations.length > 0)
  assert.deepEqual(registrations.map(r=>r.id),[...new Set(registrations.map(r=>r.id))].sort())
  assert.ok(compare('1.10.0','1.9.99')>0)
  for (const fmt of ['sha1','sha256']) {
    const {get,read,branch,history} = fixture(fmt)
    branch.commit.sha = 'd'.repeat(history.merge_base_commit.sha.length)
    const result = await resolveSource(source,undefined,get,read)
    assert.ok(result)
    assert.equal(result.entry.commit,history.merge_base_commit.sha)
    assert.equal(result.runID,765)
    assert.deepEqual(result.zip,pack(files))
    const prior = {...result.entry,digest:'0'.repeat(64)}
    await assert.rejects(resolveSource(source,prior,get,read),/immutable/)
    history.status = 'diverged'
    await assert.rejects(resolveSource(source,undefined,get,read),/history/)
  }
})
test('identity, source tree, CI and tag are all required',async()=>{
  const faults: ((f:ReturnType<typeof fixture>)=>unknown)[] = [
    f=>f.branch.protected=false, f=>f.repo.owner.id=1, f=>f.repo.id=1, f=>f.repo.fork=true,
    f=>f.tree[0].sha='b'.repeat(64), f=>f.tree[0].mode='120000', f=>f.tree[0].path='component/../secret',
    f=>f.run.conclusion='failure',f=>f.run.head_repository.id=9,f=>f.run.referenced_workflows[0].sha='c'.repeat(40),
    f=>f.tags[1].name='v1.0.2'
  ]
  for (const fault of faults) {
    const f = fixture()
    fault(f)
    await assert.rejects(resolveSource(source,undefined,f.get,f.read))
  }
  const {tags,get,read} = fixture()
  await assert.rejects(resolveSource(source,undefined,get,async (...args)=>{
    tags[1].commit.sha = '1'.repeat(64)
    return read(...args)
  }),/Tag moved/)
})
test('withdrawals exclude every affected version and never downgrade',async()=>{
  const {get,read,tags} = fixture()
  const previous = (await resolveSource(source,undefined,get,read))!.entry
  const withdrawn = {...source,withdrawnThrough:'1.0.1'}
  assert.equal(await resolveSource(withdrawn,previous,get,read),undefined)
  assert.equal(await resolveSource(withdrawn,undefined,get,read),undefined)
  assert.equal(await resolveSource({...withdrawn,paused:true},previous),undefined)
  await assert.rejects(resolveSource({...source,paused:true},previous),/withdrawn/)
  tags.splice(1,1)
  await assert.rejects(resolveSource(source,previous,get,read),/moved/)
  await assert.rejects(scan([], {entries:[previous]} as any),/withdrawal/)
})
test('streamed and declared sizes are enforced before consuming official bytes',async()=>{
  await assert.rejects(bounded(new Response('xyz'),2),/Oversized/)
  await assert.rejects(bounded(new Response('xyz',{headers:{'Content-Length':'4'}}),3),/oversized/)
  assert.equal((await bounded(new Response('xyz'),3)).toString(),'xyz')
})

test('each reviewed immutable workflow resolves to its actual revision',async()=>{
  for(const revision of reviewedChecks) {
    const {get,read,run}=fixture()
    const ref=run.referenced_workflows[0]
    ref.sha=revision
    ref.path='Aides-Project/components/.github/workflows/check.yml@'+revision
    assert.equal((await resolveSource(source,undefined,get,read))?.toolsCommit,revision)
    for(const path of [ref.path.replace('components/','fork/'),ref.path.replace(revision,'main'),ref.path.replace('check.yml','release.yml')]) {
      ref.path=path
      await assert.rejects(resolveSource(source,undefined,get,read),/approved/)
    }
  }
})
test('mixed sources stay ordered, identify a failure and stop on rate limiting',async()=>{
  const entries=Array.from({length:100},(_,i)=>({...source,id:'test-'+i,repositoryID:i+1}))
  let calls=0
  const {get,read}=fixture()
  const candidate=(await resolveSource(source,undefined,get,read))!
  const resolve=async (s:typeof source)=>{
    calls++
    return {...candidate,entry:{...candidate.entry,id:s.id},toolsCommit:reviewedChecks[s.repositoryID%2]}
  }
  for(const count of [6,10,100]){
    const result=await scan(entries.slice(0,count),undefined,resolve)
    assert.deepEqual(result.map(c=>c.entry.id),entries.slice(0,count).map(s=>s.id))
    assert.equal(new Set(result.map(c=>c.toolsCommit)).size,2)
  }
  calls=0
  await assert.rejects(scan(entries,undefined,async s=>{
    if(s.repositoryID===6) throw Error('429 rate limit')
    return resolve(s)
  }),/test-5 .*429/)
  assert.equal(calls,5)
})
