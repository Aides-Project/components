// Dependency-free Node verifier shared by publishers and static consumers.
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto'

export type Capability = {
  connector: string, operation: string, adapter: string, effects: string[],
  availability: string[], resources: string[], connection?: string,
  destination?: string, program?: string
}
export type Entry = {
  id: string, name: string, description: string, category: string, repository: string,
  ownerID: number, repositoryID: number, version: string, minAidesVersion: string,
  filename: string, digest: string, commit: string, size: number, license?: string,
  entries: {kind: string, id: string}[], capabilities: Capability[]
}
export type Channel = 1 | 2
export type Payload = {
  schemaVersion: Channel, revision: number, issuedAt: string, expiresAt: string, entries: Entry[]
}
export type Watermark = {schemaVersion?: Channel, revision: number, digest: string}
export const limit = 5 * 1024 * 1024
export const ownerID = 368857922
export const lifetime = 14 * 86400_000
export const idPattern = /^[a-z][a-z0-9_-]{0,63}$/
export const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const hashPattern = /^[0-9a-f]{64}$/
const commitPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
type Fields = Record<string, unknown>

function check(value: unknown, reason: string): asserts value {
  if (!value) throw new Error('Registry: ' + reason)
}
function fields(value: unknown, required: string, optional = ''): asserts value is Fields {
  check(value && typeof value === 'object' && !Array.isArray(value), 'expected object')
  const keys = required.split(' '), allowed = [...keys, ...optional.split(' ').filter(Boolean)]
  check(keys.every(k => Object.hasOwn(value,k)) && Object.keys(value).every(k => allowed.includes(k)), 'unexpected fields')
}
function string(value: unknown, pattern?: RegExp): asserts value is string {
  check(typeof value === 'string' && value.trim() && (!pattern || pattern.test(value)), 'invalid string')
}
function integer(value: unknown, maximum = Number.MAX_SAFE_INTEGER): asserts value is number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= maximum, 'invalid integer')
}
function choices(values: unknown, options?: string[]) {
  check(Array.isArray(values) && (!options || values.length) && new Set(values).size === values.length, 'invalid list')
  for (const value of values) {
    string(value,idPattern)
    check(!options || options.includes(value), 'unknown value')
  }
}
function timestamp(value: unknown) {
  string(value,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
  const time = Date.parse(value)
  check(Number.isFinite(time) && new Date(time).toISOString().replace('.000Z','Z') === value, 'invalid date')
  return time
}
function decode(data: unknown, length?: number) {
  string(data)
  const bytes = Buffer.from(data, 'base64')
  check(bytes.toString('base64') === data && (!length || bytes.length === length), 'invalid Base64')
  return bytes
}

// JSON.parse validates syntax. Tokenize the original text so duplicate keys
// (including escaped keys) and unsafe numeric literals cannot be normalized away.
// Start numbers on a digit (or minus and digit), never the e of true/false.
export function parseRegistryJSON(bytes: Uint8Array): unknown {
  check(bytes.byteLength <= limit, 'too large')
  const input = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
  const parsed = JSON.parse(input)
  const stack: Set<string>[] = []
  for (const [token] of input.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]|-?\d[0-9.eE+-]*/g)) {
    if (token === '{' || token === '[') {
      stack.push(new Set())
      check(stack.length <= 16,'excessive nesting')
    } else if (token === '}' || token === ']') stack.pop()
    else if (token.startsWith('"')) {
      const key = token.endsWith(':')
      const value = JSON.parse(key ? token.slice(0,-1) : token)
      check(value.isWellFormed(), 'unpaired surrogate')
      if (key) {
        const keys = stack.at(-1)!
        check(!keys.has(value), 'duplicate field')
        keys.add(value)
      }
    } else check(/^\d+$/.test(token) && Number.isSafeInteger(Number(token)), 'invalid numeric literal')
  }
  return parsed
}
function validateEntry(item: unknown, channel: Channel): asserts item is Entry {
  fields(item,'id name description category repository ownerID repositoryID version minAidesVersion filename digest commit size entries capabilities','license')
  string(item.id,idPattern)
  string(item.name)
  check(typeof item.description === 'string','invalid description')
  if ('license' in item) string(item.license)
  string(item.category,idPattern)
  check(item.repository === 'Aides-Project/comp-' + item.id && item.ownerID === ownerID,'unexpected owner or path')
  integer(item.repositoryID)
  for (const value of [item.version,item.minAidesVersion]) {
    string(value,versionPattern)
    check(value.split('.').every(n => Number.isSafeInteger(Number(n))),'version out of range')
  }
  check(item.filename === item.id + '-' + item.version + '.zip','invalid filename')
  string(item.digest,hashPattern)
  string(item.commit,commitPattern)
  integer(item.size,limit)
  check(Array.isArray(item.entries) && item.entries.length && Array.isArray(item.capabilities),'invalid entries')
  const entries = new Set<string>(), operations = new Set<string>()
  for (const entry of item.entries) {
    fields(entry,'kind id')
    string(entry.kind,/^(connector|skill|view|widget)$/)
    string(entry.id,idPattern)
    const key = entry.kind + ':' + entry.id
    check(!entries.has(key),'duplicate entry')
    entries.add(key)
  }
  for (const cap of item.capabilities) {
    fields(cap,'connector operation effects availability adapter resources','connection destination program')
    string(cap.connector,idPattern)
    string(cap.operation,idPattern)
    const key = cap.connector + ':' + cap.operation
    check(entries.has('connector:' + cap.connector) && !operations.has(key),'invalid operation reference')
    operations.add(key)
    string(cap.adapter,/^(http|storage|files|javascript|cli|mcp|browser|host)$/)
    if (cap.adapter==='host') {
      check(channel === 2,'host operations require catalog v2')
      const [major,minor] = (item.minAidesVersion as string).split('.').map(Number)
      check(major>0 || minor>=8,'host operations require 0.8.0')
    }
    choices(cap.effects,['read','create','update','delete','execute','outbound'])
    choices(cap.availability,['agent','view','widget','automation','script'])
    choices(cap.resources)
    if ('connection' in cap) string(cap.connection,idPattern)
    if ('program' in cap) string(cap.program,/^(?:\/bin\/(?:ls|pwd)|[A-Za-z0-9][A-Za-z0-9._-]{0,127})$/)
    if ('destination' in cap) {
      string(cap.destination,/^https:\/\/[a-z0-9.-]+$/)
      const url = new URL(cap.destination)
      check(url.origin === cap.destination && url.host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)), 'invalid destination')
    }
  }
}
export function validatePayload(value: unknown, now: number, channel: Channel = 1): asserts value is Payload {
  fields(value,'schemaVersion revision issuedAt expiresAt entries')
  check((channel === 1 || channel === 2) && value.schemaVersion === channel && Array.isArray(value.entries),'invalid schema')
  integer(value.revision)
  const start = timestamp(value.issuedAt), end = timestamp(value.expiresAt)
  check(end > start && end - start <= lifetime,'invalid validity period')
  check(Number.isFinite(now) && start <= now + 300_000, 'issued in future, check clock')
  check(end > now,'expired')
  let last = ''
  const repos = new Set<number>()
  for (const item of value.entries) {
    validateEntry(item,channel)
    check(item.id > last && !repos.has(item.repositoryID), 'duplicate or unsorted entry')
    last = item.id
    repos.add(item.repositoryID)
  }
}

