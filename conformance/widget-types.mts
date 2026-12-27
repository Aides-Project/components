// Run tsc --strict --noEmit --module nodenext conformance/widget-types.mts
import type {NativePage,NewWidgetPage,PageBody,WidgetPresentation} from '../sdk/typescript/index.d.ts'

const row={title:'@l10n:meeting',value:'@l10n:time'} as const
const variants={small:{maxRows:1},medium:{maxRows:2},large:{maxRows:6}} as const
const widgetPresentation={version:1,variants,sample:{rows:[row]}} as const satisfies WidgetPresentation
const body:PageBody={title:'Meetings',layout:[{type:'text',text:'Meetings'}]}
const widget={...body,presentationVersion:4,size:'medium',widgetPresentation} as const satisfies NewWidgetPage
const current:NativePage<'widget'>={...widget,target:'weekly',chat:[{mode:'entry'}] as const}
const legacy:NativePage<'widget'>={...body}
const extended:NativePage={...widget,presentationVersion:3}
const six:WidgetPresentation={...widgetPresentation,sample:{rows:[row,row,row,row,row,row]}}

// @ts-expect-error Widget-specific hints cannot appear on a View.
const view:NativePage<'view'>=widget
// @ts-expect-error Legacy callers cannot borrow the localized projection.
const v2:NativePage<'widget'>={...widget,presentationVersion:2}
// @ts-expect-error Do not omit the initial size when declaring variants.
const unsized:NativePage<'widget'>={...body,presentationVersion:4,widgetPresentation}
// @ts-expect-error New Widget sources always carry a sample and all three variants.
const unpublished:NewWidgetPage={...body,presentationVersion:4,size:'large'}
// @ts-expect-error An entry-only Widget still requires a target View.
const untargeted:NativePage={...widget,chat:[{mode:'entry'}] as const}
// @ts-expect-error Invalid legacy sizes are not authorable.
const tall:NativePage={...body,size:'tall'}
// @ts-expect-error All size variants are required.
const incomplete:WidgetPresentation={...widgetPresentation,variants:{small:variants.small}}
// @ts-expect-error A small Widget shows only one row.
const excess:WidgetPresentation={...widgetPresentation,variants:{...variants,small:{maxRows:2}}}
// @ts-expect-error No literal or expression is accepted in a sample.
const dynamic:WidgetPresentation={...widgetPresentation,sample:{rows:[{...row,value:'$state.number'}]}}
// @ts-expect-error At least one row is required.
const empty:WidgetPresentation={...widgetPresentation,sample:{rows:[]}}
// @ts-expect-error A sample contains at most six rows.
const seven:WidgetPresentation={...widgetPresentation,sample:{rows:[row,row,row,row,row,row,row]}}
