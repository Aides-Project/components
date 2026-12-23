import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,realpathSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import weatherPages from '../../conformance/apple/weather-pages.json' with {type:'json'}
import vectors from '../../conformance/apple/vectors.json' with {type:'json'}
import legacy from '../../conformance/host.json' with {type:'json'}
import {describe} from '../../registry/package.mts'
import {validatePayload} from '../../registry/verify.mts'
import {pack,unzip} from '../lib/archive.mts'
import {checkCases} from '../lib/cases.mts'
import {supportsAppleVersion} from '../lib/fields.mts'
import {planRead,requirements} from '../lib/isolated.mts'
import {validate} from '../lib/validator.mts'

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
  for(const minimum of ['0.8.1-rc.1','0.8.9223372036854775808','1.'+'9'.repeat(400)+'.0'])
    assert.throws(()=>validate(files(mix(),minimum)),{code:'version'})
  assert.doesNotThrow(()=>validate(files(mix(),'0.8.9223372036854775807')))
  assert.throws(()=>validate(files(mix(vectors[0].connector.operations[0]))),{code:'host',field:'connector/demo.json#/operations'})
})

const definition={source:'system',term:'demo',found:true,definition:'Example entry.',truncated:false}

test('Offline fixtures reject a different resource even for an unconstrained selector string',t=>{
  const root=mkdtempSync(join(tmpdir(),'apple-contract-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const {connector}=structuredClone(vectors.find(v=>v.name==='apple.dictionary.lookup')!)
  const op=connector.operations[0]
  Object.assign(op.input.properties!,{resource:{type:'string'}})
  const {connectors}=validate(files(connector))
  const input={text:'demo',resource:'apple'}
  const entry={connector:'demo',operation:'lookup',caller:'view',input,output:definition,expect:'accept'}
  const cases=[entry,{...entry,input:{text:'demo'}},{...entry,caller:'script',expect:'deny'},
    {...entry,input:{...input,resource:'other'},expect:'deny'},{...entry,output:{...definition,definition:1},expect:'deny'}]
  const path=join(root,'cases.json')
  writeFileSync(path,json(cases))
  assert.equal(checkCases(path,connectors),cases.length)
})

function dictionary(){
  const source=files(vectors.find(v=>v.name==='apple.dictionary.lookup')!.connector)
  const {manifest}=validate(source)
  manifest.views=[{id:'words',name:'Words',entry:'views/words.json',requires:['connector:demo']}]
  source.set('component.json',json(manifest))
  source.set('locales/en.json',json({'words.title':'Words'}))
  source.set('views/words.json',json({presentationVersion:4,title:'@l10n:words.title',
    dataSources:[{id:'word',operation:'lookup',input:{text:'demo'}}],
    layout:[{type:'text',source:'word',fields:['definition']}]}))
  return source
}

test('The offline preview launches only a declared synthetic page and never dispatches an Apple read',t=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'apple-preview-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const source=dictionary()
  assert.throws(()=>planRead({...validate(source),files:source},
    {connector:'demo',page:'words',operation:'lookup',input:{text:'demo'}}),/Only local dataset/)
  for(const [path,bytes] of source) {
    mkdirSync(dirname(join(root,'component',path)),{recursive:true})
    writeFileSync(join(root,'component',path),bytes)
  }
  writeFileSync(join(root,'fixture.json'),json({word:definition}))
  const target=join(root,'capture.mjs')
  writeFileSync(target,"#!/usr/bin/env node\nimport {appendFileSync} from 'node:fs'\n"+
    "appendFileSync('args.jsonl',JSON.stringify(process.argv.slice(2))+'\\n')\n",{mode:0o700})
  const run=(...args:string[])=>spawnSync(process.execPath,[join(import.meta.dirname,'../index.mts'),...args,'--json'],
    {cwd:root,env:{PATH:process.env.PATH,AIDES_DESKTOP:target},encoding:'utf8'})
  const info=JSON.parse(run('inspect','component').stdout)
  assert.deepEqual(info.hostRequirements,{apple:1})
  assert.equal(info.hostOperations[0].profile.id,'apple.dictionary')
  const previews=[]
  for(const state of ['normal','empty','error','denied']){
    const result=run('preview','component','views/words.json',state,'fixture.json','zh-hans')
    assert.equal(result.status,0,result.stderr)
    previews.push(['--component-preview',join(root,'component/views/words.json'),'--state',state,
      '--component-language','zh-Hans','--fixture',join(root,'fixture.json')])
  }
  const bad=vectors.find(v=>v.name==='unknown action')!
  writeFileSync(join(root,'component/connector/demo.json'),json(bad.connector))
  const rejected=run('preview','component','views/words.json')
  assert.equal(rejected.status,1)
  assert.equal(JSON.parse(rejected.stderr).code,'host')
  assert.deepEqual(readFileSync(join(root,'args.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line)),previews)
})

test('Only the current catalog can describe a verified Apple package and it keeps the 0.8.1 floor',()=>{
  const source={repositoryID:1234,category:'reference',commit:'1'.repeat(40)}
  const entry=describe(pack(dictionary()),source)
  assert.equal(entry.minAidesVersion,'0.8.1')
  assert.deepEqual(entry.capabilities,[{adapter:'host',connector:'demo',operation:'lookup',
    availability:['view','agent'],effects:['read'],resources:['resource']}])
  const catalog={revision:1,issuedAt:'2026-01-01T00:00:00Z',expiresAt:'2026-01-02T00:00:00Z',entries:[entry]}
  const now=Date.parse(catalog.issuedAt)
  validatePayload({...catalog,schemaVersion:2},now,2)
  assert.throws(()=>validatePayload({...catalog,schemaVersion:1},now,1),/require catalog v2/)
  assert.throws(()=>describe(pack(files(vectors[0].connector,'0.8.0')),source),{code:'version'})
})

test('Both Apple Weather surfaces require a single native read without generic bindings',()=>{
  const sample=vectors.find(v=>v.name==='apple.weather.forecast')!.connector
  for(const kind of ['view','widget']) for(const {name,page,valid} of weatherPages) {
    const source=files(sample)
    const manifest=JSON.parse(source.get('component.json')!.toString())
    const entry=kind+'s/display.json'
    manifest[kind+'s']=[{id:'display',name:'Display',entry,requires:['connector:demo']}]
    source.set('component.json',json(manifest))
    source.set(entry,json(page))
    for(const contents of [source,unzip(pack(source))]) {
      if(valid) assert.doesNotThrow(()=>validate(contents),kind+'/'+name)
      else assert.throws(()=>validate(contents),{code:'dependency'},kind+'/'+name)
    }
  }
})
