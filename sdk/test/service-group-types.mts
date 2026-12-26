import type {
  HostExecution, Operation, ServiceGroupRequirements, ServiceGroupProfile, ServiceGroupConnector, ServiceGroupOperation
} from '../typescript/index.js'

const expected:ServiceGroupRequirements={service:1,ecosystemServices:2,serviceGroups:1}
const content={type:'object' as const,additionalProperties:false,properties:{},required:[]}
const search={
  id:'search',name:'Search',input:content,output:content,availability:['view'],effects:['read','outbound'],
  execution:{adapter:'host',version:1,capability:'service',action:'read',profile:{id:'wikipedia'}}
} satisfies ServiceGroupOperation<'wikipedia'>
const publicEntry={operations:[search]} satisfies ServiceGroupConnector
const health={
  ...search,id:'sleep',name:'Sleep',connection:'polar',resources:['metric'],execution:{...search.execution,profile:{id:'polar'}}
} satisfies ServiceGroupOperation<'polar','read'>
const privateEntry={resources:[{id:'metric',type:'resource'}],connections:[{id:'polar',origin:'https://www.polaraccesslink.com'}],
  operations:[health]} satisfies ServiceGroupConnector<'polar'>
const refresh={
  ...search,id:'refresh',connection:'caldav',resources:['calendar'],availability:['automation'],
  execution:{...search.execution,capability:'sync',action:'refresh',profile:{id:'caldav'}}
} satisfies ServiceGroupOperation<'caldav','refresh'>
const message={
  ...search,id:'reply',connection:'telegram',resources:['telegram'],effects:['outbound','create'],
  execution:{...search.execution,profile:{id:'telegram'},action:'send'}
} satisfies ServiceGroupOperation<'telegram','send'>
const operations:Operation[]=[...publicEntry.operations,...privateEntry.operations,refresh,message]

// @ts-expect-error An installation cannot claim the group marker alone.
const partial:ServiceGroupRequirements={service:1,serviceGroups:1}
// @ts-expect-error The marker does not execute.
const invalid:HostExecution={...search.execution,capability:'serviceGroups'}
// @ts-expect-error Only one Agent suffix participates in negotiation.
const repeated:ServiceGroupProfile='ga4agentagent'
// @ts-expect-error The connector ID cannot replace an OAuth action table or vice versa.
const proxy:ServiceGroupProfile='oauth.v2.ga4'
// @ts-expect-error Public reads have no service credential.
const publicAuth:ServiceGroupOperation<'wikipedia'>={...search,connection:'wikipedia'}
// @ts-expect-error An account is bound to its own source.
const other:ServiceGroupOperation<'polar'>={...health,connection:'googlehealth'}
// @ts-expect-error Health results stay on native detail views.
const agent:ServiceGroupOperation<'polar'>={...health,availability:['agent']}
// @ts-expect-error A signed-in connector requires a connection.
const missing:ServiceGroupConnector<'polar'>={operations:[health]}
// @ts-expect-error A Widget cannot send.
const widget:ServiceGroupOperation<'telegram'>={...message,availability:['widget']}
// @ts-expect-error A scheduled operation receives a distinct grant.
const view:ServiceGroupOperation<'caldav','refresh'>={...refresh,availability:['view']}
// @ts-expect-error Account and Agent aliases cannot be mixed.
const wrongCaller:ServiceGroupOperation<'ga4agent'>['availability']=['view']

const counter={type:'integer',minimum:0} as const
const status={
  ...search,id:'status',connection:'telegram',availability:['widget'],resources:['telegram'],
  execution:{...search.execution,profile:{id:'telegram'}},
  input:{type:'object',additionalProperties:false,required:['resource'],
    properties:{resource:{type:'string',format:'resource',enum:['telegram']}}},
  output:{type:'object',additionalProperties:false,required:['pending','unknown','updated','status','gap'],
    properties:{pending:counter,unknown:counter,updated:counter,gap:{type:'boolean'},
      status:{type:'string',enum:['ready','offline','conflict','paused','connecting']}}}
} satisfies ServiceGroupOperation<'telegram','read'>
// @ts-expect-error Inbox contents may never be a Widget projection.
const inbox:ServiceGroupOperation<'telegram','read'>={...status,id:'inbox'}
// @ts-expect-error A status Widget cannot borrow another channel's slot.
const channel:ServiceGroupOperation<'telegram','read'>={...status,resources:['discord']}
// @ts-expect-error Local counters have an exact projection.
const missingCounters:ServiceGroupOperation<'telegram','read'>={...status,output:content}

const weekly={...search,id:'week',connection:'xero',resources:['tenant'],availability:['widget'],
  execution:{...search.execution,profile:{id:'xero'}}} satisfies ServiceGroupOperation<'xero','read'>
const compare={...search,id:'compare',connection:'ga4agent',resources:['property'],availability:['agent'],
  execution:{...search.execution,profile:{id:'ga4agent'}}} satisfies ServiceGroupOperation<'ga4agent','read'>
// @ts-expect-error Business data is read-only.
const invoiceUpdate:ServiceGroupOperation<'xero'>={...weekly,execution:{...weekly.execution,action:'update'},effects:['update','outbound']}
// @ts-expect-error A Widget cannot request individual invoices.
const invoices:ServiceGroupOperation<'xero'>={...weekly,id:'invoices'}
// @ts-expect-error Agent projections are separate operations.
const article:ServiceGroupOperation<'wikipedia'>={...search,id:'article',availability:['agent']}
// @ts-expect-error An agent alias only exposes a separately reviewed comparison.
const agentReport:ServiceGroupOperation<'ga4agent'>={...compare,id:'report'}
// @ts-expect-error A Search Console site cannot satisfy a GA4 property slot.
const wrongSlot:ServiceGroupOperation<'ga4agent'>={...compare,resources:['site']}
// @ts-expect-error An unrelated destination cannot handle Polar credentials.
const wrongOrigin:ServiceGroupConnector<'polar'>={...privateEntry,connections:[{id:'polar',origin:'https://example.org'}]}
