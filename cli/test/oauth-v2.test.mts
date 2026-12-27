import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {copyFileSync,mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pack,unzip,sha256} from '../lib/archive.mts'
import {validate} from '../lib/validator.mts'
import {matchOAuthProfile,oauthReference,parseOAuthSnapshot,validateOAuthProfile} from '../lib/oauth.mts'
import payload from '../../conformance/oauth/v2/payload.json' with {type:'json'}
import manifest from '../../conformance/oauth/v2/component.json' with {type:'json'}
import connector from '../../conformance/oauth/v2/connector.json' with {type:'json'}
import reserved from '../../conformance/oauth/v2/reserved.json' with {type:'json'}
import schema from '../../schemas/oauth/v2/payload.json' with {type:'json'}
import invalid from '../../conformance/oauth/v2/invalid.json' with {type:'json'}
import source from '../../conformance/oauth/source.json' with {type:'json'}
import legacy from '../../conformance/oauth/payload.json' with {type:'json'}
import legacyConnector from '../../conformance/oauth/connector.json' with {type:'json'}

const profile=payload.profiles[0]
const parse=(data:unknown)=>parseOAuthSnapshot(JSON.stringify(data))
function files(c:unknown=connector,m=manifest) {
  return new Map([['component.json',Buffer.from(JSON.stringify(m))],
    ['connector/demo.json',Buffer.from(JSON.stringify(c))]])
}
const valid=validateOAuthProfile(profile)
const rename=(id:string)=>({id,entry:id,declaration:id,callbackPath:'/oauth/'+id})

test('A v2 table may retain v1 records. Neither version can substitute for the other.',()=>{
  const old={...legacy.profiles[0],...rename('legacy')}
  const mixed={...payload,profiles:[profile,old]}
  assert.deepEqual(parse(mixed),mixed)
  for(const input of [{...legacy,schemaVersion:2},{...payload,profiles:[]},{...mixed,schemaVersion:1}])
    assert.throws(()=>parse(input),{code:'oauth'})
  assert.throws(()=>matchOAuthProfile(valid,validate(files(legacyConnector)),source),{code:'oauth'})
  assert.throws(()=>matchOAuthProfile(validateOAuthProfile(legacy.profiles[0]),validate(files()),source),{code:'oauth'})
  for(const minAidesVersion of ['0.8.2','0.8.3-rc.1'])
    assert.throws(()=>validate(files(connector,{...manifest,minAidesVersion})),{code:'version'})
  for(const operations of [connector.operations,...connector.operations.map(op=>[op])])
    matchOAuthProfile(valid,validate(files({...connector,operations})),source)
  for(const key of ['repository','ownerID','repositoryID'])
    assert.throws(()=>matchOAuthProfile(valid,validate(files()),{...source,[key]:0}),{code:'oauth'})
})

test('V2 keeps dedicated names and origins reserved even on withdrawal, while preserving legacy records',()=>{
  const ids=Object.keys(reserved)
  const origins=new Set(Object.values(reserved).filter(origin=>origin!==null))
  assert.deepEqual(new Set(schema.$defs.service.not.enum),new Set(ids))
  assert.deepEqual(new Set(schema.$defs.origin.not.enum),origins)
  for(const status of ['active','disabled','withdrawn']) {
    for(const id of [...ids,'githubapp','googledriveagent','a'.repeat(56)])
      assert.throws(()=>validateOAuthProfile({...profile,...rename(id),status}),{code:'oauth',field:'profile/id'})
    for(const origin of [...origins,'https://api.github.com']){
      assert.throws(()=>validateOAuthProfile({...profile,origin,status,tokenURL:origin+'/token'}),
        {code:'oauth',field:'profile/origin'})
      assert.throws(()=>validateOAuthProfile({...profile,issuer:origin,status,
        authorizationURL:origin+'/authorize',revocationURL:origin+'/revoke'}),{code:'oauth',field:'profile/issuer'})
    }
  }
  for(const id of ['reader','raindrop'] as const)
    validateOAuthProfile({...legacy.profiles[0],...rename(id),origin:reserved[id]})
})

