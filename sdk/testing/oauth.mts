// Shared by the package validator and the mock host. These are upper bounds,
// independent of registration, signature verification and live authorization.
import {serviceGroupProfile} from '../../cli/lib/ecosystem.mts'

// A dedicated OAuth product keeps its identity even in a build without its
// registration. Group profiles and their Agent aliases share the CLI list.
const reservedIDs = new Set(('fastmail outlook onedrive googledrive googledriveagent gmail gmailagent vercel '+
  'cloudflare github githubapp notion imap smtp icloud icloudsmtp webdav rss chatgpt '+
  'googlecalendar googlecalendaragent googletasks googletasksagent googledocs googledocsagent '+
  'googlesheets googlesheetsagent googleslides googleslidesagent youtube googlebookslibrary '+
  'outlookcalendar mstodo onenote').split(' '))
const reservedHosts = new Set(('app.asana.com api.atlassian.com api.miro.com open.feishu.cn open.larksuite.com '+
  'www.polaraccesslink.com api.xero.com identity.xero.com login.xero.com mcp.hubspot.com '+
  'api.trello.com api.stripe.com sentry.io discord.com api.telegram.org').split(' '))
const reservedDomains = 'fastmail.com fastmailusercontent.com microsoft.com microsoftonline.com live.com google.com gmail.com googlemail.com googleapis.com vercel.com cloudflare.com github.com notion.com icloud.com me.com openai.com chatgpt.com wordpress.com myshopify.com'.split(' ')
const reservedFields = new Set('accesstoken refreshtoken idtoken token clientsecret password secret authorization apikey cookie constructor prototype'.split(' '))

export function serviceID(value:unknown): value is string {
  return typeof value==='string' && /^[a-z][a-z0-9-]{0,57}$/.test(value) && !reservedIDs.has(value) && !serviceGroupProfile(value)
}
export function projectedField(value:unknown): value is string {
  return typeof value==='string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value) &&
    !reservedFields.has(value.toLowerCase().replaceAll('_',''))
}
export function serviceOrigin(value:unknown): value is string {
  if (typeof value!=='string' || !value.startsWith('https://') || value.length>261) return false
  const host=value.slice(8)
  const labels=host.split('.'), tld=labels.pop()!
  return labels.length>0 && /^[a-z]{2,63}$/.test(tld) &&
    !['local','localhost','internal','lan','home','invalid','onion'].includes(tld) &&
    labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) &&
    !reservedHosts.has(host) && !reservedDomains.some(domain=>host===domain||host.endsWith('.'+domain))
}

// Keep these exact assignments aligned with the host's ComponentServiceSource.
// The v2-specific list is separate from provider domains reserved across both versions.
const dedicatedIDs = new Set(('homeassistant homehistory paperless immich wordpress zotero readwise reader raindrop openalex '+
  'pubmed usda aeroapi tmdb toggl googlebooks youtubepublic').split(' '))
const dedicatedHosts = new Set(('api.zotero.org readwise.io api.raindrop.io api.openalex.org eutils.ncbi.nlm.nih.gov '+
  'api.nal.usda.gov aeroapi.flightaware.com api.themoviedb.org api.track.toggl.com '+
  'books.googleapis.com youtube.googleapis.com').split(' '))
const reservedParameters = new Set(('resource url uri host endpoint origin path method headers clientid '+
  'redirecturi scope scopes callback granttype bearer').split(' '))
export const nativeOAuthIDs:ReadonlySet<string> = new Set(['todoist','linear','airtable','dropbox','zoom','trakt'])

export function serviceIDV2(value:unknown):value is string {
  return serviceID(value) && value.length<=55 && !dedicatedIDs.has(value)
}
export function serviceOriginV2(value:unknown):value is string {
  return serviceOrigin(value) && !dedicatedHosts.has(value.slice(8))
}
export function validParameter(value:unknown):value is string {
  return projectedField(value) && !reservedParameters.has(value.toLowerCase().replaceAll('_',''))
}

type Obj = Record<string,any>
const record=(value:unknown):value is Obj=>!!value && typeof value==='object' && !Array.isArray(value)
const closed=(s:Obj)=>record(s) && Object.keys(s).length===4 && s.type==='object' && s.additionalProperties===false &&
  record(s.properties) && Array.isArray(s.required)

