import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validate} from '../lib/validator.mts'
import example from '../../conformance/presentation.json' with {type:'json'}

function check(page:unknown, minAidesVersion='0.6.0') {
  const component = {schemaVersion:1,version:'1.1.0',minAidesVersion,name:'Demo',id:'demo',
    connectors:[{id:'data',name:'Data',entry:'connector/data.json'}],
    views:[{requires:['connector:data'],id:'example',name:'Example',entry:'views/example.json'}]}
  const connector={operations:[{id:'list',name:'List',input:{type:'object'},output:{type:'object'},
    effects:['read'],availability:['view'],execution:{adapter:'files',action:'read',name:'example.txt'}}]}
  return validate(new Map([['connector/data.json',Buffer.from(JSON.stringify(connector))],['component.json',Buffer.from(JSON.stringify(component))],['views/example.json',Buffer.from(JSON.stringify(page))]]))
}

test('legacy presentation and opted-in controls are independently versioned',()=>{
  check({title:'Old',layout:[{type:'text'}]},'0.5.0')
  check(example)
  for (const min of ['0.5.9','0.6.0-rc.1']) assert.throws(()=>check(example,min))
  const {presentationVersion, translations, ...legacy} = example
  assert.throws(()=>check(legacy))
  assert.throws(()=>check({...example,presentationVersion:3}))
  assert.throws(()=>check({...example,translations:{Amount:['invalid']}}))
})
for(const node of [
  {type:'web'}, {type:'calendar',createAction:'missing'}, {type:'result',action:'missing',fields:['body']},
  {type:'sheet',title:'Empty'}, {type:'list',fields:['value','value']}, {type:'text',documents:true},
  ...[{format:'decimal',unitOne:'change'},{format:'amount'},{format:'currency'},{format:'decimal',scale:9},{format:'dateTime',timeZone:'unknown'},
    {format:'decimal',signed:42},{script:'untrusted'}].map(spec=>({type:'stat',fields:['n'],columns:{n:{label:'N',...spec}}}))
]) test('invalid presentation rejected '+JSON.stringify(node),()=>{
  assert.throws(()=>check({...example,layout:[node]}))
})
