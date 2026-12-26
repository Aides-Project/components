import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
const statuses=['ready','connecting','offline','conflict','paused']
const labels=statuses.map(status=>'ui.status.'+status)
const unused=['ui.status.custom','ui.status.private','ui.status.unknown']
const en=Object.fromEntries([...labels,...unused].map(key=>[key,'Status']))

function sample(id:string) {
  const widget={id,name:'Status',entry:'widgets/status.json',requires:['connector:'+id]}
  const manifest={schemaVersion:1,id:'bot-channels',name:'Bot Channels',version:'1.0.0',minAidesVersion:'0.8.3',
    connectors:[{id,name:id,entry:'connector/channel.json'}],widgets:[widget],
    views:[{id,name:'Inbox',entry:'views/inbox.json',requires:['connector:'+id]}]}
  const execution={adapter:'host',version:1,capability:'service',action:'read',profile:{id}}
  const op={id:'status',name:'Status',availability:['widget'],effects:['outbound','read'],connection:id,
    input:{type:'object',properties:{resource:{type:'string',enum:[id]}},required:['resource'],additionalProperties:false},
    output:{type:'object',properties:{status:{type:'string',enum:statuses}}},execution}
  const origin=id==='telegram'?'https://api.telegram.org':'https://discord.com'
  const page={presentationVersion:4,title:'Status',target:id,
    dataSources:[{id:'status',operation:'status',input:{resource:id}}],
    layout:[{type:'badge',source:'status',fields:['status']}]}
  function run({messages=en,manifestPatch={},operationPatch={},widgetPage:body=page,connections=[{id,origin}],zh={}}:
      {messages?:object,manifestPatch?:object,operationPatch?:object,widgetPage?:object,connections?:{id:string,origin:string}[],zh?:object}={}) {
    const connector={connections,operations:[{...op,...operationPatch}]}
    const files=new Map([['component.json',bytes({...manifest,...manifestPatch})],['connector/channel.json',bytes(connector)],
      [widget.entry,bytes(body)],['views/inbox.json',bytes({presentationVersion:4,title:'Inbox',layout:[{type:'text',text:'Open'}]})],
      ['locales/en.json',bytes(messages)],['locales/zh-Hans.json',bytes(zh)]])
    return validate(unzip(pack(files))).locales!.unused
  }
  return {run,widget,page,execution,origin}
}

test('Only fixed Telegram and Discord Widget status labels can use implicit native translation',()=>{
  for(const id of ['discord','telegram']) {
    const {run,widget}=sample(id)
    assert.deepEqual(run(),unused)
    assert.deepEqual(run({messages:{}}),[])
    const optional={...widget,requires:[],optionalRequires:widget.requires}
    assert.deepEqual(run({manifestPatch:{widgets:[optional]}}),unused)
    for(const key of labels) {
      assert.throws(()=>run({messages:{...en,[key]:'{body}'}}),{code:'localization',field:key})
      assert.throws(()=>run({zh:{[key]:'{count}'}}),{code:'localization',field:'zh-Hans/'+key})
    }
  }
})

test('Bot status labels never follow a different installation, connector, caller or action',()=>{
  const all=Object.keys(en).sort()
  assert.deepEqual(sample('custom').run(),all)
  for(const id of ['discord','telegram']) {
    const {run,widget,page,execution,origin}=sample(id)
    const other=id==='discord'?'telegram':'discord'
    const plain={presentationVersion:4,title:'Status',layout:[{type:'text',text:'No source'}]}
    assert.deepEqual(run({manifestPatch:{id:'other'}}),all)
    assert.deepEqual(run({manifestPatch:{widgets:[{...widget,requires:[]}]},widgetPage:plain}),all)
    assert.deepEqual(run({operationPatch:{availability:['widget','view']}}),all)
    assert.deepEqual(run({operationPatch:{execution:{...execution,profile:{id:other}}}}),all)
    assert.deepEqual(run({operationPatch:{connection:other},connections:[{id:other,origin}]}),all)
    assert.deepEqual(run({operationPatch:{id:'messages'},widgetPage:{...page,
      dataSources:[{...page.dataSources[0],operation:'messages'}]}}),all)
    assert.throws(()=>run({operationPatch:{availability:['view']}}),{code:'dependency'})
    assert.throws(()=>run({operationPatch:{effects:['read']}}),{code:'host'})
    assert.throws(()=>run({operationPatch:{execution:{...execution,action:'send'},effects:['create','outbound']}}),{code:'host'})
  }
})
