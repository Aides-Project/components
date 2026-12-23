import assert from 'node:assert/strict'
import {test} from 'node:test'
import {driveConnector} from '../../sdk/testing/drive.mts'
import {matches,schema} from '../lib/shapes.mts'
import googledrive from '../../conformance/drive/googledrive.json' with {type:'json'}
import googledriveagent from '../../conformance/drive/googledriveagent.json' with {type:'json'}

test('Drive fixtures are independent copies of both complete declarations',()=>{
  assert.deepEqual(driveConnector('googledrive'),googledrive)
  const agent=driveConnector('googledriveagent')
  assert.deepEqual(agent,googledriveagent)
  agent.operations[0].input.required=[]
  assert.deepEqual(driveConnector('googledriveagent'),googledriveagent)
  assert.throws(()=>driveConnector('unknown' as never))
  for(const op of [...googledrive.operations,...googledriveagent.operations]){
    schema(op.input,'input')
    schema(op.output,'output')
  }
})

test('Drive bounds and closes the Agent projections and View transfers',()=>{
  const [find,details,extract]=googledriveagent.operations
  const selection={id:'current',version:'revision'}
  const row={...selection,title:'Sample',type:'file'}
  assert(matches(find.input,{query:'sample'}))
  for(const bad of [{query:''},{query:'x',tool:'search_files'},{query:'x',cursor:'x'.repeat(257)}])
    assert(!matches(find.input,bad))
  assert(matches(details.input,selection))
  assert(!matches(extract.input,{id:'current'}))
  assert(matches(find.output,{status:'partial',items:[row],next:'cursor'}))
  const output={status:'ok',items:[{...row,text:'excerpt'}]}
  assert(matches(extract.output,output))
  for(const op of [find,details]) assert(!matches(op.output,output))
  assert(!matches(extract.output,{...output,items:[{...row,text:'x'.repeat(8193)}]}))
  const save={...selection,resource:'authorized',directory:'a'.repeat(64),name:'sample.pdf',format:'pdf'}
  const [,,,,exportFile]=googledrive.operations
  assert(matches(exportFile.input,save))
  for(const invalid of [{format:'zip'},{directory:'/tmp'},{overwrite:true},{url:'https://example.com'}])
    assert(!matches(exportFile.input,{...save,...invalid}))
})

test('Only the folder listing can report the actual upload capability',()=>{
  const [browse,details]=googledrive.operations
  const listing={status:'ok',resource:'sample',source:'Drive',asOf:'now',folder:'',version:'revision',items:[]}
  assert(matches(browse.output,listing))
  for(const canAdd of [true,false]) {
    assert(matches(browse.output,{...listing,canAdd}))
    assert(!matches(details.output,{...listing,canAdd}))
  }
  assert(!matches(browse.output,{...listing,canAdd:'true'}))
})
