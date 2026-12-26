import assert from 'node:assert/strict'
import {test} from 'node:test'
import {pack,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {driveConnector,driveConnectorIssue,driveHosts} from '../../sdk/testing/drive.mts'
import {eligible} from '../../sdk/testing/eligibility.mts'
import {serviceID} from '../../sdk/testing/oauth.mts'
import manifest from '../../conformance/drive/component.json' with {type:'json'}
import invalid from '../../conformance/drive/invalid.json' with {type:'json'}

const view='googledrive',agent='googledriveagent'
const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
function files(c:unknown,id:string,minimum='0.8.1') {
  const connectors=[{id,name:'Sample',entry:'connector/demo.json'}]
  return new Map([['component.json',bytes({...manifest,minAidesVersion:minimum,connectors})],['connector/demo.json',bytes(c)]])
}

test('Only a dedicated host operation can reference either Drive profile',()=>{
  for(const id of [view,agent] as const) {
    const c=driveConnector(id)
    assert(!serviceID(id))
    assert.equal(driveConnectorIssue(c,id),undefined)
    for(const op of c.operations) {
      for(const caller of ['view','agent','widget','automation','script']) {
        const granted:boolean=(id===view?'view':'agent')===caller
        assert.equal(eligible(op,caller),granted)
        if(op.execution.capability==='service') assert.equal(eligible({...op,availability:[caller]},caller),granted)
      }
    }
    validate(unzip(pack(files(c,id,'0.8.1+build'))))
    assert.throws(()=>validate(files(c,'another')))
    for(const minimum of ['0.8.0','0.8.1-rc.9']) assert.throws(()=>validate(files(c,id,minimum)),{code:'version'})
    const op={...c.operations[0],name:'Other label',aliases:['Sample']}
    validate(files({...c,operations:[op]},id))
    assert.throws(()=>validate(files({...c,operations:[op,op]},id)))
    assert.throws(()=>validate(files({...c,operations:[op,driveConnector(id===agent?view:agent).operations[0]]},id)))
  }
  const c=driveConnector(view)
  assert.throws(()=>validate(files({...c,operations:c.operations.slice(-2)},view)))
})

for(const {entry,path,value} of invalid) test('Drive rejects '+entry+' '+path.join('/')+' '+JSON.stringify(value),()=>{
  const c=driveConnector(entry as typeof view|typeof agent)
  let parent:any=c
  for(const key of path.slice(0,-1)) parent=parent[key]
  parent[path.at(-1)!]=value
  assert(driveConnectorIssue(c,entry))
  const raw=files(c,entry)
  for(const source of [raw,unzip(pack(raw))]) assert.throws(()=>validate(source))
})

test('Renaming a connection cannot expose a Drive origin to legacy HTTP, browser or MCP',()=>{
  for(const host of driveHosts) {
    const origin='https://'+host
    const url=origin+'/drive/v3/files'
    const input={type:'object',properties:{},required:[],additionalProperties:false}
    for(const execution of [{adapter:'http',url,method:'GET'},{adapter:'browser',url,action:'navigate'},
        {adapter:'mcp',url,tool:'sample',schemaDigest:'a'.repeat(64)}]) {
      const op={id:'read',name:'Read',execution,input,output:input,effects:['read','outbound'],availability:['view']}
      assert(!eligible(op,'view'))
      assert.throws(()=>validate(files({operations:[op]},'other')))
      assert.throws(()=>validate(files({operations:[op]},'other','0.5.0')))
      assert.throws(()=>validate(files({connections:[{id:'other',origin}]},'other')))
    }
  }
})

test('Google Calendar keeps its dedicated View, Widget and automatic refresh routes',()=>{
  const id='googlecalendar',origin='https://www.googleapis.com'
  const execution={adapter:'host',version:1,capability:'service',action:'read',profile:{id}}
  const view={id:'events',name:'Events',connection:id,input:{type:'object'},output:{type:'object'},
    availability:['view','widget'],effects:['read','outbound'],execution}
  const refresh={...view,id:'sync',execution:{...execution,capability:'sync',action:'refresh'},availability:['automation']}
  const c={connections:[{id,origin}],operations:[view,refresh]}
  const packageOf=(c:unknown,entry=id)=>files(c,entry,'0.8.3')
  validate(unzip(pack(packageOf(c))))
  assert.throws(()=>validate(files(c,id,'0.8.3-rc.1')),{code:'version'})
  assert.throws(()=>validate(packageOf(c,'other')),{code:'drive'})
  const wrong=[
    {operations:[]},{operations:[view,{...refresh,availability:['view']}]},
    {connections:[...c.connections,{id:'other',origin}]},
    {connections:[]},{connections:[{id,origin:'https://example.org'}]},
    {connections:[{id,origin:'https://drive.googleapis.com'}]},
    {connections:[{id,origin:origin+'/calendar/v3'}]},
    {connections:[{id,origin,token:'untrusted'}]},
    ...[{availability:['agent']},{execution:{...execution,profile:{id:'googlecalendaragent'}}},
      {execution:{...execution,url:origin+'/drive/v3/files'}},{connection:'googledrive'},
      {execution:{adapter:'http',method:'GET',url:origin+'/calendar/v3/calendars'}}]
      .map(patch=>({operations:[{...view,...patch}]}))
  ]
  for(const patch of wrong){
    const updated={...c,...patch}
    assert(driveConnectorIssue(updated,id))
    assert.throws(()=>validate(unzip(pack(packageOf(updated)))))
  }
})

test('Search Console and Blogger keep distinct clients on the shared Google origin',()=>{
  const origin='https://www.googleapis.com'
  for(const id of ['searchconsole','searchconsoleagent','blogger']) {
    const agent=id==='searchconsoleagent'
    const execution={adapter:'host',version:1,capability:'service',action:'read',profile:{id}}
    const operation={id:agent?'compare':id==='blogger'?'posts':'report',name:'Read',connection:id,
      input:{type:'object'},output:{type:'object'},availability:agent?['agent']:['view','widget'],
      effects:['read','outbound'],execution}
    const c={connections:[{id,origin}],operations:[operation]}
    const packaged=(connector:unknown,entry=id)=>unzip(pack(files(connector,entry,'0.8.3')))
    validate(packaged(c))
    assert.throws(()=>validate(files(c,id,'0.8.3-rc.1')),{code:'version'})
    assert.throws(()=>validate(packaged(c,'other')),{code:'drive'})
    const write={...operation,availability:[agent?'agent':'view'],effects:['create','outbound'],
      execution:{...execution,action:'create'}}
    if(id==='blogger') validate(packaged({...c,operations:[write]}))
    const other=agent?'searchconsole':'searchconsoleagent'
    const wrong=[
      {connections:[{id,origin:'https://analyticsdata.googleapis.com'}]},
      {connections:[{id,origin:origin+'/drive/v3'}]},
      {connections:[{id,origin,token:'sample'}]},
      {connections:[...c.connections,{id:other,origin}]},
      {operations:[]},
      ...agent?[{operations:[write]}]:[],
      ...[{availability:[agent?'view':'agent']},{availability:['agent','view']},{connection:other},
        {execution:{...execution,profile:{id:other}}},{execution:{...execution,url:origin+'/drive/v3/files'}},
        {execution:{...execution,capability:'sync',action:'refresh'},availability:['automation']},
        {execution:{adapter:'http',method:'GET',url:origin+'/drive/v3/files'}}]
        .map(patch=>({operations:[{...operation,...patch}]}))
    ]
    for(const patch of wrong) {
      const updated={...c,...patch}
      assert(driveConnectorIssue(updated,id))
      assert.throws(()=>validate(packaged(updated)))
    }
  }
})
