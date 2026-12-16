#!/usr/bin/env node
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { archive, fail, folder, pack, sha256, unzip } from './lib/archive.mts'
import { validate } from './lib/validator.mts'

const args = process.argv.slice(2)
const json = args.includes('--json')
const [command,path='component',target] = args.filter(x=>x!=='--json')
function run() {
  if (command==='verify') {
    const b = archive(path)
    if (target && sha256(b) !== readFileSync(target,'utf8').trim().split(/\s+/)[0]) fail('digest',path,'Verify the SHA-256 checksum.')
    const {manifest} = validate(unzip(b))
    return {id:manifest.id,version:manifest.version,sha256:sha256(b)}
  }
  const files = folder(path)
  const {manifest,connectors,pages} = validate(files)
  const {id,version} = manifest
  if (command==='inspect') return {manifest,pages,connectors}
  if (command==='validate') return {id,version,files:[...files.keys()]}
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
      writeFileSync(join(out,filename),b)
      writeFileSync(join(out,filename+'.sha256'),digest+'  '+filename+'\n')
    }
    return {id,version,filename,sha256:digest}
  }
  fail('command','command','Choose validate, inspect, test, package, verify or migrate.')
}
try {
  console.log(JSON.stringify({ok:true,...run()},null,json?0:2))
} catch (err:any) {
  console.error(JSON.stringify({ok:false,code:err.code??'error',field:err.field??path,message:err.message},null,json?0:2))
  process.exitCode=1
}
