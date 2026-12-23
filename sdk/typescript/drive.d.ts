// Static descriptors only. These types grant no service or model access.
import type { Operation } from './index.js'

export type DriveProfile = 'googledrive'|'googledriveagent'
export type DriveExport = 'pdf'|'docx'|'xlsx'|'pptx'
type Location = {resource?:string,folder?:string}
type Item = Location & {id:string,version:string}
type Save = Item & {resource:string,name:string,directory:string}
type Selection = {id:string,version:string}
export interface DriveInputs {
  googledrive: {
    list:{resource?:string,limit?:number,offset?:number}
    read:{resource?:string,handle:string}
    browse:Location & {query?:string,offset?:number}
    details:Item
    preview:Item & {page?:number}
    download:Save
    export:Save & {format:DriveExport}
    upload:{resource:string,folder?:string,folderVersion:string,handle:string,name:string,digest:string}
  }
  googledriveagent: {
    find:{query:string,cursor?:string}
    details:Selection
    extract:Selection
  }
}

type Descriptor<P extends DriveProfile,K extends string,A extends 'read'|'create'> =
  Pick<Operation,'name'|'aliases'|'description'|'input'|'output'> & {
    id:K
    connection:P
    effects:[A,'outbound']
    execution:{adapter:'host',version:1,capability:'service',action:A,profile:{id:P}}
  } & (P extends 'googledrive' ? {resources:['folder'],availability:['view']} :
    {resources?:never,availability:['agent']})

type Local<K extends 'list'|'read'> = Pick<Operation,'name'|'aliases'|'description'|'input'|'output'> & {
  id:K
  resources:['folder']
  connection?:never
  availability:['view']
  effects:['read']
  execution:{adapter:'host',version:1,capability:'file',action:K,profile?:never}
}

export type DriveOperation<P extends DriveProfile> = P extends DriveProfile ? {
  [K in keyof DriveInputs[P] & string]:K extends 'list'|'read'?Local<K>:Descriptor<P,K,K extends 'download'|'export'|'upload'?'create':'read'>
}[keyof DriveInputs[P] & string] : never

export type DriveConnector<P extends DriveProfile> = P extends DriveProfile ?
  {operations:DriveOperation<P>[]} & (P extends 'googledrive' ? {
    connections:[{id:P,origin:'https://www.googleapis.com'}]
    resources:[{id:'folder',type:'directory'}]
  } : {
    connections:[{id:P,origin:'https://drivemcp.googleapis.com'}]
    resources?:never
  }) : never
