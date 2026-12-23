import {isDeepStrictEqual} from 'node:util'
import {idPattern,ownerID,parseRegistryJSON,lifetime} from '../../registry/verify.mts'
import {serviceOrigin,serviceID,projectedField} from '../../sdk/testing/oauth.mts'
import type {OAuthServiceProfile,OAuthServiceSnapshot,OAuthSource} from '../../sdk/typescript/index.d.ts'
import {fail} from './archive.mts'
import type {Obj} from './fields.mts'
import type {validate} from './validator.mts'
export type {OAuthServiceProfile,OAuthServiceSnapshot,OAuthSource}

function check(ok:unknown,field:string):asserts ok {
  if (!ok) fail('oauth',field,'Check the OAuth v1 profile, source and dedicated service reference.')
}
function exact(value:unknown,keys:string,field:string,optional?:string):asserts value is Obj {
  check(value && typeof value==='object' && !Array.isArray(value),field)
  const required=keys.split(' ')
  check(required.every(k=>Object.hasOwn(value,k)) && Object.keys(value).every(k=>required.includes(k)||k===optional),field)
}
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
  exact(p,'id revision status name minimumCapability component repository repositoryID ownerID entry declaration origin clientType clientID issuer authorizationURL tokenURL revocationURL callbackType callbackPath identityPath identityField apiRoot scopes read',at,'nameZh')
  check(serviceID(p.id) && p.entry===p.id && p.declaration===p.id,at+'/id')
  check(integer(p.revision) && integer(p.minimumCapability),at+'/revision')
  check(['active','disabled','withdrawn'].includes(p.status),at+'/status')
  for (const key of ['name','nameZh']) if (key in p) {
    const s=p[key]
    check(typeof s==='string' && s && s.isWellFormed() && Buffer.byteLength(s)<=160 &&
      s.trim()===s && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(s),at+'/'+key)
  }
  check(typeof p.component==='string' && idPattern.test(p.component) &&
    p.repository==='Aides-Project/comp-'+p.component && integer(p.repositoryID) && p.ownerID===ownerID,at+'/repository')
  check(serviceOrigin(p.origin),at+'/origin')
  check(serviceOrigin(p.issuer),at+'/issuer')
  check(p.clientType==='public' && typeof p.clientID==='string' && /^[A-Za-z0-9][A-Za-z0-9._~-]{0,255}$/.test(p.clientID),at+'/clientID')
  check(p.callbackType==='loopback' && p.callbackPath==='/oauth/'+p.id,at+'/callbackPath')
  const endpoints=new Set<string>()
  for (const key of ['authorizationURL','tokenURL','revocationURL']) {
    const url=p[key]
    check(typeof url==='string' && url.startsWith(p.issuer) && path(url.slice(p.issuer.length)),at+'/'+key)
    endpoints.add(url)
  }
  check(path(p.apiRoot),at+'/apiRoot')
  check(projectedField(p.identityField),at+'/identityField')
  exact(p.scopes,'read',at+'/scopes')
  check(typeof p.scopes.read==='string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(p.scopes.read),at+'/scopes/read')
  exact(p.read,'operation method path fields scope callers',at+'/read')
  check(typeof p.read.operation==='string' && idPattern.test(p.read.operation) &&
    p.read.method==='GET' && p.read.scope==='read' && isDeepStrictEqual(p.read.callers,['view']),at+'/read')
  const fields=p.read.fields
  check(Array.isArray(fields) && fields.length && fields.length<=32 && fields.length===new Set(fields).size &&
    fields.every(projectedField),at+'/read/fields')
  for (const route of [p.identityPath,p.read.path]) {
    check(path(route) && route.startsWith(p.apiRoot+'/'),at+'/apiRoot')
    endpoints.add(p.origin+route)
  }
  check(endpoints.size===5,at+'/endpoints')
  return p as OAuthServiceProfile
}

// Structural only. The signed channel must separately check the envelope,
// current time, withdrawal history and revision watermark for this workspace.
export function validateOAuthSnapshot(value:unknown):OAuthServiceSnapshot {
  exact(value,'kind schemaVersion revision issuedAt expiresAt profiles','payload')
  check(value.kind==='aides.oauth' && value.schemaVersion===1 && integer(value.revision),'payload/revision')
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
  return op?.execution.profile.id.slice(6)
}
export function checkOAuthConnector(c:Obj,entry:string,at:string) {
  const id=oauthReference(c)
  if (id===undefined) return
  exact(c,'operations connections resources',at)
  check(entry===id && c.operations.length===1,at+'/operations')
  check(c.connections.length===1,at+'/connections')
  const connection=c.connections[0]
  exact(connection,'id origin',at+'/connections/0')
  check(connection.id===id && serviceOrigin(connection.origin),at+'/connections/0/origin')
  check(isDeepStrictEqual(c.resources,[{id:'service',type:'resource'}]),at+'/resources')
}

type Validated=ReturnType<typeof validate>
export function matchOAuthProfile(p:OAuthServiceProfile,component:Validated,source:OAuthSource) {
  validateOAuthProfile(p)
  check(component.manifest.id===p.component && source?.repository===p.repository &&
    source.repositoryID===p.repositoryID && source.ownerID===p.ownerID,'source')
  const c=component.connectors.find(item=>item.id===p.entry)
  check(c && oauthReference(c)===p.id && c.connections[0].origin===p.origin,'profile/entry')
  const op=c.operations[0], fields=Object.keys(op.output.properties)
  check(op.id===p.read.operation && fields.length===p.read.fields.length &&
    p.read.fields.every(field=>fields.includes(field)),'profile/read')
}
