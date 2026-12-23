import {test} from 'node:test'
import assert from 'node:assert/strict'
import {manageRequest,requirements,checkServer,checkInstallation} from '../lib/isolated.mts'
import vectors from '../../conformance/host.json' with {type:'json'}

test('Isolated client advertises all reviewed protocols only on negotiated routes',()=>{
  const expected=requirements(vectors.filter(v=>v.valid).map(v=>v.connector))
  for(const action of ['catalog','index','bind','page','invoke','approve','automate','connect','rotateAccount','oauthBegin'])
    assert.deepEqual(manageRequest(action,{hostCapabilities:{untrusted:1}}),{action,hostCapabilities:expected})
  assert.deepEqual(manageRequest('install',{delivery:'registry'}),{action:'install',delivery:'registry',hostCapabilities:expected})
  assert.deepEqual(manageRequest('install',{zip:'a'}),{action:'install',zip:'a'})
  for(const action of ['createDataset','join','leave','remove','uninstall'])
    assert.deepEqual(manageRequest(action),{action})
})

test('The verified package sets requirements across all connectors independently of the selected operation',()=>{
  const host=(capability:string,version=1)=>({execution:{adapter:'host',capability,version}})
  const mixed=[{operations:[host('file'),{execution:{adapter:'storage'}}]},{operations:[host('format'),host('file')]}]
  assert.deepEqual(requirements(mixed),{file:1,format:1})
  assert.deepEqual(requirements([]),{})
  for(const bad of [host('file',2),host('other'),host('__proto__')])
    assert.throws(()=>requirements([...mixed,{operations:[bad]}]),/Upgrade/)
})

test('Missing, partial and wrong-version advertisements or stale installations fail closed',()=>{
  const required={file:1,format:1}
  const row={id:'abc',generation:'new',hostRequirements:required,incompatible:false,upgradeClient:false}
  const catalog={installations:[row],hostCapabilities:{...required,additional:2}}
  const verify=(changes={})=>checkInstallation({...catalog,installations:[{...row,...changes}]},required,'abc','new')
  verify()
  for(const hostCapabilities of [undefined,{}, {file:1},{file:1,format:2},{file:1,format:'1'}])
    assert.throws(()=>checkServer({hostCapabilities},required),/incompatible/)
  for(const hostRequirements of [undefined,{}, {file:1},{file:1,format:2},{...required,model:1}])
    assert.throws(()=>verify({hostRequirements}),/disagree/)
  for(const changes of [{generation:'old'},{id:'wrong'},{incompatible:true},{invalid:true},{upgradeClient:true},
    {upgradeClient:undefined},{incompatible:undefined}]) assert.throws(()=>verify(changes))
  checkInstallation({installations:[{id:'abc',generation:'new'}]}, {}, 'abc','new')
})
