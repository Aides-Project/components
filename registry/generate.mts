import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sha256, unzip } from '../cli/lib/archive.mts'
import { idPattern, validate } from '../cli/lib/validator.mts'

type Pin = {id:string, repositoryID:number, category:string, version:string, digest:string}
const ownerID = 368857922
const allowed = new Set(['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'])
async function download(url:string):Promise<Buffer> {
  const signal = AbortSignal.timeout(30_000)
  for (let i=0;i<4;i++) {
    const target = new URL(url)
    if (target.protocol!=='https:'||!allowed.has(target.hostname)||target.port||target.username||target.password)
      throw new Error('Unexpected download destination')
    const r = await fetch(target,{redirect:'manual',signal})
    if ([301,302,303,307,308].includes(r.status)) {
      const location = r.headers.get('location')
      await r.body?.cancel()
      if (!location) throw new Error('Invalid redirect')
      url = new URL(location,url).href
      continue
    }
    if (r.status!==200||!r.body) throw new Error('Download failed ('+r.status+')')
    const chunks:Uint8Array[] = []
    let total = 0
    for await (const chunk of r.body) {
      if ((total+=chunk.length)>5242880) throw new Error('Oversized release asset')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  throw new Error('Too many redirects')
}

export async function resolvePin(pin:Pin,get=download) {
  const {id,version,digest,category,repositoryID} = pin
  const stable = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/
  if (typeof id!=='string' || !idPattern.test(id) || !stable.test(version) || !/^[0-9a-f]{64}$/.test(digest)
    || !Number.isSafeInteger(repositoryID)||repositoryID<1 || !idPattern.test(category))
    throw new Error('Invalid registry pin')
  const repository = 'Aides-Project/comp-'+id
  const root = 'https://api.github.com/repos/'+repository
  const repo = JSON.parse((await get(root)).toString())
  if (repo.owner?.id!==ownerID || repo.owner.type!=='Organization' || repo.full_name!==repository || repo.private!==false
    || repo.id!==repositoryID) throw new Error('Unverified repository')
  const tag = 'v'+version
  const release = JSON.parse((await get(root+'/releases/tags/'+tag)).toString())
  if (release.draft!==false || release.prerelease!==false || release.immutable!==true || release.tag_name!==tag)
    throw new Error('Require a published immutable release')
  const filename = id+'-'+version+'.zip'
  const prefix = 'https://github.com/'+repository+'/releases/download/'+tag+'/'
  async function asset(name:string) {
    const assets = release.assets.filter((a:any)=>a.name===name)
    if (assets.length!==1 || assets[0].browser_download_url!==prefix+name) throw new Error('Missing or ambiguous asset')
    const b = await get(prefix+name)
    if (assets[0].digest!=='sha256:'+sha256(b)) throw new Error('Asset digest mismatch')
    return b
  }
  const b = await asset(filename)
  const checksum = (await asset(filename+'.sha256')).toString().trim()
  if (sha256(b)!==digest || checksum!==digest+'  '+filename) throw new Error('Pinned digest mismatch')
  const {manifest:m} = validate(unzip(b))
  if (m.id!==id || version!==m.version) throw new Error('Manifest mismatch')
  return {id,name:m.name,description:m.description??'',category,repository,ownerID,repositoryID,
    version,minAidesVersion:m.minAidesVersion,filename,digest}
}

// Replace the last valid snapshot only after every entry has been verified.
if (import.meta.main) {
  const root = import.meta.dirname
  const dir = join(root,'entries')
  const entries = []
  for (const file of readdirSync(dir).sort().filter(f=>f.endsWith('.json'))) {
    const pin = JSON.parse(readFileSync(join(dir,file),'utf8'))
    if (file!==pin.id+'.json') throw new Error('Registry filename mismatch')
    entries.push(await resolvePin(pin))
  }
  const out = join(root,'index-v1.json'), temp = out+'.'+randomUUID()
  writeFileSync(temp,JSON.stringify({schemaVersion:1,entries},null,2)+'\n',{flag:'wx'})
  renameSync(temp,out)
}
