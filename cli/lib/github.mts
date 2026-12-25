import {lstatSync,readFileSync} from 'node:fs'
import {githubReadCodes} from '../../sdk/testing/github.mts'
import {fail,type Files} from './archive.mts'
import {fields,json,object,strings,type Obj} from './fields.mts'

const kinds=['Check','Checks','Comment','Comments']
const statuses=['empty','partial','forkEmpty',...githubReadCodes]
export const githubLabels=[
  ...kinds.map(s=>'ui.kind.'+s),
  ...[...statuses,'listPartial'].map(s=>'ui.status.'+s)
]

export function githubInspection(page:Obj) {
  return page.presentationVersion>=3 && page.dataSources?.some((source:Obj)=>source.operation==='open-pulls') &&
    page.actions?.some((action:Obj)=>action.id==='inspect' && action.operation==='inspect' &&
      action.input?.number==='$row.number' && action.input?.sha==='$row.sha' &&
      action.input?.headSource==='$row.headSource')
}

// A synthetic preview only models visibility. Restrict this fixture extension
// to the same page as the native renderer. Existing list fixtures still work.
export function previewGitHub(manifest:Obj,connectors:Obj[],files:Files,path:string,fixture?:string) {
  if(!fixture||fixture==='-'||manifest.id!=='github'||
     !manifest.views?.some((v:Obj)=>v.id==='pulls'&&v.entry===path)) return
  const connector=connectors.find(c=>c.id==='repository')
  if(!connector?.connections?.some((c:Obj)=>c.id==='account'&&c.origin==='https://api.github.com')||
     !githubInspection(json(files,path,path))) return
  const stat=lstatSync(fixture)
  if(!stat.isFile()||stat.size>524288) fail('preview',fixture,'Use a regular fixture up to 512 KiB.')
  const {githubPreview:preview}=json(new Map([[fixture,readFileSync(fixture)]]),fixture,fixture)
  if(preview===undefined) return
  const at=fixture+'#/githubPreview'
  const invalid=(key:string):never=>fail('preview',at+'/inspect/'+key,'Use the bounded GitHub inspection result and known status codes.')
  object(preview,at)
  fields(preview,'operations inspect',at)
  if('operations' in preview)
    strings(preview.operations,at+'/operations',(connector.operations??[]).map((op:Obj)=>op.id))
  const result=preview.inspect
  if(result===undefined) return
  object(result,at+'/inspect')
  fields(result,'items partial checksStatus commentsStatus checksPages commentsPages',at+'/inspect')
  if(!Array.isArray(result.items)||result.items.length>132) invalid('items')
  if(typeof result.partial!=='boolean') invalid('partial')
  for(const branch of ['checks','comments']) {
    const status=result[branch+'Status'],pages=result[branch+'Pages']
    if(status!=='ok'&&(!statuses.includes(status)||branch==='comments'&&['forkEmpty','patChecks'].includes(status)))
      invalid(branch+'Status')
    if(pages!==undefined&&(!Number.isInteger(pages)||pages<0||pages>(branch==='checks'?3:5)))
      invalid(branch+'Pages')
  }
  for(const [i,row] of result.items.entries()) {
    const key='items/'+i
    object(row,at+'/inspect/'+key)
    fields(row,'kind name detail',at+'/inspect/'+key)
    if(!kinds.includes(row.kind)||typeof row.name!=='string'||row.name.length>256||
        typeof row.detail!=='string'||row.detail.length>1600) invalid(key)
    if(row.kind==='Check'||row.kind==='Comment') continue // The text is data even when it equals a code.
    if(row.name!==''||row.detail==='ok'||row.detail!==result[row.kind.toLowerCase()+'Status']) invalid(key)
  }
}
