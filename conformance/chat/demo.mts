// Trusted, offline authoring example. Only the six JSON files enter the package.
import type {ComponentDictionary,Dataset,Manifest,NativePage,NewWidgetPage,Operation,Shape} from '../../sdk/typescript/index.d.ts'

const manifest:Manifest={
  schemaVersion:1,id:'demo-chat',version:'1.0.0',minAidesVersion:'0.8.6',name:'Reading list',
  connectors:[{id:'local',name:'Books',entry:'connectors/local.json'}],
  views:[{id:'books',name:'Books',entry:'views/books.json',requires:['connector:local']}],
  widgets:[{id:'shortcut',name:'Open books',entry:'widgets/shortcut.json',requires:['view:books']}]
}
const book:Shape={
  type:'object',properties:{id:{type:'string'},title:{type:'string'},pages:{type:'integer',minimum:1}},
  required:['id','title','pages']
}
const dataset:Dataset={id:'library',version:1,collections:[{id:'books',schema:book}]}
const operations:Operation[]=[
  {
    id:'list',name:'List books',effects:['read'],availability:['agent','view'],
    input:{type:'object',properties:{limit:{type:'integer',minimum:1,maximum:10}},required:['limit'],additionalProperties:false},
    output:{type:'object',properties:{items:{type:'array',items:book,maxItems:10}},required:['items']},
    execution:{adapter:'storage',action:'list',slot:'library',collection:'books'}
  },
  {
    id:'statistics',name:'Count books',effects:['read'],availability:['agent'],
    input:{type:'object',properties:{},additionalProperties:false},
    output:{type:'object',properties:{count:{type:'integer'}},required:['count']},
    execution:{adapter:'storage',action:'summary',field:'pages',slot:'library',collection:'books'}
  }
]

const books:NativePage<'view'>={
  presentationVersion:4,title:'@l10n:view.books.name',emptyState:'@l10n:empty',errorState:'@l10n:error',
  actions:[{id:'show',operation:'list',input:{limit:10},name:'@l10n:show'}],
  layout:[
    {type:'button',action:'show',title:'@l10n:show'},
    {type:'result',action:'show',itemsKey:'items',fields:['title','pages'],
      columns:{title:{label:'@l10n:title'},pages:{label:'@l10n:pages'}}}
  ],
  chat:[
    {mode:'summary',connector:'local',operation:'list',layout:'table',fields:['items.title','items.pages'],action:'show'},
    {mode:'temporary',connector:'local',operation:'statistics',layout:'text',fields:['count']}
  ]
}

const shortcut:NewWidgetPage={
  presentationVersion:4,title:'@l10n:widget.shortcut.name',target:'books',size:'medium',
  widgetPresentation:{
    version:1,
    variants:{small:{maxRows:1},medium:{maxRows:3},large:{maxRows:6}},
    sample:{rows:[{title:'@l10n:component.name',value:'@l10n:widget.shortcut.name'}]}
  },
  layout:[{type:'text',text:'@l10n:widget.shortcut.name'}],
  chat:[{mode:'entry'}]
}
const en={
  'component.name':'Reading list','view.books.name':'Books','widget.shortcut.name':'Open books',
  title:'Title',pages:'Pages',show:'Show up to ten books',empty:'No books yet.',error:'Books are unavailable.'
} satisfies ComponentDictionary
const zh={
  'component.name':'阅读清单','view.books.name':'图书','widget.shortcut.name':'打开图书',
  title:'书名',pages:'页数',show:'查看图书（最多十本）',empty:'暂无图书。',error:'无法查看图书。'
} satisfies Record<keyof typeof en,string>

export const demo={
  'component.json':manifest,'connectors/local.json':{datasets:[dataset],operations},
  'views/books.json':books,'widgets/shortcut.json':shortcut,
  'locales/en.json':en,'locales/zh-Hans.json':zh
}
