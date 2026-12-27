import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fail, folder } from './archive.mts'
import { semver } from './fields.mts'
import { validate } from './validator.mts'
import { about, projectText } from './project-publication.mts'
import { parseReadme, parseChangelog } from './publication.mjs'

function translations(names:string[],kind:string) {
  const locales=new Map([['en',kind+'.md']])
  for(const file of names) {
    if(!file.startsWith(kind+'.') || !file.endsWith('.md') || file===kind+'.md') continue
    const locale=file.slice(kind.length+1,-3)
    let canonical
    try { canonical=Intl.getCanonicalLocales(locale)[0] } catch {}
    if(locale!==canonical || locales.has(locale))
      fail('locale',file,'Use '+kind+'.md for English and one canonical BCP 47 suffix per translation.')
    locales.set(locale,file)
  }
  return locales
}

export function checkPublication(root:string, target?:string) {
  const {manifest:{id,version}}=validate(folder(join(root,'component')),'publish')
  if(target!==undefined && (!semver.test(target) || /[+-]/.test(target) || target!==version))
    fail('version','--version','Supply the stable X.Y.Z version from component/component.json without the tag prefix.')
  const names=readdirSync(root).sort()
  const readmes=translations(names,'README')
  const changelogs=translations(names,'CHANGELOG')
  const issues:string[]=[]
  const fallbacks:string[]=[]
  function inspect(file:string,run:(source:string)=>string[]) {
    try {
      for(const issue of run(projectText(root,file))) issues.push(file+': '+issue)
    } catch (error:any) {
      issues.push(file+': '+(error.code==='ENOENT'?'Include this file at the repository root.':error.message))
    }
  }
  for(const [locale,file] of readmes)
    inspect(file,text=>parseReadme(text,{strict:true,locale}).issues)
  let versions:Set<string>|undefined
  for(const [locale,file] of changelogs) {
    inspect(file,text=>{
      const options={strict:true,locale}
      const result=parseChangelog(text,locale==='en'?target:undefined,options)
      if(locale==='en') {
        versions=new Set(result.versions)
        if((target!==undefined || !result.unreleased) && result.versions[0]!==version)
          result.issues.push('Start with ## '+version+(target===undefined?' or keep ## Unreleased during development.':'.'))
      } else {
        if(versions) for(const v of result.versions) {
          if(!versions.has(v)) result.issues.push('No matching English entry for '+v+'.')
        }
        if(target!==undefined) {
          if(result.versions.includes(target)) result.issues.push(...parseChangelog(text,target,options).issues)
          else fallbacks.push(locale)
        }
      }
      return [...new Set(result.issues)]
    })
  }
  if(issues.length) fail('publication','publication',issues.slice(0,25).join('\n'))
  return {id,version,tag:target===undefined?null:'v'+target,readmes:[...readmes.keys()],
    changelogs:[...changelogs.keys()],fallbacks}
}

export function publication(args:string[]) {
  const [action,...options]=args
  if(action==='about' && (options.length===1 || options.length===2 && options[1]==='--apply'))
    return about('.',options[0],options[1]==='--apply')
  if(action==='check') {
    const root=options[0] && !options[0].startsWith('-')?options.shift()!:'.'
    if(!options.length) return checkPublication(root)
    if(options.length===2 && options[0]==='--version') return checkPublication(root,options[1])
  }
  fail('command','publication','Run publication check [repository-root] [--version X.Y.Z] or publication about OWNER/comp-ID [--apply].')
}
