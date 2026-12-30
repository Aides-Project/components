import test from 'node:test'
import assert from 'node:assert/strict'
import {showcaseGitHub} from '../../registry/showcase-github.mts'
import {ownerID} from '../../registry/verify.mts'

const source = {id:'demo', repository:'Aides-Project/comp-demo', ownerID,
  repositoryID:3, version:'1.1.0', commit:'a'.repeat(64)}
const env = {SHOWCASE_TOKEN:'scoped', GH_TOKEN:'reader', GITHUB_REF:'refs/heads/main', GITHUB_REF_PROTECTED:'true',
  GITHUB_ACTIONS:'true', GITHUB_REPOSITORY:'Aides-Project/components'}

test('require protected main and a separate credential, never send credentials to raw content',async () => {
  for (const key of Object.keys(env).filter(key => key !== 'GH_TOKEN'))
    assert.throws(()=>showcaseGitHub({...env,[key]:''},true),/protected main|central showcase/)
  const writes = []
  const api = showcaseGitHub(env,true, async (url,options)=>{
    assert.equal(options.redirect,'error')
    if (url.startsWith('https://raw.githubusercontent.com/')) {
      assert.equal(options.headers,undefined)
      assert.equal(url,'https://raw.githubusercontent.com/' + source.repository + '/' + source.commit + '/CHANGELOG.md')
      return new Response('changes')
    }
    assert.equal(options.headers.Authorization,'Bearer scoped')
    writes.push([url, options.method, JSON.parse(options.body)])
    return Response.json({}, {status:options.method === 'POST' ? 201 : 200})
  })
  assert.equal(await api.changelog(source),'changes')
  await api.create(source,{tag_name:'v1.1.0',target_commitish:source.commit,make_latest:'false'})
  await api.update(source,22,{body:'withdrawn',make_latest:'false'})
  const base = 'https://api.github.com/repos/' + source.repository + '/releases'
  assert.deepEqual(writes,[
    [base,'POST',{tag_name:'v1.1.0',make_latest:'false',draft:false,prerelease:false,generate_release_notes:false}],
    [base+'/22','PATCH',{body:'withdrawn',make_latest:'false'}]
  ])
  await assert.rejects(showcaseGitHub(env,false).create(source,{tag_name:'v1.1.0',target_commitish:source.commit}),/Read-only/)
  await assert.rejects(api.releases({...source,repository:'someone/comp-demo'}),/Unexpected repository/)
})

test('verify annotated and lightweight tags, reject changes, missing refs and rate limits', async () => {
  const sha = 'b'.repeat(64)
  let commit = source.commit, type = 'tag'
  const api = showcaseGitHub(env,false,async (url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer reader')
    const object = {type:'commit',sha:commit}
    if (url.endsWith('/git/ref/tags/v1.1.0')) return Response.json({ref:'refs/tags/v1.1.0',object:type==='tag'?{sha,type}:object})
    assert.ok(url.endsWith('/git/tags/'+sha))
    return Response.json({sha,object})
  })
  await api.verifyTag(source)
  type = 'commit'
  await api.verifyTag(source)
  commit = 'd'.repeat(64)
  await assert.rejects(api.verifyTag(source),/moved/)
  for (const status of [404,429])
    await assert.rejects(showcaseGitHub(env,false,async()=>new Response('',{status})).verifyTag(source),new RegExp(String(status)))
})

test('reject missing or bypassed tag protection, mismatched repository and unprotected main',async()=>{
  const repo = {id:3,full_name:source.repository,owner:{type:'Organization',id:ownerID},private:false,
    fork:false,archived:false,is_template:false,default_branch:'main'}
  const branch = {protected:true}
  const rule = {id:8,target:'tag',enforcement:'active',conditions:{ref_name:{exclude:[],include:['refs/tags/v*']}},
    rules:[{type:'deletion'},{type:'update'}],current_user_can_bypass:'never'}
  const api = showcaseGitHub(env,true,async url=>Response.json(url.endsWith('/branches/main')?branch:
    url.endsWith('/rulesets/8')?rule:url.includes('/rulesets?')?[rule]:repo))
  await api.protectedTag(source)
  rule.bypass_actors = [{}]
  await assert.rejects(api.protectedTag(source),/ruleset/)
  delete rule.bypass_actors
  rule.rules.pop()
  await assert.rejects(api.protectedTag(source),/ruleset/)
  branch.protected = false
  await assert.rejects(api.protectedTag(source),/Unprotected/)
  repo.id++
  await assert.rejects(api.protectedTag(source),/changed/)
})

