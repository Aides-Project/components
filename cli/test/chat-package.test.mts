import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import samples from '../../conformance/chat-summary.json' with {type:'json'}

for(const {name,valid,files} of samples) test('Chat package — '+name,()=>{
  const raw=new Map(Object.entries(files).map(([path,item])=>[path,Buffer.from(JSON.stringify(item))]))
  for(const source of [raw,unzip(pack(raw))]) {
    if(valid) assert.deepEqual(validate(source).chatPages,name==='legacy-unchanged'?[]:['views/panel.json'])
    else assert.throws(()=>validate(source),(e:any)=>e.field?.includes('#/chat'))
  }
})

function modified(change:(files:any)=>void) {
  const files=structuredClone(samples[0].files)
  change(files)
  return validate(new Map(Object.entries(files).map(([path,item])=>[path,Buffer.from(JSON.stringify(item))])))
}

test('Presentation field names are literal. Only display slots refer to translated messages.',()=>{
  const {locales}=modified(files=>{
    files['locales/en.json'].secret='Private'
    files['locales/zh-Hans.json']={title:'列表'}
  })
  assert.deepEqual(locales?.unused,['secret'])
  assert.deepEqual(locales?.coverage['zh-Hans'].missing,['secret'])
  assert.throws(()=>modified(files=>{delete files['locales/en.json'].title}),{code:'localization'})
  assert.throws(()=>modified(files=>{files['views/panel.json'].chat[0].fields=['@l10n:title']}),{code:'chat'})
})

test('Chat version comparison accepts stable builds and rejects incompatible or unrepresentable versions',()=>{
  for(const version of ['0.8.3','0.8.3+local','0.8.4-rc.1','0.9.0','1.0.0'])
    modified(files=>{files['component.json'].minAidesVersion=version})
  for(const version of ['0.8.2+local','0.8.3-rc.1+local','9223372036854775808.0.0'])
    assert.throws(()=>modified(files=>{files['component.json'].minAidesVersion=version}),{code:'version'})
})

test('One source per page, one required connector per summary, no implicit or private fields',()=>{
  assert.throws(()=>modified(files=>{
    const chat=files['views/panel.json'].chat
    chat.push({...chat[0],layout:'table'})
  }),{code:'duplicate'})
  assert.throws(()=>modified(files=>{
    const view=files['component.json'].views[0]
    view.optionalRequires=view.requires
    delete view.requires
  }),{code:'dependency'})
  for(const format of ['credential','resource','account','dataset','reference','attachment'])
    assert.throws(()=>modified(files=>{
      files['connector/local.json'].datasets[0].collections[0].schema.properties.title.format=format
    }),{code:'chat'})
  for(const field of ['constructor','toString','items.__proto__','items.constructor'])
    assert.throws(()=>modified(files=>{files['views/panel.json'].chat[0].fields=[field]}),{code:'chat'})
})
