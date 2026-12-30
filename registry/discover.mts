// Read-only public inventory. No signer, checkout of component code or publication.
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'
import { json, kinds, semver, type Obj } from '../cli/lib/fields.mts'
import { description } from '../cli/lib/project-publication.mts'
import { bounded, registered, requireThat, type Source } from './sources.mts'
import { idPattern, ownerID } from './verify.mts'

export const org = 'Aides-Project'
export const aboutHint = 'Set a one-sentence English Description in GitHub About and check its public value.'
const manifestPath = 'component/component.json'

export function ledger(entries = registered(), pending = registered(join(import.meta.dirname,'pending'))) {
  const byID = new Map<string, Source>()
  const byRepo = new Map<number, Source>()
  for (const item of [...entries,...pending]) {
    requireThat(!byID.has(item.id) && !byRepo.has(item.repositoryID),
      'Conflicting pending or active registration for ' + item.id)
    byID.set(item.id,item)
    byRepo.set(item.repositoryID,item)
  }
  return {byID, byRepo, pending: new Set(pending.map(item=>item.id))}
}

export function exclusion(repo: Obj, id: string, allowArchived = false) {
  if (!idPattern.test(id) || repo.name !== 'comp-' + id) return 'Invalid component repository name'
  if (repo.full_name !== org + '/' + repo.name || repo.owner?.id !== ownerID ||
      repo.owner.login !== org || repo.owner.type !== 'Organization' ||
      !Number.isSafeInteger(repo.id) || repo.id <= 0) return 'Unverified organization or repository identity'
  if (repo.private !== false || repo.visibility !== 'public') return 'Not public'
  if (repo.fork !== false) return 'Fork or unknown origin'
  if ((repo.archived !== false && !(allowArchived && repo.archived === true)) || repo.disabled !== false)
    return 'Archived or disabled'
  if (repo.is_template !== false) return 'Template or unknown template status'
  if (repo.default_branch !== 'main') return 'Expected main as the default branch'
}

export function hasAbout(repo: Obj) {
  try { return !!description(repo.description) }
  catch { return false }
}

// New requests always use a locally constructed URL. Never follow a Link
// header or a redirect with the workflow token.
async function request(url: string, token?: string) {
  for (let attempt = 0; ; ++attempt) {
    const response = await fetch(url, {redirect:'error',signal:AbortSignal.timeout(30_000),
      headers:token ? {Authorization:'Bearer ' + token} : {}})
    if (response.status === 200 || response.status === 404) return response
    await response.body?.cancel()
    const wait = Number(response.headers.get('retry-after') ?? -1)
    const reset = Number(response.headers.get('x-ratelimit-reset') ?? -1)
    if (response.status === 429 || response.status === 403 || wait >= 0)
      throw new Error('Access or rate limit. Retry after ' + wait + ' seconds, reset epoch ' + reset)
    requireThat(response.status >= 500 && attempt < 2, 'GitHub read failed (' + response.status + ')')
    await delay(1000 * 2**attempt)
  }
}

async function page(number: number) {
  const response = await request('https://api.github.com/orgs/' + org +
    '/repos?type=public&sort=created&direction=asc&per_page=100&page=' + number, process.env.GH_TOKEN)
  requireThat(response.status === 200, 'Public organization listing unavailable')
  const items = JSON.parse((await bounded(response)).toString('utf8'))
  return {items, more: /rel="next"/.test(response.headers.get('link') ?? '')}
}

export async function repositories(get = page): Promise<Obj[]> {
  const result: Obj[] = []
  const ids = new Set<number>(), names = new Set<string>()
  for (let n = 1; n <= 100; ++n) {
    const {items, more} = await get(n)
    requireThat(Array.isArray(items) && items.length <= 100 &&
      (!more || items.length === 100) && (n === 1 || items.length > 0), 'Incomplete organization page')
    for (const item of items) {
      requireThat(typeof item?.name === 'string' && Number.isSafeInteger(item.id) && item.id > 0 &&
        !ids.has(item.id) && !names.has(item.name.toLowerCase()), 'Invalid or duplicate repository in listing')
      names.add(item.name.toLowerCase())
      ids.add(item.id)
      if (/^comp-/i.test(item.name)) result.push(item)
    }
    if (!more) {
      requireThat(result.length > 0, 'No public component repositories found')
      return result.sort((a,b)=>a.name.localeCompare(b.name,'en'))
    }
  }
  throw new Error('Incomplete organization listing')
}

export async function raw(repository: string, commit: string, path: string) {
  // The scanner supplies the validated organization, ID, full SHA and file paths.
  const response = await request('https://raw.githubusercontent.com/' + repository + '/' + commit + '/' + path)
  if (response.status === 404) {
    await response.body?.cancel()
    return undefined
  }
  requireThat(response.status === 200,'Incomplete public file response')
  return bounded(response,524288)
}

function inspect(bytes: Buffer, id: string) {
  const m = json(new Map([[manifestPath,bytes]]),manifestPath,manifestPath)
  requireThat(m.schemaVersion === 1 && m.id === id, 'Manifest identity mismatch')
  requireThat(typeof m.name === 'string' && m.name.trim() &&
    [m.version,m.minAidesVersion].every(v=>typeof v === 'string' && semver.test(v)) &&
    kinds.some(kind=>Array.isArray(m[kind]) && m[kind].length), 'Incomplete manifest')
  requireThat(!(m.name === 'Writing' && m.skills?.[0]?.entry === 'skills/example/SKILL.md'),
    'Replace the template Skill')
  return m.version as string
}

export async function discover(repos: Obj[], records = ledger(), read = raw) {
  const rows = []
  const seen = new Set<string>()
  for (const repo of repos) {
    const id = repo.name.slice('comp-'.length)
    const item = records.byID.get(id)
    const row = {repository:repo.name, repositoryID:repo.id, id}
    const reason = exclusion(repo,id,item?.retired)
    if (item) seen.add(id)
    if (item !== records.byRepo.get(repo.id)) {
      rows.push({...row,status:'conflict',reason:'Repository ID or name changed'})
      continue
    }
    if (reason) {
      rows.push({...row,status:'excluded',reason})
      continue
    }
    if (item?.retired) {
      rows.push({...row,status:'retired',archived:repo.archived,withdrawnThrough:item.withdrawnThrough})
      continue
    }
    if (item?.paused || item?.withdrawnThrough) {
      rows.push({...row,status:item.paused ? 'paused' : 'withdrawal-floor',withdrawnThrough:item.withdrawnThrough})
      continue
    }
    const status = item ? records.pending.has(id) ? 'pending' : 'registered' : 'candidate'
    const issues = []
    if (!hasAbout(repo)) issues.push(aboutHint)
    const bytes = await read(repo.full_name,'main',manifestPath)
    let mainVersion
    if (!bytes) issues.push('No manifest on main. Check the default branch and component/component.json.')
    else {
      try { mainVersion = inspect(bytes,id) }
      catch { issues.push('Check manifest syntax, repository suffix, required fields and template replacement.') }
    }
    rows.push({...row,status:!item && issues.length ? 'blocked' : status,mainVersion,issues})
  }
  for (const [id,item] of records.byID) if (!seen.has(id)) {
    rows.push({id,repository:'comp-'+id,repositoryID:item.repositoryID,status:'missing'})
  }
  return {organization:org,ownerID,rows}
}

if (import.meta.main) {
  requireThat(process.argv.length === 2,'Usage: node registry/discover.mts')
  const report = await discover(await repositories())
  console.log(JSON.stringify(report,null,2))
}
