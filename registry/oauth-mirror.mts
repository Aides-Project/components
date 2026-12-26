// Offline test fixture generator. Never reads signing credentials, writes a
// private key, publishes a registration or changes either public catalog.
import { generateKeyPairSync } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { archive, sha256 } from '../cli/lib/archive.mts'
import { parseOAuthSnapshot, type OAuthServiceSnapshot } from '../cli/lib/oauth.mts'
import { oauthPointer, readOAuthFile, signedOAuth } from './oauth.mts'
import { describe } from './package.mts'
import { signed, signingKey } from './sign.mts'
import { requireThat, type Source } from './sources.mts'
import { idPattern, ownerID, packagePath, parseRegistryJSON } from './verify.mts'

const timestamp = (now:number) => new Date(now).toISOString().replace(/\.\d{3}Z$/,'Z')
function syntheticSource(bytes:Buffer):Source {
  const data = parseRegistryJSON(bytes)
  requireThat(data && typeof data === 'object' && !Array.isArray(data),'Invalid synthetic registration')
  const source = data as Record<string,unknown>
  const {id,category,repositoryID} = source
  requireThat(Object.keys(source).every(k=>['id','category','repositoryID','repository','ownerID'].includes(k))
    && typeof id === 'string' && idPattern.test(id) && typeof category === 'string' && idPattern.test(category)
    && typeof repositoryID === 'number' && Number.isSafeInteger(repositoryID) && repositoryID > 0
    && (!('repository' in source) || source.repository === 'Aides-Project/comp-'+id)
    && (!('ownerID' in source) || source.ownerID === ownerID),'Unexpected synthetic registration')
  return {id,category,repositoryID}
}

function series(initial:OAuthServiceSnapshot):OAuthServiceSnapshot[] {
  const first = initial.profiles[0]
  const name = first.name === 'Preview' ? 'Preview 2' : 'Preview'
  // Keep every local scope referenced by an action. Change one remote
  // mapping and let the synthetic provider enforce the narrower grant.
  const alias = 'actions' in first ? first.actions[0].scopes[0] : 'read'
  const used = new Set(Object.values(first.scopes))
  let scope = 'items.summary'
  for (let i=0; used.has(scope); i++) scope = 'items.preview'+(i || '')
  return [1,2,3,4,5].map(revision=>{
    const snapshot = structuredClone(initial)
    const profile = snapshot.profiles[0]
    snapshot.revision = profile.revision = revision
    if (revision >= 2 && revision <= 4) profile.name = name
    if (revision === 3 || revision === 4) profile.scopes = {...profile.scopes,[alias]:scope}
    if (revision === 4) profile.status = 'withdrawn'
    return snapshot
  })
}

function mirror(payload:Buffer,registration:Buffer,zip:Buffer,includeSeries:boolean) {
  const initial = parseOAuthSnapshot(payload)
  requireThat(initial.revision===1 && initial.profiles.length===1 && initial.profiles[0].revision===1
    && initial.profiles[0].status==='active','Expected one active test profile at revision 1')
  const source = syntheticSource(registration)
  // A synthetic source has no Git commit. Give it a deterministic fixture ID.
  const entry = describe(zip,{...source,commit:sha256(zip)})
  const now = Date.now()
  const issuedAt = timestamp(now), expiresAt = timestamp(now+7*86400_000)
  const {publicKey,privateKey} = generateKeyPairSync('ed25519')
  const keyId = 'isolated-oauth'
  const keys = {[keyId]:publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64')}
  const signer = signingKey(privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),keyId,keys)
  const catalog = signed({schemaVersion:2,revision:1,issuedAt,expiresAt,entries:[entry]},signer,now)
  const packages = new Map([[packagePath(entry),zip]])
  const files = new Map(packages)
  files.set('keys.json',Buffer.from(JSON.stringify(keys)+'\n'))
  files.set('v2/index.json',catalog)
  let previous:Buffer|undefined
  for (const snapshot of includeSeries ? series(initial) : [initial]) {
    const bytes = Buffer.from(JSON.stringify({...snapshot,issuedAt,expiresAt}))
    previous = signedOAuth(bytes,signer,{catalog,packages,previous},now,[source])
    files.set('oauth/v1/snapshots/'+snapshot.revision+'.json',previous)
    if (snapshot.revision===1) files.set(oauthPointer,previous)
  }
  return files
}

if (import.meta.main) {
  try {
    const [payload,source,zip,output,flag] = process.argv.slice(2)
    requireThat(output && process.argv.length<=7 && (flag===undefined || flag==='--series'),
      'Usage: node registry/oauth-mirror.mts PAYLOAD.json SOURCE.json PACKAGE.zip NEW_DIRECTORY [--series]')
    const files = mirror(readOAuthFile(payload,1<<20),readOAuthFile(source,4096),archive(zip),flag==='--series')
    mkdirSync(output,{mode:0o700})
    for (const [path,bytes] of files) {
      const target = join(output,path)
      mkdirSync(dirname(target),{recursive:true,mode:0o700})
      writeFileSync(target,bytes,{flag:'wx',mode:0o600})
    }
    console.log('Created isolated OAuth mirror with '+(flag ? 5 : 1)+' signed revision(s).')
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Malformed mirror input' : (error as Error).message)
    process.exitCode = 1
  }
}
