import { createPrivateKey, createPublicKey, randomBytes, sign, verify as verifySignature, type KeyObject } from 'node:crypto'
import { validatePayload, verify, type Payload } from './verify.mts'
import { requireThat } from './sources.mts'
import keys from './keys.json' with {type:'json'}

export const signingID = 'aides-registry-2026'
export type Signer = {keyId: string, privateKey: KeyObject, keys: Record<string,string>}

export function signingKey(encoded: string | undefined, keyId = signingID, ring: Record<string,string> = keys): Signer {
  requireThat(encoded,'Signing credential missing')
  let privateKey
  try {
    privateKey = createPrivateKey({format:'der', type:'pkcs8', key:Buffer.from(encoded,'base64')})
  } catch { throw new Error('Invalid signing credential') }
  const publicKey = createPublicKey(privateKey)
  const raw = publicKey.export({type:'spki',format:'der'}).subarray(-32)
  requireThat(privateKey.asymmetricKeyType === 'ed25519' && raw.toString('base64') === ring[keyId],
    'Signing credential does not match pinned key')
  // Domain-separated challenge, never a valid payload. No signature or private material is logged.
  const challenge = Buffer.concat([Buffer.from('Aides registry signer self-test\0'),randomBytes(32)])
  requireThat(verifySignature(null,challenge,publicKey,sign(null,challenge,privateKey)),'Signer self-test failed')
  return {keyId,privateKey,keys:ring}
}

// Internal framing shared by channel-specific signers after payload validation.
export function signedEnvelope(bytes: Buffer, signer: Signer) {
  return Buffer.from(JSON.stringify({
    keyId:signer.keyId,payload:bytes.toString('base64'),signature:sign(null,bytes,signer.privateKey).toString('base64')
  }) + '\n')
}

export function signed(payload: Payload, signer: Signer, now: number) {
  validatePayload(payload,now,payload.schemaVersion)
  const document = signedEnvelope(Buffer.from(JSON.stringify(payload)),signer)
  verify(document,signer.keys,undefined,now,payload.schemaVersion)
  return document
}
