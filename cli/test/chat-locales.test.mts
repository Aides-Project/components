import {test} from 'node:test'
import assert from 'node:assert/strict'
import samples from '../../conformance/chat-summary.json' with {type:'json'}
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import type {Obj} from '../lib/fields.mts'

function check(patch:(files:Obj)=>void,fixture='storage-list-inferred-row') {
  const files:Obj=structuredClone(samples.find(sample=>sample.name===fixture)!.files)
  patch(files)
  const bytes=new Map(Object.entries(files).map(([path,data])=>[path,Buffer.from(JSON.stringify(data))]))
  const before=validate(bytes).locales!
  assert.deepEqual(validate(unzip(pack(bytes))).locales,before)
  return before
}

function explicit(files:Obj) {
  const page=files['views/panel.json']
  page.chat[0].fields=['status','items.point.kind','items.title','items.active']
  files['connector/local.json'].operations[0].output={type:'object',properties:{
    status:{type:'string',enum:['ok','rateLimited','with.dot','中文']},
    items:{type:'array',items:{type:'object',properties:{
      point:{type:'object',properties:{kind:{type:'string',enum:['large','plain-text','under_score']}}},
      title:{type:'string'},active:{type:'boolean',enum:[true,false]},secret:{type:'string',enum:['open']}
    }}}
  }}
}

test('Chat counts selected native field names and literal output enum labels only',()=>{
  const expected=['field.active','field.kind','field.status','field.title','ui.kind.large',
    'ui.kind.plain-text','ui.kind.under_score','ui.status.ok','ui.status.rateLimited']
  const unrelated=['chat.field.title','field.secret','ui.active.true','ui.kind.unknown','ui.secret.open',
    'ui.status.with.dot','ui.title.anything']
  const result=check(files=>{
    explicit(files)
    for(const key of [...expected,...unrelated]) files['locales/en.json'][key]='Label'
    files['locales/zh-Hans.json']={title:'列表','field.title':'名称','ui.status.ok':'正常'}
  })
  assert.deepEqual(result.unused,unrelated)
  assert(result.coverage['zh-Hans'].missing.includes('ui.kind.plain-text'))
  assert.deepEqual(check(explicit).unused,[]) // Missing optional labels preserve the original value.
})

test('Native chat labels cannot consume arguments or plurals in English or translations',()=>{
  for(const key of ['component.name','op.list','field.kind','ui.status.ok','ui.kind.large']) {
    for(const text of ['{name}',{other:'{count} labels'}]) {
      for(const tag of ['en','zh-Hans']) assert.throws(()=>check(files=>{
        explicit(files)
        files['locales/en.json'][key]='Name'
        const table=files['locales/'+tag+'.json']??={}
        table[key]=text
      }),{code:'localization'})
    }
  }
})

test('A detached Agent result uses its own schema even when a page operation has the same ID',()=>{
  const result=check(files=>{
    const manifest=files['component.json']
    manifest.connectors.push({id:'private',entry:'connector/private.json',name:'Agent'})
    files['connector/private.json']=structuredClone(files['connector/local.json'])
    const card=files['views/panel.json'].chat[0]
    Object.assign(card,{mode:'temporary',connector:'private',fields:['status']})
    for(const [id,value] of [['local','manual'],['private','read']]) {
      files['connector/'+id+'.json'].operations[0].output={type:'object',properties:{status:{type:'string',enum:[value]}}}
      files['locales/en.json']['ui.status.'+value]='Label'
    }
  })
  assert.deepEqual(result.unused,['ui.status.manual'])
})

test('Inferred storage rows offer field labels without inventing output enums',()=>{
  const result=check(files=>{
    files['connector/local.json'].datasets[0].collections[0].schema.properties.title.enum=['sample']
    Object.assign(files['locales/en.json'],{'field.title':'Title','ui.title.sample':'Sample'})
  })
  assert.deepEqual(result.unused,['ui.title.sample'])
})

test('Entries and dedicated map surfaces do not request generic result labels',()=>{
  for(const name of ['entry-only','apple-map-receipt']) {
    const result=check(files=>{files['locales/en.json']['field.name']='Name'},name)
    assert.deepEqual(result.unused,['field.name'])
  }
})

test('Widget summaries count only declared nested status choices from their source',()=>{
  const result=check(files=>{
    const manifest=files['component.json']
    const [entry]=manifest.views
    const page=files[entry.entry]
    delete manifest.views
    delete files[entry.entry]
    entry.entry='widgets/traffic.json'
    manifest.widgets=[entry]
    files[entry.entry]=page
    page.chat[0].fields=['items.status']
    const op=files['connector/local.json'].operations[0]
    op.availability=['agent','widget']
    op.output={type:'object',properties:{
      status:{type:'string',enum:['ok']},
      items:{type:'array',items:{type:'object',properties:{
        status:{type:'string',enum:['empty','restricted','unavailable','rateLimited']}
      }}}
    }}
    Object.assign(files['locales/en.json'],{
      'field.status':'Status','ui.status.empty':'Empty','ui.status.restricted':'Restricted',
      'ui.status.unavailable':'Unavailable','ui.status.rateLimited':'Rate limited','ui.status.ok':'OK'
    })
  })
  assert.deepEqual(result.unused,['ui.status.ok'])
})

test('Chat counts the static component and selected operation names without treating every operation as selected',()=>{
  for(const mode of ['temporary','summary']) {
    const result=check(files=>{
      const {operations}=files['connector/local.json']
      operations.push({...operations[0],id:'unselected'})
      files['views/panel.json'].chat[0].mode=mode
      Object.assign(files['locales/en.json'],{'component.name':'Reading','op.list':'List books','op.unselected':'Other'})
      files['locales/zh-Hans.json']={'op.list':'列出图书'}
    })
    assert.deepEqual(result.unused,['op.unselected'])
    assert(result.coverage['zh-Hans'].missing.includes('component.name'))
  }
  const entry=check(files=>{
    Object.assign(files['locales/en.json'],{'component.name':'Reading','op.list':'List books'})
  },'entry-only')
  assert.deepEqual(entry.unused,['op.list'])
})
