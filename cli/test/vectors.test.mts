import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync,execFileSync } from 'node:child_process'
import { sha256 } from '../lib/archive.mts'
test('Reopen all cross-host conformance vectors using the public CLI', t=>{
  const root = mkdtempSync(join(tmpdir(),'aides-vectors-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  execFileSync(process.execPath,['conformance/export.mts',root])
  const vectors = JSON.parse(readFileSync(join(root,'vectors.json'),'utf8'))
  assert.equal(vectors.length,10)
  for (const v of vectors) {
    const path = join(root,v.filename)
    assert.equal(sha256(readFileSync(path)),v.digest)
    const p = spawnSync(process.execPath,['cli/index.mts','verify',path,'--json'],{encoding:'utf8'})
    const actual = JSON.parse(p.status?p.stderr:p.stdout)
    assert.equal(p.status,v.ok?0:1)
    assert.deepEqual([actual.ok,actual.code,actual.field],[v.ok,v.code,v.field])
  }
})
