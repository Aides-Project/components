// Check a dedicated service connector during authoring. This never executes
// an operation or supplies an account, endpoint override, scope or grant.
import {isDeepStrictEqual as same} from 'node:util'
import {serviceGroupProfile} from '../../cli/lib/ecosystem.mts'
import {idPattern} from '../../registry/verify.mts'
import routes from '../../specifications/v1/service-group-routes.json' with {type:'json'}
import {hostIssue} from './host.mts'

type Route=typeof routes[number]
const bySource=new Map<string,Map<string,Route>>()
for(const route of routes) {
  const source=bySource.get(route.profile)??new Map<string,Route>()
  source.set(route.operation,route)
  bySource.set(route.profile,source)
}

type Obj = Record<string,any>
const record=(x:unknown):x is Obj=>!!x && typeof x==='object' && !Array.isArray(x)
const validID=(x:unknown):x is string=>typeof x==='string' && idPattern.test(x)

const fields=new Set(('id name description aliases keywords examples input output resources connection effects '+
  'availability execution verification limits').split(' '))

function sameNames(value:unknown,names:string[]):boolean {
  return Array.isArray(value) && value.length===names.length && names.every(name=>value.includes(name))
}

function closed(value:unknown,keys:string[]):value is Obj {
  return record(value) && Object.keys(value).length===4 && value.type==='object' &&
    value.additionalProperties===false && sameNames(value.required,keys) && record(value.properties) &&
    sameNames(Object.keys(value.properties),keys)
}

// The only bot Widget reads the host's local counters. Treat even a renamed
// inbox field or an optional extension as a different, unreviewed projection.
function botStatusIssue(op:Obj,entry:string):string|undefined {
  if(op.execution.action!=='read') return 'execution/action'
  if(!same(op.availability,['widget'])) return 'availability'
  if(!same(op.resources,[entry])) return 'resources'
  if(!closed(op.input,['resource']) ||
      !same(op.input.properties.resource,{type:'string',format:'resource',enum:[entry]})) return 'input'
  if(!closed(op.output,['pending','unknown','updated','status','gap'])) return 'output'
  const fields=op.output.properties, status=fields.status
  if(!same(fields.gap,{type:'boolean'}) ||
      !['pending','unknown','updated'].every(k=>same(fields[k],{type:'integer',minimum:0})) ||
      !record(status) || Object.keys(status).length!==2 || status.type!=='string' ||
      !sameNames(status.enum,['connecting','ready','offline','conflict','paused'])) return 'output'
}

function bookmarkSchema(datasets:unknown,entry:string):Obj|undefined {
  if(!Array.isArray(datasets) || datasets.length!==1) return
  const [d]=datasets
  if(!record(d) || d.id!==entry || d.version!==1 || !Array.isArray(d.collections) || d.collections.length!==1 ||
      Object.keys(d).some(k=>!['id','name','version','collections'].includes(k))) return
  const [c]=d.collections
  if(!record(c) || c.id!=='bookmarks' || Object.keys(c).length!==3 || !same(c.unique,['id'])) return
  const row=c.schema
  if(closed(row,['id','source','language','title','objectID','revision','fetched','permalink','citation']) &&
      Object.values(row.properties).every(v=>record(v) && v.type==='string') &&
      same(row.properties.source.enum,[entry]) && row.properties.id.format==='uuid' &&
      row.properties.fetched.format==='date-time') return row
}

function storageIssue(op:Obj,route:Route,row:Obj|undefined):string|undefined {
  if(!row || !same(op.execution,{adapter:'storage',slot:route.profile,collection:'bookmarks',action:route.action}))
    return 'execution'
  if('connection' in op || 'resources' in op || 'verification' in op) return 'connection'
  if(!same(op.effects,route.effects)) return 'effects'
  if(!Array.isArray(op.availability) || !op.availability.length ||
     op.availability.length!==new Set(op.availability).size) return 'availability'
  if(op.input?.type!=='object') return 'input'
  if(op.output?.type!=='object') return 'output'
  if(route.action==='commit') {
    const records=op.input.properties?.records
    if(!closed(op.input,['records','revision']) || records?.type!=='array' ||
       records.minItems!==1 || records.maxItems!==1 || !same(records.items,row)) return 'input'
  }
  if(route.action==='list') {
    const items=op.output.properties?.items
    if(!closed(op.output,['items','total','partial','revision']) || items?.type!=='array' ||
       !closed(items.items,[...row.required,'version']) || items.items.properties.version?.type!=='integer')
      return 'output'
    const {version,...columns}=items.items.properties
    if(!same(columns,row.properties)) return 'output'
  }
}

