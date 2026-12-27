import {controlRefs} from './lib/controls.mts'
// Disposable developer host. Only local, read-only fixtures are eligible.
import {spawn,execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync,realpathSync} from 'node:fs'
import {join,resolve,isAbsolute} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {archive,sha256,unzip} from './lib/archive.mts'
import {validate} from './lib/validator.mts'
import {json} from './lib/fields.mts'
import {manageRequest,requirements,checkServer,checkInstallation,planRead} from './lib/isolated.mts'

const [path,casePath,priorPath]=process.argv.slice(2)
const executable=process.env.AIDES_DEBUG_SERVER
assert(path && executable && isAbsolute(executable),'Set AIDES_DEBUG_SERVER to an absolute debug AidesServer executable. Pass a verified ZIP and optionally a local host case and previous ZIP.')
function verified(path:string){
  const zip=archive(path)
  assert.equal(sha256(zip),readFileSync(path+'.sha256','utf8').trim().split(/\s+/)[0])
  const files=unzip(zip), parsed=validate(files)
  return {...parsed,files,required:requirements(parsed.connectors,controlRefs(parsed.manifest,files),parsed.chatPages,parsed.widgetPages),zip:zip.toString('base64')}
}
const current=verified(path), prior=priorPath?verified(priorPath):undefined
if(prior) assert.equal(current.manifest.id,prior.manifest.id)
// A fixture names connector, kind, page, operation and optional input. If the
// operation is both a source and an action, also specify trigger: source or action.
const plan=casePath && casePath!=='-'?
  planRead(current,json(new Map([['fixture',readFileSync(casePath)]]),'fixture','fixture')):undefined
const listener=createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const address=listener.address()
assert(address&&typeof address!=='string')
const port=String(address.port)
listener.close()
await once(listener,'close')
// A denied loopback bind must leave no temporary workspace behind.
const dir=realpathSync(mkdtempSync(join(tmpdir(),'aides-host-')))
const data=join(dir,'workspace')
const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:dir,TMPDIR:dir,AIDES_DATA_DIR:data,AIDES_TEST_COMPONENT_ROOT:data,
  AIDES_MODEL_CACHE_DIR:join(dir,'weights'),AIDES_HOST:'127.0.0.1',AIDES_PORT:port}
const child=spawn(resolve(executable),['serve'],{env,cwd:dir,stdio:'ignore'})
const stopped=once(child,'exit').catch(()=>[])
const interrupt=()=>child.kill('SIGTERM')
process.once('SIGINT',interrupt)
process.once('SIGTERM',interrupt)
let token=''
async function call(route:string,body?:unknown){
  const res=await fetch('http://127.0.0.1:'+port+'/api/v1/'+route,{
    redirect:'error',signal:AbortSignal.timeout(10000),method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}
  })
  assert(res.ok,route+' '+(body as any)?.action+' returned '+res.status)
  return res.json() as Promise<any>
}
try {
  for(let attempt=0;;attempt++){
    assert(child.signalCode===null,'Debug server terminated by '+child.signalCode+'. Check the debug executable and its local signature.')
    assert(child.exitCode===null&&child.pid&&attempt<100,'Debug server unavailable')
    if(await call('health').then(v=>v.status==='ok',()=>false)) break
    await delay(100)
  }
  const code=execFileSync(executable,['invite'],{env,cwd:dir,encoding:'utf8'}).trim()
  token=(await call('pair',{name:'Isolated developer',code})).token
  assert(token)
  const area=randomUUID().toUpperCase()
  await call('areas',{name:'Disposable area',icon:'book',id:area})
  const api=(action:string,fields={},required={})=>call('components/manage',manageRequest(action,fields,required))
  const catalog=()=>api('catalog',{area})
  const edit=async(action:string,fields:object)=>api(action,{revision:(await catalog()).revision,...fields})
  const initial=await catalog(), {workspaceID,installations}=initial
  assert(workspaceID&&!installations.length)
  checkServer(initial,current.required)
  async function install(pkg:typeof current,previous?:string){
    const before=await catalog()
    checkServer(before,pkg.required)
    const result=await api('install',{revision:before.revision,zip:pkg.zip,installation:previous},pkg.required)
    assert(result.installation && (!previous || previous===result.installation))
    checkInstallation(await catalog(),pkg.required,result.installation,result.generation)
    return result
  }
  const previous=prior?(await install(prior)).installation:undefined
  const {installation,generation}=await install(current,previous)
  await edit('join',{area,workspaceID,installation,generation})
  assert.equal((await catalog()).bindings.length,0)
  async function bind(kind:string,entry:string,fields={}){
    await edit('bind',{binding:{area,installation,kind,entry,enabled:true,...fields}})
    const row=(await catalog()).bindings.find((b:any)=>b.installation===installation&&b.area===area&&b.kind===kind&&b.entry===entry)
    assert(row)
    return row
  }
  let dataset:string|undefined
  if(plan){
    if(plan.dataset){
      const created=await edit('createDataset',{area,installation,entry:plan.connector,name:'Synthetic dataset'})
      dataset=created.dataset
      assert(dataset && (await catalog()).datasets.some((s:any)=>s.id===dataset && s.area===area))
    }
    const grant=await bind('connector',plan.connector,{dataset,operations:plan.operations})
    const surface=await bind(plan.kind,plan.entry,{connector:grant.id})
    const scope={area,binding:surface.id,version:surface.version,presentationVersion:plan.page.presentationVersion}
    checkInstallation(await catalog(),current.required,installation,generation)
    const loaded=await api('page',scope)
    assert(isDeepStrictEqual(loaded.page,plan.page),'Loaded page differs from the verified ZIP.')
    const result=await api('invoke',{...scope,...plan.invocation,requestID:randomUUID(),timeZone:'UTC',locale:'en'})
    assert.equal(result.status,'ok')
    assert(result.data!==undefined)
    await edit('remove',{binding:surface.id})
  }else if(current.manifest.skills?.length){
    await bind('skill',current.manifest.skills[0].id)
  }
  await edit('leave',{area,workspaceID,installation,generation})
  await edit('uninstall',{installation})
  const final=await catalog()
  assert(!final.installations.length&&!final.bindings.length)
  if(dataset) assert(final.datasets.some((s:any)=>s.id===dataset))
  console.log(JSON.stringify({id:current.manifest.id,verified:true,hostRequirements:current.required,updated:!!prior,read:plan?.invocation.operation,retained:!!dataset,uninstalled:true}))
}finally{
  if(child.exitCode===null && child.signalCode===null) {
    child.kill('SIGTERM')
    const timer=setTimeout(()=>child.kill('SIGKILL'),5000)
    await stopped
    clearTimeout(timer)
  }
  rmSync(dir,{recursive:true,force:true})
}
