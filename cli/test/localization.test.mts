import assert from 'node:assert/strict'
import {test} from 'node:test'
import {validate} from '../lib/validator.mts'
import {pack,unzip} from '../lib/archive.mts'
import cases from '../../conformance/localization.json' with {type:'json'}

for (const row of cases) test('UI language / '+row.name,()=>{
  const manifest={schemaVersion:1,id:'demo',version:'1.0.0',minAidesVersion:row.host??'0.7.0',name:'Demo',
    views:[{id:'demo',entry:'views/demo.json',name:'Demo'}],...row.override?{defaultLocale:'fr'}:{}}
  const page={presentationVersion:row.version??3,title:'@l10n:demo.title',layout:[{type:'text',text:row.text??'Literal'}],state:row.state}
  const files=new Map([['component.json',Buffer.from(JSON.stringify(manifest))],['views/demo.json',Buffer.from(JSON.stringify(page))]])
  if(row.en!==null) files.set('locales/'+(row.tag??'en')+'.json',Buffer.from(row.en??'{"demo.title":"Demo","extra":"unused"}'))
  if(row.other) files.set('locales/'+(row.otherTag??'fr')+'.json',Buffer.from(row.other))
  const run=()=>validate(unzip(pack(files)))
  if(!row.valid) assert.throws(run)
  else {
    const report=run().locales!
    assert.deepEqual(report.unused,['extra'])
    if(row.other) assert.deepEqual(report.coverage.fr.missing,['extra'])
  }
})
test('named parameters in declarations and every plural form must agree',()=>{
  const m={schemaVersion:1,id:'demo',version:'1.0.0',minAidesVersion:'0.7.0',name:'Demo',
    widgets:[{id:'demo',entry:'widgets/demo.json',name:'Demo'}]}
  const node={type:'text',text:'@l10n:items',arguments:{count:'$state.n',owner:'$row.name'}}
  const files=new Map([['component.json',Buffer.from(JSON.stringify(m))],
    ['widgets/demo.json',Buffer.from(JSON.stringify({presentationVersion:3,title:'Items',layout:[node]}))],
    ['locales/en.json',Buffer.from('{"items":{"one":"{owner} has {count} item","other":"{owner} has {count} items"}}')]])
  assert.doesNotThrow(()=>validate(files))
  files.set('locales/fr.json',Buffer.from('{"items":{"other":"{count} objets"}}'))
  assert.throws(()=>validate(files))
})

test('modern connector setup labels require English without interpreting option values',()=>{
  const bytes=(data:unknown)=>Buffer.from(JSON.stringify(data))
  const manifest={schemaVersion:1,id:'demo',name:'Demo',version:'1.0.0',minAidesVersion:'0.7.0',
    connectors:[{id:'custom',entry:'connector/custom.json',name:'Source'}],
    views:[{id:'demo',entry:'views/demo.json',name:'Demo'}]}
  const property={type:'string',title:'@l10n:field.name',description:'@l10n:field.help',
    default:'@l10n:literal',enum:['@l10n:literal']}
  const connector={configuration:{type:'object',properties:{field:property}}}
  const page={presentationVersion:3,title:'Demo',layout:[{type:'text',text:'Demo'}]}
  const files=new Map([['component.json',bytes(manifest)],['views/demo.json',bytes(page)],
    ['connector/custom.json',bytes(connector)]])
  const check=(messages:object)=>{
    files.set('locales/en.json',bytes(messages))
    return validate(unzip(pack(files))).locales!
  }
  const labels={'field.name':'Choose','field.help':'Help','literal':'Unused'}
  assert.deepEqual(check(labels).unused,['literal'])
  assert.throws(()=>check({'field.name':'Only title'}),{code:'localization'})
  assert.throws(()=>check({...labels,'field.name':'{value}'}),{code:'localization'})
  files.delete('locales/en.json')
  files.set('views/demo.json',bytes({...page,presentationVersion:2}))
  assert.equal(validate(files).locales,undefined)
})
