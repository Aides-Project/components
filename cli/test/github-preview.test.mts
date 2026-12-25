import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {localization} from '../lib/localization.mts'
import {previewGitHub} from '../lib/github.mts'
import {checkAccess} from '../lib/eligibility.mts'
import preview from '../../conformance/github/preview.json' with {type:'json'}

const path='views/pulls.json'
const messages=Object.fromEntries([
  ...['Check','Comment','Checks','Comments'].map(k=>'ui.kind.'+k),
  ...['denied','patChecks','missing','unavailable','expired','limit','failed','empty','forkEmpty','partial','listPartial']
    .map(k=>'ui.status.'+k)
].map(key=>[key,'Display text']))
const action={id:'inspect',operation:'inspect',input:{number:'$row.number',sha:'$row.sha',headSource:'$row.headSource'}}
const page={presentationVersion:4,dataSources:[{id:'pulls',operation:'open-pulls'}],actions:[action]}
const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))

test('A new pull detail page requires all fixed, argument-free labels. Other pages stay independent.',()=>{
  const unused=(value:unknown,en:Record<string,string>)=>localization(
    new Map([[path,bytes(value)],['locales/en.json',bytes(en)]]),{},[path],new Set(),[])!.unused
  assert.deepEqual(unused(page,{...messages,'ui.status.remote':'Unused'}),['ui.status.remote'])
  for(const key of Object.keys(messages)) {
    const rest={...messages}
    delete rest[key]
    assert.throws(()=>unused(page,rest),{code:'localization',field:key})
    assert.throws(()=>unused(page,{...messages,[key]:'{private}'}),{code:'localization',field:key})
  }
  for(const other of [
    {...page,dataSources:[]},
    {...page,actions:[{...action,id:'other'}]},
    {...page,actions:[{...action,operation:'other'}]},
    ...Object.keys(action.input).map(key=>({...page,actions:[{...action,input:{...action.input,[key]:undefined}}]}))
  ]) assert.deepEqual(unused(other,messages),Object.keys(messages).sort())
})

test('Synthetic preview checks known statuses, page bounds, visibility and data rows separately',t=>{
  const root=mkdtempSync(join(tmpdir(),'aides-inspect-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const fixture=join(root,'fixture.json')
  const manifest={id:'github',views:[{id:'pulls',entry:path}]}
  const connector={id:'repository',connections:[{id:'account',origin:'https://api.github.com'}],
    operations:preview.githubPreview.operations.map(id=>({id}))}
  function check(data:unknown) {
    writeFileSync(fixture,JSON.stringify(data))
    previewGitHub(manifest,[connector],new Map([[path,bytes(page)]]),path,fixture)
  }
  check(preview)
  check({pulls:preview.pulls})
  check({githubPreview:{operations:[]}})
  assert.throws(()=>check({githubPreview:{operations:['post']}}),{code:'array'})
  for(const override of [{checksStatus:'remote'}, {commentsStatus:'forkEmpty'}, {commentsStatus:'patChecks'},
    {checksPages:4},{commentsPages:6},{items:[{kind:'Checks',name:'',detail:'expired'}]},
    {items:[{kind:'Comments',name:'',detail:'ok'}]}])
    assert.throws(()=>check({githubPreview:{inspect:{...preview.githubPreview.inspect,...override}}}),{code:'preview'})
  assert.throws(()=>check({githubPreview:{inspect:{...preview.githubPreview.inspect,body:'unsent'}}}),{code:'unknownField'})
})

test('Inspection failures do not extend the generic HTTP status map',()=>{
  for(const code of ['patChecks','missing','expired']) {
    const op={effects:['read','outbound'],availability:['script'],input:{type:'object'},
      execution:{adapter:'http',method:'GET',url:'https://example.invalid/test',errors:{'403':code}}}
    assert.throws(()=>checkAccess({},op,'op',true),{code:'operation',field:'op/execution/errors'})
  }
})

test('CLI forwards only the preview arguments to an isolated test executable',t=>{
  const root=mkdtempSync(join(tmpdir(),'aides-preview-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const host=join(root,'preview'),output=join(root,'args')
  writeFileSync(host,'#!/bin/sh\nprintf "%s\\n" "$@" > "$OUTPUT"\n',{mode:0o700})
  const fixture=resolve(import.meta.dirname,'../../conformance/github/preview.json')
  const component=resolve(import.meta.dirname,'../../examples/observations')
  for(const state of ['normal','denied','error','empty']) for(const language of ['en','zh-Hans']) {
    const run=spawnSync(process.execPath,[join(import.meta.dirname,'../index.mts'),'preview',component,
      'views/history.json',state,fixture,language],{env:{AIDES_DESKTOP:host,OUTPUT:output},encoding:'utf8'})
    assert.equal(run.status,0,run.stderr)
    assert.deepEqual(readFileSync(output,'utf8').trim().split('\n'),[
      '--component-preview',join(component,'views/history.json'),'--state',state,'--component-language',language,'--fixture',fixture
    ])
  }
})
