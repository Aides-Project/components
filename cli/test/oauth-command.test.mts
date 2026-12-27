import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import payload from '../../conformance/oauth/payload.json' with {type:'json'}
import source from '../../conformance/oauth/source.json' with {type:'json'}
import component from '../../conformance/oauth/current/component.json' with {type:'json'}
import connector from '../../conformance/oauth/connector.json' with {type:'json'}

test('OAuth CLI checks payloads and every service in a separate directory or ZIP without trusting them',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'oauth-cli-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const write=(file:string,data:unknown)=>writeFileSync(join(cwd,file),JSON.stringify(data))
  function run(status:number,...args:string[]) {
    const p=spawnSync(process.execPath,[join(import.meta.dirname,'../index.mts'),...args,'--json'],{cwd,encoding:'utf8'})
    assert.equal(p.status,status,p.stderr)
    const output=status===0?p.stdout:p.stderr
    assert.doesNotMatch(output,/public-demo|forbidden-value/)
    return JSON.parse(output)
  }
  mkdirSync(join(cwd,'component/connectors'),{recursive:true})
  const second=structuredClone(connector)
  second.connections[0].id=second.operations[0].connection='second'
  second.operations[0].execution.profile.id='oauth.second'
  write('component/component.json',{...component,connectors:[...component.connectors,{id:'second',name:'Second',entry:'connectors/second.json'}]})
  write('component/connectors/demo.json',connector)
  write('component/connectors/second.json',second)
  write('source.json',source)
  write('payload.json',payload)
  assert.deepEqual(run(0,'oauth','payload.json'),{ok:true,check:'structure',revision:1,profiles:1})
  run(1,'oauth','payload.json','component')
  run(1,'oauth','payload.json','component','source.json')
  write('payload.json',{...payload,profiles:[...payload.profiles,{...payload.profiles[0],id:'second',entry:'second',declaration:'second',callbackPath:'/oauth/second'}]})
  const zip='dist/'+run(0,'package','component').filename
  for(const path of ['component',zip]){
    assert.deepEqual(run(0,'oauth','payload.json',path,'source.json').matches,['demo','second'])
  }
  write('source.json',{...source,repositoryID:1})
  run(1,'oauth','payload.json',zip,'source.json')
  write('source.json',{...source,id:'other'})
  run(1,'oauth','payload.json',zip,'source.json')
  write('payload.json',{...payload,clientSecret:'forbidden-value'})
  run(1,'oauth','payload.json')
})
