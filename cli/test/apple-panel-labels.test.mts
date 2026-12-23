import assert from 'node:assert/strict'
import {test} from 'node:test'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {applePanelLabels} from '../../sdk/testing/apple-labels.mts'
import {appleOperation} from '../../sdk/testing/apple.mts'
import type {AppleProfile} from '../../sdk/typescript/index.d.ts'
import table from '../../specifications/v1/apple-panel-labels.json' with {type:'json'}

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
const shapes={name:'Demo',input:{type:'object',additionalProperties:false},output:{type:'object'}} as const
const operations={
  'apple.contacts':appleOperation('apple.contacts',{...shapes,id:'search',availability:['view']}),
  'apple.notes':appleOperation('apple.notes',{...shapes,id:'list',availability:['view']}),
  'apple.music':appleOperation('apple.music',{...shapes,id:'list',availability:['view']}),
  'apple.photos':appleOperation('apple.photos',{...shapes,id:'list',availability:['view']}),
  'apple.translation':appleOperation('apple.translation',{...shapes,id:'translate',availability:['view']}),
  'apple.weather':appleOperation('apple.weather',{...shapes,id:'forecast',availability:['view','widget']})
}
type Profile=keyof typeof operations
const profiles=Object.keys(operations) as Profile[]
const labels=profiles.flatMap(p=>table[p].view)
const unknown=['ui.notes.review','ui.photos.confirm','ui.music.review','ui.music.custom','ui.weather.condition.future']
const dictionary=Object.fromEntries([...labels,...unknown].map(k=>[k,'Demo']))

function run(profile:Profile,en=dictionary,{kind='view',link='requires',agent=false,fr={}}={}) {
  const operation=operations[profile]
  const entry=kind+'s/demo.json'
  const manifest={schemaVersion:1,id:'demo',name:'Demo',version:'1.0.0',minAidesVersion:'0.8.1',
    connectors:[{id:'custom',name:'Demo',entry:'connector/custom.json'}],
    [kind+'s']:[{id:'demo',name:'Demo',entry,...link?{[link]:['connector:custom']}:{} }]}
  const page={presentationVersion:4,title:'Demo',layout:[{type:'text',text:'Demo'}],
    ...(profile==='apple.weather'?{dataSources:[{id:'forecast',operation:'forecast',input:{}}]}:{})}
  const files=new Map([['component.json',bytes(manifest)],[entry,bytes(page)],
    ['connector/custom.json',bytes({resources:[{id:'apple',type:'resource'}],
      operations:[agent?{...operation,availability:['agent']}:operation]})],
    ['locales/en.json',bytes(en)],['locales/fr.json',bytes(fr)]])
  return validate(unzip(pack(files))).locales!
}

test('SDK exposes only caller-specific, fixed Apple panel labels and cannot mutate the table',()=>{
  assert(applePanelLabels('apple.weather','widget').includes('ui.weather.temp'))
  assert(applePanelLabels('apple.weather','view').includes('ui.weather.temp'))
  assert.deepEqual(applePanelLabels('apple.calendar','view'),[])
  assert.deepEqual(applePanelLabels('toString' as AppleProfile,'view'),[])
  for(const p of profiles) {
    const keys=applePanelLabels(p,'view')
    assert.deepEqual(keys,table[p].view)
    assert.deepEqual(keys,[...new Set(keys)].sort())
    keys.pop()
    assert.deepEqual(applePanelLabels(p,'view'),table[p].view)
    assert.deepEqual(applePanelLabels(p,'widget'),p==='apple.weather'?table[p].widget:[])
  }
})

test('archive validation attributes native keys to a linked panel with a permitted caller',()=>{
  const unused=(keys:string[])=>Object.keys(dictionary).filter(k=>!keys.includes(k)).sort()
  for(const profile of profiles) {
    for(const link of ['requires','optionalRequires'])
      assert.deepEqual(run(profile,dictionary,{link}).unused,unused(table[profile].view))
    assert.deepEqual(run(profile,{}).unused,[])
  }
  assert.deepEqual(run('apple.notes',dictionary,{link:''}).unused,unused([]))
  assert.deepEqual(run('apple.contacts',dictionary,{agent:true}).unused,unused([]))
  assert.deepEqual(run('apple.contacts',dictionary,{kind:'widget'}).unused,unused([]))
  assert.deepEqual(run('apple.weather',dictionary,{kind:'widget',link:'optionalRequires'}).unused,
    unused(table['apple.weather'].widget))
})

test('only optional argument-free labels are allowed, with ordinary per-key English fallback',()=>{
  for(const p of profiles) {
    for(const key of table[p].view) assert.throws(()=>run(p,{[key]:'{value}'}),{code:'localization'})
    const [key,next]=table[p].view, fr={[key]:'Bonjour'}
    assert.throws(()=>run(p,{},{fr}),{code:'localization'})
    assert.throws(()=>run(p,{[key]:'Hello'},{fr:{[key]:'{arg}'}}),{code:'localization'})
    assert.deepEqual(run(p,{[key]:'Hello',[next]:'World'},{fr}).coverage.fr.missing,[next])
  }
  assert.throws(()=>run('apple.weather',{'ui.weather.legal':'{arg}'},{kind:'widget'}),{code:'localization'})
  assert.deepEqual(run('apple.weather',{'ui.weather.daily':'{arg}'},{kind:'widget'}).unused,['ui.weather.daily'])
  assert.deepEqual(run('apple.notes',{'ui.notes.review':'{value}'}).unused,['ui.notes.review'])
})
