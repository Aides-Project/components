import type {PageControl,PlotData,MapAction,MapInputs,MapOutputs} from '../../sdk/typescript/index.d.ts'

const graph:PlotData={series:[{name:'v',style:'line',points:[{x:0,y:1,move:true}]}]}
const controls:PageControl[]=[
  {type:'map',title:'Map'},
  {type:'slider',title:'A',id:'a',range:[0,1,0.1]},
  {type:'formula',title:'Equation',action:'calculate',fields:['latex']},
  {type:'plot',title:'Trend',source:'summary',fields:['graph']}
]
const request:MapInputs['route']={from:{latitude:1,longitude:0},to:{latitude:2,longitude:0},mode:'walking'}
const result:MapOutputs['route']={points:[request.from,request.to],meters:100,seconds:10}
const route:MapAction={id:'route',operation:'route',input:{from:'$state.from',to:'$state.to',mode:'$state.mode'}}
// @ts-expect-error Explicitly typed map inputs.
const redirect:MapAction={id:'open',operation:'open',input:{to:'$state.from'}}
// @ts-expect-error No scripts on maps.
const map:PageControl={type:'map',title:'Map',action:'go'}
// @ts-expect-error One direct field.
const combined:PageControl={type:'formula',title:'Equation',action:'calculate',fields:['latex','html']}
// @ts-expect-error No implicit endpoint choice.
const ambiguous:PageControl={type:'plot',title:'Trend',source:'summary',action:'calculate',fields:['graph']}
// @ts-expect-error All three limits are mandatory.
const short:PageControl={type:'slider',title:'A',id:'a',range:[0,1]}
// @ts-expect-error Legacy chart remains unchanged.
const legacy:PageControl={type:'chart',range:[0,1,0.1]}
