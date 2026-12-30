// Only the central workflow gets the App key. The showcase subprocess sees
// a restricted installation token and no runner files or App credentials.
import {appendFileSync, readFileSync, writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {sign} from 'node:crypto'
import {bounded, github, registered, requireThat, type Source} from './sources.mts'
import {idPattern, ownerID, versionPattern} from './verify.mts'

const repository = 'Aides-Project/components'
const publication = 'Rebuild from reviewed Git data and publish enabled channels'
type Env = NodeJS.ProcessEnv
type Event = {inputs?:Record<string,string>, workflow_run?:{
  conclusion:string, path:string, head_branch:string, head_repository:{id:number},
  event:string, id:number, run_attempt:number, workflow_id:number
}}

export async function gate(env:Env, event:Event, get=github) {
  requireThat(env.GITHUB_ACTIONS==='true' && env.GITHUB_REPOSITORY===repository
    && env.GITHUB_REPOSITORY_ID==='1497383246' && env.GITHUB_REPOSITORY_OWNER_ID===String(ownerID)
    && env.GITHUB_REF==='refs/heads/main' && env.GITHUB_REF_PROTECTED==='true'
    && env.GITHUB_WORKFLOW_REF===repository+'/.github/workflows/showcase.yml@refs/heads/main'
    && /^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '')
    && ['workflow_dispatch','workflow_run','schedule'].includes(env.GITHUB_EVENT_NAME ?? ''),
    'Expected protected showcase workflow')
  const root = '/repos/'+repository
  const main = await get(root+'/branches/main')
  requireThat(main.protected===true && main.commit?.sha===env.GITHUB_SHA,'Run the current protected main')
  if (env.GITHUB_EVENT_NAME==='workflow_run') {
    const run = event.workflow_run
    requireThat(run?.conclusion==='success' && run.workflow_id===457630060 && run.path==='.github/workflows/registry.yml'
      && run.head_branch==='main' && run.head_repository?.id===1497383246
      && ['schedule','workflow_dispatch','repository_dispatch'].includes(run.event)
      && Number.isSafeInteger(run.id) && run.id>0 && Number.isSafeInteger(run.run_attempt) && run.run_attempt>0,
      'Unexpected upstream workflow')
    const {jobs,total_count} = await get(root+'/actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs?per_page=100')
    requireThat(Array.isArray(jobs) && jobs.length===total_count,'Incomplete upstream job list')
    if (!jobs.some(job=>job.name==='reconcile' && job.conclusion==='success'
      && job.steps?.some((step:{name:string,conclusion:string})=>step.name===publication && step.conclusion==='success'))) {
      return 'skip'
    }
  }
  if (env.GITHUB_EVENT_NAME==='workflow_dispatch') {
    requireThat(['preview','apply'].includes(event.inputs?.mode ?? ''),'Invalid showcase mode')
    if (event.inputs?.mode==='preview') return 'preview'
    requireThat(env.SHOWCASE_ENABLED==='true','Apply disabled. Request preview or enable the protected environment.')
    return 'apply'
  }
  return env.SHOWCASE_ENABLED==='true' && env.SHOWCASE_AUTOMATIC==='true' ? 'apply' : 'preview'
}

export function selection(env:Env,event:Event,sources=registered()) {
  const {component,version,limit} = env.GITHUB_EVENT_NAME==='workflow_dispatch' ? event.inputs ?? {} : {}
  const targets = sources.filter(s=>!s.retired && (!component || s.id===component))
  requireThat(targets.length>0 && targets.length<=500 && (!component || idPattern.test(component)),'Unknown component or unsupported batch size')
  requireThat(!version || (component && versionPattern.test(version) && version.split('.').every(n=>Number.isSafeInteger(+n))),
    'Specify a stable version and component together')
  requireThat(!limit || /^(?:[1-9]\d?|100)$/.test(limit),'Invalid change limit')
  const args = ['--limit',limit || '10']
  if (component) args.push('--component',component)
  if (version) args.push('--version',version)
  return {targets,args}
}

function appJWT(env:Env) {
  const now = Math.floor(Date.now()/1000)
  const encode = (data:object)=>Buffer.from(JSON.stringify(data)).toString('base64url')
  const payload = encode({alg:'RS256',typ:'JWT'})+'.'+encode({iat:now-60,exp:now+300,iss:env.SHOWCASE_APP_ID})
  return payload+'.'+sign('RSA-SHA256',Buffer.from(payload),env.SHOWCASE_APP_PRIVATE_KEY!).toString('base64url')
}

