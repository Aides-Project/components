import assert from 'node:assert/strict'
import {test} from 'node:test'
import vectors from '../../conformance/apple/vectors.json' with {type:'json'}
import routes from '../../specifications/v1/apple-routes.json' with {type:'json'}
import {appleConnectorIssue,appleInputAllowed,appleReservedFields} from '../../sdk/testing/apple.mts'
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
