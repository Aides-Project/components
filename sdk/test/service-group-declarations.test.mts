import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {groupDeclarations} from '../typescript/generate-service-groups.mts'

test('Standalone SDK declarations match the public group routes',()=>{
  const file=new URL('../typescript/service-group-routes.d.ts',import.meta.url)
  assert.equal(readFileSync(file,'utf8'),groupDeclarations())
})
