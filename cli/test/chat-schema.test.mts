import assert from 'node:assert/strict'
import {test} from 'node:test'
import pages from '../../conformance/chat.json' with {type:'json'}
import schema from '../../schemas/v1/ui.json' with {type:'json'}

const {chat,chatResult}=schema.$defs
const {fields,layout,mode}=chatResult.properties

test('Chat uses the localized page extension and a closed entry or receipt descriptor',()=>{
  assert.deepEqual(schema.properties.chat,{$ref:'#/$defs/chat'})
  assert.deepEqual(schema.dependentSchemas.chat,{required:['presentationVersion'],properties:{presentationVersion:{enum:[3,4]}}})
  assert.deepEqual(chat.oneOf,[
    {maxItems:1,items:{type:'object',additionalProperties:false,required:['mode'],properties:{mode:{const:'entry'}}}},
    {items:{$ref:'#/$defs/chatResult'}}
  ])
  assert.equal(chatResult.additionalProperties,false)
  assert.deepEqual(chatResult.required,['mode','connector','operation','layout','fields'])
  assert.deepEqual(Object.keys(chatResult.properties).sort(),[...chatResult.required,'action'].sort())
  for(const field of ['connector','operation','action'] as const)
    assert.deepEqual(chatResult.properties[field],{$ref:'component.json#/$defs/id'})
  assert.deepEqual(mode.enum,['summary','temporary'])
  assert.deepEqual(layout.enum,['list','table','chart','map','text'])
  assert.deepEqual(chatResult.if,{properties:{mode:{const:'temporary'}}})
  assert.deepEqual(chatResult.then,{properties:{action:false}})
  assert.deepEqual(chatResult.else,{properties:{layout:{not:{const:'map'}}}})
})

test('Portable vectors exercise every mode, layout, limit and field path pattern',()=>{
  const pattern=new RegExp(fields.items.pattern,'u')
  const layouts=new Set<string>(),modes=new Set<string>()
  assert.equal(new Set(pages.map(p=>p.id)).size,pages.length)
  for(const rule of [chat,fields]) {
    assert.equal(rule.minItems,1)
    assert.equal(rule.uniqueItems,true)
  }
  assert.equal(chat.maxItems,8)
  assert.equal(fields.maxItems,12)
  const vector=(id:string)=>pages.find(item=>item.id===id)!
  for(const {page,valid} of pages) {
    if(!valid||!Array.isArray(page.chat)) continue
    assert.ok(page.chat.length>=chat.minItems&&page.chat.length<=chat.maxItems)
    for(const card of page.chat) {
      assert.ok(card&&"mode" in card&&typeof card.mode==="string")
      modes.add(card.mode)
      if(card.mode==='entry') continue
      assert.ok('layout' in card&&typeof card.layout==='string')
      layouts.add(card.layout)
      assert.ok('fields' in card&&Array.isArray(card.fields))
      assert.ok(card.fields.length>=fields.minItems&&card.fields.length<=fields.maxItems)
      for(const path of card.fields) assert.ok(path&&pattern.test(path),path??'null')
    }
  }
  assert.deepEqual(modes,new Set(['entry',...mode.enum]))
  assert.deepEqual(layouts,new Set(layout.enum))
  for(const id of ['wildcard','index','expression','deep-path','empty-segment','long-segment','external-field','control-character']) {
    const {page,valid}=vector(id)
    assert.equal(valid,false)
    assert.ok(Array.isArray(page.chat))
    const card=page.chat[0]
    assert.ok(card&&'fields'in card&&Array.isArray(card.fields))
    assert.equal(pattern.test(card.fields[0]!),false,id)
  }
})
