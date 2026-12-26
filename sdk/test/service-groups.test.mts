import assert from 'node:assert/strict'
import {test} from 'node:test'
import routes from '../../specifications/v1/service-group-routes.json' with {type:'json'}
import {serviceGroupConnectorIssue as issue} from '../testing/index.mts'
import {requirements} from '../../cli/lib/isolated.mts'
import {eligible} from '../testing/eligibility.mts'

const shape={type:'object',properties:{},required:[],additionalProperties:false}
const operation=(id:string,profile:string,availability=['view'],action='read')=>({
  id,name:id,input:shape,output:shape,availability,
  effects:[action==='send'?'create':action==='refresh'?'read':action,'outbound'],
  execution:{adapter:'host',version:1,profile:{id:profile},capability:action==='refresh'?'sync':'service',action}
})
const bound=(id:string,origin:string,op=operation(routes.find(r=>r.profile===id && r.action==='read')!.operation,id))=>{
  const slot=routes.find(r=>r.profile===id && r.operation===op.id)?.resource
  return {
    connections:[{id,origin}],...(slot?{resources:[{id:slot,type:'resource'}]}:{}),
    operations:[{...op,connection:id,...(slot?{resources:[slot]}:{})}]
  }
}

test('A public group read requests the wire capabilities without an account or any other authority',()=>{
  for(const id of ['wikipedia','wikidata','met','anilist']) {
    const op=operation(routes.find(r=>r.profile===id)!.operation,id)
    const c={operations:[op]}
    assert.equal(issue(c,id),undefined)
    assert.deepEqual(requirements([c]),{service:1,ecosystemServices:2,serviceGroups:1})
    assert(eligible(op,'view'))
    assert(!eligible(op,'script'))
    assert.equal(issue({...c,connections:[]},id),'connections')
    assert.equal(issue({operations:[{...op,uses:['cloudModel']}]},id),'operations/0/uses')
    assert.equal(issue({...c,consent:true},id),'connector')
    assert.equal(issue({operations:[{...op,connection:id}]},id),'operations/0/connection')
    assert.equal(issue({operations:[operation(op.id,id,['view'],'create')]},id),'operations/0/execution/action')
    for(const bad of [{...op.execution,url:'https://example.org'},{...op.execution,capability:'serviceGroups'},
        {...op.execution,adapter:'http'},{...op.execution,profile:{id:'oauth.'+id}}])
      assert(issue({operations:[{...op,execution:bad}]},id))
  }
  for(const invalid of [null,'constructor','wikipediaagent','ga4agentagent','lastfm','oauth.v2.ga4'])
    assert.equal(issue({},invalid),'entry')
})

test('Health and bot results stay on a View. A send is never a read or an Agent action.',()=>{
  for(const [id,origin] of [['polar','https://www.polaraccesslink.com'],['googlehealth','https://health.googleapis.com'],
    ['telegram','https://api.telegram.org'],['discord','https://discord.com']]) {
    const c=bound(id,origin)
    assert.equal(issue(c,id),undefined)
    for(const caller of ['agent','widget','script','automation'])
      assert.equal(issue(bound(id,origin,operation(c.operations[0].id,id,[caller])),id),'operations/0/availability')
    const send=operation('reply',id,['view'],'send')
    if(id==='telegram'||id==='discord') {
      assert.equal(issue(bound(id,origin,send),id),undefined)
      assert.equal(issue(bound(id,origin,{...send,effects:['read','outbound']}),id),'operations/0/effects')
    } else assert(issue(bound(id,origin,send),id))
  }
})

