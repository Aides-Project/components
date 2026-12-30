import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { folder, pack, sha256 } from '../lib/archive.mts'
import { ledger } from '../../registry/discover.mts'
import { review } from '../../registry/review.mts'
import { toolsCommit } from '../../registry/sources.mts'
import { ownerID } from '../../registry/verify.mts'

const source = {id:'observations',repositoryID:42,category:'knowledge'}
const repository = 'Aides-Project/comp-observations'
const records = ledger([],[source])
const files = folder('examples/observations')
const sections = ['Overview','Features','Getting started','Examples','Requirements','Permissions','Development','Contributing','License']
const readme = sections.map(s=>'## '+s+'\n\nRecord observations.').join('\n\n')
const changelog = '## 1.0.2\n\n### Fixed\n\n- Show the last observation.'
function fixture({docs = readme, log = changelog, format = 'sha256', packageFiles = files} = {}) {
  const sha = 'a'.repeat(format === 'sha256'?64:40)
  const repo = {id:42,name:'comp-observations',owner:{id:ownerID,type:'Organization',login:'Aides-Project'},
    private:false,visibility:'public',archived:false,disabled:false,is_template:false,fork:false,
    full_name:repository,default_branch:'main',description:'Observe counts.'}
  const branch = {protected:true,commit:{sha}}
  const rulesets = ['branch','tag'].map((target,index)=>({
    id:index+1,target,source:repository,source_type:'Repository',enforcement:'active',bypass_actors:[] as any[],
    conditions:{ref_name:{exclude:[] as string[],include:[index?'refs/tags/v*':'refs/heads/main']}},
    rules:[{type:'deletion'},{type:index?'update':'non_fast_forward'}]
  }))
  const run = {head_sha:sha,head_branch:'main',event:'push',path:'.github/workflows/check.yml',status:'completed',conclusion:'success',
    repository:{id:42},head_repository:{id:42},id:76,
    referenced_workflows:[{path:'Aides-Project/components/.github/workflows/check.yml@'+toolsCommit,sha:toolsCommit}]}
  const tags = [{name:'v1.0.2',commit:{sha}},{name:'v2.0.0-rc',commit:{sha}}]
  const tracked = new Map([['README.md',Buffer.from(docs)],['CHANGELOG.md',Buffer.from(log)]])
  for (const [path,b] of packageFiles) tracked.set('component/'+path,b)
  const tree = [...tracked].map(([path,b])=>({
    path,mode:'100644',type:'blob',size:b.length,
    sha:createHash(format).update('blob '+b.length+'\0').update(b).digest('hex')
  }))
  const get = async (path:string):Promise<any> => {
    const key = path.slice(('/repos/'+repository).length)
    if (!key) return repo
    if (key.startsWith('/rulesets?')) return rulesets
    if (key.startsWith('/rulesets/')) return rulesets.find(x=>x.id===Number(key.split('/')[2]))
    if (key === '/branches/main') return branch
    if (key === '/git/trees/'+sha+'?recursive=1') return {truncated:false,tree}
    if (key.startsWith('/actions/workflows/')) return {workflow_runs:[run]}
    if (key.startsWith('/tags?')) return tags
    throw Error('Unexpected request '+path)
  }
  const read = async (name:string,commit:string,path:string) => {
    assert.equal(name,repository)
    if (commit === 'main') assert.equal(path,'component/component.json')
    else assert.equal(commit,sha)
    return tracked.get(path)
  }
  return {get,read,records,repo,branch,rulesets,run,tags,tree,tracked,sha}
}

test('first registration repeats source, stable release, actual CI, protected refs, docs and canonical package checks',async()=>{
  for (const format of ['sha1','sha256']) {
    const f = fixture({format})
    const result = await review(source.id,f)
    assert.deepEqual(result.registration,source)
    assert.equal(result.commit,f.sha)
    assert.equal(result.digest,sha256(pack(files)))
    assert.equal(result.runID,f.run.id)
    assert.equal(result.tag,'v1.0.2')
    assert.equal(result.rules.tag.bypass,'api-verified')
    assert.equal(records.pending.has(source.id),true)
  }
})

test('missing, previously active or withdrawn identities cannot be promoted',async()=>{
  for (const registry of [ledger([],[]),ledger([source],[]),ledger([],[{...source,withdrawnThrough:'1.0.0'}]),
    ledger([],[{...source,withdrawnThrough:'1.0.0',paused:true}]),
    ledger([],[{...source,withdrawnThrough:'1.0.0',retired:true}])]) {
    await assert.rejects(review(source.id,{records:registry}),/pending identity/)
  }
})

test('changes to protection, eligibility, CI, package, docs or About block registration',async()=>{
  const edits:((f:ReturnType<typeof fixture>)=>void)[] = [
    f=>f.repo.id++,f=>f.repo.owner.id++,f=>f.repo.is_template=true,f=>f.repo.description=' ',
    f=>f.rulesets.pop(),f=>f.rulesets[1].conditions.ref_name.exclude.push('refs/tags/v1.0.2'),
    f=>f.rulesets[1].conditions.ref_name.include=['refs/tags/v2*'],f=>f.rulesets[1].rules.pop(),
    f=>f.rulesets[0].enforcement='evaluate',f=>f.rulesets[0].rules.shift(),f=>f.branch.protected=false,
    f=>f.run.conclusion='failure',f=>f.run.referenced_workflows[0].sha='f'.repeat(40),
    f=>f.tags.shift(),f=>f.tags[0].name='v1.0.3',f=>f.tree[2].mode='120000',
    f=>f.tree[0].mode='120000',f=>f.tree[1].sha='b'.repeat(64),f=>f.tracked.delete('component/component.json')
  ]
  for (const edit of edits) {
    const f = fixture()
    edit(f)
    await assert.rejects(review(source.id,f),undefined,String(edit))
  }
  await assert.rejects(review(source.id,fixture({log:'## 2.0.0\n### Fixed\n- Newer.\n'+changelog})),/publication check/)
  await assert.rejects(review(source.id,fixture({docs:'## Overview\nDraft'})),/publication check/)
  await assert.rejects(review(source.id,fixture({log:changelog.replace('1.0.2','1.0.3')})),/publication check/)
  const f = fixture()
  await assert.rejects(review(source.id,{...f,read:async (...args)=>{
    if (args[1] !== 'main') f.tags[0].commit.sha = 'c'.repeat(64)
    return f.read(...args)
  }}),/Tag moved/)
})

test('hidden bypass data requires specific independent confirmation and visible exceptions cannot be waived',async()=>{
  const f = fixture()
  Reflect.deleteProperty(f.rulesets[0],'bypass_actors')
  await assert.rejects(review(source.id,{...f,checked:new Set([2])}),/hidden bypass/)
  const checked = new Set([1,2])
  const result = await review(source.id,{...f,checked})
  assert.equal(result.rules.branch.bypass,'maintainer-confirmed')
  f.rulesets[1].bypass_actors.push({actor_id:45})
  await assert.rejects(review(source.id,{...f,checked}),/Unexpected bypass/)
})

test('changing only the starter manifest leaves an ineligible template package',async()=>{
  const starter = folder('examples/writing')
  const manifest = {...JSON.parse(starter.get('component.json')!.toString()),name:'Observations',id:source.id,version:'1.0.2'}
  starter.set('component.json',Buffer.from(JSON.stringify(manifest)))
  await assert.rejects(review(source.id,fixture({packageFiles:starter})),/template Skill/)
})
