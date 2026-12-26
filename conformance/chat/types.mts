// Run tsc --strict --noEmit --module nodenext conformance/chat/types.mts
import type {ChatPresentation,ChatSummary,ChatTemporary,NativePage,PageBody} from '../../sdk/typescript/index.d.ts'

const body:PageBody={title:'@l10n:title',layout:[{type:'text',text:'@l10n:title'}]}
const entry=[{mode:'entry'}] as const
const result={
  mode:'summary',connector:'local',operation:'list',layout:'table',fields:['items.title']
} as const satisfies ChatSummary
const temporary={
  mode:'temporary',connector:'places',operation:'search',layout:'map',fields:['items.name']
} as const satisfies ChatTemporary
const action={...result,action:'inspect'}
const localized={...body,presentationVersion:3} as const
const legacy:NativePage={...body}
const bilingual:NativePage={...body,presentationVersion:2,translations:{Rows:'记录'}}
const view:NativePage<'view'>={...localized,chat:[action,temporary] as const}
const page:NativePage={...body,presentationVersion:4,chat:entry}
const widget:NativePage<'widget'>={...localized,target:'panel',chat:entry}
const summary:NativePage<'widget'>={...localized,chat:[result,temporary] as const}
const limit:ChatPresentation=[{...result,fields:['a','b','c','d','e','f','g','h','i','j','k','l'] as const}]

const literal:NativePage<'view'>={
  title:'Rows',layout:[{type:'text',text:'Rows'}],presentationVersion:4,
  chat:[{mode:'summary',connector:'local',operation:'list',layout:'table',fields:['items.title']}]
}

// @ts-expect-error The unversioned page cannot carry a chat declaration.
const unversioned:NativePage={...body,chat:entry}
// @ts-expect-error Chat requires a localized presentation.
const v2:NativePage={...body,presentationVersion:2,chat:[result] as const}
// @ts-expect-error A Widget entry requires a target View.
const missing:NativePage<'widget'>={...localized,chat:entry}
// @ts-expect-error A previously constructed View action cannot be reused by a Widget.
const borrowed:NativePage<'widget'>={...localized,target:'panel',chat:[action] as const}
// @ts-expect-error Maps are temporary.
const retainedMap:ChatPresentation=[{...temporary,mode:'summary'}] as const
// @ts-expect-error Temporary results cannot trigger actions.
const automatic:ChatPresentation=[{...temporary,action:'inspect'}] as const
// @ts-expect-error Entries are standalone.
const mixed:ChatPresentation=[{mode:'entry'},result] as const
// @ts-expect-error Entries do not select data.
const sourced:ChatPresentation=[{...result,mode:'entry'}] as const
// @ts-expect-error Chat declarations cannot specify action inputs.
const unsafe:ChatPresentation=[{...action,input:{confirm:true}}] as const
// @ts-expect-error Omit the array for pages without a declaration.
const empty:ChatPresentation=[] as const
// @ts-expect-error A page accepts at most eight sources.
const over:ChatPresentation=[result,result,result,result,result,result,result,result,result] as const
// @ts-expect-error A result needs at least one field.
const none:ChatPresentation=[{...result,fields:[]}] as const
// @ts-expect-error At most twelve fields may be selected.
const tooMany:ChatPresentation=[{...result,fields:['a','b','c','d','e','f','g','h','i','j','k','l','m']}] as const
// @ts-expect-error An absent field cannot be represented as a null.
const nullable:ChatPresentation=[{...result,fields:['items.title',null]}] as const
