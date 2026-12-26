import {test} from 'node:test'
import assert from 'node:assert/strict'
import legacy from '../../conformance/oauth/connector.json' with {type:'json'}
import {oauthConnectorIssue,serviceIDV2,serviceOriginV2,validParameter} from '../testing/oauth.mts'
import {hostIssue} from '../testing/host.mts'
import {eligible} from '../testing/eligibility.mts'
import {mockOAuthRead} from '../testing/oauth-read.mts'

const closed=(properties:Record<string,unknown>,required:string[]=[])=>({
  type:'object',properties,required,additionalProperties:false
})
const text={type:'string'}
const row=closed({name:text,id:text},['id'])
const list={type:'array',items:row}
const operation=(action:string)=>({
  ...legacy.operations[0],id:action,
  execution:{...legacy.operations[0].execution,action,profile:{id:'oauth.v2.demo'}},
  effects:[action,'outbound'],availability:action==='read'?['view','widget','agent']:['view','agent'],
  input:action==='read'?closed({cursor:text,limit:{type:'integer',minimum:1}}):closed({id:text},['id']),
  output:action==='read'?closed({items:list,next:text},['items']):row
})
const operations=['read','create','update','delete'].map(operation)
const connector={...legacy,operations}
const [read,create]=operations

test('One v2 profile can serve several operations, with distinct callers and effects',()=>{
  assert.equal(oauthConnectorIssue(connector,'demo'),undefined)
  for(const op of operations) {
    assert.equal(hostIssue(op),undefined)
    for(const caller of ['view','agent','widget','automation','script'])
      assert.equal(eligible(op,caller),op.availability.includes(caller))
    assert.equal(hostIssue({...op,effects:['outbound',op.id]}),undefined)
    assert.equal(hostIssue({...op,effects:[op.id]}),'effects')
    assert.equal(hostIssue({...op,availability:['view','view']}),'availability')
    assert.equal(hostIssue({...op,availability:['script']}),'availability')
    assert.equal(hostIssue({...op,verification:{id:'id'}}),'verification')
    assert.equal(hostIssue({...op,execution:{...op.execution,version:2}}),'execution/version')
    assert.equal(hostIssue({...op,execution:{...op.execution,profile:{...op.execution.profile,url:'/'}}}),'execution/profile')
  }
  assert.equal(hostIssue({...create,availability:['widget']}),'availability')
  assert.equal(hostIssue({...read,availability:['automation']}),'availability')
  assert.equal(hostIssue({...read,execution:{...read.execution,capability:'sync',action:'refresh'}}),'execution/profile')
  assert.equal(hostIssue({...create,execution:{...create.execution,action:'send'}}),'execution/profile')
  assert.equal(eligible({...read,execution:{adapter:'http',method:'GET',profile:read.execution.profile}},'agent'),false)
})

test('Bounded closed scalar projections allow optional fields and one flat collection',()=>{
  const wide=Object.fromEntries(Array.from({length:33},(_,i)=>['x'+i,text]))
  for(const input of [
    closed({next:list}),closed({name:{type:'object'}}),closed(wide),closed({},['unknown']),
    closed({id:text},['id','id']),closed({client_ID:text}),closed({resource:text}),
    {...row,additionalProperties:true},{...row,extra:true}
  ]) assert.equal(hostIssue({...read,input}),'input')
  for(const output of [
    closed({}),closed(wide),closed({items:list,other:list}),closed({items:{type:'array'}}),
    closed({items:{...list,items:closed({nested:list})}}),closed({access_Token:text}),
    closed({items:{...list,items:closed({api_Key:text})}}),closed({items:{...list,items:{...row,additionalProperties:true}}}),
    closed({name:text},['other']),closed({name:text},['name','name'])
  ]) assert.equal(hostIssue({...read,output}),'output')
  for(const key of ['uRl','client_Id','grant_type','AUTHORIZATION','redirect_URI','scope','bearer','headerS','callback'])
    assert.equal(validParameter(key),false,key)
})

test('Connector identity, count, destination and v1-only fixture stay isolated',()=>{
  assert.equal(serviceIDV2('a'.repeat(55)),true)
  assert.equal(serviceIDV2('a'.repeat(56)),false)
  for(const id of ['github','zotero','reader','raindrop','paperless','immich','homeassistant','homehistory','openalex','googlebooks'])
    assert.equal(serviceIDV2(id),false,id)
  for(const origin of ['https://api.github.com','https://readwise.io','https://api.raindrop.io','https://api.zotero.org','https://api.nal.usda.gov']) {
    assert.equal(serviceOriginV2(origin),false)
    assert.equal(oauthConnectorIssue({...connector,connections:[{id:'demo',origin}]},'demo'),'connections/0/origin')
  }
  const many=Array.from({length:33},(_,i)=>({...read,id:'op'+i}))
  assert.equal(oauthConnectorIssue({...connector,operations:many.slice(0,32)},'demo'),undefined)
  for(const ops of [[],many,[read,read],[read,legacy.operations[0]],[read,{...create,connection:'other'}]])
    assert.equal(oauthConnectorIssue({...connector,operations:ops},'demo'),'operations')
  assert.equal(oauthConnectorIssue(legacy,'demo'),undefined)
  const op=legacy.operations[0]
  const fixture={entry:'demo',origin:legacy.connections[0].origin,operation:op.id,projection:{title:'example'},active:()=>true}
  assert.deepEqual(mockOAuthRead(legacy,fixture).read('view',{}),fixture.projection)
  const single={...legacy,operations:[{...op,execution:read.execution}]}
  assert.equal(oauthConnectorIssue(single,'demo'),undefined)
  assert.throws(()=>mockOAuthRead(single,fixture),/fixture/)
})

test('Only a dedicated host sync route can declare a scheduled OAuth refresh',()=>{
  const execution={adapter:'host',version:1,capability:'sync',action:'refresh',profile:{id:'dropbox'}}
  const refresh={...read,execution,connection:'dropbox',availability:['automation']}
  assert.equal(hostIssue(refresh),undefined)
  assert.equal(eligible(refresh,'automation'),true)
  assert.equal(eligible(refresh,'view'),false)
  assert.equal(hostIssue({...refresh,effects:['update','outbound']}),'effects')
  assert.equal(hostIssue({...refresh,availability:['widget']}),'availability')
  assert.equal(hostIssue({...refresh,execution:{...execution,profile:{id:'oauth.v2.dropbox'}}}),'execution/profile')
})
