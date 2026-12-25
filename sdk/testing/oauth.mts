// Shared by the package validator and the mock host. These are upper bounds,
// independent of registration, signature verification and live authorization.
const reservedIDs = new Set('fastmail outlook onedrive googledrive googledriveagent gmail gmailagent vercel cloudflare github githubapp notion imap smtp icloud icloudsmtp webdav rss chatgpt'.split(' '))
const reservedDomains = 'fastmail.com fastmailusercontent.com microsoft.com microsoftonline.com live.com google.com gmail.com googlemail.com googleapis.com vercel.com cloudflare.com github.com notion.com icloud.com me.com openai.com chatgpt.com'.split(' ')
const reservedFields = new Set('accesstoken refreshtoken idtoken token clientsecret password secret authorization apikey cookie constructor prototype'.split(' '))

export function serviceID(value:unknown): value is string {
  return typeof value==='string' && /^[a-z][a-z0-9-]{0,57}$/.test(value) && !reservedIDs.has(value)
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
    !reservedDomains.some(domain=>host===domain||host.endsWith('.'+domain))
}

type Obj = Record<string,any>
const record=(value:unknown):value is Obj=>!!value && typeof value==='object' && !Array.isArray(value)
const closed=(s:Obj)=>Object.keys(s).length===4 && s.type==='object' && s.additionalProperties===false &&
  record(s.properties) && Array.isArray(s.required)

// Called after the generic host checks have established the adapter, effect
// set, caller list, shape types and connection/resource syntax.
export function oauthIssue(op:Obj):string | undefined {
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
  if (!record(c) || Object.keys(c).length!==3 || !serviceID(entry) ||
      !Array.isArray(c.operations) || c.operations.length!==1 ||
      c.operations[0]?.execution?.profile?.id!=='oauth.'+entry) return 'operations'
  if (!Array.isArray(c.connections) || c.connections.length!==1) return 'connections'
  const connection=c.connections[0]
  if (!record(connection) || Object.keys(connection).length!==2 || connection.id!==entry ||
      !serviceOrigin(connection.origin)) return 'connections/0/origin'
  const resource=c.resources?.[0]
  if (!Array.isArray(c.resources) || c.resources.length!==1 || !record(resource) ||
      Object.keys(resource).length!==2 || resource.id!=='service' || resource.type!=='resource') return 'resources'
}
