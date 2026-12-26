import {fail} from './archive.mts'
import {eligible} from './eligibility.mts'
import {fields,idPattern,object,strings,supportsHostPatch,type Obj} from './fields.mts'

const layouts=['list','table','text','chart','map']
const segment='[A-Za-z_][A-Za-z0-9_-]{0,63}'
const projection=new RegExp('^'+segment+'(?:\\.'+segment+'){0,2}$')
const privateFormats=['credential','resource','account','dataset','reference','attachment']

// A declaration selects fields from an existing receipt. It cannot contain an
// input template, localizable text, a trigger, a binding, or executable content.
export function chatPresentation(page:Obj,minimum:string,path:string) {
  if(!('chat' in page)) return
  const at=path+'/chat'
  if(![3,4].includes(page.presentationVersion) || !supportsHostPatch(minimum,3))
    fail('version',at,'Require presentationVersion 3 or 4 and minAidesVersion 0.8.3 for chat.')
  if(!Array.isArray(page.chat)||page.chat.length<1||page.chat.length>8)
    fail('chat',at,'Declare between one and eight chat presentations.')
  const sources=new Set<string>()
  for(const [i,card] of page.chat.entries()) {
    const key=at+'/'+i
    object(card,key)
    if(card.mode==='entry') {
      fields(card,'mode',key)
      if(page.chat.length!==1) fail('chat',key,'Use one entry without result summaries.')
      continue
    }
    fields(card,'mode connector operation layout fields action',key)
    if(!['temporary','summary'].includes(card.mode)||!layouts.includes(card.layout)||
      card.layout==='map'&&card.mode!=='temporary'||'action' in card&&card.mode!=='summary')
      fail('chat',key,'Use a supported layout and mode. Maps are temporary. Only summaries allow actions.')
    for(const k of ['connector','operation',...('action' in card?['action']:[])])
      if(typeof card[k]!=='string'||!idPattern.test(card[k])) fail('id',key+'/'+k,'Use a short entry ID.')
    const source=card.connector+':'+card.operation
    if(sources.has(source)) fail('duplicate',key,'Use one declaration per connector and operation on this page.')
    sources.add(source)
    const paths=strings(card.fields,key+'/fields')
    if(paths.length<1||paths.length>12||new Set(paths).size!==paths.length||paths.some(p=>!projection.test(p)))
      fail('chat',key+'/fields','Select 1–12 distinct field paths with at most three named segments.')
  }
}

// The storage list adapter returns rows from the declared collection. Infer
// that one shape only for open output schemas that omit items altogether.
function listRows(connector:Obj,execution:Obj) {
  if(execution.adapter!=='storage'||execution.action!=='list') return
  const datasets=connector.datasets??[]
  const dataset=execution.slot ? datasets.find((d:Obj)=>d.id===execution.slot) : datasets.length===1?datasets[0]:undefined
  const collection=dataset?.collections.find((c:Obj)=>c.id===execution.collection)
  if(collection) return {type:'array',items:collection.schema}
}

// Pass a connector only for package validation. The native chat label
// resolver reads enum values from the literal operation output alone.
export function chatFieldShape(operation:Obj,field:string,connector?:Obj):Obj|undefined {
  let shape:Obj=operation.output
  for(const [i,name] of field.split('.').entries()) {
    if(shape.type==='array') shape=shape.items
    if(shape.type!=='object') return
    if(Object.hasOwn(shape.properties??{},name)) shape=shape.properties[name]
    else if(connector&&i===0&&name==='items'&&operation.output.type==='object'&&shape.additionalProperties!==false) {
      const rows=listRows(connector,operation.execution)
      if(!rows) return
      shape=rows
    } else return
  }
  if(['string','integer','number','boolean'].includes(shape.type)&&!privateFormats.includes(shape.format)) return shape
}

// Call after ordinary page dependencies and action inputs have been checked.
// Agent eligibility never authorizes a View or Widget invocation.
export function chatContract(page:Obj,path:string,caller:string,required:string[],connectors:Obj[]) {
  for(const [i,card] of (page.chat??[]).entries()) {
    const key=path+'/chat/'+i
    if(card.mode==='entry') {
      if(caller==='widget'&&!page.target) fail('dependency',key,'Choose a target View for a Widget entry.')
      continue
    }
    const connector=connectors.find(c=>c.id===card.connector)
    const op=connector?.operations?.find((o:Obj)=>o.id===card.operation)
    if(!connector||!op||!eligible(op,'agent'))
      fail('dependency',key+'/operation','Select an Agent operation in this installation.')
    // Only the dedicated, expiring host receipt can display Apple Maps.
    // Ordinary projections cannot borrow attribution or retain location data.
    const e=op.execution
    const maps=e.adapter==='host'&&e.capability==='apple'&&e.profile?.id==='apple.maps'
    if(maps!==(card.layout==='map')||maps&&!['search','geocode','route'].includes(op.id))
      fail('chat',key+'/layout','Use a temporary map only for Apple Maps search, geocode and route results.')
    if(card.mode==='summary'&&(required.length!==1||required[0]!=='connector:'+connector.id))
      fail('dependency',key+'/connector','Summaries require the same single connector as the page.')
    for(const [j,field] of card.fields.entries()) if(!chatFieldShape(op,field,connector))
      fail('chat',key+'/fields/'+j,'Select a declared scalar output field without a private reference format.')
    if(card.action) {
      const action=page.actions?.find((a:Obj)=>a.id===card.action)
      const operation=connector.operations.find((o:Obj)=>o.id===action?.operation)
      if(caller!=='view'||!operation||!eligible(operation,'view'))
        fail('dependency',key+'/action','Select an existing View action on the same connector.')
    }
  }
}
