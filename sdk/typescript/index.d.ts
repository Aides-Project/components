export type JSONValue = string | number | boolean | null | JSONValue[] | { [key:string]:JSONValue }
export type Input = Record<string,JSONValue>
export interface Operations { [id:string]: {input:Input, output:JSONValue} }
export interface SDK<T extends Operations = Operations> {
  readonly config: Readonly<Input>
  readonly resources: Readonly<Input>
  readonly context: Readonly<{now:string,timeZone:string,today:string,locale:string,offsetMinutes:number}>
  readonly runtime: Readonly<Input>
  readonly operations:{read<K extends keyof T>(id:K, input:T[K]['input']):T[K]['output']}
  readonly storage:{query<K extends keyof T>(id:K, input:T[K]['input']):T[K]['output']}
  readonly proposals:{create(collection:string, records:Input[], revision:number):{collection:string,records:Input[],revision:number}}
  log(message:string):void
}

export type EntryKind = 'connector' | 'skill' | 'view' | 'widget'
export type Caller = 'agent' | 'view' | 'widget' | 'automation' | 'script'
export type Effect = 'read' | 'create' | 'update' | 'delete' | 'execute' | 'outbound'
export type EntryReference = `${EntryKind}:${string}`
export interface ComponentEntry {
  id:string
  entry:string
  name?:string
  description?:string
  icon?:string
  aliases?:string[]
  examples?:string[]
  requires?:EntryReference[]
  optionalRequires?:EntryReference[]
}
export interface Manifest {
  schemaVersion:1
  id:string
  name:string
  version:string
  minAidesVersion:string
  $schema?:string
  description?:string
  icon?:string
  keywords?:string[]
  license?:string
  homepage?:string
  configuration?:Shape
  connectors?:(ComponentEntry & {name:string})[]
  skills?:ComponentEntry[]
  views?:(ComponentEntry & {name:string})[]
  widgets?:(ComponentEntry & {name:string})[]
}
export interface Shape {
  type:'string'|'number'|'integer'|'boolean'|'null'|'object'|'array'
  title?:string
  description?:string
  default?:JSONValue
  enum?:(number|string|boolean)[]
  additionalProperties?:boolean
  properties?:Record<string,Shape>
  required?:string[]
  items?:Shape
  format?:'date'|'date-time'|'decimal'|'resource'|'dataset'|'account'|'credential'|'uuid'|'attachment'|'reference'
  scale?:number
  minimum?:number
  maximum?:number
  minLength?:number
  maxLength?:number
  minItems?:number
  maxItems?:number
}
import type { AppleRoute } from './apple-routes.js'
export type { AppleRoute }
export type AppleProfile = AppleRoute['profile']
export type AppleResource = {id:'apple',type:'resource'}

// The wire permits any order for effects and any nonempty subset of callers.
type Order<T extends string, K extends string = T> = [T] extends [never] ? [] :
  K extends T ? [K,...Order<Exclude<T,K>>] : never
type Selection<T extends string,K extends string = T> =
  K extends T ? [K] | [K,...Selection<Exclude<T,K>>] : never
type AppleDescriptor<R extends AppleRoute> = R extends AppleRoute ? (
  Pick<Operation,'name'|'description'|'aliases'|'keywords'|'examples'|'limits'> & {
    id:R['operation']
    input:Shape & {type:'object',additionalProperties:false} & (R['profile'] extends 'apple.weather'
      ? {properties?:Record<string,never>,required?:[],default?:Record<string,never>,enum?:never}
      : unknown)
    output:Shape & {type:'object'}
    connection?:never
    verification?:never
    resources:['apple']
    effects:Order<R['effects'][number]>
    availability:Selection<R['callers'][number]>
    execution:{adapter:'host',version:1,capability:'apple',profile:{id:R['profile']},action:R['action']}
  }
) : never
type AppleByProfile = {[P in AppleProfile]: AppleDescriptor<Extract<AppleRoute,{profile:P}>>}
export type AppleOperation<P extends AppleProfile = AppleProfile> = AppleByProfile[P]
export type AppleExecution = AppleOperation['execution']
type WithoutRoute<T> = T extends unknown ? Omit<T,'resources'|'effects'|'execution'> : never
type DeclarationsByProfile = {[P in AppleProfile]: WithoutRoute<AppleByProfile[P]>}
export type AppleDeclaration<P extends AppleProfile> = DeclarationsByProfile[P]

