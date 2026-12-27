import {chatFieldShape} from './chat.mts'
import {githubInspection,githubLabels} from './github.mts'
import {applePanelLabels} from '../../sdk/testing/apple-labels.mts'
import {fail,type Files} from './archive.mts'
import {json,object,str,type Obj} from './fields.mts'

const marker='@l10n:'
const keyPattern=/^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*$/
const parameter=/\{([A-Za-z][A-Za-z0-9_]*)\}/g
function requireText(ok:unknown,where:string,message:string):asserts ok {
  if (!ok) fail('localization',where,message)
}
function key(value:string,at:string) {
  requireText(value.length<=128 && keyPattern.test(value),at,'Use a stable ASCII message key.')
}
function signature(names:string[]) { return [...new Set(names)].sort().join(',') }
function parameters(value:unknown,at:string) {
  function template(s:unknown) {
    str(s,at)
    requireText(Buffer.byteLength(s)<=8192 && !/[{}\0]/.test(s.replace(parameter,'')),at,'Use {name} parameters and bounded nonempty text.')
    return signature([...s.matchAll(parameter)].map(m=>m[1]))
  }
  if(typeof value==='string') return template(value)
  object(value,at)
  const other=template(value.other)
  requireText(other.split(',').includes('count'),at,'Plural forms require {count}.')
  for(const [form,text] of Object.entries(value))
    requireText(['zero','one','two','few','many','other'].includes(form) && template(text)===other,at,'Use matching cardinal plural parameters.')
  return other
}

function reference(value:string,at:string,uses:Map<string,string>,args='') {
  const id=value.slice(marker.length)
  key(id,at)
  requireText(!uses.has(id)||uses.get(id)===args,at,'Incompatible uses of '+id)
  uses.set(id,args)
}

// Only presentation slots opt in. A token in an operation, ID, path or option value is invalid.
function collect(page:Obj,path:string,uses:Map<string,string>,samples:Set<string>) {
  function walk(value:any,at:string,role='',args='') {
    if(typeof value==='string' && value.startsWith(marker)) {
      requireText(role==='message',at,'Message references are only allowed in display fields.')
      reference(value,at,uses,args)
    } else if(Array.isArray(value)) {
      value.forEach((v,i)=>walk(v,at+'/'+i,role))
    } else if(value && typeof value==='object') {
      let params=''
      if(role==='control') {
        if('optionLabels'in value) requireText(['picker','multiselect','segmented'].includes(value.type) && Array.isArray(value.options) &&
          Array.isArray(value.optionLabels) && value.options.length===value.optionLabels.length &&
          value.optionLabels.every((s:any)=>typeof s==='string'&&s.trim()),at,'Supply one label per picker value.')
        if('arguments'in value) {
          object(value.arguments,at)
          const names=Object.keys(value.arguments)
          requireText(value.type==='text' && !value.fields && typeof value.text==='string' && value.text.startsWith(marker)
            && names.length>0 && names.length<=16 && names.every(n=>/^[A-Za-z][A-Za-z0-9_]*$/.test(n) &&
              typeof value.arguments[n]==='string' && /^\$(state|row)\.[A-Za-z0-9_-]+$/.test(value.arguments[n])),
            at,'Bind named text arguments to $state.field or $row.field.')
          params=signature(names)
        }
      }
      for(const [k,v] of Object.entries(value)) {
        let next='',args=''
        if(role==='page') {
          if(['title','emptyState','errorState','accessibility'].includes(k)) next='message'
          // Chat has no display strings. Use the page and column messages
          // already collected here. Keep source IDs and field paths literal.
          if(k==='chat') next='identifier'
          if(k==='widgetPresentation') next='widget'
          if(k==='layout') next='control'
          if(['actions','dataSources'].includes(k)) next='operation'
          if(k==='configuration') next='schema'
        } else if(role==='widget' && k==='sample') next='sample'
        else if(role==='sample' && k==='rows') next='row'
        else if(role==='row') {
          requireText(typeof v==='string' && v.startsWith(marker),at+'/'+k,'Use an @l10n: key for sample text.')
          samples.add(v.slice(marker.length))
          next='message'
        } else if(role==='operation' && k==='name') next='message'
        else if(role==='schema') {
          if(['title','description'].includes(k)) next='message'
          if(k==='properties') next='properties'
          if(k==='items') next='schema'
        } else if(role==='properties') next='schema'
        else if(role==='control') {
          if(['title','accessibility'].includes(k)) next='message'
          if(k==='text' && !['code','diff','icon','image'].includes(value.type)) {next='message';args=params}
          if(k==='optionLabels') next='labels'
          if(k==='children') next='control'
          if(k==='columns') next='columns'
        } else if(role==='columns') next='column'
        else if(role==='column') {
          if(k==='label') next='message'
          if(k==='unit') {next='message';args='count'}
          requireText(k!=='unitOne',at,'Use a plural template in unit.')
        }
        if(next==='labels') (v as string[]).forEach((s,i)=>walk(s,at+'/'+k+'/'+i,'message'))
        else {
          if(next==='message') str(v,at+'/'+k)
          walk(v,at+'/'+k,next,args)
        }
      }
    }
  }
  walk(page,path,'page')
}