test('V2 directory and ZIP checks reserve each dedicated ID and API origin independently and exactly',()=>{
  function reference(id:string,origin:string) {
    const m=structuredClone(manifest), c=structuredClone(connector)
    m.connectors[0].id=id
    c.connections[0]={id,origin}
    for(const op of c.operations) {
      op.connection=id
      op.execution.profile.id='oauth.v2.'+id
    }
    const tree=files(c,m)
    return [tree,unzip(pack(tree))]
  }
  for(const [id,origin] of Object.entries(reserved)) {
    for(const tree of reference(id,profile.origin))
      assert.throws(()=>validate(tree),{code:'oauth'})
    if(origin) for(const tree of reference(profile.id,origin))
      assert.throws(()=>validate(tree),{code:'oauth'})
  }
  const id='raindrop-example', origin='https://api.raindrop.io.example.org'
  const allowed=validateOAuthProfile({...profile,...rename(id),origin,tokenURL:origin+'/token'})
  for(const tree of reference(id,origin)) matchOAuthProfile(allowed,validate(tree),source)
})

test('A native action has no HTTP fields, cannot claim another profile and needs an explicit caller and purpose',()=>{
  const actions=[{operation:'items',action:'read',scopes:['read'],callers:['view','widget'],uses:['display']},
    {operation:'refresh',action:'refresh',scopes:['read'],callers:['automation'],uses:['automation']}]
  const native={...profile,...rename('linear'),apiRoot:'/graphql',identityPath:'/graphql',
    native:true,actions,scopes:{read:'items.read'}}
  const input={...payload,profiles:[native]}
  assert.deepEqual(parse(input),input)
  const op=structuredClone(connector.operations[0])
  op.connection=op.execution.profile.id='linear'
  const c={...connector,connections:[{id:'linear',origin:profile.origin}],operations:[op]}
  const m={...manifest,connectors:[{...manifest.connectors[0],id:'linear'}]}
  const pkg=validate(files(c,m))
  assert.equal(oauthReference(pkg.connectors[0]),'linear')
  matchOAuthProfile(validateOAuthProfile(native),pkg,source)
  for(const change of [{...rename('unreviewed')},{...rename('todoist')},{actions:profile.actions},
      {actions:[{...actions[0],path:'/other'}]},{actions:[{...actions[1],uses:['display']}]},
      {actions:[{...actions[1],action:'send'}]}])
    assert.throws(()=>parse({...input,profiles:[{...native,...change}]}),{code:'oauth'})
  assert.throws(()=>matchOAuthProfile(validateOAuthProfile({...native,actions:[actions[1]]}),pkg,source),{code:'oauth'})
})

test('Each table, scope list, route and projection is bounded and closed',()=>{
  const row=profile.actions[0]
  const many=Array.from({length:33},(_,i)=>'key'+i)
  for(const patch of [{actions:many.map(operation=>({...row,operation}))},
      {scopes:Object.fromEntries(many.map(k=>[k,k]))},{read:legacy.profiles[0].read},
      ...[{fields:many},{parameters:Object.fromEntries(many.map(k=>[k,'query']))},
        {method:'POST'},{parameters:[]},{headers:{}},{action:'constructor'},{path:'/v1/%2e'},
        {pagination:{...row.pagination,cursor:['cursor']}}].map(edit=>({actions:[{...row,...edit},profile.actions[1]]}))])
    assert.throws(()=>validateOAuthProfile({...profile,...patch}),{code:'oauth'})
  for(const key of Object.keys(row)){
    const changed:Record<string,unknown>={...row}
    delete changed[key]
    assert.throws(()=>validateOAuthProfile({...profile,actions:[changed,profile.actions[1]]}),{code:'oauth'})
  }
})

