import {test} from 'node:test'
import assert from 'node:assert/strict'
import {driveConnector} from '../../sdk/testing/drive.mts'
import {validate} from '../lib/validator.mts'
import {pack,unzip} from '../lib/archive.mts'

const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value))
const labels=['ui.status.ok','ui.status.pending','ui.status.rateLimited','ui.type.file','ui.kind.directory','ui.downloadable.false']
const en=Object.fromEntries([...labels,'ui.type.version','ui.status.private'].map(k=>[k,'Translated']))
function run(id:string,messages=en,linked=true) {
  const connector=driveConnector('googledrive')
  const [browse]=connector.operations
  const entry={id:'files',name:'Files',entry:'views/files.json',...linked?{requires:['connector:'+id]}:{}}
  const manifest={schemaVersion:1,name:'Demo',id:'demo',version:'1.0.0',minAidesVersion:'0.8.1',
    connectors:[{id,name:'Demo',entry:'connector/files.json'}],views:[entry]}
  const data={connections:[{id,origin:connector.connections[0].origin}],resources:connector.resources,
    operations:[{...browse,connection:id,execution:{...browse.execution,profile:{id}}}]}
  if(id!=='googledrive') data.connections[0].origin='https://graph.microsoft.com'
  const page={presentationVersion:4,title:'Demo',layout:[{type:'text',text:'Demo'}]}
  const files=new Map([['component.json',bytes(manifest)],['connector/files.json',bytes(data)],
    ['views/files.json',bytes(page)],['locales/en.json',bytes(messages)]])
  return validate(unzip(pack(files))).locales!.unused
}

test('Only supported storage labels in a dependent View are native parameterless messages',()=>{
  assert.deepEqual(run('googledrive'),['ui.status.private','ui.type.version'])
  assert.deepEqual(run('onedrive'),['ui.status.private'])
  assert.deepEqual(run('other'),Object.keys(en).sort())
  assert.deepEqual(run('googledrive',en,false),Object.keys(en).sort())
  for(const label of labels)
    assert.throws(()=>run('googledrive',{...en,[label]:'{value}'}),{code:'localization'})
  assert.throws(()=>run('onedrive',{...en,'ui.type.version':'{value}'}),{code:'localization'})
})

test('WebDAV labels are scoped to the linked caller and fixed host enums',()=>{
  const keys=['ok','empty','partial','restricted','rateLimited','unavailable','verified','pending','unknown','offline','unsupported']
    .map(v=>'ui.status.'+v).concat(['ui.kind.file','ui.kind.folder','ui.kind.error'])
  const messages=Object.fromEntries([...keys,'ui.kind.other','ui.status.private'].map(k=>[k,'Translated']))
  function unused(caller:string,linked=true,table=messages) {
    const shape={type:'object',properties:{},required:[],additionalProperties:false}
    const op={id:'snapshot',name:'Snapshot',effects:['read','outbound'],resources:['dav'],availability:[caller],input:shape,output:shape,
      execution:{adapter:'host',capability:'service',action:'read',version:1,profile:{id:'webdav'}},connection:'webdav'}
    const connector={connections:[{id:'webdav',origin:'https://webdav.invalid'}],resources:[{id:'dav',type:'resource'}],operations:[op]}
    const widget={id:'recent',name:'Recent',entry:'widgets/recent.json',...linked?{requires:['connector:custom']}:{}}
    const manifest={schemaVersion:1,name:'Demo',id:'demo',version:'1.0.0',minAidesVersion:'0.8.1',
      connectors:[{id:'custom',name:'Demo',entry:'connector/files.json'}],widgets:[widget]}
    const page={presentationVersion:4,title:'Recent',layout:[{type:'text',text:'Recent'}]}
    const files=new Map([['component.json',bytes(manifest)],['connector/files.json',bytes(connector)],
      ['widgets/recent.json',bytes(page)],['locales/en.json',bytes(table)]])
    return validate(unzip(pack(files))).locales!.unused
  }
  assert.deepEqual(unused('widget'),['ui.kind.other','ui.status.private'])
  assert.deepEqual(unused('view'),Object.keys(messages).sort())
  assert.deepEqual(unused('widget',false),Object.keys(messages).sort())
  for(const key of keys)
    assert.throws(()=>unused('widget',true,{...messages,[key]:'{value}'}),{code:'localization'})
})
