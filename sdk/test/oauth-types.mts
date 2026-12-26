// Compile with tsc --strict --noEmit --module nodenext sdk/test/oauth-types.mts
import type {
  OAuthServiceActionV2, OAuthNativeActionV2, OAuthServiceProfile, OAuthServiceProfileV1,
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
