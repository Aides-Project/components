import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pack,sha256,unzip} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {checkInstallation,planRead,requirements} from '../lib/isolated.mts'
import legacy from '../../conformance/oauth/v2/connector.json' with {type:'json'}
import current from '../../conformance/oauth/v2/current/component.json' with {type:'json'}
import manifest from '../../conformance/oauth/v2/component.json' with {type:'json'}

const expected={service:1,ecosystemServices:2,serviceGroups:1}
const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
const old=new Map([['component.json',bytes(manifest)],['connector/demo.json',bytes(legacy)]])
const profiles=[
  ['ga4','analyticsdata.googleapis.com','properties'],
  ['searchconsole','www.googleapis.com','sites'],
  ['googlehealth','health.googleapis.com','googlesleep']
]

// Structural examples only. A compatible host still checks each route, user
// and grant before dispatch. No provider request belongs in an install test.
function project() {
  const files=new Map([[current.connectors[0].entry,bytes(legacy)]])
  const connectors=[...current.connectors]
  for(const [id,host,operation] of profiles) {
    const entry='connectors/'+id+'.json'
    const shape={type:'object',properties:{},required:[],additionalProperties:false}
    connectors.push({id,name:id,entry})
    files.set(entry,bytes({connections:[{id,origin:'https://'+host}],operations:[
      {id:operation,name:operation,input:shape,output:shape,availability:['view'],connection:id,
        effects:['read','outbound'],execution:{adapter:'host',version:1,capability:'service',action:'read',profile:{id}}}
    ]}))
  }
  files.set('component.json',bytes({...current,version:'1.1.0',connectors}))
  return files
}

test('Inspect reads the same grouped requirements from source and canonical ZIP, rejecting damaged archives',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'aides-groups-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const entry=join(import.meta.dirname,'../index.mts')
  const cli=(...args:string[])=>JSON.parse(execFileSync(process.execPath,[entry,...args,'--json'],{cwd,encoding:'utf8'}))
  mkdirSync(join(cwd,'component/connectors'),{recursive:true})
  for(const [path,data] of project()) writeFileSync(join(cwd,'component',path),data)
  const inspected=cli('inspect','component')
  assert.deepEqual(inspected.hostRequirements,expected)
  for(const [id] of profiles) assert(inspected.hostOperations.some((op:any)=>op.profile.id===id && op.connector===id))
  const built=cli('package','component')
  const path='dist/'+built.filename
  assert.equal(cli('verify',path,path+'.sha256').sha256,built.sha256)
  assert.deepEqual(cli('inspect',path),inspected)
  writeFileSync(join(cwd,'old.zip'),pack(old))
  assert.deepEqual(cli('inspect','old.zip').hostRequirements,{service:1,ecosystemServices:2})
  writeFileSync(join(cwd,'damaged.zip'),pack(project()).subarray(0,-1))
  const invalid=spawnSync(process.execPath,[entry,'inspect','damaged.zip','--json'],{cwd,encoding:'utf8'})
  assert.equal(invalid.status,1)
  assert.equal(JSON.parse(invalid.stderr).code,'zip')
})

test('A grouped installation cannot lose its protocol marker or run remote fixtures',()=>{
  const files=unzip(pack(project()))
  const pkg=validate(files)
  const required=requirements(pkg.connectors)
  const row={id:'demo',generation:'new',incompatible:false,upgradeClient:false,hostRequirements:expected}
  const catalog={installations:[row],hostCapabilities:expected}
  checkInstallation(catalog,required,'demo','new')
  const prior=requirements(validate(old).connectors)
  assert.throws(()=>checkInstallation({...catalog,hostCapabilities:prior},required,'demo','new'),/serviceGroups/)
  assert.throws(()=>checkInstallation({...catalog,installations:[{...row,hostRequirements:prior}]},required,'demo','new'),/disagree/)
  for(const [connector,,operation] of profiles) {
    const entry='views/sample.json'
    files.set(entry,bytes({actions:[{operation}]}))
    const page={id:'sample',entry,requires:['connector:'+connector]}
    assert.throws(()=>planRead({...pkg,files,manifest:{views:[page]}},{page:page.id,connector,operation}),
      /Only local/)
  }
})

test('Debug host upgrades a verified ecosystem ZIP to the grouped service protocol without opening accounts',
  {skip:!process.env.AIDES_DEBUG_SERVER},t=>{
    const cwd=mkdtempSync(join(tmpdir(),'aides-groups-host-'))
    t.after(()=>rmSync(cwd,{recursive:true,force:true}))
    for(const [path,zip] of [['old.zip',pack(old)],['current.zip',pack(project())]] as const) {
      writeFileSync(join(cwd,path),zip)
      writeFileSync(join(cwd,path+'.sha256'),sha256(zip))
    }
    const result=execFileSync(process.execPath,[join(import.meta.dirname,'../isolated.mts'),'current.zip','-','old.zip'],
      {cwd,encoding:'utf8'})
    assert.deepEqual(JSON.parse(result),{id:'demo',verified:true,hostRequirements:expected,
      updated:true,retained:false,uninstalled:true})
  })
