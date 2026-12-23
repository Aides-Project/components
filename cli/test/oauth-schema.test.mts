import {test} from 'node:test'
import assert from 'node:assert/strict'
import envelope from '../../schemas/oauth/v1/envelope.json' with {type:'json'}
import schema from '../../schemas/oauth/v1/payload.json' with {type:'json'}
import host from '../../schemas/v1/host.json' with {type:'json'}
import payload from '../../conformance/oauth/payload.json' with {type:'json'}
import connector from '../../conformance/oauth/connector.json' with {type:'json'}
import {validateOAuthSnapshot} from '../lib/oauth.mts'
import {serviceID} from '../../sdk/testing/oauth.mts'

test('OAuth schema required keys, reserved adapters and reference form agree with fixtures and SDK',()=>{
  const p=payload.profiles[0], op=connector.operations[0]
  const {profile,service}=schema.$defs
  assert.equal(envelope.properties.payload.contentSchema.$ref,'payload.json')
  assert.deepEqual(new Set(schema.required),new Set(Object.keys(payload)))
  assert.deepEqual(new Set(profile.required),new Set(Object.keys(p).filter(k=>k!=='nameZh')))
  assert.deepEqual(new Set(profile.properties.read.required),new Set(Object.keys(p.read)))
  for (const id of service.not.enum) assert.equal(serviceID(id),false)
  assert.deepEqual(host.then.properties.input.const,op.input)
  assert.deepEqual(host.then.properties.availability.const,op.availability)
  assert.deepEqual(host.then.properties.resources.const,op.resources)
  for(const [obj,keys] of [[payload,schema.required],[p,profile.required],[p.read,profile.properties.read.required]] as const){
    for (const k of keys) {
      const updated={...obj} as Record<string,unknown>
      delete updated[k]
      const changed=obj===payload?updated:{...payload,profiles:[obj===p?updated:{...p,read:updated}]}
      assert.throws(()=>validateOAuthSnapshot(changed),{code:'oauth'})
    }
  }
})
