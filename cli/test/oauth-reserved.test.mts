import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {validateOAuthProfile} from '../lib/oauth.mts'
import {eligible} from '../../sdk/testing/eligibility.mts'
import {serviceID,serviceOrigin} from '../../sdk/testing/oauth.mts'
import reserved from '../../conformance/oauth/reserved.json' with {type:'json'}
import payload from '../../conformance/oauth/payload.json' with {type:'json'}
import manifest from '../../conformance/oauth/component.json' with {type:'json'}
import connector from '../../conformance/oauth/connector.json' with {type:'json'}
import schema from '../../schemas/oauth/v1/payload.json' with {type:'json'}
import connectionSchema from '../../schemas/v1/connector.json' with {type:'json'}
import host from '../../schemas/v1/host.json' with {type:'json'}

const profile=payload.profiles[0]
const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
const service=host.then.properties
const connection=connectionSchema.then.properties.connections.items.properties
const reservedProfile=new RegExp(service.execution.properties.profile.properties.id.not.pattern)
const reservedOrigin=new RegExp(schema.$defs.reservedOrigin.pattern)
function checkPackage(id:string,origin:string,allowed=false){
  const m=structuredClone(manifest), c=structuredClone(connector)
  m.connectors[0].id=id
  c.connections[0]={id,origin}
  const op=c.operations[0]
  op.connection=id
  op.execution.profile.id='oauth.'+id
  const files=new Map([['component.json',bytes(m)],['connector/demo.json',bytes(c)]])
  for(const source of [files,unzip(pack(files))]) {
    if(allowed) validate(source)
    else assert.throws(()=>validate(source))
  }
  return op
}

test('Dedicated service IDs cannot be generic OAuth snapshots or View operations',()=>{
  assert.deepEqual(new Set(schema.$defs.service.not.enum),new Set(reserved.services))
  assert.equal(connection.id.$ref,'../oauth/v1/payload.json#/$defs/service')
  assert.deepEqual(service.connection,connection.id)
  for(const id of reserved.services){
    assert(!serviceID(id))
    assert(reservedProfile.test('oauth.'+id))
    for(const status of ['active','disabled','withdrawn'])
      assert.throws(()=>validateOAuthProfile({...profile,id,entry:id,declaration:id,status,callbackPath:'/oauth/'+id}),{code:'oauth'})
    const op=checkPackage(id,profile.origin)
    assert(!eligible(op,'view'))
    for(const adapter of ['http','browser','mcp'])
      assert(!eligible({...op,execution:{...op.execution,adapter}},'view'))
  }
})

test('Reserved origins are checked independently for API, issuer, endpoints and package connections',()=>{
  assert.equal(connection.origin.$ref,'../oauth/v1/payload.json#/$defs/origin')
  assert.equal(schema.$defs.origin.not.$ref,'#/$defs/reservedOrigin')
  assert.deepEqual(schema.$defs.origin.not,schema.$defs.endpoint.not)
  for(const domain of [...reserved.domains,...reserved.privateSuffixes]){
    for(const prefix of ['','auth.api.']){
      const origin='https://'+prefix+domain
      assert(!serviceOrigin(origin))
      assert(reservedOrigin.test(origin))
      assert(reservedOrigin.test(origin+'/authorize'))
      assert.throws(()=>validateOAuthProfile({...profile,origin}),{code:'oauth'})
      assert.throws(()=>validateOAuthProfile({...profile,issuer:origin,authorizationURL:origin+'/authorize',
        tokenURL:origin+'/token',revocationURL:origin+'/revoke'}),{code:'oauth'})
      checkPackage(profile.id,origin)
    }
  }
  for (const origin of ['https://github.com.example.org','https://othergithub.com','https://api.example.com']) {
    assert(serviceOrigin(origin))
    assert(!reservedOrigin.test(origin+'/github.com'))
    assert(!reservedProfile.test('oauth.githubapp-example'))
    assert(eligible(checkPackage('githubapp-example',origin,true),'view'))
  }
})
