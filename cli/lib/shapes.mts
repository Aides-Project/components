import {fail} from './archive.mts'

type Shape = Record<string,any>
const permitted = new Set('type title description default enum properties required items minimum maximum minLength maxLength minItems maxItems additionalProperties scale format'.split(' '))
const formats = new Set('date date-time decimal uuid resource account dataset credential reference attachment'.split(' '))
const kinds = new Set('object array string integer number boolean null'.split(' '))
const record = (value:unknown)=>typeof value==='object'&&value!==null&&!Array.isArray(value)
const invalid = (path:string):never=>fail('schema',path,'Use the supported v1 subset of JSON Schema 2020-12.')

// Omit dynamic references and regular expressions. Bound work even on hostile schema documents.
export function schema(spec:Shape,path:string,depth=0) {
  if (depth>8||!record(spec)||!kinds.has(spec.type)) invalid(path+'/type')
  for (const k of Object.keys(spec)) if (!permitted.has(k)) fail('unknownField',path+'/'+k,'Remove an unsupported schema keyword.')
  for (const k of ['title','description']) if (k in spec && typeof spec[k]!=='string') invalid(path+'/'+k)
  if ('format'in spec && (!formats.has(spec.format)||spec.type!=='string')) invalid(path+'/format')
  if ('scale'in spec && (spec.format!=='decimal'||!Number.isInteger(spec.scale)||spec.scale<0||spec.scale>8)) invalid(path+'/scale')
  if ('properties'in spec) {
    if (spec.type!=='object'||!record(spec.properties)||Object.keys(spec.properties).length>128) invalid(path+'/properties')
    for (const [key,sub] of Object.entries<Shape>(spec.properties)) {
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(key)) invalid(path+'/properties/'+key)
      schema(sub,path+'/properties/'+key,depth+1)
    }
  }
  if ('required'in spec && (!Array.isArray(spec.required)||spec.required.some((k:any)=>typeof k!=='string'||!Object.hasOwn(spec.properties??{},k)))) invalid(path+'/required')
  if ('additionalProperties'in spec && typeof spec.additionalProperties!=='boolean') invalid(path+'/additionalProperties')
  if (spec.type==='array') schema(spec.items,path+'/items',depth+1)
  for (const [min,max] of [['minimum','maximum'],['minLength','maxLength'],['minItems','maxItems']]) {
    for (const k of [min,max]) if (k in spec && (!Number.isFinite(spec[k]) || (min!=='minimum'&&(!Number.isSafeInteger(spec[k])||spec[k]<0)))) invalid(path+'/'+k)
    if (spec[min]>spec[max]) invalid(path+'/'+max)
  }
  if ('enum'in spec) {
    if (!Array.isArray(spec.enum)||!spec.enum.length||spec.enum.length>128||new Set(spec.enum).size!==spec.enum.length) invalid(path+'/enum')
    for (const v of spec.enum) if (!['string','number','boolean'].includes(typeof v)||!matches(spec,v)) invalid(path+'/enum')
  }
  if ('default'in spec&&!matches(spec,spec.default)) invalid(path+'/default')
}

export function matches(spec:Shape,v:any):boolean {
  if (spec.enum&&!spec.enum.includes(v)) return false
  switch(spec.type) {
    case 'object':
      return record(v) && (spec.required??[]).every((key:string)=>Object.hasOwn(v,key)) &&
        Object.keys(v).every(k=>Object.hasOwn(spec.properties??{},k)?matches(spec.properties[k],v[k]):spec.additionalProperties!==false)
    case 'integer':case 'number':
      return Number.isFinite(v)&&(spec.type!=='integer'||Number.isSafeInteger(v))&&!(v<spec.minimum||v>spec.maximum)
    case 'null':return v===null
    case 'boolean': return typeof v==='boolean'
    case 'string':
      if(typeof v!=='string'||[...v].length<spec.minLength||[...v].length>spec.maxLength) return false
      switch(spec.format) {
        case 'decimal': return /^-?(0|[1-9]\d{0,23})(\.\d{1,8})?$/.test(v) && (v.split('.')[1]?.length??0)<=(spec.scale??8)
        case 'uuid':return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
        case 'date': return /^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v)
        case 'date-time':return /^\d{4}-\d\d-\d\dT/.test(v)&&Number.isFinite(Date.parse(v))
        default: return true
      }
    case 'array':
      return Array.isArray(v)&&!(v.length<spec.minItems||v.length>spec.maxItems)&&v.every(item=>matches(spec.items,item))
    default:return false
  }
}