// Only authenticates bytes. Each consumer must pin its own payload kind,
// schema, validity window and revision history before trusting those bytes.
export function verifyEnvelope(document: Uint8Array, keys: Record<string,string>) {
  const envelope = parseRegistryJSON(document)
  fields(envelope,'keyId payload signature')
  const {keyId} = envelope
  string(keyId,idPattern)
  check(Object.hasOwn(keys,keyId),'unknown key')
  const raw = decode(keys[keyId],32)
  const key = createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:raw.toString('base64url')},format:'jwk'})
  const bytes = decode(envelope.payload)
  check(verifySignature(null,bytes,key,decode(envelope.signature,64)), 'signature failed')
  return {bytes,keyId,digest:createHash('sha256').update(bytes).digest('hex')}
}

export function verify(document: Uint8Array, keys: Record<string,string>, previous?: Watermark, now = Date.now(), channel: Channel = 1) {
  const {bytes,keyId,digest} = verifyEnvelope(document,keys)
  const payload = parseRegistryJSON(bytes)
  validatePayload(payload,now,channel)
  if (previous) {
    check((previous.schemaVersion === undefined ? 1 : previous.schemaVersion) === channel,'wrong watermark channel')
    integer(previous.revision)
    string(previous.digest,hashPattern)
    check(payload.revision > previous.revision || (payload.revision === previous.revision && digest === previous.digest),'rollback or revision conflict')
  }
  return {payload,digest,keyId}
}

export function packagePath(item: Entry) {
  validateEntry(item,2)
  return 'packages/' + item.id + '/' + item.version + '/' + item.filename
}
