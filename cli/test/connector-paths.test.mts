import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import vectors from '../../conformance/connector-paths.json' with {type:'json'}
import {folder,pack,sha256,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

for(const {id,valid,files} of vectors) test('Connector paths / '+id,()=>{
  const tree=new Map(Object.entries(files).map(([path,source])=>[path,Buffer.from(source)]))
  const zip=pack(tree)
  if(id==='legacy') assert.equal(sha256(zip),'b27ea3a424158a6965db79824d2864d3f0eea16b6754b2e7f4efc89014d577d5')
  for(const read of [()=>tree,()=>unzip(zip)]) {
    if(!valid) assert.throws(()=>validate(read()))
    else {
      const source=read()
      validate(source)
      if(id==='legacy') assert.throws(()=>validate(source,'publish'),{code:'migration'})
      else validate(source,'publish')
      assert.deepEqual(pack(source),zip)
    }
  }
})

test('An empty second connector directory is rejected before packing',t=>{
  const root=mkdtempSync(join(tmpdir(),'roots-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const name of ['connector','connectors']) mkdirSync(join(root,name))
  assert.throws(()=>folder(root),{code:'path'})
})
