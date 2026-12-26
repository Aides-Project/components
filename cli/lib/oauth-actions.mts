import {isDeepStrictEqual} from 'node:util'
import {idPattern} from '../../registry/verify.mts'
import {projectedField,nativeOAuthIDs,validParameter} from '../../sdk/testing/oauth.mts'
import type {Obj} from './fields.mts'
import {fail} from './archive.mts'

const purposes=['display','localModel','cloudModel','storage','index','vector','automation']
const methods:Record<string,string[]>={read:['GET'],create:['POST'],update:['PATCH','POST','PUT'],delete:['DELETE']}

export function check(ok:unknown,field:string):asserts ok {
  if (!ok) fail('oauth',field,'Check the OAuth profile, source and dedicated service reference.')
}
export function exact(value:unknown,keys:string,field:string,optional=''):asserts value is Obj {
  check(value && typeof value==='object' && !Array.isArray(value),field)
  const required=keys.split(' '), allowed=required.concat(optional.split(' ').filter(Boolean))
  check(required.every(k=>Object.hasOwn(value,k)) && Object.keys(value).every(k=>allowed.includes(k)),field)
}
function names(list:unknown,at:string):asserts list is string[] {
  check(Array.isArray(list) && list.length && list.length<=32 && list.length===new Set(list).size &&
    list.every(v=>typeof v==='string'),at)
}
function dictionary(obj:unknown,at:string):asserts obj is Obj {
  check(obj && typeof obj==='object' && !Array.isArray(obj) && Object.keys(obj).length<=32,at)
}

function validateHTTP(row:Obj,p:Obj,endpoints:Set<string>,at:string) {
  check(Object.hasOwn(methods,row.action) && methods[row.action].includes(row.method),at+'/method')
  check(Number.isInteger(row.maxBytes) && row.maxBytes>=1 && row.maxBytes<=1_048_576,at+'/maxBytes')
  names(row.fields,at+'/fields')
  check(row.fields.every(projectedField),at+'/fields')
  check(row.result===null || (row.action==='read' && projectedField(row.result)),at+'/result')
  dictionary(row.parameters,at+'/parameters')
  const placeholders=new Set<string>()
  for(const [name,location] of Object.entries(row.parameters)) {
    check(validParameter(name) &&
      (location==='path' || location==='query' || (location==='body' && ['create','update'].includes(row.action))),
      at+'/parameters')
    if(location==='path') placeholders.add(name)
  }
  check(typeof row.path==='string' && row.path.length<=512 && row.path.startsWith(p.apiRoot+'/') &&
    !endpoints.has(p.origin+row.path),at+'/path')
  for(const part of row.path.slice(p.apiRoot.length+1).split('/')) {
    const key=part.match(/^\{([A-Za-z][A-Za-z0-9_]*)\}$/)?.[1]
    check(key ? placeholders.delete(key) : /^[A-Za-z0-9_-][A-Za-z0-9._~-]{0,127}$/.test(part),at+'/path')
  }
  check(!placeholders.size,at+'/parameters')
  if(row.pagination===null) return
  exact(row.pagination,'cursor next limit maximum',at+'/pagination')
  const {cursor,next,limit,maximum}=row.pagination
  check(row.result!==null && typeof cursor==='string' && typeof limit==='string' && cursor!==limit &&
    row.parameters[cursor]==='query' && row.parameters[limit]==='query' && projectedField(next) &&
    next!==row.result && Number.isInteger(maximum) && maximum>=1 && maximum<=200,at+'/pagination')
}

