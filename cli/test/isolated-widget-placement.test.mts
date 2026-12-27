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
