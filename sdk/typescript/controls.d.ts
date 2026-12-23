// Public presentation v4 types. All authority remains with the host.
type Heading = { title:string, accessibility?:string }
type Label = Heading & { visibleWhen?:string }
type Projection = Label & { fields:[string] } & (
  | { source:string, action?:never }
  | { action:string, source?:never }
)
export type MapControl = Heading & { type:'map' }
export type SliderControl = Label & { type:'slider', id:string, range:[number,number,number] }
export type PlotControl = Projection & { type:'plot' }
export type FormulaControl = Projection & { type:'formula' }

export type PlotPoint = { x:number, y:number }
export type PlotSeries = {
  name:string
  style:'line'|'curve'|'scatter'
  points:(PlotPoint & { move?:boolean })[]
}
export type PlotData = {
  series:PlotSeries[]
  intersections?:PlotPoint[]
  xRange?:[number,number]
  yRange?:[number,number]
  xLabel?:string
  yLabel?:string
}

export type MapPoint = {latitude:number,longitude:number}
export type MapPlace = {name:string,address:string,point:MapPoint}
export type MapInputs = {
  search:{query:string}
  geocode:{query:string}
  route:{from:MapPoint,to:MapPoint,mode:'walking'|'driving'}
  locate:Record<string,never>
  open:{to:MapPoint}
}
export type MapOutputs = {
  search:{items:MapPlace[]}
  geocode:{items:MapPlace[]}
  route:{points:MapPoint[],meters:number,seconds:number}
  locate:{point:MapPoint}
  open:{opened:true}
}
export type MapAction = {
  [K in keyof MapInputs]: {
    id:K, operation:K, name?:string
    input:K extends 'locate' ? Record<string,never> : {[F in keyof MapInputs[K] & string]:`$state.${F}`}
  }
}[keyof MapInputs]
