// The client knows the ABI. Neither the package nor the server may add support.
import assert from 'node:assert/strict'
import type {HostExecution} from '../../sdk/typescript/index.d.ts'
import type {Obj} from './fields.mts'

const supported:Record<HostExecution['capability'],HostExecution['version']>={
  file:1,format:1,account:1,content:1,sync:1,service:1,system:1,command:1,model:1
}

export function manageRequest(action:string,fields:Obj={}){
  // Debug ZIP installation has a closed set of fields, unlike registry delivery.
  const advertise=['catalog','index','bind','page','invoke','approve','automate','connect','rotateAccount','oauthBegin'].includes(action)
    || (action==='install' && fields.delivery==='registry')
  return {...fields,action,...(advertise?{hostCapabilities:supported}:{})}
}

export function requirements(connectors:Obj[]){
  const required:Record<string,number>={}
  for(const connector of connectors) for(const {execution} of connector.operations??[]){
    if(execution.adapter!=='host') continue
    const {capability,version}=execution
    assert(Object.hasOwn(supported,capability) && supported[capability as keyof typeof supported]===version,
      'Upgrade the isolated client for this host capability.')
    required[capability]=version
  }
  return required
}

export function checkServer(catalog:Obj,required:Record<string,number>){
  for(const [key,version] of Object.entries(required))
    assert.equal(catalog.hostCapabilities?.[key],version,'Missing or incompatible debug server capability: '+key)
}

export function checkInstallation(catalog:Obj,required:Record<string,number>,installation:string,generation:string){
  checkServer(catalog,required)
  const row=catalog.installations.find((x:Obj)=>x.id===installation)
  assert(row && generation && row.generation===generation,'Missing or stale installation.')
  assert(!row.invalid && !row.incompatible && !row.upgradeClient,'Invalid package or incompatible client.')
  // A pre-host server can still serve a package with no host operations.
  if(Object.keys(required).length || row.hostRequirements!==undefined){
    assert.deepEqual(row.hostRequirements,required,'Host requirements disagree with the verified ZIP.')
    assert(row.upgradeClient===false && row.incompatible===false,'Missing capability negotiation result.')
  }
}
