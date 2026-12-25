import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mockOAuthRead} from '../../sdk/testing/index.mts'
import connector from '../../conformance/oauth/connector.json' with {type:'json'}
import reserved from '../../conformance/oauth/reserved.json' with {type:'json'}

const fixture={entry:'demo',origin:'https://api.example.com',operation:'items',
  projection:{title:'Synthetic'},active:()=>true}

test('Only an active View may read the fixed, immutable projection',()=>{
  let enabled=false
  const registration=structuredClone(connector), projection={title:'Synthetic'}
  const host=mockOAuthRead(registration,{...fixture,projection,active:()=>enabled})
  projection.title='Changed'
  registration.operations[0].id='changed'
  assert.throws(()=>host.read('view',{}),/denied/)
  enabled=true
  for(const caller of ['agent','automation','widget','script']) assert.throws(()=>host.read(caller,{}),/denied/)
  for(const input of [null,[],{path:'/other'},new Map()]) assert.throws(()=>host.read('view',input),/denied/)
  assert.deepEqual(host.calls,[])
  host.read('view',{}).title='Modified'
  assert.deepEqual(host.read('view',{}),fixture.projection)
  enabled=false
  assert.throws(()=>host.read('view',{}),/denied/)
  assert.deepEqual(host.calls,['items','items'])
  let checks=0
  const interrupted=mockOAuthRead(connector,{...fixture,active:()=>++checks===1})
  assert.throws(()=>interrupted.read('view',{}),/denied/)
  assert.deepEqual(interrupted.calls,['items'])
})

test('A matching registration cannot turn a reserved service, API origin or different operation into an offline success',()=>{
  for(const entry of reserved.services){
    const c=structuredClone(connector)
    c.connections[0].id=c.operations[0].connection=entry
    c.operations[0].execution.profile.id='oauth.'+entry
    assert.throws(()=>mockOAuthRead(c,{...fixture,entry}),/fixture/)
  }
  for(const domain of reserved.domains){
    const origin='https://api.'+domain, c=structuredClone(connector)
    c.connections[0].origin=origin
    assert.throws(()=>mockOAuthRead(c,{...fixture,origin}),/fixture/)
  }
  for(const change of [{entry:'other'},{operation:'other'},{origin:'https://other.example.com'}])
    assert.throws(()=>mockOAuthRead(connector,{...fixture,...change}),/fixture/)
  const op=connector.operations[0]
  for(const change of [{connections:[]},{resources:[]},{configuration:{}},
    {operations:[op,op]},{operations:[{...op,availability:['agent']}]},{operations:[{...op,effects:['create','outbound']}]}])
    assert.throws(()=>mockOAuthRead({...connector,...change},fixture),/fixture/)
})

test('Only exact bounded output scalars are accepted and fixture contents stay out of errors',()=>{
  for(const projection of [{},{title:'ok',extra:true},{title:0},{title:'\u202e'},{title:'中'.repeat(2731)}])
    assert.throws(()=>mockOAuthRead(connector,{...fixture,projection} as typeof fixture),{message:'projection'})
  const c=structuredClone(connector), output=c.operations[0].output
  output.properties.title.type='integer'
  for(const title of [3.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>mockOAuthRead(c,{...fixture,projection:{title}}),{message:'projection'})
  assert.equal(mockOAuthRead(c,{...fixture,projection:{title:3}}).read('view',{}).title,3)
  const keys=['a','b','c','d']
  output.required=keys
  output.properties=Object.fromEntries(keys.map(k=>[k,{type:'string'}])) as typeof output.properties
  const projection=Object.fromEntries(keys.map(k=>[k,'x'.repeat(8192)]))
  assert.throws(()=>mockOAuthRead(c,{...fixture,projection}),{message:'projection'})
})
