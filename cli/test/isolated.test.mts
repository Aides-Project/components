import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {folder,pack,sha256,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {manageRequest,requirements,checkServer,checkInstallation,checkLivePage,planRead} from '../lib/isolated.mts'
import {legacyObservations} from '../../conformance/registry/legacy.mts'
import vectors from '../../conformance/host.json' with {type:'json'}

test('Isolated client advertises all reviewed protocols only on negotiated routes',()=>{
  const expected={...requirements(vectors.filter(v=>v.valid).map(v=>v.connector)),apple:1,driveView:1,plotView:1,chatSummary:1,widgetPresentation:1,ecosystemServices:2,serviceGroups:1}
  for(const action of ['catalog','index','bind','page','invoke','approve','automate','connect','rotateAccount','oauthBegin'])
    assert.deepEqual(manageRequest(action,{hostCapabilities:{untrusted:1}}),{action,hostCapabilities:expected})
  assert.deepEqual(manageRequest('install',{delivery:'registry'}),{action:'install',delivery:'registry',hostCapabilities:expected})
  assert.deepEqual(manageRequest('install',{zip:'a'}),{action:'install',zip:'a'})
  for(const fields of [{zip:'a'},{token:'b'}])
    assert.deepEqual(manageRequest('install',fields,{service:1,ecosystemServices:2}),
      {action:'install',...fields,hostCapabilities:expected})
  for(const action of ['createDataset','join','leave','remove','uninstall'])
    assert.deepEqual(manageRequest(action),{action})
})

test('Widget samples negotiate display independently of grants and chat summaries',()=>{
  const required=requirements([],[],[],['widgets/agenda.json'])
  assert.deepEqual(required,{widgetPresentation:1})
  assert.deepEqual(requirements([],[],['views/event.json'],['widgets/agenda.json']),{chatSummary:1,widgetPresentation:1})
  for(const fields of [{zip:'a'},{token:'b'}])
    assert.equal(manageRequest('install',fields,required).hostCapabilities?.widgetPresentation,1)
  for(const widgetPresentation of [undefined,'1',true,0,2])
    assert.throws(()=>checkServer({hostCapabilities:{widgetPresentation}},required),/widgetPresentation/)
  checkServer({hostCapabilities:required},required)
  assert.throws(()=>requirements([{operations:[{execution:{adapter:'host',capability:'widgetPresentation',version:1}}]}]))
})

test('The verified package sets requirements across all connectors independently of the selected operation',()=>{
  const host=(capability:string,version=1)=>({execution:{adapter:'host',capability,version}})
  const mixed=[{operations:[host('file'),{execution:{adapter:'storage'}}]},{operations:[host('format'),host('file')]}]
  assert.deepEqual(requirements(mixed),{file:1,format:1})
  assert.deepEqual(requirements([]),{})
  const upgraded=requirements([...mixed,{operations:[host('apple')]}])
  assert.deepEqual(upgraded,{file:1,format:1,apple:1})
  for(const apple of [undefined,0,2,'1'])
    assert.throws(()=>checkServer({hostCapabilities:{file:1,format:1,apple}},upgraded),/incompatible.*apple/)
  checkServer({hostCapabilities:{file:1,format:1,apple:1}},upgraded)
  for(const bad of [host('file',2),host('apple',2),host('other'),host('__proto__')])
    assert.throws(()=>requirements([...mixed,{operations:[bad]}]),/Upgrade/)
})

test('Missing, partial and wrong-version advertisements or stale installations fail closed',()=>{
  const required={file:1,format:1}
  const row={id:'abc',generation:'new',hostRequirements:required,incompatible:false,upgradeClient:false}
  const catalog={installations:[row],hostCapabilities:{...required,additional:2}}
  const verify=(changes={})=>checkInstallation({...catalog,installations:[{...row,...changes}]},required,'abc','new')
  verify()
  for(const hostCapabilities of [undefined,{}, {file:1},{file:1,format:2},{file:1,format:'1'}])
    assert.throws(()=>checkServer({hostCapabilities},required),/incompatible/)
  for(const hostRequirements of [undefined,{}, {file:1},{file:1,format:2},{...required,model:1}])
    assert.throws(()=>verify({hostRequirements}),/disagree/)
  for(const changes of [{generation:'old'},{id:'wrong'},{incompatible:true},{invalid:true},{upgradeClient:true},
    {upgradeClient:undefined},{incompatible:undefined}]) assert.throws(()=>verify(changes))
  checkInstallation({installations:[{id:'abc',generation:'new'}]}, {}, 'abc','new')
})

const fixture={page:'reader',connector:'local',operation:'preview'}
const argumentsForPreview={source:'Fixture',body:'Local sample',mediaType:'text/plain'}
function previewPackage(version='1.0.0'){
  const path='views/reader.json'
  const data={
    'component.json':{schemaVersion:1,id:'reader',name:'Reader',version,minAidesVersion:'0.8.0',
      connectors:[{id:'local',name:'Local',entry:'connector/local.json'}],
      views:[{id:'reader',name:'Reader',entry:path,requires:['connector:local']}]},
    'connector/local.json':{operations:[{id:'preview',name:'Preview',effects:['read'],availability:['view'],
      execution:{adapter:'host',version:1,capability:'content',action:'render'},
      input:{type:'object',properties:{source:{type:'string'},body:{type:'string'},mediaType:{type:'string'}},
        required:['source','body','mediaType'],additionalProperties:false},
      output:{type:'object',properties:{contentPreview:{type:'object'}},required:['contentPreview']}}]},
    'locales/en.json':{'component.name':'Reader'},
    [path]:{presentationVersion:4,title:'Reader',actions:[{id:'show',operation:'preview',input:argumentsForPreview}],
      layout:[{type:'button',title:'Show',action:'show'}]}
  }
  const zip=pack(new Map(Object.entries(data).map(([name,item])=>[name,Buffer.from(JSON.stringify(item))])))
  const files=unzip(zip)
  return {zip,files,...validate(files)}
}

test('An offline content preview requires an explicit page action, with no ambient resources',()=>{
  const pkg=previewPackage(), input={...fixture,input:argumentsForPreview}
  const plan=planRead(pkg,input)
  assert.deepEqual(plan.invocation,{operation:'preview',input:argumentsForPreview})
  assert.equal(plan.dataset,false)
  for(const invalid of [{kind:'agent'},{page:'other'},{trigger:'source'},{readOnly:true},{allow:true},{input:{}}])
    assert.throws(()=>planRead(pkg,{...input,...invalid}))
})

function localPackage(source=true,action=false){
  const files=new Map([['views/reader.json',Buffer.from(JSON.stringify({
    dataSources:source?[{operation:'preview'}]:[],actions:action?[{operation:'preview'}]:[]
  }))]])
  const operation={id:'preview',input:{type:'object'},effects:['read'],availability:['view'],
    execution:{adapter:'javascript',reads:['query']}}
  const child={id:'query',effects:['read'],availability:['script'],execution:{adapter:'storage',action:'list'}}
  const connector={id:'local',operations:[operation,child],datasets:[{id:'one'}]}
  return {files,connectors:[connector],manifest:{views:[{id:'reader',entry:'views/reader.json',requires:['connector:local']}]}}
}

test('Only data sources send readOnly, even when an action shares the same operation',()=>{
  const plan=planRead(localPackage(),fixture)
  assert.deepEqual(plan.invocation,{operation:'preview',input:{},readOnly:true})
  assert.deepEqual(plan.operations,['preview','query'])
  assert.equal(plan.dataset,true)
  assert.deepEqual(planRead(localPackage(false,true),fixture).invocation,{operation:'preview',input:{}})
  const both=localPackage(true,true)
  assert.throws(()=>planRead(both,fixture),/trigger/)
  assert.throws(()=>planRead(localPackage(false,false),fixture),/trigger/)
  for(const trigger of ['source','action'])
    assert.equal('readOnly' in planRead(both,{...fixture,trigger}).invocation,trigger==='source')
})

test('Explicit actions cannot bypass read-only restrictions on the operation or script children',()=>{
  for(const index of [0,1]) for(const patch of [
    {effects:['create']},{effects:['update']},{effects:['delete']},{effects:['read','outbound']},
    {effects:['read','execute']},{resources:['real']},{connection:'real'},{availability:['agent']},
    {execution:{adapter:'javascript',proposes:'commit'}},{execution:{adapter:'http',method:'GET'}},
    {execution:{adapter:'cli'}},{execution:{adapter:'mcp'}}
  ]){
    const pkg=localPackage(false,true)
    Object.assign(pkg.connectors[0].operations[index],patch)
    assert.throws(()=>planRead(pkg,fixture))
  }
  const pkg=localPackage()
  pkg.connectors[0].id='wrong'
  assert.throws(()=>planRead(pkg,{...fixture,connector:'wrong'}),/connector/)
})

test('Debug host verifies both ZIPs, replaces one installation, loads the page and renders offline',
  {skip:!process.env.AIDES_DEBUG_SERVER},t=>{
    const dir=mkdtempSync(join(tmpdir(),'isolated-read-'))
    t.after(()=>rmSync(dir,{recursive:true,force:true}))
    for(const version of ['1.0.0','1.0.1']){
      const {zip}=previewPackage(version)
      writeFileSync(join(dir,version+'.zip'),zip)
      writeFileSync(join(dir,version+'.zip.sha256'),sha256(zip))
    }
    writeFileSync(join(dir,'case.json'),JSON.stringify({...fixture,input:argumentsForPreview}))
    const output=execFileSync(process.execPath,[join(import.meta.dirname,'../isolated.mts'),'1.0.1.zip','case.json','1.0.0.zip'],
      {cwd:dir,encoding:'utf8'})
    assert.deepEqual(JSON.parse(output),{id:'reader',verified:true,hostRequirements:{content:1},updated:true,
      read:'preview',retained:false,uninstalled:true})
  })

const total={kind:'widget',connector:'station',page:'total',operation:'total'}
const currentObservations=()=>folder(join(import.meta.dirname,'../../examples/observations'))

test('Live page comparison strips only the negotiated Widget metadata from the verified page',()=>{
  const files=currentObservations()
  const pkg=validate(files,'publish')
  const plan=planRead({...pkg,files},total)
  const required=requirements(pkg.connectors,[],pkg.chatPages,pkg.widgetPages)
  const {widgetPresentation,...live}=structuredClone(plan.page)
  checkLivePage(live,plan,required)
  assert.deepEqual(plan.page.widgetPresentation,widgetPresentation)
  for(const response of [plan.page,{...live,widgetPresentation:{}},{...live,size:'small'},
    {...live,dataSources:[]},{...live,layout:[{type:'text',text:'New'}]},{...live,actions:[]},null])
    assert.throws(()=>checkLivePage(response,plan,required),/differs/)
  assert.throws(()=>checkLivePage(live,plan,{}),/negotiation/)
  for(const widgetPresentation of [0,2])
    assert.throws(()=>checkLivePage(live,plan,{widgetPresentation}),/negotiation/)
  assert.throws(()=>checkLivePage(live,{...plan,kind:'view'},required),/negotiation/)
  for(const kind of ['view','widget']){
    checkLivePage(live,{kind,page:live},{})
    assert.throws(()=>checkLivePage(plan.page,{kind,page:live},required),/differs/)
    assert.throws(()=>checkLivePage({...live,size:'large'},{kind,page:live},{}),/differs/)
  }
})

test('Debug host reads an offline Widget before and after adding a catalog sample',
  {skip:!process.env.AIDES_DEBUG_SERVER},t=>{
    const dir=mkdtempSync(join(tmpdir(),'isolated-widget-'))
    t.after(()=>rmSync(dir,{recursive:true,force:true}))
    writeFileSync(join(dir,'case.json'),JSON.stringify(total))
    for(const [name,files] of [['legacy',legacyObservations()],['current',currentObservations()]] as const){
      const zip=pack(files)
      writeFileSync(join(dir,name+'.zip'),zip)
      writeFileSync(join(dir,name+'.zip.sha256'),sha256(zip))
      const updated=name==='current'
      const output=execFileSync(process.execPath,[join(import.meta.dirname,'../isolated.mts'),name+'.zip','case.json',
        ...(updated?['legacy.zip']:[])],{cwd:dir,encoding:'utf8'})
      const {widgetPlacement,...result}=JSON.parse(output)
      // Older debug hosts already expose a direct binding. Current hosts
      // require an explicit layout edit before either read path may work.
      if(widgetPlacement!==undefined)
        assert.deepEqual(widgetPlacement,{layoutVersion:2,hiddenPage:403,hiddenInvoke:403})
      assert.deepEqual(result,{id:'observations',verified:true,hostRequirements:updated?{widgetPresentation:1}:{},
        updated,read:'total',retained:true,uninstalled:true})
    }
  })
