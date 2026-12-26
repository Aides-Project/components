// Build-time wire types. The host owns the snapshot, credentials and adapter.
import type {OAuthServiceProfileV1,OAuthServiceSnapshotV1,OAuthServiceConnector,Operation,Shape} from './index.js'

export type DataPurpose = 'display'|'localModel'|'cloudModel'|'storage'|'index'|'vector'|'automation'
export type OAuthNativeID = 'todoist'|'linear'|'airtable'|'dropbox'|'zoom'|'trakt'
type Nonempty<T> = [T,...T[]]
type ReadCaller = 'view'|'agent'|'widget'
type WriteCaller = 'view'|'agent'
type Action = 'read'|'create'|'update'|'delete'
type Review = {operation:string,scopes:Nonempty<string>,uses:Nonempty<DataPurpose>}
type Page = {cursor:string,next:string,limit:string,maximum:number}
type Params = Record<string,'path'|'query'>
type Write = {result:null,pagination:null,callers:Nonempty<WriteCaller>}

export type OAuthServiceActionV2 = Review & {
  path:string
  fields:Nonempty<string>
  maxBytes:number
} & (
  | ({action:'read',method:'GET',parameters:Params,callers:Nonempty<ReadCaller>} & (
      {result:null,pagination:null} | {result:string,pagination:Page|null}
    ))
  | (Write & {parameters:Record<string,'path'|'query'|'body'>} & (
      {action:'create',method:'POST'} | {action:'update',method:'PATCH'|'PUT'|'POST'}
    ))
  | (Write & {action:'delete',method:'DELETE',parameters:Params})
)

// A spread of an HTTP action must not satisfy the smaller native shape.
export type OAuthNativeActionV2 = Review & {method?:never} & (
  | {action:'read',callers:Nonempty<ReadCaller>}
  | {action:'create'|'update'|'delete'|'send',callers:Nonempty<WriteCaller>}
  | {action:'refresh',callers:Nonempty<WriteCaller|'automation'>}
)

type Loopback = Pick<OAuthServiceProfileV1,'callbackType'|'callbackPath'>
export type OAuthServiceProfileV2 = Omit<OAuthServiceProfileV1,
  'read'|'minimumCapability'|'scopes'|'revocationURL'|keyof Loopback> & {
  minimumCapability:2
  scopes:Record<string,string>
  refreshPolicy:'rotate'|'retainIfOmitted'
} & (
  | (Loopback & {native?:never,actions:Nonempty<OAuthServiceActionV2>,revocationURL:string})
  | ({native:true,actions:Nonempty<OAuthNativeActionV2>} & (
      | {id:'trakt',callbackType:'appLink',callbackPath:'/oauth/trakt',revocationURL:string}
      | (Loopback & {id:'airtable',revocationURL:null})
      | (Loopback & {id:Exclude<OAuthNativeID,'airtable'|'trakt'>,revocationURL:string})
    ))
)
export type OAuthServiceProfile = OAuthServiceProfileV1 | OAuthServiceProfileV2
// One or more profiles must have actions. Retained v1 records may precede them.
export interface OAuthServiceSnapshotV2 extends Omit<OAuthServiceSnapshotV1,'profiles'|'schemaVersion'> {
  schemaVersion:2
  profiles:OAuthServiceProfile[]
}
export type OAuthServiceSnapshot = OAuthServiceSnapshotV1 | OAuthServiceSnapshotV2

type Scalar = Shape & {type:'string'|'boolean'|'integer'|'number'}
type Closed<T> = {type:'object',additionalProperties:false,properties:Record<string,T>,required:string[]}
type Rows = Shape & {type:'array',items:Closed<Scalar>}
type Effects<A> = [A,'outbound']|['outbound',A]
type Descriptor = Omit<Operation,'execution'|'connection'|'input'|'output'|'resources'|'effects'|'availability'|'verification'>
export type OAuthServiceOperationV2<A extends Action = Action> = A extends Action ? Descriptor & {
  execution:{adapter:'host',version:1,capability:'service',action:A,profile:{id:`oauth.v2.${string}`}}
  connection:string
  resources:['service']
  input:Closed<Scalar>
  output:Closed<Scalar | (A extends 'read' ? Rows : never)>
  effects:Effects<A>
  availability:Nonempty<A extends 'read' ? ReadCaller : WriteCaller>
  verification?:never
} : never
export interface OAuthServiceConnectorV2 extends Omit<OAuthServiceConnector,'operations'> {
  operations:Nonempty<OAuthServiceOperationV2>
}

// The capability marker is negotiated separately. Sync stays on a dedicated
// host route and never accepts a standard OAuth operation as a substitute.
export type EcosystemRequirements = {ecosystemServices:2,serviceGroups?:1} & (
  {service:1,sync?:1} | {sync:1,service?:1}
)
export interface EcosystemSyncOperation extends Operation {
  execution:{adapter:'host',version:1,capability:'sync',action:'refresh',profile:{id:string}}
  connection:string
  effects:Effects<'read'>
  availability:['automation']
  verification?:never
}
