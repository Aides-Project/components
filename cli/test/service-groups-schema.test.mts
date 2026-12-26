import assert from 'node:assert/strict'
import {test} from 'node:test'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {folder,pack,unzip} from '../lib/archive.mts'
import {serviceGroupProfile} from '../lib/ecosystem.mts'
import {requirements} from '../lib/isolated.mts'
import {validate} from '../lib/validator.mts'
import {serviceGroupConnectorIssue} from '../../sdk/testing/index.mts'
import schema from '../../schemas/v1/service-groups.json' with {type:'json'}
import invalid from '../../conformance/service-groups/invalid.json' with {type:'json'}
import reserved from '../../conformance/oauth/reserved.json' with {type:'json'}

const root=join(import.meta.dirname,'../../conformance/service-groups')
const files=folder(join(root,'component'))
const expected={service:1,serviceGroups:1,ecosystemServices:2}

test('Grouped capability and connection cases agree with the SDK, CLI and OAuth exclusions',()=>{
  const pattern=new RegExp(schema.$defs.profile.pattern)
  for(const id of [...reserved.services,'googlehealthagentagent','ga4-extra','oauth.v2.searchconsole'])
    assert.equal(pattern.test(id),serviceGroupProfile(id),id)
  const expectedEntries=reserved.services.filter(id=>serviceGroupProfile(id)&&!id.endsWith('agent'))
  const entries=[]
  for(const rule of schema.oneOf) {
    const {connections,operations}=rule.properties
    const item=operations.items
    const {properties}='anyOf' in item ? item.anyOf[0] : item
    assert(properties)
    const id=properties.execution.properties.profile.const.id
    entries.push(id)
    const execution={adapter:'host',version:1,capability:'service',action:'read',profile:{id}}
    const shape={type:'object',properties:{},required:[],additionalProperties:false}
    const read={id:'example',name:'Example',availability:[id.endsWith('agent')?'agent':'view'],
      effects:['read','outbound'],input:shape,output:shape,execution}
    const row=connections&&typeof connections==='object' ?
      {connections:connections.const,operations:[{...read,connection:id}]} : {operations:[read]}
    assert.equal(serviceGroupConnectorIssue(row,id),undefined,id)
    assert.deepEqual(requirements([row]),expected)
  }
  assert.deepEqual(entries.sort(),[...expectedEntries,'ga4agent','searchconsoleagent'].sort())
  for(const [key,rule] of Object.entries(schema.$defs.requirements.properties))
    assert.equal(rule.const,requirements([{operations:[{execution:{adapter:'host',capability:'service',version:1,profile:{id:'ga4'}}},
      {execution:{adapter:'host',capability:'sync',version:1,profile:{id:'caldav'}}}]}])[key])
})

test('Public, selected project and native results retain separate source and caller checks after packing',()=>{
  for(const source of [files,unzip(pack(files))]) {
    const pkg=validate(source)
    assert.deepEqual(requirements(pkg.connectors),expected)
    const read=(id:string)=>JSON.parse(source.get('connector/'+id+'.json')!.toString('utf8'))
    for(const entry of pkg.manifest.connectors)
      assert.equal(serviceGroupConnectorIssue(read(entry.id),entry.id),undefined)
    for(const {entry,path,value} of invalid) {
      const c=read(entry)
      const parent=path.slice(0,-1).reduce((obj,key)=>obj[key],c)
      parent[path.at(-1)!]=value
      assert(serviceGroupConnectorIssue(c,entry),entry+'/'+path.join('/'))
    }
  }
  const result=execFileSync(process.execPath,[join(import.meta.dirname,'../index.mts'),'test',
    join(root,'component'),join(root,'contracts.json'),'--json'],{encoding:'utf8'})
  assert.equal(JSON.parse(result).cases,10)
})
