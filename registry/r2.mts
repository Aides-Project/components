import { createHmac, createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { Channel } from './verify.mts'
import { bounded, requireThat } from './sources.mts'

export const pointer = (channel: Channel) => 'v' + channel + '/index.json'
export const snapshot = (channel: Channel, revision: number) => 'v' + channel + '/snapshots/' + revision + '.json'
const isPointer = (path: string) => path === pointer(1) || path === pointer(2)
const validCondition = (path: string, etag: string) => isPointer(path)
  && typeof etag === 'string' && /^"[A-Za-z0-9._-]{1,128}"$/.test(etag)
const bucket = 'aides-registry'
export const origin = 'https://registry.aides.dev/'
export type Stored = {bytes:Buffer, etag:string}
export interface Store {
  get(path: string): Promise<Stored|undefined>
  put(path: string, bytes: Buffer, etag?: string): Promise<boolean>
  confirm(path: string, expected: Buffer, changed: boolean): Promise<void>
}

function hmac(key: string|Buffer, message: string) {
  return createHmac('sha256',key).update(message).digest()
}
function hash(value: Buffer|string) {
  return createHash('sha256').update(value).digest('hex')
}
function objectType(path: string) {
  return path.endsWith('.zip') ? 'application/zip' : 'application/json'
}

// Only GET and conditional PUT on the dedicated bucket are supported. All
// signed paths are ASCII unreserved characters plus literal separators.
export function signedRequest(path: string, body: Buffer|undefined, etag: string|undefined,
  account: string, access: string, secret: string, now = new Date()) {
  requireThat(/^[0-9a-f]{32}$/.test(account) && access && secret, 'Missing R2 access')
  requireThat(/^(v[12]\/(index|snapshots\/[1-9]\d*)\.json|packages\/[a-z][a-z0-9_-]*\/[0-9]+\.[0-9]+\.[0-9]+\/[a-z0-9_.-]+\.zip)$/.test(path),
    'Unexpected object key')
  const host = account + '.r2.cloudflarestorage.com', uri = '/' + bucket + '/' + path
  const date = now.toISOString().replace(/[:-]|\.\d{3}/g,''), day = date.slice(0,8)
  const method = body ? 'PUT' : 'GET'
  const payload = hash(body ?? '')
  const headers: Record<string,string> = {'host':host,'x-amz-date':date,'x-amz-content-sha256':payload}
  if (body) {
    headers['content-type'] = objectType(path)
    headers['cache-control'] = isPointer(path) ? 'public, max-age=60, must-revalidate' : 'public, max-age=31536000, immutable'
    if (etag !== undefined) {
      // ETags are opaque. Preserve a single quoted strong validator byte for byte.
      requireThat(validCondition(path,etag),'Invalid pointer condition')
      headers['if-match'] = etag
    } else headers['if-none-match'] = '*'
  }
  const names = Object.keys(headers).sort(), signed = names.join(';')
  const canonical = [method,uri,'',names.map(name => name + ':' + headers[name] + '\n').join(''),signed,payload].join('\n')
  const scheme = 'AWS4-HMAC-SHA256', scope = day + '/auto/s3/aws4_request'
  const message = [scheme,date,scope,hash(canonical)].join('\n')
  const key = hmac(hmac(hmac(hmac('AWS4'+secret,day),'auto'),'s3'),'aws4_request')
  const signature = hmac(key,message).toString('hex')
  headers.authorization = scheme + ' Credential=' + access + '/' + scope + ', SignedHeaders=' + signed + ', Signature=' + signature
  return {url:'https://' + host + uri,method,headers}
}

// Keep Actions annotations independent of response bodies, headers and credentials.
function storageFailure(reason: 'Weak pointer condition' | 'Invalid pointer condition' |
    'Object read failed' | 'Object write failed', status?: number): never {
  const message = reason + (status !== undefined && Number.isInteger(status) && status >= 100 && status <= 599
    ? ' (' + status + ')' : '')
  if (process.env.GITHUB_ACTIONS === 'true') console.error('::error::Registry storage: ' + message)
  throw new Error(message)
}

export function r2(): Store {
  const {R2_ACCESS_KEY_ID:access, R2_SECRET_ACCESS_KEY:secret, CLOUDFLARE_ACCOUNT_ID:account,
    CLOUDFLARE_ZONE_ID:zone,CACHE_PURGE_TOKEN:token} = process.env
  requireThat(access && secret && account,'Missing R2 credentials')
  const request = async (path: string, bytes?: Buffer, etag?: string) => {
    const {url,method,headers} = signedRequest(path,bytes,etag,account,access,secret)
    // Negotiating compression can turn the validator into a weak one.
    // Request the original representation instead of stripping a W/ prefix.
    if (method === 'GET' && isPointer(path)) headers['accept-encoding'] = 'identity'
    return fetch(url, {method,headers,body:bytes ? new Uint8Array(bytes) : undefined,signal:AbortSignal.timeout(45_000),redirect:'error'})
  }
  return {
    async get(path) {
      const response = await request(path)
      if (response.status === 404) {
        const error = await bounded(response,8192)
        requireThat(error.toString().includes('<Code>NoSuchKey</Code>'),'Unknown R2 lookup failure')
        return
      }
      const etag = response.headers.get('etag')
      if (response.status !== 200 || !etag) storageFailure('Object read failed',response.status)
      return {bytes:await bounded(response),etag}
    },
    async put(path,bytes,etag) {
      if (etag !== undefined) {
        if (typeof etag === 'string' && etag.startsWith('W/')) storageFailure('Weak pointer condition')
        if (!validCondition(path,etag)) storageFailure('Invalid pointer condition')
      }
      const response = await request(path,bytes,etag)
      await response.body?.cancel()
      if (response.status === 412) return false
      if (response.status !== 200) storageFailure('Object write failed',response.status)
      return true
    },
    async confirm(path,expected,changed) {
      if (changed && token && zone) {
        requireThat(/^[a-f0-9]{32}$/.test(zone),'Invalid cache zone')
        const response = await fetch('https://api.cloudflare.com/client/v4/zones/' + zone + '/purge_cache',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(20_000),
          headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({files:[origin+path]})
        })
        requireThat(response.ok && (await response.json() as any).success === true,'Targeted cache refresh failed')
      }
      // A cached pointer or an earlier public 404 may outlive an origin PUT.
      for (const seconds of [0,5,15,45,60,60,60,60]) {
        if (seconds) await delay(seconds * 1000)
        const response = await fetch(origin + path,{redirect:'error',signal:AbortSignal.timeout(30_000)})
        if (response.status === 404) { await response.body?.cancel(); continue }
        requireThat(response.status === 200 && response.headers.get('content-type')?.split(';')[0] === objectType(path),'Invalid public object response')
        const bytes = await bounded(response)
        if (bytes.equals(expected)) return
        requireThat(isPointer(path),'Public immutable object mismatch')
      }
      throw new Error('Public read-back failed at ' + path)
    }
  }
}
