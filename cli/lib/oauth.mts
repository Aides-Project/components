import {isDeepStrictEqual} from 'node:util'
import {idPattern,ownerID,parseRegistryJSON,lifetime} from '../../registry/verify.mts'
import {serviceOrigin,serviceID,serviceIDV2,serviceOriginV2,nativeOAuthIDs,projectedField,oauthConnectorIssue} from '../../sdk/testing/oauth.mts'
import type {OAuthServiceProfile,OAuthServiceSnapshot,OAuthSource} from '../../sdk/typescript/index.d.ts'
import {check,exact,validateActions,matchActions} from './oauth-actions.mts'
import {fail} from './archive.mts'
import type {Obj} from './fields.mts'
import type {validate} from './validator.mts'
export type {OAuthServiceProfile,OAuthServiceSnapshot,OAuthSource}

function integer(n:unknown) {
  return typeof n==='number' && Number.isSafeInteger(n) && n>0
}
function path(value:unknown):value is string {
  return typeof value==='string' && value.length<=512 && /^(?:\/[A-Za-z0-9_-][A-Za-z0-9._~-]{0,127})+$/.test(value)
}
function timestamp(s:unknown,field:string) {
  check(typeof s==='string' && /^[2-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s),field)
  const time=Date.parse(s)
  check(Number.isFinite(time) && new Date(time).toISOString().replace('.000Z','Z')===s,field)
  return time
}

