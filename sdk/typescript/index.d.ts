export type JSONValue = string | number | boolean | null | JSONValue[] | { [key:string]:JSONValue }
export type Input = Record<string,JSONValue>
export interface Operations { [id:string]: {input:Input, output:JSONValue} }
export interface SDK<T extends Operations = Operations> {
  readonly config: Readonly<Input>
  readonly resources: Readonly<Input>
  readonly context: Readonly<Input>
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
export type Execution =
  | {adapter:'http',method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE',url:string,query?:string[],body?:string[],select?:string,resultKey?:string,ifMatch?:string}
  | {adapter:'files',action:'read',name:string}
  | {adapter:'javascript',script:string,reads?:string[]}
  | {adapter:'storage',action:'documents'}
  | {adapter:'storage',action:'get'|'list'|'commit'|'delete',collection:string}
  | {adapter:'storage',action:'summary',collection:string,field:string}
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
export interface PageControl {
  type:'stack'|'row'|'group'|'text'|'icon'|'image'|'markdown'|'list'|'table'|'stat'|'form'|'input'|
       'toggle'|'picker'|'chart'|'calendar'|'code'|'diff'|'button'|'navigation'|'sheet'|'binding'|'result'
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
}
export interface PageOperation {id:string,operation:string,input?:Input,name?:string}
export type NativePage = PageBody & (
  | {presentationVersion?:never,translations?:never}
  | {presentationVersion:2,translations?:Record<string,string>}
  | {presentationVersion:3,translations?:never}
)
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
  size?:string
  refresh?:number
  target?:string
}
