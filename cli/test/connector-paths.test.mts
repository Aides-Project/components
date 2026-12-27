import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync,mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import schema from '../../schemas/v1/connector.json' with {type:'json'}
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

test('Script schema accepts both exact roots with normal, bounded script paths',()=>{
  const pattern=new RegExp(schema.$defs.legacyExecution.properties.script.pattern)
  for(const root of ['connector','connectors']) {
    for(const file of ['run.js','sub-dir/a..b.js','one/two/three/four/x.js'])
      assert.match(root+'/scripts/'+file,pattern)
    for(const file of ['../run.js','nested/./run.js','/.js','one/two/three/four/five/x.js','run.js.txt'])
      assert.doesNotMatch(root+'/scripts/'+file,pattern)
  }
  for(const path of ['connectors/run.js','scripts/run.js','x/connectors/scripts/run.js','connectorz/scripts/a.js'])
    assert.doesNotMatch(path,pattern)
})

test('CLI previews either tree without rewriting it and cannot emit a legacy package',t=>{
  const root=mkdtempSync(join(tmpdir(),'cli-trees-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const legacy=join(root,'component')
  const original=vectors.find(row=>row.id==='legacy')!.files
  for(const [path,source] of Object.entries(original)) {
    mkdirSync(dirname(join(legacy,path)),{recursive:true})
    writeFileSync(join(legacy,path),source)
  }
  const host=join(root,'preview')
  writeFileSync(host,'#!/bin/sh\ntest "$1" = --component-preview && test -f "$2"\n',{mode:0o700})
  function run(status:number,...args:string[]) {
    const result=spawnSync(process.execPath,[join(import.meta.dirname,'../index.mts'),...args,'--json'],{
      encoding:'utf8',env:{...process.env,AIDES_DESKTOP:host}
    })
    assert.equal(result.status,status,result.stderr)
    return JSON.parse(status?result.stderr:result.stdout)
  }
  for(const dir of [legacy,'examples/observations']) {
    const before=pack(folder(dir))
    for(const state of ['normal','empty','error','denied']) {
      assert.equal(run(0,'preview',dir,'views/history.json',state,'-','en').state,state)
      assert.equal(run(0,'preview',dir,'widgets/total.json',state,'-','en').state,state)
      for(const size of ['small','medium','large'])
        assert.equal(run(0,'preview',dir,'widgets/total.json',state,'-','zh-Hans','--size',size).size,size)
    }
    assert.deepEqual(pack(folder(dir)),before)
  }
  const out=join(root,'dist')
  assert.equal(run(1,'package',legacy,out).code,'migration')
  assert(!existsSync(out))
  const old=join(root,'original.zip')
  writeFileSync(old,pack(folder(legacy)))
  assert.equal(run(0,'verify',old).version,'1.0.1')
  const built=run(0,'package','examples/observations',out)
  const zip=join(out,built.filename)
  assert.equal(run(0,'verify',zip,zip+'.sha256').sha256,built.sha256)
  const prior=run(0,'inspect',old),current=run(0,'inspect',zip)
  assert.deepEqual(current.capabilities,prior.capabilities)
  assert.deepEqual(current.pages,prior.pages)
  assert.equal(prior.hostRequirements,undefined)
  assert.equal(prior.widgetPages,undefined)
  assert.deepEqual(current.hostRequirements,{widgetPresentation:1})
  assert.deepEqual(current.widgetPages,['widgets/total.json'])
})
