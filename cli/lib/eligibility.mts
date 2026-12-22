import {eligible} from '../../sdk/testing/eligibility.mts'
export {eligible}
import {fail} from './archive.mts'
import {fields, strings, type Obj} from './fields.mts'

const own = (value:Obj|undefined,key:string)=>!!value && Object.hasOwn(value,key)
const name=/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/
const location=/^[A-Za-z_0-9-]+(?:\.[A-Za-z_0-9-]+){0,7}$/

export function checkAccess(c:Obj,op:Obj,path:string,modern:boolean) {
  const e=op.execution
  const at=path+'/execution/'
  const check=(ok:unknown,key:string,hint:string)=>{if(!ok) fail('operation',at+key,hint)}
  for(const key of ['aliases','keywords','examples']) if(key in op){
    const values=strings(op[key],path+'/'+key)
    if(values.length>32||values.some(x=>Buffer.byteLength(x)>512)) fail('operation',path+'/'+key,'Limit discovery hints to 32 strings of 512 bytes each.')
  }
  if(!modern && ['slot','proposes','resourceFields','pagination','bind','fixed','map','errors','refresh','retries'].some(k=>k in e))
    fail('version',at,'Require minAidesVersion 0.8.0 for extended operations.')
  if(modern) for(const caller of op.availability) if(!eligible(op,caller)) fail('caller',path+'/availability','Remove unsupported '+caller+' caller or provide required scope, effects and verification.')
  if(e.adapter==='storage' && (modern || e.slot)){
    const slots=e.action==='documents'?c.resources:c.datasets
    const slot=e.slot?slots?.find((s:Obj)=>s.id===e.slot):slots?.length===1?slots[0]:null
    check(slot,'slot','Declare the dataset or document resource and choose its slot.')
    if(e.action!=='documents') {
      const collection=slot.collections.find((x:Obj)=>x.id===e.collection)
      check(collection,'collection','Choose a collection in the bound slot.')
      if(e.action==='summary') check(own(collection.schema.properties,e.field),'field','Select a declared field.')
    }
  }
  if(e.adapter==='javascript'){
    for(const id of e.reads??[]){
      const child=c.operations.find((x:Obj)=>x.id===id)
      check(child && eligible(child,'script') && (!child.effects.includes('outbound') ||
        op.effects.includes('outbound') && child.connection===op.connection &&
        (!modern || (child.resources??[]).every((r:string)=>op.resources?.includes(r)))),'reads','Declare a read-only script child and its outbound scope.')
    }
    if(e.proposes!==undefined){
      const t=c.operations.find((x:Obj)=>x.id===e.proposes)
      check(op.effects.length===1&&op.effects[0]==='read'&&op.availability.includes('agent')&&t&&eligible(t,'agent')&&
        (t.execution.adapter==='storage'&&['commit','delete'].includes(t.execution.action) ||
         t.execution.adapter==='http'&&t.execution.method!=='GET'),'proposes','Choose an agent mutation with a verifiable receipt.')
    }
  }
  if(e.adapter!=='http') return
  if(op.connection) {
    const origin=c.connections.find((v:Obj)=>v.id===op.connection)?.origin
    check(origin && e.url.startsWith(origin+'/'),'url','Use the exact connection origin.')
  }
  const parts=e.resourceFields===undefined?[]:strings(e.resourceFields,at+'resourceFields')
  const bind=e.bind===undefined?[]:strings(e.bind,at+'bind')
  const fixed=e.fixed??{}
  for(const key of ['fixed','map','errors']) if(key in e) check(e[key] && typeof e[key]==='object'&&!Array.isArray(e[key])&&Object.keys(e[key]).length<=64,key,'Provide a bounded field dictionary.')
  check(!parts.length||op.resources?.length===1&&parts.length<=8,'resourceFields','Bind exactly one resource with at most eight parts.')
  const names=[...parts,...bind,...Object.keys(fixed)]
  check(new Set(names).size===names.length && names.every(k=>name.test(k)&&!['origin','resource','directoryID'].includes(k)&&!own(op.input.properties,k)),'bind','Use distinct bound field names outside operation input.')
  for(const k of bind) check(own(c.configuration?.properties,k),'bind','Choose a declared configuration field.')
  for(const v of Object.values(fixed)) check(typeof v==='string'&&v.length<=512,'fixed','Use short constant strings.')
  if(modern){
    const pathFields=e.url.split('/').filter((s:string)=>/[{}]/.test(s)).map((s:string)=>s.match(/^\{([a-zA-Z][a-zA-Z0-9_]*)\}$/)?.[1])
    for(const key of [...pathFields,...(e.query??[]),...(e.body??[]),...(e.ifMatch?[e.ifMatch]:[])])
      check(key&&(names.includes(key)||own(op.input.properties,key)),'url','Declare each mapped field in input, configuration or bound resources.')
  }
  if('pagination' in e) for(const k of strings(e.pagination,at+'pagination')){
    const shape=op.input.properties?.[k]
    check(e.method==='GET' && e.query?.includes(k)&&shape?.type==='integer' && shape.minimum>=1 && shape.maximum<=100,'pagination','Use bounded integer query parameters in 1…100.')
  }
  for(const [k,v] of Object.entries(e.map??{})) check(name.test(k)&&k!=='status'&&typeof v==='string'&&location.test(v)&&own(op.output.properties,k),'map','Select declared output keys and dotted paths.')
  for(const [k,v] of Object.entries(e.errors??{})) check(/^[45]\d\d$/.test(k)&&['denied','limit','failed','conflict','unavailable'].includes(String(v)),'errors','Map HTTP failures to safe status names.')
  if('retries'in e) check(e.method==='GET'&&Number.isInteger(e.retries)&&e.retries>=0&&e.retries<=2,'retries','Use zero to two retries on GET only.')
  if('refresh'in e) check(e.refresh===true&&e.method==='GET'&&op.availability.includes('automation')&&!!e.map,'refresh','Use a projected, explicitly authorized automation GET.')
}
export function checkNotices(c:Obj,path:string,modern:boolean) {
  for(const [i,n] of (c.notices??[]).entries()){
    const at=path+'/notices/'+i
    fields(n,'id slot collection dateField timeField zoneField titleField when',at)
    const properties=c.datasets?.find((s:Obj)=>s.id===n.slot)?.collections.find((v:Obj)=>v.id===n.collection)?.schema.properties
    if(!modern || !properties || !n.titleField || !n.dateField || ['dateField','timeField','zoneField','titleField'].some(k=>k in n && properties[n[k]]?.type!=='string') ||
      ('when'in n&&(!n.when||typeof n.when!=='object'||Array.isArray(n.when)||Object.keys(n.when).some(k=>!own(properties,k)))))
      fail('notice',at,'Use 0.8.0, a known slot and collection, string date and title fields and declared filters.')
  }
}
