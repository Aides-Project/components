// A fixed tools revision may predate registration, a pause or withdrawal.
// Only read registration DATA at the latest protected central commit.
import {json} from '../cli/lib/fields.mts'
import {compare,github,registered,requireThat,type Source} from './sources.mts'
import {idPattern,ownerID} from './verify.mts'

export function callerID(env:NodeJS.ProcessEnv) {
  const repo = env.GITHUB_REPOSITORY ?? ''
  const component = repo.slice('Aides-Project/comp-'.length)
  requireThat(env.GITHUB_ACTIONS==='true' && repo==='Aides-Project/comp-'+component && idPattern.test(component)
    && /^[1-9]\d*$/.test(env.GITHUB_REPOSITORY_ID ?? '') && env.GITHUB_REPOSITORY_OWNER_ID===String(ownerID)
    && env.GITHUB_REF==='refs/heads/main' && env.GITHUB_REF_PROTECTED==='true'
    && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(env.GITHUB_SHA ?? '')
    && env.GITHUB_WORKFLOW_REF===repo+'/.github/workflows/showcase.yml@refs/heads/main'
    && ['workflow_dispatch','schedule','repository_dispatch'].includes(env.GITHUB_EVENT_NAME ?? '')
    && env.GH_TOKEN,'Expected a registered protected component caller')
  return component
}

export async function selfSource(env:NodeJS.ProcessEnv=process.env,get=github,sources=registered()):Promise<Source|undefined> {
  const component = callerID(env)
  const pinned = sources.find(item=>item.id===component)
  requireThat(!pinned || String(pinned.repositoryID)===env.GITHUB_REPOSITORY_ID,'Pinned repository identity changed')
  const branch = await get('/repos/'+env.GITHUB_REPOSITORY+'/branches/main')
  requireThat(branch.protected===true && branch.commit?.sha===env.GITHUB_SHA,'Re-run on current component main')
  const tools = '/repos/Aides-Project/components'
  const identity = await get(tools)
  requireThat(identity.id===1497383246 && identity.owner?.id===ownerID && identity.full_name==='Aides-Project/components',
    'Central repository identity changed')
  const main = await get(tools+'/branches/main')
  requireThat(main.protected===true && /^[a-f0-9]{40}$/.test(main.commit?.sha),'Expected protected central main')
  const ref = '?ref='+main.commit.sha
  const path = 'registry/entries/'+component+'.json'
  if (!pinned) {
    const entries = await get(tools+'/contents/registry/entries'+ref)
    requireThat(Array.isArray(entries) && entries.length<1000,'Incomplete registry directory')
    if (!entries.some(item=>item.path===path)) return
  }
  const file = await get(tools+'/contents/'+path+ref)
  requireThat(file.type==='file' && file.path===path && file.encoding==='base64' && typeof file.content==='string'
    && file.content.length<=16384,'Expected a central registration')
  const current = json(new Map([[path,Buffer.from(file.content,'base64')]]),path,path) as Source
  const {id,category,repositoryID,withdrawnThrough,paused} = current
  requireThat(Object.keys(current).every(k=>['id','category','repositoryID','withdrawnThrough','paused'].includes(k))
    && id===component && Number.isSafeInteger(repositoryID) && String(repositoryID)===env.GITHUB_REPOSITORY_ID
    && typeof category==='string' && idPattern.test(category)
    && (withdrawnThrough===undefined || compare(withdrawnThrough,'0.0.0')>=0)
    && (!pinned?.withdrawnThrough || (withdrawnThrough && compare(withdrawnThrough,pinned.withdrawnThrough)>=0))
    && (paused===undefined || typeof paused==='boolean') && (!paused || !!withdrawnThrough),
    'Registration changed identity or lost its withdrawal floor')
  return current
}
