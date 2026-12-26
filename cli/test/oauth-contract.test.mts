import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {parseOAuthSnapshot,validateOAuthSnapshot,validateOAuthProfile,matchOAuthProfile} from '../lib/oauth.mts'
import {eligible} from '../../sdk/testing/eligibility.mts'
import payload from '../../conformance/oauth/payload.json' with {type:'json'}
import source from '../../conformance/oauth/source.json' with {type:'json'}
import manifest from '../../conformance/oauth/component.json' with {type:'json'}
import connector from '../../conformance/oauth/connector.json' with {type:'json'}
import negatives from '../../conformance/oauth/invalid.json' with {type:'json'}

const profile=validateOAuthProfile(payload.profiles[0])
function files(body:unknown=connector,entry='demo') {
  const m=structuredClone(manifest)
  m.connectors[0].id=entry
  return new Map([['component.json',Buffer.from(JSON.stringify(m))],['connector/demo.json',Buffer.from(JSON.stringify(body))]])
}
test('Standard OAuth profile, dedicated reference and verified ZIP',()=>{
  assert.deepEqual(parseOAuthSnapshot(JSON.stringify(payload)),payload)
  for (const bytes of [files(),unzip(pack(files()))]) matchOAuthProfile(profile,validate(bytes),source)
  const op=connector.operations[0]
  for (const caller of ['view','agent','automation','script','widget']) {
    assert.equal(eligible(op,caller),caller==='view')
    assert.equal(eligible({...op,availability:[caller]},caller),caller==='view')
  }
  assert.equal(eligible({...op,effects:['update','outbound'],execution:{...op.execution,action:'update'}},'view'),false)
  assert.throws(()=>validate(files(connector,'other')))
  assert.throws(()=>validate(files({...connector,operations:[op,{...op,id:'extra'}]})))
  assert.throws(()=>matchOAuthProfile(profile,validate(files()),undefined!))
})
test('Strict source bytes, revisions, names, endpoints, bounded projection and reserved services',()=>{
  const raw=JSON.stringify(payload)
  for (const malformed of ['\ufeff'+raw,raw.replace('"revision":1','"revision":1,"r\\u0065vision":1'),
      ...['1.0','1e0','9007199254740992'].map(n=>raw.replace('"revision":1','"revision":'+n)),
      Buffer.alloc(1_048_577),Buffer.from([0xff,0xfe])])
    assert.throws(()=>parseOAuthSnapshot(malformed),{code:'oauth'})
  const alias=(id:string)=>({...profile,id,entry:id,declaration:id,callbackPath:'/oauth/'+id})
  assert('read' in profile)
  const {nameZh,...english}=profile
  validateOAuthProfile({...english,minimumCapability:2,status:'disabled'})
  validateOAuthProfile({...english,status:'withdrawn'})
  validateOAuthSnapshot({...payload,profiles:[profile,alias('example')]})
  for (const profiles of [[profile,profile],[alias('example'),profile],[profile,{...alias('example'),repositoryID:1}],
      [profile,{...alias('example'),component:'another',repository:'Aides-Project/comp-another'}],
      Array.from({length:257},(_,i)=>alias('demo'+String(i).padStart(3,'0')))])
    assert.throws(()=>validateOAuthSnapshot({...payload,profiles}))
  for (const bad of [alias('gmail'),alias('vercel'),alias('demo.task'),alias('a'.repeat(59)),{nameZh:'中'.repeat(54)},
      {origin:'https://api.example.com.'},{origin:'https://gmail.googleapis.com'},
      {read:{...profile.read,fields:Array.from({length:33},(_,i)=>'key'+i)}},
      {origin:profile.issuer,apiRoot:'/v1',tokenURL:profile.issuer+profile.identityPath}])
    assert.throws(()=>validateOAuthProfile({...profile,...bad}))
})
for (const {target,path,value} of negatives) test('OAuth rejects '+target+' '+path.join('/')+' '+JSON.stringify(value),()=>{
  const input=structuredClone(target==='payload'?payload:target==='source'?source:connector)
  let parent:any=input
  for (const key of path.slice(0,-1)) parent=parent[key]
  parent[path.at(-1)!]=value
  if (target==='payload') return assert.throws(()=>parseOAuthSnapshot(JSON.stringify(input)),{code:'oauth'})
  if (target==='source') return assert.throws(()=>matchOAuthProfile(profile,validate(files()),input as typeof source),{code:'oauth'})
  for (const bytes of [files(input),unzip(pack(files(input)))]) {
    if (target==='connector') assert.throws(()=>validate(bytes))
    else {
      const pkg=validate(bytes)
      assert.throws(()=>matchOAuthProfile(profile,pkg,source),{code:'oauth'})
    }
  }
})
