import {test} from 'node:test'
import assert from 'node:assert/strict'
import {planWidgetPlacement,checkWidgetPlacement} from '../lib/isolated.mts'
import type {Obj} from '../lib/fields.mts'

const installation={id:'install',generation:'generation'}
const widget={area:'area',id:'binding',version:1,kind:'widget',entry:'agenda',installation:installation.id,
  enabled:true,widgetLayout:{hidden:true}}
const item={id:widget.id,version:widget.version,generation:installation.generation,name:'',hidden:true,
  size:'large',placeholder:false}
const catalog={workspaceID:'workspace',revision:9,widgetRevision:6,widgetGrid:{version:2,areaRevision:5,items:[item]},
  bindings:[widget],installations:[installation]}
const request={area:widget.area,workspaceID:catalog.workspaceID,revision:9,widgetRevision:6,layoutVersion:2,
  areaRevision:5,columns:2,requestID:'request',
  items:[{id:'binding',version:1,generation:'generation',size:'large',name:'',hidden:false,row:0,column:0}]}

test('Only the new hidden instance is placed in a fresh dashboard. Visible legacy bindings need no edit',()=>{
  for(const widgetLayout of [undefined,{hidden:false}])
    assert.equal(planWidgetPlacement({}, {...widget,widgetLayout},'request'),undefined)
  assert.deepEqual(planWidgetPlacement(catalog,widget,'request'),request)
  assert.equal(item.hidden,true)
  assert.equal(widget.widgetLayout.hidden,true)
})

test('Never place the wrong instance or overwrite a stale, incomplete or shared dashboard',()=>{
  const plan=(patch:Obj)=>planWidgetPlacement({...catalog,...patch},widget,'request')
  for(const patch of [{workspaceID:null},{revision:-1},{widgetRevision:4},{installations:[]},
    {bindings:[widget,widget]},{bindings:[{...widget,area:'other'}]},{bindings:[{...widget,entry:'other'}]}])
    assert.throws(()=>plan(patch))
  for(const patch of [{version:1},{areaRevision:1.5},{items:[]},{items:[item,item]}])
    assert.throws(()=>plan({widgetGrid:{...catalog.widgetGrid,...patch}}))
  for(const patch of [{size:'wide'},{placeholder:true},{hidden:false},{id:'other'},{version:2},{generation:'stale'}])
    assert.throws(()=>plan({widgetGrid:{...catalog.widgetGrid,items:[{...item,...patch}]}}))
  assert.throws(()=>planWidgetPlacement(catalog,{...widget,kind:'view'},'request'))
})

test('A placement must match its scoped receipt, exact persisted coordinates and visible binding',()=>{
  const receipt={requestID:request.requestID,area:widget.area,widgetRevision:7,areaRevision:7}
  const saved={...request.items[0],order:0,placeholder:false}
  const widgetGrid={version:2,areaRevision:7,columns:2,items:[saved]}
  const after={...catalog,widgetGrid,widgetRevision:7,bindings:[{...widget,widgetLayout:{hidden:false}}]}
  checkWidgetPlacement(after,request,receipt)
  for(const patch of [{requestID:'wrong'},{area:'other'},{areaRevision:5},{widgetRevision:9}])
    assert.throws(()=>checkWidgetPlacement(after,request,{...receipt,...patch}))
  for(const patch of [{workspaceID:'other'},{revision:8},{widgetRevision:8},{bindings:[widget]}])
    assert.throws(()=>checkWidgetPlacement({...after,...patch},request,receipt))
  for(const patch of [{column:1},{size:'small'},{hidden:true},{placeholder:true},{name:'other'},{generation:'stale'}])
    assert.throws(()=>checkWidgetPlacement({...after,widgetGrid:{...widgetGrid,items:[{...saved,...patch}]}},request,receipt))
})

test('Successive bindings of the same entry keep existing anchors and never reveal hidden siblings',()=>{
  const first={...item,id:'first',name:'Named instance',hidden:false,order:0,row:2,column:1}
  const third={...item,id:'third',size:'small',order:2}
  const before={...catalog,widgetGrid:{...catalog.widgetGrid,columns:4,items:[first,third,item]},
    bindings:[{...widget,id:first.id,widgetLayout:{hidden:false}},{...widget,id:third.id},widget]}
  const snapshot=structuredClone(before)
  const edit=planWidgetPlacement(before,widget,'request')!
  assert.deepEqual(snapshot,before)
  assert.equal(edit.columns,4)
  assert.deepEqual(edit.items.map(i=>[i.id,i.hidden,i.name,i.row,i.column]),
    [['first',false,'Named instance',2,1],['third',true,'',undefined,undefined],['binding',false,'',4,0]])
  const placed={...edit.items[2],order:1,placeholder:false}
  const after={...before,widgetRevision:7,widgetGrid:{...before.widgetGrid,areaRevision:7,items:[first,placed,third]},
    bindings:[before.bindings[0],before.bindings[1],{...widget,widgetLayout:{hidden:false}}]}
  const receipt={area:'area',requestID:'request',areaRevision:7,widgetRevision:7}
  checkWidgetPlacement(after,edit,receipt)
  assert.throws(()=>checkWidgetPlacement({...after,widgetGrid:{...after.widgetGrid,
    items:[{...first,row:1},placed,third]}},edit,receipt))
  for(const patch of [{row:undefined},{placeholder:true},{id:third.id},{generation:'other'}])
    assert.throws(()=>planWidgetPlacement({...before,widgetGrid:{...before.widgetGrid,items:[{...first,...patch},third,item]}},
      widget,'request'))
})
