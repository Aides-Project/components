import { test } from 'node:test'
import assert from 'node:assert/strict'
import { folder, pack, sha256 } from '../lib/archive.mts'
import { resolvePin } from '../../registry/generate.mts'

test('Only immutable releases with verified repository, tag, manifest and digests enter the index',async()=>{
  const zip = pack(folder('examples/writing')), digest = sha256(zip)
  const pin = {id:'writing',repositoryID:12,category:'writing',version:'1.0.0',digest}
  const repo = {id:12,owner:{id:368857922,type:'Organization'},private:false,full_name:'Aides-Project/comp-writing'}
  const filename = 'writing-1.0.0.zip'
  const payloads = new Map([[filename,zip],[filename+'.sha256',Buffer.from(digest+'  '+filename+'\n')]])
  const release = {immutable:true,draft:false,prerelease:false,tag_name:'v1.0.0',
    assets:[...payloads].map(([name,b])=>({name,digest:'sha256:'+sha256(b),
      browser_download_url:'https://github.com/'+repo.full_name+'/releases/download/v1.0.0/'+name}))}
  const get = async (url:string)=>payloads.get(url.split('/').at(-1)!)??Buffer.from(JSON.stringify(url.includes('/releases/')?release:repo))
  const load = ()=>resolvePin(pin,get)
  assert.equal((await load()).digest,digest)
  repo.owner.id++
  await assert.rejects(load,/repository/)
  repo.owner.id--
  release.immutable=false
  await assert.rejects(load,/immutable/)
  release.immutable=true
  release.assets[0].digest='sha256:invalid'
  await assert.rejects(load,/digest mismatch/)
})