// The native renderer translates only known display values. Never
// promote arbitrary service text, filenames or status strings to locale keys.
function panelReferences(entry:Obj):string[] {
  const required=entry.requires?.filter((r:string)=>r.startsWith('connector:'))
  return required?.length?required:entry.optionalRequires??[]
}
function panelLinks(entries:Obj[],pages:Set<string>) {
  const links=new Set<string>()
  for(const entry of entries) {
    if(!pages.has(entry.entry)) continue
    for(const ref of panelReferences(entry)) links.add(ref)
  }
  return links
}

// Mirror the native Cloudflare binding. Only account status and the
// service summary use these labels. Remote row values stay literal.
const cloudflareActions=new Map<string,string>([
  ...['zones','zone','settings','certificates','dns','traffic','security','workerstats','workers',
    'versions','deployments','pages','pagedeployments','buckets','usage'].map(id=>[id,'read'] as const),
  ['dnscreate','create'],['dnsupdate','update'],['purge','update'],['dnsdelete','delete']
])
function cloudflareStatuses(c:Obj,operation:string,connection:unknown,e:Obj) {
  if(c.id!=='cloudflare'||c.connections?.length!==1||c.connections[0].id!=='cloudflare'||
    c.connections[0].origin!=='https://api.cloudflare.com'||connection!=='cloudflare'||e.version!==1) return []
  if(operation==='status'&&e.capability==='account'&&e.action==='status')
    return ['connected','expired','unavailable']
  if(e.capability==='service'&&e.profile?.id==='cloudflare'&&cloudflareActions.get(operation)===e.action)
    return ['ok','empty','partial','restricted','unavailable','rateLimited','accepted','verified','observed']
  return []
}

function cloudflareSources(entries:Obj[],localized:Map<string,Obj>) {
  const operations=new Set<string>()
  for(const entry of entries) {
    const page=localized.get(entry.entry)
    if(!page||!panelReferences(entry).includes('connector:cloudflare')) continue
    const {actions,dataSources}=page
    function visit(node:Obj) {
      for(const child of node.children??[]) visit(child)
      if(!node.fields?.includes('status')) return
      const ref=node.type==='result' && node.itemsKey==='summary'
        ? actions?.find((a:Obj)=>a.id===node.action)
        : ['text','badge','tag'].includes(node.type)
          ? dataSources?.find((s:Obj)=>s.id===node.source) : undefined
      if(ref) operations.add(ref.operation)
    }
    page.layout.forEach(visit)
  }
  return operations
}

