import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import vectors from '../../conformance/connector-paths.json' with {type:'json'}
import {folder,pack,sha256,unzip} from '../lib/archive.mts'
import {init,add} from '../lib/project.mts'
import {checkPublication} from '../lib/publication-command.mts'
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

test('Scaffolding only creates plural paths and never lowers a higher minimum',t=>{
  const root=mkdtempSync(join(tmpdir(),'scaffold-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const minimum of ['0.5.0','0.8.6-rc.1','0.8.6+build','0.9.1']) {
    const dir=join(root,minimum)
    init(dir,'demo')
    const {manifest}=validate(folder(dir))
    writeFileSync(join(dir,'component.json'),JSON.stringify({...manifest,minAidesVersion:minimum}))
    for(const id of ['one','two']) assert.equal(add(dir,'connector',id).entry,'connectors/'+id+'.json')
    const m=validate(unzip(pack(folder(dir))),'publish').manifest
    assert.equal(m.minAidesVersion,['0.5.0','0.8.6-rc.1'].includes(minimum)?'0.8.6':minimum)
  }
})

test('Legacy sources must be migrated before writing or preparing a release',t=>{
  const root=mkdtempSync(join(tmpdir(),'old-source-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const dir=join(root,'component')
  for(const [name,data] of Object.entries(vectors.find(row=>row.id==='legacy')!.files)) {
    mkdirSync(dirname(join(dir,name)),{recursive:true})
    writeFileSync(join(dir,name),data)
  }
  const archive=pack(folder(dir))
  for(const kind of ['connector','view','widget','skill']) {
    assert.throws(()=>add(dir,kind,'another'),{code:'migration',message:/execution.script/})
    assert.deepEqual(pack(folder(dir)),archive)
  }
  assert.throws(()=>checkPublication(root,'1.0.1'),{code:'migration'})
  const empty=join(root,'empty')
  init(empty,'empty')
  mkdirSync(join(empty,'connector'))
  assert.throws(()=>add(empty,'connector','one'),{code:'migration'})
  validate(folder(empty))
})