test('Every source has one exact binding, even at a shared origin or for a separate Agent client',()=>{
  const origin='https://api.atlassian.com'
  const jira=bound('jira',origin), other=bound('confluence',origin)
  assert.equal(issue(jira,'jira'),undefined)
  assert.equal(issue(bound('jira',origin,operation('issues','jira',['agent'])),'jira'),'operations/0/availability')
  assert(issue(bound('jira',origin,operation('refresh','jira',['automation'],'refresh')),'jira'))
  assert.equal(issue(bound('mastodon','https://mastodon.invalid',operation('home','mastodon',['widget'])),'mastodon'),'operations/0/availability')
  assert.equal(issue(other,'confluence'),undefined)
  assert(issue({...jira,operations:other.operations},'jira'))
  assert.equal(issue({...jira,connections:[...other.connections,...jira.connections]},'jira'),'connections')
  assert.equal(issue(bound('jira',origin+'/path'),'jira'),'connections/0/origin')
  assert.equal(issue(bound('lark','https://open.feishu.cn'),'lark'),'connections/0/origin')
  for(const id of ['ga4','searchconsole']) {
    const api=id==='ga4'?'https://analyticsdata.googleapis.com':'https://www.googleapis.com'
    const alias=id+'agent'
    assert.equal(issue(bound(id,api,operation('report',id,['view','widget'])),id),undefined)
    assert.equal(issue(bound(alias,api,operation('compare',alias,['agent'])),alias),undefined)
    assert.equal(issue(bound(alias,api),alias),'operations/0/availability')
    assert.equal(issue(bound(id,api,operation('compare',id,['agent'])),id),'operations/0/id')
    assert.equal(issue(bound(alias,api,operation('compare',id,['agent'])),alias),'operations/0/execution/profile')
  }
})

test('Bound instances use placeholders. A scheduled refresh cannot borrow local file or display permissions.',()=>{
  for(const id of ['caldav','carddav','nextcloud']) {
    const origin='https://'+id+'.invalid'
    const refresh=operation('refresh',id,['automation'],'refresh')
    const c=bound(id,origin,refresh)
    assert.equal(issue(c,id),undefined)
    assert.equal(issue(bound(id,'https://example.org'),id),'connections/0/origin')
    assert.equal(issue(bound(id,origin,{...refresh,availability:['view']}),id),'operations/0/availability')
    const save={...operation('save',id),resources:['dav'],effects:['create'],
      execution:{adapter:'host',version:1,capability:'file',action:'create'}}
    const mixed={...c,resources:[{id:'dav',type:'resource'}],operations:[...c.operations,save]}
    if(id!=='nextcloud') assert(issue(mixed,id))
    else {
      assert.equal(issue(mixed,id),undefined)
      assert.equal(issue({...mixed,operations:[save]},id),'operations')
      assert.equal(issue({...mixed,resources:[]},id),'resources')
      assert.equal(issue({...mixed,operations:[...mixed.operations,save]},id),'operations/2/id')
      assert.equal(issue({...mixed,operations:[...c.operations,{...save,connection:id}]},id),'operations/1/connection')
    }
  }
})

test('Bot Widgets read only the closed, local status projection for their own channel',()=>{
  const closed=(properties:Record<string,unknown>)=>({...shape,properties,required:Object.keys(properties)})
  const count={type:'integer',minimum:0}
  const status={type:'string',enum:['connecting','ready','offline','conflict','paused']}
  for(const [id,origin] of [['telegram','https://api.telegram.org'],['discord','https://discord.com']]) {
    const c=bound(id,origin,operation('status',id,['widget']))
    const input=closed({resource:{type:'string',format:'resource',enum:[id]}})
    const output=closed({pending:count,status,gap:{type:'boolean'},unknown:count,updated:count})
    const op={...c.operations[0],resources:[id],input,output}
    const check=(edit:object)=>issue({...c,resources:[{id,type:'resource'}],operations:[{...op,...edit}]},id)
    assert.equal(check({}),undefined)
    assert.equal(check({output:{...output,required:output.required.toReversed()}}),undefined)
    for(const edit of [
      {id:'inbox'},{id:'outbox'},{availability:['view']},{availability:['view','widget']},
      {resources:[]},{connection:'other'},{effects:['read']},
      {input:closed({resource:{type:'string',format:'resource',enum:['other']}})},
      {input:closed({...input.properties,query:{type:'string'}})},
      {output:closed({...output.properties,text:{type:'string'}})},
      {output:closed({...output.properties,status:{...status,enum:['ready','text']}})},
      {output:closed({...output.properties,pending:{type:'string'}})},
      {output:{...output,additionalProperties:true}},{output:{...output,required:[]}}
    ]) assert(check(edit))
  }
})

