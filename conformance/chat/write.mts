import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {demo} from './demo.mts'

const dir=process.argv[2]
if(!dir) throw Error('Choose an unused output directory.')
mkdirSync(dir)
for(const [path,data] of Object.entries(demo)) {
  const file=join(dir,path)
  mkdirSync(dirname(file),{recursive:true})
  writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx'})
}
