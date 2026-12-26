// Wire support covers the entire installation. Only a reviewed host route
// establishes that a particular source, caller or action is available.
import type {Operation, Shape} from './index.js'
import type {EcosystemRequirements} from './oauth.js'
import type {ServiceGroupTable} from './service-group-routes.js'

export type ServiceGroupEntry = keyof ServiceGroupTable
export type ServiceGroupSource = Exclude<ServiceGroupEntry,`${string}agent`>
export type ServiceGroupProfile = ServiceGroupSource | `${ServiceGroupSource}agent`
export type ServiceGroupRequirements = EcosystemRequirements & {serviceGroups:1}
export type PublicGroupSource = {
  [P in ServiceGroupEntry]:ServiceGroupTable[P] extends {connections?:never} ? P : never
}[ServiceGroupEntry]

type Nonempty<T> = [T,...T[]]
type ObjectShape = Shape & {type:'object'}
type Descriptor = Omit<Operation,'connection'|'availability'|'execution'|'verification'|'resources'|'input'|'output'|'effects'> & {
  input:ObjectShape
  output:ObjectShape
  verification?:never
}
type Closed<F> = {type:'object',properties:F,required:(keyof F & string)[],additionalProperties:false}
type Counter = {type:'integer',minimum:0}
type BotStatus<P> = {
  input:Closed<{resource:{type:'string',format:'resource',enum:[P]}}>
  output:Closed<{
    pending:Counter,unknown:Counter,updated:Counter,gap:{type:'boolean'},
    status:{type:'string',enum:('connecting'|'ready'|'offline'|'conflict'|'paused')[]}
  }>
}
type Row<P extends ServiceGroupEntry> = ServiceGroupTable[P]['operations']
type Declaration<R> = R extends {id:'status',connection:infer P extends 'discord'|'telegram'} ?
  R & Descriptor & BotStatus<P> : R & Descriptor
type Action = 'read'|'send'|'create'|'update'|'delete'|'refresh'
type Remote<A> = {execution:{adapter:'host',capability:'service'|'sync',action:A}}

export type ServiceGroupOperation<P extends ServiceGroupEntry=ServiceGroupEntry,A extends Action=Action> =
  Declaration<Extract<Row<P>,Remote<A>>>

type BookmarkDataset<P> = {
  id:P
  name?:string
  version:1
  collections:[{id:'bookmarks',schema:ObjectShape,unique:['id']}]
}
export type ServiceGroupConnector<P extends ServiceGroupEntry=ServiceGroupEntry> =
  P extends ServiceGroupEntry ? Omit<ServiceGroupTable[P],'operations'> & {
    operations:Nonempty<Declaration<Row<P>>>
    datasets?:P extends 'met'|'wikipedia'|'wikidata' ? [BookmarkDataset<P>] : never
  } : never
