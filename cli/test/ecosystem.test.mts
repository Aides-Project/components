import assert from 'node:assert/strict'
import {test} from 'node:test'
import {pack,unzip} from '../lib/archive.mts'
import {checkServer,requirements} from '../lib/isolated.mts'
import {validate} from '../lib/validator.mts'
import demo from '../../conformance/oauth/component.json' with {type:'json'}

function files(id:string,minAidesVersion:string,capability='service') {
  const execution={adapter:'host',version:1,capability,profile:{id},action:capability==='sync'?'refresh':'read'}
  const op={id:'items',name:'Items',input:{type:'object'},output:{type:'object'},execution,
    availability:capability==='sync'?['automation']:['view'],effects:['read','outbound']}
  return new Map([
    ['component.json',Buffer.from(JSON.stringify({...demo,minAidesVersion}))],
    ['connector/demo.json',Buffer.from(JSON.stringify({operations:[op]}))]
  ])
}

test('Service profiles and their agent and sync variants require a compatible release and wire protocol',()=>{
  for(const id of ['todoist','homeassistant','homehistory','googlecalendaragent','openlibrary','googlebookslibrary','immich','gtfs','sec','toggl']) {
    for(const v of ['0.8.2','0.8.3-rc.1','9223372036854775808.0.0'])
      assert.throws(()=>validate(files(id,v)),{code:'version'})
    for(const capability of ['service','sync']) {
      const pkg=validate(unzip(pack(files(id,'0.8.3+local',capability))))
      const required=requirements(pkg.connectors)
      assert.deepEqual(required,{[capability]:1,ecosystemServices:2})
      checkServer({hostCapabilities:required},required)
      for(const ecosystemServices of [undefined,0,1,'2',3])
        assert.throws(()=>checkServer({hostCapabilities:{[capability]:1,ecosystemServices}},required),/ecosystemServices/)
    }
  }
  for(const id of ['notion','onedrive','readdemo','todoistagentagent'])
    assert.deepEqual(requirements(validate(files(id,'0.8.0')).connectors),{service:1})
  assert.throws(()=>validate(files('todoist','0.8.3','ecosystemServices')),{code:'host'})
})

test('Grouped services need both protocol versions across the installation, including agents and sync',()=>{
  const sources=[
    'wikipedia','wikidata','met','asana','trello','jira','confluence','miro',
    'feishu','lark','discord','telegram','blogger','mastodon','polar','googlehealth',
    'stripe','shopify','hubspot','xero','ga4','searchconsole','sentry','anilist',
    'nextcloud','caldav','carddav'
  ]
  for(const source of sources) for(const id of [source,source+'agent']) {
    for(const v of ['0.8.2','0.8.3-rc.2','0.8.9223372036854775808'])
      assert.throws(()=>validate(files(id,v)),{code:'version'})
    // Check wire detection independently of any particular account or route.
    for(const capability of ['service','sync']) {
      const execution={adapter:'host',version:1,capability,profile:{id}}
      const required=requirements([{operations:[{execution}]}])
      assert.deepEqual(required,{[capability]:1,ecosystemServices:2,serviceGroups:1},id)
      checkServer({hostCapabilities:required},required)
      for(const key of ['serviceGroups','ecosystemServices'])
        for(const wrong of [undefined,0,required[key]+1,String(required[key])])
          assert.throws(()=>checkServer({hostCapabilities:{...required,[key]:wrong}},required),new RegExp(key))
    }
  }
  for(const id of ['ga4agentagent','jira2','lark-agent','lastfm','hue','smartthings','oauth.v2.jira-review'])
    assert.equal(requirements([{operations:[{execution:{adapter:'host',version:1,capability:'service',profile:{id}}}]}]).serviceGroups,undefined)
  for(const required of [{serviceGroups:1},{serviceGroups:2,ecosystemServices:2},{serviceGroups:1,ecosystemServices:1}])
    assert.throws(()=>checkServer({hostCapabilities:required},required),/serviceGroups/)
  assert.throws(()=>validate(files('ga4','0.8.3','serviceGroups')),{code:'host'})
  assert.throws(()=>requirements([{operations:[{execution:{adapter:'host',version:1,capability:'serviceGroups'}}]}]))
})
