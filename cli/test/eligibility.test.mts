import assert from 'node:assert/strict'
import {test} from 'node:test'
import {connector} from '../lib/entries.mts'
import {eligible} from '../../sdk/testing/eligibility.mts'
import cases from '../../conformance/eligibility.json' with {type:'json'}
const base = {connections:[{id:'account',origin:'https://example.org'}],resources:[{id:'station'}],
  datasets:[{id:'items',version:1,collections:[{id:'items',schema:{type:'object'}}]}]}
for (const [i,{operation,allowed}] of cases.entries()) {
  test('SDK and package contract / '+i+' '+operation.execution.adapter,()=>{
    for(const caller of operation.availability){
      const op={...operation,availability:'refresh'in operation.execution && caller!=='automation'?[caller,'automation']:[caller]}
      const verify=()=>connector({...base,operations:[op]},'connector/demo.json#','0.8.0')
      const expected=allowed.includes(caller)
      assert.equal(eligible(op,caller),expected,caller)
      if(expected) assert.doesNotThrow(verify)
      else assert.throws(verify)
    }
  })
}
test('service mapping cannot change authority or exceed the page budget',()=>{
  const read=cases[1].operation
  for(const override of [{bind:['missing']},{pagination:['limit']},{retries:3},{map:{secret:'token'}},
    {url:'https://example.org/{missing}'},{resourceFields:['origin']},{errors:{'200':'denied'}}]){
    assert.throws(()=>connector({...base,operations:[{...read,availability:['view'],execution:{...read.execution,...override}}]},'sample','0.8.0'))
  }
})
