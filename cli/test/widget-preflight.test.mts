import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {folder,pack} from '../lib/archive.mts'
import {init,add} from '../lib/project.mts'

test('Offline preflight checks the exact ZIP, every Widget and only requested sample languages',t=>{
  const root=mkdtempSync(join(tmpdir(),'widget-preflight-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const dir=join(root,'component'),zip=join(root,'package.zip')
  const build=()=>writeFileSync(zip,pack(folder(dir)))
  const run=(status:number,...tags:string[])=>{
    const p=spawnSync(process.execPath,[join(import.meta.dirname,'../check-widgets.mts'),dir,zip,...tags],{encoding:'utf8'})
    assert.equal(p.status,status,p.stderr||p.stdout)
    return JSON.parse(status?p.stderr:p.stdout)
  }
  init(dir,'sample')
  build()
  assert.deepEqual(run(0,'zh-Hans').widgets,[])
  add(dir,'widget','first')
  const second=add(dir,'widget','second').entry
  assert.equal(run(1).code,'digest')
  build()
  const info=run(0)
  assert.deepEqual(info.sampleLanguages,['en'])
  assert.equal(info.widgetPresentation,1)
  assert.deepEqual(info.widgets.map((widget:any)=>widget.entry),['widgets/first.json',second])
  assert.equal(run(1,'zh-Hans').field,'locales/zh-Hans.json')
  const zh=join(dir,'locales/zh-Hans.json')
  const messages={'widget.first.title':'今日','widget.first.welcome':'1 场','widget.second.title':'明日'}
  writeFileSync(zh,JSON.stringify(messages))
  build()
  assert.deepEqual(run(0).widgets,info.widgets)
  assert.equal(run(1,'zh-Hans').field,'locales/zh-Hans.json#/widget.second.welcome')
  writeFileSync(zh,JSON.stringify({...messages,'widget.second.welcome':'3 场'}))
  build()
  assert.deepEqual(run(0,'zh-Hans').sampleLanguages,['en','zh-Hans'])
  const page=join(dir,second)
  const widget=JSON.parse(readFileSync(page,'utf8'))
  delete widget.widgetPresentation
  writeFileSync(page,JSON.stringify(widget))
  build()
  assert.equal(run(1).code,'migration')
})
