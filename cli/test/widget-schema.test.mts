import {test} from 'node:test'
import assert from 'node:assert/strict'
import schema from '../../schemas/v1/ui.json' with {type:'json'}
import vectors from '../../conformance/widget-presentation.json' with {type:'json'}
import type {Obj} from '../lib/fields.mts'

const {widgetPresentation,widgetVariant,widgetRow,widgetMessage}=schema.$defs
const {version,variants,sample}=widgetPresentation.properties

test('Widget authoring requires a localized three-size presentation. Reading also accepts legacy pages',()=>{
  assert.deepEqual(schema.$defs.viewPage,{$ref:'#',properties:{widgetPresentation:false}})
  assert.deepEqual(schema.$defs.newWidgetPage,{$ref:'#/$defs/widgetPage',required:['widgetPresentation']})
  assert.equal(schema.$defs.widgetPage.$ref,'#')
  assert.ok(!schema.required.includes('widgetPresentation'))
  assert.deepEqual(schema.properties.widgetPresentation,{$ref:'#/$defs/widgetPresentation'})
  assert.deepEqual(schema.dependentSchemas.widgetPresentation,{
    required:['presentationVersion','size'],properties:{presentationVersion:{enum:[3,4]}}
  })
  assert.equal(version.const,1)
  for(const rule of [widgetPresentation,widgetVariant,variants,sample,widgetRow]) {
    assert.equal(rule.type,'object')
    assert.equal(rule.additionalProperties,false)
    assert.deepEqual(Object.keys(rule.properties).filter(key=>key!=='detail'),rule.required)
  }
  assert.deepEqual(widgetPresentation.required,['version','variants','sample'])
  assert.deepEqual(schema.properties.size.enum,['small','medium','large'])
  assert.deepEqual(variants.required,schema.properties.size.enum)
  assert.deepEqual(widgetVariant.properties.maxRows,{type:'integer',minimum:1,maximum:6})
  for(const [size,limit] of [['small',1],['medium',3],['large',6]] as const) {
    const variant=variants.properties[size]
    assert.equal(variant.$ref,'#/$defs/widgetVariant')
    assert.equal('properties'in variant?variant.properties.maxRows.maximum:widgetVariant.properties.maxRows.maximum,limit)
  }
  assert.deepEqual(sample.properties.rows,{type:'array',minItems:1,maxItems:6,items:{$ref:'#/$defs/widgetRow'}})
  assert.deepEqual(widgetRow.required,['title','value'])
  assert.deepEqual(Object.keys(widgetRow.properties),['title','value','detail'])
  for(const rule of Object.values(widgetRow.properties)) assert.deepEqual(rule,{$ref:'#/$defs/widgetMessage'})
})

test('Shared Widget samples use bounded, localized static rows and cover all sizes',()=>{
  const names=new Set<string>(), sizes=new Set<string>()
  const pattern=new RegExp(widgetMessage.pattern,'u')
  assert.equal(widgetMessage.maxLength,134)
  for(const item of vectors.cases as Obj[]) {
    assert.ok(!names.has(item.name),item.name)
    names.add(item.name)
    const presentation=item.page.widgetPresentation
    if(item.name.startsWith('invalid-message-')) {
      const value=presentation?.sample?.rows?.[0]?.detail
      assert.ok(typeof value!=='string'||!pattern.test(value)||value.length>widgetMessage.maxLength,item.name)
    }
    if(!item.valid) continue
    assert.equal(item.schema,true,item.name)
    if(!presentation) continue
    assert.equal(item.kind,'widget')
    sizes.add(item.page.size)
    const messages=item.locales??vectors.locales
    assert.ok(Buffer.byteLength(JSON.stringify(presentation.sample))<=4096,item.name)
    for(const row of presentation.sample.rows) for(const value of Object.values(row)) {
      assert.ok(typeof value==='string'&&pattern.test(value)&&value.length<=widgetMessage.maxLength,item.name)
      const key=value.slice('@l10n:'.length)
      assert.ok(Object.hasOwn(messages.en,key),item.name)
      for(const dict of Object.values(messages)) {
        const text=Object.getOwnPropertyDescriptor(dict,key)?.value
        if(text!==undefined) assert.ok(typeof text==='string'&&text.trim()&&Buffer.byteLength(text)<=256,item.name)
      }
    }
  }
  assert.deepEqual(sizes,new Set(schema.properties.size.enum))
})
