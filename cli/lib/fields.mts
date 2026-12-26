import { fail, type Files } from './archive.mts'
export const kinds = ['connectors','skills','views','widgets'] as const
export const prefix = {connectors:'connector',skills:'skills',views:'views',widgets:'widgets'}
export const idPattern = /^[a-z][a-z0-9_-]{0,63}$/
export const semver = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:(?:0|[1-9]\d*|\d*[A-Za-z-][\w-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\w-]*))*))?(?:\+[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)?$/
// The validator checks SemVer syntax first. Build metadata does not lower a
// stable release, but 0.8.1 prereleases precede the first Apple host contract.
export function supportsAppleVersion(minimum:string) {
  return supportsHostPatch(minimum,1)
}
export function supportsHostPatch(minimum:string,requiredPatch:number) {
  const parts=minimum.split(/[+-]/,1)[0].split('.')
  // The macOS package reader parses each core component as a signed Int.
  // Bound by decimal length before converting potentially hostile input.
  const max='9223372036854775807'
  if(parts.some(p=>p.length>max.length || p.length===max.length && p>max)) return false
  const [major,minor,patch]=parts.map(Number)
  return major>0 || minor>8 || minor===8 && (patch>requiredPatch || patch===requiredPatch && !minimum.startsWith('0.8.'+requiredPatch+'-'))
}
export function text(files:Files,path:string,field:string) {
  const file = files.get(path)
  if (!file) fail('missing',field,'Include the referenced file in this package.')
  try { return new TextDecoder('utf-8',{fatal:true}).decode(file) }
  catch { fail('text',path,'Save as UTF-8.') }
}
export type Obj = Record<string,any>
export function object(x:unknown, at:string): asserts x is Obj {
  if (!x || typeof x !== 'object' || Array.isArray(x)) fail('object',at,'Provide a JSON object.')
}
export function json(files: Files,path:string,at:string) {
  const source = text(files,path,at)
  let x
  try { x = JSON.parse(source) }
  catch { fail('json',path,'Use valid JSON.') }
  // Parsed syntax is valid. Track keys before a parser can collapse duplicates.
  const stack:Set<string>[] = []
  const tokens = /"(?:[^"\\]|\\.)*"\s*:?|[\[\]{}]/g
  for (const [s] of source.matchAll(tokens)) {
    if (s==='{'||s==='[') stack.push(new Set())
    else if (s==='}'||s===']') stack.pop()
    else if (s.endsWith(':')) {
      const key = JSON.parse(s.slice(0,-1)).normalize("NFC"), seen = stack.at(-1)!
      if (seen.has(key)) fail('duplicate',path,'Remove duplicate JSON keys.')
      seen.add(key)
    }
    if (stack.length>64) fail('size',path,'Reduce JSON nesting to 64 levels.')
  }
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
