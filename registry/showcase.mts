// Post-publication reconciliation only. Neither workflow event payloads nor
// invocation flags can supply a release, repository path, digest or commit.
import {createHash} from 'node:crypto'
import {parseArgs} from 'node:util'
import {setTimeout as delay} from 'node:timers/promises'
import {parseChangelog, resolvePublicationLinks} from '../cli/lib/publication.mjs'
import {compare, requireThat} from './sources.mts'
import {idPattern, versionPattern} from './verify.mts'
import {showcaseGitHub, type Release} from './showcase-github.mts'
import {type Publication, verifiedPublications} from './publications.mts'

type GitHub = ReturnType<typeof showcaseGitHub>
type Options = {component?:string, version?:string, limit:number, apply:boolean}
const tag = (entry: Publication) => 'v' + entry.version
const url = (entry: Publication) => 'https://github.com/' + entry.repository + '/releases/tag/' + tag(entry)
const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const message = (error: unknown) => error instanceof Error ? error.message : 'Showcase unavailable'

export function options(args: string[]): Options {
  const {values} = parseArgs({args,options:{
    component:{type:'string'}, version:{type:'string'}, limit:{type:'string',default:'10'},
    apply:{type:'boolean',default:false}
  }})
  const {component,version,apply} = values
  requireThat(component === undefined || idPattern.test(component),'Invalid component ID')
  requireThat(version === undefined || (component && versionPattern.test(version)),'Select one component before a stable version')
  requireThat(/^(?:[1-9]\d?|100)$/.test(values.limit),'Limit must be 1 through 100')
  return {component,version,apply,limit:Number(values.limit)}
}

