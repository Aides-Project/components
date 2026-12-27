import type {ControlRef} from './controls.mts'
// The client knows the ABI. Neither the package nor the server may add support.
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import type {HostExecution} from '../../sdk/typescript/index.d.ts'
import {fields,json,type Obj} from './fields.mts'
import type {Files} from './archive.mts'
import {matches} from './shapes.mts'
import {widgetSizes} from './presentation.mts'
import {ecosystemProfile,serviceGroupProfile} from './ecosystem.mts'
import {driveProfile} from '../../sdk/testing/drive.mts'
import {eligible} from '../../sdk/testing/eligibility.mts'

const supported:Record<HostExecution['capability'],HostExecution['version']>={
  file:1,format:1,account:1,content:1,sync:1,service:1,system:1,command:1,model:1,apple:1
}

// Protocol markers never add executable capabilities.
const advertised={...supported,driveView:1,plotView:1,chatSummary:1,widgetPresentation:1,ecosystemServices:2,serviceGroups:1}

export function manageRequest(action:string,fields:Obj={},required:Record<string,number>={}){
  // Keep the old debug request shape for packages compatible with legacy hosts.
  const advertise=['catalog','index','bind','page','invoke','approve','automate','connect','rotateAccount','oauthBegin'].includes(action)
    || (action==='install' && (fields.delivery==='registry' ||
      (('zip' in fields || 'token' in fields) &&
        (required.ecosystemServices===advertised.ecosystemServices || required.widgetPresentation===advertised.widgetPresentation))))
  return {...fields,action,...(advertise?{hostCapabilities:advertised}:{})}
}

export function requirements(connectors:Obj[],controls:ControlRef[]=[],chatPages:string[]=[],widgetPages:string[]=[]){
  const required:Record<string,number>={}
  for(const connector of connectors) for(const op of connector.operations??[]){
    const {execution}=op
    if(execution.adapter!=='host') continue
    const {capability,version}=execution
    assert(Object.hasOwn(supported,capability) && supported[capability as keyof typeof supported]===version,
      'Upgrade the isolated client for this host capability.')
    required[capability]=version
    const profile=execution.profile?.id
    if(ecosystemProfile(profile)) required.ecosystemServices=advertised.ecosystemServices
    if(serviceGroupProfile(profile)) required.serviceGroups=advertised.serviceGroups
    if(capability==='service') {
      const paginated=profile==='onedrive'&&op.id==='browse'&&op.availability?.includes('view')&&
        op.input?.properties?.offset?.type==='integer'&&op.output?.properties?.next?.type==='integer'
      if(driveProfile(profile)||paginated) required.driveView=advertised.driveView
    }
  }
  if(controls.some(c=>c.node.type!=='map')) required.plotView=advertised.plotView
  if(chatPages.length) required.chatSummary=advertised.chatSummary
  if(widgetPages.length) required.widgetPresentation=advertised.widgetPresentation
  return required
}

