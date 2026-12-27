import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {demo} from '../../conformance/chat/demo.mts'
import read from '../../conformance/chat/read.json' with {type:'json'}
import {pack,unzip} from '../lib/archive.mts'
import {checkCases} from '../lib/cases.mts'
import {planRead,requirements} from '../lib/isolated.mts'
import {validate} from '../lib/validator.mts'

function reopen(changes:Record<string,unknown>={}) {
  const bytes=Object.entries({...demo,...changes}).map(([path,value])=>
    [path,Buffer.from(JSON.stringify(value,null,2)+'\n')] as const)
  const files=unzip(pack(new Map(bytes)))
  return {...validate(files),files}
}

test('Typed chat example validates after packing with both locales and distinct caller grants',()=>{
  const pkg=reopen()
  assert.deepEqual(pkg.chatPages,['views/books.json','widgets/shortcut.json'])
  assert.deepEqual(pkg.widgetPages,['widgets/shortcut.json'])
  assert.deepEqual(requirements(pkg.connectors,[],pkg.chatPages,pkg.widgetPages),{chatSummary:1,widgetPresentation:1})
  assert.deepEqual(pkg.locales?.unused,[])
  assert.deepEqual(pkg.locales?.coverage['zh-Hans'].missing,[])
  assert.equal(checkCases(fileURLToPath(new URL('../../conformance/chat/cases.json',import.meta.url)),pkg.connectors),7)
  assert.deepEqual(planRead(pkg,read).operations,['list'])
  assert.throws(()=>planRead(pkg,{...read,operation:'statistics'}),/unavailable/)
  assert.throws(()=>planRead(pkg,{...read,trigger:'source'}),/trigger/)
  assert.throws(()=>planRead(pkg,{...read,kind:'widget',page:'shortcut'}),/connector/)
})

test('Removing the action makes a read-only card without changing operation eligibility',()=>{
  const view=demo['views/books.json']
  const {action,...summary}=view.chat![0]
  assert.equal(action,'show')
  const changed=reopen({'views/books.json':{...view,chat:[summary]}})
  assert.deepEqual(changed.connectors,reopen().connectors)
})

test('The CLI also checks references and sensitive fields that TypeScript cannot resolve',()=>{
  const path='views/books.json', view=demo[path]
  const [summary,temporary]=view.chat!
  const changed=(card:unknown)=>reopen({[path]:{...view,chat:[card]}})
  assert.throws(()=>changed({...summary,action:'missing'}),{code:'dependency'})
  assert.throws(()=>changed({...summary,fields:['items.token']}),{code:'chat'})
  assert.throws(()=>changed({...temporary,action:'show'}),{code:'chat'})
  const connector=structuredClone(demo['connectors/local.json'])
  connector.operations[0].output.properties!.items.items!.properties!.title.format='credential'
  assert.throws(()=>reopen({'connectors/local.json':connector}),{code:'chat'})
})
