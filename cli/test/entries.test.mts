import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {folder,pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {matches,schema} from '../lib/shapes.mts'
const station = 'connectors/station.json'
const page = 'views/history.json'
const good = folder('examples/observations')
function change(file:string,edit:(value:any)=>void) {
  const files = new Map(good)
  const data = JSON.parse(files.get(file)!.toString())
  edit(data)
  files.set(file,Buffer.from(JSON.stringify(data)))
  return ()=>validate(unzip(pack(files)))
}
test('Observations round-trips with its declared script',()=>{
  const result = validate(unzip(pack(good)))
  assert.equal(result.connectors[0].operations.length,4)
  assert.equal(result.pages.length,2)
  assert.deepEqual(result.widgetPages,['widgets/total.json'])
  assert.deepEqual(result.locales?.unused,[])
  for(const lang of ['en','zh-Hans']) assert.deepEqual(result.locales?.coverage[lang].missing,[])
})
test('Reject unknown permissions, unsafe data flow, missing reads or orphaned assets',()=>{
  assert.throws(change(station,c=>c.operations[0].execution.allowAdmin=true),{code:'unknownField'})
  assert.throws(change(station,c=>c.operations[2].execution.url='http://example.org/'),{code:'operation'})
  assert.throws(change(station,c=>c.operations[3].execution.reads=['compare']),{code:'operation'})
  assert.throws(change(station,c=>c.operations[2].effects=['read']),{code:'operation'})
  assert.throws(change(station,c=>c.operations.pop()),{code:'dependency'})
  assert.throws(change(station,c=>c.configuration.properties.unit.default='typo'),{code:'schema'})
})
test('Only native page controls with declared references are allowed',()=>{
  assert.throws(change(page,v=>v.layout[0].type='script'),{code:'layout'})
  assert.throws(change(page,v=>v.layout[0].children=[{type:'webview'}]),{code:'layout'})
  assert.throws(change(page,v=>v.layout[0].action='admin'),{code:'dependency'})
})
test('Preserve exact amounts and enforce bounded schemas',()=>{
  const amount = {type:'string',format:'decimal',default:'22.30'}
  schema(amount,'price')
  assert.ok(matches(amount,'100000000000000000.00'))
  assert.ok(!matches(amount,22.30))
  assert.throws(()=>schema({type:'string',$ref:'https://example.org/'},'amount'),{code:'unknownField'})
  assert.throws(()=>schema({type:'array',items:amount,default:['1.00','free']},'amounts'),{code:'schema'})
})
test('Schemas use the same offline keyword profile',()=>{
  for(const name of readdirSync('schemas/v1')) {
    const value = JSON.parse(readFileSync('schemas/v1/'+name,'utf8'))
    assert.equal(value.$schema,'https://json-schema.org/draft/2020-12/schema')
    assert.ok(value.$id.endsWith('/v1/'+name))
  }
})
test('Detect duplicate authority fields before parsers can choose different values',()=>{
  const files = new Map(good)
  files.set(station,Buffer.from('{"operations":[], "oper\\u0061tions":[]}'))
  assert.throws(()=>validate(files),{code:'duplicate'})
})
test('CLI, MCP and browser actions must use the host adapter profile',()=>{
  function replace(execution:any,effects:string[]) {
    return change(station,c=>c.operations.push({id:'profile',name:'Profile',input:{type:'object'},output:{type:'object'},availability:['view'],execution,effects}))
  }
  const mcp = {adapter:'mcp',program:'provider',tool:'list',schemaDigest:'a'.repeat(64)}
  assert.doesNotThrow(replace(mcp,['execute']))
  assert.throws(replace({...mcp,program:'/bin/provider'},['execute']),{code:'operation'})
  assert.throws(replace(mcp,['read']),{code:'operation'})
  assert.doesNotThrow(replace({adapter:'cli',program:'/bin/ls',arguments:['-1']},['execute','read']))
  assert.throws(replace({adapter:'cli',program:'/bin/ls',arguments:['/']},['execute','read']),{code:'operation'})
  const url = 'https://example.org/observations'
  assert.throws(replace({adapter:'browser',url,action:'submit'},['read','outbound']),{code:'operation'})
  assert.doesNotThrow(replace({adapter:'browser',url,action:'navigate'},['read','outbound']))
  assert.throws(replace({adapter:'http',url,method:'PATCH'},['create','outbound']),{code:'operation'})
})
