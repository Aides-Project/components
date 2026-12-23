import assert from 'node:assert/strict'
import {test} from 'node:test'
import vectors from '../../conformance/page-contract.json' with {type:'json'}
import mixed from '../../conformance/page-fields.json' with {type:'json'}
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

function validatePage(testCase:Record<string,any>,node?:unknown) {
  const manifest={id:'example',name:'Example',version:'1.0.0',minAidesVersion:testCase.host??'0.8.0',schemaVersion:1,
    connectors:[{id:'source',name:'Source',entry:'connector/source.json'}],
    views:[{id:'page',name:'Page',entry:'views/page.json',requires:testCase.unbound?[]:['connector:source']}]}
  const object={type:'object',properties:{value:{type:'string'}},required:['value']}
  const connector={operations:['read','save','internal'].map(id=>({id,name:id,input:object,output:testCase.output??object,
    availability:[id==='internal'?'script':'view'],effects:[id==='save'?'create':'read'],
    execution:id==='save'?{adapter:'storage',action:'commit',slot:'records',collection:'records'}:{adapter:'files',action:'read',name:'file.txt'}})),
    datasets:[{id:'records',version:1,collections:[{id:'records',schema:object}]}]}
  const page={title:'Page',presentationVersion:testCase.version??4,actions:testCase.actions,state:{v:'text'},
    dataSources:[{id:'rows',operation:testCase.operation??'read',input:testCase.input??{value:'$state.v'}}],
    layout:testCase.layout??[node??{type:'text',source:'rows',fields:[testCase.field??'value']}]}
  const files={'component.json':manifest,'connector/source.json':connector,'views/page.json':page,'locales/en.json':{'component.name':'Example'}}
  const input=new Map(Object.entries(files).map(([path,data])=>[path,Buffer.from(JSON.stringify(data))]))
  return validate(testCase.archive?unzip(pack(input)):input)
}
for(const vector of vectors) test('Page contract / '+vector.name,()=>{
  if (vector.ok) assert.doesNotThrow(()=>validatePage(vector))
  else assert.throws(()=>validatePage(vector),{code:'dependency'})
})
for(const vector of mixed.cases) test('Page fields / '+vector.name,()=>{
  for(const archive of [false,true]) {
    const check=()=>validatePage({...vector,output:mixed.output,archive})
    if(vector.ok) assert.doesNotThrow(check)
    else assert.throws(check,{code:'dependency'})
  }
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
