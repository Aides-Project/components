import type {Dataset} from '../typescript/index.d.ts'

type Obj = Record<string,any>
const object=(value:unknown):value is Obj=>value!==null && typeof value==='object' && !Array.isArray(value)
const only=(o:Obj,allowed:string[])=>Object.keys(o).every(key=>allowed.includes(key))
const field=(s:unknown):s is string=>typeof s==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(s) && s!=='id' && s!=='version'
const list=(xs:unknown):xs is string[]=>Array.isArray(xs) && xs.length<=16 && new Set(xs).size===xs.length && xs.every(field)
function scalar(spec:Obj,allowUUID:boolean){
  return ['string','integer','number','boolean'].includes(spec.type) &&
    (!('format' in spec) || ['date','date-time','decimal'].includes(spec.format) || allowUUID && spec.format==='uuid')
}

// The connector validator has already checked collection IDs, shapes and civil
// times. Only the host can compare a preview against the user's actual dataset.
export function migrationIssue(dataset:Obj):string|undefined {
  if(!('migration' in dataset)) return
  const m=dataset.migration
  if(!object(m) || !only(m,['from','changes'])) return 'migration'
  if(!Number.isSafeInteger(m.from) || m.from<1 || m.from!==dataset.version-1) return 'migration/from'
  if(!Array.isArray(m.changes) || !m.changes.length || m.changes.length>16) return 'migration/changes'
  const changed=new Set<string>()
  let total=0
  for(const [index,step] of m.changes.entries()){
    const path='migration/changes/'+index
    if(!object(step) || !only(step,['collection','rename','add','optional'])) return path
    const {collection,rename={},add=[],optional=[]}=step
    const target=dataset.collections.find((c:Obj)=>c.id===collection)
    if(!target || changed.has(collection)) return path+'/collection'
    changed.add(collection)
    const props=target.schema.properties??{}
    if(!Object.hasOwn(props,'id') || Object.hasOwn(props,'version')) return path+'/collection'
    if(!object(rename) || !list(Object.keys(rename)) || !list(Object.values(rename))) return path+'/rename'
    if(!list(add)) return path+'/add'
    if(!list(optional) || ('optional' in step && !optional.length)) return path+'/optional'
    const count=Object.keys(rename).length+add.length+optional.length
    total+=count
    if(!count || total>16) return path

    const reserved=new Set<string>()
    for(const [source,dest] of Object.entries(rename)){
      if(Object.hasOwn(props,source) || !Object.hasOwn(props,dest)) return path+'/rename'
      reserved.add(dest)
    }
    for(const key of add) {
      if(!Object.hasOwn(props,key) || reserved.has(key) || !('default' in props[key]) || !scalar(props[key],false)) return path+'/add'
      reserved.add(key)
    }
    if(!optional.length) continue
    const {unique=[],references={}}=target
    if(!Array.isArray(unique) || !unique.every(s=>typeof s==='string') || !object(references)) return path+'/collection'
    for(const rule of dataset.civilTimes??[]) if(rule.collection===collection)
      for(const key of [rule.date,rule.time,rule.timeZone]) reserved.add(key)
    for(const key of optional)
      if(!Object.hasOwn(props,key) || !scalar(props[key],true) || reserved.has(key) ||
        unique.includes(key) || Object.hasOwn(references,key) || target.schema.required?.includes(key)) return path+'/optional'
  }
}

// Build an optional-only successor from a trusted, validated previous declaration.
// Copy the definition, never the records. No SDK call can approve a live transfer.
export function optionalDataset(previous:Dataset,collection:string,optional:[string,...string[]]):Dataset {
  const target=structuredClone(previous)
  const schema=target.collections.find(c=>c.id===collection)?.schema
  const required=schema?.required
  if(!schema || !required || !optional.every(key=>required.includes(key)) || !Number.isSafeInteger(target.version+1))
    throw new Error('Choose required fields in the previous dataset version.')
  schema.required=required.filter(key=>!optional.includes(key))
  target.migration={from:previous.version,changes:[{collection,optional:[...optional]}]}
  target.version++
  const issue=migrationIssue(target)
  if(issue) throw new Error('Invalid dataset change at '+issue)
  return target
}