export function validateOAuthProfile(p:unknown,at='profile'):OAuthServiceProfile {
  const table=p!==null && typeof p==='object' && Object.hasOwn(p,'actions')
  exact(p,'id revision status name minimumCapability component repository repositoryID ownerID entry declaration origin clientType clientID issuer authorizationURL tokenURL revocationURL callbackType callbackPath identityPath identityField apiRoot scopes '+
    (table?'actions refreshPolicy':'read'),at,table?'nameZh native':'nameZh')
  check((table?serviceIDV2:serviceID)(p.id) && p.entry===p.id && p.declaration===p.id,at+'/id')
  check(integer(p.revision) && integer(p.minimumCapability),at+'/revision')
  check(['active','disabled','withdrawn'].includes(p.status),at+'/status')
  for (const key of ['name','nameZh']) if (key in p) {
    const s=p[key]
    check(typeof s==='string' && s && s.isWellFormed() && Buffer.byteLength(s)<=160 &&
      s.trim()===s && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(s),at+'/'+key)
  }
  check(typeof p.component==='string' && idPattern.test(p.component) &&
    p.repository==='Aides-Project/comp-'+p.component && integer(p.repositoryID) && p.ownerID===ownerID,at+'/repository')
  const validOrigin=table?serviceOriginV2:serviceOrigin
  check(validOrigin(p.origin),at+'/origin')
  check(validOrigin(p.issuer),at+'/issuer')
  check(p.clientType==='public' && typeof p.clientID==='string' && /^[A-Za-z0-9][A-Za-z0-9._~-]{0,255}$/.test(p.clientID),at+'/clientID')
  const appLink=table && p.native===true && p.id==='trakt'
  check(p.callbackType===(appLink?'appLink':'loopback'),at+'/callbackType')
  check(p.callbackPath==='/oauth/'+p.id,at+'/callbackPath')
  // Airtable's native client has no token revocation endpoint. A manual
  // settings page must never be treated as a destination for credentials.
  const manual=table && p.native===true && p.id==='airtable'
  const endpoints=new Set<string>()
  for (const key of ['authorizationURL','tokenURL','revocationURL']) {
    const url=p[key]
    if(manual && key==='revocationURL') {
      check(url===null,at+'/'+key)
      continue
    }
    const bases=table && key!=='authorizationURL'?[p.issuer,p.origin]:[p.issuer]
    check(typeof url==='string' && bases.some(base=>url.startsWith(base) && path(url.slice(base.length))),at+'/'+key)
    endpoints.add(url)
  }
  check(path(p.apiRoot),at+'/apiRoot')
  check(projectedField(p.identityField),at+'/identityField')
  const graphql=table && p.native===true && p.id==='linear' && p.apiRoot==='/graphql' && p.identityPath===p.apiRoot
  check(path(p.identityPath) && (graphql || p.identityPath.startsWith(p.apiRoot+'/')),at+'/identityPath')
  endpoints.add(p.origin+p.identityPath)
  check(endpoints.size===(manual?3:4),at+'/endpoints')
  if(table) {
    validateActions(p,endpoints,at)
    return p as OAuthServiceProfile
  }
  exact(p.scopes,'read',at+'/scopes')
  check(typeof p.scopes.read==='string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(p.scopes.read),at+'/scopes/read')
  exact(p.read,'operation method path fields scope callers',at+'/read')
  check(typeof p.read.operation==='string' && idPattern.test(p.read.operation) &&
    p.read.method==='GET' && p.read.scope==='read' && isDeepStrictEqual(p.read.callers,['view']),at+'/read')
  const fields=p.read.fields
  check(Array.isArray(fields) && fields.length && fields.length<=32 && fields.length===new Set(fields).size &&
    fields.every(projectedField),at+'/read/fields')
  check(path(p.read.path) && p.read.path.startsWith(p.apiRoot+'/'),at+'/apiRoot')
  check(!endpoints.has(p.origin+p.read.path),at+'/endpoints')
  return p as OAuthServiceProfile
}

// Structural only. The signed channel must separately check the envelope,
// current time, withdrawal history and revision watermark for this workspace.
export function validateOAuthSnapshot(value:unknown):OAuthServiceSnapshot {
  exact(value,'kind schemaVersion revision issuedAt expiresAt profiles','payload')
  check(value.kind==='aides.oauth' && [1,2].includes(value.schemaVersion) && integer(value.revision),'payload/revision')
  const span=timestamp(value.expiresAt,'payload/expiresAt')-timestamp(value.issuedAt,'payload/issuedAt')
  check(span>0 && span<=lifetime,'payload/expiresAt')
  check(Array.isArray(value.profiles) && value.profiles.length<=256,'payload/profiles')
  const components=new Map<string,number>(), repos=new Map<number,string>()
  let last=''
  for (const [i,item] of value.profiles.entries()) {
    const at='payload/profiles/'+i, p=validateOAuthProfile(item,at)
    check(p.id>last,at+'/id')
    last=p.id
    check((!components.has(p.component)||components.get(p.component)===p.repositoryID) &&
      (!repos.has(p.repositoryID)||repos.get(p.repositoryID)===p.component),at+'/repositoryID')
    components.set(p.component,p.repositoryID)
    repos.set(p.repositoryID,p.component)
  }
  check(value.profiles.some((p:Obj)=>'actions' in p)===(value.schemaVersion===2),'payload/schemaVersion')
  return value as OAuthServiceSnapshot
}

export function parseOAuthSnapshot(bytes:Uint8Array|string):OAuthServiceSnapshot {
  check(Buffer.byteLength(bytes)<=1<<20,'payload')
  let value:unknown
  try { value=parseRegistryJSON(typeof bytes==='string'?Buffer.from(bytes):bytes) }
  catch { fail('oauth','payload','Use bounded UTF-8 JSON with unique keys and safe integer literals.') }
  return validateOAuthSnapshot(value)
}

export function oauthReference(c:Obj):string|undefined {
  const op=c.operations?.find((o:Obj)=>typeof o.execution.profile?.id==='string' && o.execution.profile.id.startsWith('oauth.'))
  const id=op?.execution.profile.id
  if(id!==undefined) return id.slice((id.startsWith('oauth.v2.')?'oauth.v2.':'oauth.').length)
  return c.operations?.map((o:Obj)=>o.execution.profile?.id).find((key:unknown)=>typeof key==='string' && nativeOAuthIDs.has(key))
}
export function checkOAuthConnector(c:Obj,entry:string,at:string) {
  if(!c.operations?.some((op:Obj)=>op.execution.profile?.id?.startsWith('oauth.'))) return
  const issue=oauthConnectorIssue(c,entry)
  if(issue) check(false,at+'/'+issue)
}

type Validated=ReturnType<typeof validate>
export function matchOAuthProfile(p:OAuthServiceProfile,component:Validated,source:OAuthSource) {
  validateOAuthProfile(p)
  check(component.manifest.id===p.component && source?.repository===p.repository &&
    source.repositoryID===p.repositoryID && source.ownerID===p.ownerID,'source')
  const c=component.connectors.find(item=>item.id===p.entry)
  check(c && c.connections?.length===1 && c.connections[0].id===p.id &&
    c.connections[0].origin===p.origin,'profile/entry')
  if('actions' in p) return matchActions(p,c)
  check(c.operations?.length===1 && c.operations[0].execution.profile?.id==='oauth.'+p.id,'profile/entry')
  const op=c.operations[0], fields=Object.keys(op.output.properties)
  check(op.id===p.read.operation && fields.length===p.read.fields.length &&
    p.read.fields.every(field=>fields.includes(field)),'profile/read')
}