function operationIssue(op:Obj,route:Route,row:Obj|undefined):string|undefined {
  const extra=Object.keys(op).find(key=>!fields.has(key))
  if(extra!==undefined) return extra || 'field'
  if(typeof op.name!=='string' || !op.name.trim()) return 'name'
  const issue=route.adapter==='storage' ? storageIssue(op,route,row) : hostIssue(op)
  if(issue) return issue
  const e=op.execution
  if(route.adapter==='host') {
    if(e.capability!==route.capability) return 'execution/capability'
    if(e.action!==route.action) return 'execution/action'
    if(route.capability==='file' ? 'profile' in e : e.profile?.id!==route.profile) return 'execution/profile'
    if(route.origin===null ? 'connection' in op : op.connection!==route.profile) return 'connection'
    if(route.resource===null ? 'resources' in op : !same(op.resources,[route.resource])) return 'resources'
  }
  if(!op.availability.every((caller:string)=>route.callers.includes(caller))) return 'availability'
  if((route.profile==='discord'||route.profile==='telegram') && op.id==='status')
    return botStatusIssue(op,route.profile)
}

// Check dedicated sources against the reviewed table. A declaration can omit
// routes and callers. It cannot transfer a grant from another source or role.
export function serviceGroupConnectorIssue(c:unknown,entry:unknown):string|undefined {
  if(typeof entry!=='string' || !serviceGroupProfile(entry)) return 'entry'
  const source=bySource.get(entry)
  if(!source) return 'entry'
  if(!record(c) || Object.keys(c).some(k=>!['connections','resources','operations','datasets'].includes(k))) return 'connector'
  const rows=[...source.values()]
  const origin=rows.find(r=>r.origin)?.origin
  if(!origin) {
    if('connections' in c) return 'connections'
  } else {
    const one=c.connections?.[0]
    if(!Array.isArray(c.connections) || c.connections.length!==1 || !record(one) ||
      Object.keys(one).length!==2 || one.id!==entry) return 'connections'
    if(one.origin!==origin) return 'connections/0/origin'
  }
  const resources=new Set<string>(), operations=new Set<string>()
  if('resources' in c) {
    if(!Array.isArray(c.resources) || c.resources.length!==1) return 'resources'
    for(const r of c.resources) {
      if(!record(r) || Object.keys(r).length!==2 || !validID(r.id) || r.type!=='resource' ||
          !rows.some(route=>route.resource===r.id) || resources.has(r.id)) return 'resources'
      resources.add(r.id)
    }
  }
  const bookmark=rows.some(route=>route.adapter==='storage') ? bookmarkSchema(c.datasets,entry) : undefined
  if('datasets' in c && !bookmark) return 'datasets'
  if(!Array.isArray(c.operations) || !c.operations.length) return 'operations'
  let remote=false, storage=false
  for(const [i,op] of c.operations.entries()) {
    const at='operations/'+i+'/'
    if(!record(op) || !validID(op.id) || operations.has(op.id)) return at+'id'
    const route=source.get(op.id)
    if(!route) return at+'id'
    operations.add(op.id)
    const issue=operationIssue(op,route,bookmark)
    if(issue) return at+issue
    if(route.resource && !resources.has(route.resource)) return at+'resources'
    if(route.adapter==='host' && route.capability!=='file') remote=true
    if(route.adapter==='storage') storage=true
  }
  if(!remote) return 'operations'
  if(bookmark && !storage) return 'datasets'
}
