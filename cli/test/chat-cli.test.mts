import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {folder,pack,sha256} from '../lib/archive.mts'
import {checkServer,requirements} from '../lib/isolated.mts'

import {chatPresentation} from '../lib/chat.mts'
import vectors from '../../conformance/chat.json' with {type:'json'}

for(const {id,page,valid} of vectors) test('Chat structure — '+id,()=>{
  const check=()=>chatPresentation(page,'0.8.3','views/panel.json#')
  if(valid) assert.doesNotThrow(check)
  else assert.throws(check,(e:any)=>e.field?.startsWith('views/panel.json#/chat'))
})

const cli=join(import.meta.dirname,'../index.mts')
function run(...args:string[]) {
  const processResult=spawnSync(process.execPath,[cli,...args,'--json'],{encoding:'utf8'})
  return JSON.parse(processResult.status===0?processResult.stdout:processResult.stderr)
}

test('Opt-in scaffolding creates a neutral chat entry, preserves old defaults and adds no caller',t=>{
  const root=mkdtempSync(join(tmpdir(),'aides-chat-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const dir=join(root,'demo')
  assert.equal(run('init',dir,'demo').ok,true)
  assert.equal(run('add',dir,'view','ordinary').ok,true)
  const old=run('inspect',dir)
  assert.equal(old.chatPages,undefined)
  assert.equal(old.hostRequirements,undefined)
  assert.equal(old.manifest.minAidesVersion,'0.8.0')
  for(const kind of ['widget','connector','skill'])
    assert.equal(run('add',dir,kind,'unauthorized','--chat-entry').code,'command')
  assert.equal(run('add',dir,'view','panel','--chat-entry').ok,true)
  const info=run('inspect',dir)
  assert.deepEqual(info.chatPages,['views/panel.json'])
  assert.deepEqual(info.hostRequirements,{chatSummary:1})
  assert.deepEqual(info.capabilities,old.capabilities)
  assert.equal(info.manifest.minAidesVersion,'0.8.3')
  assert.deepEqual(info.locales.unused,[])
  const page=join(dir,'views/panel.json')
  const body=JSON.parse(readFileSync(page,'utf8'))
  assert.deepEqual(body.chat,[{mode:'entry'}])
  const result=run('package',dir,root)
  const zip=join(root,result.filename)
  assert.equal(run('verify',zip,zip+'.sha256').sha256,result.sha256)

  // The checksum alone cannot authorize executable behavior in a card.
  body.chat[0].onOpen='save'
  writeFileSync(page,JSON.stringify(body))
  const bad=pack(folder(dir))
  writeFileSync(zip,bad)
  writeFileSync(zip+'.sha256',sha256(bad))
  for(const command of ['inspect','validate','locales','test','package'])
    assert.equal(run(command,dir,root).code,'unknownField')
  assert.equal(run('verify',zip,zip+'.sha256').code,'unknownField')
})

test('The isolated client requires display negotiation without allowing an execution adapter',()=>{
  const required=requirements([],[],['views/panel.json'])
  assert.deepEqual(required,{chatSummary:1})
  for(const chatSummary of [undefined,0,2,'1',true])
    assert.throws(()=>checkServer({hostCapabilities:{chatSummary}},required),/chatSummary/)
  checkServer({hostCapabilities:{chatSummary:1}},required)
  assert.throws(()=>requirements([{operations:[{execution:{adapter:'host',capability:'chatSummary',version:1}}]}]))
})