function nativeViewLabels(manifest:Obj,localized:Map<string,Obj>,connectors:Obj[]) {
  const pages=new Set(localized.keys())
  const links=panelLinks(manifest.views??[],pages)
  const widgets=panelLinks(manifest.widgets??[],pages)
  const labels=new Set<string>()
  // Resolve the declared Agent operation independently from the View binding.
  // Detached temporary cards can use a separate connector. Only fixed schema
  // strings may select an option label, never a service response.
  for(const page of localized.values()) for(const card of page.chat??[]) {
    if(card.mode==='entry'||card.layout==='map') continue
    const source=connectors.find(c=>c.id===card.connector)
    const op=source?.operations?.find((o:Obj)=>o.id===card.operation)
    if(!op) continue
    labels.add('op.'+op.id)
    for(const path of card.fields) {
      const leaf=path.split('.').at(-1)
      labels.add('field.'+leaf)
      for(const value of chatFieldShape(op,path)?.enum??[])
        if(typeof value==='string'&&value.length+leaf.length+4<=128&&/^[A-Za-z0-9_-]+$/.test(value))
          labels.add('ui.'+leaf+'.'+value)
    }
  }
  for(const c of connectors) {
    const view=links.has('connector:'+c.id), widget=widgets.has('connector:'+c.id)
    if(!view&&!widget) continue
    const cfViews=c.id==='cloudflare'&&view?cloudflareSources(manifest.views,localized):undefined
    const cfWidgets=c.id==='cloudflare'&&widget?cloudflareSources(manifest.widgets,localized):undefined
    for(const {id:operation,connection,execution:e,availability,effects} of c.operations??[]) {
      const id=e.profile?.id
      if(e.adapter!=='host') continue
      // Mirror ComponentMessages.isBotWidgetStatus. Only these local status
      // values are translatable, never incoming messages or delivery details.
      if(widget && manifest.id==='bot-channels' && (id==='discord'||id==='telegram') &&
          c.id===id && connection===id && operation==='status' && e.version===1 &&
          e.capability==='service' && e.action==='read' && availability.length===1 && availability[0]==='widget' &&
          effects.length===2 && effects.includes('read') && effects.includes('outbound')) {
        for(const status of ['ready','connecting','offline','paused','conflict']) labels.add('ui.status.'+status)
      }
      if(e.capability==='apple' && widget && availability.includes('widget'))
        for(const key of applePanelLabels(id,'widget')) labels.add(key)
      const visible=(widget&&availability.includes('widget')) || (view&&availability.includes('view'))
      if((cfViews?.has(operation)&&availability.includes('view')) ||
          (cfWidgets?.has(operation)&&availability.includes('widget')))
        for(const status of cloudflareStatuses(c,operation,connection,e)) labels.add('ui.status.'+status)
      if(e.capability==='service' && id==='webdav' && visible) {
        for(const status of ['ok','empty','partial','restricted','rateLimited','unavailable','verified','pending','unknown','offline','unsupported'])
          labels.add('ui.status.'+status)
        for(const kind of ['file','folder','error']) labels.add('ui.kind.'+kind)
        continue
      }
      if(!view || !availability.includes('view')) continue
      if(e.capability==='apple')
        for(const key of applePanelLabels(id,'view')) labels.add(key)
      if(e.capability==='apple' && ['apple.pages','apple.numbers','apple.keynote'].includes(id)) {
        if(operation==='templates') {
          for(const suffix of ['default','clear','next']) labels.add('ui.template_'+suffix)
        } else if(id==='apple.numbers') {
          if(['inspect','cells','formula','format','sort'].includes(operation))
            for(const kind of ['text','number','boolean','date','empty']) labels.add('ui.kind.'+kind)
        } else if(operation==='open') labels.add('ui.status.opened')
        else if(['present','next','previous','stop'].includes(operation)) {
          labels.add('ui.status.playing')
          labels.add('ui.status.stopped')
        } else if(operation!=='inspect') {
          labels.add('ui.status.verified')
          for(const state of ['local','cloudOnly','downloading','pendingUpload','synced','conflict','error','unknown'])
            labels.add('ui.state.'+state)
        }
        continue
      }
      if(e.capability!=='service'||!['googledrive','onedrive','dropbox'].includes(id)) continue
      for(const status of ['ok','empty','partial','restricted','rateLimited','unavailable','verified','pending','unknown'])
        labels.add('ui.status.'+status)
      for(const kind of ['external','managed','staged','directory']) labels.add('ui.kind.'+kind)
      for(const value of ['true','false']) labels.add('ui.downloadable.'+value)
      labels.add('ui.type.file')
      labels.add('ui.type.folder')
      if(id!=='googledrive') labels.add('ui.type.version')
    }
  }
  return labels
}

