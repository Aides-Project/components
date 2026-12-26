import {chatPresentation} from './chat.mts'
import {nativeControl} from './controls.mts'
import {fail} from './archive.mts'
import {fields,object,str,strings,type Obj} from './fields.mts'

const additional = ['sheet','binding','result']
const formats = ['text','decimal','currency','percent','date','dateTime','path','lines']
function requireLayout(test:unknown, path:string) {
  if (!test) fail('layout',path,'Check presentationVersion, field types and control references.')
}

export function presentation(data:Obj, minimum:string, path:string, actions:Obj[]) {
  chatPresentation(data,minimum,path)
  const interactive = data.presentationVersion===4
  const modern = 'presentationVersion' in data
  if (modern) {
    const [major,minor] = minimum.split('.').map(Number)
    if (interactive) {
      requireLayout((major>0 || minor>=8 && !/^0\.8\.0-/.test(minimum)) && !('translations' in data),path)
    } else if (data.presentationVersion===3) {
      requireLayout((major>0 || minor>=7 && !/^0\.7\.0-/.test(minimum)) && !('translations' in data),path)
    } else requireLayout(data.presentationVersion===2 && (major>0 || minor>=6 && !/^0\.6\.0-/.test(minimum)),path)
  }
  if ('translations' in data) {
    object(data.translations,path)
    requireLayout(modern && Object.keys(data.translations).length<=256,path)
    for(const [from,to] of Object.entries(data.translations)) {
      str(from,path)
      str(to,path)
    }
  }
  let plots=0
  return (node:Obj, standard:string[])=>{
    const at = path+'/layout'
    object(node,at)
    if(interactive && ['map','slider','plot','formula'].includes(node.type)) {
      if(node.type==='plot') requireLayout(++plots<=4,at)
      return nativeControl(node,data,at,minimum)
    }
    fields(node,'type id title text source fields children action options asset target visibleWhen accessibility'+
      (interactive?' required initialField scale integer reference':'')+(data.presentationVersion>=3?' arguments optionLabels':'')+(modern?' columns createAction itemsKey documents highlight':''),'layout')
    const inputs = ['input','toggle','picker','date','time','dateRange','number','decimal','multiline','search','file','multiselect','segmented']
    requireLayout(interactive && [...inputs,'badge','tag','progress'].includes(node.type) || standard.includes(node.type) || modern && additional.includes(node.type),at)
    if (!modern) return
    for (const k of ['id','title','text','source','action','asset','target','visibleWhen','accessibility','itemsKey','highlight','createAction'])
      if (k in node) str(node[k],at+'/'+k)
    if ('options' in node) strings(node.options,at)
    const names = 'fields' in node ? strings(node.fields,at) : []
    requireLayout(new Set(names).size===names.length,at)
    if (interactive) {
      const input = inputs.includes(node.type)
      if (input) { str(node.id,at+'/id'); str(node.title,at+'/title') }
      if ('initialField' in node) { requireLayout(input,at); str(node.initialField,at+'/initialField') }
      if ('required' in node) requireLayout(input && typeof node.required==='boolean',at+'/required')
      if ('integer' in node) requireLayout(node.type==='number' && typeof node.integer==='boolean',at+'/integer')
      if ('scale' in node) requireLayout(node.type==='decimal' && Number.isInteger(node.scale) && node.scale>=0 && node.scale<=8,at+'/scale')
      if (['picker','multiselect','segmented'].includes(node.type)) requireLayout(node.source
        ? names.length===2 && !('options' in node)
        : node.options?.length && new Set(node.options).size===node.options.length,at+'/options')
      if ('reference' in node) {
        const keys=strings(node.reference,at+'/reference')
        requireLayout(['list','table'].includes(node.type)&&node.source&&!('documents'in node)&&keys.length&&
          new Set(keys).size===keys.length&&keys.every(key=>names.includes(key)),at+'/reference')
      }
    }
    if (node.type==='sheet') requireLayout(node.title && node.children?.length,at)
    if (node.type==='result') requireLayout(node.action && names.length,at)
    if ('createAction'in node) requireLayout(node.type==='calendar' && actions.some(a=>a.id===node.createAction),at)
    if ('itemsKey'in node || 'highlight'in node) requireLayout(node.type==='result',at)
    if ('documents'in node) requireLayout(['table','list','result'].includes(node.type) && typeof node.documents==='boolean',at)
    if ('columns'in node) {
      object(node.columns,at)
      for(const [key,spec] of Object.entries<Obj>(node.columns)) {
        requireLayout(names.includes(key),at)
        object(spec,at)
        fields(spec,'label format scale signed currency timeZone unit unitOne detail',at)
        str(spec.label,at)
        const format = spec.format ?? 'text'
        requireLayout(!('format'in spec) || formats.includes(spec.format),at)
        if ('scale'in spec) requireLayout(Number.isInteger(spec.scale) && spec.scale>=0 && spec.scale<=8,at)
        for (const k of ['signed','detail']) if (k in spec) requireLayout(typeof spec[k]==='boolean',at)
        if ('unit'in spec) str(spec.unit,at)
        if ('unitOne'in spec) { str(spec.unitOne,at); str(spec.unit,at) }
        if ('scale'in spec || 'signed'in spec) requireLayout(['decimal','currency','percent'].includes(format),at)
        if (format==='currency') requireLayout(typeof spec.currency==='string' && /^[A-Z]{3}$/.test(spec.currency),at)
        else requireLayout(!('currency'in spec),at)
        if (format==='dateTime') requireLayout(['local','UTC'].includes(spec.timeZone),at)
        else requireLayout(!('timeZone'in spec),at)
      }
    }
  }
}
