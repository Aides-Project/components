import {test} from 'node:test'
import assert from 'node:assert/strict'
import connector from '../../schemas/v1/connector.json' with {type:'json'}
import host from '../../schemas/v1/host.json' with {type:'json'}
import schema from '../../schemas/v1/drive.json' with {type:'json'}
import {driveSchema} from '../lib/generate-drive-schema.mts'

test('Drive Schema matches the SDK descriptors and is required by both host and connector',()=>{
  assert.deepEqual(schema,driveSchema(),'Regenerate using node cli/lib/generate-drive-schema.mts')
  assert(connector.allOf.some(r=>r.$ref==='drive.json#/$defs/connector'))
  assert(host.allOf.some(r=>r.$ref==='drive.json#/$defs/host'))
  assert.equal(schema.$defs.host.then.oneOf.length,9)
  const [view,agent]=schema.$defs.connector.then.oneOf
  assert.equal(view.properties.operations.items.oneOf.length,8)
  assert.equal(agent.properties.operations.items.oneOf.length,3)
})
