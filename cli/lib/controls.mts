import {lstatSync,readFileSync} from 'node:fs'
import {mapFields,validFormula,validMapOutput,validPlot,validSlider} from '../../sdk/testing/controls.mts'
import {fail,type Files} from './archive.mts'
import {fields,json,object,str,strings,supportsAppleVersion,type Obj} from './fields.mts'

export function nativeControl(node:Obj,page:Obj,path:string,minimum:string) {
  if(!supportsAppleVersion(minimum))
    fail('version',path,'Require minAidesVersion 0.8.1 for maps, sliders, plots and formulas.')
  const invalid=(where:string):never=>fail('layout',path+'/'+where,'Check the native control fields, initial state and action mappings.')
  const common='type title accessibility'
  str(node.title,path+'/title')
  for(const k of ['accessibility','visibleWhen']) if(k in node) str(node[k],path+'/'+k)
  if(node.type==='map') {
    fields(node,common,path)
    if(page.layout.length!==1||page.layout[0]!==node||page.dataSources?.length||!page.actions?.length||
      ['configuration','navigation','target','refresh','size'].some(k=>k in page)) invalid('map')
    object(page.state,path+'/state')
    const state=new Set<string>()
    for(const action of page.actions) {
      if(action.id!==action.operation||!Object.hasOwn(mapFields,action.id)) invalid('actions')
      const keys=mapFields[action.id as keyof typeof mapFields]
      if(!action.input||Object.keys(action.input).length!==keys.length||
        keys.some(k=>action.input[k]!=='$state.'+k)) invalid('actions/input')
      keys.forEach(k=>state.add(k))
    }
    if(Object.keys(page.state).length!==state.size||[...state].some(k=>page.state[k]!=='')) invalid('state')
  } else if(node.type==='slider') {
    fields(node,common+' visibleWhen id range',path)
    str(node.id,path+'/id')
    object(page.state,path+'/state')
    if(!validSlider(node.range,page.state[node.id])) invalid('range')
  } else {
    fields(node,common+' visibleWhen fields action source',path)
    if(('source'in node)===('action'in node)||strings(node.fields,path+'/fields').length!==1) invalid('fields')
    str(node.action??node.source,path+'/reference')
  }
}

export type ControlRef={path:string,caller:string,connector:string|undefined,node:Obj,ref:Obj|undefined}
// Only call after page validation. Resolve projections to the actual API
// operation before checking fixtures, independently of action display names.
export function controlRefs(manifest:Obj,files:Files) {
  const result:ControlRef[]=[]
  for(const caller of ['view','widget']) for(const entry of manifest[caller+'s']??[]) {
    const path=entry.entry,page=json(files,path,path)
    if(page.presentationVersion!==4) continue
    const dependency=(keys:string[]=[])=>keys.find(k=>k.startsWith('connector:'))?.slice(10)
    const connector=dependency(entry.requires)??dependency(entry.optionalRequires)
    function visit(nodes:Obj[]) {
      for(const node of nodes) {
        if(node.type==='map') {
          for(const ref of page.actions) result.push({path,caller,connector,node,ref})
        } else if(['slider','plot','formula'].includes(node.type)) {
          const refs=node.action?page.actions:page.dataSources
          const ref=refs?.find((x:Obj)=>x.id===(node.action??node.source))
          result.push({path,caller,connector,node,ref})
        }
        if(node.children) visit(node.children)
      }
    }
    visit(page.layout)
  }
  return result
}
export function validProjection(node:Obj,value:unknown) {
  const key=node.fields[0]
  if(!value||typeof value!=='object'||Array.isArray(value)) return false
  if(!Object.hasOwn(value,key)) return true // Optional result, hidden when absent.
  const field=(value as Obj)[key]
  return node.type==='formula'?validFormula(field):validPlot(field)
}

export function previewControls(controls:ControlRef[],path:string,fixture?:string) {
  const refs=controls.filter(c=>c.path===path&&c.node.type!=='slider')
  if(!refs.length||!fixture||fixture==='-') return
  const stat=lstatSync(fixture)
  if(!stat.isFile()||stat.size>524288) fail('preview',fixture,'Use a regular fixture up to 512 KiB.')
  const data=json(new Map([[fixture,readFileSync(fixture)]]),fixture,fixture)
  if(refs[0].node.type==='map') {
    for(const [action,value] of Object.entries(data))
      if(!refs.some(c=>c.ref?.id===action)||!validMapOutput(action,value))
        fail('preview',fixture,'Use a bounded synthetic response for a declared map action.')
    return
  }
  for(const {node,ref} of refs) {
    if(ref&&Object.hasOwn(data,ref.id)&&!validProjection(node,data[ref.id]))
      fail('preview',fixture,'Use a bounded graph or a supported display formula.')
  }
}
