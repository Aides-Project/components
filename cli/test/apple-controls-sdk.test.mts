import assert from 'node:assert/strict'
import {test} from 'node:test'
import preview from '../../conformance/controls/preview.json' with {type:'json'}
import {validFormula,validPlot,validSlider,validMapInput,validMapOutput} from '../../sdk/testing/controls.mts'

test('Plot samples, breaks, labels, normalized identities and aggregate limits',()=>{
  const {graph}=preview.draw
  const s=graph.series[0], p=s.points[0]
  const line={...s,points:[{...p,move:true},p]}
  assert(validPlot(graph))
  assert(validPlot({series:[line]}))
  assert(validPlot({series:[{...s,points:Array(4096).fill(p)}],intersections:Array(128).fill(p)}))
  for(const bad of [{series:[]},{series:[s,s]},{series:[{...s,name:'é'},{...s,name:'e\u0301'}]},
    {series:[line,{...s,name:'b',points:Array(4095).fill(p)}]},
    {series:Array.from({length:9},(_,i)=>({...s,name:String(i)}))},
    {xRange:[0,1e-10]},{yRange:[3,2]},{xLabel:' '},{yLabel:'\u202e'},{url:'file:'},
    {intersections:[{...p,move:false}]},{intersections:Array(129).fill(p)}])
    assert(!validPlot({...graph,...bad}))
  for(const bad of [{name:'🤔'.repeat(21)},{name:'a\nb'},{style:'pie'},{style:{toString:0}},
    {points:[]},{points:[{...p,move:1}]},{points:[{...p,x:NaN}]},{points:[{...p,y:1e12+1}]}])
    assert(!validPlot({series:[{...s,...bad}]}))
})

test('Small display grammar has no file, macro or HTML commands',()=>{
  for(const s of [preview.draw.latex,'x^{2}+a_1','\\frac{1}{\\sqrt{3}}','\\left(\\theta\\right)',
    '√2 ≈ 1.41','x'.repeat(1024),'{'.repeat(12)+'v'+'}'.repeat(12)]) assert(validFormula(s),s)
  for(const s of ['',' ','x\\','\\input{file}','\\href{file}{text}','\\left x','\\sqrt1',
    '\\frac{1}{}','x^','x_ ','x^^2','{x','x}','a\n','{}','$x$','\\piX','π'.repeat(513),
    '{'.repeat(13)+'x'+'}'.repeat(13),null]) assert(!validFormula(s),String(s))
})

test('Slider precision, minimum span, finite values and tick ceiling',()=>{
  assert(validSlider([0,1,0.1],0.3))
  assert(validSlider([-1,0,0.0001],-0.5))
  assert(validSlider([0,1e-9,1e-9],1e-9))
  for(const r of [[0,1],[-1,1,0],[0,1,0.3],[0,1,1e-6],[0,1e-10,1e-10],
    [0,1e12+1,1e12],[1,0,1],[0,1,Infinity]]) assert(!validSlider(r,0))
  for(const v of [0.15,1.1,-0.1,null,'1',Infinity,NaN]) assert(!validSlider([0,1,0.1],v))
})

test('Each map action has bounded, closed input and response shapes',()=>{
  const from={latitude:1,longitude:2},to={latitude:-90,longitude:180}
  const item={point:from,name:'Demo',address:''}
  const route={from,to,mode:'walking'},data={points:[from,to],meters:1,seconds:2}
  for(const action of ['search','geocode']) {
    assert(validMapInput(action,{query:'Example'}))
    assert(validMapOutput(action,{items:[item]}))
    for(const query of [' ','\u0000','字'.repeat(86)]) assert(!validMapInput(action,{query}))
    for(const items of [[{...item,url:'https:'}],Array(11).fill(item),[{...item,address:'a'.repeat(513)}]])
      assert(!validMapOutput(action,{items}))
  }
  assert(validMapInput('route',route)&&validMapOutput('route',data))
  assert(validMapInput('locate',{})&&validMapOutput('locate',{point:from}))
  assert(validMapInput('open',{to})&&validMapOutput('open',{opened:true}))
  for(const r of [{from:to},{mode:'air'},{to:{...to,longitude:181}},{from:{...from,latitude:91}},{url:'file:'}])
    assert(!validMapInput('route',{...route,...r}))
  for(const r of [{points:[from]},{points:Array(257).fill(from)},{meters:Infinity},{seconds:-1}])
    assert(!validMapOutput('route',{...data,...r}))
  assert(!validMapInput('locate',{device:'here'}))
  assert(!validMapOutput('open',{opened:false}))
  assert(!validMapInput('toString',{}))
})
