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
import routes from '../../specifications/v1/service-group-routes.json' with {type:'json'}
import {serviceGroupRoutes} from '../../specifications/v1/generate-service-groups.mts'
import {readFileSync} from 'node:fs'
import statuses from '../../conformance/service-groups/bot-status.json' with {type:'json'}
import botInvalid from '../../conformance/service-groups/bot-invalid.json' with {type:'json'}
import invalid from '../../conformance/service-groups/invalid.json' with {type:'json'}
import reserved from '../../conformance/oauth/reserved.json' with {type:'json'}

const generated=JSON.parse(readFileSync(new URL('../../schemas/v1/service-group-routes.json',import.meta.url),'utf8'))
const root=join(import.meta.dirname,'../../conformance/service-groups')
const files=folder(join(root,'component'))
const expected={service:1,serviceGroups:1,ecosystemServices:2}

test('Grouped capability and connection cases agree with the SDK, CLI and OAuth exclusions',()=>{
  const pattern=new RegExp(schema.$defs.profile.pattern)
  for(const id of [...reserved.services,'googlehealthagentagent','ga4-extra','oauth.v2.searchconsole'])
    assert.equal(pattern.test(id),serviceGroupProfile(id),id)
  const expectedEntries=reserved.services.filter(id=>serviceGroupProfile(id)&&!id.endsWith('agent'))
  assert.deepEqual(serviceGroupRoutes(),generated,'Regenerate with node specifications/v1/generate-service-groups.mts')
  assert(schema.allOf.some(row=>row.$ref==='service-group-routes.json'))
  const entries=Object.groupBy(routes,r=>r.profile)
  for(const [id,rows] of Object.entries(entries)) {
    const route=rows!.find(r=>r.capability==='service'&&r.action==='read'&&r.operation!=='status')
    assert(route,id)
    const {operation,origin,resource,effects,callers}=route
    const execution={adapter:'host',version:1,capability:'service',action:'read',profile:{id}}
    const shape={type:'object',properties:{},required:[],additionalProperties:false}
    const read={id:operation,name:'Example',availability:callers,effects,input:shape,output:shape,execution,
      ...(origin?{connection:id}:{}),...(resource?{resources:[resource]}:{})}
    const row={operations:[read],...(origin?{connections:[{id,origin}]}:{}),
      ...(resource?{resources:[{id:resource,type:'resource'}]}:{})}
    assert.equal(serviceGroupConnectorIssue(row,id),undefined,id)
    assert.deepEqual(requirements([row]),expected)
  }
  assert.deepEqual(Object.keys(entries).sort(),[...expectedEntries,'ga4agent','searchconsoleagent'].sort())
  assert.equal(generated.oneOf.length,Object.keys(entries).length)
  for(const [key,rule] of Object.entries(schema.$defs.requirements.properties))
    assert.equal(rule.const,requirements([{operations:[{execution:{adapter:'host',capability:'service',version:1,profile:{id:'ga4'}}},
      {execution:{adapter:'host',capability:'sync',version:1,profile:{id:'caldav'}}}]}])[key])
})

test('Each bot entry permits only its own local status projection on a Widget',()=>{
  for(const c of statuses) {
    const entry=c.connections[0].id
    assert.equal(serviceGroupConnectorIssue(c,entry),undefined)
    assert.deepEqual(requirements([c]),expected)
    for(const {path,value} of botInvalid) {
      const changed=structuredClone(c)
      const parent=path.slice(0,-1).reduce((obj:any,key)=>obj[key],changed.operations[0])
      parent[path.at(-1)!]=value
      assert(serviceGroupConnectorIssue(changed,entry),entry+'/'+path.join('/'))
    }
  }
})

test('Public, selected project and native results retain separate source and caller checks after packing',()=>{
  for(const source of [files,unzip(pack(files))]) {
    const pkg=validate(source)
    assert.deepEqual(requirements(pkg.connectors),expected)
    const read=(id:string)=>JSON.parse(source.get('connectors/'+id+'.json')!.toString('utf8'))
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
