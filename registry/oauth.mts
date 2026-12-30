// Independent of the v1/v2 catalog revisions. Never derive a key, registration
// or trusted predecessor from a component or from the proposed snapshot.
import { lstatSync, readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { unzip } from '../cli/lib/archive.mts'
import { validate } from '../cli/lib/validator.mts'
import { matchOAuthProfile, parseOAuthSnapshot, type OAuthServiceSnapshot } from '../cli/lib/oauth.mts'
import { describe } from './package.mts'
import { signedEnvelope, type Signer } from './sign.mts'
import { compare, registered, requireThat, type Source } from './sources.mts'
import { packagePath, verify, verifyEnvelope } from './verify.mts'

export const oauthPointer = 'oauth/v1/index.json'
type Keys = Record<string,string>
const maximumEnvelope = 2 << 20

export function readOAuthFile(file:string, maximum = maximumEnvelope) {
  const info = lstatSync(file)
  requireThat(info.isFile() && info.size <= maximum,'Expected a bounded regular OAuth file')
  return readFileSync(file)
}

function authenticated(document: Uint8Array, keys: Keys) {
  requireThat(document.byteLength <= maximumEnvelope,'Oversized OAuth envelope')
  try {
    const {bytes,digest,keyId} = verifyEnvelope(document,keys)
    return {payload:parseOAuthSnapshot(bytes),digest,keyId}
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('Malformed OAuth envelope')
    throw error
  }
}

function checkUpdate(payload: OAuthServiceSnapshot, now: number, prior?: OAuthServiceSnapshot) {
  requireThat(Number.isFinite(now) && Date.parse(payload.issuedAt) <= now + 300_000,'OAuth issued in future')
  requireThat(Date.parse(payload.expiresAt) > now,'OAuth expired')
  if (!prior) return
  requireThat(payload.schemaVersion >= prior.schemaVersion,'OAuth schema downgrade')
  requireThat(payload.revision >= prior.revision,'OAuth snapshot rollback')
  const profiles = new Map(payload.profiles.map(p=>[p.id,p]))
  for (const old of prior.profiles) {
    const next = profiles.get(old.id)
    requireThat(next,'Keep disabled and withdrawn OAuth profiles')
    // A mixed v2 snapshot must not silently drop the action-level restrictions
    // on an existing service, even if the issuer increments both revisions.
    requireThat(!('actions' in old) || 'actions' in next,'OAuth profile downgrade')
    requireThat(next.revision > old.revision || isDeepStrictEqual(old,next),'OAuth profile rollback or revision conflict')
  }
}

// Pass the complete last accepted envelope. An expired predecessor remains
// a signed rollback floor but can never be returned as a usable result.
export function verifyOAuth(document: Uint8Array, keys: Keys, previous?: Uint8Array, now = Date.now()) {
  const current = authenticated(document,keys)
  const prior = previous && authenticated(previous,keys)
  checkUpdate(current.payload,now,prior?.payload)
  if (prior && prior.payload.revision === current.payload.revision)
    requireThat(current.digest === prior.digest,'OAuth snapshot revision conflict')
  return current
}

type Input = {
  previous?: Uint8Array
  catalog?: Uint8Array
  packages?: ReadonlyMap<string,Buffer>
}

function checkRegistrations(payload: OAuthServiceSnapshot, sources: readonly Source[], input: Input, keys: Keys, now: number) {
  const entries = payload.profiles.some(p=>p.status === 'active') && input.catalog
    ? verify(input.catalog,keys,undefined,now,2).payload.entries : []
  const validated = new Map<string,ReturnType<typeof validate>>()
  for (const profile of payload.profiles) {
    const source = sources.find(s=>s.id === profile.component)
    requireThat(source && source.repositoryID === profile.repositoryID,'Unregistered OAuth source')
    // Revocation must remain possible after a repository or release is paused.
    if (profile.status !== 'active') continue
    const entry = entries.find(e=>e.id === source.id)
    requireThat(entry && entry.repositoryID === source.repositoryID && entry.category === source.category
      && entry.ownerID === profile.ownerID && entry.repository === profile.repository,'OAuth catalog source mismatch')
    requireThat(!source.retired && !source.paused && (!source.withdrawnThrough || compare(entry.version,source.withdrawnThrough)>0),
      'Retired, paused or withdrawn OAuth source')
    let component = validated.get(source.id)
    if (!component) {
      const zip = input.packages?.get(packagePath(entry))
      requireThat(zip && isDeepStrictEqual(describe(zip,entry),entry),'OAuth catalog package mismatch')
      component = validate(unzip(zip))
      validated.set(source.id,component)
    }
    matchOAuthProfile(profile,component,entry)
  }
}

// Give the protected signer the last audited OAuth head and current v2
// catalog, independently of the proposed bytes. Local mirrors inject their
// own synthetic registrations and use an unrelated, ephemeral trust root.
export function signedOAuth(bytes: Buffer, signer: Signer, input: Input, now = Date.now(), sources = registered()) {
  const payload = parseOAuthSnapshot(bytes)
  const prior = input.previous && authenticated(input.previous,signer.keys)
  checkUpdate(payload,now,prior?.payload)
  requireThat(prior ? payload.revision > prior.payload.revision : payload.revision === 1,
    'OAuth signing requires the previous head or a first revision')
  checkRegistrations(payload,sources,input,signer.keys,now)
  const document = signedEnvelope(bytes,signer)
  verifyOAuth(document,signer.keys,input.previous,now)
  return document
}
