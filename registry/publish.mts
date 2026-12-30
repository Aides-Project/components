import { isDeepStrictEqual } from 'node:util'
import { pointer, snapshot, type Store, type Stored } from './r2.mts'
import { signed, type Signer } from './sign.mts'
import { checkRetirement, legacyCompatible, requireThat, resolveChannels, compare, type Source, type Candidate, type SourcesByChannel } from './sources.mts'
import { lifetime, packagePath, validatePayload, verify, type Channel, type Payload, type Entry } from './verify.mts'

const channels = [1,2] as const
const week = lifetime / 2
const timestamp = (time: number) => new Date(time).toISOString().replace(/\.\d{3}Z$/,'Z')
type Head = {current:Stored, prior:ReturnType<typeof verify>}
type Heads = SourcesByChannel<Head>
type Plans = Record<Channel,Candidate[]>

export async function scan(sources: Source[], prior: SourcesByChannel<Payload> = {}, resolve = resolveChannels) {
  const plans: Plans = {1:[],2:[]}
  const history = new Map<string,SourcesByChannel<Entry>>()
  for (const channel of channels) {
    for (const entry of prior[channel]?.entries ?? []) {
      requireThat(sources.some(s => s.id === entry.id),'Keep registration and record withdrawal for ' + entry.id)
      history.set(entry.id,{...history.get(entry.id),[channel]:entry})
    }
  }
  // Complete both scans before writing anything. A revoked legacy release
  // must not be accidentally retained when the modern release survives.
  for (const source of sources) {
    const previous = history.get(source.id) ?? {}
    try {
      // Never send a retired identity to a resolver, including on renewal.
      if (source.retired !== undefined) {
        checkRetirement(source,previous)
        continue
      }
      const candidates = await resolve(source,previous)
      for (const channel of channels) {
        const old = previous[channel], candidate = candidates[channel]
        if (candidate) {
          const {entry} = candidate
          requireThat(entry.id === source.id && entry.repositoryID === source.repositoryID,'Source identity mismatch')
          requireThat(!source.paused && (!source.withdrawnThrough || compare(entry.version,source.withdrawnThrough)>0),'Withdrawn release')
          requireThat(channel === 2 || legacyCompatible(entry),'Incompatible v1 recommendation')
          plans[channel].push(candidate)
        } else if (old) {
          requireThat(source.withdrawnThrough && compare(source.withdrawnThrough,old.version) >= 0,'Unplanned removal')
        }
      }
    } catch (cause) {
      throw new Error('Source ' + source.id + ' (previous v1 ' + (previous[1]?.version ?? 'none') +
        ', v2 ' + (previous[2]?.version ?? 'none') + '): ' + (cause instanceof Error ? cause.message : 'verification failed'),{cause})
    }
  }
  return plans
}

function next(channel: Channel, revision: number, candidates: Candidate[], now: number): Payload {
  const payload = {schemaVersion:channel,revision,issuedAt:timestamp(now),expiresAt:timestamp(now+lifetime),entries:candidates.map(c=>c.entry)}
  validatePayload(payload,now,channel)
  return payload
}

// Expired bytes are usable only as publisher history, never for delivery.
function auditPointer(channel: Channel,bytes: Buffer,keys: Record<string,string>,now: number) {
  try {
    return verify(bytes,keys,undefined,now,channel)
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'Registry: expired') throw error
    const envelope = JSON.parse(bytes.toString('utf8'))
    const {expiresAt} = JSON.parse(Buffer.from(envelope.payload,'base64').toString('utf8'))
    const at = Date.parse(expiresAt)-1
    requireThat(at < now,'Invalid recovery time')
    return verify(bytes,keys,undefined,at,channel)
  }
}

export async function readHeads(store: Pick<Store,'get'>, keys: Record<string,string>, now: number, requireLegacy = true) {
  const heads: Heads = {}
  for (const channel of channels) {
    const current = await store.get(pointer(channel))
    if (!current) {
      requireThat(channel !== 1 || !requireLegacy,'Missing production v1 pointer')
      continue
    }
    const prior = auditPointer(channel,current.bytes,keys,now)
    const backup = await store.get(snapshot(channel,prior.payload.revision))
    requireThat(backup?.bytes.equals(current.bytes),'Pointer does not match its snapshot')
    if (Date.parse(prior.payload.expiresAt) - now <= 3 * 86400_000)
      console.warn('::warning::Signed catalog v' + channel + ' expires at ' + prior.payload.expiresAt + ' UTC. Check source failures and renew immediately.')
    heads[channel] = {current,prior}
  }
  return heads
}

