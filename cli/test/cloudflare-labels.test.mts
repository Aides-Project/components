import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
const account=['connected','expired','unavailable']
const service=['ok','empty','partial','restricted','unavailable','rateLimited','accepted','verified','observed']
const key=(suffix:string)=>'ui.status.'+suffix
const en=Object.fromEntries([...account,...service,'future'].map(s=>[key(s),s]))
const unused=(used:string[])=>Object.keys(en).filter(k=>!used.map(key).includes(k)).sort()

function run({kind='view',link='requires',allowed='',id='zone',action='read',capability='service',
  entry='cloudflare',connection='cloudflare',origin='https://api.cloudflare.com',profile='cloudflare',
  extra=false,labels=en,itemsKey='summary',fields=['status'],hidden=false}={}) {
  const path=kind+'s/demo.json'
  const manifest={schemaVersion:1,id:'demo',name:'Demo',version:'1.0.0',minAidesVersion:'0.8.0',
    connectors:[{id:entry,name:'Demo',entry:'connector/demo.json'}],
    [kind+'s']:[{id:'demo',name:'Demo',entry:path,...link?{[link]:['connector:'+entry]}:{}}]}
  const shape={type:'object',additionalProperties:false}
  const execution={adapter:'host',version:1,action,capability,...profile?{profile:{id:profile}}:{}}
  const effects=capability==='account'?['read']:[action==='refresh'?'read':action,'outbound']
  const status={type:'string'}, rows={type:'array',items:{...shape,properties:{status}}}
  const output={...shape,properties:{status,summary:rows,items:rows}}
  const connector={connections:[{id:connection,origin},...extra?[{id:'other',origin}]:[]],
    operations:[{id,connection,input:shape,output,name:'Demo',effects,availability:[allowed||kind],execution}]}
  const ref={id:'current',operation:id,input:{}}
  const page={presentationVersion:4,title:'Demo',...(!link||allowed||hidden)
    ? {layout:[{type:'text',text:'Demo'}]}
    : action==='read'||action==='status'
      ? {dataSources:[ref],layout:[{type:'row',children:[{type:'text',source:'current',fields}]}]}
      : {actions:[ref],layout:[{type:'result',action:'current',itemsKey,fields}]}}
  const files=new Map([['component.json',bytes(manifest)],[path,bytes(page)],
    ['connector/demo.json',bytes(connector)],['locales/en.json',bytes(labels)]])
  return validate(unzip(pack(files))).locales!
}

test('Cloudflare status labels use the linked native route and permitted caller only',()=>{
  for(const link of ['requires','optionalRequires']){
    for(const kind of ['view','widget'])
      assert.deepEqual(run({kind,link}).unused,unused(service))
    assert.deepEqual(run({link,id:'status',capability:'account',action:'status',profile:''}).unused,unused(account))
  }
  for(const [id,action] of [['dnscreate','create'],['dnsupdate','update'],['dnsdelete','delete'],['purge','update']])
    assert.deepEqual(run({id,action}).unused,unused(service))
  for(const change of [{entry:'alias'},{connection:'alias'},{extra:true},{origin:'https://api.example.com'},
    {profile:'other'},{allowed:'agent'},{hidden:true},{id:'purge',action:'update',itemsKey:'items'},{link:''},{id:'unknown'},{id:'dnsdelete'},
    {id:'refresh',action:'refresh',capability:'sync',allowed:'automation'}])
    assert.deepEqual(run(change).unused,unused([]))
})

test('Known Cloudflare labels are optional plain strings and unknown status remains unused',()=>{
  assert.deepEqual(run({labels:{}}).unused,[])
  assert.throws(()=>run({labels:{'ui.status.accepted':'{value}'}}),{code:'localization'})
  assert.deepEqual(run({labels:{'ui.status.future':'{value}'}}).unused,['ui.status.future'])
})
