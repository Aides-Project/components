// Check a dedicated service connector during authoring. This never executes
// an operation or supplies an account, endpoint override, scope or grant.
import {isDeepStrictEqual as same} from 'node:util'
import {serviceGroupProfile} from '../../cli/lib/ecosystem.mts'
import {idPattern} from '../../registry/verify.mts'
import type {PublicGroupSource,ServiceGroupEntry} from '../typescript/index.d.ts'
import {hostIssue} from './host.mts'

// Null means the host owns a public request without any connection. Bound
// sources declare a placeholder, never the user's actual instance or shop.
const hosts = {
  wikipedia:null,wikidata:null,met:null,anilist:null,
  asana:'app.asana.com',trello:'api.trello.com',jira:'api.atlassian.com',confluence:'api.atlassian.com',
  miro:'api.miro.com',feishu:'open.feishu.cn',lark:'open.larksuite.com',
  discord:'discord.com',telegram:'api.telegram.org',
  blogger:'www.googleapis.com',mastodon:'mastodon.invalid',
  polar:'www.polaraccesslink.com',googlehealth:'health.googleapis.com',
  stripe:'api.stripe.com',shopify:'shopify.invalid',hubspot:'mcp.hubspot.com',xero:'api.xero.com',
  ga4:'analyticsdata.googleapis.com',ga4agent:'analyticsdata.googleapis.com',
  searchconsole:'www.googleapis.com',searchconsoleagent:'www.googleapis.com',sentry:'sentry.io',
  nextcloud:'nextcloud.invalid',caldav:'caldav.invalid',carddav:'carddav.invalid'
} satisfies {[K in ServiceGroupEntry]:K extends PublicGroupSource ? null : string}

type Obj = Record<string,any>
const record=(x:unknown):x is Obj=>!!x && typeof x==='object' && !Array.isArray(x)
const validID=(x:unknown):x is string=>typeof x==='string' && idPattern.test(x)
const entryID=(x:unknown):x is ServiceGroupEntry=>typeof x==='string' && serviceGroupProfile(x) && Object.hasOwn(hosts,x)

const fields=new Set(('id name description aliases keywords examples input output resources connection effects '+
  'availability execution verification limits').split(' '))

function sameNames(value:unknown,names:string[]):boolean {
  return Array.isArray(value) && value.length===names.length && names.every(name=>value.includes(name))
}

function closed(value:unknown,keys:string[]):value is Obj {
  return record(value) && Object.keys(value).length===4 && value.type==='object' &&
    value.additionalProperties===false && sameNames(value.required,keys) && record(value.properties) &&
    sameNames(Object.keys(value.properties),keys)
}

// The only bot Widget reads the host's local counters. Treat even a renamed
// inbox field or an optional extension as a different, unreviewed projection.
function botStatusIssue(op:Obj,entry:string):string|undefined {
  if(op.execution.action!=='read') return 'execution/action'
  if(!same(op.availability,['widget'])) return 'availability'
  if(!same(op.resources,[entry])) return 'resources'
  if(!closed(op.input,['resource']) ||
      !same(op.input.properties.resource,{type:'string',format:'resource',enum:[entry]})) return 'input'
  if(!closed(op.output,['pending','unknown','updated','status','gap'])) return 'output'
  const fields=op.output.properties, status=fields.status
  if(!same(fields.gap,{type:'boolean'}) ||
      !['pending','unknown','updated'].every(k=>same(fields[k],{type:'integer',minimum:0})) ||
      !record(status) || Object.keys(status).length!==2 || status.type!=='string' ||
      !sameNames(status.enum,['connecting','ready','offline','conflict','paused'])) return 'output'
}

function operationIssue(op:Obj,entry:ServiceGroupEntry):string|undefined {
  const extra=Object.keys(op).find(key=>!fields.has(key))
  if(extra!==undefined) return extra || 'field'
  if(typeof op.name!=='string' || !op.name.trim()) return 'name'
  const issue=hostIssue(op)
  if(issue) return issue
  const {capability,profile,action}=op.execution
  const callers:string[]=op.availability
  if(entry==='nextcloud' && capability==='file') {
    if(profile || !['list','read','preview','create'].includes(action)) return 'execution'
    if(callers.length!==1 || callers[0]!=='view') return 'availability'
    return
  }
  if(profile?.id!==entry || !['service','sync'].includes(capability)) return 'execution/profile'
  const anonymous=hosts[entry]===null
  if(anonymous ? 'connection' in op : op.connection!==entry) return 'connection'
  if((entry==='discord'||entry==='telegram') && op.id==='status') return botStatusIssue(op,entry)
  const analytics=['ga4','ga4agent','searchconsole','searchconsoleagent'].includes(entry)
  const health=entry==='googlehealth'||entry==='polar'
  const viewOnly=health||entry==='discord'||entry==='telegram'||entry==='mastodon'
  const nativeOnly=['asana','trello','jira','confluence','miro','lark','feishu','blogger','ga4','searchconsole'].includes(entry)
  if((anonymous||analytics||health) && action!=='read') return 'execution/action'
  if(capability==='sync') {
    if(viewOnly || nativeOnly) return 'execution/capability'
    if(callers.length!==1 || callers[0]!=='automation') return 'availability'
  } else if(viewOnly) {
    if(callers.length!==1 || callers[0]!=='view') return 'availability'
  } else if(entry.endsWith('agent')) {
    if(callers.length!==1 || callers[0]!=='agent') return 'availability'
  } else if(nativeOnly && callers.includes('agent')) return 'availability'
}

// Validate source separation in addition to the generic operation ABI.
// Validate the complete package with the CLI for shapes, assets and links.
export function serviceGroupConnectorIssue(c:unknown,entry:unknown):string|undefined {
  if(!entryID(entry)) return 'entry'
  if(!record(c) || Object.keys(c).some(k=>!['connections','resources','operations'].includes(k))) return 'connector'
  const host=hosts[entry]
  if(host===null) {
    if('connections' in c) return 'connections'
  } else {
    const one=c.connections?.[0]
    if(!Array.isArray(c.connections) || c.connections.length!==1 || !record(one) ||
      Object.keys(one).length!==2 || one.id!==entry) return 'connections'
    if(one.origin!=='https://'+host) return 'connections/0/origin'
  }
  const resources=new Set<string>(), operations=new Set<string>()
  if('resources' in c) {
    if(!Array.isArray(c.resources)) return 'resources'
    for(const r of c.resources) {
      if(!record(r) || Object.keys(r).length!==2 || !validID(r.id) || r.type!=='resource' ||
        resources.has(r.id)) return 'resources'
      resources.add(r.id)
    }
  }
  if(!Array.isArray(c.operations) || !c.operations.length) return 'operations'
  let remote=false
  for(const [i,op] of c.operations.entries()) {
    const at='operations/'+i+'/'
    if(!record(op) || !validID(op.id) || operations.has(op.id)) return at+'id'
    operations.add(op.id)
    const issue=operationIssue(op,entry)
    if(issue) return at+issue
    if(op.resources?.some((id:string)=>!resources.has(id))) return at+'resources'
    if(op.execution.capability!=='file') remote=true
  }
  if(!remote) return 'operations'
}