export function localization(files:Files,manifest:Obj,pages:string[],allow:Set<string>,connectors:Obj[]) {
  const uses=new Map<string,string>(), locales=new Map<string,Obj>()
  const modern=pages.map(path=>({path,page:json(files,path,path)})).filter(({page})=>page.presentationVersion>=3)
  const samples=new Set<string>()
  for(const {page,path} of modern) collect(page,path,uses,samples)
  for(const path of files.keys()) if(path.startsWith('locales/')) {
    const raw=path.match(/^locales\/([A-Za-z0-9-]+)\.json$/)?.[1]
    let tag:string|undefined
    if(raw) try { tag=Intl.getCanonicalLocales(raw)[0] } catch {}
    requireText(tag && tag.length<=220 && raw===tag && !locales.has(tag),path,'Supply one canonical BCP 47 file per language.')
    locales.set(tag,json(files,path,path))
    allow.add(path)
  }
  if(!modern.length) {
    requireText(!locales.size,'locales','Declare a presentationVersion 3 or 4 view or widget.')
    return
  }
  // The host renders these two slots in each connector's configuration
  // form. Defaults, enum members and operation schemas are data, not copy.
  for(const connector of connectors) {
    const properties=connector.configuration?.properties??{}
    for(const [name,field] of Object.entries<Obj>(properties)) {
      const at='connector:'+connector.id+'/configuration/properties/'+name
      for(const key of ['title','description']) {
        const value=field[key]
        if(typeof value==='string' && value.startsWith(marker)) reference(value,at+'/'+key,uses)
      }
    }
  }
  const en=locales.get('en')
  requireText(en,'locales/en.json','Every v3 or v4 UI needs the English source dictionary.')
  const optional=['component.name','component.description','ui.previous_week','ui.next_week','ui.today','ui.start_date','ui.new_event','ui.move_event','ui.event_title','ui.all_day_date','ui.cancel','ui.create_event','ui.filter','ui.no_results','ui.no_visible_entries','ui.copy','ui.bool.true','ui.bool.false']
  // Valid map pages are single-control Views linked to apple.maps. The
  // host owns location consent, opening Maps and the approval wording.
  if(modern.some(({page})=>page.layout?.length===1 && page.layout[0]?.type==='map')) {
    for(const suffix of ['search','geocode','query','from','to','walking','driving','route',
                         'latitude','longitude','select','center','choose','clear'])
      optional.push('ui.maps.'+suffix)
  }
  if(modern.some(({page})=>githubInspection(page)))
    for(const k of githubLabels) reference(marker+k,k,uses)
  for(const label of nativeViewLabels(manifest,new Map(modern.map(({path,page})=>[path,page])),connectors)) optional.push(label)
  for(const group of ['views','widgets','connectors','skills']) for(const entry of manifest[group]??[])
    for(const field of ['name','description']) optional.push(group.slice(0,-1)+'.'+entry.id+'.'+field)
  // The native resource editor looks up hints by connector entry ID even
  // before a page is bound. A resource ID or a file name cannot supply one.
  for(const entry of manifest.connectors??[]) optional.push('connector.'+entry.id+'.resourceHint')
  for(const k of optional) if(Object.hasOwn(en,k)) {
    requireText(!uses.has(k)||uses.get(k)==='',k,'Native labels cannot take arguments.')
    uses.set(k,'')
  }
  const keys=Object.keys(en).sort(), expected=new Map<string,string>()
  for(const [k,args] of uses) requireText(Object.hasOwn(en,k) && parameters(en[k],k)===args,k,'Missing English source or mismatched arguments.')
  for(const k of keys) { key(k,k);expected.set(k,parameters(en[k],k)) }
  const coverage=Object.create(null)
  for(const [tag,dict] of locales) {
    for(const [k,v] of Object.entries(dict)) {
      if(samples.has(k))
        requireText(typeof v==='string' && v.isWellFormed() && Buffer.byteLength(v)<=256 &&
          !/[\x00-\x1f\x7f{}<>]|:\/\/|^(?:@l10n:|\$(?:state|row|data|result)\.)/.test(v),
          tag+'/'+k,'Use plain static Widget sample text within 256 UTF-8 bytes.')
      requireText(expected.has(k) && parameters(v,tag+'/'+k)===expected.get(k),tag+'/'+k,'Unknown key or mismatched parameters.')
    }
    const missing=keys.filter(k=>!Object.hasOwn(dict,k))
    coverage[tag]={translated:keys.length-missing.length,total:keys.length,missing}
  }
  return {keys,unused:keys.filter(k=>!uses.has(k)),coverage}
}
