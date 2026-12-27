import {test} from 'node:test'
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
        assert.throws(()=>validate(files),(e:any)=>!!e.field)
        continue
      }
      const result=validate(files)
      assert.deepEqual(result.widgetPages,'widgetPresentation' in page?['widgets/agenda.json']:[])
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
