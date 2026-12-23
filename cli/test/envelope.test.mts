import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateKeyPairSync } from 'node:crypto'
import { signedEnvelope, signingKey } from '../../registry/sign.mts'
import { parseRegistryJSON, verifyEnvelope, verify } from '../../registry/verify.mts'
import { sha256 } from '../lib/archive.mts'

test('independent registry payloads share exact byte authentication, never catalog validation', () => {
  const {privateKey,publicKey} = generateKeyPairSync('ed25519')
  const keys = {demo:publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64')}
  const signer = signingKey(privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),'demo',keys)
  const bytes = Buffer.from(' { "kind":"example" }\n')
  const document = signedEnvelope(bytes,signer)
  assert.deepEqual(verifyEnvelope(document,keys),{bytes,keyId:'demo',digest:sha256(bytes)})
  assert.throws(()=>verifyEnvelope(document,{}),/unknown key/)
  for (const channel of [1,2] as const)
    assert.throws(()=>verify(document,keys,undefined,Date.now(),channel),/unexpected fields/)
  assert.throws(()=>parseRegistryJSON(Buffer.from('{"id":1,"\\u0069d":2}')),/duplicate/)
  assert.throws(()=>parseRegistryJSON(Buffer.from('{"id":1.0}')),/numeric/)
})
