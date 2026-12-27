import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { about } from '../lib/project-publication.mts'
import { checkPublication } from '../lib/publication-command.mts'
import { workflowTemplates } from '../lib/project-workflows.mts'
import { create } from '../lib/create.mts'

const cli=join(import.meta.dirname,'../index.mts')
const summary='Edit a short paragraph without losing the original meaning.'
const notes='## 1.0.0\n\n### Added\n\n- Edit paragraphs while keeping names intact.\n'
const repo='demo/comp-prose'
function run(cwd:string,...args:string[]) {
  const result=spawnSync(process.execPath,[cli,...args,'--json'],{cwd,encoding:'utf8'})
  const output=JSON.parse(result.status===0?result.stdout:result.stderr)
  assert.equal(result.status,output.ok?0:1)
  return output
}

function setup(t:TestContext) {
  const temp=mkdtempSync(join(tmpdir(),'aides-publication-'))
  t.after(()=>rmSync(temp,{recursive:true,force:true}))
  const project=join(temp,'project')
  const template=join(temp,'template')
  mkdirSync(join(template,'.github/workflows'),{recursive:true})
  for(const path of ['.gitignore','AGENTS.md','CONTRIBUTING.md','LICENSE','.github/dependabot.yml','README.fr.md'])
    writeFileSync(join(template,path),'Template')
  writeFileSync(join(template,'CHANGELOG.md'),'## 9.0.0\nOld project.')
  const pin='1'.repeat(40)
  const {check,release:tag}=workflowTemplates(pin)
  writeFileSync(join(template,'.github/workflows/check.yml'),check)
  writeFileSync(join(template,'.github/workflows/release.yml'),tag)
  const args=[project,'prose','--description',summary,'--template',template]
  const put=(file:string,text:string)=>writeFileSync(join(project,file),text)
  return {temp,project,template,pin,args,put}
}

