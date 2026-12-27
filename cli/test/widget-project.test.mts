import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {folder,pack} from '../lib/archive.mts'
import {init,add} from '../lib/project.mts'

function setup(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'aides-widget-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const dir=join(root,'component'),host=join(root,'host'),log=join(root,'calls')
  // Capture only the argument vector, never open the installed app.
  writeFileSync(host,'#!/bin/sh\nprintf "%s\\n" "$@" >> "$PREVIEW_LOG"\n',{mode:0o700})
  const run=(status:number,...args:string[])=>{
    const result=spawnSync(process.execPath,[join(import.meta.dirname,'../index.mts'),...args,'--json'],{
      encoding:'utf8',env:{...process.env,AIDES_DESKTOP:host,PREVIEW_LOG:log}
    })
    assert.equal(result.status,status,result.stderr||result.stdout)
    return JSON.parse(status?result.stderr:result.stdout)
  }
  init(dir,'demo')
  return {dir,root,run,log}
}

test('A new standalone Widget negotiates display only and ships a localized offline sample',t=>{
  const {dir,root,run}=setup(t)
  const page='widgets/total.json'
  assert.equal(run(0,'add',dir,'widget','total').entry,page)
  const info=run(0,'inspect',dir)
  assert.equal(info.manifest.minAidesVersion,'0.8.6')
  assert.deepEqual(info.capabilities,[])
  assert.deepEqual(info.hostRequirements,{widgetPresentation:1})
  assert.deepEqual(info.widgetPages,[page])
  assert.deepEqual(info.locales.unused,[])
  const widget=JSON.parse(readFileSync(join(dir,page),'utf8'))
  assert.equal(widget.size,'medium')
  assert.equal(widget.presentationVersion,4)
  assert.equal(widget.widgetPresentation.version,1)
  assert.deepEqual(widget.widgetPresentation.variants,{small:{maxRows:1},medium:{maxRows:3},large:{maxRows:6}})
  const english=JSON.parse(readFileSync(join(dir,'locales/en.json'),'utf8'))
  const [sample]=widget.widgetPresentation.sample.rows
  for(const ref of [sample.title,sample.value]) {
    assert.match(ref,/^@l10n:widget\.total\./)
    assert.ok(english[ref.slice(6)])
  }
  assert.ok(!widget.actions&&!widget.dataSources)
  const archive=run(0,'package',dir,root),path=join(root,archive.filename)
  assert.equal(run(0,'verify',path,path+'.sha256').sha256,archive.sha256)
  assert.deepEqual(run(0,'inspect',path),info)
})

test('Widget scaffolding respects later minimums and leaves existing translations intact',t=>{
  const {dir}=setup(t)
  const manifest=join(dir,'component.json'),en=join(dir,'locales/en.json')
  add(dir,'view','total')
  const messages={...JSON.parse(readFileSync(en,'utf8')),'view.total.title':'Overview'}
  writeFileSync(en,JSON.stringify(messages))
  writeFileSync(manifest,JSON.stringify({...JSON.parse(readFileSync(manifest,'utf8')),minAidesVersion:'0.9.1'}))
  add(dir,'widget','total')
  assert.equal(JSON.parse(readFileSync(manifest,'utf8')).minAidesVersion,'0.9.1')
  assert.equal(JSON.parse(readFileSync(en,'utf8'))['view.total.title'],'Overview')
  const before=pack(folder(dir))
  assert.throws(()=>add(dir,'widget','total'),{code:'exists'})
  assert.deepEqual(pack(folder(dir)),before)
})

test('Preview forwards three sizes and four states, keeping legacy defaults and external fixtures',t=>{
  const {root,dir,run,log}=setup(t)
  const page=add(dir,'widget','total').entry
  const fixture=join(root,'fixture.json')
  writeFileSync(fixture,'{}')
  const before=pack(folder(dir)),expected:string[]=[]
  for(const size of ['small','medium','large']) for(const state of ['normal','empty','error','denied']) {
    const result=run(0,'preview',dir,page,state,'-','zh-hans','--size',size)
    assert.deepEqual(result,{ok:true,page,state,size})
    expected.push('--component-preview',join(dir,page),'--state',state,'--component-language','zh-Hans','--widget-size',size)
  }
  assert.deepEqual(run(0,'preview',dir,'--size','small'),{ok:true,page,state:'normal',size:'small'})
  expected.push('--component-preview',join(dir,page),'--state','normal','--widget-size','small')
  assert.deepEqual(run(0,'preview',dir,page,'normal',fixture,'en'),{ok:true,page,state:'normal'})
  expected.push('--component-preview',join(dir,page),'--state','normal','--component-language','en','--fixture',fixture)
  assert.deepEqual(pack(folder(dir)),before)
  const view=add(dir,'view','total').entry
  for(const args of [[view,'--size','large'],[page,'--size'],[page,'--size','tall'],
    [page,'--size','small','--size','medium'],[page,'--size','small','unexpected']])
    assert.equal(run(1,'preview',dir,...args).field,'size')
  assert.deepEqual(readFileSync(log,'utf8').trim().split('\n'),expected)
})
