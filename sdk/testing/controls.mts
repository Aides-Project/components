// Offline checks for JSON values. No renderer, TeX engine or system access.
import type {MapPoint,PlotData} from '../typescript/controls.d.ts'

type Dict = Record<string,unknown>
function fields(v:unknown, names:string[]):v is Dict {
  return !!v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).every(k=>names.includes(k))
}
function finite(v:unknown,max=1e12):v is number {
  return typeof v==='number' && Number.isFinite(v) && Math.abs(v)<=max
}
function text(v:unknown,max:number):v is string {
  return typeof v==='string' && v.length<=max && new TextEncoder().encode(v).length<=max
}
const integral=(n:number)=>Math.abs(Math.round(n)-n)<=1e-7
export function validSlider(range:unknown,value:unknown):boolean {
  if(!Array.isArray(range)||range.length!==3||!finite(value)) return false
  const [lo,hi,step]=range
  if(!finite(lo)||!finite(hi)||!finite(step)||hi-lo<1e-9||step<1e-9||lo+step<=lo||hi-step>=hi) return false
  const ticks=(hi-lo)/step
  return integral(ticks)&&Math.round(ticks)>=1&&Math.round(ticks)<=10000&&
    value>=lo&&value<=hi&&integral((value-lo)/step)
}

function label(v:unknown):v is string {
  return text(v,80)&&!!v.trim()&&!/[\p{Bidi_Control}\p{Cc}\p{Zl}\p{Zp}]/u.test(v)
}
function sample(point:unknown,marker:boolean) {
  return fields(point,marker?['x','y']:['x','y','move'])&&finite(point.x)&&finite(point.y)&&
    (!('move'in point)||typeof point.move==='boolean')
}
export function validPlot(graph:unknown):graph is PlotData {
  if(!fields(graph,['series','intersections','xRange','yRange','xLabel','yLabel'])) return false
  if(!Array.isArray(graph.series)||!graph.series.length||graph.series.length>8) return false
  const names=new Set<string>()
  let budget=4096
  for(const line of graph.series) {
    if(!fields(line,['name','style','points'])||!label(line.name)||
      typeof line.style!=='string'||!['line','curve','scatter'].includes(line.style)) return false
    const name=line.name.normalize('NFC')
    if(names.has(name)) return false
    names.add(name)
    if(!Array.isArray(line.points)||!line.points.length||line.points.length>budget||
       !line.points.every(p=>sample(p,false))) return false
    budget-=line.points.length
  }
  const marks=graph.intersections
  if('intersections'in graph&&(!Array.isArray(marks)||marks.length>128||!marks.every(p=>sample(p,true)))) return false
  for(const k of ['xRange','yRange']) if(k in graph) {
    const r=graph[k]
    if(!Array.isArray(r)||r.length!==2||!finite(r[0])||!finite(r[1])||r[1]-r[0]<1e-9) return false
  }
  return (!('xLabel'in graph)||label(graph.xLabel))&&(!('yLabel'in graph)||label(graph.yLabel))
}

const symbols=new Set('pi theta alpha beta gamma Delta int sum infty pm times cdot le ge ne approx sin cos tan ln log exp arcsin arccos arctan'.split(' '))
export function validFormula(value:unknown):value is string {
  if(!text(value,1024)) return false
  const chars=[...value]
  let i=0
  function sequence(depth:number):boolean {
    if(depth>12) return false
    let visible=false
    while(i<chars.length&&chars[i]!=='}') {
      if(chars[i]!==' ') visible=true
      if(!atom(depth)) return false
    }
    return visible&&(depth===0?i===chars.length:chars[i++]==='}')
  }
  function atom(depth:number):boolean {
    const ch=chars[i++]
    if(ch==='{') return sequence(depth+1)
    if(ch==='^'||ch==='_') return i<chars.length&&!'^_ }'.includes(chars[i])&&atom(depth)
    if(ch==='\\') {
      const start=i
      while(i<chars.length&&/[a-zA-Z]/.test(chars[i])) i++
      const name=chars.slice(start,i).join('')
      if(name==='sqrt'||name==='frac') return chars[i++]==='{'&&sequence(depth+1)&&
        (name==='sqrt'||chars[i++]==='{'&&sequence(depth+1))
      if(name==='left'||name==='right') return i<chars.length&&'()[]|'.includes(chars[i++])
      return symbols.has(name)
    }
    return /[\p{L}\p{N}\p{Sm}]/u.test(ch)||" +-*/=.,()[]|!:;<>′'°·…".includes(ch)
  }
  return sequence(0)
}

export const mapFields={search:['query'],geocode:['query'],locate:[],route:['from','to','mode'],open:['to']} as const
function mapPoint(p:unknown):p is MapPoint {
  return fields(p,['latitude','longitude'])&&finite(p.latitude,90)&&finite(p.longitude,180)
}
function mapText(v:unknown,max:number,empty=false) {
  return text(v,max)&&(empty||!!v.trim())&&!/[\p{Cc}\p{Cf}]/u.test(v)
}
export function validMapInput(operation:string,input:unknown):boolean {
  if(!Object.hasOwn(mapFields,operation)||!fields(input,[...mapFields[operation as keyof typeof mapFields]])) return false
  switch(operation) {
    case 'search':case 'geocode':return mapText(input.query,256)
    case 'locate':return true
    case 'route':return mapPoint(input.from)&&mapPoint(input.to)&&
      (input.from.latitude!==input.to.latitude||input.from.longitude!==input.to.longitude)&&
      (input.mode==='walking'||input.mode==='driving')
    case 'open':return mapPoint(input.to)
    default:return false
  }
}
export function validMapOutput(operation:string,data:unknown):boolean {
  switch(operation) {
    case 'search':case 'geocode':return fields(data,['items'])&&Array.isArray(data.items)&&data.items.length<=10&&
      data.items.every(p=>fields(p,['name','address','point'])&&mapText(p.name,256)&&mapText(p.address,512,true)&&mapPoint(p.point))
    case 'locate':return fields(data,['point'])&&mapPoint(data.point)
    case 'route':return fields(data,['points','meters','seconds'])&&Array.isArray(data.points)&&
      data.points.length>=2&&data.points.length<=256&&data.points.every(mapPoint)&&
      finite(data.meters,5e7)&&data.meters>=0&&finite(data.seconds,5e7)&&data.seconds>=0
    case 'open':return fields(data,['opened'])&&data.opened===true
    default:return false
  }
}
