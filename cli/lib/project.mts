import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fail, folder } from './archive.mts'
import { json as parseJSON, supportsHostPatch } from './fields.mts'
import { widgetSizes } from './presentation.mts'
import { idPattern, prefix, validate, type kinds } from './validator.mts'

function json(value:unknown) {
  return Buffer.from(JSON.stringify(value,null,2)+'\n')
}
function requireID(id:string) {
  if (!idPattern.test(id)||!id) fail('id','id','Specify a lowercase ID using letters, digits, _ or -.')
}

export function init(path:string,id:string,description?:string) {
  requireID(id)
  const files = folder(join(import.meta.dirname,"../../examples/writing"))
  const root = resolve(path)
  if (existsSync(root)) fail('exists',path,'Choose an unused directory.')
  const {manifest} = validate(files)
  manifest.id = id
  manifest.name = id
  if(description) manifest.description = description
  files.set('component.json',json(manifest))
  validate(files)
  mkdirSync(root)
  for (const [name,data] of files) {
    mkdirSync(dirname(join(root,name)),{recursive:true})
    writeFileSync(join(root,name),data,{flag:'wx'})
  }
  return {id,path:root}
}

function sample(kind:string,id:string,chatEntry:boolean) {
  switch (kind) {
    case 'skill': return Buffer.from('---\nname: '+id+'\ndescription: Summarize a supplied text.\n---\n\nAsk for missing text. Produce a concise summary in the original language.\n')
    case 'view':
    case 'widget': {
      const base='@l10n:'+kind+'.'+id+'.'
      return json({presentationVersion:4,title:base+'title',layout:[{type:'text',text:base+'welcome'}],
        ...(kind==='widget' && {
          size:'medium',
          widgetPresentation:{
            version:1,
            variants:{small:{maxRows:1},medium:{maxRows:3},large:{maxRows:6}},
            sample:{rows:[{title:base+'title',value:base+'welcome'}]}
          }
        }),
        ...(chatEntry && {chat:[{mode:'entry'}]})})
    }
    case 'connector': return json({
      resources:[{id:'documents',type:'documents'}],
      operations:[{id:'list',name:'List imported files',input:{type:'object',properties:{}},output:{type:'object'},effects:['read'],availability:['view'],execution:{adapter:'storage',action:'documents'}}]
    })
    default: fail('kind','kind','Choose skill, connector, view or widget.')
  }
}
export function add(path:string,kind:string,id:string,chatEntry=false) {
  requireID(id)
  const files = folder(path)
  const {manifest} = validate(files,'publish')
  if(kind==='connector') {
    // An empty legacy root isn't represented by folder()'s file map.
    if(readdirSync(path).some(name=>name.toLowerCase()==='connector'))
      fail('migration',path,'Move connector/ to connectors/ before adding a connector.')
  }
  if((kind==='connector'||kind==='widget') && !supportsHostPatch(manifest.minAidesVersion,6)) {
    if(manifest.minAidesVersion.split(/[+-]/,1)[0].split('.').some((part:string)=>!Number.isSafeInteger(Number(part))))
      fail('version','component.json#/minAidesVersion','Use a host version within the supported numeric range.')
    manifest.minAidesVersion='0.8.6'
  }
  if(chatEntry && kind!=='view') fail('kind','kind','Create a View for a chat entry.')
  const data = sample(kind,id,chatEntry)
  const group = (kind+'s') as typeof kinds[number]
  const name = kind==='skill'?'skills/'+id+'/SKILL.md':prefix[group]+'/'+id+'.json'
  if (files.has(name)) fail('exists',name,'Keep the existing file or choose another ID.')
  const old = files.get('component.json')!
  const m = manifest[group] ??= []
  m.push({id,name:id,entry:name})
  const english='locales/en.json', source=files.get(english)
  const ui=kind==='view'||kind==='widget'
  if (ui) {
    const [major,minor]=manifest.minAidesVersion.split('.').map(Number)
    if(major===0 && (minor<8 || /^0\.8\.0-/.test(manifest.minAidesVersion))) manifest.minAidesVersion='0.8.0'
    if(chatEntry && !supportsHostPatch(manifest.minAidesVersion,3)) manifest.minAidesVersion='0.8.3'
    const dictionary=source?parseJSON(files,english,english):{}
    const base=kind+'.'+id+'.'
    dictionary[base+'title'] ??= id
    dictionary[base+'welcome'] ??= 'Hello'
    files.set(english,json(dictionary))
  }
  files.set(name,data)
  files.set('component.json',json(manifest))
  validate(files,'publish')
  const dest = join(path,name), index = join(path,'component.json')
  const temp = join(path,'.add-'+randomUUID())
  mkdirSync(dirname(dest),{recursive:true})
  if(ui) {
    const file=join(path,english)
    mkdirSync(dirname(file),{recursive:true})
    if(source && !readFileSync(file).equals(source)) fail('conflict',file,'English messages changed.')
    if(source) {
      writeFileSync(temp,files.get(english)!,{flag:'wx'})
      renameSync(temp,file)
    } else writeFileSync(file,files.get(english)!,{flag:'wx'})
  }
  writeFileSync(dest,data,{flag:'wx'})
  if (!readFileSync(index).equals(old)) fail('conflict',index,'The manifest changed. Reconcile the new entry before retrying.')
  writeFileSync(temp,files.get('component.json')!,{flag:'wx'})
  renameSync(temp,index)
  return {kind,id,entry:name}
}

export function preview(path:string,pages:string[],page?:string,state='normal',fixture?:string,language?:string,size?:string) {
  const target = page??pages[0]
  if (!pages.includes(target)) fail('page','entry','Select a declared view or widget entry.')
  if (!['normal','empty','error','denied'].includes(state)) fail('state','state','Choose normal, empty, error or denied.')
  if (size!==undefined && (!target.startsWith(prefix.widgets+'/') || !widgetSizes.some(s=>s===size)))
    fail('size','size','Select a Widget and choose small, medium or large.')
  const host = process.env.AIDES_DESKTOP
  if (!host || !isAbsolute(host) || !lstatSync(host).isFile()) fail('host','AIDES_DESKTOP','Set AIDES_DESKTOP to the absolute path of an isolated AidesDesktop executable.')
  const args = ['--component-preview',resolve(path,target),'--state',state]
  if (language) args.push('--component-language',Intl.getCanonicalLocales(language)[0])
  if (fixture && fixture!=='-') args.push('--fixture',resolve(fixture))
  if (size) args.push('--widget-size',size)
  const result = spawnSync(host,args,{stdio:'ignore'})
  if (result.status!==0) fail('preview',target,'Aides could not open the requested preview.')
  return {page:target,state,...(size && {size})}
}
