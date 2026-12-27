import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { workflowTemplates } from '../lib/project-workflows.mts'
import { create } from '../lib/create.mts'
import { add } from '../lib/project.mts'

// Run the actual fixture loop with GitHub's default bash -e and the real CLI.
const tools = resolve(import.meta.dirname, '../..')
const workflow = readFileSync(join(tools, '.github/workflows/check.yml'), 'utf8')
const loop = workflow.split('node tools/cli/index.mts test project/component\n')[1]
  .split('node tools/cli/index.mts locales')[0]

test('The reusable check includes every chat, Apple, Drive, migration, Widget and publication suite before package verification', ()=>{
  const inspect = workflow.indexOf('node tools/cli/index.mts inspect project/component')
  const command = workflow.match(/^ +working-directory: tools\n +run: node --test (cli\/test\/.+)$/m)
  assert(command && command.index! < inspect)
  const selected = globSync(command[1].replaceAll('cli/test/', '').split(/\s+/), {cwd:import.meta.dirname})
  for(const pattern of ['chat-*.test.mts','apple-*.test.mts','drive-*.test.mts','migration.test.mts','publication-*.test.mts','connector-paths.test.mts','widget-*.test.mts','eligibility.test.mts','host.test.mts']){
    const suites = globSync(pattern, {cwd:import.meta.dirname})
    assert(suites.length, pattern)
    for(const suite of suites) assert(selected.includes(suite), suite)
  }
})

test('Check component validates every contract suite and rejects unsafe paths', t=>{
  const root = mkdtempSync(join(tmpdir(), 'aides-workflow-'))
  t.after(()=>rmSync(root, {recursive:true, force:true}))
  symlinkSync(tools, join(root, 'tools'))
  cpSync(join(tools, 'examples/observations'), join(root, 'project/component'), {recursive:true})
  const fixtures = join(root, 'project/test/fixtures')
  const run = ()=>spawnSync('bash', ['-e', '-c', loop], {cwd:root, encoding:'utf8'})
  assert.equal(run().status, 0)
  mkdirSync(fixtures, {recursive:true})
  const valid = readFileSync(join(tools, 'docs/cases.json'))
  writeFileSync(join(fixtures, 'unrelated.json'), '[]')
  for (const name of ['contracts.json', 'contracts-counts.json', 'contracts [two].json']) {
    writeFileSync(join(fixtures, name), valid)
  }
  const result = run()
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout.match(/"cases": 5/g)?.length, 3)
  const invalid = join(fixtures, 'contracts-0.json')
  writeFileSync(invalid, '[]')
  assert.equal(run().status, 1)
  rmSync(invalid)
  symlinkSync(join(fixtures, 'contracts.json'), invalid)
  assert.equal(run().status, 1)
  rmSync(fixtures, {recursive:true})
  symlinkSync(root, fixtures)
  assert.equal(run().status, 1)
})

test('Project CI requires suites, discovers nested JS and TS tests and leaves manual tools idle', t=>{
  const root = mkdtempSync(join(tmpdir(), 'aides-unit-ci-'))
  t.after(()=>rmSync(root, {recursive:true, force:true}))
  const script = workflow.split('Run project unit tests\n        run: |\n')[1]
    .split('        working-directory: project')[0]
  // A nested Node test runner otherwise suppresses discovery to prevent recursion.
  const env = {...process.env}
  delete env.NODE_TEST_CONTEXT
  const run = ()=>spawnSync('bash', ['-e', '-c', script], {cwd:root, env, encoding:'utf8'})
  const dir = join(root, 'test')
  mkdirSync(join(dir, 'nested suite'), {recursive:true})
  writeFileSync(join(dir, 'isolated.mts'), 'throw Error("manual server required")')
  writeFileSync(join(dir, 'helpers.mjs'), 'throw Error("helper executed")')
  const empty = run()
  assert.equal(empty.status, 1)
  assert.match(empty.stderr, /No project test suites found/)
  const files = ['root.test.mjs', ...['js','mjs','cjs','ts','mts','cts'].map(ext=>'nested suite/sub.test.'+ext)]
  for (const name of files) writeFileSync(join(dir, name), 'console.log("suite ran")')
  const result = run()
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout.match(/suite ran/g)?.length, files.length)
  writeFileSync(join(dir, files.at(-1)!), 'throw Error("failed nested suite")')
  assert.equal(run().status, 1)
  symlinkSync(join(dir, 'root.test.mjs'), join(dir, 'linked.test.mjs'))
  assert.match(run().stderr, /Expected a regular test file/)
})

