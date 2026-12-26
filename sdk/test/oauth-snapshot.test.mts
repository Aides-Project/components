import assert from 'node:assert/strict'
import {test} from 'node:test'
import {parseOAuthSnapshot} from '../testing/index.mts'
import legacy from '../../conformance/oauth/payload.json' with {type:'json'}
import trakt from '../../conformance/oauth/v2/trakt.json' with {type:'json'}
import current from '../../conformance/oauth/v2/payload.json' with {type:'json'}

test('Build-time parser preserves mixed revisions and does not invent a v1 read for a v2 record',()=>{
  const retained={...legacy.profiles[0],id:'old',entry:'old',declaration:'old',callbackPath:'/oauth/old',status:'withdrawn'}
  const mixed={...current,profiles:[...current.profiles,retained]}
  assert.deepEqual(parseOAuthSnapshot(JSON.stringify(legacy)),legacy)
  const result=parseOAuthSnapshot(Buffer.from(JSON.stringify(mixed)))
  assert.equal(result.schemaVersion,2)
  assert.deepEqual(result,mixed)
  assert(!('read' in result.profiles[0]))
  assert(!('actions' in result.profiles[1]))
  for(const changed of [
    {...mixed,schemaVersion:1},{...mixed,profiles:[retained]},
    {...mixed,profiles:[{...current.profiles[0],read:retained.read}]}
  ]) assert.throws(()=>parseOAuthSnapshot(JSON.stringify(changed)),{code:'oauth'})
})

test('SDK parser rejects duplicate keys, unsafe literals, invalid UTF-8 and oversized input',()=>{
  const source=JSON.stringify(current)
  for(const body of [
    source.replace('"schemaVersion":2','"schemaVersion":1,"schemaVersion":2'),
    source.replace('"minimumCapability":2','"minimumCapability":2.0'),
    source.replace('"minimumCapability":2','"minimumCapability":2e0'),
    source.replace('"revision":1','"revision":9007199254740993'),
    Buffer.concat([Buffer.from([0xff]),Buffer.from(source)]),
    Buffer.concat([Buffer.from(source),Buffer.alloc(1<<20,32)])
  ]) assert.throws(()=>parseOAuthSnapshot(body),{code:'oauth'})
})

const service=current.profiles[0]
const manual={...service,id:'airtable',entry:'airtable',declaration:'airtable',callbackPath:'/oauth/airtable',
  native:true,revocationURL:null,
  actions:service.actions.map(({operation,action,scopes,callers,uses})=>({operation,action,scopes,callers,uses}))}
const old={...legacy.profiles[0],id:'old',entry:'old',declaration:'old',callbackPath:'/oauth/old'}

test('Only the native Airtable record narrows to manual revocation in a mixed snapshot',()=>{
  const parse=(profiles:object[])=>parseOAuthSnapshot(Buffer.from(JSON.stringify({...current,profiles})))
  const result=parse([manual,service,old])
  assert.deepEqual(result.profiles.map(p=>p.revocationURL),[null,service.revocationURL,old.revocationURL])
  for (const revocationURL of [undefined,'null',service.revocationURL]) {
    assert.throws(()=>parse([{...manual,revocationURL},service,old]),{code:'oauth'})
  }
  assert.throws(()=>parse([manual,{...service,revocationURL:null},old]),{code:'oauth'})
  assert.throws(()=>parse([manual,service,{...old,revocationURL:null}]),{code:'oauth'})
})

test('SDK narrows only native Trakt to the fixed app link alongside loopback and manual revocation',()=>{
  const driver=trakt.profiles[0]
  const profiles:Record<string,unknown>[]=[manual,service,old,driver]
  const parse=(rows:object[])=>parseOAuthSnapshot(JSON.stringify({...current,profiles:rows}))
  const result=parse(profiles)
  const linked=result.profiles.filter(p=>p.callbackType==='appLink')
  assert.deepEqual(linked,[driver])
  assert.equal(linked[0].callbackPath,'/oauth/trakt')
  assert.equal(linked[0].status,'disabled')
  assert.equal(result.profiles[0].revocationURL,null)
  for(const [i,p] of profiles.entries()) {
    const callbackType=p===driver?'loopback':'appLink'
    assert.throws(()=>parse(profiles.with(i,{...p,callbackType})),{code:'oauth'})
  }
  for(const edit of [{callbackPath:'/oauth/trakt/'},{callbackPath:'https://aides.dev/oauth/trakt'},
      {callbackType:undefined},{port:43827},{revocationURL:null}]) {
    assert.throws(()=>parse(profiles.with(-1,{...driver,...edit})),{code:'oauth'})
  }
})