const operationID=(id:unknown):id is string=>typeof id==='string' && /^[a-z][a-z0-9_-]{0,63}$/.test(id)

// The general schema validator checks scalar constraints. Only one array
// of flat rows may occur, and only at the top level of a result.
function tableShape(schema:Obj,role:'input'|'output'|'row'):boolean {
  if (!closed(schema)) return false
  const fields=Object.keys(schema.properties)
  if (fields.length>32 || (!fields.length && role!=='input') ||
      schema.required.length!==new Set(schema.required).size ||
      !schema.required.every((key:unknown)=>typeof key==='string' && fields.includes(key))) return false
  let collection=false
  for (const name of fields) {
    if (!(role==='input' ? validParameter(name) : projectedField(name))) return false
    const spec=schema.properties[name]
    if (!record(spec)) return false
    if (spec.type==='array' && role==='output' && !collection) {
      if (!tableShape(spec.items,'row')) return false
      collection=true
    } else if (!['string','number','integer','boolean'].includes(spec.type)) return false
  }
  return true
}

function tableIssue(op:Obj):string|undefined {
  const e=op.execution, id=e.profile.id.slice('oauth.v2.'.length)
  if (!serviceIDV2(id) || e.capability!=='service' ||
      !['read','create','update','delete'].includes(e.action)) return 'execution/profile'
  if (!operationID(op.id)) return 'id'
  if (op.connection!==id) return 'connection'
  if (op.resources?.length!==1 || op.resources[0]!=='service') return 'resources'
  if (!op.availability.every((caller:string)=>caller==='view' || caller==='agent' ||
      (caller==='widget' && e.action==='read'))) return 'availability'
  if (!tableShape(op.input,'input')) return 'input'
  if (!tableShape(op.output,'output')) return 'output'
}

// Called after the generic host checks have established the adapter, effect
// set, caller list, shape types and connection/resource syntax.
export function oauthIssue(op:Obj):string | undefined {
  if (op.execution.profile.id.startsWith('oauth.v2.')) return tableIssue(op)
  const e=op.execution, id=e.profile.id.slice(6)
  if (!serviceID(id) || e.capability!=='service' || e.action!=='read') return 'execution/profile'
  if (op.connection!==id) return 'connection'
  if (op.resources?.length!==1 || op.resources[0]!=='service') return 'resources'
  if (op.availability.length!==1 || op.availability[0]!=='view') return 'availability'
  if (!closed(op.input) || Object.keys(op.input.properties).length || op.input.required.length) return 'input'
  if (!closed(op.output)) return 'output'
  const {properties,required}=op.output, fields=Object.keys(properties)
  if (!fields.length || fields.length>32 || required.length!==fields.length ||
      !fields.every(k=>projectedField(k) && required.includes(k) && record(properties[k]) &&
        Object.keys(properties[k]).length===1 && ['string','boolean','integer','number'].includes(properties[k].type)))
    return 'output'
}

// Both the CLI and the offline fixture require one dedicated connector.
// Validate the operation separately with hostIssue before accepting it.
export function oauthConnectorIssue(c:Obj,entry:string):string|undefined {
  if (!record(c) || Object.keys(c).length!==3 || !Array.isArray(c.operations) ||
      !c.operations.length || c.operations.length>32) return 'operations'
  const profile=c.operations[0]?.execution?.profile?.id
  const table=profile==='oauth.v2.'+entry
  if (table ? !serviceIDV2(entry) : !serviceID(entry) || c.operations.length!==1 || profile!=='oauth.'+entry)
    return 'operations'
  const ids=new Set<string>()
  for (const op of c.operations) {
    if (!operationID(op?.id) || ids.has(op.id) || op.connection!==entry ||
        op.execution?.profile?.id!==profile) return 'operations'
    ids.add(op.id)
  }
  if (!Array.isArray(c.connections) || c.connections.length!==1) return 'connections'
  const connection=c.connections[0]
  if (!record(connection) || Object.keys(connection).length!==2 || connection.id!==entry ||
      !(table ? serviceOriginV2(connection.origin) : serviceOrigin(connection.origin))) return 'connections/0/origin'
  const resource=c.resources?.[0]
  if (!Array.isArray(c.resources) || c.resources.length!==1 || !record(resource) ||
      Object.keys(resource).length!==2 || resource.id!=='service' || resource.type!=='resource') return 'resources'
}
