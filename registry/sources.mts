// GitHub is consulted only by the publisher. Never import or execute code from
// component repositories, even when repository identity and CI are valid.
import { readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { pack, type Files } from '../cli/lib/archive.mts'
import { describe } from './package.mts'
import { idPattern, ownerID, versionPattern, limit, type Entry } from './verify.mts'

export type Source = {
  id: string, category: string, repositoryID: number,
  withdrawnThrough?: string, paused?: boolean
}
export type Candidate = {entry: Entry, zip: Buffer, runID: number, toolsCommit: string}
type Tag = {name: string, commit:{sha:string}}
export const toolsCommit = '85825e0a2c09f1f55bbec3be90db24d296250c60'
// Remove a revision only after upgrading or withdrawing all affected sources.
export const reviewedChecks = Object.freeze([
  toolsCommit,
  'b58845d235b7188a2ed166bd270c2f92950e85e4',
  'f03f5dccee3d99d7ae541014ed22cc97dadfaa89'
])
const checkPath = 'Aides-Project/components/.github/workflows/check.yml@'

export function requireThat(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(reason)
}
function stable(version: string) {
  return typeof version === 'string' && versionPattern.test(version) && version.split('.').every(n => Number.isSafeInteger(+n))
}
export function compare(a: string, b: string) {
  requireThat(stable(a) && stable(b),'Invalid stable version')
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

export function registered(root = join(import.meta.dirname,'entries')): Source[] {
  const repos = new Set<number>()
  return readdirSync(root).sort().filter(file => file.endsWith('.json')).map(file => {
    const source = JSON.parse(readFileSync(join(root,file),'utf8'))
    const {id,category,repositoryID,withdrawnThrough,paused} = source
    requireThat(Object.keys(source).every(k => ['id','category','repositoryID','withdrawnThrough','paused'].includes(k))
      && typeof id === 'string' && idPattern.test(id) && file === id + '.json'
      && typeof category === 'string' && idPattern.test(category)
      && Number.isSafeInteger(repositoryID) && repositoryID > 0 && !repos.has(repositoryID)
      && (withdrawnThrough === undefined || stable(withdrawnThrough))
      && (paused === undefined || typeof paused === 'boolean'), 'Invalid registration ' + file)
    repos.add(repositoryID)
    return source
  }).sort((a,b) => a.id < b.id ? -1 : 1)
}

export async function bounded(response: Response, maximum = limit): Promise<Buffer> {
  const data: Uint8Array[] = []
  let bytes = 0
  requireThat(response.body && Number(response.headers.get('content-length') ?? 0) <= maximum,'Missing or oversized response')
  for await (const chunk of response.body) {
    requireThat((bytes += chunk.length) <= maximum,'Oversized response')
    data.push(chunk)
  }
  return Buffer.concat(data)
}
export async function github(path: string) {
  requireThat(/^\/repos\/Aides-Project\/[A-Za-z0-9_-]+(?:\/|$)/.test(path),'Unexpected GitHub path')
  const token = process.env.GH_TOKEN
  const request = (token?: string) => fetch('https://api.github.com' + path, {
    redirect:'error', signal:AbortSignal.timeout(30_000),
    headers:{Accept:'application/vnd.github+json',...(token && {Authorization:'Bearer ' + token})}
  })
  let response = await request(token)
  // A repository token may not have Actions read permission on another public repository.
  if (token && [403,404].includes(response.status) && response.headers.get('x-ratelimit-remaining') !== '0' && !response.headers.has('retry-after')) {
    await response.body?.cancel()
    response = await request()
  }
  if (response.status === 429 || response.status === 403) {
    await response.body?.cancel()
    throw new Error('GitHub access or rate limit at ' + path + ' (retry-after seconds ' +
      Number(response.headers.get('retry-after') ?? -1) + ', reset epoch ' + Number(response.headers.get('x-ratelimit-reset') ?? -1) + ')')
  }
  requireThat(response.status === 200,'GitHub read failed for ' + path + ' (' + response.status + ')')
  return JSON.parse((await bounded(response)).toString('utf8'))
}
async function readFile(repository: string, commit: string, path: string) {
  const url = 'https://raw.githubusercontent.com/' + repository + '/' + commit + '/' + path
  const response = await fetch(url, {redirect:'error',signal:AbortSignal.timeout(30_000)})
  requireThat(response.status === 200,'Source file unavailable (' + response.status + ')')
  return bounded(response,524288)
}

async function readPackage(root: string, repository: string, commit: string, get: typeof github, read: typeof readFile) {
  const result = await get(root + '/git/trees/' + commit + '?recursive=1')
  requireThat(result.truncated === false && Array.isArray(result.tree),'Incomplete source tree')
  const files: Files = new Map()
  let total = 0
  for (const item of result.tree) {
    if (!item.path.startsWith('component/') || (item.mode === '040000' && item.type === 'tree')) continue
    const relative = item.path.slice('component/'.length)
    requireThat(item.mode === '100644' && item.type === 'blob' && !files.has(relative)
      && relative.length <= 240 && relative.split('/').every((segment:string) => /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(segment))
      && files.size < 128 && Number.isSafeInteger(item.size) && item.size >= 0 && item.size <= 524288
      && (total += item.size) <= 4194304,'Unexpected component file')
    const bytes = await read(repository,commit,item.path)
    const hash = createHash(commit.length === 64 ? 'sha256' : 'sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
    requireThat(bytes.length === item.size && item.sha === hash,'Git blob identity mismatch')
    files.set(relative,bytes)
  }
  return pack(files)
}

async function stableTags(root: string, get: typeof github): Promise<Tag[]> {
  const tags: Tag[] = []
  for (let page = 1; page <= 20; ++page) {
    const batch = await get(root + '/tags?per_page=100&page=' + page)
    requireThat(Array.isArray(batch),'Unavailable tag list')
    for (const tag of batch) if (tag.name.startsWith('v') && stable(tag.name.slice(1))) tags.push(tag)
    if (batch.length < 100) return tags.sort((a,b) => compare(b.name.slice(1),a.name.slice(1)))
  }
  throw new Error('Incomplete tag list')
}

export async function resolveSource(source: Source, previous?: Entry, get = github, read = readFile): Promise<Candidate|undefined> {
  const {id,category,repositoryID,withdrawnThrough,paused} = source
  const repository = 'Aides-Project/comp-' + id
  const root = '/repos/' + repository
  if (previous) requireThat(previous.id === id && previous.repositoryID === repositoryID,'Repository replacement blocked')
  if (paused) {
    requireThat(withdrawnThrough && (!previous || compare(withdrawnThrough,previous.version) >= 0),'Record the withdrawn version before pausing')
    return
  }
  const repo = await get(root)
  requireThat(repo.id === repositoryID && repo.full_name === repository && repo.owner?.id === ownerID
    && repo.owner.type === 'Organization' && repo.private === false && repo.fork === false && repo.archived === false
    && repo.default_branch === 'main','Unverified source identity for ' + id)
  const branch = await get(root + '/branches/main')
  requireThat(branch.protected === true,'Unprotected main for ' + id)
  const tags = await stableTags(root,get)
  if (previous && (!withdrawnThrough || compare(previous.version,withdrawnThrough) > 0)) {
    requireThat(tags.some(tag => tag.name === 'v' + previous.version && tag.commit.sha === previous.commit),'Previously published tag moved or disappeared')
  }
  const tag = tags[0]
  if (!tag || (withdrawnThrough && compare(tag.name.slice(1),withdrawnThrough) <= 0)) return
  const version = tag.name.slice(1), commit = tag.commit.sha
  requireThat(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit),'Expected full Git commit ID')
  if (branch.commit.sha !== commit) {
    requireThat(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(branch.commit.sha),'Invalid branch head')
    const history = await get(root + '/compare/' + commit + '...' + branch.commit.sha)
    requireThat(history.merge_base_commit?.sha === commit && history.status === 'ahead','Release outside main history')
  }
  const response = await get(root + '/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=' + commit + '&per_page=1')
  const run = response.workflow_runs?.[0]
  const workflow = run?.referenced_workflows?.[0]
  requireThat(run?.head_sha === commit && run.head_branch === 'main' && run.event === 'push'
    && run.path === '.github/workflows/check.yml' && run.conclusion === 'success'
    && run.repository?.id === repositoryID && run.head_repository?.id === repositoryID
    && Number.isSafeInteger(run.id) && run.id > 0 && run.referenced_workflows?.length === 1
    && reviewedChecks.includes(workflow?.sha) && workflow.path === checkPath + workflow.sha,
    'Expected successful main CI at approved tools revision for ' + id)
  const zip = await readPackage(root,repository,commit,get,read)
  const entry = describe(zip,{commit,category,repositoryID})
  requireThat(entry.id === id && entry.version === version,'Package and release tag disagree')
  if (previous) {
    const order = compare(version,previous.version)
    requireThat(order > 0 || (order === 0 && entry.commit === previous.commit && entry.digest === previous.digest),
      'Version regression or immutable release changed')
  }
  const current = (await stableTags(root,get))[0]
  requireThat(current?.name === tag.name && current.commit.sha === commit,'Tag moved during verification')
  return {entry,zip,runID:run.id,toolsCommit:workflow.sha}
}
