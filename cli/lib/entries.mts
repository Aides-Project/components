import {appleConnectorIssue} from '../../sdk/testing/apple.mts'
import {migrationIssue} from '../../sdk/testing/migration.mts'
import {hostIssue} from '../../sdk/testing/host.mts'
import {checkAccess,checkNotices} from './eligibility.mts'
import {pageContract} from './page-contract.mts'
import {presentation} from './presentation.mts'
import {fail,type Files} from './archive.mts'
import {schema} from './shapes.mts'
import {ecosystemProfile} from './ecosystem.mts'
import {object,entries,fields,str,strings,supportsHostPatch,supportsAppleVersion as supportsVersion081} from './fields.mts'

type Obj = Record<string,any>
const adapters:Record<string,string> = {
  host:'version capability action profile',
  http:'method url query body select resultKey ifMatch resourceFields pagination bind fixed map errors refresh retries',
  javascript:'script reads proposes',
  cli:'program arguments',
  mcp:'program url tool schemaDigest arguments',
  browser:'url action body',
  files:'action name',
  storage:'action collection field slot'
}
function required(obj:Obj,names:string,at:string) {
  for(const key of names.split(' ')) str(obj[key],at+'/'+key)
}
function claim(condition:boolean,at:string) {
  if (!condition) fail('operation',at,'Check operation effects, bindings and adapter fields.')
}

export function connector(c:Obj,path:string,minimum='0.5.0') {
  const [major,minor]=minimum.split('.').map(Number)
  const modern=major>0 || minor>=8 && !minimum.startsWith('0.8.0-')
  checkNotices(c,path,modern)
  if ('configuration'in c) schema(c.configuration,path+'/configuration')
  for (const [i,d] of (c.datasets??[]).entries()) {
    const at = path+'/datasets/'+i
    if (!Number.isSafeInteger(d.version)||d.version<1||!Array.isArray(d.collections)) fail('dataset',at,'Provide a positive version and collections.')
    for (const [j,item] of entries(d.collections,at+'/collections').entries()) schema(item.schema,at+'/collections/'+j+'/schema')
    if ('civilTimes' in d) {
      if (!Array.isArray(d.civilTimes) || d.civilTimes.length<1 || d.civilTimes.length>16)
        fail('dataset',at+'/civilTimes','Declare 1–16 local time constraints.')
      for (const [j,rule] of d.civilTimes.entries()) {
        const field=at+'/civilTimes/'+j
        object(rule,field)
        fields(rule,'collection date time timeZone',field)
        const props=d.collections.find((v:Obj)=>v.id===rule.collection)?.schema?.properties
        if (![rule.date,rule.time,rule.timeZone].every(k=>typeof k==='string' && props?.[k]?.type==='string') ||
            new Set([rule.date,rule.time,rule.timeZone]).size!==3 || props[rule.date].format!=='date')
          fail('dataset',field,'Choose a date field and two distinct string fields for local time and time zone.')
      }
    }
    const issue=migrationIssue(d)
    if (issue) fail('migration',at+'/'+issue,'Use an adjacent dataset version and up to 16 safe field changes. Preserve IDs, unique keys and references.')
    if (d.migration?.changes.some((change:Obj)=>'optional' in change) && !supportsVersion081(minimum))
      fail('version',at+'/migration','Require minAidesVersion 0.8.1 for optional dataset fields.')
  }
  for (const [i,op] of (c.operations??[]).entries()) {
    const f = path+'/operations/'+i
    schema(op.input,f+'/input')
    schema(op.output,f+'/output')
    claim(op.input.type==='object' && op.effects.length>0 && op.availability.length>0,f)
    if ('connection'in op) claim((c.connections??[]).some((conn:Obj)=>conn.id===op.connection),f+'/connection')
    if ('resources'in op) for (const ref of strings(op.resources,f+'/resources')) claim((c.resources??[]).some((r:Obj)=>r.id===ref),f+'/resources')
    const e = op.execution, at = f+'/execution'
    fields(e,'adapter '+adapters[e.adapter],at)
    const effect = (name:string)=>op.effects.includes(name)
    for (const k of ['query','body','reads','arguments']) if (k in e) strings(e[k],at+'/'+k)
    if (['http','browser'].includes(e.adapter)||('url'in e&&e.adapter==='mcp')) {
      required(e,'url',at)
      claim(/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}\/[A-Za-z0-9_.~/{}-]*$/.test(e.url) && effect('outbound'),at+'/url')
    }
    if (e.adapter==='host') {
      if (ecosystemProfile(e.profile?.id) && !supportsHostPatch(minimum,3))
        fail('version',at,'Require minAidesVersion 0.8.3 for ecosystem services.')
      if (e.capability==='apple' && !supportsVersion081(minimum))
        fail('version',at,'Require minAidesVersion 0.8.1 for Apple host operations.')
      if (!modern)
        fail('version',at,'Require minAidesVersion 0.8.0 for host operations.')
      const issue=hostIssue(op)
      if (issue && typeof e.profile?.id==='string' && e.profile.id.startsWith('oauth.')) fail('oauth',f+'/'+issue,
        'Check the dedicated OAuth connector, action, callers and projection. Built-in services require their host adapters.')
      if (issue && e.capability==='apple') fail('host',f+'/'+issue,
        'Use a reviewed Apple profile, operation ID, action, effects and callers. Close all input objects and bind the apple resource.')
      if (issue) fail('host',f+'/'+issue,issue==='execution/profile' && e.capability==='command' && e.action!=='read'
        ? 'Set profile to {"id":"git"} for a typed Git operation.'
        : 'Check host capability version, action, scope, exact effects and allowed callers.')
    }
    checkAccess(c,op,f,modern)
    switch(e.adapter) {
      case 'http':
        claim(['GET','POST','PUT','PATCH','DELETE'].includes(e.method),at+'/method')
        claim(e.method==='GET'?effect('read')&&!e.body?.length:e.method==='DELETE'?effect('delete'):e.method==='POST'?effect('create')||effect('update'):effect('update'),f+'/effects')
        break
      case 'javascript':
        for (const id of e.reads??[]) {
          const sub = c.operations.find((x:Obj)=>x.id===id)
          claim(sub && sub.execution.adapter!=='javascript' && sub.availability.includes('script') &&
            sub.effects.every((x:string)=>['read','outbound'].includes(x)),at+'/reads')
        }
        break
      case 'cli':
        claim(effect('execute')&&effect('read'),f+'/effects')
        required(e,'program',at)
        claim(e.program==='/bin/pwd'?(!e.arguments?.length||e.arguments.length===1&&e.arguments[0]==='-P'):
          e.program==='/bin/ls'&&e.arguments?.length===1&&e.arguments[0]==='-1',at+'/program')
        break
      case 'storage':
        claim(['documents','list','summary','get','commit','delete'].includes(e.action),at+'/action')
        if (e.action!=='documents') required(e,'collection',at)
        if (e.action==='summary') required(e,'field',at)
        claim(e.action==='commit'?effect('create')||effect('update'):e.action==='delete'?effect('delete'):effect('read'),f+'/effects')
        break
      case 'browser':
        claim(['navigate','submit'].includes(e.action),at+'/action')
        claim(e.action==='navigate'?effect('read'):effect('create')||effect('update'),f+'/effects')
        break
      case 'files':
        required(e,'name',at)
        claim(e.action==='read'&&effect('read')&&!e.name.includes('/')&&!e.name.startsWith('.'),at)
        break
      case 'mcp':
        required(e,'tool schemaDigest',at)
        if ('program'in e) {
          required(e,'program',at)
          claim(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(e.program)&&effect('execute'),at+'/program')
        }
        claim(('url'in e)!==('program'in e)&&/^[a-f0-9]{64}$/.test(e.schemaDigest),at)
        break
    }
  }
  const issue=appleConnectorIssue(c)
  if (issue) fail('host',path+'/'+issue,
    'Use a dedicated connector for Apple Weather. Choose one Apple profile per connector and declare {"id":"apple","type":"resource"} in resources.')
}

