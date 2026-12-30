// The only writes in this client are release creation and updates. Never
// follow redirects, send credentials to raw content or retry writes blindly.
import {bounded, registered, requireThat, type Source} from './sources.mts'
import {verifyReleaseTag} from './publications.mts'
import {idPattern, ownerID, type Entry} from './verify.mts'

export type Release = {
  id: number, tag_name: string, target_commitish: string, name: string, body: string,
  draft: boolean, prerelease: boolean, assets: unknown[], html_url: string, author: {type: string}
}
type Update = {make_latest: 'true'|'false', body?: string}
type Create = Update & {tag_name: string, name: string, target_commitish: string, body: string}

export function showcaseGitHub(env: NodeJS.ProcessEnv, apply: boolean, request = fetch, component?: string,
  verifiedSource?: Source) {
  const token = apply ? env.SHOWCASE_TOKEN : env.GH_TOKEN
  const self = env.SHOWCASE_SELF === 'true'
  if (apply) {
    requireThat(token && env.GITHUB_ACTIONS === 'true' && env.GITHUB_REF === 'refs/heads/main'
      && env.GITHUB_REF_PROTECTED === 'true', 'Apply requires protected main and a scoped showcase installation token')
    if (self) {
      const source = verifiedSource ?? registered().find(s => s.id === component)
      requireThat(source && !source.retired && source.id === component && env.GITHUB_REPOSITORY === 'Aides-Project/comp-' + component
        && env.GITHUB_REPOSITORY_OWNER_ID === String(ownerID) && env.GITHUB_REPOSITORY_ID === String(source.repositoryID)
        && token === env.GH_TOKEN, 'Component workflow requires its own registered repository and scoped Actions token')
    } else {
      requireThat(env.GITHUB_REPOSITORY === 'Aides-Project/components','Expected central showcase workflow')
    }
  }

  let rateLimited = false
  async function api(entry: Entry, path: string, method = 'GET', body?: unknown, optional = false) {
    requireThat(!rateLimited, 'GitHub rate limit, retry this run later')
    requireThat(idPattern.test(entry.id) && entry.ownerID === ownerID && entry.repository === 'Aides-Project/comp-' + entry.id,
      'Unexpected repository')
    if (apply && self) requireThat(entry.id === component && entry.repository === env.GITHUB_REPOSITORY
      && String(entry.repositoryID) === env.GITHUB_REPOSITORY_ID, 'Component workflow cannot target another repository')
    requireThat(method === 'GET' || apply, 'Read-only showcase')
    const response = await request('https://api.github.com/repos/' + entry.repository + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: {Accept: 'application/vnd.github+json', ...(token && {Authorization:'Bearer ' + token}),
        ...(body && {'Content-Type':'application/json'})},
      body: body ? JSON.stringify(body) : undefined
    })
    if (response.status !== (method === 'POST' ? 201 : 200)) {
      await response.body?.cancel()
      rateLimited = response.status === 429 || response.headers.has('retry-after') ||
        (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
      if (optional && response.status === 404) return undefined
      throw new Error('GitHub ' + method + ' ' + path + ' failed (' + response.status +
        ', retry-after seconds ' + Number(response.headers.get('retry-after') ?? -1) +
        ', reset epoch ' + Number(response.headers.get('x-ratelimit-reset') ?? -1) + ')')
    }
    return JSON.parse((await bounded(response, 16 * 1024 * 1024)).toString('utf8'))
  }

  async function list(entry: Entry, path: string) {
    const result = [], seen = new Set()
    for (let page = 1; page <= 20; page++) {
      const items = await api(entry, path + '?per_page=100&page=' + page)
      requireThat(Array.isArray(items) && items.length <= 100, 'Unexpected GitHub list')
      for (const item of items) {
        requireThat(Number.isSafeInteger(item.id) && item.id > 0 && !seen.has(item.id), 'Inconsistent GitHub pagination')
        seen.add(item.id)
        result.push(item)
      }
      if (items.length < 100) return result
    }
    throw new Error('Incomplete GitHub list')
  }

  return {
    // Check again immediately before a write. A protected tag prevents
    // disappearance between the ref lookup and GitHub's create endpoint.
    async protectedTag(entry: Entry) {
      const repo = await api(entry, '')
      requireThat(repo.id === entry.repositoryID && repo.full_name === entry.repository && repo.owner?.id === ownerID
        && repo.owner.type === 'Organization' && repo.private === false && repo.fork === false && repo.archived === false
        && repo.is_template === false && repo.default_branch === 'main', 'Repository changed')
      requireThat((await api(entry, '/branches/main')).protected === true, 'Unprotected main')
      for (const ruleset of await list(entry, '/rulesets')) {
        if (ruleset.target !== 'tag' || ruleset.enforcement !== 'active') continue
        const rule = await api(entry, '/rulesets/' + ruleset.id)
        const refs = rule.conditions?.ref_name
        if (rule.target === 'tag' && rule.enforcement === 'active' && refs?.include?.includes('refs/tags/v*')
          && refs.exclude?.length === 0 && rule.current_user_can_bypass === 'never'
          && (!rule.bypass_actors || rule.bypass_actors.length === 0)
          && ['deletion','update'].every(type => rule.rules?.some(r => r.type === type))) return
      }
      throw new Error('Expected an active v* update and deletion ruleset without bypass')
    },
    verifyTag: (entry: Entry) => verifyReleaseTag(entry,path => api(entry,path)),
    async changelog(entry: Entry) {
      const url = 'https://raw.githubusercontent.com/' + entry.repository + '/' + entry.commit + '/CHANGELOG.md'
      const response = await request(url, {redirect:'error', signal:AbortSignal.timeout(30_000)})
      if (response.status === 404) {
        await response.body?.cancel()
        return ''
      }
      requireThat(response.status === 200, 'Changelog unavailable (' + response.status + ')')
      return new TextDecoder('utf8', {fatal:true}).decode(await bounded(response, 256 * 1024))
    },
    releases: (entry: Entry): Promise<Release[]> => list(entry, '/releases'),
    latest: (entry: Entry): Promise<Release|undefined> => api(entry, '/releases/latest', 'GET', undefined, true),
    async create(entry: Entry, {tag_name, name, target_commitish, body, make_latest}: Create) {
      requireThat(tag_name === 'v' + entry.version && target_commitish === entry.commit, 'Unexpected release target')
      // The verified, protected tag already names the exact commit. Supplying
      // a historical workflow revision here can require workflows:write.
      return api(entry, '/releases', 'POST',
        {tag_name,name,body,make_latest,draft:false,prerelease:false,generate_release_notes:false})
    },
    async update(entry: Entry, id: number, {body,make_latest}: Update) {
      requireThat(Number.isSafeInteger(id) && id > 0, 'Unexpected release ID')
      return api(entry, '/releases/' + id, 'PATCH', {body,make_latest})
    }
  }
}
