// Synthetic, offline packages for conformance and debug-host installation.
import {mkdirSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {appleOperation} from '../../sdk/testing/apple.mts'
import {mapFields} from '../../sdk/testing/controls.mts'
import type {Shape} from '../../sdk/typescript/index.d.ts'
import map from './map.json' with {type:'json'}
import plot from './plot.json' with {type:'json'}
import english from './en.json' with {type:'json'}

const point={type:'object',required:['latitude','longitude'],additionalProperties:false,properties:{
  latitude:{type:'number',minimum:-90,maximum:90},longitude:{type:'number',minimum:-180,maximum:180}
}} as const
const pointShape:Shape={...point,required:[...point.required]}
const fields:Record<string,Shape>={query:{type:'string'},from:pointShape,to:pointShape,mode:{type:'string',enum:['walking','driving']}}
const object=(properties:Record<string,Shape>)=>({type:'object' as const,properties,required:Object.keys(properties),additionalProperties:false as const})
const places=object({items:{type:'array',maxItems:10,items:object({point:pointShape,name:{type:'string'},address:{type:'string'}})}})
const output={
  search:places,geocode:places,locate:object({point:pointShape}),open:object({opened:{type:'boolean'}}),
  route:object({points:{type:'array',items:pointShape,minItems:2,maxItems:256},meters:{type:'number'},seconds:{type:'number'}})
}
const maps={
  resources:[{id:'apple',type:'resource'}],
  operations:(Object.keys(mapFields) as (keyof typeof mapFields)[]).map(id=>appleOperation('apple.maps',{
    id,name:id,availability:['view'],input:object(Object.fromEntries(mapFields[id].map(k=>[k,fields[k]]))),output:output[id]
  }))
}
const plots={operations:[{
  id:'calculate',name:'Calculate',availability:['view','widget'],effects:['read'],
  input:object({a:{type:'number'}}),output:object({graph:{type:'object'},latex:{type:'string'}}),
  execution:{adapter:'javascript',script:'connectors/scripts/function.js'}
}]}
const script=String.raw`function main(input) {
  const points=[]
  for(let i=-10;i<=10;i++) points.push({x:i/10,y:input.a*Math.sin(i/10)})
  return {latex:"a \\sin(x)",graph:{series:[{style:"curve",name:"a sin(x)",points}]}}
}
`
export function demo(kind:'plot'|'map',widget=false) {
  const folder=widget?'widgets':'views',entry=folder+'/'+kind+'.json'
  const manifest={schemaVersion:1,id:'demo-'+kind,name:'Demo',version:'1.0.0',minAidesVersion:'0.8.6',
    connectors:[{id:kind,name:'Demo',entry:'connectors/demo.json'}],
    [folder]:[{id:kind,name:'Demo',entry,requires:['connector:'+kind]}]}
  const encode=(data:unknown)=>Buffer.from(JSON.stringify(data,null,2)+'\n')
  const files=new Map([
    ['component.json',encode(manifest)],['connectors/demo.json',encode(kind==='map'?maps:plots)],
    ['locales/en.json',encode(english)],[entry,encode(kind==='map'?map:plot)]
  ])
  if(kind==='plot') files.set('connectors/scripts/function.js',Buffer.from(script))
  return files
}

if(import.meta.main) {
  const [kind,dir]=process.argv.slice(2)
  if((kind!=='map'&&kind!=='plot')||!dir) throw Error('Choose map or plot and an unused directory.')
  mkdirSync(dir)
  for(const [path,bytes] of demo(kind)) {
    mkdirSync(dirname(join(dir,path)),{recursive:true})
    writeFileSync(join(dir,path),bytes,{flag:'wx'})
  }
}
