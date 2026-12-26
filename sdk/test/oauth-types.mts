// Compile with tsc --strict --noEmit --module nodenext sdk/test/oauth-types.mts
import type {
  OAuthServiceActionV2, OAuthNativeActionV2, OAuthServiceProfile, OAuthServiceProfileV1, OAuthServiceProfileV2,
  OAuthServiceSnapshotV2, OAuthServiceSnapshot, OAuthServiceOperationV2,
  OAuthServiceConnectorV2, Operation, EcosystemSyncOperation, EcosystemRequirements
} from '../typescript/index.js'

const list = {
  operation:'items',action:'read',method:'GET',path:'/v1/items',parameters:{cursor:'query',limit:'query'},
  result:'items',pagination:{cursor:'cursor',limit:'limit',next:'next',maximum:50},maxBytes:262144,
  fields:['id','title'],scopes:['read'],callers:['view','widget'],uses:['display']
} satisfies OAuthServiceActionV2
const update = {
  operation:'rename',action:'update',method:'PATCH',path:'/v1/items/{id}',parameters:{id:'path',title:'body'},
  result:null,pagination:null,maxBytes:65536,fields:['id'],scopes:['write'],callers:['view'],uses:['display']
} satisfies OAuthServiceActionV2
const refresh = {
  operation:'refresh',action:'refresh',callers:['automation'],scopes:['read'],uses:['storage','automation']
} satisfies OAuthNativeActionV2

export function mixed(snapshot:OAuthServiceSnapshotV2, retained:OAuthServiceProfileV1) {
  const {read,...base}=retained
  const profile:OAuthServiceProfile={...base,id:'new',entry:'new',declaration:'new',minimumCapability:2,
    callbackPath:'/oauth/new',scopes:{read:'items.read',write:'items.write'},
    refreshPolicy:'rotate',actions:[list,update]}
  const profiles:OAuthServiceSnapshot['profiles']=[retained,profile]
  return {...snapshot,profiles} satisfies OAuthServiceSnapshotV2
}

export function declarations(ops:OAuthServiceConnectorV2,sync:EcosystemSyncOperation):Operation[] {
  const required:EcosystemRequirements={service:1,sync:1,ecosystemServices:2}
  return required.sync?[...ops.operations,sync]:ops.operations
}

// @ts-expect-error A standard operation cannot request a sync route.
const invalidAction:OAuthServiceActionV2=refresh
// @ts-expect-error Pagination applies to a collection read.
const invalidPage:OAuthServiceActionV2={...list,result:null}
// @ts-expect-error GET cannot transport a body parameter.
const invalidRead:OAuthServiceActionV2={...list,parameters:{limit:'body'}}
// @ts-expect-error A widget cannot modify data.
const invalidCaller:OAuthServiceOperationV2<'update'>['availability']=['widget']
// @ts-expect-error An execution version cannot be promoted with a protocol marker.
const invalidABI:EcosystemRequirements={service:2,ecosystemServices:2}
// @ts-expect-error An operation table cannot grant an unknown use.
const invalidUse:OAuthNativeActionV2={...refresh,uses:['all']}

// @ts-expect-error A standard HTTP action cannot stand in for a reviewed native action.
const invalidNativeAction:OAuthNativeActionV2=list

// The native Airtable exception must narrow on both the driver and the ID.
export function revocation(profile:OAuthServiceProfileV2, legacy:OAuthServiceProfileV1) {
  if (profile.native && profile.id==='airtable') {
    const manual:null=profile.revocationURL
    const {revocationURL,...missing}=profile
    // @ts-expect-error The signed record must explicitly encode null.
    const absent:OAuthServiceProfileV2=missing
    // @ts-expect-error A settings URL cannot receive credentials.
    const settings:OAuthServiceProfileV2={...profile,revocationURL:'https://example.org/settings'}
    // @ts-expect-error No other native ID inherits manual revocation.
    const other:OAuthServiceProfileV2={...profile,id:'linear'}
    return manual
  }
  const endpoint:string=profile.revocationURL
  if (!profile.native) {
    // @ts-expect-error A standard profile with the same ID must retain an endpoint.
    const standard:OAuthServiceProfileV2={...profile,id:'airtable',revocationURL:null}
  }
  // @ts-expect-error Legacy records never permit null.
  const old:OAuthServiceProfileV1={...legacy,revocationURL:null}
  return endpoint
}

// Narrow a mixed snapshot without assuming that the service ID alone chooses a callback.
export function callback(profile:OAuthServiceProfile) {
  if (profile.callbackType==='appLink') {
    const id:'trakt'=profile.id
    const native:true=profile.native
    const path:'/oauth/trakt'=profile.callbackPath
    const endpoint:string=profile.revocationURL
    // @ts-expect-error The native driver cannot fall back to a local listener.
    const listener:OAuthServiceProfile={...profile,callbackType:'loopback'}
    // @ts-expect-error A signed profile cannot redirect the app link elsewhere.
    const redirect:OAuthServiceProfile={...profile,callbackPath:'/oauth/other'}
    // @ts-expect-error Another native provider cannot borrow the Trakt callback.
    const provider:OAuthServiceProfile={...profile,id:'linear'}
    // @ts-expect-error The Airtable revocation rule cannot transfer to Trakt.
    const manual:OAuthServiceProfile={...profile,revocationURL:null}
    return {id,native,path,endpoint}
  }
  const loopback:'loopback'=profile.callbackType
  if ('read' in profile) {
    // @ts-expect-error Retained v1 records always use loopback, even with the same ID.
    const old:OAuthServiceProfile={...profile,id:'trakt',callbackPath:'/oauth/trakt',callbackType:'appLink'}
  } else if (!profile.native) {
    // @ts-expect-error A standard v2 profile cannot use the native callback.
    const standard:OAuthServiceProfile={...profile,id:'trakt',callbackPath:'/oauth/trakt',callbackType:'appLink'}
  }
  return loopback
}
