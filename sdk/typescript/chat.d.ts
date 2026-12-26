// A chat declaration selects approved receipt fields. It is never an operation.
export type ChatLayout = 'list'|'table'|'text'|'chart'|'map'
export type ChatPageKind = 'view'|'widget'

// Union of nonempty tuples, including the upper bound. Avoid optional tuple
// elements so a hole (serialized as null) cannot satisfy this contract.
type Bounded<T,N extends number,A extends readonly T[]=readonly [T]> =
  A['length'] extends N ? A : A | Bounded<T,N,readonly [...A,T]>

export interface ChatEntry {
  mode:'entry'
  connector?:never
  operation?:never
  layout?:never
  fields?:never
  action?:never
}

interface ChatSource {
  connector:string
  operation:string
  /** Distinct scalar paths through declared output properties, checked by the CLI. */
  fields:Bounded<string,12>
}
export type ChatSummary<K extends ChatPageKind = 'view'> = ChatSource & {
  mode:'summary'
  layout:Exclude<ChatLayout,'map'>
  /** Existing action ID on this View. The host requires a new user gesture and review. */
  action?:K extends 'view' ? string : never
}
export interface ChatTemporary extends ChatSource {
  mode:'temporary'
  layout:ChatLayout
  action?:never
}

export type ChatResults<K extends ChatPageKind = 'view'> = Bounded<ChatSummary<K>|ChatTemporary,8>
export type ChatPresentation<K extends ChatPageKind = 'view'> = readonly [ChatEntry] | ChatResults<K>
