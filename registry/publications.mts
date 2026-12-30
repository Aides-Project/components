// Read-only public evidence for display. No signer, deployment credentials,
// user-provided repositories, package scripts or release assets are involved.
import {appendFileSync, readFileSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {sha256} from '../cli/lib/archive.mts'
import {bounded, compare, github, registered, requireThat, type Source} from './sources.mts'
import {origin, pointer, snapshot} from './r2.mts'
import {describe} from './package.mts'
import {verify, verifyEnvelope, parseRegistryJSON, validatePayload, idPattern, packagePath, type Channel, type Entry} from './verify.mts'
import {activationReceipts} from './publication-runs.mjs'
import trusted from './keys.json' with {type:'json'}

export type Publication = Entry & {current:boolean, publishedAt?:string, withdrawn?:boolean, paused?:boolean}
export type Receipt = {schemaVersion:Channel,revision:number,digest:string,publishedAt:string,runID:number}
type Options = {
  request?:typeof fetch, get?:typeof github, keys?:Record<string,string>, now?:number,
  sources?:Source[], receipts?:Receipt[], component?:string
}

function reviewed() {
  return parseRegistryJSON(readFileSync(new URL('./publications.json',import.meta.url))) as Receipt[]
}
const timestamp = (time:number) => new Date(time).toISOString().replace('.000Z','Z')
function history(receipts:Receipt[], now:number) {
  const channels:Record<Channel,Receipt[]> = {1:[],2:[]}
  for (const item of receipts) {
    const {schemaVersion,revision,digest,publishedAt,runID} = item
    const time = Date.parse(publishedAt)
    requireThat((schemaVersion === 1 || schemaVersion === 2) && Number.isSafeInteger(revision) && revision > 0 &&
      /^[a-f0-9]{64}$/.test(digest) && Number.isSafeInteger(runID) && runID > 0 &&
      time <= now && timestamp(time) === publishedAt, 'Invalid activation receipt')
    channels[schemaVersion].push(item)
  }
  for (const list of Object.values(channels)) {
    list.sort((a,b)=>a.revision-b.revision)
    for (let i=1;i<list.length;i++)
      requireThat(list[i].revision > list[i-1].revision && list[i].publishedAt >= list[i-1].publishedAt,
        'Duplicate or unordered activation receipts')
  }
  return channels
}

async function download(request:typeof fetch,path:string) {
  const response = await request(origin+path,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(30_000)})
  requireThat(response.status === 200,'Public registry lookup failed at ' + path + ' (' + response.status + ')')
  return {bytes:await bounded(response),modified:Date.parse(response.headers.get('last-modified') ?? '')}
}

async function head(channel:Channel,request:typeof fetch,keys:Record<string,string>,now:number,last?:Receipt) {
  const {bytes,modified} = await download(request,pointer(channel))
  const {payload,digest} = verify(bytes,keys,last,now,channel)
  const archive = await download(request,snapshot(channel,payload.revision))
  requireThat(archive.bytes.equals(bytes),'Public pointer does not match snapshot')
  return {payload,digest,bytes,modified}
}

// Called without signing, storage or GitHub credentials after --publish.
// Only changed pointers are evidence of a new activation by THIS run.
export async function publicReceipts(events:unknown,runID:number,{request=fetch,keys=trusted,now=Date.now()}:Options={}) {
  requireThat(Array.isArray(events) && events.length <= 2,'Invalid publication events')
  const receipts:Receipt[] = []
  for (const event of events) {
    if (event?.changed !== true) continue
    const channel = event.schemaVersion
    requireThat(channel === 1 || channel === 2,'Unexpected publication channel')
    const {payload,digest,modified} = await head(channel,request,keys,now)
    requireThat(payload.revision === event.revision && digest === event.digest &&
      modified >= Date.parse(payload.issuedAt) && modified <= now,'Changed pointer not publicly confirmed')
    receipts.push({schemaVersion:channel,revision:payload.revision,digest,publishedAt:timestamp(modified),runID})
  }
  history(receipts,now)
  return receipts
}