export function checkServer(catalog:Obj,required:Record<string,number>){
  if(Object.hasOwn(required,'serviceGroups'))
    assert.equal(required.ecosystemServices,advertised.ecosystemServices,'serviceGroups requires ecosystemServices:2.')
  for(const [key,version] of Object.entries(required)) {
    assert(Object.hasOwn(advertised,key) && advertised[key as keyof typeof advertised]===version,
      'Unknown or incompatible isolated client capability: '+key)
    assert.equal(catalog.hostCapabilities?.[key],version,'Missing or incompatible debug server capability: '+key)
  }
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

// A v2 edit replaces the entire grid. Only accept a complete, unambiguous
// snapshot of the active Widgets created in this disposable Area.
function dashboard(catalog:Obj,area:string) {
  const grid=catalog.widgetGrid
  assert(grid?.version===2 && Array.isArray(grid.items) && grid.items.length>0,
    'Expected a disposable v2 dashboard.')
  const columns=grid.columns??2
  assert(Number.isInteger(columns) && columns>=2 && columns<=16,'Invalid grid width.')
  const bindings:Obj[]=catalog.bindings.filter((b:Obj)=>b.kind==='widget')
  const byID=new Map(bindings.map(b=>[b.id,b]))
  assert(byID.size===bindings.length && bindings.length===grid.items.length,'Incomplete Widget snapshot.')
  const items=grid.items.map((row:Obj)=>{
    const {placeholder,order,...item}=row
    const binding=byID.get(item.id)
    const generation=catalog.installations.find((i:Obj)=>i.id===binding?.installation)?.generation
    assert(binding && binding.enabled===true && binding.area===area && generation && item.id &&
      Number.isSafeInteger(item.version) && item.version>0 && item.version===binding.version &&
      item.generation===generation && placeholder===false && widgetSizes.includes(item.size) &&
      typeof item.name==='string' && typeof item.hidden==='boolean' && binding.widgetLayout?.hidden===item.hidden,
      'Missing, unavailable or stale Widget.')
    fields(item,'id version generation name size hidden row column','widgetGrid.items')
    if(!item.hidden || 'row' in item || 'column' in item)
      assert(Number.isSafeInteger(item.row) && item.row>=0 && Number.isSafeInteger(item.column) && item.column>=0,
        'Cannot overwrite an unanchored Widget.')
    byID.delete(item.id)
    return item
  }) as Obj[]
  return {items,columns,bindings}
}

export function planWidgetPlacement(catalog:Obj,surface:Obj,requestID:string) {
  assert(surface.kind==='widget','Expected a Widget binding.')
  if(surface.widgetLayout?.hidden!==true) return // Older hosts bind directly to the dashboard.
  const {workspaceID,revision,widgetRevision,widgetGrid:grid}=catalog
  const {id,area,widgetLayout,...identity}=surface
  const {items,columns,bindings}=dashboard(catalog,area)
  assert(area && workspaceID && requestID && [revision,widgetRevision,grid.areaRevision].every(
    value=>Number.isSafeInteger(value) && value>=0) && grid.areaRevision<=widgetRevision,
    'Invalid dashboard scope or revision.')
  const target=items.find(item=>item.id===id)
  assert(target && target.hidden===true && !('row' in target),'Expected a new hidden Widget.')
  const {widgetLayout:layout,...binding}=bindings.find(b=>b.id===id)!
  assert(isDeepStrictEqual(binding,{id,area,...identity}),'Widget binding changed.')
  // Append below the bottommost occupied cell. Never relocate an earlier
  // instance, even if it has the same entry, or unhide a sibling.
  const row=items.reduce((end,item)=>item.hidden?end:Math.max(end,item.row+(item.size==='large'?2:1)),0)
  Object.assign(target,{hidden:false,row,column:0})
  return {workspaceID,area,requestID,revision,widgetRevision,areaRevision:grid.areaRevision,layoutVersion:2,columns,items}
}

export function checkWidgetPlacement(catalog:Obj,request:NonNullable<ReturnType<typeof planWidgetPlacement>>,receipt:Obj) {
  const {workspaceID,area,requestID,revision,widgetRevision,columns,items}=request
  const next=widgetRevision+1
  assert.deepEqual(receipt,{area,requestID,areaRevision:next,widgetRevision:next},'Wrong Widget placement receipt.')
  const grid=catalog.widgetGrid
  assert(catalog.workspaceID===workspaceID && catalog.revision===revision && catalog.widgetRevision===next &&
    grid?.version===2 && grid.columns===columns && grid.areaRevision===next,'Stale Widget dashboard.')
  // The host renumbers order but must preserve each exact binding and anchor.
  const actual=dashboard(catalog,area).items
  const index=(rows:Obj[])=>new Map(rows.map(row=>[row.id,row]))
  assert.deepEqual(index(actual),index(items),'Unexpected Widget layout after placement.')
}

// Mirror NativePresentation.livePage on the verified declaration, never on
// the response. Leaked catalog metadata or any other difference must fail.
export function checkLivePage(loaded:unknown,plan:{kind:string,page:Obj},required:Record<string,number>){
  let expected=plan.page
  if(Object.hasOwn(expected,'widgetPresentation')) {
    assert(plan.kind==='widget' && required.widgetPresentation===advertised.widgetPresentation,
      'Missing Widget presentation negotiation.')
    const {widgetPresentation,...live}=expected
    expected=live
  }
  assert(isDeepStrictEqual(loaded,expected),'Loaded page differs from the verified ZIP.')
}

export function planRead(pkg:{manifest:Obj,connectors:Obj[],files:Files},fixture:Obj){
  fields(fixture,'connector kind page operation input trigger','fixture')
  const {kind='view',trigger,input={}}=fixture
  assert(kind==='view'||kind==='widget','Select a view or widget.')
  const entry=pkg.manifest[kind+'s']?.find((x:Obj)=>x.id===fixture.page)
  const connector=pkg.connectors.find(c=>c.id===fixture.connector)
  assert(entry && connector,'Unknown page or connector.')
  const required=entry.requires?.filter((id:string)=>id.startsWith('connector:'))
  const refs=required?.length?required:entry.optionalRequires
  assert(refs?.includes('connector:'+connector.id),'Select the connector declared by this page.')
  const page=json(pkg.files,entry.entry,entry.entry)
  const op=connector.operations?.find((x:Obj)=>x.id===fixture.operation)
  assert(op && eligible(op,kind),'Operation unavailable to this caller.')
  const source=page.dataSources?.some((x:Obj)=>x.operation===op.id)??false
  const action=page.actions?.some((x:Obj)=>x.operation===op.id)??false
  if(trigger===undefined) assert(source!==action,'Select one declared trigger: source or action.')
  else assert(trigger==='source' && source || trigger==='action' && action,'Unknown trigger on this page.')
  const automatic=trigger===undefined?source:trigger==='source'

  // An explicit action can still be a read. Never grant a write, a proposal,
  // outbound traffic, or access to a real account, directory or device.
  const read=(x:Obj)=>x.effects.length===1 && x.effects[0]==='read' &&
    !x.resources?.length && !x.connection && !x.execution.proposes
  const e=op.execution
  const render=e.adapter==='host' && e.capability==='content' && e.action==='render' &&
    !e.profile && kind==='view' && !automatic
  assert(read(op) && (render || ['storage','javascript'].includes(e.adapter)),
    'Only local dataset reads, isolated calculations and explicit offline content previews are supported.')
  const pure=e.adapter==='javascript'&&!e.reads?.length&&!connector.datasets?.length&&
    !connector.resources?.length&&!connector.connections?.length
  const dataset=!render&&!pure
  if(dataset) assert(connector.datasets?.length===1,'Select a connector with one local dataset.')
  const operations=[op.id]
  for(const id of e.reads??[]){
    const child=connector.operations.find((x:Obj)=>x.id===id)
    assert(child && eligible(child,'script') && read(child) && child.execution.adapter==='storage',
      'Only script children reading the local dataset are supported.')
    operations.push(id)
  }
  assert(matches(op.input,input),'Fixture input does not match the operation.')
  const invocation={operation:op.id,input,...(automatic?{readOnly:true}:{})}
  return {kind,entry:entry.id,connector:connector.id,page,dataset,operations,invocation}
}
