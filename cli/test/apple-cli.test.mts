import assert from 'node:assert/strict'
import {test} from 'node:test'
import {supportsAppleVersion} from '../lib/fields.mts'

import vectors from '../../conformance/apple/vectors.json' with {type:'json'}
import legacy from '../../conformance/host.json' with {type:'json'}
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {requirements} from '../lib/isolated.mts'

import {checkCases} from '../lib/cases.mts'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('Apple descriptors require the stable host floor, independently of capability negotiation',()=>{
  for(const version of ['0.7.99','0.8.0','0.8.0+build.1','0.8.1-rc.1','0.8.1-beta+build.2'])
    assert.equal(supportsAppleVersion(version),false,version)
  for(const version of ['0.8.1','0.8.1+build.1','0.8.2-beta.1','0.8.10','0.10.0','1.0.0'])
    assert.equal(supportsAppleVersion(version),true,version)
})

const json=(item:unknown)=>Buffer.from(JSON.stringify(item))
function files(connector:object,minimum='0.8.1'){
  const manifest={schemaVersion:1,id:'demo',name:'Demo',version:'1.0.0',minAidesVersion:minimum,
    connectors:[{id:'demo',name:'Demo',entry:'connector/demo.json'}]}
  return new Map([['component.json',json(manifest)],['connector/demo.json',json(connector)]])
}

test('Each shared Apple case agrees at directory validation and canonical archive verification',()=>{
  for(const {name,valid,minimum,connector} of vectors) {
    const source=files(connector,minimum)
    for(const sample of [source,unzip(pack(source))]){
      if(valid) assert.deepEqual(requirements(validate(sample).connectors),{apple:1},name)
      else assert.throws(()=>validate(sample),(e:any)=>e.field.startsWith('connector/demo.json#/'),name)
    }
  }
})

test('A mixed connector keeps the prior operation and cannot smuggle in a second Apple profile',()=>{
  const reader=legacy.find(v=>v.name==='content.render')!.connector.operations[0]
  const {connector}=vectors.find(v=>v.name==='apple.dictionary.lookup')!
  const mix=(...operations:object[])=>({...connector,operations:[reader,...connector.operations,...operations]})
  assert.deepEqual(requirements(validate(files(mix())).connectors),{content:1,apple:1})
  assert.throws(()=>validate(files(mix(),'0.8.1-rc.1')),{code:'version'})
  assert.throws(()=>validate(files(mix(vectors[0].connector.operations[0]))),{code:'host',field:'connector/demo.json#/operations'})
})

test('Offline fixtures reject a different resource even for an unconstrained selector string',t=>{
  const root=mkdtempSync(join(tmpdir(),'apple-contract-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const {connector}=structuredClone(vectors.find(v=>v.name==='apple.dictionary.lookup')!)
  const op=connector.operations[0]
  Object.assign(op.input.properties!,{resource:{type:'string'}})
  const {connectors}=validate(files(connector))
  const input={term:'demo',resource:'apple'}
  const entry={connector:'demo',operation:'lookup',caller:'view',input,output:{definition:'Example entry.'},expect:'accept'}
  const cases=[entry,{...entry,input:{term:'demo'}},{...entry,caller:'script',expect:'deny'},
    {...entry,input:{...input,resource:'other'},expect:'deny'},{...entry,output:{definition:1},expect:'deny'}]
  const path=join(root,'cases.json')
  writeFileSync(path,json(cases))
  assert.equal(checkCases(path,connectors),cases.length)
})
