import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {childEnv,gate,selection,withInstallation} from '../../registry/showcase-workflow.mts'

const env = {
  GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'Aides-Project/components',GITHUB_REPOSITORY_ID:'1497383246',
  GITHUB_REPOSITORY_OWNER_ID:'368857922',GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true',
  GITHUB_SHA:'a'.repeat(40),GITHUB_EVENT_NAME:'workflow_dispatch',
  GITHUB_WORKFLOW_REF:'Aides-Project/components/.github/workflows/showcase.yml@refs/heads/main'
}
const head = async()=>({protected:true,commit:{sha:env.GITHUB_SHA}})
const automatic = {...env,SHOWCASE_ENABLED:'true',SHOWCASE_AUTOMATIC:'true'}
const manual = {inputs:{mode:'apply'}}
const sources = [{id:'example',category:'demo',repositoryID:1},{id:'second',category:'demo',repositoryID:2}]

test('Only the protected central workflow at current main can request changes',async()=>{
  for (const key of Object.keys(env)) {
    await assert.rejects(gate({...automatic,[key]:'unexpected'},manual,head),/protected showcase/)
  }
  await assert.rejects(gate(automatic,manual,async()=>({protected:true,commit:{sha:'b'.repeat(40)}})),/current/)
  await assert.rejects(gate(automatic,manual,async()=>({protected:false,commit:{sha:env.GITHUB_SHA}})),/current/)
  await assert.rejects(gate(env,manual,head),/disabled/)
  assert.equal(await gate({...env,SHOWCASE_ENABLED:'true'},manual,head),'apply')
  assert.equal(await gate(automatic,{inputs:{mode:'preview'}},head),'preview')
  for (const flags of [{},{SHOWCASE_ENABLED:'true'},{SHOWCASE_AUTOMATIC:'true'}]) {
    assert.equal(await gate({...env,...flags,GITHUB_EVENT_NAME:'schedule'},manual,head),'preview')
  }
  assert.equal(await gate({...automatic,GITHUB_EVENT_NAME:'schedule'},{},head),'apply')
})

test('Workflow completion wakes a reconciliation only after a successful publication step',async()=>{
  const workflow_run = {conclusion:'success',workflow_id:457630060,path:'.github/workflows/registry.yml',
    head_branch:'main',head_repository:{id:1497383246},event:'schedule',id:10,run_attempt:2}
  const trigger = {...automatic,GITHUB_EVENT_NAME:'workflow_run'}
  const name = 'Rebuild from reviewed Git data and publish enabled channels'
  for (const conclusion of ['success','skipped','failure']) {
    const result = await gate(trigger,{workflow_run},async path=>{
      if (path.endsWith('/branches/main')) return head()
      assert.equal(path,'/repos/Aides-Project/components/actions/runs/10/attempts/2/jobs?per_page=100')
      return {total_count:1,jobs:[{name:'reconcile',conclusion:'success',steps:[{name,conclusion}]}]}
    })
    assert.equal(result,conclusion==='success'?'apply':'skip')
  }
  for (const change of [{head_repository:{id:42}},{path:'check.yml'},{event:'pull_request'},
    {workflow_id:1},{conclusion:'failure'},{head_branch:'other'},{id:0},{run_attempt:-1}]) {
    await assert.rejects(gate(trigger,{workflow_run:{...workflow_run,...change}},head),/upstream/)
  }
})

test('Selection can only narrow the reviewed list. Non-manual events ignore payload inputs.',()=>{
  const inputs = {component:'example',version:'1.2.0',limit:'1'}
  assert.deepEqual(selection(env,{inputs},sources),{
    targets:[sources[0]],args:['--limit','1','--component','example','--version','1.2.0']
  })
  for (const change of [{component:'pending'},{component:''},{version:'1.2.0-rc1'},{limit:'--apply'},
    {limit:'0'},{limit:'101'},{version:'1.2.0\n--apply'},{version:'9007199254740992.0.0'}]) {
    assert.throws(()=>selection(env,{inputs:{...inputs,...change}},sources))
  }
  assert.throws(()=>selection(env,{},[]))
  assert.deepEqual(selection({...env,GITHUB_EVENT_NAME:'schedule'},{inputs},sources),{
    targets:sources,args:['--limit','10']
  })
})