for(const {target,path,value} of invalid) test('OAuth v2 rejects '+target+' '+path.join('/')+' '+JSON.stringify(value),()=>{
  const input=structuredClone(target==='payload'?payload:connector)
  let parent:any=input
  for(const key of path.slice(0,-1)) parent=parent[key]
  parent[path.at(-1)!]=value
  if(target==='payload') return assert.throws(()=>parse(input),{code:'oauth'})
  for(const tree of [files(input),unzip(pack(files(input)))]) {
    if(target==='connector') assert.throws(()=>validate(tree))
    else {
      assert.equal(target,'match')
      const pkg=validate(tree)
      assert.throws(()=>matchOAuthProfile(valid,pkg,source),{code:'oauth'})
    }
  }
})

test('CLI verifies every reference in a directory or ZIP and advertises the independent capability marker',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'oauth-actions-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const fixtures=join(import.meta.dirname,'../../conformance/oauth/v2')
  const cli=(...args:string[])=>JSON.parse(execFileSync(process.execPath,
    [join(import.meta.dirname,'../index.mts'),...args,'--json'],{cwd,encoding:'utf8'}))
  mkdirSync(join(cwd,'component/connectors'),{recursive:true})
  copyFileSync(join(fixtures,'current/component.json'),join(cwd,'component/component.json'))
  copyFileSync(join(fixtures,'connector.json'),join(cwd,'component/connectors/demo.json'))
  copyFileSync(join(fixtures,'payload.json'),join(cwd,'payload.json'))
  copyFileSync(join(fixtures,'../source.json'),join(cwd,'source.json'))
  assert.deepEqual(cli('inspect','component').hostRequirements,{service:1,ecosystemServices:2})
  const zip=cli('package','component')
  const path='dist/'+zip.filename
  assert.equal(cli('verify',path,path+'.sha256').sha256,zip.sha256)
  for(const target of ['component',path]) {
    const result=cli('oauth','payload.json',target,'source.json')
    assert.equal(result.check,'structure')
    assert.deepEqual(result.matches,['demo'])
  }
})

test('Dropbox local folder reads stay separate from at least one signed operation',()=>{
  const native=validateOAuthProfile({...profile,...rename('dropbox'),native:true,scopes:{read:'items.read'},
    actions:[{operation:'items',action:'read',scopes:['read'],callers:['view','widget'],uses:['display']}]})
  const op=structuredClone(connector.operations[0])
  op.connection=op.execution.profile.id='dropbox'
  const m={...manifest,connectors:[{...manifest.connectors[0],id:'dropbox'}]}
  const local=['list','read'].map(id=>({id,name:id,input:{type:'object'},output:{type:'object'},
    execution:{adapter:'host',version:1,capability:'file',action:id},availability:['view'],resources:['folder'],effects:['read']}))
  const pkg=(operations:object[])=>validate(files({connections:[{id:'dropbox',origin:profile.origin}],
    resources:[...connector.resources,{id:'folder',type:'directory'}],operations},m))
  matchOAuthProfile(native,pkg([...local,op]),source)
  for(const operations of [local,[op,{...local[0],availability:['agent']}],[op,{...local[1],resources:['service']}]])
    assert.throws(()=>matchOAuthProfile(native,pkg(operations),source),{code:'oauth'})
})

test('Debug host negotiates ecosystemServices before upgrading a retained v1 installation to a table ZIP',
  {skip:!process.env.AIDES_DEBUG_SERVER},t=>{
    const cwd=mkdtempSync(join(tmpdir(),'oauth-actions-host-'))
    t.after(()=>rmSync(cwd,{recursive:true,force:true}))
    const prior={...manifest,minAidesVersion:'0.8.0'}
    const current={...manifest,version:'1.1.0'}
    for(const [name,zip] of [['v1',pack(files(legacyConnector,prior))],['v2',pack(files(connector,current))]] as const){
      writeFileSync(join(cwd,name+'.zip'),zip)
      writeFileSync(join(cwd,name+'.zip.sha256'),sha256(zip))
    }
    const result=execFileSync(process.execPath,[join(import.meta.dirname,'../isolated.mts'),'v2.zip','-','v1.zip'],
      {cwd,encoding:'utf8'})
    assert.deepEqual(JSON.parse(result),{id:'demo',verified:true,hostRequirements:{service:1,ecosystemServices:2},
      updated:true,retained:false,uninstalled:true})
  })
