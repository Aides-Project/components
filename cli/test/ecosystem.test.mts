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
