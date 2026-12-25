// Only a compatible host can surface these errors to a GitHub inspect script.
// The generic HTTP status map and grants are independent of this contract.
export type GitHubReadCode = 'denied'|'limit'|'unavailable'|'failed'|'patChecks'|'missing'|'expired'
export interface GitHubReadError extends Error { readonly code: GitHubReadCode }
export type GitHubInspectionInput = {
  resource:string
  number:number
  sha:string
  headSource?:'same'|'fork'|'unknown'
}
export type GitHubCheckStatus = GitHubReadCode|'ok'|'partial'|'empty'|'forkEmpty'
export type GitHubCommentStatus = Exclude<GitHubCheckStatus,'patChecks'|'forkEmpty'>
export type GitHubInspectionResult = {
  checksStatus:GitHubCheckStatus
  commentsStatus:GitHubCommentStatus
  checksPages:number
  commentsPages:number
  partial:boolean
  items:(
    | {kind:'Check'|'Comment',name:string,detail:string}
    | {kind:'Checks',name:'',detail:Exclude<GitHubCheckStatus,'ok'>}
    | {kind:'Comments',name:'',detail:Exclude<GitHubCommentStatus,'ok'>}
  )[]
}
export type GitHubInspectionReads = {
  checks:{
    input:{resource:string,sha:string,page:number,per_page:number}
    output:{data:{total_count:number,check_runs:{id?:number,head_sha?:string,name:string,status?:string,conclusion?:string|null}[]}}
  }
  comments:{
    input:{resource:string,number:number,page:number,per_page:number}
    output:{items:{id?:number,user?:{login:string}|null,body:string}[]}
  }
}