// A component repository's token may get only anonymous reads for another
// repository's Actions API. Narrow job searches to signed issue windows for
// distinct, previously unseen editions of that component. Staging a snapshot
// authorizes nothing. Its digest still needs a protected activation witness.
async function intervening(request:typeof fetch,get:typeof github,keys:Record<string,string>,now:number,
  component:string,channel:Channel,first:number,end:number,after:number) {
  const result:Receipt[] = []
  const known = new Set<string>()
  const hour = 3600000
  for (let revision=first;revision<end;revision++) {
    let at:number, digest:string, entry:Entry|undefined
    try {
      const document = await download(request,snapshot(channel,revision))
      const envelope = verifyEnvelope(document.bytes,keys)
      const payload = parseRegistryJSON(envelope.bytes)
      at = Date.parse((payload as {issuedAt:string})?.issuedAt)
      validatePayload(payload,at,channel)
      requireThat(payload.revision === revision && at <= now,'Invalid archive revision or date')
      digest = envelope.digest
      entry = payload.entries.find(item=>item.id === component)
    } catch {
      // Publication can legitimately skip an occupied, corrupt staging slot.
      // Revert to the independent job index. If it proves an activation of
      // that very slot, the full snapshot check below must still succeed.
      return (await activationReceipts({get,after,before:now})).filter(r=>
        r.schemaVersion === channel && r.revision >= first)
    }
    if (!entry) continue
    const key = entry.repositoryID + '/' + entry.version + '/' + entry.commit + '/' + entry.digest
    if (known.has(key)) continue
    const match = (r:Receipt)=>r.schemaVersion === channel && r.revision === revision
    // A fresh publication normally activates within a few minutes. The
    // publisher can also reuse a previously staged snapshot for seven days.
    const until = Math.min(now,at+hour)
    let receipt = (await activationReceipts({get,after:at,before:until})).find(match)
    if (!receipt && until < now) {
      receipt = (await activationReceipts({get,after:until,before:Math.min(now,at+168*hour)})).find(match)
    }
    if (receipt) {
      requireThat(receipt.digest === digest,'Activation receipt does not match signed history')
      known.add(key)
      result.push(receipt)
    }
  }
  return result
}

async function catalogs(request:typeof fetch, get:typeof github, keys:Record<string,string>, now:number,
  receipts:Receipt[],component?:string) {
  const pins = history(receipts,now)
  const channels = [1,2] as const
  const heads = await Promise.all(channels.map(c=>head(c,request,keys,now,pins[c].at(-1))))
  const gaps = heads.filter(({payload:p})=>p.revision > (pins[p.schemaVersion].at(-1)?.revision ?? 0)+1)
  if (component) {
    for (const {payload:{schemaVersion:c,revision}} of gaps) {
      const pin = pins[c].at(-1)
      const first = (pin?.revision ?? 0)+1, after = pin ? Date.parse(pin.publishedAt) : 0
      receipts = [...receipts,...await intervening(request,get,keys,now,component,c,first,revision,after)]
    }
  } else if (gaps.length) {
    // Only the public publisher's own successful jobs can fill an interval
    // between checkpoints. No orphaned snapshot qualifies by itself.
    const after = Math.min(...gaps.map(({payload:p})=>{
      const pin = pins[p.schemaVersion].at(-1)
      return pin ? Date.parse(pin.publishedAt) : 0
    }))
    const additional = await activationReceipts({get,after,before:now})
    receipts = [...receipts,...additional.filter(r=>r.revision > (pins[r.schemaVersion].at(-1)?.revision ?? 0))]
  }
  const proofs = history(receipts,now)
  const records:{entry:Entry,publishedAt?:string,live:boolean}[] = []
  for (const {payload,bytes,modified} of heads) {
    const channel = payload.schemaVersion
    let revision = 0
    for (const saved of proofs[channel]) {
      requireThat(saved.revision <= payload.revision,'Public registry revision rollback')
      const live = saved.revision === payload.revision
      const document = live ? bytes : (await download(request,snapshot(channel,saved.revision))).bytes
      const old = verify(document,keys,undefined,Date.parse(saved.publishedAt),channel)
      requireThat(old.payload.revision === saved.revision && old.digest === saved.digest && old.payload.issuedAt <= saved.publishedAt,
        'Activation receipt does not match signed history')
      for (const entry of old.payload.entries) records.push({entry,publishedAt:saved.publishedAt,live})
      revision = saved.revision
    }
    if (revision < payload.revision) {
      // A renewal's Last-Modified cannot date an older version. Do not guess
      // if there is a missing interval or no trustworthy pointer timestamp.
      const publishedAt = payload.revision === revision+1 && modified >= Date.parse(payload.issuedAt) && modified <= now
        ? timestamp(modified) : undefined
      for (const entry of payload.entries) records.push({entry,publishedAt,live:true})
    }
  }
  return {records,receipts}
}

export async function verifyReleaseTag(entry:Entry,get:typeof github) {
  const ref = await get('/git/ref/tags/v' + entry.version)
  requireThat(ref.ref === 'refs/tags/v' + entry.version, 'Missing release tag')
  let object = ref.object
  for (let depth = 0; depth < 8 && object?.type === 'tag'; depth++) {
    requireThat(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(object.sha), 'Invalid annotated tag')
    const tag = await get('/git/tags/' + object.sha)
    requireThat(tag.sha === object.sha, 'Annotated tag identity mismatch')
    object = tag.object
  }
  requireThat(object?.type === 'commit' && object.sha === entry.commit, 'Release tag moved')
}

