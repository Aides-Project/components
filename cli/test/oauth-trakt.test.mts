import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseOAuthSnapshot} from '../lib/oauth.mts'
import {nativeOAuthIDs} from '../../sdk/testing/oauth.mts'
import example from '../../conformance/oauth/v2/trakt.json' with {type:'json'}
import standard from '../../conformance/oauth/v2/payload.json' with {type:'json'}
import legacy from '../../conformance/oauth/payload.json' with {type:'json'}

const native=example.profiles[0]
const identity=(id:string)=>({id,entry:id,declaration:id,callbackPath:'/oauth/'+id})
const parse=(...profiles:object[])=>parseOAuthSnapshot(JSON.stringify({...example,profiles}))

test('Native Trakt requires an app link and the exact fixed path, including disabled and withdrawn records',()=>{
  assert.deepEqual(parse(native),example)
  for(const status of ['active','disabled','withdrawn']) {
    const profile={...native,status}
    assert.deepEqual(parse(profile).profiles,[profile])
    for(const callbackType of ['loopback','applink','https',null,undefined])
      assert.throws(()=>parse({...profile,callbackType}),{code:'oauth'})
    for(const callbackPath of ['/oauth/other','/oauth/trakt/','/OAuth/trakt','/oauth/%74rakt',
        'https://aides.dev/oauth/trakt','/oauth/trakt?state=anything','/oauth/trakt#fragment',null,undefined])
      assert.throws(()=>parse({...profile,callbackPath}),{code:'oauth'})
    for(const extra of [{port:8000},{redirectURI:'https://other.example.org/oauth/trakt'},{appLink:true},
        {revocationURL:null},{entry:'other'},{declaration:'other'},{native:false}])
      assert.throws(()=>parse({...profile,...extra}),{code:'oauth'})
  }
})

test('The app link cannot transfer to retained v1, standard v2 or another native provider',()=>{
  for(const id of ['trakt','traktagent','demo']) {
    const current={...standard.profiles[0],...identity(id)}
    const old={...legacy.profiles[0],...identity(id)}
    parse(current)
    for(const record of [current,old]) {
      const bad={...record,callbackType:'appLink'}
      if(id==='demo') {
        parse(record,native)
        assert.throws(()=>parse(bad,native),{code:'oauth'})
      }
      if('read' in record) {
        const v1=(p:object)=>parseOAuthSnapshot(JSON.stringify({...legacy,profiles:[p]}))
        v1(record)
        assert.throws(()=>v1(bad),{code:'oauth'})
      } else assert.throws(()=>parse(bad),{code:'oauth'})
    }
  }
  for(const id of nativeOAuthIDs) {
    if(id==='trakt') continue
    const other={...native,...identity(id),revocationURL:id==='airtable'?null:native.revocationURL}
    parse({...other,callbackType:'loopback'})
    assert.throws(()=>parse(other),{code:'oauth'})
  }
})
