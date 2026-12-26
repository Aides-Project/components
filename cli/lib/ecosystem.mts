// Wire support applies to the whole installation, including agents and sync.
// It is independent of execution.version and grants no access to a service.
const profiles=new Set([
  'homeassistant','homehistory','zotero','openalex','crossref','pubmed','readwise','reader','raindrop',
  'todoist','linear','airtable','dropbox','canva','wordpress','youtube','youtubepublic',
  'trakt','tmdb','usda','aeroapi','gtfs','worldbank','sec','paperless','zoom','googlebooks','googlebookslibrary',
  'openlibrary','googlecalendar','outlookcalendar','googletasks','mstodo','onenote',
  'googledocs','googlesheets','googleslides','immich','toggl'
])

// Keep these exact IDs in sync with HostCapability.groupProfiles. A suffix
// marks a separate protocol participant, never an automatic account grant.
const groupProfiles=new Set([
  'wikipedia','wikidata','met','asana','trello','jira','confluence','miro',
  'feishu','lark','discord','telegram','blogger','mastodon','polar','googlehealth',
  'stripe','shopify','hubspot','xero','ga4','searchconsole','sentry','anilist',
  'nextcloud','caldav','carddav'
])

function includesProfile(ids:Set<string>,id:string):boolean {
  return ids.has(id) || (id.endsWith('agent') && ids.has(id.slice(0,-5)))
}

export function serviceGroupProfile(id:unknown):boolean {
  return typeof id==='string' && includesProfile(groupProfiles,id)
}

export function ecosystemProfile(id:unknown):boolean {
  return typeof id==='string' && (id.startsWith('oauth.v2.') || includesProfile(profiles,id) || serviceGroupProfile(id))
}
