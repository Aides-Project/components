import {test} from 'node:test'
import assert from 'node:assert/strict'
import {appleOperation} from '../../sdk/testing/apple.mts'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
const booleans=['ui.bool.false','ui.bool.true']
const templates=['ui.template_default','ui.template_clear','ui.template_next']
const states=['local','cloudOnly','downloading','pendingUpload','synced','conflict','error','unknown'].map(x=>'ui.state.'+x)
const save=['ui.status.verified',...states]
const show=['ui.status.playing','ui.status.stopped']
const kinds=['text','number','boolean','date','empty'].map(x=>'ui.kind.'+x)
const labels=[...booleans,...templates,...save,...show,...kinds,'ui.status.opened','ui.kind.private','ui.state.private']
const en=Object.fromEntries(labels.map(k=>[k,'Label']))
const shape={type:'object' as const, additionalProperties:false}
function run(profile:'apple.pages'|'apple.numbers'|'apple.keynote',messages=en,link='requires',view=true) {
  const common=['templates','create','inspect','open'] as const
  const availability=view ? ['view' as const] : ['agent' as const]
  const operations=common.filter(id=>view||id!=='open').map(id=>appleOperation(profile,{id,name:id,
    availability,input:shape,output:shape}))
  if(profile==='apple.keynote' && view) operations.push(appleOperation(profile,{id:'present',name:'Show',
    availability:['view'],input:shape,output:shape}))
  const manifest={schemaVersion:1,name:'Demo',id:'demo',version:'1.0.0',minAidesVersion:'0.8.1',
    connectors:[{id:'custom',name:'Demo',entry:'connector/custom.json'}],
    views:[{id:'demo',name:'Demo',entry:'views/demo.json',...link?{[link]:['connector:custom']}:{} }]}
  const files=new Map([['component.json',bytes(manifest)],['connector/custom.json',bytes({operations,
    resources:[{id:'apple',type:'resource'}]})],['locales/en.json',bytes(messages)],
    ['locales/fr.json',bytes({'ui.bool.true':'Oui'})],
    ['views/demo.json',bytes({presentationVersion:4,title:'Demo',layout:[{type:'text',text:'Demo'}]})]])
  return validate(unzip(pack(files))).locales!
}

test('iWork native labels depend on a View-accessible host profile, independent of connector name',()=>{
  const unused=(keys:string[])=>labels.filter(k=>![...booleans,...keys].includes(k)).sort()
  const documents=[...templates,...save,'ui.status.opened']
  assert.deepEqual(run('apple.pages').unused,unused(documents))
  assert.deepEqual(run('apple.keynote',en,'optionalRequires').unused,unused([...documents,...show]))
  assert.deepEqual(run('apple.numbers').unused,unused([...templates,...kinds]))
  assert.deepEqual(run('apple.pages',en,'').unused,unused([]))
  assert.deepEqual(run('apple.pages',en,'requires',false).unused,unused([]))
  assert.equal(run('apple.pages').coverage.fr.translated,1)
})

test('native labels cannot take arguments or be defined only in a translation',()=>{
  for(const key of labels.filter(k=>!k.endsWith('.private'))) {
    const profile=key.startsWith('ui.kind.')?'apple.numbers':'apple.keynote'
    assert.throws(()=>run(profile,{...en,[key]:'{value}'}),{code:'localization'})
  }
  assert.throws(()=>run('apple.pages',{}),{code:'localization'})
  assert.doesNotThrow(()=>run('apple.pages',{'ui.bool.true':'Yes','ui.status.playing':'{value}'}))
})
