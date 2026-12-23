import assert from 'node:assert/strict'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {connector} from '../../conformance/apple/lookup.mts'
import {checkCases} from '../lib/cases.mts'
import vectors from '../../conformance/apple/vectors.json' with {type:'json'}
import routes from '../../specifications/v1/apple-routes.json' with {type:'json'}
import {readFileSync} from 'node:fs'
import {appleDeclarations} from '../../sdk/typescript/generate-apple.mts'
import {appleConnectorIssue,appleInputAllowed,appleOperation,appleReservedFields} from '../../sdk/testing/apple.mts'
import {hostIssue} from '../../sdk/testing/host.mts'
import {eligible} from '../../sdk/testing/eligibility.mts'

test('Every Apple v1 route has one independent positive case and exact caller and effect ceilings',()=>{
  const keys=new Set<string>()
  for(const r of routes) {
    const name=r.profile+'.'+r.operation
    assert.match(name,/^apple\.[a-z]+\.[a-z]+$/)
    assert(!keys.has(name),name)
    keys.add(name)
    const op=vectors.find(v=>v.valid && v.name===name)!.connector.operations[0]
    assert.equal(hostIssue(op),undefined,name)
    assert.deepEqual(op.availability,r.callers)
    assert.deepEqual(op.effects,r.effects)
    assert.equal(op.execution.action,r.action)
    for(const caller of ['agent','view','widget','automation','script','operator'])
      assert.equal(eligible({...op,availability:[caller]},caller),r.callers.includes(caller),name+'/'+caller)
    for(const effect of ['read','create','update','delete','outbound','execute']){
      const effects=r.effects.includes(effect)?r.effects.filter(x=>x!==effect):[...r.effects,effect]
      assert.equal(hostIssue({...op,effects}),'effects',name+'/'+effect)
    }
    for(const action of ['read','create','update','delete','execute','constructor','toString','__proto__'])
      assert.equal(!!hostIssue({...op,execution:{...op.execution,action}}),action!==r.action,name+'/'+action)
  }
})

test('SDK checks each shared Apple operation and connector independently of the package version',()=>{
  for(const {name,minimum,connector,valid} of vectors) {
    const validDescriptor=connector.operations.every(op=>!hostIssue(op)) && !appleConnectorIssue(connector)
    assert.equal(validDescriptor,valid || minimum!=='0.8.1',name)
    for(const op of connector.operations) {
      for(const caller of ['agent','view','widget','automation','script'])
        assert.equal(eligible(op,caller),!hostIssue(op) && op.availability.includes(caller),name+'/'+caller)
    }
  }
})

test('Apple inputs cannot supply nested host instructions or select a different resource',()=>{
  const op=vectors[0].connector.operations[0]
  const closed={type:'object',additionalProperties:false}
  for(const key of [...appleReservedFields,'Resource','resource']){
    const fields={[key.toUpperCase()]:{type:'string'}}
    const value={[key.toUpperCase()]:'test'}
    assert(!appleInputAllowed(value),key)
    assert(!appleInputAllowed({rows:[value]}),key)
    for(const extra of [{properties:fields},{default:{rows:[value]}},{enum:[value]},
      {properties:{rows:{type:'array',items:{...closed,properties:fields}}}}])
      assert.equal(hostIssue({...op,input:{...closed,...extra}}),'input',key)
  }
  assert(appleInputAllowed({resource:'apple',rows:[{title:'action',data:null}]}))
  for(const input of [null,[],true,'apple',{resource:'other'},{resource:null},{rows:[{resource:'apple'}]},
      {value:Infinity},{value:undefined},{a:{b:{c:{d:{e:{f:{g:{h:{i:0}}}}}}}}}])
    assert(!appleInputAllowed(input))
})

test('Apple v1 validates each object and array budget before authorizing a value',()=>{
  const fields=Object.fromEntries(Array.from({length:128},(_,i)=>['key'+i,i]))
  assert(appleInputAllowed({rows:[fields]}))
  assert(!appleInputAllowed({rows:[{...fields,extra:true}]}))
  assert(appleInputAllowed({rows:Array(10_000).fill(0)}))
  assert(!appleInputAllowed({rows:Array(10_001).fill(0)}))
})

test('TypeScript routes and generated descriptors match the independent conformance cases',()=>{
  const path=new URL('../../sdk/typescript/apple-routes.d.ts',import.meta.url)
  assert.equal(readFileSync(path,'utf8'),appleDeclarations())
  for(const {profile,operation} of routes){
    const sample=vectors.find(v=>v.name===profile+'.'+operation)!.connector.operations[0]
    const {resources,effects,execution,...declaration}=sample
    const result=appleOperation(profile,declaration)
    assert.deepEqual(result,sample)
    result.effects.pop()
    assert.deepEqual(appleOperation(profile,declaration),sample)
    assert.throws(()=>appleOperation(profile,sample),/derived/)
    assert.throws(()=>appleOperation(profile,{...declaration,id:'unknown'}),/Unknown/)
    assert.throws(()=>appleOperation(profile,{...declaration,availability:['script']}),/availability/)
  }
})

test('The documented authoring example keeps its View-only contract and cases',()=>{
  const [op]=connector.operations
  assert.equal(hostIssue(op),undefined)
  assert.equal(appleConnectorIssue(connector),undefined)
  assert.deepEqual(op.availability,['view'])
  const route=vectors.find(v=>v.name==='apple.dictionary.lookup')!.connector.operations[0]
  assert.deepEqual(op,{...route,name:'Look up a term',availability:['view']})
  const path=fileURLToPath(new URL('../../conformance/apple/contracts.json',import.meta.url))
  assert.equal(checkCases(path,[{id:'dictionary',...connector}]),20)
})

test('WeatherKit is restricted to attributed native displays, independently of caller order',()=>{
  const sample=vectors.find(v=>v.name==='apple.weather.forecast')!.connector.operations[0]
  const {resources,effects,execution,...declaration}=sample
  for(const availability of [['view'],['widget'],['widget','view'],['view','widget']])
    assert.deepEqual(appleOperation('apple.weather',{...declaration,availability}),{...sample,availability})
  for(const caller of ['agent','script','automation','View','unknown']){
    for(const availability of [[caller],['view',caller],[caller,'widget'],['view',caller,'widget']]){
      assert.throws(()=>appleOperation('apple.weather',{...declaration,availability}),/availability/)
      for(const current of ['view','widget',caller]) assert(!eligible({...sample,availability},current))
    }
  }
})
