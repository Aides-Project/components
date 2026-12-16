// Generate immutable test inputs for other implementations. Never extract the invalid ZIPs.
import { mkdirSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { folder, pack, sha256 } from '../cli/lib/archive.mts'
import negatives from './invalid/manifest.json' with {type:'json'}
import positives from './valid/hashes.json' with {type:'json'}
import prototype from './compatibility/prototype.json' with {type:'json'}

const root = process.argv[2] || 'dist/conformance'
mkdirSync(root,{recursive:true})
const vectors = []
function emit(name:string,b:Buffer,code?:string,field?:string) {
  const filename = name+'.zip'
  writeFileSync(join(root,filename),b)
  vectors.push({filename,digest:sha256(b),ok:!code,code,field})
}

for (const [name,digest] of Object.entries(positives)) {
  const zip = pack(folder(join(import.meta.dirname,'../examples',name)))
  if (sha256(zip)!==digest) throw new Error('Example digest changed')
  emit(name,zip)
}
const files = folder(join(import.meta.dirname,'../examples/writing'))
const base = JSON.parse(files.get('component.json')!.toString())
for (const [i,{set,code,field}] of negatives.entries()) {
  const copy = new Map(files)
  copy.set('component.json',Buffer.from(JSON.stringify({...base,...set})))
  emit('invalid-'+i,pack(copy),code,field)
}
files.set('component.json',Buffer.from(JSON.stringify(prototype)))
emit('prototype',pack(files),'version','component.json#/minAidesVersion')
writeFileSync(join(root,'vectors.json'),JSON.stringify(vectors,null,2)+'\n')
