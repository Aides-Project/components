import assert from 'node:assert/strict'
import {test} from 'node:test'
import connector from '../../schemas/v1/connector.json' with {type:'json'}
import host from '../../schemas/v1/host.json' with {type:'json'}
import apple from '../../schemas/v1/apple.json' with {type:'json'}
import matrix from '../../schemas/v1/apple-matrix.json' with {type:'json'}
import {appleMatrix} from '../lib/generate-apple-schema.mts'
import routes from '../../specifications/v1/apple-routes.json' with {type:'json'}
import {appleReservedFields} from '../../sdk/testing/apple.mts'

test('The Apple schema derives every operation, profile and caller from the same offline table',()=>{
  assert.deepEqual(matrix,appleMatrix(),'Regenerate using node cli/lib/generate-apple-schema.mts')
  assert(connector.allOf.some(r=>r.$ref==='apple.json#/$defs/connector'))
  assert(host.oneOf.some(r=>r.$ref==='apple.json'))
  assert.equal(apple.$ref,'apple-matrix.json')
  const index=matrix.oneOf.flatMap(group=>{
    const profile=group.properties.execution.properties.profile.const.id
    return group.oneOf.flatMap(({properties:{id,execution,effects,availability}})=>{
      assert.equal(effects.minItems,effects.items.enum.length)
      assert.equal(effects.maxItems,effects.minItems)
      assert(effects.uniqueItems && availability.uniqueItems && availability.minItems===1)
      return id.enum.map(operation=>({profile,operation,action:execution.properties.action.const,
        effects:effects.items.enum,callers:availability.items.enum}))
    })
  })
  const key=(r:{profile:string,operation:string})=>r.profile+'.'+r.operation
  const byKey=(a:typeof routes[number],b:typeof routes[number])=>key(a).localeCompare(key(b))
  assert.deepEqual(index.sort(byKey),[...routes].sort(byKey))
  const profiles=matrix.$defs.singleProfile.anyOf.map(r=>r.items.then.properties.execution.properties.profile.const.id)
  assert.deepEqual(profiles,[...new Set(routes.map(r=>r.profile))])
})

test('Schema reserves host controls case insensitively and allows only a root apple selector',()=>{
  const denied=new RegExp(matrix.$defs.field.not.pattern)
  for(const name of [...appleReservedFields,'resource']) {
    assert(denied.test(name) && denied.test(name.toUpperCase()))
    assert(!denied.test(name+'Label'))
  }
  assert.deepEqual(apple.$defs.rootName.anyOf,[{const:'resource'},{$ref:'apple-matrix.json#/$defs/field'}])
  assert.deepEqual(apple.properties.resources.const,['apple'])
  assert.equal(apple.properties.input.properties.properties.properties.resource.properties.default.const,'apple')
  assert.equal(apple.$defs.nested.then.properties.additionalProperties.const,false)
})