export type HostExecution = AppleExecution | {adapter:'host',version:1,profile?:{id:string}} & (
  | {capability:'file',action:'list'|'read'|'preview'|'create'|'update'|'move'|'delete'}
  | {capability:'format',action:'inspect'|'render'|'transform'}
  | {capability:'account',action:'status'}
  | {capability:'content',action:'render'}
  | {capability:'sync',action:'refresh'}
  | {capability:'service',action:'read'|'create'|'send'|'update'|'delete'}
  | {capability:'system',action:'sample'|'ocr'}
  | {capability:'command',action:'read'}
  | {capability:'command',profile:{id:'git'},action:'summary'|'status'|'history'|'branches'|'diff'|'stage'|'commit'}
  | {capability:'model',action:'generate'}
)
export type Execution =
  | HostExecution
  | {adapter:'http',method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE',url:string,query?:string[],body?:string[],select?:string,resultKey?:string,ifMatch?:string,
     resourceFields?:string[],pagination?:string[],bind?:string[],fixed?:Record<string,string>,
     map?:Record<string,string>,errors?:Record<string,'denied'|'limit'|'conflict'|'failed'|'unavailable'>,refresh?:true,retries?:0|1|2}
  | {adapter:'files',action:'read',name:string}
  | {adapter:'javascript',script:string,reads?:string[],proposes?:string}
  | {adapter:'storage',slot?:string,action:'documents'}
  | {adapter:'storage',slot?:string,action:'get'|'list'|'commit'|'delete',collection:string}
  | {adapter:'storage',slot?:string,action:'summary',collection:string,field:string}
  | {adapter:'cli',program:string,arguments:string[]}
  | ({adapter:'mcp',tool:string,schemaDigest:string,arguments?:string[]} & ({url:string}|{program:string}))
  | {adapter:'browser',action:'navigate'|'submit',url:string,body?:string[]}
export interface Operation {
  id:string
  name:string
  input:Shape
  output:Shape
  effects:Effect[]
  availability:Caller[]
  aliases?:string[]
  keywords?:string[]
  execution:Execution
  examples?:string[]
  description?:string
  resources?:string[]
  connection?:string
  verification?:Input
  limits?:Input
}

export interface PageColumn {
  label:string
  format?:'text'|'decimal'|'currency'|'percent'|'date'|'dateTime'|'path'|'lines'
  scale?:number
  signed?:boolean
  currency?:string
  timeZone?:'local'|'UTC'
  unit?:string
  unitOne?:string
  detail?:boolean
}
export type MessageReference = `@l10n:${string}`
export type Cardinal = 'zero'|'one'|'two'|'few'|'many'|'other'
export type ComponentDictionary = Record<string,string | ({other:string} & Partial<Record<Cardinal,string>>)>
import type {MapControl,SliderControl,PlotControl,FormulaControl} from './controls.js'
export type * from './controls.js'
type NativeControl = MapControl|SliderControl|PlotControl|FormulaControl
type ControlProperties<T> = T & Partial<Record<Exclude<keyof StandardControl|'range',keyof T>,never>>
type ClosedControl<T> = T extends NativeControl ? ControlProperties<T> : never
export type PageControl = StandardControl|ClosedControl<NativeControl>
export interface StandardControl {
  range?:never
  type:'stack'|'row'|'group'|'text'|'icon'|'image'|'markdown'|'list'|'table'|'stat'|'form'|'input'|
       'toggle'|'picker'|'chart'|'calendar'|'code'|'diff'|'button'|'navigation'|'sheet'|'binding'|'result'|
       'date'|'time'|'dateRange'|'number'|'decimal'|'multiline'|'search'|'file'|'multiselect'|'segmented'|'badge'|'tag'|'progress'
  id?:string
  title?:string
  text?:string
  source?:string
  fields?:string[]
  children?:PageControl[]
  action?:string
  options?:string[]
  optionLabels?:string[]
  arguments?:Record<string,`$state.${string}`|`$row.${string}`>
  asset?:string
  target?:string
  visibleWhen?:string
  accessibility?:string
  columns?:Record<string,PageColumn>
  createAction?:string
  itemsKey?:string
  highlight?:string
  documents?:boolean
  initialField?:string
  required?:boolean
  integer?:boolean
  scale?:number
  reference?:string[]
}
export interface PageOperation {id:string,operation:string,input?:Input,name?:string}
import type {ChatEntry,ChatPageKind,ChatPresentation,ChatResults} from './chat.js'
export type * from './chat.js'
type PageChat<K extends ChatPageKind> = K extends 'widget'
  ? {chat:readonly [ChatEntry],target:string} | {chat?:ChatResults<'widget'>}
  : {chat?:ChatPresentation<'view'>}
