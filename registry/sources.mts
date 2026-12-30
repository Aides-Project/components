// GitHub is consulted only by the publisher. Never import or execute code from
// component repositories, even when repository identity and CI are valid.
import { readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { json, type Obj } from '../cli/lib/fields.mts'
import { parseReadme, parseChangelog } from '../cli/lib/publication.mjs'
import { pack, type Files } from '../cli/lib/archive.mts'
import { describe } from './package.mts'
import { idPattern, ownerID, versionPattern, limit, type Entry, type Channel } from './verify.mts'

export type Source = {
  id: string, category: string, repositoryID: number,
  withdrawnThrough?: string, paused?: boolean, retired?: true
}
export type Candidate = {entry: Entry, zip: Buffer, runID: number, toolsCommit: string}
type Tag = {name: string, commit:{sha:string}}
// Fixed compatibility set for pre-publication workflows. Never add new pins here.
export const legacyChecks = Object.freeze([
  '85825e0a2c09f1f55bbec3be90db24d296250c60',
  'f1d1bbafa0307138d68067121f5e02eb0ff8376d',
  '1e0dbc31301348e69835eaa5a08df7d876e994f8',
  '5e3d8703b6fb866105a1fd88a3a529104d2b8a6e',
  'bb2d56b006abea5aeef6d83cda1ef158d635e01b',
  '45e231ea32c70aa662420b04540234324b89ae4a',
  '1148f26b28a698cbe842ac3bab62f0c66e4125aa',
  '07850b93df625466e0aa34ba7fdd6c41aa94cb81',
  'f2e094764acd8a3b23902e90431e4d6588d29020',
  '979c7e822a3f569750b74ede48faa4b0455fa79f',
  'e1337eb75ffa3eab055106543100abb69d5bdae2',
  'b58845d235b7188a2ed166bd270c2f92950e85e4',
  'f03f5dccee3d99d7ae541014ed22cc97dadfaa89'
])
export const toolsCommit = legacyChecks[0]
// Add new reviewed pins here. Retire a pin only after upgrading or withdrawing its sources.
export const reviewedChecks = Object.freeze([
  '62a415fbe88026cf3556d43ffaf778fe7aac7020',
  '828107a216a45b46ed651277db66817246dd186d',
  ...legacyChecks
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

export function validRegistration(source: Source) {
  const {id,category,repositoryID,withdrawnThrough,paused,retired} = source
  return Object.keys(source).every(k => ['id','category','repositoryID','withdrawnThrough','paused','retired'].includes(k))
    && typeof id === 'string' && idPattern.test(id)
    && typeof category === 'string' && idPattern.test(category)
    && Number.isSafeInteger(repositoryID) && repositoryID > 0
    && (withdrawnThrough === undefined || stable(withdrawnThrough))
    && (paused === undefined || typeof paused === 'boolean') && (!paused || !!withdrawnThrough)
    && (retired === undefined || (retired === true && !!withdrawnThrough && paused === undefined))
}

export function registered(root = join(import.meta.dirname,'entries')): Source[] {
  const repos = new Set<number>()
  return readdirSync(root).sort().filter(file => file.endsWith('.json')).map(file => {
    const source = json(new Map([[file,readFileSync(join(root,file))]]),file,file) as Source
    requireThat(validRegistration(source) && file === source.id + '.json' && !repos.has(source.repositoryID),
      'Invalid registration ' + file)
    repos.add(source.repositoryID)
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
  return {zip:pack(files),tree:result.tree}
}

async function verifyPublication(tree: Obj[], repository: string, commit: string, version: string, read: typeof readFile) {
  const doc = async (path:string) => {
    const entries = tree.filter(item=>item.path === path)
    const item = entries[0]
    requireThat(entries.length === 1 && item.mode === '100644' && item.type === 'blob' &&
      Number.isSafeInteger(item.size) && item.size > 0 && item.size <= 262144,'Expected a regular publication file ' + path)
    const bytes = await read(repository,commit,path)
    const hash = createHash(commit.length === 64 ? 'sha256' : 'sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
    requireThat(bytes.length === item.size && item.sha === hash,'Git publication blob identity mismatch')
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  }
  const readme = parseReadme(await doc('README.md'),{strict:true})
  const changes = parseChangelog(await doc('CHANGELOG.md'),version,{strict:true})
  requireThat(!readme.issues.length && !changes.issues.length && changes.markdown && changes.versions[0] === version,
    'Check README and the tagged changelog with publication check --version ' + version)
}

async function stableTags(root: string, get: typeof github): Promise<Tag[]> {
  const tags: Tag[] = []
  const seen = new Set<string>()
  for (let page = 1; page <= 20; ++page) {
    const batch = await get(root + '/tags?per_page=100&page=' + page)
    requireThat(Array.isArray(batch),'Unavailable tag list')
    for (const tag of batch) if (tag.name.startsWith('v') && stable(tag.name.slice(1))) {
      requireThat(!seen.has(tag.name),'Duplicate tag in source listing')
      seen.add(tag.name)
      tags.push({name:tag.name,commit:{sha:tag.commit.sha}})
    }
    if (batch.length < 100) return tags.sort((a,b) => compare(b.name.slice(1),a.name.slice(1)))
  }
  throw new Error('Incomplete tag list')
}

export type SourcesByChannel<T> = Partial<Record<Channel,T>>

// A retired source still owns its ID. Its signed history must fit the reviewed
// floor even when the repository has been archived or a newer tag exists.
export function checkRetirement(source: Source, previous: SourcesByChannel<Entry>) {
  requireThat(source.retired === true && validRegistration(source) && source.withdrawnThrough,
    'Invalid retirement record')
  for (const old of Object.values(previous)) {
    requireThat(old.id === source.id && old.repositoryID === source.repositoryID,'Repository replacement blocked')
    requireThat(compare(old.version,source.withdrawnThrough) <= 0,'Retirement floor below a published version')
  }
}

// A legacy recommendation must remain installable by a pre-0.8 client.
// A new presentation or operation contract can require 0.8 even without host.
export function legacyCompatible(entry: Entry) {
  return compare(entry.minAidesVersion,'0.8.0') < 0 && entry.capabilities.every(c => c.adapter !== 'host')
}

type CheckMode = 'scan' | 'registration'
async function buildTag(source: Source, tag: Tag, head: string, get: typeof github, read: typeof readFile, mode: CheckMode, prior?: Entry): Promise<Candidate> {
  const {id,category,repositoryID} = source
  const repository = 'Aides-Project/comp-' + id
  const root = '/repos/' + repository
  const version = tag.name.slice(1), commit = tag.commit.sha
  requireThat(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit),'Expected full Git commit ID')
  if (head !== commit) {
    const history = await get(root + '/compare/' + commit + '...' + head)
    requireThat(history.merge_base_commit?.sha === commit && history.status === 'ahead','Release outside main history')
  }
  const response = await get(root + '/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=' + commit + '&per_page=1')
  const run = response.workflow_runs?.[0]
  const workflow = run?.referenced_workflows?.[0]
  requireThat(run?.head_sha === commit && run.head_branch === 'main' && run.event === 'push'
    && run.path === '.github/workflows/check.yml' && run.status === 'completed' && run.conclusion === 'success'
    && run.repository?.id === repositoryID && run.head_repository?.id === repositoryID
    && Number.isSafeInteger(run.id) && run.id > 0 && run.referenced_workflows?.length === 1
    && reviewedChecks.includes(workflow?.sha) && workflow.path === checkPath + workflow.sha,
    'Expected successful main CI at approved tools revision for ' + id)
  const {zip,tree} = await readPackage(root,repository,commit,get,read)
  // Only an exact recommendation from verified catalog history may renew
  // under an earlier contract. checkContinuity also pins the ZIP digest.
  const renewal = mode==='scan' && prior?.commit===commit && prior.version===version
  const entry = describe(zip,{commit,category,repositoryID},renewal?'read':'publish')
  requireThat(entry.id === id && entry.version === version,'Package and release tag disagree')
  // A successful push may still have only an Unreleased section. Enforce
  // the tagged version independently before signing, on the package tree.
  if (mode === 'registration' || !legacyChecks.includes(workflow.sha))
    await verifyPublication(tree,repository,commit,version,read)
  return {entry,zip,runID:run.id,toolsCommit:workflow.sha}
}

function checkContinuity(candidate: Candidate, previous: Entry) {
  const {entry} = candidate
  const order = compare(entry.version,previous.version)
  requireThat(order > 0 || (order === 0 && entry.commit === previous.commit && entry.digest === previous.digest),
    'Version regression or immutable release changed')
}

export async function resolveChannels(source: Source, previous: SourcesByChannel<Entry> = {},
  get = github, read = readFile, mode: CheckMode = 'scan'): Promise<SourcesByChannel<Candidate>> {
  if (source.retired !== undefined) {
    checkRetirement(source,previous)
    return {}
  }
  const {id,repositoryID,withdrawnThrough,paused} = source
  const repository = 'Aides-Project/comp-' + id
  const root = '/repos/' + repository
  const withdrawn = (version: string) => !!withdrawnThrough && compare(version,withdrawnThrough) <= 0
  const history = Object.values(previous)
  for (const old of history)
    requireThat(old.id === id && old.repositoryID === repositoryID,'Repository replacement blocked')
  if (paused) {
    requireThat(withdrawnThrough && history.every(e=>withdrawn(e.version)),'Record the withdrawn version before pausing')
    return {}
  }
  const repo = await get(root)
  requireThat(repo.id === repositoryID && repo.full_name === repository && repo.owner?.id === ownerID
    && repo.owner.type === 'Organization' && repo.private === false && repo.fork === false && repo.archived === false
    && repo.default_branch === 'main','Unverified source identity for ' + id)
  const branch = await get(root + '/branches/main')
  requireThat(branch.protected === true,'Unprotected main for ' + id)
  const head = branch.commit?.sha
  requireThat(typeof head === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head),'Invalid branch head')
  const tags = await stableTags(root,get)
  const verifyHistory = (list: Tag[]) => {
    for (const old of history) if (!withdrawn(old.version))
      requireThat(list.some(t => t.name === 'v' + old.version && t.commit.sha === old.commit),'Previously published tag moved or disappeared')
  }
  verifyHistory(tags)
  const tag = tags[0]
  requireThat(tag || withdrawnThrough,'Registered source has no stable release')
  if (!tag || withdrawn(tag.name.slice(1))) return {}
  const prior = history.find(old=>old.commit===tag.commit.sha && 'v'+old.version===tag.name)
  const latest = await buildTag(source,tag,head,get,read,mode,prior)
  for (const old of history) checkContinuity(latest,old)
  const result: SourcesByChannel<Candidate> = {2:latest}
  if (legacyCompatible(latest.entry)) {
    result[1] = latest
  } else if (previous[1] && !withdrawn(previous[1].version)) {
    // Only requalify a previously signed recommendation. Never guess at an
    // older tag, trust a cached package, or skip a failed latest release.
    const old = previous[1]
    const retained = tags.find(t => t.name === 'v' + old.version)!
    const candidate = await buildTag(source,retained,head,get,read,mode,old)
    checkContinuity(candidate,old)
    requireThat(legacyCompatible(candidate.entry),'Incompatible legacy recommendation')
    result[1] = candidate
  }
  const current = await stableTags(root,get)
  requireThat(current[0]?.name === tag.name && current[0].commit.sha === tag.commit.sha,'Tag moved during verification')
  verifyHistory(current)
  return result
}

export async function resolveSource(source: Source, previous?: Entry, get = github, read = readFile, mode: CheckMode = 'scan'): Promise<Candidate|undefined> {
  return (await resolveChannels(source,previous ? {2:previous} : {},get,read,mode))[2]
}
