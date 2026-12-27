import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import vectors from '../../conformance/host.json' with {type:'json'}
import schema from '../../schemas/v1/host.json' with {type:'json'}
import {eligible} from '../../sdk/testing/eligibility.mts'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

function files({minimum,connector}:typeof vectors[number],entry='connector/demo.json') {
  const manifest={schemaVersion:1,id:'demo',name:'Demo',version:'1.0.0',minAidesVersion:minimum,
    connectors:[{id:'demo',name:'Demo',entry}]}
  return new Map([['component.json',Buffer.from(JSON.stringify(manifest))],[entry,Buffer.from(JSON.stringify(connector))]])
}

for(const vector of vectors) test('Host contract / '+vector.name,()=>{
  const source=files(vector)
  for (const input of [source,unzip(pack(source))]) {
    if(vector.valid) assert.doesNotThrow(()=>validate(input))
    else assert.throws(()=>validate(input),err=>err.field.startsWith('connector/demo.json#/operations/0/'))
  }
  // The SDK has no package context for cross-entry and version checks.
  if (['old client','prerelease','unknown resource','undeclared account'].includes(vector.name)) return
  const op=vector.connector.operations[0]
  for(const caller of ['agent','view','widget','automation','script'])
    assert.equal(eligible(op,caller),vector.valid && op.availability.includes(caller))
})

test('Host action set, effect requirements and caller ceilings match all positive vectors',()=>{
  const covered=new Set<string>()
  for (const vector of vectors.filter(v=>v.valid)){
    const op=vector.connector.operations[0]
    const e=op.execution
    covered.add(e.capability+'.'+e.action)
    for(const caller of ['agent','view','widget','automation','script'])
      assert.equal(eligible({...op,availability:[caller]},caller),op.availability.includes(caller),vector.name+'/'+caller)
    for(const effect of ['read','create','update','delete','outbound','execute']){
      const effects=op.effects.includes(effect)?op.effects.filter(x=>x!==effect):[...op.effects,effect]
      assert.equal(eligible({...op,effects},'view'),false,vector.name+'/'+effect)
    }
    assert.equal(eligible({...op,effects:[...op.effects].reverse()},'view'),true)
    for(const action of ['constructor','toString','__proto__'])
      assert.equal(eligible({...op,execution:{...e,action}},'view'),false)
  }
  assert.deepEqual(covered,new Set(schema.oneOf.flatMap(rule=>{
    // Apple operations are distinguished by profile and operation ID.
    // The complete cross-product is checked in apple-schema.test.mts.
    if(rule.$ref==='apple.json') return []
    const {capability,action}=rule.properties.execution.properties
    return (action.enum??[action.const]).map(name=>capability.const+'.'+name)
  })))
})

test('Inspect, check typed cases and verify a host ZIP from an unrelated checkout',t=>{
  const root=mkdtempSync(join(tmpdir(),'host-check-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const invoke=(...args:string[])=>JSON.parse(execFileSync(process.execPath,
    [join(import.meta.dirname,'../index.mts'),...args,'--json'],{cwd:root,encoding:'utf8'}))
  mkdirSync(join(root,'component/connectors'),{recursive:true})
  const vector=vectors.find(v=>v.name==='file.read')!
  for(const [path,bytes] of files({...vector,minimum:'0.8.6'},'connectors/demo.json')) writeFileSync(join(root,'component',path),bytes)
  const info=invoke('inspect','component','types.d.ts')
  assert.deepEqual(info.hostRequirements,{file:1})
  assert.deepEqual(info.hostOperations,[{connector:'demo',operation:'run',...vector.connector.operations[0].execution}])
  assert.match(readFileSync(join(root,'types.d.ts'),'utf8'),/"reference": string/)
  const sample={connector:'demo',operation:'run',caller:'agent',input:{reference:'synthetic'},output:{size:3},expect:'accept'}
  writeFileSync(join(root,'cases.json'),JSON.stringify([sample,{...sample,caller:'script',expect:'deny'},
    {...sample,input:{path:'synthetic'},expect:'deny'},{...sample,output:{size:-1},expect:'deny'}]))
  assert.equal(invoke('test','component','cases.json').cases,4)
  const result=invoke('package','component')
  const path='dist/'+result.filename
  assert.equal(invoke('verify',path,path+'.sha256').sha256,result.sha256)
})

test('Git page sources allow only summaries on widgets and never run a mutation on load',()=>{
  function source(action:string,kind:'view'|'widget') {
    const vector=vectors.find(v=>v.name==='command.'+action)!
    const input=files(vector)
    const entry=kind+'s/status.json'
    const manifest=JSON.parse(input.get('component.json')!.toString())
    manifest[kind+'s']=[{id:'status',name:'Status',requires:['connector:demo'],entry}]
    input.set('component.json',Buffer.from(JSON.stringify(manifest)))
    input.set('locales/en.json',Buffer.from('{"component.name":"Demo"}'))
    input.set(entry,Buffer.from(JSON.stringify({presentationVersion:4,title:'Status',
      dataSources:[{id:'repo',operation:'run'}],layout:[{type:'text',source:'repo',fields:['branch']}]})))
    validate(unzip(pack(input)))
  }
  assert.doesNotThrow(()=>source('summary','widget'))
  assert.doesNotThrow(()=>source('status','view'))
  assert.throws(()=>source('status','widget'),{code:'dependency'})
  for (const action of ['stage','commit','read'])
    assert.throws(()=>source(action,'view'),{code:'dependency'})
})

test('Git declarations report the profile responsible for a rejected operation',()=>{
  for (const name of ['summary without git profile','stage with other profile']) {
    const vector=vectors.find(v=>v.name===name)!
    assert.throws(()=>validate(files(vector)),{
      code:'host',field:'connector/demo.json#/operations/0/execution/profile',message:/\{"id":"git"\}/
    })
  }
})
