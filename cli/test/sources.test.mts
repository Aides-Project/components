import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { folder, pack } from '../lib/archive.mts'
import { resolveChannels, reviewedChecks, legacyChecks, compare, resolveSource, toolsCommit, registered, bounded } from '../../registry/sources.mts'
import {legacyObservations} from '../../conformance/registry/legacy.mts'
import {describe} from '../../registry/package.mts'
import { scan } from '../../registry/publish.mts'

const files = folder('examples/observations')
const source = {id:'observations',repositoryID:42,category:'demo'}
const repository = 'Aides-Project/comp-observations'
function fixture(format = 'sha256', files = folder('examples/observations'), letter = 'a') {
  const sha = letter.repeat(format === 'sha256' ? 64 : 40)
  const repo = {id:42,owner:{id:368857922,type:'Organization'},private:false,archived:false,fork:false,full_name:repository,default_branch:'main'}
  const branch = {protected:true,commit:{sha}}
  const tree = [...files].map(([path,b]) => ({
    path:'component/'+path,mode:'100644',type:'blob',size:b.length,
    sha:createHash(format).update('blob '+b.length+'\0').update(b).digest('hex')
  }))
  const run = {head_sha:sha,head_branch:'main',event:'push',path:'.github/workflows/check.yml',status:'completed',conclusion:'success',
    repository:{id:42},head_repository:{id:42},id:765,
    referenced_workflows:[{path:'Aides-Project/components/.github/workflows/check.yml@'+toolsCommit,sha:toolsCommit}]}
  const tags = [{name:'v1.0.0',commit:{sha:'b'.repeat(40)}},{name:'v1.0.2',commit:{sha}},{name:'v2.0.0-rc',commit:{sha}}]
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
    f=>f.run.status='in_progress',f=>f.run.conclusion='failure',f=>f.run.head_repository.id=9,f=>f.run.referenced_workflows[0].sha='c'.repeat(40),
    f=>f.tags[1].name='v1.0.3', f=>f.tags.splice(0), f=>f.tags.push(f.tags[1])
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
  const withdrawn = {...source,withdrawnThrough:'1.0.2'}
  assert.equal(await resolveSource(withdrawn,previous,get,read),undefined)
  assert.equal(await resolveSource(withdrawn,undefined,get,read),undefined)
  assert.equal(await resolveSource({...withdrawn,paused:true},previous),undefined)
  await assert.rejects(resolveSource({...source,paused:true},previous),/withdrawn/)
  tags.splice(1,1)
  await assert.rejects(resolveSource(source,previous,get,read),/moved/)
  await assert.rejects(scan([], {1:{entries:[previous]}} as any),/withdrawal/)
})
test('retirement requires an explicit marker and a stable withdrawal floor, separate from suspension',t=>{
  const root=mkdtempSync(join(tmpdir(),'registry-retired-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const parse=(extra:object)=>{
    writeFileSync(join(root,source.id+'.json'),JSON.stringify({...source,...extra}))
    return registered(root)
  }
  const floor={withdrawnThrough:'1.0.0'}
  for(const extra of [{},floor,{...floor,paused:true},{...floor,paused:false},{...floor,retired:true}])
    assert.deepEqual(parse(extra),[{...source,...extra}])
  for(const extra of [{retired:true},{retired:true,withdrawnThrough:'1.0.0-rc1'},
    {...floor,retired:true,paused:true},{...floor,retired:true,paused:false},{...floor,retire:true},
    ...[false,'true',null,1,{}].map(retired=>({...floor,retired}))])
    assert.throws(()=>parse(extra),/Invalid registration/)
})
test('retired sources ignore higher tags and archived repositories without weakening ordinary releases',async()=>{
  const {get,read,repo}=fixture()
  const floor={...source,withdrawnThrough:'1.0.0'}
  const retired={...floor,retired:true as const}
  const next=await resolveChannels(floor,{},get,read)
  assert.equal(next[2]?.entry.version,'1.0.2')
  const never=async()=>assert.fail('No repository or tag requests for retirement')
  assert.deepEqual(await resolveChannels(retired,{},never,never),{})
  repo.archived=true
  assert.deepEqual(await resolveChannels(retired,{},get,read),{})
  await assert.rejects(resolveChannels(floor,{},get,read),/Unverified source/)
  const old=next[2]!.entry
  const covered={...retired,withdrawnThrough:old.version}
  assert.deepEqual(await resolveChannels(covered,{2:old},never,never),{})
  await assert.rejects(resolveChannels(retired,{2:old},never,never),/floor below/)
  await assert.rejects(resolveChannels(covered,{2:{...old,repositoryID:777}},never,never),/replacement/)
  await assert.rejects(resolveChannels({...source,retired:true},{},never,never),/Invalid retirement/)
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
    // This legacy fixture has no root documentation.
    if (legacyChecks.includes(revision)) {
      const candidate = await resolveSource(source,undefined,get,read)
      assert.equal(candidate?.toolsCommit,revision)
      assert.deepEqual(await resolveSource(source,candidate!.entry,get,read),candidate)
    } else await assert.rejects(resolveSource(source,undefined,get,read),/publication file README/)
    assert.equal(await resolveSource({...source,withdrawnThrough:'1.0.2'},undefined,get,read),undefined)
    for(const path of [ref.path.replace('components/','fork/'),ref.path.replace(revision,'main'),ref.path.replace('check.yml','release.yml')]) {
      ref.path=path
      await assert.rejects(resolveSource(source,undefined,get,read),/approved/)
    }
  }
})
test('the 0.8.3 tools pin checks tagged SHA-256 documents and keeps new packages in v2', async()=>{
  const pin='62a415fbe88026cf3556d43ffaf778fe7aac7020'
  const demo=JSON.parse(readFileSync('conformance/oauth/v2/component.json','utf8'))
  const pkg=new Map([
    ['component.json',Buffer.from(JSON.stringify({...demo,id:source.id,version:'1.0.2'}))],
    ['connector/demo.json',readFileSync('conformance/oauth/v2/connector.json')]
  ])
  const f=fixture('sha256',pkg)
  f.run.referenced_workflows=[{path:'Aides-Project/components/.github/workflows/check.yml@'+pin,sha:pin}]
  const previous={2:describe(pack(pkg),{...source,commit:f.branch.commit.sha})}
  await assert.rejects(resolveChannels(source,{},f.get,f.read),{code:'migration'})
  await assert.rejects(resolveChannels(source,previous,f.get,f.read),/publication file README/)
  const docs=new Map([
    ['README.md',readFileSync('conformance/publication/README.md')],
    ['CHANGELOG.md',Buffer.from('## 1.0.2\n\n### Fixed\n\n- Show the last observation.\n')]
  ])
  for(const [path,bytes] of docs) f.tree.push({
    path,mode:'100644',type:'blob',size:bytes.length,
    sha:createHash('sha256').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
  })
  const read=async (repo:string,commit:string,path:string)=>docs.get(path) ?? f.read(repo,commit,path)
  const result=await resolveChannels(source,previous,f.get,read)
  assert.equal(result[1],undefined)
  assert.equal(result[2]?.toolsCommit,pin)
  assert.equal(result[2]?.entry.minAidesVersion,'0.8.3')
  assert.deepEqual(result[2]?.zip,pack(pkg))
  docs.get('CHANGELOG.md')![0] ^= 1
  await assert.rejects(resolveChannels(source,{2:result[2]!.entry},f.get,read),/publication blob identity/)
})
test('Apple, migration and Drive pins qualify individually, never as mixed references', async()=>{
  const first='f2e094764acd8a3b23902e90431e4d6588d29020'
  const migrations='07850b93df625466e0aa34ba7fdd6c41aa94cb81'
  const drive='1148f26b28a698cbe842ac3bab62f0c66e4125aa'
  const controls='45e231ea32c70aa662420b04540234324b89ae4a'
  const maps='bb2d56b006abea5aeef6d83cda1ef158d635e01b'
  const panels='5e3d8703b6fb866105a1fd88a3a529104d2b8a6e'
  const lookup='1e0dbc31301348e69835eaa5a08df7d876e994f8'
  const webdav='f1d1bbafa0307138d68067121f5e02eb0ff8376d'
  const revisions=[first,migrations,drive,controls,maps,panels,lookup,webdav]
  const {get,read,run}=fixture()
  for(const sha of revisions){
    const ref={path:'Aides-Project/components/.github/workflows/check.yml@'+sha,sha}
    run.referenced_workflows=[ref]
    assert.equal((await resolveSource(source,undefined,get,read))?.toolsCommit,sha)
    for(const other of revisions.filter(revision=>revision!==sha)){
      ref.sha=other
      await assert.rejects(resolveSource(source,undefined,get,read),/approved/)
    }
  }
})
test('the OAuth template check pin qualifies only with matching protected main evidence',async()=>{
  // The single reference from template-comp-repo d00d6d2, run 51331506430.
  // Only the workflow reference transfers to a registered package's own CI.
  const sha='979c7e822a3f569750b74ede48faa4b0455fa79f'
  const previous='e1337eb75ffa3eab055106543100abb69d5bdae2'
  const check=(sha:string)=>({path:'Aides-Project/components/.github/workflows/check.yml@'+sha,sha})
  const {get,read,run}=fixture()
  run.referenced_workflows=[check(sha)]
  assert.equal((await resolveSource(source,undefined,get,read))?.toolsCommit,sha)
  run.head_branch='development/authorization'
  await assert.rejects(resolveSource(source,undefined,get,read),/approved/)
  run.head_branch='main'
  for(const references of [
    [check('c'.repeat(40))],
    [{...check(previous),sha}],
    [{...check(sha),sha:previous}],
    [check(sha),check(previous)]
  ]) {
    run.referenced_workflows=references
    await assert.rejects(resolveSource(source,undefined,get,read),/approved/)
  }
  run.referenced_workflows=[check(previous)]
  assert.equal((await resolveSource(source,undefined,get,read))?.toolsCommit,previous)
})
test('mixed sources stay ordered, identify a failure and stop on rate limiting',async()=>{
  const entries=Array.from({length:100},(_,i)=>({...source,id:'test-'+i,repositoryID:i+1}))
  let calls=0
  const {get,read}=fixture()
  const candidate=(await resolveSource(source,undefined,get,read))!
  const resolve=async (s:typeof source)=>{
    calls++
    return {2:{...candidate,entry:{...candidate.entry,id:s.id,repositoryID:s.repositoryID},toolsCommit:reviewedChecks[s.repositoryID%2]}}
  }
  for(const count of [6,10,100]){
    const result=(await scan(entries.slice(0,count),undefined,resolve))[2]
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

test('legacy renewal requalifies the exact signed tag, CI and bytes behind a newer release',async()=>{
  const original=legacyObservations()
  const legacy = fixture('sha256',original)
  legacy.tags[1].name='v1.0.1'
  const signed=describe(pack(original),{...source,commit:legacy.branch.commit.sha})
  await assert.rejects(resolveChannels(source,{},legacy.get,legacy.read),{code:'migration'})
  await assert.rejects(resolveChannels(source,{1:signed},legacy.get,legacy.read,'registration'),{code:'migration'})
  const first = await resolveChannels(source,{1:signed,2:signed},legacy.get,legacy.read)
  assert.equal(first[1],first[2])
  const old = first[1]!.entry
  const upgraded = folder('examples/writing')
  upgraded.set('component.json',Buffer.from(JSON.stringify({
    ...JSON.parse(upgraded.get('component.json')!.toString()),id:source.id,version:'2.0.0',minAidesVersion:'0.8.0'
  })))
  const current = fixture('sha256',upgraded,'c')
  current.tags[1].name='v1.0.1'
  current.tags[1].commit = {sha:old.commit}
  current.tags.push({name:'v2.0.0',commit:current.branch.commit})
  const get = (path:string)=>path.includes(old.commit) ? legacy.get(path) : current.get(path)
  const read = (repo:string,commit:string,path:string)=>
    (commit === old.commit ? legacy : current).read(repo,commit,path)
  const fresh = await resolveChannels(source,{},get,read)
  assert.equal(fresh[1],undefined)
  assert.equal(fresh[2]?.entry.version,'2.0.0')
  const previous = {1:old,2:fresh[2]!.entry}
  const result = await resolveChannels(source,previous,get,read)
  assert.deepEqual(result[1],first[1])
  assert.deepEqual(result[2],fresh[2])
  assert.deepEqual(await resolveChannels({...source,withdrawnThrough:'1.0.2'},previous,get,read),fresh)
  const never=async()=>assert.fail('Retired source should not need its repository')
  const retired={...source,retired:true as const,withdrawnThrough:previous[2].version}
  assert.deepEqual(await resolveChannels(retired,previous,never,never),{})
  await assert.rejects(resolveChannels({...retired,withdrawnThrough:old.version},previous,never,never),/floor below/)
  await assert.rejects(resolveChannels(retired,{...previous,1:{...old,repositoryID:43}},never,never),/replacement/)
  await assert.rejects(resolveChannels({...source,paused:true,withdrawnThrough:'1.0.2'},previous,get,read),/withdrawn/)
  await assert.rejects(resolveChannels(source,{...previous,1:{...old,repositoryID:43}},get,read),/replacement/)
  await assert.rejects(resolveChannels(source,{...previous,1:{...old,digest:'f'.repeat(64)}},get,read),/immutable/)
  legacy.run.conclusion='failure'
  await assert.rejects(resolveChannels(source,previous,get,read),/approved/)
  legacy.run.conclusion='success'
  legacy.history.status='diverged'
  await assert.rejects(resolveChannels(source,previous,get,read),/history/)
  legacy.history.status='ahead'
  await assert.rejects(resolveChannels(source,previous,get,async (...args)=>{
    current.tags[1].commit.sha='d'.repeat(64)
    return read(...args)
  }),/moved/)
})

test('registration and new check pins verify the exact tagged Git blobs even after main changes',async t=>{
  const cwd = mkdtempSync(join(tmpdir(),'aides-publication-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const git = (...args:string[])=>execFileSync('git',args,{cwd,stdio:'pipe',env:{
    PATH:process.env.PATH,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',
    GIT_AUTHOR_NAME:'Test',GIT_COMMITTER_NAME:'Test',GIT_AUTHOR_EMAIL:'test@example.invalid',GIT_COMMITTER_EMAIL:'test@example.invalid'
  }})
  git('init','--quiet','--template=','--initial-branch=main')
  cpSync('examples/observations',join(cwd,'component'),{recursive:true})
  const readme = readFileSync('conformance/publication/README.md')
  const notes = '## 1.0.2\n\n### Fixed\n\n- Show the last observation.\n'
  const commit = (log:string, guide = readme)=>{
    writeFileSync(join(cwd,'README.md'),guide)
    writeFileSync(join(cwd,'CHANGELOG.md'),log)
    git('add','.')
    git('commit','--quiet','-m','Test documents')
    return git('rev-parse','HEAD').toString().trim()
  }
  const invalid = [
    commit('## Unreleased\n'),
    commit(notes+notes),
    commit('## 1.0.2\n### Added\n- TODO\n'),
    commit('## 2.0.0\n### Fixed\n- Later change.\n'+notes),
    commit(notes,Buffer.from('## Overview\nIncomplete README.'))
  ]
  const valid = commit(notes)
  const head = commit('## Unreleased\n\n'+notes)
  const resolve = (sha:string, pin:string, altered = false)=>{
    const f = fixture('sha1')
    f.branch.commit.sha = head
    f.history.merge_base_commit.sha = sha
    f.tags[1].commit.sha = f.run.head_sha = sha
    f.run.referenced_workflows = [{path:'Aides-Project/components/.github/workflows/check.yml@'+pin,sha:pin}]
    const get = async (path:string)=>{
      if (!path.includes('/git/trees/')) return f.get(path)
      assert.equal(path,'/repos/'+repository+'/git/trees/'+sha+'?recursive=1')
      const tree = git('ls-tree','-rl',sha).toString().trim().split('\n').map(line=>{
        const [mode,type,hash,size,path] = line.split(/\s+/)
        return {mode,type,sha:hash,size:Number(size),path}
      })
      return {truncated:false,tree}
    }
    const read = async (repo:string,commit:string,path:string)=>{
      assert.equal(repo,repository)
      assert.equal(commit,sha)
      return git('show',(altered && path==='CHANGELOG.md' ? head : commit)+':'+path)
    }
    // First registration enforces the same checks even before pin rotation.
    return resolveChannels(source,{},get,read,pin === toolsCommit ? 'registration' : 'scan')
  }
  for (const pin of [toolsCommit,...reviewedChecks.filter(sha=>!legacyChecks.includes(sha))]) {
    for (const sha of invalid) await assert.rejects(resolve(sha,pin),/publication check --version 1.0.2/)
    await assert.rejects(resolve(valid,pin,true),/publication blob identity/)
    const result = await resolve(valid,pin)
    assert.equal(result[1],undefined)
    assert.equal(result[2]?.toolsCommit,pin)
    assert.equal(result[2]?.entry.commit,valid)
    assert.deepEqual(result[2]?.zip,pack(files))
  }
})
