import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
const entry = join(import.meta.dirname,'../index.mts')
function invoke(...args:string[]) {
  const result = spawnSync(process.execPath,[entry,...args,'--json'],{encoding:'utf8'})
  return JSON.parse(result.status===0?result.stdout:result.stderr)
}
test('A new project can adopt all entry types without replacing files', t=>{
  const root = mkdtempSync(join(tmpdir(),'aides-project-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const path = join(root,'component')
  assert.equal(invoke('init',path,'docs').id,'docs')
  assert.equal(invoke('init',path,'other').code,'exists')
  for (const kind of ['view','skill','widget','connector']) {
    assert.equal(invoke('add',path,kind,'docs').kind,kind)
    assert.equal(invoke('add',path,kind,'docs').code,'exists')
  }
  assert.equal(invoke('migrate',path,'2').code,'version')
  assert.deepEqual(invoke('migrate',path,'1').changes,[])
  const types = join(root,'ops.d.ts')
  const info = invoke('inspect',path,types)
  assert.ok(info.capabilities.some((c:any)=>c.adapter==='storage'))
  assert.match(readFileSync(types,'utf8'),/"list":/)
  assert.equal(invoke('test',path).ok,true)
  const result = invoke('package',path,root)
  const zip = join(root,result.filename)
  const other = join(root,"other")
  writeFileSync(other,"preserved")
  rmSync(zip)
  symlinkSync(other,zip)
  assert.ok(invoke("package",path,root).ok)
  assert.equal(readFileSync(other,"utf8"),"preserved")
  assert.equal(invoke('verify',zip,zip+'.sha256').sha256,result.sha256)
  writeFileSync(zip+'.sha256','0')
  assert.equal(invoke('verify',zip,zip+'.sha256').code,'digest')
  symlinkSync(zip,join(path,'secret'))
  assert.equal(invoke('validate',path).code,'path')
})
test('Typed contract fixtures cover allowed and denied calls without delivering requests',()=>{
  assert.equal(invoke('test','examples/observations','docs/cases.json').cases,5)
})