test('Create starts fresh, verifies pins, never replaces files and keeps publication text out of runtime archives', t=>{
  const {temp,project,template,pin,args,put}=setup(t)
  assert.equal(run(temp,'create',...args).workflow,pin)
  assert.equal(run(temp,'create',...args).code,'exists')
  assert.equal(readFileSync(join(project,'CHANGELOG.md'),'utf8'),'# Changelog\n\n## Unreleased\n')
  assert(!existsSync(join(project,'README.fr.md')))
  assert.doesNotMatch(readFileSync(join(project,'README.md'),'utf8'),/#check-every-widget/)
  assert.equal(run(project,'inspect').manifest.description,summary)
  assert.equal(run(project,'publication','check').ok,true)
  const zip=run(project,'package')
  put('CHANGELOG.md',notes)
  assert.equal(run(project,'package').sha256,zip.sha256)
  assert.equal(run(project,'verify','dist/'+zip.filename,'dist/'+zip.filename+'.sha256').sha256,zip.sha256)
  const env={...process.env}
  delete env.NODE_TEST_CONTEXT
  const suite=spawnSync(process.execPath,['--test','test/component.test.mjs'],{cwd:project,encoding:'utf8',env})
  assert.equal(suite.status,0,suite.stderr+suite.stdout)
  const unused=join(temp,'unused')
  const next=[unused,...args.slice(1)]
  assert.throws(()=>create(next.with(3,' ')),{code:'description'})
  assert.throws(()=>create(next.with(3,'An unsafe\ndescription')),{code:'description'})
  writeFileSync(join(template,'.github/workflows/check.yml'),'    uses: Aides-Project/components/.github/workflows/check.yml@main')
  assert.throws(()=>create(next),{code:'pin'})
  rmSync(join(template,'LICENSE'))
  symlinkSync(join(template,'AGENTS.md'),join(template,'LICENSE'))
  assert.throws(()=>create(next),{code:'path'})
  assert(!existsSync(unused))
})

test('Generated projects check every Widget with the selected CLI and preserve the reviewed callers', t=>{
  const {temp,project,template,pin,args,put}=setup(t)
  writeFileSync(join(template,'CONTRIBUTING.md'),'## Check every Widget\n')
  assert.equal(run(temp,'create',...args).workflow,pin)
  assert.match(readFileSync(join(project,'README.md'),'utf8'),/CONTRIBUTING.md#check-every-widget/)
  const execute=(command=cli)=>{
    const env:NodeJS.ProcessEnv={...process.env,AIDES_COMPONENT_CLI:command}
    delete env.NODE_TEST_CONTEXT
    return spawnSync(process.execPath,['--test','test/widgets.test.mjs'],{cwd:project,encoding:'utf8',env})
  }
  assert.equal(run(project,'inspect').widgetPages,undefined)
  assert.equal(run(project,'add','component','view','overview').ok,true)
  for(const id of ['summary','detail'])
    assert.equal(run(project,'add','component','widget',id).ok,true)
  const result=execute()
  assert.equal(result.status,0,result.stderr+result.stdout)
  assert.match(result.stdout,/Every Widget/)
  put('CHANGELOG.md',notes)
  assert.equal(run(project,'publication','check','--version','1.0.0').ok,true)
  const old=join(temp,'legacy.mjs')
  writeFileSync(old,'console.log(JSON.stringify({ok:true}))')
  assert.equal(execute(old).status,1)
  const path='component/widgets/detail.json'
  const page=JSON.parse(readFileSync(join(project,path),'utf8'))
  delete page.widgetPresentation
  put(path,JSON.stringify(page))
  assert.equal(execute().status,1)
  assert.equal(run(project,'publication','check','--version','1.0.0').code,'migration')
  assert.equal(readFileSync(join(project,'.github/workflows/check.yml'),'utf8'),workflowTemplates(pin).check)
})

test('Create copies only the artwork checklist and keeps it outside the ZIP', t=>{
  const {args,project,template,put}=setup(t)
  const folder=join(template,'artwork')
  mkdirSync(folder)
  const text='# Artwork\n\nReview the icons.\n'
  writeFileSync(join(template,'AGENTS.md'),'Review the [checklist](artwork/README.md).')
  writeFileSync(join(folder,'README.md'),text)
  for(const name of ['icon-color.svg','icon-mono.svg','illustration.png','banner.png','draft.md'])
    writeFileSync(join(folder,name),'Do not copy')
  symlinkSync('missing',join(folder,'other'))
  create(args)
  assert.deepEqual(readdirSync(join(project,'artwork')),['README.md'])
  assert.equal(readFileSync(join(project,'artwork/README.md'),'utf8'),text)
  const zip=run(project,'package')
  assert.equal(zip.ok,true)
  put('artwork/README.md','Updated checklist')
  assert.equal(run(project,'package').sha256,zip.sha256)
})

test('Create rejects missing linked guidance and unsafe artwork paths before creating the project', t=>{
  const {args,project,template,temp}=setup(t)
  const folder=join(template,'artwork')
  const guide=join(folder,'README.md')
  function reject(code='path') {
    assert.throws(()=>create(args),{code})
    assert(!existsSync(project))
  }
  symlinkSync(temp,folder)
  reject()
  rmSync(folder)
  writeFileSync(join(template,'AGENTS.md'),'See [artwork](artwork/README.md).')
  reject()
  mkdirSync(folder)
  reject()
  for(const target of ['../LICENSE','missing']) {
    symlinkSync(target,guide)
    reject()
    rmSync(guide)
  }
  linkSync(join(template,'README.fr.md'),guide)
  reject()
  rmSync(guide)
  writeFileSync(guide,Buffer.from([0xff]))
  reject('text')
  writeFileSync(guide,Buffer.alloc(262145))
  reject('size')
})

test('Create preserves legacy templates and staggers protected official callers by component ID', t=>{
  const {args,temp,project,template,pin}=setup(t)
  const folder='.github/workflows'
  const {check,release,showcase}=workflowTemplates(pin)
  writeFileSync(join(template,folder,'check.yml'),check.replace(', workflow_dispatch',''))
  create(args)
  assert(!existsSync(join(project,'artwork')))
  assert(!existsSync(join(project,folder,'showcase.yml')))
  assert.equal(readFileSync(join(project,folder,'release.yml'),'utf8'),release)
  writeFileSync(join(template,folder,'check.yml'),check)
  writeFileSync(join(template,folder,'showcase.yml'),showcase.replaceAll('\n','\r\n'))
  writeFileSync(join(template,folder,'extra.yml'),'Do not copy')
  for(const [n,[id,minute]] of [['minute-notes',16],['practice',27],['z'.repeat(64),44],['minute-notes',16]].entries()) {
    const dir=join(temp,'comp-'+n)
    assert.equal(create(args.with(0,dir).with(1,String(id))).workflow,pin)
    assert(!existsSync(join(dir,folder,'extra.yml')))
    const output=readFileSync(join(dir,folder,'showcase.yml'),'utf8')
    assert.equal(output,showcase.replace("cron: '17 ",`cron: '${minute} `))
    assert.match(output,/github\.repository_owner_id == '368857922' &&/)
    assert.match(output,/!github\.event\.repository\.fork &&/)
    assert.match(output,/github\.ref == 'refs\/heads\/main' && github\.ref_protected &&/)
    assert.match(output,/default: false/)
    assert.match(output,/uses: Aides-Project\/components\/\.github\/workflows\/showcase-component\.yml@[a-f0-9]{40}\n/)
    assert.doesNotMatch(output,/secrets:|pull_request|push:|runs-on:|steps:/)
    assert.equal(readFileSync(join(dir,folder,'release.yml'),'utf8'),release)
  }
})

test('Create rejects unreviewed workflows before writing anything, including dangling and hard links', t=>{
  const {args,project,template,pin}=setup(t)
  const folder=join(template,'.github/workflows')
  const {check,release,showcase}=workflowTemplates(pin)
  const path=join(folder,'showcase.yml')
  for(const invalid of [showcase.replace(pin,'main'),showcase.replace(pin,'2'.repeat(40)),
    showcase.replace('showcase-component.yml','release.yml'),showcase.replace('default: false','default: true'),
    showcase.replace('!github.event.repository.fork','true'),showcase.replace('github.ref_protected','true'),
    showcase.replace('17 */12','* *'),showcase.replace('permissions: {}','permissions: write-all'),
    showcase+'    secrets: inherit\n',showcase+'  extra: {runs-on: ubuntu-latest}\n','']) {
    writeFileSync(path,invalid)
    assert.throws(()=>create(args),{code:'pin'})
  }
  writeFileSync(path,showcase)
  for(const [name,text] of [['check',check],['release',release]]) {
    const file=join(folder,name+'.yml')
    for(const bad of [text.replace(pin,'2'.repeat(40)),text+'  extra: {runs-on: ubuntu-latest}\n']) {
      writeFileSync(file,bad)
      assert.throws(()=>create(args),{code:'pin'})
    }
    writeFileSync(file,text)
  }
  linkSync(path,join(folder,'link.yml'))
  assert.throws(()=>create(args),{code:'path'})
  rmSync(path)
  symlinkSync('missing.yml',path)
  assert.throws(()=>create(args),{code:'path'})
  assert(!existsSync(project))
})

test('Development accepts Unreleased. A release requires a unique substantive section for the verified stable version', t=>{
  const {temp,project,args,put}=setup(t)
  create(args)
  const check=(...options:string[])=>run(temp,'publication','check',project,...options)
  const tag=()=>check('--version','1.0.0')
  assert.equal(check().tag,null)
  assert.equal(tag().code,'publication')
  assert.equal(check('--version').code,'command')
  for(const version of ['v1.0.0','1.0','1.0.0-beta','1.0.0+test','01.0.0','2.0.0'])
    assert.equal(check('--version',version).code,'version')
  for(const text of [notes+notes,'## 1.0.0\n### Added\n','## 1.0.0\nLegacy text','## 1.0.0\n### Other\nWork',
    '## 1.0.0 · Unreleased\nDraft',notes.replace('1.0.0','2.0.0')+notes]) {
    put('CHANGELOG.md',text)
    assert.equal(tag().code,'publication',text)
  }
  put('CHANGELOG.md','## Unreleased\n\n'+notes+'\n## 0.9.0\nHistorical prose.\n')
  assert.equal(tag().tag,'v1.0.0')
  put('README.md','## Overview\nOnly one section.')
  assert.match(check().message,/README.md.*Features/)
  rmSync(join(project,'README.md'))
  assert.match(check().message,/README.md/)
  symlinkSync(join(project,'CHANGELOG.md'),join(project,'README.md'))
  assert.match(tag().message,/without links/)
})

test('Localized headings use stable IDs. Changelog fallback is per version and never hides broken translations', t=>{
  const {project,args,put}=setup(t)
  create(args)
  const readme=readFileSync(join(project,'README.md'),'utf8')
  const translated=readme.replace(/^## (.+)$/gm,(_,title)=>'## 说明 {#'+title.toLowerCase().replaceAll(' ','-')+'}')
  put('README.zh-Hans.md',translated)
  put('CHANGELOG.md',notes+'\n## 0.9.0\nEarlier changes.\n')
  put('CHANGELOG.zh-Hans.md','## 1.0.0\n### 新增\n- 编辑段落。')
  put('CHANGELOG.fr.md','## 0.9.0\nModifications précédentes.')
  const check=()=>checkPublication(project,'1.0.0')
  assert.deepEqual(check().readmes,['en','zh-Hans'])
  assert.deepEqual(check().fallbacks,['fr'])
  put('CHANGELOG.fr.md','## 1.0.0\n### Ajouts\n')
  assert.throws(check,/CHANGELOG.fr.md/)
  put('CHANGELOG.fr.md','## 0.8.0\nVersion manquante.')
  assert.throws(check,/No matching English/)
  put('CHANGELOG.fr.md','# Journal\n## Unreleased\n')
  put('README.zh-Hans.md',translated.replace(' {#overview}',''))
  assert.throws(check,/README.zh-Hans.md/)
  put('README.zh-Hans.md',translated+'\n[link](javascript:alert)')
  assert.throws(check,/README.zh-Hans.md/)
  put('README.zh-Hans.md','x'.repeat(262145))
  assert.throws(check,/256 KiB/)
  put('README.zh-Hans.md',translated)
  put('README.en.md',readme)
  assert.throws(check,{code:'locale'})
})

test('About is read-only by default. Explicit edits fill blanks only, preserve human text and verify identity and readback', t=>{
  const {args,project}=setup(t)
  create(args)
  const record={id:22,owner:{login:'demo',id:56},full_name:repo,archived:false,fork:false,is_template:false,description:''}
  const edits:unknown[]=[]
  const api=(name:string,update?:{description:string})=>{
    assert.equal(name,repo)
    if(update) {
      edits.push(update)
      record.description=update.description
    }
    return {...record}
  }
  assert.equal(about(project,repo,false,api).status,'missing')
  assert.deepEqual(edits,[])
  assert.equal(about(project,repo,true,api).status,'updated')
  assert.deepEqual(edits,[{description:summary}])
  record.description='Keep this version.'
  assert.equal(about(project,repo,true,api).description,record.description)
  record.description=''
  let reads=0
  const race=()=>({...record,description:++reads===1?'':'A human edited this.'})
  assert.equal(about(project,repo,true,race).status,'preserved')
  reads=0
  assert.throws(()=>about(project,repo,true,()=>({...record,id:++reads})),{code:'identity'})
  assert.throws(()=>about(project,repo,true,()=>record),{code:'github'})
  assert.throws(()=>about(project,'demo/comp-other',true,api),{code:'identity'})
  record.fork=true
  assert.throws(()=>about(project,repo,true,api),{code:'identity'})
  assert.equal(edits.length,1)
})