test('Only the reviewed count or summary is eligible on each business Widget',()=>{
  for(const [id,api,widget,detail] of [
    ['stripe','api.stripe.com','overdue','invoices'],['shopify','shopify.invalid','low','orders'],
    ['hubspot','mcp.hubspot.com','due','contacts'],['xero','api.xero.com','week','invoice'],
    ['sentry','sentry.io','trend','detail']
  ]) {
    const check=(name:string,callers:string[],action='read')=>
      issue(bound(id,'https://'+api,operation(name,id,callers,action)),id)
    assert.equal(check(widget,['view','widget']),undefined)
    assert.equal(check(detail,['view']),undefined)
    assert.equal(check(detail,['widget']),'operations/0/availability')
    assert.equal(check(widget,['agent']),'operations/0/availability')
    for(const action of ['create','update','delete','send','refresh'])
      assert(check(detail,action==='refresh'?['automation']:['view'],action))
  }
})

test('Public reads, distinct Agent projections and DAV cache reads cannot exchange callers',()=>{
  for(const [id,read,agent] of [['wikipedia','article','articleagent'],['met','object','objectagent'],
    ['wikidata','getentity','getentityagent']]) {
    const check=(op:string,caller:string)=>issue({operations:[operation(op,id,[caller])]},id)
    assert.equal(check(agent,'agent'),undefined)
    assert(check(agent,'view'))
    assert(check(read,'agent'))
    assert(check(read,'widget'))
  }
  for(const caller of ['widget','agent'])
    assert(issue({operations:[operation('searchanime','anilist',[caller])]},'anilist'))
  for(const [id,agent,widget] of [['caldav','agenda','events'],['carddav','lookup','status'],['nextcloud','browse','snapshot']]) {
    const check=(op:string,callers:string[],action='read')=>
      issue(bound(id,'https://'+id+'.invalid',operation(op,id,callers,action)),id)
    assert.equal(check(agent,id==='nextcloud'?['agent','view']:['agent']),undefined)
    assert.equal(check(widget,['widget']),undefined)
    assert(check(widget,['agent']))
    assert(check(agent,['widget']))
    assert(check('refresh',['view']))
    assert(check('update',['agent'],'update'))
    assert(check('other',['automation'],'refresh'))
    if(id==='carddav') assert(check(widget,['view']))
  }
  assert(issue(bound('ga4agent','https://analyticsdata.googleapis.com',operation('report','ga4agent',['agent'])),'ga4agent'))
})

test('Local bookmarks cannot escape their source, store payloads or give a Widget write access',()=>{
  for(const profile of ['wikipedia','wikidata','met']) {
    const closed=(properties:Record<string,unknown>)=>({...shape,properties,required:Object.keys(properties)})
    const string={type:'string'}, revision={type:'integer',minimum:0}
    const fields={id:{...string,format:'uuid'},source:{...string,enum:[profile]},language:string,
      title:string,objectID:string,revision:string,fetched:{...string,format:'date-time'},permalink:string,citation:string}
    const schema=closed(fields)
    const dataset={id:profile,version:1,collections:[{id:'bookmarks',schema,unique:['id']}]}
    const local={adapter:'storage',slot:profile,collection:'bookmarks'}
    const saved={id:'saved',name:'Saved',availability:['view','widget'],effects:['read'],
      execution:{...local,action:'list'},input:shape,output:closed({revision,partial:{type:'boolean'},total:revision,
        items:{type:'array',items:closed({...fields,version:revision})}})}
    const save={id:'save',name:'Save',availability:['view'],effects:['create'],execution:{...local,action:'commit'},
      input:closed({revision,records:{type:'array',items:schema,minItems:1,maxItems:1}}),output:shape}
    const remove={id:'remove',name:'Remove',availability:['view'],effects:['delete'],
      execution:{...local,action:'delete'},input:shape,output:shape}
    const read=operation(profile==='wikidata'?'getentity':'search',profile)
    const c={datasets:[dataset],operations:[read,saved,save,remove]}
    assert.equal(issue(c,profile),undefined)
    assert(issue({...c,datasets:[{...dataset,id:'other'}]},profile))
    assert(issue({...c,operations:[read]},profile))
    assert(issue({...c,operations:[saved]},profile))
    for(const operation of [
      {...saved,execution:{...saved.execution,slot:'other'}},
      {...saved,availability:['agent']},{...save,availability:['widget']},
      {...save,input:closed({revision,records:{type:'array',items:closed({...fields,text:string}),minItems:1,maxItems:1}})},
      {...remove,execution:{...remove.execution,collection:'other'}}
    ]) assert(issue({...c,operations:[read,operation]},profile))
  }
})
