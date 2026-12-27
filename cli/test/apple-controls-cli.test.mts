import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {demo} from '../../conformance/controls/demo.mts'
import preview from '../../conformance/controls/preview.json' with {type:'json'}
import read from '../../conformance/controls/read.json' with {type:'json'}
import schema from '../../schemas/v1/ui.json' with {type:'json'}
import {mapFields} from '../../sdk/testing/controls.mts'
import {pack,unzip,type Files} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {checkServer,requirements,planRead} from '../lib/isolated.mts'
import {controlRefs} from '../lib/controls.mts'
import {json,type Obj} from '../lib/fields.mts'

const encode=(item:unknown)=>Buffer.from(JSON.stringify(item))
function edit(files:Files,path:string,change:(v:Obj)=>void) {
  const value=json(files,path,path)
  change(value)
  files.set(path,encode(value))
  return files
}
function validateBoth(files:Files,valid=true) {
  for(const candidate of [files,unzip(pack(files))]) {
    if(valid) validate(candidate)
    else assert.throws(()=>validate(candidate))
  }
}

test('Dedicated map actions match the schema and all 31 nonempty subsets of state keys',()=>{
  const allowed=schema.$defs.mapPage.properties.actions.items.oneOf
  assert.equal(allowed.length,5)
  for(const {properties:p} of allowed) {
    assert.equal(p.id.const,p.operation.const)
    const keys=mapFields[p.id.const as keyof typeof mapFields]
    assert.deepEqual(p.input.const,Object.fromEntries(keys.map(k=>[k,'$state.'+k])))
  }
  for(let mask=1;mask<32;mask++) validateBoth(edit(demo('map'),'views/map.json',p=>{
    p.actions=p.actions.filter((_:Obj,i:number)=>mask&(1<<i))
    p.state=Object.fromEntries(p.actions.flatMap((a:Obj)=>Object.keys(a.input).map(k=>[k,''])))
  }))
})
test('Map actions cannot run through another caller, adapter, data source or ordinary control',()=>{
  validateBoth(demo('map',true),false)
  const mutations:((p:Obj)=>void)[]=[
    p=>p.layout.push({type:'text'}),p=>p.layout=[{type:'stack',children:p.layout}],
    p=>p.layout=[{type:'button',action:'search'}],
    p=>{p.layout=[{type:'text'}];p.dataSources=p.actions.slice(0,1);delete p.actions},
    p=>p.layout[0].action='locate',p=>p.layout[0].visibleWhen='ok',p=>delete p.layout[0].title,
    p=>p.actions=[],p=>p.actions.push(p.actions[0]),p=>p.actions[0].id='locate2',
    p=>p.actions[0].input.query='address',p=>delete p.actions[3].input,p=>p.actions[4].input.to='$state.from',
    p=>delete p.state,p=>p.state.query='address',p=>p.state.extra='',p=>delete p.state.from,
    p=>p.dataSources=[p.actions[0]],p=>p.configuration={type:'object'},p=>p.navigation={},
    p=>p.refresh=1,p=>p.target='map',p=>p.size='large',p=>p.presentationVersion=3
  ]
  for(const mutate of mutations) validateBoth(edit(demo('map'),'views/map.json',mutate),false)
  validateBoth(edit(demo('map'),'connectors/demo.json',c=>{
    Object.assign(c.operations[0],{execution:{adapter:'files',action:'read',name:'demo.txt'},effects:['read']})
  }),false)
})
test('A plot reads only one direct result, a slider supplies a numeric state and neither triggers an action',()=>{
  validateBoth(demo('plot'))
  validateBoth(demo('plot',true))
  const source=edit(demo('plot'),'views/plot.json',p=>{
    p.dataSources=p.actions
    delete p.actions
    p.layout.splice(1,1)
    for(const node of p.layout.slice(1)) {node.source=node.action;delete node.action}
    p.layout=[{type:'stack',children:p.layout}]
  })
  validateBoth(edit(source,'connectors/demo.json',c=>{
    c.operations[0].output.properties.items={type:'array',items:{type:'string'}}
  }))
  // Exercise the control version floor separately from the plural directory floor.
  for(const minimum of ['0.8.0','0.8.1-rc.1','0.8.9223372036854775808','0.8.1']) {
    const old=edit(demo('plot'),'component.json',m=>{
      m.minAidesVersion=minimum
      m.connectors[0].entry='connector/demo.json'
    })
    edit(old,'connectors/demo.json',c=>c.operations[0].execution.script='connector/scripts/function.js')
    for(const leaf of ['demo.json','scripts/function.js']) {
      old.set('connector/'+leaf,old.get('connectors/'+leaf)!)
      old.delete('connectors/'+leaf)
    }
    validateBoth(old,minimum==='0.8.1')
  }
  const mutations:((p:Obj)=>void)[]=[
    p=>p.presentationVersion=3,p=>p.layout[1].range=[0,1,1],p=>p.layout[0].range=[0,1],
    p=>p.layout[0].required=true,p=>p.state.a=0.15,p=>p.state.a='1',p=>delete p.state,
    p=>p.layout[2].source='draw',p=>p.layout[2].fields=['graph'],p=>p.layout[3].fields=['latex'],
    p=>p.layout[3].fields=['unknown'],p=>p.layout[3].fields.push('other'),p=>delete p.layout[3].action,
    p=>p.layout[3].action='other',p=>p.layout[3].children=[],p=>p.layout[2].title='@l10n:missing',
    p=>p.layout.push({type:'stack',children:Array(4).fill(p.layout[3])})
  ]
  for(const mutate of mutations) validateBoth(edit(demo('plot'),'views/plot.json',mutate),false)
  validateBoth(edit(demo('plot'),'connectors/demo.json',c=>c.operations[0].input.properties.a.type='integer'),false)
})
test('Display requirements work without host operations, reject old servers and never grant execution',()=>{
  for(const only of [0,2,3]) {
    const files=edit(demo('plot',true),'widgets/plot.json',p=>p.layout=[{type:'stack',children:[p.layout[only]]}])
    const {manifest,connectors}=validate(files)
    const required=requirements(connectors,controlRefs(manifest,files))
    assert.deepEqual(required,{plotView:1})
    for(const plotView of [undefined,'1',0,2]) assert.throws(()=>checkServer({hostCapabilities:{plotView}},required),/plotView/)
    checkServer({hostCapabilities:{plotView:1}},required)
  }
  assert.throws(()=>requirements([{operations:[{execution:{adapter:'host',capability:'plotView',version:1}}]}]))
  const legacy=edit(demo('plot'),'views/plot.json',p=>p.layout=[{type:'chart'}])
  assert.deepEqual(requirements([],controlRefs(validate(legacy).manifest,legacy)),{})
  const files=demo('plot'),pkg={files,...validate(files)}
  assert.equal(planRead(pkg,read).dataset,false)
  for(const patch of [{resources:[{id:'x'}]},{connections:[{id:'y'}]}])
    assert.throws(()=>planRead({...pkg,connectors:[{...pkg.connectors[0],...patch}]},read))
  for(const patch of [{reads:['other']},{proposes:'write'}]){
    const copy=structuredClone(pkg.connectors)
    Object.assign(copy[0].operations[0].execution,patch)
    assert.throws(()=>planRead({...pkg,connectors:copy},read))
  }
})

