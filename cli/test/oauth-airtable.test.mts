import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseOAuthSnapshot} from '../lib/oauth.mts'
import {nativeOAuthIDs} from '../../sdk/testing/oauth.mts'
import payload from '../../conformance/oauth/v2/payload.json' with {type:'json'}
import legacy from '../../conformance/oauth/payload.json' with {type:'json'}

const service=payload.profiles[0]
const identity=(id:string)=>({id,entry:id,declaration:id,callbackPath:'/oauth/'+id})
const airtable={
  ...service,...identity('airtable'),native:true,revocationURL:null,
  actions:service.actions.map(({operation,action,scopes,callers,uses})=>({operation,action,scopes,callers,uses}))
}
function parse(profile:object) {
  return parseOAuthSnapshot(JSON.stringify({...payload,profiles:[profile]}))
}

test('Airtable native v2 must explicitly signal manual revocation, including on retired records',()=>{
  for(const status of ['active','disabled','withdrawn']){
    const profile={...airtable,status}
    assert.deepEqual(parse(profile).profiles,[profile])
    for(const revocationURL of [undefined,'','null',false,0,{},[],service.revocationURL,service.issuer+'/account',service.origin+'/revoke'])
      assert.throws(()=>parse({...profile,revocationURL}),{code:'oauth'})
    for(const invalid of [{authorizationURL:null},{tokenURL:null},{tokenURL:service.authorizationURL},
      {tokenURL:service.origin+service.identityPath},{native:false}])
      assert.throws(()=>parse({...profile,...invalid}),{code:'oauth'})
  }
})

test('Manual revocation does not extend to v1, ordinary v2, other native providers or an alias',()=>{
  for(const id of nativeOAuthIDs) {
    if(id==='airtable') continue
    const other={...airtable,...identity(id),callbackType:id==='trakt'?'appLink':'loopback'}
    assert.throws(()=>parse(other),{code:'oauth'})
    parse({...other,revocationURL:service.revocationURL})
  }
  for(const id of ['airtable','airtableagent','demo']) {
    const standard={...service,...identity(id)}
    parse(standard)
    assert.throws(()=>parse({...standard,revocationURL:null}),{code:'oauth'})
    const old={...legacy.profiles[0],...identity(id)}
    parseOAuthSnapshot(JSON.stringify({...legacy,profiles:[old]}))
    assert.throws(()=>parseOAuthSnapshot(JSON.stringify({...legacy,profiles:[{...old,revocationURL:null}]})),{code:'oauth'})
  }
})
