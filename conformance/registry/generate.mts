// Regenerate with an ephemeral signing key. The private key is never saved.
import { generateKeyPairSync, sign, createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import {legacyObservations} from './legacy.mts'
import { pack } from '../../cli/lib/archive.mts'
import { describe } from '../../registry/package.mts'

const {publicKey,privateKey} = generateKeyPairSync('ed25519')
const keys = {test:publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64')}
const now = '2026-01-01T00:00:00Z'
const entry = describe(pack(legacyObservations()), {category:'demo',commit:'a'.repeat(64),repositoryID:123})
const valid = {schemaVersion:1,revision:2,issuedAt:now,expiresAt:'2026-01-15T00:00:00Z',entries:[entry]}
const raw = JSON.stringify(valid)
const previous = {revision:2,digest:createHash('sha256').update(raw).digest('hex')}
function envelope(source: string, keyId='test') {
  const data = Buffer.from(source)
  return {keyId,payload:data.toString('base64'),signature:sign(null,data,privateKey).toString('base64')}
}
const ok = JSON.stringify(envelope(raw))
const cases:any[] = []
function add(name:string,document:string,valid=false,state?:typeof previous) {
  cases.push({name,document,valid,previous:state})
}
add('valid',ok,true)
add('same revision and bytes',ok,true,previous)
add('newer revision',ok,true,{...previous,revision:1})
add('replay',ok,false,{...previous,revision:3})
add('revision conflict',ok,false,{...previous,digest:'0'.repeat(64)})
add('unknown signer',JSON.stringify(envelope(raw,'unknown')))
add('changed bytes',JSON.stringify({...envelope(raw),payload:Buffer.from(raw+' ').toString('base64')}))
add('duplicate key',ok.replace('{','{"k\\u0065yId":"test",'))
add('unexpected field',ok.replace('{','{"other":1,'))
add('noncanonical Base64',ok.replace('"signature":"','"signature":" '))
add('legacy unsigned cache',JSON.stringify({schemaVersion:1,entries:[]}))
add('duplicate payload field',JSON.stringify(envelope(raw.replace('{','{"revision":1,'))))
add('unsafe integer',JSON.stringify(envelope(raw.replace('"revision":2','"revision":9007199254740993'))))
add('excessive nesting',JSON.stringify(envelope('['.repeat(17)+']'.repeat(17))))
add('empty catalog',JSON.stringify(envelope(JSON.stringify({...valid,entries:[]}))),true)
for (const [name,change] of Object.entries({
  'wrong schema':{schemaVersion:2}, 'invalid time':{issuedAt:'2026-02-30T00:00:00Z'},
  'expired':{issuedAt:'2025-12-31T00:00:00Z',expiresAt:now},
  'future':{issuedAt:'2026-01-01T00:05:01Z'},
  'too long':{expiresAt:'2026-01-15T00:00:01Z'},
  'duplicate ID':{entries:[entry,entry]}, 'owner mismatch':{entries:[{...entry,ownerID:1}]},
  'wrong path':{entries:[{...entry,filename:'../demo.zip'}]}, 'oversized ZIP':{entries:[{...entry,size:5242881}]},
  'unsafe version':{entries:[{...entry,version:'1.0.0-rc',filename:'observations-1.0.0-rc.zip'}]}
})) add(name,JSON.stringify(envelope(JSON.stringify({...valid,...change}))))
writeFileSync(new URL('vectors.json',import.meta.url),JSON.stringify({now,keys,cases},null,2)+'\n')
