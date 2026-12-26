import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseOAuthSnapshot} from '../lib/oauth.mts'
import {oauthConnectorIssue,serviceOriginV2} from '../../sdk/testing/oauth.mts'
import connector from '../../conformance/oauth/v2/connector.json' with {type:'json'}
import payload from '../../conformance/oauth/v2/payload.json' with {type:'json'}

test('WordPress.com cannot be a public OAuth issuer or a renamed v2 service',()=>{
  const raw=JSON.stringify(payload)
  assert.deepEqual(parseOAuthSnapshot(raw),payload)
  const {origin,issuer,id}=payload.profiles[0]
  assert.equal(oauthConnectorIssue(connector,id),undefined)
  for (const domain of ['wordpress.com','public-api.wordpress.com','site.wordpress.com']) {
    const url='https://'+domain
    assert(!serviceOriginV2(url))
    for (const host of [origin,issuer])
      assert.throws(()=>parseOAuthSnapshot(raw.replaceAll(host,url)),{code:'oauth'})
    const changed={...connector,connections:[{id,origin:url}]}
    assert.equal(oauthConnectorIssue(changed,id),'connections/0/origin')
  }
  for (const domain of ['mywordpress.com','wordpress.com.example.org'])
    assert(serviceOriginV2('https://'+domain))
})
