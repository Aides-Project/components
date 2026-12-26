// Wire support applies to the whole installation, including agents and sync.
// It is independent of execution.version and grants no access to a service.
const profiles=new Set([
  'homeassistant','homehistory','zotero','openalex','crossref','pubmed','readwise','reader','raindrop',
  'todoist','linear','airtable','dropbox','canva','wordpress','youtube','youtubepublic',
  'trakt','tmdb','usda','aeroapi','gtfs','worldbank','sec','paperless','zoom','googlebooks','googlebookslibrary',
  'openlibrary','googlecalendar','outlookcalendar','googletasks','mstodo','onenote',
  'googledocs','googlesheets','googleslides','immich','toggl'
])

export function ecosystemProfile(id:unknown):boolean {
  return typeof id==='string' && (id.startsWith('oauth.v2.') || profiles.has(id) ||
    (id.endsWith('agent') && profiles.has(id.slice(0,-5))))
}
