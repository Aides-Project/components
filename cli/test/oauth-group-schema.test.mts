import assert from 'node:assert/strict'
import {test} from 'node:test'
import {validateOAuthProfile} from '../lib/oauth.mts'
import {oauthConnectorIssue,serviceOrigin,serviceOriginV2} from '../../sdk/testing/oauth.mts'
import reserved from '../../conformance/oauth/reserved.json' with {type:'json'}
import dedicated from '../../conformance/oauth/v2/reserved.json' with {type:'json'}
import v1 from '../../conformance/oauth/payload.json' with {type:'json'}
import v2 from '../../conformance/oauth/v2/payload.json' with {type:'json'}
import single from '../../conformance/oauth/connector.json' with {type:'json'}
import table from '../../conformance/oauth/v2/connector.json' with {type:'json'}
import schema from '../../schemas/oauth/v1/payload.json' with {type:'json'}
import host from '../../schemas/v1/host.json' with {type:'json'}
import reference from '../../schemas/oauth/v2/reference.json' with {type:'json'}

const entries=[
  [v1.profiles[0],single,'oauth.',host.then.properties],
  [v2.profiles[0],table,'oauth.v2.',reference.$defs.host.then.properties]
] as const

test('Both OAuth references reserve dedicated IDs even with an unrelated API and account',()=>{
  for(const [profile,connector,prefix,rule] of entries) {
    const reservedID=new RegExp(rule.execution.properties.profile.properties.id.not.pattern)
    for(const id of [...reserved.services,...Object.keys(dedicated),'ga4agentagent','my-polar','githubapp-example']) {
      const denied=reserved.services.includes(id) || (prefix==='oauth.v2.' && Object.hasOwn(dedicated,id))
      assert.equal(reservedID.test(prefix+id),denied,id)
      const check=()=>validateOAuthProfile({...profile,id,entry:id,declaration:id,callbackPath:'/oauth/'+id})
      if(denied) assert.throws(check,{code:'oauth',field:'profile/id'})
      else assert.doesNotThrow(check)
      const changed=structuredClone(connector)
      changed.connections[0].id=id
      for(const op of changed.operations) {
        op.execution.profile.id=prefix+id
        op.connection=id
      }
      assert.equal(!!oauthConnectorIssue(changed,id),denied,prefix+id)
    }
  }
})

test('Both OAuth registrations and connector origins distinguish exact hosts from entire domains',()=>{
  const pattern=new RegExp(schema.$defs.reservedOrigin.pattern)
  for(const host of [...reserved.hosts,'myshopify.com']) {
    for(const name of [host,'sub.'+host,host+'.example.org','other'+host]) {
      const origin='https://'+name
      const denied=name===host || name.endsWith('.myshopify.com')
      assert.equal(pattern.test(origin),denied,name)
      assert.equal(pattern.test(origin+'/authorize'),denied,name)
      assert.equal(serviceOrigin(origin),!denied,name)
      assert.equal(serviceOriginV2(origin),!denied,name)
      for(const [p,c] of entries) {
        const check=(key:'issuer'|'origin')=>validateOAuthProfile(
          JSON.parse(JSON.stringify(p).replaceAll(p[key],origin)))
        for(const key of ['origin','issuer'] as const) {
          if(denied) assert.throws(()=>check(key),{code:'oauth',field:'profile/'+key})
          else assert.doesNotThrow(()=>check(key))
        }
        const changed={...c,connections:[{id:p.id,origin}]}
        assert.equal(oauthConnectorIssue(changed,p.id),denied?'connections/0/origin':undefined)
      }
    }
  }
})