test('Retirement narrows central targets without redirecting an explicit request or dropping pauses',()=>{
  const retired={...sources[0],retired:true as const,withdrawnThrough:'1.0.0'}
  const suspended={...sources[1],paused:true,withdrawnThrough:'2.0.0'}
  const reviewed=[retired,suspended]
  const explicit={inputs:{component:retired.id}}
  assert.deepEqual(selection({...env,GITHUB_EVENT_NAME:'schedule'},explicit,reviewed).targets,[suspended])
  assert.deepEqual(selection(env,{},reviewed).targets,[suspended])
  assert.deepEqual(selection(env,{inputs:{component:suspended.id}},reviewed).targets,[suspended])
  assert.throws(()=>selection(env,explicit,reviewed),/Unknown component/)
  assert.throws(()=>selection(env,{},[retired]),/Unknown component/)
})

const app = {...env,SHOWCASE_APP_ID:'12',SHOWCASE_INSTALLATION_ID:'34',SHOWCASE_APP_PRIVATE_KEY:'synthetic'}
const installation = {id:34,app_id:12,account:{id:368857922},target_type:'Organization',repository_selection:'selected'}
const scoped = {token:'synthetic.token',permissions:{metadata:'read',contents:'write'},
  repositories:[{id:1,full_name:'Aides-Project/comp-example'}],expires_at:new Date(Date.now()+3600_000).toISOString()}

function mock(info:object, result:object) {
  const calls:string[] = []
  const request:typeof fetch = async(url,init)=>{
    const path = new URL(String(url))
    assert.equal(path.origin,'https://api.github.com')
    assert.equal(init!.redirect,'error')
    calls.push(init!.method!)
    const authorization = new Headers(init!.headers).get('Authorization')
    if (init!.method==='DELETE') {
      assert.equal(authorization,'Bearer synthetic.token')
      assert.equal(path.pathname,'/installation/token')
      return new Response(null,{status:204})
    }
    assert.equal(authorization,'Bearer fixture-jwt')
    if (init!.method==='GET') {
      assert.equal(path.pathname,'/app/installations/34')
      return Response.json(info)
    }
    assert.equal(path.pathname,'/app/installations/34/access_tokens')
    assert.deepEqual(JSON.parse(String(init!.body)),{repository_ids:[1],permissions:{contents:'write'}})
    return Response.json(result,{status:201})
  }
  return {request,calls}
}

test('The token is scoped to the selected numeric IDs, never forwarded outside the CLI, and revoked even on errors',async()=>{
  const selected = [sources[0]]
  for (const failure of [false,true]) {
    const {request,calls} = mock(installation,scoped)
    const task = withInstallation(app,selected,token=>{
      assert.equal(token,scoped.token)
      assert.deepEqual(childEnv({...app,NODE_OPTIONS:'synthetic',GITHUB_OUTPUT:'unused',GH_TOKEN:'read'},token),
        {...env,GH_TOKEN:'read',SHOWCASE_TOKEN:token})
      if (failure) throw Error('simulated interruption')
    },request,()=>'fixture-jwt')
    if (failure) await assert.rejects(task,/simulated interruption/)
    else await task
    assert.deepEqual(calls,['GET','POST','DELETE'])
  }
  assert.deepEqual(childEnv({...app,SHOWCASE_TOKEN:'injected'}),env)
})