for(const kind of ['map','plot'] as const) test(kind+' inspect, static cases and four offline preview modes',t=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'controls-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const [name,bytes] of demo(kind)) {
    const path=join(root,'component',name)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,bytes)
  }
  const host=join(root,'record.mjs')
  writeFileSync(host,"#!/usr/bin/env node\nimport {appendFileSync} from 'node:fs'\n"+
    "appendFileSync('calls',JSON.stringify(process.argv.slice(2))+'\\n')\n",{mode:0o700})
  const run=(...args:string[])=>spawnSync(process.execPath,[join(import.meta.dirname,'../index.mts'),...args,'--json'],
    {cwd:root,env:{PATH:process.env.PATH,AIDES_DESKTOP:host},encoding:'utf8'})
  const result=JSON.parse(run('inspect','component').stdout)
  assert.deepEqual(result.hostRequirements,kind==='map'?{apple:1}:{plotView:1})
  const map=kind==='map',id=map?'search':'draw',operation=map?'search':'calculate'
  const input=map?{query:'Demo'}:{a:1},output=map?{items:[]}:preview.draw
  const invalid=map?{items:[],url:'https:'}:{...preview.draw,latex:'\\input{file}'}
  const item={caller:'view',connector:kind,operation,input,output,expect:'accept'}
  writeFileSync(join(root,'cases.json'),encode([item,{...item,output:invalid,expect:'deny'}]))
  const checks=run('test','component','cases.json')
  assert.equal(checks.status,0,checks.stderr)
  assert.equal(JSON.parse(checks.stdout).cases,2)
  const page='views/'+kind+'.json'
  const launch=(state:string)=>run('preview','component',page,state,'fixture.json','zh-hans')
  writeFileSync(join(root,'fixture.json'),encode({[id]:output}))
  const states=['normal','empty','error','denied']
  for(const state of states) assert.equal(launch(state).status,0)
  writeFileSync(join(root,'fixture.json'),encode({[id]:invalid}))
  assert.equal(launch('normal').status,1)
  if(map) {
    const limited=edit(demo('map'),'views/map.json',p=>{
      p.actions=p.actions.slice(0,1)
      p.state={query:''}
    })
    writeFileSync(join(root,'component',page),limited.get(page)!)
    writeFileSync(join(root,'fixture.json'),encode({geocode:{items:[]}}))
    assert.equal(launch('normal').status,1)
  }
  const calls=readFileSync(join(root,'calls'),'utf8').trim().split('\n').map(s=>JSON.parse(s))
  assert.deepEqual(calls,states.map(s=>['--component-preview',join(root,'component',page),'--state',s,
    '--component-language','zh-Hans','--fixture',join(root,'fixture.json')]))
})