test('list all drafts and published records across pages, reject duplicates',async()=>{
  const page = Array.from({length:100},(_,i)=>({id:i+1}))
  const api = showcaseGitHub(env,true,async url=>Response.json(url.endsWith('page=1')?page:[{id:101,draft:true}]))
  assert.equal((await api.releases(source))[100].draft,true)
  await assert.rejects(showcaseGitHub(env,true,async()=>Response.json(page)).releases(source),/pagination/)
})

test('self workflow requires a selected registered caller on protected main and checks every target', async()=>{
  const {registered} = await import('../../registry/sources.mts')
  const [first,second] = registered()
  const entry = {...source,...first,repository:'Aides-Project/comp-'+first.id}
  const caller = {...env,SHOWCASE_SELF:'true',GITHUB_REPOSITORY:entry.repository,GITHUB_REPOSITORY_ID:String(first.repositoryID),
    GITHUB_REPOSITORY_OWNER_ID:String(ownerID),GH_TOKEN:'self',SHOWCASE_TOKEN:'self'}
  let calls = 0
  const request = async (url,options)=>{
    assert.equal(url,'https://api.github.com/repos/'+entry.repository+'/releases')
    assert.equal(options.headers.Authorization,'Bearer self')
    calls++
    return Response.json({}, {status:201})
  }
  const run = (overrides={},component=first.id)=>showcaseGitHub({...caller,...overrides},true,request,component)
  for (const key of Object.keys(caller)) assert.throws(()=>run({[key]:''}))
  assert.throws(()=>showcaseGitHub(caller,true,request))
  assert.throws(()=>run({},second.id))
  assert.throws(()=>run({GITHUB_REPOSITORY_ID:String(second.repositoryID)}))
  assert.throws(()=>run({GITHUB_REPOSITORY:'Aides-Project/components'}))
  assert.throws(()=>run({GITHUB_REF:'refs/tags/v1.1.0'}))
  assert.throws(()=>run({GH_TOKEN:'different'}))
  assert.throws(()=>showcaseGitHub(caller,true,request,first.id,{...first,retired:true,withdrawnThrough:'1.0.0'}),
    /registered repository/)
  const api = run()
  const body = {tag_name:'v1.1.0',target_commitish:entry.commit,make_latest:'false'}
  await assert.rejects(api.create({...entry,repositoryID:second.repositoryID},body),/cannot target/)
  await assert.rejects(api.update({...entry,...second,repository:'Aides-Project/comp-'+second.id},1,body),/cannot target/)
  assert.equal(calls,0)
  await api.create(entry,body)
  assert.equal(calls,1)
})

test('a caller pinned before registration uses the verified current source and rejects a replacement',async()=>{
  const env = {SHOWCASE_SELF:'true',GH_TOKEN:'self',SHOWCASE_TOKEN:'self',GITHUB_ACTIONS:'true',
    GITHUB_REPOSITORY:source.repository,GITHUB_REPOSITORY_ID:String(source.repositoryID),GITHUB_REPOSITORY_OWNER_ID:String(ownerID),
    GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true'}
  const checked = {id:source.id,repositoryID:source.repositoryID,category:'productivity'}
  const run = registration=>showcaseGitHub(env,true,fetch,source.id,registration)
  assert.doesNotThrow(()=>run(checked))
  assert.throws(()=>run({...checked,id:'other'}))
  assert.throws(()=>run({...checked,repositoryID:source.repositoryID+1}))
})
