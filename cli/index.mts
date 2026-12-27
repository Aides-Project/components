#!/usr/bin/env node
import { randomUUID } from 'node:crypto'
import { readFileSync, mkdirSync, writeFileSync, lstatSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { archive, fail, folder, pack, sha256, unzip } from './lib/archive.mts'
import { controlRefs, previewControls } from './lib/controls.mts'
import { requirements } from './lib/isolated.mts'
import { previewGitHub } from './lib/github.mts'
import { create } from './lib/create.mts'
import { publication } from './lib/publication-command.mts'
import { checkCases } from './lib/cases.mts'
import { checkOAuth } from './lib/oauth-command.mts'
import { validate } from './lib/validator.mts'
import { init, add, preview } from './lib/project.mts'
import { capabilities } from '../registry/package.mts'
import { declarations } from '../sdk/typescript/generate.mts'

const args = process.argv.slice(2)
const json = args.includes('--json')
const positional = args.filter(x=>x!=='--json')
const [command,path='component',target,extra,fixture] = positional
function run() {
  if (!command || command==='--help') return {usage:[
    'create <new-directory> <id> --template <template-directory> --description <English sentence>',
    'publication check [repository-root] [--version X.Y.Z]', 'publication about OWNER/comp-ID [--apply]',
    'init <new-directory> <id>', 'add <directory> <kind> <id>', 'add <directory> view <id> --chat-entry', 'inspect [directory-or-zip] [new-types.d.ts]',
    'locales [directory]', 'validate [directory]', 'test [directory] [cases.json]', 'preview <directory> [entry] [normal|empty|error|denied] [fixture|-] [language] [--size small|medium|large]',
    'oauth <payload.json> [<component-or-zip> <source.json>]',
    'package [directory] [output-directory]', 'verify <archive> [checksum-file]', 'migrate [directory] [1]'
  ]}
  if (command==='create') return create(positional.slice(1))
  if (command==='publication') return publication(positional.slice(1))
  if (command==='oauth') return checkOAuth(positional.slice(1))
  if (command==='init') return init(path,target)
  if (command==='add') {
    if(positional.length>4 && (positional.length!==5 || fixture!=='--chat-entry' || target!=='view'))
      fail('command','add','Only add <directory> view <id> accepts --chat-entry.')
    return add(path,target,extra,fixture==='--chat-entry')
  }
  if (command==='verify') {
    const b = archive(path)
    if (target && sha256(b) !== readFileSync(target,'utf8').trim().split(/\s+/)[0]) fail('digest',path,'Verify the SHA-256 checksum.')
    const {manifest,locales} = validate(unzip(b))
    return {id:manifest.id,version:manifest.version,sha256:sha256(b),locales}
  }
  const files = command==='inspect' && !lstatSync(path).isDirectory() ? unzip(archive(path)) : folder(path)
  const {manifest,connectors,pages,locales,chatPages,widgetPages} = validate(files,command==='package'?'publish':'read')
  const {id,version} = manifest
  if (command==='locales') return {id,locales:locales??null}
  if (command==='preview') {
    const args=positional.slice(2)
    const index=args.indexOf('--size')
    if(index!==-1 && index!==args.length-2)
      fail('size','size','End the preview command with --size small, medium or large.')
    const size=index===-1?undefined:args.splice(index,2)[1]
    if(args.length>4) fail('command','preview','Run aides-component --help for the preview arguments.')
    const [page=pages[0],state='normal',sample,language]=args
    if(state==='normal') {
      previewControls(controlRefs(manifest,files),page,sample)
      previewGitHub(manifest,connectors,files,page,sample)
    }
    return preview(path,pages,page,state,sample,language,size)
  }
  if (command==='inspect') {
    if (target) writeFileSync(target,declarations(connectors),{flag:'wx'})
    const hostOperations=connectors.flatMap(c=>(c.operations??[]).filter((op:any)=>op.execution.adapter==='host')
      .map((op:any)=>({connector:c.id,operation:op.id,...op.execution})))
    const hostRequirements=requirements(connectors,controlRefs(manifest,files),chatPages,widgetPages)
    return {manifest,pages,...(chatPages.length && {chatPages}),...(widgetPages.length && {widgetPages}),locales,capabilities:capabilities(connectors),...(hostOperations.length && {hostOperations}),
      ...(Object.keys(hostRequirements).length && {hostRequirements})}
  }
  if (command==='validate') return {id,version,locales,files:[...files.keys()]}
  if (command==='migrate') {
    if (target && target!=='1') fail('version','target','No published migration exists for that version.')
    return {schemaVersion:1,changes:[]}
  }
  if (command==='test' || command==='package') {
    const b = pack(files)
    validate(unzip(b))
    const digest = sha256(b), filename = id+'-'+version+'.zip'
    if (command==='package') {
      const out = target || 'dist'
      mkdirSync(out,{recursive:true})
      if (!lstatSync(out).isDirectory()) fail('path',out,'Choose a directory without symlinks.')
      for (const [file,data] of [[filename,b],[filename+'.sha256',digest+'  '+filename+'\n']] as const) {
        const tmp = join(out,'.tmp-'+randomUUID())
        writeFileSync(tmp,data,{flag:'wx'})
        renameSync(tmp,join(out,file))
      }
    }
    const cases = command==='test'&&target?checkCases(target,connectors,controlRefs(manifest,files)):undefined
    return {id,version,filename,sha256:digest,cases,locales}
  }
  fail('command','command','Run aides-component --help for available commands.')
}
try {
  console.log(JSON.stringify({ok:true,...run()},null,json?0:2))
} catch (err:any) {
  console.error(JSON.stringify({ok:false,code:err.code??'error',path,field:err.field??path,message:err.message},null,json?0:2))
  process.exitCode=1
}
