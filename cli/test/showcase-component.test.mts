import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {selfSource} from '../../registry/showcase-source.mts'
import {componentScope} from '../../registry/showcase-component.mts'

const source = {id:'foo',repositoryID:235,category:'demo'}
const caller = {
  GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'Aides-Project/comp-foo',GITHUB_REPOSITORY_ID:'235',
  GITHUB_REPOSITORY_OWNER_ID:'368857922',GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true',
  GITHUB_SHA:'a'.repeat(64),GITHUB_EVENT_NAME:'schedule',GH_TOKEN:'scoped',SHOWCASE_APPLY:'true',
  GITHUB_WORKFLOW_REF:'Aides-Project/comp-foo/.github/workflows/showcase.yml@refs/heads/main'
}
const tools = '/repos/Aides-Project/components'
const sha = 'b'.repeat(40)
function mock(registration:object|null=source,commit=caller.GITHUB_SHA) {
  return async (path:string)=>{
    if (path==='/repos/Aides-Project/comp-foo/branches/main') return {protected:true,commit:{sha:commit}}
    if (path===tools) return {id:1497383246,owner:{id:368857922},full_name:'Aides-Project/components'}
    if (path===tools+'/branches/main') return {protected:true,commit:{sha}}
    if (path===tools+'/contents/registry/entries?ref='+sha) return registration ? [{path:'registry/entries/foo.json'}] : []
    assert.equal(path,tools+'/contents/registry/entries/foo.json?ref='+sha)
    return {type:'file',path:'registry/entries/foo.json',encoding:'base64',content:Buffer.from(JSON.stringify(registration)).toString('base64')}
  }
}

test('Per-repository reconciliation binds the registered identity, current protected branch and version',async()=>{
  const env = {...caller,SHOWCASE_COMPONENT:'ignored',SHOWCASE_TOKEN:'ignored',SHOWCASE_VERSION:'1.2.0'}
  assert.deepEqual(await componentScope(env,mock(),[source]),{
    args:['--limit','10','--component','foo','--version','1.2.0'],apply:true
  })
  assert.deepEqual(await componentScope({...caller,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_SHA:sha,
    SHOWCASE_APPLY:'false',SHOWCASE_LIMIT:'1'},mock(source,sha),[source]),{
    args:['--limit','1','--component','foo'],apply:false
  })
})

test('A protected retirement stops old scoped callers without weakening identity or floor checks',async()=>{
  const floor={...source,withdrawnThrough:'1.0.0'}
  const retired={...floor,retired:true as const}
  for (const pinned of [[],[source],[floor],[retired]]) {
    assert.deepEqual(await selfSource(caller,mock(retired),pinned),retired)
    assert.deepEqual(await componentScope(caller,mock(retired),pinned),{skipped:'Retired component'})
  }
  for (const current of [floor,{...retired,repositoryID:1},{...retired,paused:true},
    {...retired,withdrawnThrough:'0.9.0'},{...retired,retired:'true'}])
    await assert.rejects(selfSource(caller,mock(current),[retired]),/Registration changed/)
})

test('Reject forks, pending entries, pull requests, branch drift, a stale pause or changed registration',async()=>{
  const never = async()=>assert.fail('No lookup expected')
  for (const key of Object.keys(caller)) {
    await assert.rejects(componentScope({...caller,[key]:key==='GH_TOKEN'?'':'invalid'},never,[source]),/registered protected|apply mode/)
  }
  for (const event of ['pull_request','pull_request_target','push']) {
    await assert.rejects(componentScope({...caller,GITHUB_EVENT_NAME:event},never,[source]),/registered protected/)
  }
  assert.equal(await componentScope(caller,mock(null),[]),undefined)
  assert.deepEqual(await componentScope(caller,mock(),[]),{args:['--limit','10','--component','foo'],apply:true})
  await assert.rejects(componentScope(caller,mock(source,sha),[source]),/component main/)
  await assert.rejects(componentScope({...caller,SHOWCASE_VERSION:'--apply'},mock(),[source]),/stable version/)
  const suspended = {...source,withdrawnThrough:'1.0.0',paused:true}
  assert.deepEqual(await selfSource(caller,mock(suspended),[source]),suspended)
  await assert.rejects(selfSource(caller,mock(),[suspended]),/Registration changed/)
  for (const change of [{paused:true},{withdrawnThrough:'not-stable'},{repositoryID:943}]) {
    await assert.rejects(componentScope(caller,mock({...source,...change}),[source]),/Registration changed|Invalid stable version/)
  }
})

test('Only full central pins can run and the reusable workflow never checks out caller code',()=>{
  const workflow = readFileSync(new URL('../../.github/workflows/showcase-component.yml',import.meta.url),'utf8')
  const script = workflow.split('        run: |\n')[1].split('      - uses:')[0]
  const pin = {
    TOOLS_REPOSITORY:'Aides-Project/components',TOOLS_SHA:sha,
    TOOLS_REF:'Aides-Project/components/.github/workflows/showcase-component.yml@'+sha
  }
  const check = (env:NodeJS.ProcessEnv)=>spawnSync('bash',['-e','-c',script],{env}).status
  assert.equal(check(pin),0)
  for (const change of [{TOOLS_REPOSITORY:'someone/fork'},{TOOLS_SHA:'main'},
    {TOOLS_REF:'Aides-Project/components/.github/workflows/showcase-component.yml@refs/heads/main'}]) {
    assert.equal(check({...pin,...change}),1)
  }
  assert.equal(workflow.match(/actions\/checkout@/g)?.length,1)
  assert.ok(workflow.includes('repository: ${{ job.workflow_repository }}'))
  assert.ok(workflow.includes('ref: ${{ job.workflow_sha }}'))
  assert.match(workflow,/permissions:\n  contents: write\njobs:/)
  assert.match(workflow,/environment: component-showcase/)
  assert.match(workflow,/persist-credentials: false/)
  assert.doesNotMatch(workflow,/secrets|pull_request|client_payload|SHOWCASE_APP_|R2_|REGISTRY_ED25519/)
})
