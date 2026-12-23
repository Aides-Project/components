import {test} from 'node:test'
import assert from 'node:assert/strict'
import data from '../../conformance/dataset-migration.json' with {type:'json'}
import {optionalDataset} from '../../sdk/testing/migration.mts'
import type {Dataset} from '../../sdk/typescript/index.d.ts'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {matches} from '../lib/shapes.mts'

function exercise(dataset:object,minimum='0.8.1',error?:string){
  const manifest={schemaVersion:1,id:'sample',name:'Sample',version:'1.1.0',minAidesVersion:minimum,
    connectors:[{id:'cards',name:'Cards',entry:'connector/cards.json'}]}
  const files=new Map([['component.json',Buffer.from(JSON.stringify(manifest))],
    ['connector/cards.json',Buffer.from(JSON.stringify({datasets:[dataset]}))]])
  for(const sample of [files,unzip(pack(files))]){
    if(error) assert.throws(()=>validate(sample),{code:error})
    else assert.deepEqual(validate(sample).connectors[0].datasets,[dataset])
  }
}
function reject(edit:(dataset:any,collection:any,step:any)=>void){
  const dataset=structuredClone(data.target)
  edit(dataset,dataset.collections[0],dataset.migration.changes[0])
  exercise(dataset,'0.8.1','migration')
}

test('SDK derives an adjacent declaration without changing records, prior metadata or the source schema',()=>{
  const previous=structuredClone(data.previous) as Dataset
  const target=optionalDataset(previous,'rows',['source','revision'])
  assert.deepEqual(previous,data.previous)
  assert.deepEqual(target,data.target)
  const row={id:'x',question:'Example',source:'12345678-1234-1234-1234-123456789abc',revision:7}
  for(const d of [previous,target]) assert(matches(d.collections[0].schema,row))
  const next={id:'y',question:'New'}
  assert(!matches(previous.collections[0].schema,next))
  assert(matches(target.collections[0].schema,next))
  assert(!matches(target.collections[0].schema,{...next,source:'invalid'}))
  assert.throws(()=>optionalDataset(target,'rows',['source']))
  assert.throws(()=>optionalDataset(previous,'rows',['id']))
  assert.throws(()=>optionalDataset(previous,'rows',['source','source']))
  assert.throws(()=>optionalDataset(previous,'missing',['source']))
  assert.deepEqual(previous,data.previous)
})

test('Legacy definitions and add/rename remain valid. Optional fields need a stable 0.8.1 floor',()=>{
  exercise(data.previous,'0.5.0')
  const legacy=structuredClone(data.previous)
  legacy.version=2
  Object.assign(legacy.collections[0].schema.properties.revision,{default:0})
  const change={collection:'rows',add:['revision'],rename:{prompt:'question'}}
  exercise({...legacy,migration:{from:1,changes:[change]}},'0.5.0')
  for(const v of ['0.8.0','0.8.1-rc.1','0.8.9223372036854775808']) exercise(data.target,v,'version')
  for(const v of ['0.8.1','0.8.1+1','0.9.0']) exercise(data.target,v)
  const mixed=structuredClone(data.target)
  Object.assign(mixed.migration.changes[0],{add:[],rename:{prompt:'question'}})
  exercise(mixed)
})

test('Only named scalar fields outside identity, uniqueness, references and time constraints can change',()=>{
  for(const value of data.invalidOptional) reject((d,c,s)=>s.optional=value)
  reject((d,c)=>c.unique.push('source'))
  reject((d,c)=>c.references={source:'rows'})
  reject((d,c)=>c.schema.properties.version={type:'integer'})
  reject((d,c)=>{delete c.schema.properties.id;c.schema.required=["question"];c.unique=[]})
  for(const format of ['resource','account','dataset','credential','reference','attachment'])
    reject((d,c)=>c.schema.properties.source.format=format)
  for(const type of ['object','null']) reject((d,c)=>c.schema.properties.source={type})
  reject((d,c)=>c.schema.properties.source={type:'array',items:{type:'string'}})
  for(const field of ['date','time','zone']) reject((d,c,s)=>{
    d.civilTimes=[{collection:'rows',date:'date',time:'time',timeZone:'zone'}]
    Object.assign(c.schema.properties,{date:{type:'string',format:'date'},time:{type:'string'},zone:{type:'string'}})
    s.optional=[field]
  })
})

test('Reject contradictory, non-adjacent, empty or oversized plans before package delivery',()=>{
  for(const value of [null,[],{from:1,changes:[]},{from:1,changes:[null]},{from:1,changes:{optional:['source']}}])
    reject(d=>d.migration=value)
  for(const from of [0,1.5,2,'1']) reject(d=>d.migration.from=from)
  reject(d=>d.migration.script='x')
  reject((d,c,s)=>s.drop=['question'])
  reject((d,c,s)=>s.collection='other')
  reject((d,c,s)=>d.migration.changes.push(s))
  reject((d,c,s)=>s.rename={origin:'source'})
  reject((d,c,s)=>s.rename={source:'question'})
  reject((d,c,s)=>s.rename={origin:'question',prompt:'question'})
  reject((d,c,s)=>{c.schema.properties.revision.default=0;s.add=['revision']})
  reject((d,c,s)=>{delete s.optional;s.add=[];s.rename={}})
  reject((d,c,s)=>{delete s.optional;s.add=['question']})
  const sixteen=structuredClone(data.target)
  const props=sixteen.collections[0].schema.properties
  const keys=Array.from({length:16},(_,i)=>'field'+i)
  for(const key of keys) Object.assign(props,{[key]:{type:'string'}})
  sixteen.migration.changes[0].optional=keys
  exercise(sixteen)
  const extra={...sixteen.collections[0],id:'more'}
  sixteen.collections.push(extra)
  sixteen.migration.changes.push({collection:'more',optional:['source']})
  exercise(sixteen,'0.8.1','migration')
})
