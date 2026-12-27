// Offline publication preflight. Reopen the actual ZIP without extracting,
// executing package code, contacting a provider or starting the desktop.
import {archive,fail,folder,pack,sha256,unzip} from './lib/archive.mts'
import {controlRefs} from './lib/controls.mts'
import {json} from './lib/fields.mts'
import {requirements} from './lib/isolated.mts'
import {widgetSizes} from './lib/presentation.mts'
import {validate} from './lib/validator.mts'

function check(source:string,path:string,...languages:string[]) {
  if(!source||!path) fail('command','arguments','Use check-widgets.mts <directory> <zip> [required-sample-language ...].')
  const zip=archive(path),files=unzip(zip)
  if(!pack(folder(source)).equals(zip))
    fail('digest',path,'Rebuild the archive from the current component directory.')
  const {manifest,connectors,chatPages,widgetPages}=validate(files,'publish')
  const marker=requirements(connectors,controlRefs(manifest,files),chatPages,widgetPages).widgetPresentation
  if(widgetPages.length!==(manifest.widgets??[]).length || marker!==(widgetPages.length?1:undefined))
    fail('version','widgetPresentation','Every declared Widget requires Widget presentation 1.')
  const tags=Intl.getCanonicalLocales(['en',...languages])
  const dictionaries=widgetPages.length?tags.map(tag=>{
    const file='locales/'+tag+'.json'
    return {file,messages:json(files,file,file)}
  }):[]
  const widgets=widgetPages.map(entry=>{
    const {size,widgetPresentation:{variants,sample}}=json(files,entry,entry)
    for(const row of sample.rows) for(const value of Object.values<string>(row)) {
      const key=value.slice('@l10n:'.length)
      for(const {file,messages} of dictionaries) if(!Object.hasOwn(messages,key))
        fail('localization',file+'#/'+key,'Translate the required sample message for '+entry+'.')
    }
    return {entry,size,sampleRows:Object.fromEntries(widgetSizes.map(name=>
      [name,Math.min(variants[name].maxRows,sample.rows.length)]))}
  })
  return {id:manifest.id,version:manifest.version,sha256:sha256(zip),widgetPresentation:marker,
    sampleLanguages:widgetPages.length?tags:[],widgets}
}

try {
  const [source,path,...languages]=process.argv.slice(2)
  console.log(JSON.stringify(check(source,path,...languages)))
} catch(error:any) {
  console.error(JSON.stringify({code:error.code??'error',field:error.field,message:error.message}))
  process.exitCode=1
}
