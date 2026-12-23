import {lstatSync,readFileSync} from 'node:fs'
import {parseRegistryJSON} from '../../registry/verify.mts'
import {archive,fail,folder,unzip} from './archive.mts'
import {validate} from './validator.mts'
import {matchOAuthProfile,oauthReference,parseOAuthSnapshot,type OAuthSource} from './oauth.mts'

function document(path:string) {
  const stat=lstatSync(path)
  if (!stat.isFile() || stat.size>1_048_576) fail('oauth',path,'Choose a regular JSON file up to 1 MiB.')
  return readFileSync(path)
}

export function checkOAuth(args:string[]) {
  if (![1,3].includes(args.length)) fail('command','oauth','Use oauth <payload.json> [<component-or-zip> <source.json>].')
  const [path,target,registration]=args
  const snapshot=parseOAuthSnapshot(document(path))
  const result={check:'structure',revision:snapshot.revision,profiles:snapshot.profiles.length}
  if (args.length===1) return result
  const pkg=validate(lstatSync(target).isDirectory()?folder(target):unzip(archive(target)))
  let source:OAuthSource & {id?:string}
  try { source=parseRegistryJSON(document(registration)) as OAuthSource }
  catch { fail('oauth','source','Supply a separate source record with unique fields.') }
  const id=pkg.manifest.id
  if (!source || typeof source!=='object' || ('id' in source && source.id!==id))
    fail('oauth','source','Choose the matching component registration.')
  const matches:string[]=[]
  for (const connector of pkg.connectors) {
    const ref=oauthReference(connector)
    if (ref===undefined) continue
    const profile=snapshot.profiles.find(item=>item.id===ref)
    if (!profile) fail('oauth','profile/id','Supply a snapshot covering each referenced service.')
    matchOAuthProfile(profile,pkg,source)
    matches.push(ref)
  }
  if (!matches.length) fail('oauth','component','Select a package with at least one OAuth service reference.')
  return {...result,id,matches}
}
