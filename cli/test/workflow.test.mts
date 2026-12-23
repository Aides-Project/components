import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'

// Run the actual fixture loop with GitHub's default bash -e and the real CLI.
const tools = resolve(import.meta.dirname, '../..')
const workflow = readFileSync(join(tools, '.github/workflows/check.yml'), 'utf8')
const loop = workflow.split('node tools/cli/index.mts test project/component\n')[1]
  .split('node tools/cli/index.mts locales')[0]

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
