import {driveProfile,driveConnectorIssue} from '../../sdk/testing/drive.mts'
import {checkOAuthConnector} from './oauth.mts'
import {localization} from './localization.mts'
import {checkPath,fail,type Files} from './archive.mts'
import {entries, str, strings, fields, object, kinds, prefix, idPattern, json, semver, text, supportsHostPatch, supportsAppleVersion as supportsVersion081, type Obj} from './fields.mts'
import {connector, page} from './entries.mts'
import {schema} from './shapes.mts'
export {kinds,prefix,idPattern} from './fields.mts'
function skill(source:string, path:string) {
  const match = source.replace(/\r\n/g,'\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]+)$/)
  if (Buffer.byteLength(source)>32768 || !match || !match[2].trim() || !/^name:[ \t]*\S.*$/m.test(match[1]) || !/^description:[ \t]*\S.*$/m.test(match[1]))
    fail('skill',path,'Supply YAML name, description and Markdown instructions.')
}

// Select once, from the declaration. Never retry an entry or a script
// under the other spelling after a read failure.
function connectorDirectory(m:Obj,files:Files) {
  const first=m.connectors?.[0]?.entry
  const directory=typeof first==='string' && first.startsWith('connector/') ? 'connector' : 'connectors'
  const other=directory==='connector'?'connectors':'connector'
  for(const path of files.keys()) if(path.startsWith(other+'/'))
    fail('path','component.json#/connectors',m.id+': '+path+' conflicts with '+directory+'/.')
  if(m.connectors?.length && directory==='connectors' && !supportsHostPatch(m.minAidesVersion,6))
    fail('version','component.json#/minAidesVersion',m.id+': connectors/ requires minAidesVersion 0.8.6 or later.')
  return directory
}

export function validate(files:Files,mode:'read'|'publish'='read') {
  // Generated and in-memory candidates must obey the same path constraints
  // as source trees and archives before being added to either.
  const names=new Set<string>()
  for(const [name,data] of files) checkPath(name,names,data.length)
  const root = 'component.json#'
  const m = json(files,'component.json','component.json')
  fields(m,'$schema schemaVersion version minAidesVersion id name description icon keywords license homepage configuration '+kinds.join(' '),root)
  if (m.schemaVersion !== 1) fail('schemaVersion',root+'/schemaVersion','Use Component Schema v1.')
  if (typeof m.id !== 'string' || !idPattern.test(m.id)) fail('id',root+'/id','Choose a lowercase ID of up to 64 characters.')
  for (const k of ['version','minAidesVersion']) if (typeof m[k] !== 'string' || !semver.test(m[k]) || m[k].includes('_'))
    fail('version',root+'/'+k,'Use a semantic version, for example 1.0.0.')
  str(m.name,root+'/name')
  for (const k of ['$schema','description','icon','license','homepage']) if (k in m) str(m[k],root+'/'+k)
  if ('keywords' in m) strings(m.keywords,root+'/keywords')
  if ('configuration' in m) schema(m.configuration,root+'/configuration')

  const allow = new Set(['component.json']), refs = new Set<string>()
  const connectors:Obj[] = [], pages:string[] = [], chatPages:string[] = [], widgetPages:string[] = []
  for (const kind of kinds)
    for (const entry of entries(m[kind],root+'/'+kind)) refs.add(kind.slice(0,-1)+':'+entry.id)
  if (!refs.size) fail('empty',root,'Register at least one entry.')
  const directory = connectorDirectory(m,files)
  if(mode==='publish' && directory==='connector')
    fail('migration',root+'/connectors',m.id+': move connector/ to connectors/, update every entry and execution.script, and set minAidesVersion to at least 0.8.6 before adding or publishing.')
  for (const kind of kinds) for (const [i,e] of (m[kind]??[]).entries()) {
    const at = root+'/'+kind+'/'+i
    fields(e,'id name entry description icon aliases examples requires optionalRequires',at)
    if (kind !== 'skills' || 'name' in e) str(e.name,at+'/name')
    for (const k of ['description','icon']) if (k in e) str(e[k],at+'/'+k)
    for (const k of ['aliases','examples','requires','optionalRequires']) if (k in e) {
      for (const ref of strings(e[k],at+'/'+k))
        if ((k==='requires'||k==='optionalRequires')&&!refs.has(ref)) fail('dependency',at+'/'+k,'Declare a dependency in the same installation.')
    }
    const path = e.entry, field = at+'/entry'
    const base = kind==='connectors' ? directory : prefix[kind]
    if (typeof path!=='string' || !path.startsWith(base+'/') || path.includes('..') ||
        (kind==='skills'?path!=='skills/'+e.id+'/SKILL.md':!path.endsWith('.json'))) fail('path',field,m.id+': use a relative entry under '+base+'/ instead of '+JSON.stringify(path)+'.')
    if (allow.has(path)) fail('duplicate',field,m.id+': duplicate entry '+path+'.')
    allow.add(path)
    if (kind==='skills') {
      skill(text(files,path,field),path)
      for (const name of files.keys()) if (name.startsWith('skills/'+e.id+'/references/') && name.endsWith('.md')) allow.add(name)
    } else {
      const data = json(files,path,field)
      if (kind==='connectors') {
        fields(data,'configuration connections resources datasets operations events automations notices',path+'#')
        for (const k of ['connections','resources','datasets','operations','events','automations','notices']) entries(data[k],path+'#/'+k)
        for (const [index,op] of (data.operations??[]).entries()) {
          const f = path+'#/operations/'+index
          fields(op,'id name description aliases keywords examples input output resources connection effects availability execution verification limits',f)
          str(op.name,f+'/name')
          for (const k of ['input','output','execution']) object(op[k],f+'/'+k)
          strings(op.effects,f+'/effects',['read','create','update','delete','execute','outbound'])
          strings(op.availability,f+'/availability',['agent','view','widget','automation','script'])
          if (!['http','files','storage','javascript','cli','mcp','browser','host'].includes(op.execution.adapter))
            fail('adapter',f+'/execution/adapter','Choose a supported execution adapter.')
          if (op.execution.adapter==='javascript') {
            const script = op.execution.script
            if (typeof script!=='string' || !script.startsWith(directory+'/scripts/') || !script.endsWith('.js'))
              fail('path',f+'/execution/script',m.id+': reference a .js file under '+directory+'/scripts/ instead of '+JSON.stringify(script)+'.')
            str(text(files,script,f+'/execution/script'),script)
            allow.add(script)
          }
        }
        connector(data,path+"#",m.minAidesVersion)
        checkOAuthConnector(data,e.id,path+"#")
        if (driveProfile(e.id) && !supportsVersion081(m.minAidesVersion))
          fail('version',root+'/minAidesVersion','Require minAidesVersion 0.8.1 for Google Drive.')
        const driveIssue=driveConnectorIssue(data,e.id)
        if (driveIssue) fail('drive',path+'#/'+driveIssue,
          e.id==='googlecalendar' ? 'Use a dedicated Google Calendar View, Widget or background refresh route.' :
          e.id==='searchconsoleagent' ? 'Use a separate Search Console host connector for Agent reads only.' :
          e.id==='searchconsole' || e.id==='blogger' ? 'Match the Google service entry, connection and host profile for View or Widget use.' :
          'Use separate Google Drive View and Agent connectors with the matching dedicated host declarations.')
        connectors.push({id:e.id,...data})
      } else {
        fields(data,'presentationVersion translations title layout dataSources state actions navigation configuration emptyState errorState accessibility size refresh target chat widgetPresentation',path+'#')
        str(data.title,path+'#/title')
        if (!Array.isArray(data.layout)||!data.layout.length) fail('layout',path+'#/layout','Supply an array of native controls.')
        page(data,path+"#",files,m.minAidesVersion,e,kind.slice(0,-1),connectors,m)
        pages.push(path)
        if(data.chat) chatPages.push(path)
        if(data.widgetPresentation) widgetPages.push(path)
        else if(kind==='widgets' && mode==='publish')
          fail('migration',path+'#/widgetPresentation',m.id+': declare size, localized Widget variants and a static sample before adding or publishing.')
      }
    }
  }
  const locales = localization(files,m,pages,allow,connectors)
  for (const path of files.keys()) if (!allow.has(path) && !/^licenses\/[\w.-]+\.txt$/.test(path) && !/^assets\/[\w.-]+\.png$/.test(path))
    fail('undeclared',path,'Remove this file or declare it as an entry.')
  return {manifest:m,connectors,pages,locales,chatPages,widgetPages}
}
