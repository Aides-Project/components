import assert from 'node:assert/strict'
import {test} from 'node:test'
import envelope from '../../schemas/oauth/v2/envelope.json' with {type:'json'}
import schema from '../../schemas/oauth/v2/payload.json' with {type:'json'}
import reference from '../../schemas/oauth/v2/reference.json' with {type:'json'}
import host from '../../schemas/v1/host.json' with {type:'json'}
import connector from '../../schemas/v1/connector.json' with {type:'json'}
import payload from '../../conformance/oauth/v2/payload.json' with {type:'json'}
import {validateOAuthProfile} from '../lib/oauth.mts'
import {nativeOAuthIDs,serviceIDV2,serviceOriginV2,validParameter} from '../../sdk/testing/oauth.mts'

test('OAuth v2 schema preserves the v1 branch and limits action and native records to distinct closed shapes',()=>{
  const {profile,common,action,nativeAction,page,origin,service,parameter}=schema.$defs
  const example=payload.profiles[0]
  assert.equal(envelope.properties.payload.contentSchema.$ref,'payload.json')
  assert.equal(schema.properties.profiles.contains.$ref,'#/$defs/profile')
  assert.deepEqual(new Set(schema.required),new Set(Object.keys(payload)))
  assert.deepEqual(new Set(profile.required),new Set(Object.keys(example).filter(k=>k!=='nameZh')))
  assert.equal(nativeAction.maxProperties,common.required.length)
  assert.equal(action.maxProperties,common.required.length+action.required.length)
  assert.deepEqual(new Set(common.required.concat(action.required)),new Set(Object.keys(example.actions[0])))
  assert.deepEqual(new Set(page.required),new Set(Object.keys(example.actions[0].pagination!)))
  assert.deepEqual(new Set(profile.then.properties.id.enum),nativeOAuthIDs)
  for(const id of service.not.enum) assert(!serviceIDV2(id))
  for(const url of origin.not.enum) assert(!serviceOriginV2(url))
  for(const key of parameter.not.enum) assert(!validParameter(key))
  for(const key of profile.required) {
    const changed:Record<string,unknown>={...example}
    delete changed[key]
    assert.throws(()=>validateOAuthProfile(changed),{code:'oauth'})
  }
})

test('Reference constraints apply separately to retained OAuth v1 and new v2 operations',()=>{
  assert(host.allOf.some(r=>r.$ref==='../oauth/v2/reference.json#/$defs/host'))
  assert(connector.allOf.some(r=>r.$ref==='../oauth/v2/reference.json#/$defs/connector'))
  const legacy=new RegExp(host.$defs.oauthReference.properties.execution.properties.profile.properties.id.pattern)
  const table=new RegExp(reference.$defs.reference.properties.execution.properties.profile.properties.id.pattern)
  for(const [id,v1,v2] of [['oauth.demo',true,false],['oauth.v2',true,false],
    ['oauth.v2.demo',false,true],['other',false,false]] as const) {
    assert.equal(legacy.test(id),v1)
    assert.equal(table.test(id),v2)
  }
  assert.equal(reference.$defs.connector.then.properties.operations.maxItems,32)
  assert.deepEqual(reference.$defs.host.then.properties.resources.const,['service'])
})

test('Only the native Airtable schema requires a present, null revocation endpoint',()=>{
  const {profile}=schema.$defs
  const rule=profile.allOf.find(branch=>'revocationURL' in branch.then.properties)
  assert(profile.required.includes('revocationURL'))
  assert.deepEqual(rule?.if,{required:['native','id'],properties:{native:{const:true},id:{const:'airtable'}}})
  assert.deepEqual(rule?.then.properties.revocationURL,{type:'null'})
  assert.deepEqual(rule?.else.properties.revocationURL,profile.properties.tokenURL)
})

test('The native Trakt schema fixes callback type and path without relaxing any other provider',()=>{
  const {profile}=schema.$defs
  const rule=profile.allOf.find(branch=>'callbackType' in branch.then.properties)
  assert(profile.required.includes('callbackType') && profile.required.includes('callbackPath'))
  assert.deepEqual(rule?.if,{required:['native','id'],properties:{native:{const:true},id:{const:'trakt'}}})
  assert.deepEqual(rule?.then.properties,{callbackType:{const:'appLink'},callbackPath:{const:'/oauth/trakt'}})
  assert.deepEqual(rule?.else.properties,{callbackType:{const:'loopback'}})
})