export type WidgetSize = 'small'|'medium'|'large'
export interface WidgetSampleRow {
  title:MessageReference
  value:MessageReference
  detail?:MessageReference
}
export interface WidgetPresentation {
  version:1
  variants:{
    small:{maxRows:1}
    medium:{maxRows:1|2|3}
    large:{maxRows:1|2|3|4|5|6}
  }
  sample:{rows:readonly WidgetSampleRow[] & {readonly length:1|2|3|4|5|6}}
}
type LocalizedPage<K extends ChatPageKind> = {presentationVersion:3|4,translations?:never} & PageChat<K>
/** New Widget sources require a default size and localized static preview (Aides 0.8.6+). */
export type NewWidgetPage = PageBody & LocalizedPage<'widget'> & {size:WidgetSize,widgetPresentation:WidgetPresentation}
/** Also accepts legacy pages when reading previously published packages. */
export type NativePage<K extends ChatPageKind = ChatPageKind> =
  | (PageBody & {widgetPresentation?:never} & (
      | {presentationVersion?:never,translations?:never,chat?:never}
      | {presentationVersion:2,translations?:Record<string,string>,chat?:never}
      | LocalizedPage<K>
    ))
  | (K extends 'widget' ? NewWidgetPage : never)
export interface PageBody {
  title:string
  layout:PageControl[]
  dataSources?:PageOperation[]
  actions?:PageOperation[]
  configuration?:Shape
  state?:Input
  navigation?:JSONValue
  emptyState?:string
  errorState?:string
  accessibility?:string
  size?:WidgetSize
  refresh?:number
  target?:string
}

export type Proposal = {proposal:{operation:string,input:Input}}
export interface RecordNotice {
  id:string; slot:string; collection:string; dateField:string; timeField?:string; zoneField?:string
  titleField:string; when?:Input
}
export interface DatasetQuery {
  filter?:Input
  where?:{field:string,op:'eq'|'ne'|'lt'|'lte'|'gt'|'gte'|'contains',value:JSONValue}[]
  ids?:string[]; fields?:string[]; sort?:string; descending?:boolean
  offset?:number; limit?:number; revision?:number; groupBy?:string
}

export interface CivilTime { collection:string; date:string; time:string; timeZone:string }
export interface DatasetChange {
  collection:string
  rename?:Record<string,string>
  add?:string[]
  /** Aides 0.8.1+. Remove these required flags without changing any stored values. */
  optional?:[string,...string[]]
}
export interface DatasetMigration { from:number; changes:[DatasetChange,...DatasetChange[]] }
export interface Dataset {
  id:string
  name?:string
  version:number
  collections:{id:string; schema:Shape; unique?:string[]; references?:Record<string,string>}[]
  civilTimes?:CivilTime[]
  migration?:DatasetMigration
}

// Build-time descriptors only. The host resolves a signed profile independently
// and never exposes OAuth credentials through the component SDK.
export interface OAuthSource {
  repository:string
  repositoryID:number
  ownerID:number
}
export interface OAuthServiceProfileV1 extends OAuthSource {
  id:string
  revision:number
  status:'active'|'disabled'|'withdrawn'
  name:string
  nameZh?:string
  minimumCapability:number
  component:string
  entry:string
  declaration:string
  origin:string
  clientType:'public'
  clientID:string
  issuer:string
  authorizationURL:string
  tokenURL:string
  revocationURL:string
  callbackType:'loopback'
  callbackPath:string
  identityPath:string
  identityField:string
  apiRoot:string
  scopes:{read:string}
  read:{
    operation:string
    method:'GET'
    path:string
    fields:string[]
    scope:'read'
    callers:['view']
  }
}
export interface OAuthServiceSnapshotV1 {
  kind:'aides.oauth'
  schemaVersion:1
  revision:number
  issuedAt:string
  expiresAt:string
  profiles:OAuthServiceProfileV1[]
}
export type * from './oauth.js'
export interface OAuthServiceOperation extends Operation {
  execution:{adapter:'host',version:1,capability:'service',action:'read',profile:{id:`oauth.${string}`}}
  connection:string
  resources:['service']
  effects:['read','outbound']|['outbound','read']
  availability:['view']
  input:{type:'object',properties:Record<string,never>,required:[],additionalProperties:false}
  output:{type:'object',properties:Record<string,{type:'string'|'boolean'|'integer'|'number'}>,required:string[],additionalProperties:false}
  verification?:never
}
export interface OAuthServiceConnector {
  connections:[{id:string,origin:string}]
  resources:[{id:'service',type:'resource'}]
  operations:[OAuthServiceOperation]
}

export type {DriveConnector,DriveOperation,DriveInputs,DriveProfile,DriveExport} from './drive.js'
export type * from './github.js'
export type {
  ServiceGroupSource,ServiceGroupProfile,ServiceGroupEntry,PublicGroupSource,
  ServiceGroupRequirements,ServiceGroupConnector,ServiceGroupOperation
} from './service-groups.js'
