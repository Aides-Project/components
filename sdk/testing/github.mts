import type {GitHubInspectionInput,GitHubInspectionReads,GitHubReadCode,SDK} from '../typescript/index.d.ts'

export const githubReadCodes = Object.freeze([
  'denied','limit','unavailable','failed','patChecks','missing','expired'
] as const satisfies readonly GitHubReadCode[])

type Reads = GitHubInspectionReads
type Branch = keyof Reads
type Options = {
  checks?:readonly (Reads['checks']['output']|GitHubReadCode)[]
  comments?:readonly (Reads['comments']['output']|Exclude<GitHubReadCode,'patChecks'>)[]
  pat?:boolean
  active?:()=>boolean
}

// Trusted, synchronous test callbacks only. No component loading, HTTP or real grants.
export function mockGitHubInspection(input:GitHubInspectionInput,options:Options) {
  const parent=structuredClone(input),pat=options.pat===true
  const fixtures=structuredClone({checks:options.checks,comments:options.comments})
  const calls:{id:Branch,input:Reads[Branch]['input']}[]=[]
  let running=false, stopped=false, requests=0
  function abort(reason:string):never {
    stopped=true
    throw new Error(reason)
  }
  function failure(code:GitHubReadCode):never {
    throw Object.defineProperty(new Error(),'code',{value:code,enumerable:true})
  }
  function check() {
    if (!running||stopped||options.active && !options.active()) abort('denied')
  }
  function read<K extends Branch>(id:K,args:Reads[K]['input']):Reads[K]['output'] {
    check()
    if (++requests>8) abort('budget')
    if (id!=='checks'&&id!=='comments') abort('denied')
    args=structuredClone(args)
    const checks=id==='checks'
    if (!args||Object.keys(args).length!==4||args.resource!==parent.resource||
        !(checks?'sha' in args && args.sha===parent.sha:'number' in args && args.number===parent.number)||
        !Number.isInteger(args.page)||args.page<1||args.page>(checks?3:5)||
        !Number.isInteger(args.per_page)||args.per_page<1||args.per_page>(checks?10:20)) abort('input')
    const pages=fixtures[id]
    if (pages) calls.push({id,input:structuredClone(args)})
    const response=pages?pages[args.page-1]:checks&&pat?'patChecks':'denied'
    check()
    if (typeof response==='string') {
      if (!githubReadCodes.some(code=>code===response)||!checks && response==='patChecks') abort('fixture')
      failure(checks&&pat&&response==='denied'?'patChecks':response)
    }
    if (!response||typeof response!=='object'||!(checks?'data' in response:'items' in response)) abort('fixture')
    const rows=checks && 'data' in response?response.data?.check_runs:
      !checks && 'items' in response?response.items:undefined
    if (!Array.isArray(rows)||rows.length>(checks?10:20)||
        !rows.every(row=>row && typeof row==='object' && !Array.isArray(row))) failure('failed')
    return structuredClone(response)
  }
  function run<T>(callback:(input:GitHubInspectionInput,sdk:Pick<SDK<Reads>,'operations'>)=>T) {
    if (running||stopped||!fixtures.checks&&!fixtures.comments) abort('denied')
    if (!parent.resource||typeof parent.resource!=='string'||!Number.isSafeInteger(parent.number)||parent.number<1||
        typeof parent.sha!=='string'||!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(parent.sha)||
        parent.headSource!==undefined&&!['same','fork','unknown'].includes(parent.headSource)||
        Object.keys(parent).some(key=>!['resource','number','sha','headSource'].includes(key))) abort('input')
    running=true
    try {
      check()
      const result=callback(structuredClone(parent),{operations:{read}})
      check() // A callback cannot catch an invalid request or revocation and return a partial result.
      return structuredClone(result)
    } finally {
      stopped=true
    }
  }
  return {run,calls}
}
