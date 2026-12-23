import { readFileSync } from 'node:fs'
import { origin, pointer, r2 } from './r2.mts'
import { signingKey } from './sign.mts'
import { registered, requireThat, resolveChannels, github, bounded } from './sources.mts'
import { verify } from './verify.mts'
import { prepare, publish, readHeads } from './publish.mts'
import keys from './keys.json' with {type:'json'}

export function protectedJob(env: NodeJS.ProcessEnv) {
  requireThat(env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === 'Aides-Project/components'
    && env.GITHUB_REPOSITORY_ID === '1497383246' && env.GITHUB_REPOSITORY_OWNER_ID === '368857922'
    && env.GITHUB_REF === 'refs/heads/main' && env.GITHUB_REF_PROTECTED === 'true'
    && !!env.GITHUB_SHA && /^[0-9a-f]{40}$/.test(env.GITHUB_SHA)
    && ['schedule','repository_dispatch','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME ?? ''),
    'Requires the protected main environment')
}

// A preflight reads public signatures and audited snapshots without bucket
// credentials. Only the initial v2 bootstrap may lack a public pointer.
export async function publicHistory(request = fetch, trusted: Record<string,string> = keys, now = Date.now()) {
  return readHeads({async get(path) {
    const response = await request(origin+path,{redirect:'error',signal:AbortSignal.timeout(30_000)})
    if (response.status === 404 && path === pointer(2)) {
      await response.body?.cancel()
      return
    }
    requireThat(response.status === 200,'Missing public registry history at ' + path)
    return {bytes:await bounded(response),etag:''}
  }},trusted,now)
}

export async function assertPublisher(env: NodeJS.ProcessEnv, get = github) {
  protectedJob(env)
  const main = await get('/repos/Aides-Project/components/branches/main')
  requireThat(main.protected === true && main.commit?.sha === env.GITHUB_SHA,'Publisher changed, run the latest main')
}

export function notification(events: Awaited<ReturnType<typeof publish>>) {
  const event = events.find(item=>item.schemaVersion===2) ?? events.find(item=>item.schemaVersion===1)
  if (!event?.changed) return
  const {schemaVersion,revision} = event
  return {event_type:'registry-published',client_payload:schemaVersion === 2 ? {schemaVersion,revision} : {revision}}
}

async function main() {
  const [mode = '--check',file,channel = 'v1'] = process.argv.slice(2)
  const sources = registered()
  requireThat(readFileSync(new URL('index-v1.json',import.meta.url),'utf8') === frozenIndex,
    'Legacy unsigned index must remain frozen')
  if (mode === '--check') {
    console.log('Validated ' + sources.length + ' registrations')
    return
  }
  if (mode === '--verify-oauth') {
    const { readOAuthFile, verifyOAuth } = await import('./oauth.mts')
    const previous = process.argv[4]
    requireThat(file && process.argv.length <= 5,'Expected OAuth envelope and optional previous envelope')
    const {payload,digest,keyId} = verifyOAuth(readOAuthFile(file),keys,previous === undefined ? undefined : readOAuthFile(previous))
    console.log(JSON.stringify({revision:payload.revision,expiresAt:payload.expiresAt,profiles:payload.profiles.length,digest,keyId}))
    return
  }
  if (mode === '--verify') {
    requireThat(channel === 'v1' || channel === 'v2','Invalid verification channel')
    const {payload,digest,keyId} = verify(readFileSync(file),keys,undefined,Date.now(),channel === 'v2' ? 2 : 1)
    console.log(JSON.stringify({payload,digest,keyId},null,2))
    return
  }
  if (mode === '--scan') {
    const plans = await prepare(await publicHistory(),sources)
    console.log('Verified v1: ' + plans[1].length + ', v2: ' + plans[2].length + ' eligible packages')
    return
  }
  const env = process.env
  if (mode === '--assert-current') return assertPublisher(env)
  requireThat(mode === '--preflight' || mode === '--publish','Unknown operation')
  protectedJob(env)
  const signer = signingKey(env.REGISTRY_ED25519_PRIVATE_KEY)
  console.log('Signer matches reviewed public key ' + signer.keyId)
  if (mode === '--preflight') return
  const assertCurrent = async () => {
    requireThat(env.REGISTRY_ENABLED === 'true','Publication disabled')
    await assertPublisher(env)
  }
  await assertCurrent()
  const events = await publish(r2(),signer,sources,resolveChannels,Date.now,assertCurrent,
    {v2:env.REGISTRY_V2_ENABLED === 'true',requireLegacy:true})
  console.log(JSON.stringify(events))
  const notify = env.WEBSITE_DISPATCH_TOKEN
  const event = notification(events)
  if (event && notify) {
    const result = await fetch('https://api.github.com/repos/Aides-Project/website/dispatches',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(15_000),
      headers:{Authorization:'Bearer '+notify,'Content-Type':'application/json'},
      body:JSON.stringify(event)
    })
    if (result.status !== 204) console.warn('::warning::Website notification failed, retry website sync')
  }
}
const frozenIndex = "{\n  \"schemaVersion\": 1,\n  \"entries\": []\n}\n"
if (import.meta.main) await main()
