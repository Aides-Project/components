import {chatContract} from './chat.mts'
import {appleWeatherPageAllowed} from '../../sdk/testing/apple.mts'
import {fail} from './archive.mts'
import {matches} from './shapes.mts'
import type {Obj} from './fields.mts'

// Automatic data loads are narrower than button actions. A bound connector
// must satisfy every reference on the page without borrowing another grant.
export function pageContract(page:Obj,path:string,entry:Obj,caller:string,connectors:Obj[],manifest:Obj) {
  const error=(field:string,reason:string):never=>fail('dependency',path+'/'+field,reason)
  if('widgetPresentation' in page && caller!=='widget')
    error('widgetPresentation','Only a Widget may declare size variants and a static sample.')
  const sources:Obj[]=page.dataSources??[], actions:Obj[]=page.actions??[]
  const dependencies=(items:string[]=[])=>items.filter(x=>x.startsWith('connector:'))
  const required=dependencies(entry.requires)
  const refs=required.length?required:dependencies(entry.optionalRequires)
  const selected=connectors.filter(c=>refs.includes('connector:'+c.id))
  const targeted=(name:string)=>manifest.views?.some((v:Obj)=>v.id===name)
  if (page.target && !targeted(page.target)) error('target','Choose a view in this package.')
  if (sources.length+actions.length && selected.length!==1)
    error('dataSources','Declare one connector dependency for this page.')
  if(selected.some(c=>c.operations?.some((op:Obj)=>op.execution?.profile?.id==='apple.weather')) &&
     !appleWeatherPageAllowed(page))
    error('dataSources','Use one native Apple forecast source with empty input and no actions, polling or data bindings.')
  const state=new Map<string,string>()
  for(const [name,s] of Object.entries<Obj>(page.configuration?.properties??{})) state.set(name,s.type)
  for(const key of Object.keys(page.state??{})) if(!state.has(key)) state.set(key,'')
  const inputs:Obj={input:'string',toggle:'boolean',picker:'string',date:'string',time:'string',dateRange:'object',
    slider:'number',number:'number',decimal:'string',multiline:'string',search:'string',file:'object',multiselect:'array',segmented:'string'}
  const outputs=new Map<Obj,Obj>(), bySource=new Map<string,Obj>()
  for(const [group,entries] of [['dataSources',sources],['actions',actions]] as const) {
    for(const [i,ref] of entries.entries()) {
      const op=selected[0].operations?.find((op:Obj)=>op.id===ref.operation)
      if(!op || !op.availability.includes(caller) || (group==='dataSources' && (!op.effects.includes('read') ||
        op.effects.some((effect:string)=>!['read','outbound'].includes(effect)) || op.execution.adapter==='mcp')))
        error(group+'/'+i+'/operation','Use an operation enabled for '+caller+'. Automatic data sources need read-only access.')
      const map=op.execution.capability==='apple'&&op.execution.profile?.id==='apple.maps'
      if(map!==(page.layout[0].type==='map')||map&&(caller!=='view'||group!=='actions'))
        error('layout/map','Only an explicit action on a dedicated map View may call apple.maps.')
      outputs.set(ref,op)
      if(group==='dataSources') bySource.set(ref.id,op.output)
    }
  }
  function property(s:Obj|undefined,k:string) {
    return !s || !s.type && !s.properties || s.type==='object' && !s.properties && s.additionalProperties!==false ? {} :
      Object.hasOwn(s.properties??{},k)?s.properties[k]:undefined
  }
  const origins=new Map<string,(Obj|null)[]>()
  function visit(nodes:Obj[],parent:Obj|null=null) {
    for(const node of nodes) {
      if(node.id && Object.hasOwn(inputs,node.type)) state.set(node.id,node.integer?'integer':inputs[node.type])
      if(node.type==='plot'||node.type==='formula') {
        const output=node.action?outputs.get(actions.find(a=>a.id===node.action)!)?.output:bySource.get(node.source)
        const field=output&&property(output,node.fields[0])
        if(!field||field.type&&field.type!==(node.type==='plot'?'object':'string'))
          error('layout/fields','Select a top-level graph object or formula string on this result.')
        continue // A projection cannot supply a row context or trigger an operation.
      }
      if(node.type==='navigation'&&!targeted(node.target)) error('layout/target','Choose a view in this package.')
      let scope=parent
      if(node.initialField&&(!parent || !property(parent,node.initialField))) error('layout/initialField','Use a field on the selected row.')
      const output=node.type==='result'?outputs.get(actions.find(x=>x.id===node.action)!)?.output:bySource.get(node.source)
      if(output) {
        const rows=node.itemsKey?property(output,node.itemsKey):output.properties?.items??output
        const row=rows?.type==='array'?rows.items:rows
        if(['list','table','calendar'].includes(node.type)) scope=row
        if(!rows || node.itemsKey && rows.type && rows.type!=='array')
          error('layout/itemsKey','Select a declared array on the operation result.')
        // Single-value displays resolve the response before its first row.
        // Keep collection fields, references and action origins row-scoped.
        const header=page.presentationVersion===4 && output.properties?.items?.type==='array' &&
          ['text','stat','badge','tag','code','diff'].includes(node.type)
        for(const key of node.fields??[]) {
          const top=header && property(output,key)
          if(top ? node.fields.length!==1 || !['string','integer','number','boolean'].includes(top.type) : !property(row,key))
            error('layout/fields','Select a declared row field or a single scalar display field.')
        }
      }
      if(node.action&&node.type!=='result') origins.set(node.action,[...(origins.get(node.action)??[]),scope])
      if(node.createAction) origins.set(node.createAction,[...(origins.get(node.createAction)??[]),
        {type:'object',properties:{id:{type:'string'},date:{type:'string'},title:{type:'string'}}}])
      visit(node.children??[],scope)
    }
  }
  visit(page.layout)
  let current:Obj
  function check(value:any,spec:Obj,field:string,automatic:boolean) {
    const invalid=()=>error(field,'Map a declared value of the expected type. Supply all required inputs.')
    if(typeof value==='string' && value.startsWith('$')) {
      const [kind,id,key,...extra]=value.split('.')
      if(!id || extra.length || (kind==='$data'?!key:key!==undefined)) invalid()
      let ref:Obj|undefined
      if(kind==='$state' && state.has(id)) ref={type:state.get(id)}
      if(kind==='$new' && id==='id' && !automatic && page.presentationVersion===4) ref={type:'string'}
      if(kind==='$data' && !automatic && bySource.has(id)) ref=property(bySource.get(id),key)
      if(kind==='$row' && !automatic) {
        const rows=origins.get(current.id)
        if(rows?.length && rows.every(r=>r && property(r,id))) ref=property(rows[0]!,id)
      }
      if(kind==='$result' && !automatic) ref=actions.filter(a=>a!==current).map(a=>outputs.get(a)!.output).map(o=>property(o,id)).find(Boolean)
      if(!ref || ref.type && spec.type && ref.type!==spec.type && !(ref.type==='integer'&&spec.type==='number')) invalid()
    } else if(Array.isArray(value)) {
      if(spec.type && spec.type!=='array'||value.length<spec.minItems||value.length>spec.maxItems) invalid()
      value.forEach((v,i)=>check(v,spec.items??{},field+'/'+i,automatic))
    } else if(value!==null && typeof value==='object') {
      if(spec.type && spec.type!=='object' || spec.required?.some((k:string)=>!Object.hasOwn(value,k))) invalid()
      for(const [key,v] of Object.entries(value)) check(v,property(spec,key)??invalid(),field+'/'+key,automatic)
    } else if(spec.type && !matches(spec,value)) invalid()
  }
  for(const [ref,op] of outputs) {
    current=ref
    const automatic=sources.includes(ref)
    check(ref.input??{},op.input,(automatic?'dataSources/':'actions/')+ref.id+'/input',automatic)
  }
  chatContract(page,path,caller,required,connectors)
}