async function verifyRepository(entry:Entry,get:typeof github) {
  const root = '/repos/' + entry.repository
  const repo = await get(root)
  requireThat(repo.id === entry.repositoryID && repo.full_name === entry.repository && repo.owner?.id === entry.ownerID &&
    repo.owner.type === 'Organization' && repo.private === false && repo.fork === false && repo.archived === false &&
    repo.is_template === false && repo.default_branch === 'main','Repository identity changed')
  requireThat((await get(root + '/branches/main')).protected === true,'Unprotected main')
}

export async function verifiedPublications({
  request=fetch, get=github, keys=trusted, now=Date.now(), sources=registered(), receipts=reviewed(), component
}:Options={}) {
  requireThat(component === undefined || idPattern.test(component),'Invalid selected component')
  const catalogsRead = await catalogs(request,get,keys,now,receipts,component)
  const newest = new Map<number,string>()
  const grouped = new Map<string,typeof catalogsRead.records>()
  for (const record of catalogsRead.records) {
    const {entry,live} = record
    if (component && entry.id !== component) continue
    const key = entry.repositoryID + '/v' + entry.version
    const old = newest.get(entry.repositoryID)
    if (live && (!old || compare(entry.version,old)>0)) newest.set(entry.repositoryID,entry.version)
    if (!grouped.has(key)) grouped.set(key,[])
    grouped.get(key)!.push(record)
  }
  const entries:Publication[] = [], problems:string[] = []
  const checked = new Map<number,Promise<void>>()
  for (const list of grouped.values()) {
    const {entry} = list[0]
    try {
      const source = sources.find(s=>s.id === entry.id)
      requireThat(source?.repositoryID === entry.repositoryID,'Unregistered or replaced source')
      requireThat(list.every(r=>r.entry.id === entry.id && r.entry.digest === entry.digest &&
        r.entry.commit === entry.commit && r.entry.size === entry.size &&
        isDeepStrictEqual({...r.entry,category:entry.category},entry)), 'Conflicting immutable package or commit')
      // Keep the signed history but freeze Release maintenance for retired
      // repositories. No remote tag, repository or ZIP is needed for a skip.
      if (source.retired) {
        requireThat(source.withdrawnThrough && compare(entry.version,source.withdrawnThrough)<=0,
          'Retirement floor below a published version')
        continue
      }
      if (!checked.has(entry.repositoryID)) checked.set(entry.repositoryID,verifyRepository(entry,get))
      await checked.get(entry.repositoryID)
      await verifyReleaseTag(entry,path=>get('/repos/' + entry.repository + path))
      const withdrawn = !!source.withdrawnThrough && compare(entry.version,source.withdrawnThrough)<=0
      // Emergency withdrawal can block the ZIP itself. A signed withdrawal
      // may annotate a matching existing record, never create a new Release.
      if (!withdrawn && !source.paused) {
        const {bytes} = await download(request,packagePath(entry))
        requireThat(bytes.length === entry.size && sha256(bytes) === entry.digest,'Package digest or size mismatch')
        requireThat(isDeepStrictEqual(describe(bytes,entry),entry),'Signed package projection mismatch')
      }
      const publishedAt = list.flatMap(r=>r.publishedAt ? [r.publishedAt] : []).sort()[0]
      const current = !withdrawn && !source.paused && newest.get(entry.repositoryID) === entry.version
      entries.push({...entry,current,...(publishedAt && {publishedAt}),...(withdrawn && {withdrawn:true}),
        ...(source.paused && {paused:true})})
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('GitHub access or rate limit')) throw error
      problems.push(entry.id + ' v' + entry.version + ': ' + (error instanceof Error ? error.message : 'Verification failed'))
    }
  }
  entries.sort((a,b)=>a.id.localeCompare(b.id,'en') || compare(a.version,b.version))
  return {entries,problems,receipts:catalogsRead.receipts}
}

export async function receiptJob(env:NodeJS.ProcessEnv,options:Options={}) {
  const {REGISTRY_CHANGES,GITHUB_RUN_ID,GITHUB_OUTPUT} = env
  requireThat(REGISTRY_CHANGES && GITHUB_OUTPUT,
    'Expected --receipts in the public read-back job')
  // Publisher job metadata contains boolean change flags, unlike the strict
  // numeric-only catalog format. It never supplies registry URLs or keys.
  const records = await publicReceipts(JSON.parse(REGISTRY_CHANGES),Number(GITHUB_RUN_ID),options)
  for (const {schemaVersion:c,revision,digest,publishedAt} of records) {
    appendFileSync(GITHUB_OUTPUT,'proofV' + c + '=v' + c + '/r' + revision + '/' + digest + '/' + publishedAt + '\n')
  }
  return records
}

if (import.meta.main) {
  requireThat(process.argv.length===3 && process.argv[2] === '--receipts','Expected --receipts')
  console.log(JSON.stringify(await receiptJob(process.env),null,2))
}
