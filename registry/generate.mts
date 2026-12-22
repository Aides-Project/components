import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { pointer, r2, type Store } from './r2.mts'
import { signed, signingKey, type Signer } from './sign.mts'
import { registered, requireThat, resolveSource, github, compare, type Source, type Candidate } from './sources.mts'
import { lifetime, packagePath, validatePayload, verify, type Payload } from './verify.mts'
import keys from './keys.json' with {type:'json'}

const week = lifetime / 2
const snapshot = (revision: number) => 'v1/snapshots/' + revision + '.json'
const timestamp = (time: number) => new Date(time).toISOString().replace(/\.\d{3}Z$/,'Z')

async function immutable(store: Store, path: string, bytes: Buffer) {
  const existing = await store.get(path)
  const created = !existing && await store.put(path,bytes)
  const stored = existing ?? await store.get(path)
  requireThat(stored?.bytes.equals(bytes),'Immutable object conflict at ' + path)
  await store.confirm(path,bytes,created)
}

export async function scan(sources: Source[], prior?: Payload, resolve = resolveSource) {
  const output: Candidate[] = []
  for (const item of prior?.entries ?? [])
    requireThat(sources.some(s => s.id === item.id),'Keep registration and record withdrawal for ' + item.id)
  // Serial reads bound upstream pressure. No writes until every source passes.
  const history = new Map(prior?.entries.map(entry => [entry.id,entry]))
  for (const source of sources) {
    const previous = history.get(source.id)
    try {
      const candidate = await resolve(source,previous)
      if (candidate) output.push(candidate)
      else if (previous) requireThat(source.withdrawnThrough && compare(source.withdrawnThrough,previous.version) >= 0,'Unplanned removal')
    } catch (cause) {
      throw new Error('Source ' + source.id + ' (previous ' + (previous?.version ?? 'none') + '): ' +
        (cause instanceof Error ? cause.message : 'verification failed'),{cause})
    }
  }
  return output
}

function next(revision: number, candidates: Candidate[], now: number): Payload {
  const payload = {schemaVersion:1 as const,revision,issuedAt:timestamp(now),expiresAt:timestamp(now+lifetime),entries:candidates.map(c=>c.entry)}
  validatePayload(payload,now)
  return payload
}

// Only the publisher may inspect an expired origin pointer as audit evidence.
// Revalidate the entire signed document at the last instant of its validity.
// New deliveries still require a fresh source scan and a new signed revision.
function auditPointer(bytes: Buffer,keys: Record<string,string>,now: number) {
  try {
    return verify(bytes,keys,undefined,now)
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'Registry: expired') throw error
    const envelope = JSON.parse(bytes.toString('utf8'))
    const {expiresAt} = JSON.parse(Buffer.from(envelope.payload,'base64').toString('utf8'))
    const at = Date.parse(expiresAt)-1
    requireThat(at < now,'Invalid recovery time')
    return verify(bytes,keys,undefined,at)
  }
}