test('Development reports publication issues, tags enforce notes, and only independent repositories upload archives', t=>{
  const root=mkdtempSync(join(tmpdir(), 'aides-publication-ci-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  symlinkSync(tools,join(root,'tools'))
  const release=readFileSync(join(tools,'.github/workflows/release.yml'),'utf8')
  assert.match(release,/github.repository_owner_id != '368857922'/)
  assert.match(release,/needs: verify/)
  assert.match(release,/gh release create .*--verify-tag/)
  for(const yaml of [workflow,release]) assert.doesNotMatch(yaml,/publication about|--apply/)
  assert.doesNotMatch(workflow,/contents: write|gh release/)
  const project=join(root,'project')
  const template=join(root,'template')
  mkdirSync(join(template,'.github/workflows'),{recursive:true})
  for(const file of ['LICENSE','AGENTS.md','CONTRIBUTING.md','.gitignore','.github/dependabot.yml'])
    writeFileSync(join(template,file),'Test')
  const pin='1'.repeat(40)
  const {check,release:tag}=workflowTemplates(pin)
  writeFileSync(join(template,'.github/workflows/check.yml'),check)
  writeFileSync(join(template,'.github/workflows/release.yml'),tag)
  create([project,'prose','--template',template,'--description','Edit a paragraph.'])
  const run=(script:string,tag='v1.0.0')=>spawnSync('bash',['-e','-c',script],
    {cwd:root,encoding:'utf8',env:{...process.env,GITHUB_REF_NAME:tag}})
  const development=workflow.split("if: github.ref_type != 'tag'\n        run: |\n")[1].split('      - name:')[0]
  const official=workflow.split("if: github.ref_type == 'tag'\n        run: |\n")[1].split('      - name:')[0]
  const independent=release.split("Verify archive and compare tag\n        run: |\n")[1].split('      - name:')[0]
  const component=join(project,'component')
  const page=join(component,add(component,'widget','summary').entry)
  const packageCheck=workflow.split('Inspect and verify package from a clean checkout\n        run: |\n')[1].split('      - name:')[0]
  const validPackage=run(packageCheck)
  assert.equal(validPackage.status,0,validPackage.stderr)
  assert.match(validPackage.stdout,/"sampleRows":\{"small":1,"medium":1,"large":1\}/)
  const widget=JSON.parse(readFileSync(page,'utf8'))
  const {widgetPresentation,...legacy}=widget
  writeFileSync(page,JSON.stringify(legacy))
  for(const script of [packageCheck,official,independent]) {
    const bad=run(script)
    assert.equal(bad.status,1)
    assert.match(bad.stderr,/widgetPresentation/)
  }
  writeFileSync(page,JSON.stringify(widget))
  assert.doesNotMatch(run(development).stdout,/warning/)
  for(const script of [official,independent]) {
    const draft=run(script)
    assert.equal(draft.status,1)
    assert.match(draft.stderr,/CHANGELOG.md/)
  }
  writeFileSync(join(project,'CHANGELOG.md'),'## 1.0.0\n### Added\n- Edit a paragraph.')
  for(const script of [official,independent]) {
    const valid=run(script)
    assert.equal(valid.status,0,valid.stderr)
    assert.match(valid.stdout,/"tag": "v1.0.0"/)
    assert.equal(run(script,'v2.0.0').status,1)
  }
  writeFileSync(join(project,'README.md'),'# Historical summary')
  const report=run(development)
  assert.equal(report.status,0)
  assert.match(report.stdout,/::warning::/)
  assert.equal(run(official).status,1)
})
