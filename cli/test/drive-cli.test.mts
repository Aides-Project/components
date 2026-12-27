import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {driveConnector} from '../../sdk/testing/drive.mts'
import {requirements,checkServer} from '../lib/isolated.mts'
import {join} from 'node:path'

test('Both Drive entries coexist and retain separate caller checks through package verification',t=>{
  const root=mkdtempSync(join(tmpdir(),'drive-cli-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const fixtures=join(import.meta.dirname,'../../conformance/drive')
  const cli=(...args:string[])=>JSON.parse(execFileSync(process.execPath,
    [join(import.meta.dirname,'../index.mts'),...args,'--json'],{cwd:root,encoding:'utf8'}))
  mkdirSync(join(root,'component/connectors'),{recursive:true})
  copyFileSync(join(fixtures,'component.json'),join(root,'component/component.json'))
  for(const file of ['googledrive.json','googledriveagent.json'])
    copyFileSync(join(fixtures,file),join(root,'component/connectors',file))
  const info=cli('inspect','component','types.d.ts')
  assert.deepEqual(info.hostRequirements,{file:1,service:1,driveView:1})
  assert.equal(info.hostOperations.length,11)
  const types=readFileSync(join(root,'types.d.ts'),'utf8')
  assert.match(types,/"canAdd"\?: boolean/)
  assert.match(types,/"format": "pdf" \| "docx" \| "xlsx" \| "pptx"/)
  assert.equal(cli('test','component',join(fixtures,'contracts.json')).cases,18)
  const zip=cli('package','component')
  const path='dist/'+zip.filename
  assert.equal(cli('verify',path,path+'.sha256').sha256,zip.sha256)
})

test('Both service profiles require the dedicated client protocol without opening an execution route',()=>{
  for(const profile of ['googledrive','googledriveagent'] as const) {
    const required=requirements([driveConnector(profile)])
    for(const driveView of [undefined,'1',0,2])
      assert.throws(()=>checkServer({hostCapabilities:{file:1,service:1,driveView}},required),/driveView/)
    checkServer({hostCapabilities:{file:1,service:1,driveView:1}},required)
  }
  const op=(capability:string,id:string)=>({execution:{adapter:'host',version:1,capability,profile:{id}}})
  assert.deepEqual(requirements([{operations:[op('service','onedrive')]}]),{service:1})
  assert.throws(()=>requirements([{operations:[op('driveView','googledrive')]}]))
})

test('OneDrive negotiates a paginated View only for a complete pagination declaration',()=>{
  const browse={
    id:'browse',execution:{adapter:'host',version:1,capability:'service',profile:{id:'onedrive'},action:'read'},
    availability:['agent','view'],input:{properties:{offset:{type:'integer'}}},output:{properties:{next:{type:'integer'}}}
  }
  const required=(op:object)=>requirements([{operations:[op]}])
  assert.deepEqual(required(browse),{service:1,driveView:1})
  for(const patch of [{id:'details'},{availability:['agent']},{input:{}},{output:{}},
      {input:{properties:{offset:{type:'string'}}}},{output:{properties:{next:{type:'number'}}}},
      {execution:{...browse.execution,profile:{id:'other'}}}])
    assert.deepEqual(required({...browse,...patch}),{service:1})
})
