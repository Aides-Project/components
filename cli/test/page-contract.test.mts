import assert from 'node:assert/strict'
import {test} from 'node:test'
import vectors from '../../conformance/page-contract.json' with {type:'json'}
import {validate} from '../lib/validator.mts'

function validatePage(testCase:Record<string,any>,node?:unknown) {
  const manifest={id:'example',name:'Example',version:'1.0.0',minAidesVersion:testCase.host??'0.8.0',schemaVersion:1,
    connectors:[{id:'source',name:'Source',entry:'connector/source.json'}],
    views:[{id:'page',name:'Page',entry:'views/page.json',requires:testCase.unbound?[]:['connector:source']}]}
  const object={type:'object',properties:{value:{type:'string'}},required:['value']}
  const connector={operations:['read','save','internal'].map(id=>({id,name:id,input:object,output:object,
    availability:[id==='internal'?'script':'view'],effects:[id==='save'?'create':'read'],
    execution:id==='save'?{adapter:'storage',action:'commit',slot:'records',collection:'records'}:{adapter:'files',action:'read',name:'file.txt'}})),
    datasets:[{id:'records',version:1,collections:[{id:'records',schema:object}]}]}
  const page={title:'Page',presentationVersion:4,state:{v:'text'},
    dataSources:[{id:'rows',operation:testCase.operation??'read',input:testCase.input??{value:'$state.v'}}],
    layout:[node??{type:'text',source:'rows',fields:[testCase.field??'value']}]}
  const files={'component.json':manifest,'connector/source.json':connector,'views/page.json':page,'locales/en.json':{'component.name':'Example'}}
  return validate(new Map(Object.entries(files).map(([path,data])=>[path,Buffer.from(JSON.stringify(data))])))
}
for(const vector of vectors) test('Page contract / '+vector.name,()=>{
  if (vector.ok) assert.doesNotThrow(()=>validatePage(vector))
  else assert.throws(()=>validatePage(vector),{code:'dependency'})
})
test('Native editors are versioned and validated before packaging',()=>{
  for(const host of ['0.7.9','0.8.0-beta.1']) assert.throws(()=>validatePage({host}))
  for(const type of ['date','time','dateRange','decimal','number','file','multiline','search','picker','segmented','multiselect']){
    const control={type,id:'draft',title:'Field',...['picker','segmented','multiselect'].includes(type)?{options:['a','b'],optionLabels:['A','B']}:{}}
    assert.doesNotThrow(()=>validatePage({},control))
    assert.throws(()=>validatePage({},{...control,required:'yes'}))
  }
  assert.throws(()=>validatePage({},{type:'list',source:'rows',fields:['value'],reference:['secret']}))
})
