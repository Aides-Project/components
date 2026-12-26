import type { Input, JSONValue } from '../typescript/index.d.ts'

type Handler = (input:Input)=>JSONValue
type MockOptions = {
  reads?:string[], handlers?:Record<string, Handler>, limit?:number, config?:Input,
  resources?:Input, context?:Input, allowed?:(id:string,input:Input)=>boolean
}

// Call from a trusted unit test. This mock does not execute or sandbox package code.
export function mockHost(opts:MockOptions={}) {
  const calls:{id:string,input:Input}[] = []
  const reads = new Set(opts.reads)
  const limit = opts.limit??6
  const handlers = new Map(Object.entries(opts.handlers??{}))
  const log:string[] = []
  function read(id:string,input:Input) {
    const handler = handlers.get(id)
    if (!reads.has(id)||!handler||(opts.allowed&&!opts.allowed(id,structuredClone(input)))) throw new Error('denied')
    if (calls.length>=limit) throw new Error('budget')
    calls.push({id,input:structuredClone(input)})
    return structuredClone(handler(structuredClone(input)))
  }
  function create(collection:string,records:Input[],revision:number) {
    if (!collection||!Number.isSafeInteger(revision)||revision<0||!Array.isArray(records)) throw new Error('input')
    return {collection,records:structuredClone(records),revision}
  }
  const sdk = {
    config:structuredClone(opts.config??{}),resources:structuredClone(opts.resources??{}),
    context:structuredClone({now:'2026-01-01T00:00:00Z',today:'2026-01-01',timeZone:'UTC',locale:'en',offsetMinutes:0,...opts.context}),runtime:{limit},operations:{read},storage:{query:read},
    proposals:{create},log:(s:string)=>{ if(log.length<16) log.push(String(s).slice(0,128)) }
  }
  return {sdk,calls,log}
}

// Isolated fixture store for testing migrations and stale projections.
export function mockDataset(initial:Input[], validate:(row:Input)=>boolean) {
  let records = structuredClone(initial), revision = 0
  function snapshot() { return {records:structuredClone(records),revision} }
  function migrate(expected:number,convert:(rows:Input[])=>Input[]) {
    if (expected!==revision) throw new Error('conflict')
    const next = convert(structuredClone(records))
    const ids = new Set(next.map(row=>row.id))
    if (ids.size!==next.length||records.some(row=>!ids.has(row.id))||!next.every(validate)) throw new Error('invalid')
    if (expected!==revision) throw new Error('conflict')
    records = structuredClone(next)
    ++revision
    return snapshot()
  }
  return {snapshot,migrate}
}

export {mockGitHubInspection} from './github.mts'
export {mockOAuthRead} from './oauth-read.mts'
// Use the CLI's strict bounded parser for trusted build-time checks. Parsing
// a snapshot does not verify its signature, freshness or registration.
export {parseOAuthSnapshot} from '../../cli/lib/oauth.mts'
export {serviceGroupConnectorIssue} from './service-groups.mts'
