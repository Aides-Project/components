import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {describe} from '../../registry/package.mts'
import assert from 'node:assert/strict'
import vectors from '../../conformance/widget-presentation.json' with {type:'json'}
import {pack,unzip,type Files} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
function fixture(page:object=vectors.page,kind='widget',minAidesVersion='0.8.6',locales:object=vectors.locales) {
  const entry=kind+'s/agenda.json'
  const manifest={schemaVersion:1,id:'planner',name:'Planner',version:'1.0.0',minAidesVersion,
    [kind+'s']:[{id:'agenda',name:'Agenda',entry}]}
  const files:Files=new Map([['component.json',bytes(manifest)],[entry,bytes(page)]])
  for(const [tag,dict] of Object.entries(locales)) files.set('locales/'+tag+'.json',bytes(dict))
  return files
}

for(const {name,kind,page,minAidesVersion,locales,valid} of vectors.cases)
  test('Widget presentation — '+name,()=>{
    const source=fixture(page,kind,minAidesVersion,locales)
    const zip=pack(source)
    for(const files of [source,unzip(zip)]) {
      if(!valid) {
        for(const mode of ['read','publish'] as const)
          assert.throws(()=>validate(files,mode),(e:any)=>!!e.field)
        continue
      }
      const result=validate(files)
      assert.deepEqual(result.widgetPages,'widgetPresentation' in page?['widgets/agenda.json']:[])
      if(kind==='widget' && !('widgetPresentation' in page))
        assert.throws(()=>validate(files,'publish'),{code:'migration',field:'widgets/agenda.json#/widgetPresentation'})
      else assert.deepEqual(validate(files,'publish'),result)
      assert.deepEqual(pack(files),zip)
    }
  })

test('Sample references participate in ordinary localization and never take arguments',()=>{
  const files=fixture()
  const {locales,connectors}=validate(files)
  assert.deepEqual(locales?.unused,[])
  assert.deepEqual(connectors,[])
  for(const text of ['$state.title','$row.place','$result.first','$data.time','@l10n:second',
    'Draft {count}',{other:'{count} events'},'\uD800','http://example.com','\tDay']) {
    files.set('locales/fr.json',bytes({'sample.time':text}))
    assert.throws(()=>validate(files),{code:'localization'})
  }
})

test('Reject duplicate and escaped-equivalent keys before decoding the sample or its text',()=>{
  for(const [path,token] of [['widgets/agenda.json','"maxRows":'],['locales/en.json','"sample.time":']]) {
    const files=fixture()
    const duplicate=token.replace('m','\\u006d')
    files.set(path,Buffer.from(files.get(path)!.toString().replace(token,duplicate+'0,'+token)))
    assert.throws(()=>validate(unzip(pack(files))),{code:'duplicate',field:path})
  }
})

test('Only stable hosts support Widgets with explicit variants',()=>{
  assert.throws(()=>validate(fixture(vectors.page,'widget','0.8.9-rc.1')),{code:'version'})
  assert.doesNotThrow(()=>validate(fixture(vectors.page,'widget','1.0.0+build-one')))
})

test('One legacy Widget in a current package blocks writes but not historical verification',t=>{
  const root=mkdtempSync(join(tmpdir(),'legacy-widget-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const files=fixture(), manifest=JSON.parse(files.get('component.json')!.toString())
  manifest.widgets.push({id:'old',name:'Earlier',entry:'widgets/old.json'})
  files.set('component.json',bytes(manifest))
  files.set('widgets/old.json',bytes({title:'Earlier',layout:[{type:'text',text:'Earlier'}]}))
  const zip=pack(files),source={repositoryID:123,category:'demo',commit:'a'.repeat(40)}
  assert.deepEqual(describe(zip,source).capabilities,[])
  const field='widgets/old.json#/widgetPresentation'
  assert.throws(()=>describe(zip,source,'publish'),{code:'migration',field})
  const archive=join(root,'old.zip'),dir=join(root,'component')
  writeFileSync(archive,zip)
  for(const [path,data] of files) {
    const file=join(dir,path)
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,data)
  }
  function run(status:number,...args:string[]) {
    const p=spawnSync(process.execPath,[join(import.meta.dirname,'../index.mts'),...args,'--json'],{encoding:'utf8'})
    assert.equal(p.status,status,p.stderr||p.stdout)
    return JSON.parse(status?p.stderr:p.stdout)
  }
  assert.equal(run(0,'verify',archive).sha256,describe(zip,source).digest)
  assert.deepEqual(run(0,'inspect',archive).widgetPages,['widgets/agenda.json'])
  for(const args of [['package',dir,root],['publication','check',root],['add',dir,'skill','another']]) {
    const error=run(1,...args)
    assert.equal(error.field,field)
    assert.equal(error.code,'migration')
  }
  assert.deepEqual(readdirSync(root).sort(),['component','old.zip'])
})