export function validateActions(p:Obj,endpoints:Set<string>,at:string) {
  check(p.minimumCapability===2 && p.id.length<=55,at+'/minimumCapability')
  check(!('native' in p) || (p.native===true && nativeOAuthIDs.has(p.id)),at+'/native')
  check(['rotate','retainIfOmitted'].includes(p.refreshPolicy),at+'/refreshPolicy')
  dictionary(p.scopes,at+'/scopes')
  const scopes=Object.entries(p.scopes)
  check(scopes.length && new Set(Object.values(p.scopes)).size===scopes.length &&
    scopes.every(([key,value])=>/^[a-z][a-z0-9._-]{0,63}$/.test(key) &&
      typeof value==='string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(value)),at+'/scopes')
  check(Array.isArray(p.actions) && p.actions.length && p.actions.length<=32,at+'/actions')
  const operations=new Set<string>(), used=new Set<string>()
  for(const [index,row] of p.actions.entries()) {
    const field=at+'/actions/'+index
    exact(row,'operation action scopes callers uses'+(p.native?'':' method path parameters pagination result fields maxBytes'),field)
    check(typeof row.operation==='string' && idPattern.test(row.operation) && !operations.has(row.operation),field+'/operation')
    operations.add(row.operation)
    names(row.scopes,field+'/scopes')
    names(row.callers,field+'/callers')
    names(row.uses,field+'/uses')
    for(const scope of row.scopes) {
      check(Object.hasOwn(p.scopes,scope),field+'/scopes')
      used.add(scope)
    }
    const {action,uses,callers}=row
    check(uses.every(name=>purposes.includes(name)),field+'/uses')
    check(callers.every(caller=>{
      switch(caller) {
        case 'view': return uses.includes('display')
        case 'widget': return action==='read' && uses.includes('display')
        case 'agent': return uses.includes('localModel') || uses.includes('cloudModel')
        case 'automation': return action==='refresh' && uses.includes('automation')
        default: return false
      }
    }),field+'/callers')
    check(typeof action==='string',field+'/action')
    if(p.native) check(['read','create','update','send','delete','refresh'].includes(action),field+'/action')
    else validateHTTP(row,p,endpoints,field)
  }
  check(used.size===scopes.length,at+'/scopes')
}

function sameFields(shape:Obj,fields:string[]) {
  return Object.keys(shape).length===fields.length && fields.every(k=>Object.hasOwn(shape,k))
}

// Match every exposed operation. Only the host can check a native adapter's
// compiled route, required grants and allowed uses at dispatch.
export function matchActions(p:Obj,connector:Obj) {
  const profile=p.native?p.id:'oauth.v2.'+p.id
  check(connector.operations?.some((op:Obj)=>op.execution.profile?.id===profile),'profile/entry')
  for(const [index,op] of connector.operations.entries()) {
    const at='profile/operations/'+index
    // The two local file reads in a Dropbox connector do not use OAuth.
    if(p.native && p.id==='dropbox' && ['list','read'].includes(op.id) && !('connection' in op) &&
      isDeepStrictEqual(op.execution,{adapter:'host',version:1,capability:'file',action:op.id}) &&
      isDeepStrictEqual(op.resources,['folder']) && isDeepStrictEqual(op.effects,['read']) &&
      isDeepStrictEqual(op.availability,['view'])) continue
    const row=p.actions.find((a:Obj)=>a.operation===op.id)
    check(row && op.execution.profile?.id===profile && op.connection===p.id && op.execution.action===row.action &&
      op.execution.capability===(row.action==='refresh'?'sync':'service') &&
      op.availability.every((caller:string)=>row.callers.includes(caller)),at)
    if(p.native) continue
    const input=op.input.properties, output=op.output.properties
    check(sameFields(input,Object.keys(row.parameters)) &&
      Object.entries(row.parameters).every(([key,location])=>location!=='path' ||
        (op.input.required.includes(key) && input[key].type==='string')),at+'/input')
    if(row.result===null) {
      check(sameFields(output,row.fields) && Object.values<Obj>(output).every(field=>field.type!=='array'),at+'/output')
      continue
    }
    const items=output[row.result]?.items
    check(output[row.result]?.type==='array' && items?.properties && sameFields(items.properties,row.fields) &&
      op.output.required.length===1 && op.output.required[0]===row.result,at+'/output')
    const page=row.pagination
    if(page) {
      check(input[page.cursor].type==='string' && !op.input.required.includes(page.cursor) &&
        input[page.limit].type==='integer' && output[page.next]?.type==='string' &&
        Object.keys(output).length===2,at+'/pagination')
    } else check(Object.keys(output).length===1,at+'/output')
  }
}