export async function withInstallation(env:Env, targets:Source[], run:(token:string)=>void, request=fetch, jwt=appJWT) {
  const id = env.SHOWCASE_INSTALLATION_ID, app = env.SHOWCASE_APP_ID
  requireThat(id && app && [id,app].every(n=>/^[1-9]\d*$/.test(n) && Number.isSafeInteger(+n))
    && env.SHOWCASE_APP_PRIVATE_KEY && targets.length>0 && targets.length<=500,'Missing protected App configuration')
  const auth = jwt(env)
  async function api(path:string, method:string, bearer:string, status:number, body?:object) {
    const response = await request('https://api.github.com'+path,{
      method, redirect:'error', signal:AbortSignal.timeout(20_000),
      headers:{Authorization:'Bearer '+bearer, Accept:'application/vnd.github+json','Content-Type':'application/json'},
      body:body && JSON.stringify(body)
    })
    requireThat(response.status===status,'Installation API returned '+response.status)
    if (status!==204) return JSON.parse((await bounded(response)).toString('utf8'))
  }
  const path = '/app/installations/'+id
  const installation = await api(path,'GET',auth,200)
  requireThat(installation.id===+id && installation.app_id===+app && installation.account?.id===ownerID
    && installation.target_type==='Organization' && installation.repository_selection==='selected'
    && !installation.suspended_at,'Expected a selected-repositories installation for Aides-Project')
  const result = await api(path+'/access_tokens','POST',auth,201,{
    repository_ids:targets.map(s=>s.repositoryID),permissions:{contents:'write'}
  })
  const token = result.token
  requireThat(typeof token==='string' && /^[a-zA-Z0-9_.=-]+$/.test(token),'Invalid installation token')
  try {
    const remaining = Date.parse(result.expires_at)-Date.now()
    const rights = result.permissions
    const repos = result.repositories
    requireThat(remaining>0 && remaining<=3660_000 && rights?.contents==='write'
      && Object.keys(rights).every(k=>k==='contents' || (k==='metadata' && rights[k]==='read'))
      && Array.isArray(repos) && repos.length===targets.length
      && targets.every(s=>repos.some((r:{id:number,full_name:string})=>
        r.id===s.repositoryID && r.full_name==='Aides-Project/comp-'+s.id)),'Unexpected installation token scope')
    run(token)
  } finally {
    await api('/installation/token','DELETE',token,204)
  }
}

export function childEnv(env:Env, token?:string) {
  const child:Env = {}
  for (const name of ['GITHUB_ACTIONS','GITHUB_REPOSITORY','GITHUB_REPOSITORY_ID','GITHUB_REPOSITORY_OWNER_ID',
    'GITHUB_REF','GITHUB_REF_PROTECTED','GITHUB_SHA','GITHUB_EVENT_NAME','GITHUB_WORKFLOW_REF','GH_TOKEN'])
    if (env[name]) child[name] = env[name]
  if (token) child.SHOWCASE_TOKEN = token
  return child
}

export function runShowcase(env:Env, args:string[],token?:string,self=false) {
  const child = childEnv(env,token)
  if (self) child.SHOWCASE_SELF = 'true'
  const result = spawnSync(process.execPath,[join(import.meta.dirname,'showcase.mts'),...args,...(token?['--apply']:[])],{
    env:child,encoding:'utf8',maxBuffer:16*1024*1024,timeout:25*60_000
  })
  // Reports can contain untrusted text. Keep them out of workflow commands.
  const report = result.stdout
  requireThat(report && ![env.GH_TOKEN,token].some(value=>value && report.includes(value)),'Invalid report')
  JSON.parse(report)
  writeFileSync('showcase-report.json',report,{flag:'wx'})
  if (result.status!==0) process.exitCode = 1
}

async function main(env:Env) {
  const event:Event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH!,'utf8'))
  const mode = await gate(env,event)
  const command = process.argv[2]
  if (mode==='skip') {
    console.log('No successful registry publication step in this run.')
    return
  }
  const {args,targets} = selection(env,event)
  if (command==='--check') return appendFileSync(env.GITHUB_OUTPUT!,'mode='+mode+'\n')
  requireThat(command==='--'+mode,'Showcase mode changed')
  const execute = (token?:string)=>runShowcase(env,args,token)
  if (mode==='preview') return execute()
  if (!env.SHOWCASE_APP_ID || !env.SHOWCASE_INSTALLATION_ID || !env.SHOWCASE_APP_PRIVATE_KEY) {
    console.warn('::warning::Missing protected App configuration. Producing a read-only preview.')
    execute()
    process.exitCode = 1
    return
  }
  await withInstallation(env,targets,execute)
}

if (import.meta.main) {
  try { await main(process.env) }
  catch (error) {
    // Keep credential responses, raw registry bytes and remote text out of logs.
    console.error('Showcase failed. Check protected main, publication status, inputs and App permissions.')
    if (error instanceof Error && /^Installation API returned \d{3}$/.test(error.message)) console.error(error.message)
    process.exitCode = 1
  }
}