test('Reject a different installation and broadened or expired credentials before launching the CLI',async()=>{
  const selected = [sources[0]]
  const never = ()=>assert.fail('CLI ran')
  await assert.rejects(withInstallation(env,selected,never),/configuration/)
  for (const changes of [{repository_selection:'all'},{account:{id:12}},{suspended_at:'yesterday'},{app_id:123}]) {
    const {request,calls} = mock({...installation,...changes},scoped)
    await assert.rejects(withInstallation(app,selected,never,request,()=>'fixture-jwt'),/selected-repositories/)
    assert.deepEqual(calls,['GET'])
  }
  for (const changes of [{permissions:{contents:'write',actions:'write'}},{repositories:[]},
    {repositories:[{id:2,full_name:'Aides-Project/comp-example'}]},{expires_at:'2099-12-10T00:00:00Z'},
    {expires_at:'2001-01-01T00:00:00Z'}]) {
    const {request,calls} = mock(installation,{...scoped,...changes})
    await assert.rejects(withInstallation(app,selected,never,request,()=>'fixture-jwt'),/unexpected installation token/i)
    assert.deepEqual(calls,['GET','POST','DELETE'])
  }
})

test('The separate workflow has only read permissions and pins all actions',()=>{
  const workflow = readFileSync(new URL('../../.github/workflows/showcase.yml',import.meta.url),'utf8')
  assert.match(workflow,/environment: component-showcase/)
  assert.match(workflow,/workflows: \[Official registry\]/)
  assert.match(workflow,/schedule:/)
  assert.match(workflow,/workflow_dispatch:/)
  assert.doesNotMatch(workflow,/write|pull_request|registry-production|download-artifact|R2_|ED25519|WEBSITE_DISPATCH|client_payload/)
  for (const [,rev] of workflow.matchAll(/uses: [^@]+@(\S+)/g)) assert.match(rev,/^[a-f0-9]{40}$/)
  assert.equal(workflow.match(/secrets\./g)?.length,1)
  assert.match(workflow,/if: steps.gate.outputs.mode == 'apply'[^]*secrets.SHOWCASE_APP_PRIVATE_KEY/)
})

test('The runner exports a safe preview on missing credentials without leaking workflow controls',t=>{
  const cwd = mkdtempSync(join(tmpdir(),'showcase-test-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const fixture = join(cwd,'registry')
  mkdirSync(fixture)
  const source = new URL('../../registry/',import.meta.url)
  for (const file of ['sources.mts','verify.mts']) symlinkSync(new URL(file,source),join(fixture,file))
  writeFileSync(join(fixture,'showcase-workflow.mts'),readFileSync(new URL('showcase-workflow.mts',source)))
  writeFileSync(join(fixture,'showcase.mts'),`
    import assert from 'node:assert/strict'
    assert.deepEqual(process.argv.slice(2),['--limit','1'])
    assert.ok(!process.env.SHOWCASE_TOKEN && !process.env.GITHUB_OUTPUT && !process.env.SHOWCASE_APP_PRIVATE_KEY)
    console.log(JSON.stringify({rows:[],problems:['::error::fixture text']}))
  `)
  writeFileSync(join(cwd,'api.mjs'),`
    globalThis.fetch = async (url,init) => {
      if (init.method || url !== 'https://api.github.com/repos/Aides-Project/components/branches/main') throw Error('unexpected request')
      return Response.json({protected:true,commit:{sha:process.env.GITHUB_SHA}})
    }
  `)
  const options = {cwd,encoding:'utf8' as const,env:{...automatic,GITHUB_OUTPUT:join(cwd,'output'),
    GITHUB_EVENT_PATH:join(cwd,'event'),SHOWCASE_TOKEN:'injected'}}
  writeFileSync(join(cwd,'event'),JSON.stringify({inputs:{mode:'apply',limit:'1'}}))
  const run = (mode:string)=>spawnSync(process.execPath,['--import','./api.mjs','registry/showcase-workflow.mts',mode],options)
  assert.equal(run('--check').status,0)
  assert.equal(readFileSync(join(cwd,'output'),'utf8'),'mode=apply\n')
  const result = run('--apply')
  assert.equal(result.status,1)
  assert.match(result.stderr,/Missing protected App configuration/)
  assert.doesNotMatch(result.stdout+result.stderr,/fixture text/)
  assert.deepEqual(JSON.parse(readFileSync(join(cwd,'showcase-report.json'),'utf8')).problems,['::error::fixture text'])
})
