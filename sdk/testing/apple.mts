// Build-time helpers only. The host separately binds the selected device,
// validates each adapter's fields, and checks authority at dispatch.
import type { AppleDeclaration, AppleOperation, AppleProfile } from '../typescript/index.d.ts'
import routes from '../../specifications/v1/apple-routes.json' with {type:'json'}

type Obj = Record<string,any>
const record = (value:unknown):value is Obj => !!value && typeof value==='object' && !Array.isArray(value)
export const appleReservedFields = Object.freeze(
  ('action operation profile capability device targetdevice deviceid targetdeviceid path url script command '+
   'payload arguments bookmark credential token endpoint account workspace binding installation effects caller approval').split(' ')
)
const reserved = new Set(appleReservedFields)
const selector = (key:string, depth:number) => key==='resource' && depth===0

function safeValue(value:unknown,depth:number):boolean {
  if(depth>8) return false
  if(Array.isArray(value)) return value.length<=10_000 && value.every(item=>safeValue(item,depth+1))
  if(!record(value)) return value===null || ['string','boolean'].includes(typeof value) || Number.isFinite(value)
  return Object.keys(value).length<=128 && Object.entries(value).every(([key,child])=>{
    const field=key.toLowerCase()
    if(field==='resource') return selector(key,depth) && child==='apple'
    return !reserved.has(field) && safeValue(child,depth+1)
  })
}

// Run in addition to validating a concrete value against the operation shape.
export function appleInputAllowed(input:unknown):boolean {
  return record(input) && safeValue(input,0)
}

function closedInput(shape:unknown,depth=0):boolean {
  if(depth>8 || !record(shape)) return false
  if('default' in shape && !safeValue(shape.default,depth)) return false
  if('enum' in shape && (!Array.isArray(shape.enum) || !shape.enum.every(v=>safeValue(v,depth)))) return false
  if(shape.type==='array') return closedInput(shape.items,depth+1)
  if(shape.type!=='object') return ['string','boolean','number','integer','null'].includes(shape.type)
  if(shape.additionalProperties!==false) return false
  if(!('properties' in shape)) return true
  return record(shape.properties) && Object.entries(shape.properties).every(([key,child])=>{
    const field=key.toLowerCase()
    if(field==='resource') return selector(key,depth) && record(child) && child.type==='string' &&
      (!('default' in child) || child.default==='apple') &&
      (!('enum' in child) || Array.isArray(child.enum) && child.enum.every(v=>v==='apple'))
    return !reserved.has(field) && closedInput(child,depth+1)
  })
}

const allowed=(values:unknown,ceiling:string[]):values is string[]=>Array.isArray(values) && values.length>0 &&
  values.length===new Set(values).size && values.every(value=>ceiling.includes(value))
const routeFor=(profile:unknown,operation:unknown)=>routes.find(r=>r.profile===profile && r.operation===operation)

// Called by hostIssue after checking the common host v1 execution keys.
export function appleIssue(op:Obj):string|undefined {
  const e=op.execution
  if(!routes.some(r=>r.profile===e.profile?.id)) return 'execution/profile'
  const route=routeFor(e.profile.id,op.id)
  if(!route) return 'id'
  if(e.action!==route.action) return 'execution/action'
  if(!allowed(op.effects,route.effects) || op.effects.length!==route.effects.length) return 'effects'
  if(!allowed(op.availability,route.callers)) return 'availability'
  if(!Array.isArray(op.resources) || op.resources.length!==1 || op.resources[0]!=='apple') return 'resources'
  if('connection' in op) return 'connection'
  if('verification' in op) return 'verification'
  if(op.input?.type!=='object' || !closedInput(op.input)) return 'input'
  if(route.profile==='apple.weather') {
    const empty=(value:unknown)=>record(value) && !Object.keys(value).length
    const input=op.input
    if('properties' in input && !empty(input.properties) ||
       'required' in input && (!Array.isArray(input.required) || input.required.length) ||
       'default' in input && !empty(input.default) || 'enum' in input) return 'input'
  }
  if(op.output?.type!=='object') return 'output'
}

// Operation syntax and unique IDs are checked separately by the package validator.
export function appleConnectorIssue(connector:Obj):string|undefined {
  const profiles=new Set((connector.operations??[]).filter((op:Obj)=>op.execution?.capability==='apple')
    .map((op:Obj)=>op.execution.profile?.id))
  if(!profiles.size) return
  if(profiles.size!==1 || profiles.has('apple.weather') && connector.operations.length!==1) return 'operations'
  const slots=(connector.resources??[]).filter((r:Obj)=>r.id==='apple')
  if(slots.length!==1 || slots[0].type!=='resource' || Object.keys(slots[0]).length!==2) return 'resources'
}

// Native WeatherKit attribution must accompany every observation and alert.
// The package can explain the binding but cannot render forecast data itself.
export function appleWeatherPageAllowed(page:Obj):boolean {
  if(!Array.isArray(page.dataSources)) return false
  const [source]=page.dataSources
  if(page.dataSources.length!==1 || source?.id!=='forecast' || source.operation!=='forecast' ||
     !record(source.input) || Object.keys(source.input).length ||
     'actions' in page && (!Array.isArray(page.actions) || page.actions.length) || 'refresh' in page) return false
  const staticLayout=(nodes:unknown,depth:number):boolean=>depth<=8 && Array.isArray(nodes) && nodes.every(
    node=>record(node) && !('source' in node) && !('action' in node) && !('createAction' in node) &&
      (!('children' in node) || staticLayout(node.children,depth+1)))
  return staticLayout(page.layout,0)
}

// Generate a static connector operation from a reviewed profile. No package
// scripts or host services are executed while authoring the descriptor.
export function appleOperation<P extends AppleProfile>(profile:P, declaration:AppleDeclaration<NoInfer<P>>):AppleOperation<P>
export function appleOperation(profile:AppleProfile,declaration:AppleDeclaration<AppleProfile>):Obj {
  const route=routeFor(profile,declaration.id)
  if(!route) throw new Error('Unknown Apple profile or operation.')
  if(['resources','effects','execution'].some(key=>key in declaration))
    throw new Error('Apple route fields are derived from the profile and operation.')
  const op={
    ...structuredClone(declaration),resources:['apple'],effects:[...route.effects],
    execution:{adapter:'host',capability:'apple',version:1,profile:{id:profile},action:route.action}
  }
  const issue=appleIssue(op)
  if(issue) throw new Error('Invalid Apple operation field: '+issue)
  return op
}
