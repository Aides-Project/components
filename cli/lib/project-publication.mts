import { spawnSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fail, folder } from './archive.mts'
import { validate } from './validator.mts'

// Do not follow links into the caller's checkout or a CI runner's filesystem.
export function projectText(root:string, name:string) {
  let path=root
  for(const part of name.split('/')) {
    if(!lstatSync(path).isDirectory()) fail('path',name,'Use a regular project directory without links.')
    path=join(path,part)
  }
  const file=lstatSync(path)
  if(!file.isFile() || file.nlink!==1) fail('path',name,'Use a regular file without links.')
  if(file.size>262144) fail('size',name,'Keep the file within 256 KiB.')
  try { return new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path)) }
  catch { fail('text',name,'Use a readable UTF-8 file.') }
}

export function description(value:unknown) {
  if(typeof value!=='string' || !value.trim() || value.length>350 ||
     /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(value) || !/[a-z]/i.test(value))
    fail('description','description','Supply one short, plain English sentence for the GitHub About description.')
  return value.trim()
}

function repositoryAPI(repository:string, update?:{description:string}) {
  const args=['api','--hostname','github.com','--method',update?'PATCH':'GET','repos/'+repository]
  if(update) args.push('--input','-')
  const response=spawnSync('gh',args,{encoding:'utf8',input:update?JSON.stringify(update):'',timeout:30000})
  if(response.status!==0) fail('github',repository,'Check GitHub CLI access and read back the repository before retrying.')
  try { return JSON.parse(response.stdout) }
  catch { fail('github',repository,'GitHub did not return a repository.') }
}

// Creator-only action. Automated validation never invokes gh or edits About.
export function about(root:string, repository:string, apply:boolean, api=repositoryAPI) {
  const {manifest}=validate(folder(join(root,'component')))
  const [owner,name]=repository.split('/')
  if(!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(owner) || name!=='comp-'+manifest.id || repository!==owner+'/'+name)
    fail('identity','repository','Use OWNER/comp-'+manifest.id+' to match the manifest.')
  const proposed=description(manifest.description)
  function read() {
    const record=api(repository)
    if(record?.full_name!==repository || !Number.isSafeInteger(record.id) || record.id<=0 ||
       record.owner?.login!==owner || !Number.isSafeInteger(record.owner.id) || record.owner.id<=0 ||
       owner.toLowerCase()==='aides-project' && (record.owner.id!==368857922 || record.private!==false) ||
       record.archived!==false || record.fork!==false || record.is_template!==false ||
       record.description!==null && typeof record.description!=='string')
      fail('identity',repository,'Verify the active, original repository and its owner.')
    return {repositoryID:record.id,ownerID:record.owner.id,description:record.description??''}
  }
  const before=read()
  const plan={repository,...before,proposed}
  if(before.description.trim()) return {...plan,status:'preserved'}
  if(!apply) return {...plan,status:'missing',next:'Set the GitHub About description or review the proposal and repeat with --apply.'}
  function reread() {
    const current=read()
    if(current.repositoryID!==before.repositoryID || current.ownerID!==before.ownerID)
      fail('identity',repository,'Repository identity changed. Review the actual repository settings.')
    return current
  }
  const fresh=reread()
  if(fresh.description.trim()) return {...plan,...fresh,status:'preserved'}
  api(repository,{description:proposed})
  const after=reread()
  if(after.description!==proposed) fail('github',repository,'The actual About description differs. Check it before retrying.')
  return {...plan,...after,status:'updated'}
}
