import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { about } from '../lib/project-publication.mts'
import { checkPublication } from '../lib/publication-command.mts'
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
  const workflow=(name:string)=>'    uses: Aides-Project/components/.github/workflows/'+name+'.yml@'+pin+'\n'
  writeFileSync(join(template,'.github/workflows/check.yml'),workflow('check'))
  writeFileSync(join(template,'.github/workflows/release.yml'),workflow('check')+workflow('release'))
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