export async function prepare(heads: Heads, sources: Source[], resolve = resolveChannels, clock = Date.now) {
  const plans = await scan(sources,{1:heads[1]?.prior.payload,2:heads[2]?.prior.payload},resolve)
  for (const channel of channels) {
    next(channel,(heads[channel]?.prior.payload.revision ?? 0)+1,plans[channel],clock())
    for (const {entry,runID,toolsCommit} of plans[channel])
      console.log(JSON.stringify({channel,id:entry.id,version:entry.version,commit:entry.commit,runID,toolsCommit,size:entry.size,digest:entry.digest}))
  }
  return plans
}

async function immutable(store: Store, path: string, bytes: Buffer) {
  const existing = await store.get(path)
  const created = !existing && await store.put(path,bytes)
  const stored = existing ?? await store.get(path)
  requireThat(stored?.bytes.equals(bytes),'Immutable object conflict at ' + path)
  await store.confirm(path,bytes,created)
}

async function stage(channel: Channel, head: Head|undefined, candidates: Candidate[], store: Store, signer: Signer, now: number) {
  const prior = head?.prior
  let revision = (prior?.payload.revision ?? 0) + 1
  const proposed = next(channel,revision,candidates,now)
  const reusable = (v: ReturnType<typeof verify>) => v.keyId === signer.keyId &&
    Date.parse(v.payload.expiresAt) > now + week && isDeepStrictEqual(v.payload.entries,proposed.entries)
  if (head && reusable(head.prior)) {
    await store.confirm(pointer(channel),head.current.bytes,false)
    return {channel,changed:false,document:head.current.bytes}
  }
  // Reuse matching interrupted snapshots. Never replace an occupied slot.
  for (let offset=0; offset<100; ++offset,++revision) {
    const path = snapshot(channel,revision)
    const existing = await store.get(path)
    let document: Buffer
    if (existing) {
      try {
        const v = verify(existing.bytes,signer.keys,undefined,now,channel)
        if (v.payload.revision !== revision || !reusable(v)) continue
        document = existing.bytes
      } catch { continue }
    } else {
      document = signed(next(channel,revision,candidates,now),signer,now)
    }
    const created = !existing && await store.put(path,document)
    if (!(await store.get(path))?.bytes.equals(document)) return
    await store.confirm(path,document,created)
    return {channel,changed:true,document}
  }
  throw new Error('Too many occupied snapshot slots, inspect the release history')
}

type Event = {schemaVersion:Channel,changed:boolean,revision:number,digest:string,expiresAt:string}
export async function publish(store: Store, signer: Signer, sources: Source[], resolve = resolveChannels,
  clock = Date.now, assertCurrent = async () => {}, options = {v2:true,requireLegacy:false}) {
  const active: readonly Channel[] = options.v2 ? channels : [1]
  retry: for (let attempt=0; attempt<4; ++attempt) {
    const heads = await readHeads(store,signer.keys,clock(),options.requireLegacy)
    const plans = await prepare(heads,sources,resolve,clock)
    const packages = new Map<string,Buffer>()
    for (const channel of active) for (const {entry,zip} of plans[channel]) {
      const path = packagePath(entry)
      requireThat(!packages.has(path) || packages.get(path)!.equals(zip),'Cross-channel package conflict')
      packages.set(path,zip)
    }
    await assertCurrent()
    for (const [path,zip] of packages) await immutable(store,path,zip)
    const staged = []
    for (const channel of active) {
      const result = await stage(channel,heads[channel],plans[channel],store,signer,clock())
      if (!result) continue retry
      staged.push(result)
    }
    // Conditional pointer updates are independent. If interrupted between
    // commits, retry from both actual heads and reuse the confirmed snapshot.
    const events: Event[] = []
    for (const {channel,document,changed} of staged) {
      const head = heads[channel], prior = head?.prior
      const {payload,digest} = verify(document,signer.keys,prior && {
        schemaVersion:channel,revision:prior.payload.revision,digest:prior.digest
      },clock(),channel)
      const path = pointer(channel)
      if (changed) {
        await assertCurrent()
        if (!await store.put(path,document,head?.current.etag)) continue retry
        requireThat((await store.get(path))?.bytes.equals(document),'Concurrent pointer update')
        await store.confirm(path,document,true)
      }
      events.push({schemaVersion:channel,changed,revision:payload.revision,digest,expiresAt:payload.expiresAt})
    }
    return events
  }
  throw new Error('Concurrent registry changes, retry from the new head')
}