export async function publish(store: Store, signer: Signer, sources: Source[], resolve = resolveSource, clock = Date.now, assertCurrent = async () => {}) {
  for (let attempt=0; attempt<4; ++attempt) {
    const current = await store.get(pointer)
    const prior = current && auditPointer(current.bytes,signer.keys,clock())
    if (prior) {
      const backup = await store.get(snapshot(prior.payload.revision))
      requireThat(backup?.bytes.equals(current!.bytes),'Pointer does not match its snapshot')
      if (Date.parse(prior.payload.expiresAt) - clock() <= 3 * 86400_000)
        console.warn('::warning::Signed catalog expires at ' + prior.payload.expiresAt + ' UTC. Check source failures and renew immediately.')
    }
    const candidates = await scan(sources,prior?.payload,resolve)
    for (const {entry,runID,toolsCommit} of candidates)
      console.log(JSON.stringify({id:entry.id,version:entry.version,commit:entry.commit,runID,toolsCommit,size:entry.size,digest:entry.digest}))
    const now = clock()
    let revision = (prior?.payload.revision ?? 0) + 1
    const proposed = next(revision,candidates,now)
    // Legacy readers reject an entire v1 catalog containing an unknown adapter.
    // Keep the extension on independently signed development mirrors only.
    if (Object.hasOwn(keys,signer.keyId))
      requireThat(!proposed.entries.some(e=>e.capabilities.some(c=>c.adapter==='host')),
        'Host operations require a separately versioned production catalog')
    for (const {entry,zip} of candidates) await immutable(store,packagePath(entry),zip)
    if (current && prior && prior.keyId === signer.keyId && Date.parse(prior.payload.expiresAt) > now + week
      && isDeepStrictEqual(prior.payload.entries,proposed.entries)) {
      await store.confirm(pointer,current.bytes,false)
      return {changed:false,revision:prior.payload.revision,digest:prior.digest,expiresAt:prior.payload.expiresAt}
    }

    // An immutable snapshot may have survived an interrupted publication. Reuse
    // verified equivalent bytes or advance past the occupied slot, never replace.
    let document: Buffer | undefined
    for (let offset=0; offset<100; ++offset,++revision) {
      const existing = await store.get(snapshot(revision))
      if (!existing) {
        document = signed(next(revision,candidates,now),signer,now)
        break
      }
      try {
        const v = verify(existing.bytes,signer.keys,undefined,now)
        if (v.payload.revision === revision && v.keyId === signer.keyId && Date.parse(v.payload.expiresAt) > now + week
          && isDeepStrictEqual(v.payload.entries,proposed.entries)) {
          document = existing.bytes
          break
        }
      } catch { /* Keep the occupied slot for audit. */ }
    }
    requireThat(document,'Too many occupied snapshot slots, inspect the release history')
    const path = snapshot(revision)
    const created = await store.put(path,document)
    const stored = await store.get(path)
    if (!stored?.bytes.equals(document)) continue
    await store.confirm(path,document,created)
    const result = verify(document,signer.keys,prior && {revision:prior.payload.revision,digest:prior.digest},clock())
    await assertCurrent()
    if (!await store.put(pointer,document,current?.etag)) continue
    requireThat((await store.get(pointer))?.bytes.equals(document),'Concurrent pointer update')
    await store.confirm(pointer,document,true)
    return {changed:true,revision,digest:result.digest,expiresAt:result.payload.expiresAt}
  }
  throw new Error('Concurrent registry changes, retry from the new head')
}

async function main() {
  const [mode = '--check'] = process.argv.slice(2)
  const sources = registered()
  if (mode === '--check') {
    const old = JSON.parse(readFileSync(new URL('index-v1.json',import.meta.url),'utf8'))
    requireThat(isDeepStrictEqual(old,{schemaVersion:1,entries:[]}), 'Legacy unsigned index must remain frozen')
    console.log('Validated ' + sources.length + ' registrations')
    return
  }
  if (mode === '--verify') {
    const bytes = readFileSync(process.argv[3])
    const {payload,digest,keyId} = verify(bytes,keys)
    console.log(JSON.stringify({payload,digest,keyId},null,2))
    return
  }
  if (mode === '--scan') {
    const candidates = await scan(sources)
    next(1,candidates,Date.now())
    for (const {entry,runID,toolsCommit} of candidates) console.log(JSON.stringify({entry,runID,toolsCommit}))
    console.log('Verified ' + candidates.length + ' eligible packages')
    return
  }
  requireThat(mode === '--preflight' || mode === '--publish','Unknown operation')
  const signer = signingKey(process.env.REGISTRY_ED25519_PRIVATE_KEY)
  console.log('Signer matches reviewed public key ' + signer.keyId)
  if (mode === '--preflight') return
  const assertCurrent = async () => {
    const env = process.env
    requireThat(env.REGISTRY_ENABLED === 'true' && env.GITHUB_ACTIONS === 'true'
      && env.GITHUB_REPOSITORY === 'Aides-Project/components' && env.GITHUB_REPOSITORY_ID === '1497383246'
      && env.GITHUB_REF === 'refs/heads/main' && env.GITHUB_REF_PROTECTED === 'true'
      && ['schedule','repository_dispatch','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME ?? ''),
      'Publication requires the enabled protected main environment')
    const main = await github('/repos/Aides-Project/components/branches/main')
    requireThat(main.protected === true && main.commit?.sha === env.GITHUB_SHA,'Publisher changed, run the latest main')
  }
  await assertCurrent()
  const event = await publish(r2(),signer,sources,resolveSource,Date.now,assertCurrent)
  console.log(JSON.stringify(event))
  const notify = process.env.WEBSITE_DISPATCH_TOKEN
  if (event.changed && notify) {
    const result = await fetch('https://api.github.com/repos/Aides-Project/website/dispatches',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(15_000),
      headers:{Authorization:'Bearer '+notify,'Content-Type':'application/json'},
      body:JSON.stringify({event_type:'registry-published',client_payload:{revision:event.revision}})
    })
    if (result.status !== 204) console.warn('::warning::Website notification failed, retry website sync')
  }
}
if (import.meta.main) await main()
