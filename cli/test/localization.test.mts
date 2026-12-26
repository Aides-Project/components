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

test('Resource selection hints are optional, argument-free display labels for declared connectors only',()=>{
  const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
  const hint='connector.ga4.resourceHint'
  const manifest={schemaVersion:1,id:'demo',name:'Demo',version:'1.0.0',minAidesVersion:'0.8.3',
    connectors:[{id:'ga4',entry:'connector/metrics.json',name:'Analytics'}],
    views:[{id:'ga4',entry:'views/report.json',name:'Report'}]}
  const page={presentationVersion:4,title:'Report',layout:[{type:'text',text:'Report'}]}
  const shape={type:'object',properties:{},required:[],additionalProperties:false}
  const operation={id:'properties',name:'List properties',availability:['view'],effects:['read','outbound'],
    execution:{adapter:'host',capability:'service',version:1,action:'read',profile:{id:'ga4'}},
    input:shape,output:shape,connection:'ga4'}
  const connector={connections:[{id:'ga4',origin:'https://analyticsdata.googleapis.com'}],
    resources:[{id:'property',type:'resource'}],operations:[operation]}
  const files=new Map([['component.json',bytes(manifest)],['views/report.json',bytes(page)],
    ['connector/metrics.json',bytes(connector)]])
  function check(en:object,zh:object={}) {
    files.set('locales/en.json',bytes(en))
    files.set('locales/zh-Hans.json',bytes(zh))
    return validate(unzip(pack(files)))
  }
  const base=check({})
  const en={[hint]:'Use account/property, e.g. 123/456.'}
  const zh={[hint]:'填写账号和属性编号，例如 123/456。'}
  const localized=check(en,zh)
  assert.deepEqual(localized.locales!.unused,[])
  assert.deepEqual(localized.locales!.coverage['zh-Hans'].missing,[])
  assert.deepEqual(localized.connectors,base.connectors)
  assert.deepEqual(check(en).locales!.coverage['zh-Hans'].missing,[hint])
  const unknown=['connector.metrics.resourceHint','connector.ga4.resourceHints','view.ga4.resourceHint',
    'connector.property.resourceHint','connector.unknown.resourceHint','connector.ga4.scope']
  assert.deepEqual(check({...en,...Object.fromEntries(unknown.map(k=>[k,'Unused']))}).locales!.unused,unknown.sort())
  for(const value of ['Select {resource}',{other:'Select {count}'}]) {
    assert.throws(()=>check({[hint]:value}),{code:'localization',field:hint})
    assert.throws(()=>check(en,{[hint]:value}),{code:'localization',field:'zh-Hans/'+hint})
  }
  assert.throws(()=>check({},zh),{code:'localization',field:'zh-Hans/'+hint})
  // A label never becomes a resource declaration or a connection grant.
  for(const patch of [{resources:[hint]},{connection:hint}]) {
    files.set('connector/metrics.json',bytes({...connector,operations:[{...operation,...patch}]}))
    assert.throws(()=>check(en,zh),{code:'operation'})
  }
})
