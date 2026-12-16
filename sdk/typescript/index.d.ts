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