const controls = 'stack row group text icon image markdown list table stat form input toggle picker chart calendar code diff button navigation'.split(' ')
export function page(data:Obj,path:string,files:Files,minimum:string,entry:Obj,caller:string,connectors:Obj[],manifest:Obj) {
  if ('configuration'in data) schema(data.configuration,path+'/configuration')
  const sources = entries(data.dataSources,path+'/dataSources')
  const actions = entries(data.actions,path+'/actions')
  if (sources.length>24||actions.length>24) fail('layout',path,'Use at most 24 sources and 24 actions.')
  for (const item of [...sources,...actions]) {
    fields(item,'id operation input name',path+'/'+item.id)
    if ('input'in item) object(item.input,path+'/'+item.id+'/input')
    str(item.operation,path+'/'+item.id+'/operation')
  }
  const check = presentation(data,minimum,path,actions)
  let controlsSeen = 0
  function visit(nodes:Obj[],depth:number) {
    if (!Array.isArray(nodes)||depth>8) fail('layout',path,'Limit the nesting of native controls.')
    for (const node of nodes) {
      if (++controlsSeen>200||node?.fields?.length>24) fail('layout',path,'Limit controls to 200 and fields to 24.')
      check(node,controls)
      if ('asset'in node && (!files.has(node.asset)||!node.asset.startsWith('assets/'))) fail('missing','layout/asset','Reference a packaged asset.')
      if ('source'in node&&!sources.some(s=>s.id===node.source)) fail('dependency','layout/source','Reference a data source on this page.')
      if ('action'in node&&!actions.some(a=>a.id===node.action)) fail('dependency','layout/action','Reference an action on this page.')
      if ('children'in node) visit(node.children,depth+1)
    }
  }
  visit(data.layout,0)
  pageContract(data,path,entry,caller,connectors,manifest)
}
