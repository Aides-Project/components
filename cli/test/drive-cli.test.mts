import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('Both Drive entries coexist and retain separate caller checks through package verification',t=>{
  const root=mkdtempSync(join(tmpdir(),'drive-cli-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const fixtures=join(import.meta.dirname,'../../conformance/drive')
  const cli=(...args:string[])=>JSON.parse(execFileSync(process.execPath,
    [join(import.meta.dirname,'../index.mts'),...args,'--json'],{cwd:root,encoding:'utf8'}))
  mkdirSync(join(root,'component/connector'),{recursive:true})
  copyFileSync(join(fixtures,'component.json'),join(root,'component/component.json'))
  for(const file of ['googledrive.json','googledriveagent.json'])
    copyFileSync(join(fixtures,file),join(root,'component/connector',file))
  const info=cli('inspect','component','types.d.ts')
  assert.deepEqual(info.hostRequirements,{file:1,service:1})
  assert.equal(info.hostOperations.length,11)
  const types=readFileSync(join(root,'types.d.ts'),'utf8')
  assert.match(types,/"canAdd"\?: boolean/)
  assert.match(types,/"format": "pdf" \| "docx" \| "xlsx" \| "pptx"/)
  assert.equal(cli('test','component',join(fixtures,'contracts.json')).cases,18)
  const zip=cli('package','component')
  const path='dist/'+zip.filename
  assert.equal(cli('verify',path,path+'.sha256').sha256,zip.sha256)
})