// Keep a self-checking generated block so that a withdrawal does not require
// fetching the source changelog again. Text outside the block belongs to humans.
const end = '<!-- /aides-showcase -->'
const start = (e: Publication) => '<!-- aides-showcase:v1 ' + [e.repositoryID,tag(e),e.commit,e.digest].join(' ') + ' '
const link = (e: Publication) => '[View in Aides Marketplace](https://aides.dev/marketplace/' + e.id + ')'
const withdrawn = '**Withdrawn. This version is no longer available.**'
function block(e: Publication, text: string) {
  return start(e) + sha(text) + ' -->\n\n' + text + '\n\n' + end
}
function inspect(e: Publication, release: Release) {
  requireThat(release.draft === false && release.prerelease === false, 'Draft or prerelease already exists')
  requireThat(release.author?.type === 'Bot' && release.body?.includes('<!-- aides-showcase:v1 '), 'Manual release')
  requireThat(release.html_url === url(e) && (!/^(?:[\da-f]{40}|[\da-f]{64})$/i.test(release.target_commitish)
    || release.target_commitish === e.commit), 'Conflicting release target')
  requireThat(Array.isArray(release.assets) && !release.assets.length,'Unexpected release assets')
  const body = release.body.replaceAll('\r\n','\n')
  const offset = body.indexOf(start(e)), last = body.indexOf(end)
  requireThat(offset >= 0 && last > offset && body.split('<!-- aides-showcase:v1 ').length === 2
    && body.split(end).length === 2, 'Version, commit, package digest or marker conflict')
  const generated = body.slice(offset, last + end.length)
  const text = body.slice(offset + start(e).length + 64 + ' -->\n\n'.length,last - 2)
  requireThat(block(e,text) === generated, 'Edited release block')
  return {body,generated,text}
}
async function format(e: Publication, api: GitHub) {
  const {markdown,issues} = parseChangelog(await api.changelog(e),e.version)
  requireThat(!issues.includes('Duplicate version: ' + e.version),'Ambiguous changelog section')
  requireThat(!issues.includes('Remove download or installation links from ' + e.version),'Unexpected installation link')
  const changes = markdown ? resolvePublicationLinks(markdown,e) : ''
  requireThat(!/<!--|\/releases\/download\/|registry\.aides\.dev|\.zip(?:$|[\s)#?])/im.test(changes),
    'Unexpected markup or package link in release notes')
  const text = [changes && (/^### /.test(changes) ? changes : '### Changed\n\n' + changes),
    'Requires Aides ' + e.minAidesVersion + ' or later.',link(e)].filter(Boolean).join('\n\n')
  const body = block(e,text)
  requireThat(Buffer.byteLength(body) <= 125000,'Release notes are too long')
  return {body,issues}
}

async function lookup(api: GitHub, e: Publication, afterWrite = false) {
  const all = await api.releases(e)
  const matches = all.filter(item => item.tag_name === tag(e))
  requireThat(matches.length <= 1,'Multiple GitHub records for this tag')
  // Latest can refresh before the release list includes the new tag.
  if (afterWrite && !matches.length) return {existing:undefined,latest:undefined}
  const latest = all.some(r => !r.draft && !r.prerelease) ? await api.latest(e) : undefined
  if (latest) requireThat(all.some(r => r.id === latest.id && r.tag_name === latest.tag_name
    && !r.draft && !r.prerelease), 'Inconsistent latest release')
  return {existing:matches[0], latest}
}

async function plan(api: GitHub, e: Publication) {
  const {existing,latest} = await lookup(api,e)
  const previous = latest?.tag_name
  const old = existing && inspect(e,existing)
  if (e.withdrawn) {
    if (!old) return {action:'skip',previous}
    if (old.text.startsWith(withdrawn + '\n\n')) {
      requireThat(previous !== tag(e),'Withdrawn version still marked latest')
      return {action:'unchanged',previous,existing}
    }
    const footer = '\n\n' + link(e)
    requireThat(old.text.endsWith(footer),'Unexpected generated footer')
    const text = withdrawn + '\n\n' + old.text.slice(0,-footer.length)
    return {action:'withdraw',previous,existing,body:old.body.replace(old.generated,()=>block(e,text)),latest:false}
  }
  if (e.paused) return {action:'skip',previous,existing}
  const {body,issues} = await format(e,api)
  const name = e.name + ' ' + tag(e)
  const current = e.current === true
  if (current && latest && previous !== tag(e)) {
    requireThat(previous?.startsWith('v') && versionPattern.test(previous.slice(1))
      && compare(previous.slice(1),e.version) < 0, 'Refusing to displace a newer or unrecognized latest release')
  }
  if (old) {
    requireThat(old.generated === body && existing.name === name, 'Release content changed')
    if (!current || previous === tag(e)) return {action:'unchanged',previous,existing,issues}
    return {action:'promote',previous,existing,latest:true,issues}
  }
  return {action:'create',previous,name,body,latest:current,issues}
}

// Do not retry a POST in place. A lost response can be a successful creation.
// Read all records again (including drafts) before this or any subsequent run
// decides whether a write is still needed.
type Wait = (milliseconds:number)=>Promise<void>
async function publish(api: GitHub, e: Publication, p: Awaited<ReturnType<typeof plan>>, wait:Wait) {
  await api.protectedTag(e)
  const {existing,latest} = await lookup(api,e)
  requireThat(existing?.id === p.existing?.id && existing?.body === p.existing?.body
    && existing?.name === p.existing?.name && latest?.tag_name === p.previous,'Concurrent release change')
  if (existing) inspect(e,existing)
  await api.verifyTag(e)
  const make_latest = p.latest ? 'true' : 'false'
  let failed = false
  let writtenID = existing?.id
  try {
    if (existing) await api.update(e,existing.id,{make_latest,body:p.body})
    else {
      const created = await api.create(e,{tag_name:tag(e),target_commitish:e.commit,name:p.name!,body:p.body!,make_latest})
      writtenID = created?.id
    }
  } catch (error) {
    // Preserve the client's bounded status diagnostic without echoing a
    // transport error, request payload or token in a public report.
    if (error instanceof Error && /^GitHub (POST|PATCH) \/releases(?:\/\d+)? failed \(4\d\d, retry-after seconds -?\d+, reset epoch -?\d+\)$/.test(error.message))
      throw error
    failed = true
  }
  const expected = p.latest ? tag(e) : p.previous === tag(e) ? undefined : p.previous
  const before = existing?.body?.replaceAll('\r\n','\n')
  let pending = 'Missing release after publication'
  // Poll only successful, stale reads. A missing list entry, the exact old
  // PATCH body or the previous Latest may persist across GitHub caches.
  // Never replay the mutation, swallow a rate limit or accept a conflict.
  const deadline = performance.now() + 60_000
  for (const ms of [0,1000,2000,4000,8000,15000]) {
    if (ms) {
      if (performance.now() + ms >= deadline) break
      await wait(ms)
    }
    await api.verifyTag(e)
    const {existing:result,latest:after} = await lookup(api,e,true)
    if (!result) continue
    const observed = inspect(e,result)
    requireThat((writtenID === undefined || writtenID === result.id) && result.name === (existing?.name ?? p.name),
      'Release read-back mismatch')
    if (observed.body !== (p.body ?? before)) {
      requireThat(existing && observed.body === before,'Release read-back mismatch')
      pending = 'Release body has not updated after write'
      continue
    }
    // A first historical record can acquire Latest despite make_latest=false.
    // Allow only that transient case until the current version is processed.
    const firstBackfill = !existing && !p.latest && !p.previous && after?.tag_name === tag(e)
    if (after?.tag_name === expected || firstBackfill)
      return {url:result.html_url, latestAfter:after?.tag_name ?? null, recovered:failed}
    requireThat(!after || after.tag_name === p.previous,'Unexpected latest release after write')
    pending = 'Unexpected latest release after write'
  }
  throw new Error(pending)
}

export async function reconcile(entries: Publication[], api: GitHub, config: Options, wait:Wait = delay) {
  const byKey = new Map<string,Publication>()
  const conflicts = new Set<string>()
  const key = (e: Publication) => e.repositoryID + '/' + tag(e)
  for (const e of entries) {
    const before = byKey.get(key(e))
    if (before && (before.commit !== e.commit || before.digest !== e.digest || before.id !== e.id
      || before.minAidesVersion !== e.minAidesVersion || before.name !== e.name)) conflicts.add(key(e))
    byKey.set(key(e),{...e,withdrawn:before?.withdrawn || e.withdrawn,paused:before?.paused || e.paused,
      current:before?.current || e.current})
  }
  const selected = [...byKey.values()].filter(e=>(!config.component || config.component === e.id)
    && (!config.version || config.version === e.version))
    .sort((a,b)=>a.id.localeCompare(b.id,'en') || compare(a.version,b.version))
  const rows = [], problems: string[] = []
  const stale: {entry:Publication,index:number}[] = []
  if (config.component && selected.length === 0) problems.push('No verified publication for the requested selection')
  let remaining = config.limit
  for (const e of selected) {
    const {id,repository,repositoryID,version,commit,digest,publishedAt,current,withdrawn,paused} = e
    const row = {id,repository,repositoryID,version,tag:tag(e),commit,digest,publishedAt,current,withdrawn,paused}
    try {
      requireThat(!conflicts.has(key(e)), 'Conflicting verified records for this tag')
      await api.verifyTag(e)
      const p = await plan(api,e)
      const mutate = ['create','withdraw','promote'].includes(p.action)
      const status = !mutate ? 'done' : remaining <= 0 ? 'deferred' : config.apply ? 'done' : 'planned'
      let observed
      if (mutate && remaining > 0) {
        remaining--
        if (config.apply) observed = await publish(api,e,p,wait)
        else await api.protectedTag(e)
      }
      if (!current && !withdrawn && !paused && (observed ? observed.latestAfter : p.previous) === tag(e))
        stale.push({entry:e,index:rows.length})
      rows.push({...row,action:p.action,status,title:p.name,body:p.body,issues:p.issues,
        latestBefore:p.previous ?? null,makeLatest:p.latest,url:p.existing?.html_url,...observed})
    } catch (error) {
      rows.push({...row,action:'error',status:'error',error:message(error)})
      problems.push(key(e) + ' ' + message(error))
    }
  }
  // Oldest-first processing may repair a stale Latest in the same batch.
  // A single-version retry must never silently accept it or expand its scope.
  for (const {entry,index} of stale) {
    const target = rows.find(row=>row.repositoryID === entry.repositoryID && row.current && !row.withdrawn &&
      !row.paused && (row.status === 'done' || row.status === 'planned'))
    if (!config.apply && target?.status === 'planned') continue
    try {
      const reason = 'Historical version still marked latest. Reconcile the current signed version.'
      requireThat(target,reason)
      const {latest} = await lookup(api,entry)
      requireThat(latest?.tag_name === target.tag,reason)
      rows[index].latestAfter = target.tag
    } catch (error) {
      rows[index] = {...rows[index],action:'error',status:'error',error:message(error)}
      problems.push(key(entry) + ' ' + message(error))
    }
  }
  return {rows,problems}
}

async function run(config: Options) {
  const {component} = config
  let source
  if (process.env.SHOWCASE_SELF === 'true') {
    requireThat(component && process.env.GITHUB_REPOSITORY === 'Aides-Project/comp-' + component,
      'Select the calling component explicitly')
    // A reviewed workflow pin may predate registration or withdrawal.
    // Read only data at current protected main, never load code from it.
    const {selfSource} = await import('./showcase-source.mts')
    source = await selfSource()
    if (!source) return {...config,rows:[],problems:[],receipts:[],skipped:'Pending registration'}
    requireThat(source.id === component, 'Unexpected registered component')
    if (source.retired) return {...config,rows:[],problems:[],receipts:[],skipped:'Retired component'}
  }
  const api = showcaseGitHub(process.env,config.apply,fetch,component,source)
  const verified = await verifiedPublications({component,...(source && {sources:[source]})})
  if (source && !config.version && !verified.entries.length && !verified.problems.length)
    return {...config,rows:[],problems:[],receipts:verified.receipts,skipped:'Waiting for a signed publication'}
  const {rows,problems} = await reconcile(verified.entries,api,config)
  problems.push(...verified.problems)
  return {...config,rows,problems,receipts:verified.receipts}
}

if (import.meta.main) {
  try {
    const report = await run(options(process.argv.slice(2)))
    console.log(JSON.stringify(report))
    if (report.problems.length) process.exitCode = 1
  } catch (error) {
    console.log(JSON.stringify({rows:[],problems:[message(error)]}))
    process.exitCode = 1
  }
}
