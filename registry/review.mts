// Qualify exactly one reviewed pending identity. No credentials for signing or
// storage, no release writes, no package code and no trust in a discovery report.
import { readFileSync } from 'node:fs'
import { unzip } from '../cli/lib/archive.mts'
import type { Obj } from '../cli/lib/fields.mts'
import { aboutHint, discover, exclusion, hasAbout, ledger, org, raw } from './discover.mts'
import { github, requireThat, resolveSource } from './sources.mts'
import { idPattern, ownerID, validatePayload } from './verify.mts'

async function protection(repository: string, get: typeof github, checked: Set<number>) {
  const root = '/repos/' + repository + '/rulesets'
  const selected = new Map<string, {id:number, bypass:string}>()
  const seen = new Set<number>()
  for (let page = 1; ; ++page) {
    requireThat(page <= 20, 'Incomplete repository ruleset list')
    const items = await get(root + '?includes_parents=false&per_page=100&page=' + page)
    requireThat(Array.isArray(items) && items.length <= 100, 'Invalid ruleset response')
    for (const {id,target,enforcement} of items) {
      requireThat(Number.isSafeInteger(id) && id > 0 && !seen.has(id),'Invalid or duplicate ruleset ID')
      seen.add(id)
      if (enforcement !== 'active' || !['branch','tag'].includes(target)) continue
      const rule = await get(root + '/' + id)
      requireThat(rule.id === id && rule.source === repository && rule.source_type === 'Repository' &&
        rule.target === target && rule.enforcement === 'active', 'Ruleset changed during review')
      const names = rule.conditions?.ref_name
      const branch = target === 'branch'
      const ref = branch ? 'refs/heads/main' : 'refs/tags/v*'
      if (!Array.isArray(names?.exclude) || names.exclude.length || !Array.isArray(names.include) ||
          !names.include.includes(ref) || !Array.isArray(rule.rules)) continue
      const types = new Set(rule.rules.map((r:Obj)=>r.type))
      if (!types.has('deletion') || !types.has(branch?'non_fast_forward':'update')) continue
      // Read-only callers may receive no bypass_actors field. Never treat an
      // omitted field as an empty list. Visible exceptions cannot be waived.
      const hidden = rule.bypass_actors === undefined
      requireThat(hidden ? checked.has(id) : Array.isArray(rule.bypass_actors) && !rule.bypass_actors.length,
        hidden ? 'Independently verify the hidden bypass list for ruleset ' + id : 'Unexpected bypass for ruleset ' + id)
      selected.set(target,{id,bypass:hidden?'maintainer-confirmed':'api-verified'})
    }
    if (items.length < 100) break
  }
  requireThat(selected.has('branch') && selected.has('tag'),
    'Require active repository protection for main and v* against deletion and rewriting')
  return Object.fromEntries(selected)
}

export async function review(id: string, {records = ledger(), get = github, read = raw, checked = new Set<number>()} = {}) {
  const source = records.byID.get(id)
  requireThat(idPattern.test(id) && source && records.pending.has(id) && !source.retired && !source.paused && !source.withdrawnThrough,
    'First registration requires a reviewed pending identity without a suspension or withdrawal')
  const repository = org + '/comp-' + id
  const root = '/repos/' + repository
  const identity = async () => {
    const repo = await get(root)
    requireThat(!exclusion(repo,id) && repo.id === source.repositoryID,'Pending repository identity mismatch')
    requireThat(hasAbout(repo),aboutHint)
    return repo
  }
  const repo = await identity()
  const inventory = await discover([repo],records,read)
  const current = inventory.rows[0]
  requireThat(current.status === 'pending' && 'issues' in current && !current.issues.length,'Check the current main manifest and identity')
  const rules = await protection(repository,get,checked)
  const file = async (name:string,commit:string,path:string) => {
    const bytes = await read(name,commit,path)
    requireThat(bytes,'Missing reviewed source file ' + path)
    return bytes
  }
  // Reuse exactly the publisher's highest-stable-tag, main ancestry, approved
  // workflow, tree, package, manifest and tag re-read checks.
  const candidate = await resolveSource(source,undefined,get,file,'registration')
  requireThat(candidate,'Expected a stable tagged package')
  const {entry,zip,runID,toolsCommit} = candidate
  const {commit,version,digest,size,minAidesVersion} = entry
  // Exercise the signed catalog schema in memory, without signing or publishing.
  validatePayload({schemaVersion:2,revision:1,issuedAt:'2000-01-01T00:00:00Z',
    expiresAt:'2000-01-02T00:00:00Z',entries:[entry]},Date.UTC(2000,0,1),2)
  const starter = readFileSync(new URL('../examples/writing/skills/example/SKILL.md',import.meta.url))
  for (const [path,bytes] of unzip(zip)) if (path.endsWith('/SKILL.md')) {
    requireThat(!bytes.equals(starter),'Replace the template Skill before registration')
  }
  requireThat((await identity()).description === repo.description,'Repository Description changed during review')
  return {registration:source,repository,ownerID,description:repo.description,rules,
    tag:'v'+version,commit,minAidesVersion,runID,toolsCommit,digest,size}
}

if (import.meta.main) {
  const [id,flag,list] = process.argv.slice(2)
  requireThat(process.argv.length === 3 || (process.argv.length === 5 && flag === '--confirmed-bypass-free' &&
    /^[1-9]\d*(,[1-9]\d*)*$/.test(list)), 'Usage: node registry/review.mts ID [--confirmed-bypass-free ID,ID]')
  const checked = new Set(list?.split(',').map(Number))
  console.log(JSON.stringify(await review(id,{checked}),null,2))
}
