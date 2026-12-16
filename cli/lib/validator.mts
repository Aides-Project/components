import { fail, type Files } from './archive.mts'
export const kinds = ['connectors','skills','views','widgets'] as const
export const prefix = {connectors:'connector',skills:'skills',views:'views',widgets:'widgets'}
export const idPattern = /^[a-z][a-z0-9_-]{0,63}$/
const semver = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:(?:0|[1-9]\d*|\d*[A-Za-z-][\w-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\w-]*))*))?(?:\+[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)?$/
export function text(files:Files,path:string,field:string) {
  const file = files.get(path)
  if (!file) fail('missing',field,'Include the referenced file in this package.')
  try { return new TextDecoder('utf-8',{fatal:true}).decode(file) }
  catch { fail('text',path,'Save as UTF-8.') }
}
type Obj = Record<string,any>
export function object(x:unknown, at:string): asserts x is Obj {
  if (!x || typeof x !== 'object' || Array.isArray(x)) fail('object',at,'Provide a JSON object.')
}
export function json(files: Files,path:string,at:string) {
  const source = text(files,path,at)
  let x
  try { x = JSON.parse(source) }
  catch { fail('json',path,'Use valid JSON.') }
  object(x,path)
  return x
}
export function fields(o:Obj, allowed:string, at:string) {
  for (const k of Object.keys(o)) if (!allowed.split(' ').includes(k))
    fail('unknownField',at+'/'+k,'Remove the unsupported field.')
}
export function str(x:unknown,at:string): asserts x is string {
  if (typeof x !== 'string' || !x.trim()) fail('string',at,'Use a nonempty string.')
}
export function entries(xs:unknown,at:string):Obj[] {
  if (xs === undefined) return []
  if (!Array.isArray(xs)) fail('array',at,'Provide a list.')
  const seen = new Set<string>()
  for (const [i,x] of xs.entries()) {
    object(x,at+'/'+i)
    const f = at+'/'+i+'/id'
    if (typeof x.id !== 'string' || !idPattern.test(x.id)) fail('id',f,'Choose a lowercase ID of up to 64 characters.')
    if (seen.has(x.id)) fail('duplicate',f,'Use a unique ID within this list.')
    seen.add(x.id)
  }
  return xs
}
export function strings(xs:unknown, at:string, choices?:string[]):string[] {
  if (!Array.isArray(xs) || xs.some(x=>typeof x!=='string'||!x.trim()||(choices&&!choices.includes(x))))
    fail('array',at,'Use an array of supported names.')
  return xs
}

function skill(source:string, path:string) {
  const match = source.replace(/\r\n/g,'\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]+)$/)
  if (!match || !match[2].trim() || !/^name:\s*\S.+$/m.test(match[1]) || !/^description:\s*\S.*$/m.test(match[1]))
    fail('skill',path,'Supply YAML name, description and Markdown instructions.')
}

export function validate(files:Files) {
  const root = 'component.json#'
  const m = json(files,'component.json','component.json')
  fields(m,'$schema schemaVersion version minAidesVersion id name description icon keywords license homepage configuration '+kinds.join(' '),root)
  if (m.schemaVersion !== 1) fail('schemaVersion',root+'/schemaVersion','Use Component Schema v1.')
  if (typeof m.id !== 'string' || !idPattern.test(m.id)) fail('id',root+'/id','Choose a lowercase ID of up to 64 characters.')
  for (const k of ['version','minAidesVersion']) if (typeof m[k] !== 'string' || !semver.test(m[k]) || m[k].includes('_'))
    fail('version',root+'/'+k,'Use a semantic version, for example 1.0.0.')
  str(m.name,root+'/name')
  for (const k of ['$schema','description','icon','license','homepage']) if (k in m) str(m[k],root+'/'+k)
  if ('keywords' in m) strings(m.keywords,root+'/keywords')
  if ('configuration' in m) object(m.configuration,root+'/configuration')

  const allow = new Set(['component.json']), refs = new Set<string>()
  const connectors:Obj[] = [], pages:Obj[] = []
  for (const kind of kinds)
    for (const entry of entries(m[kind],root+'/'+kind)) refs.add(kind.slice(0,-1)+':'+entry.id)
  if (!refs.size) fail('empty',root,'Register at least one entry.')
  for (const kind of kinds) for (const [i,e] of (m[kind]??[]).entries()) {
    const at = root+'/'+kind+'/'+i
    fields(e,'id name entry description icon aliases examples requires optionalRequires',at)
    if (kind !== 'skills' || 'name' in e) str(e.name,at+'/name')
    for (const k of ['description','icon']) if (k in e) str(e[k],at+'/'+k)
    for (const k of ['aliases','examples','requires','optionalRequires']) if (k in e) {
      for (const ref of strings(e[k],at+'/'+k))
        if ((k==='requires'||k==='optionalRequires')&&!refs.has(ref)) fail('dependency',at+'/'+k,'Declare a dependency in the same installation.')
    }
    const path = e.entry, field = at+'/entry'
    if (typeof path!=='string' || !path.startsWith(prefix[kind]+'/') || path.includes('..') ||
        (kind==='skills'?path!=='skills/'+e.id+'/SKILL.md':!path.endsWith('.json'))) fail('path',field,'Use a relative entry under '+prefix[kind]+'/ .')
    if (allow.has(path)) fail('duplicate',field,'Use a distinct entry path.')
    allow.add(path)
    if (kind==='skills') {
      skill(text(files,path,field),path)
      for (const name of files.keys()) if (name.startsWith('skills/'+e.id+'/references/') && name.endsWith('.md')) allow.add(name)
    } else {
      const data = json(files,path,field)
      if (kind==='connectors') {
        fields(data,'configuration connections resources datasets operations events automations',path+'#')
        for (const k of ['connections','resources','datasets','operations','events','automations']) entries(data[k],path+'#/'+k)
        for (const [index,op] of (data.operations??[]).entries()) {
          const f = path+'#/operations/'+index
          fields(op,'id name description examples input output resources connection effects availability execution verification limits',f)
          str(op.name,f+'/name')
          for (const k of ['input','output','execution']) object(op[k],f+'/'+k)
          strings(op.effects,f+'/effects',['read','create','update','delete','execute','outbound'])
          strings(op.availability,f+'/availability',['agent','view','widget','automation','script'])
          if (!['http','files','storage','javascript','cli','mcp','browser'].includes(op.execution.adapter))
            fail('adapter',f+'/execution/adapter','Choose a supported execution adapter.')
          if (op.execution.adapter==='javascript') {
            const script = op.execution.script
            if (typeof script!=='string' || !/^connector\/scripts\/[\w./-]+\.js$/.test(script)) fail('path',f+'/execution/script','Reference a .js source file under connector/scripts.')
            str(text(files,script,f+'/execution/script'),script)
            allow.add(script)
          }
        }
        connectors.push({id:e.id,...data})
      } else {
        fields(data,'title layout dataSources state actions navigation configuration emptyState errorState accessibility size refresh target',path+'#')
        str(data.title,path+'#/title')
        if (!Array.isArray(data.layout)||!data.layout.length) fail('layout',path+'#/layout','Supply an array of native controls.')
        pages.push(path)
      }
    }
  }
  for (const path of files.keys()) if (!allow.has(path) && !/^licenses\/[\w.-]+\.txt$/.test(path) && !/^assets\/[\w.-]+\.png$/.test(path))
    fail('undeclared',path,'Remove this file or declare it as an entry.')
  return {manifest:m,connectors,pages}
}
