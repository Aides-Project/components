// Wire support covers the entire installation. Only a reviewed host route
// establishes that a particular source, caller or action is available.
import type {Operation, Shape} from './index.js'
import type {EcosystemRequirements} from './oauth.js'

export type ServiceGroupSource =
  | 'wikipedia'|'wikidata'|'met'|'asana'|'trello'|'jira'|'confluence'|'miro'
  | 'feishu'|'lark'|'discord'|'telegram'|'blogger'|'mastodon'|'polar'|'googlehealth'
  | 'stripe'|'shopify'|'hubspot'|'xero'|'ga4'|'searchconsole'|'sentry'|'anilist'
  | 'nextcloud'|'caldav'|'carddav'
export type ServiceGroupProfile = ServiceGroupSource | `${ServiceGroupSource}agent`
export type ServiceGroupRequirements = EcosystemRequirements & {serviceGroups:1}
export type ServiceGroupEntry = ServiceGroupSource | 'ga4agent' | 'searchconsoleagent'
export type PublicGroupSource = 'wikipedia'|'wikidata'|'met'|'anilist'

type Nonempty<T> = [T,...T[]]
type ObjectShape = Shape & {type:'object'}
type Descriptor = Omit<Operation,'connection'|'availability'|'execution'|'verification'|'input'|'output'|'effects'> & {
  input:ObjectShape
  output:ObjectShape
  verification?:never
}
type ReadOnly = PublicGroupSource|'polar'|'googlehealth'|'ga4'|'searchconsole'|'ga4agent'|'searchconsoleagent'
type Action = 'read'|'create'|'send'|'update'|'delete'|'refresh'
type Bot = 'discord'|'telegram'
type ViewOnly = 'polar'|'googlehealth'|Bot|'mastodon'
type NativeOnly = ViewOnly|'asana'|'trello'|'jira'|'confluence'|'miro'|'lark'|'feishu'|'blogger'|'ga4'|'searchconsole'
type AllowedAction<P> = P extends ReadOnly ? 'read' : P extends NativeOnly ? Exclude<Action,'refresh'> : Action
type Caller<P,A> = A extends 'refresh' ? 'automation' :
  P extends 'ga4agent'|'searchconsoleagent' ? 'agent' :
  P extends ViewOnly ? 'view' :
  'view' | (A extends 'read' ? 'widget' : never) | (P extends NativeOnly ? never : 'agent')
type Effect<A> = A extends 'refresh' ? 'read' : A extends 'send' ? 'create' : A

type Closed<F> = {type:'object',properties:F,required:(keyof F & string)[],additionalProperties:false}
type Counter = {type:'integer',minimum:0}
type BotStatus<P> = {
  id:'status'
  availability:['widget']
  resources:[P]
  input:Closed<{resource:{type:'string',format:'resource',enum:[P]}}>
  output:Closed<{
    pending:Counter,unknown:Counter,updated:Counter,gap:{type:'boolean'},
    status:{type:'string',enum:('connecting'|'ready'|'offline'|'conflict'|'paused')[]}
  }>
}
type Surface<P,A> = P extends Bot ? A extends 'read' ?
  BotStatus<P> | {id:'inbox'|'outbox',availability:['view']} : {availability:['view']} :
  {availability:Nonempty<Caller<P,A>>}

export type ServiceGroupOperation<P extends ServiceGroupEntry=ServiceGroupEntry,A extends Action=Action> =
  P extends ServiceGroupEntry ? A extends AllowedAction<P> ? Descriptor & {
    execution:{adapter:'host',version:1,profile:{id:P},capability:A extends 'refresh' ? 'sync' : 'service',action:A}
    effects:[Effect<A>,'outbound']|['outbound',Effect<A>]
  } & Surface<P,A> & (P extends PublicGroupSource ? {connection?:never} : {connection:P}) : never : never

// Nextcloud may accompany remote operations with separately authorized local
// file access. Local file operations have neither a connection nor a profile.
type LocalFile = Descriptor & {
  connection?:never
  availability:['view']
  resources:Nonempty<string>
} & (
  | {execution:{adapter:'host',version:1,capability:'file',action:'list'|'read'|'preview'},effects:['read']}
  | {execution:{adapter:'host',version:1,capability:'file',action:'create'},effects:['create']}
)
export type ServiceGroupConnector<P extends ServiceGroupEntry=ServiceGroupEntry> =
  P extends ServiceGroupEntry ? {
    operations:Nonempty<ServiceGroupOperation<P> | (P extends 'nextcloud' ? LocalFile : never)>
    resources?:{id:string,type:'resource'}[]
  } & (P extends PublicGroupSource ? {connections?:never} :
    {connections:[{id:P,origin:`https://${string}`}]}) : never
