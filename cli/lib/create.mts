import { mkdirSync, writeFileSync, lstatSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fail } from './archive.mts'
import { init } from './project.mts'
import { idPattern } from './validator.mts'
import { parseReadme } from './publication.mjs'
import { workflowTemplates, showcaseMinute } from './project-workflows.mts'
import { description, projectText } from './project-publication.mts'

const usage='create <new-directory> <id> --template <template-directory> --description <English sentence>'

export function create(args:string[]) {
  const [path,id]=args
  const [first,value,second,other]=args.slice(2)
  if(args.length!==6 || !path || !id || !idPattern.test(id) || !value || !other ||
      !((first==='--template' && second==='--description') || (first==='--description' && second==='--template')))
    fail('command','create',usage)
  const template=first==='--template'?value:other
  const summary=description(first==='--description'?value:other)
  const root=resolve(path)
  if(lstatSync(root,{throwIfNoEntry:false})) fail('exists',path,'Choose an unused directory.')

  // Copy only project policy, license and pinned CI from a reviewed template.
  // No Git history, old release notes, fixtures or template tests enter a new project.
  const files=new Map<string,string>()
  for(const file of ['LICENSE','CONTRIBUTING.md','AGENTS.md','.gitignore','.github/dependabot.yml',
    '.github/workflows/check.yml','.github/workflows/release.yml']) files.set(file,projectText(template,file))

  // Older templates have no checklist. Check the directory before probing
  // its child and never enumerate or copy artwork from the template.
  const guide='artwork/README.md'
  const artwork=lstatSync(join(template,'artwork'),{throwIfNoEntry:false})
  if(artwork && !artwork.isDirectory()) fail('path','artwork','Use a regular artwork directory without links.')
  if(artwork && lstatSync(join(template,guide),{throwIfNoEntry:false}))
    files.set(guide,projectText(template,guide))
  else if(files.get('AGENTS.md')!.includes('('+guide+')'))
    fail('path',guide,'Restore the artwork checklist linked from AGENTS.md.')

  const check=files.get('.github/workflows/check.yml')!.replaceAll('\r\n','\n')
  const release=files.get('.github/workflows/release.yml')!.replaceAll('\r\n','\n')
  const pin=/@([a-f\d]{40})$/m.exec(check)?.[1]
  if(!pin) fail('pin','template','Use the full reviewed tools commit in check.yml.')
  const expected=workflowTemplates(pin)
  // Before manual validation was added, check.yml had only push and PR triggers.
  if((check!==expected.check && check!==expected.check.replace(', workflow_dispatch','')) ||
      release!==expected.release)
    fail('pin','template','Use the reviewed check and release workflows at the same full commit.')

  // Older templates predate the official display workflow. Never synthesize
  // a call to a workflow absent at their revision or ignore a dangling link.
  const showcase='.github/workflows/showcase.yml'
  if(lstatSync(join(template,showcase),{throwIfNoEntry:false})) {
    const caller=projectText(template,showcase).replaceAll('\r\n','\n')
    if(caller!==expected.showcase)
      fail('pin','template','Use the reviewed showcase workflow at the same commit as check.yml.')
    files.set(showcase,caller.replace("cron: '17 ",`cron: '${showcaseMinute(id)} `))
  }

  const widgetGuide=/^## Check every Widget\s*$/m.test(files.get('CONTRIBUTING.md')!)
    ? 'See the [Widget checklist](CONTRIBUTING.md#check-every-widget).'
    : 'See Widget presentation 1 in specifications/v1 of the matching tools.'
  files.set('CHANGELOG.md','# Changelog\n\n## Unreleased\n')
  files.set('README.md',`# ${id}

## Overview

${summary}

## Features

The starter Skill edits one paragraph while keeping names, numbers and quoted text intact.

## Getting started

Enable **Edit prose** in a disposable Area and select it in Chat.

## Examples

Ask “Make this clearer” and provide a sample such as “The lab opens at 9 on Friday.”

## Requirements

Use a compatible Aides build and a disposable workspace for development.

## Permissions

The starter Skill requests no additional file, account or network access.

## Development

Check out [the tools](https://github.com/Aides-Project/components/tree/${pin}) at the pinned commit.
Set AIDES_COMPONENT_CLI to the absolute path of cli/index.mts in that checkout.
Replace the starter Skill, its test and documentation before distribution.

~~~sh
node "$AIDES_COMPONENT_CLI" validate
node "$AIDES_COMPONENT_CLI" publication check
node --test 'test/**/*.test.{js,mjs,cjs,ts,mts,cts}'
node "$AIDES_COMPONENT_CLI" package
node "$AIDES_COMPONENT_CLI" verify dist/*.zip dist/*.sha256
~~~

If you add a Widget, keep test/widgets.test.mjs and use a reviewed CLI
with preview --size support. Run \`add component widget summary\` with that CLI.
Keep stable Aides 0.8.6 or later, an explicit size, all three variants and
localized synthetic sample rows. Preview each size in normal, empty, error
and denied states. Check the final ZIP with cli/check-widgets.mts from the
same tools checkout. ${widgetGuide}
If the pin predates this support, test locally and defer release until all
workflow callers use one reviewed public revision.

Review GitHub About with \`node "$AIDES_COMPONENT_CLI" publication about OWNER/comp-${id}\`.
An authorized creator can append \`--apply\` to fill a blank description.
Move user changes from Unreleased to the manifest version in [the changelog](CHANGELOG.md).
Run \`publication check --version X.Y.Z\` before requesting a matching protected tag.

## Contributing

Follow the [contribution guide](CONTRIBUTING.md) and use synthetic data.

## License

[MIT](LICENSE)
`)
  files.set('test/component.test.mjs',`import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import manifest from '../component/component.json' with {type:'json'}

test('Starter keeps supplied facts and asks for missing input', () => {
  assert.equal(manifest.id, '${id}')
  const skill=readFileSync(new URL('../component/skills/example/SKILL.md',import.meta.url),'utf8')
  assert.match(skill, /names and numbers intact/)
  assert.match(skill, /missing, ask/)
})
`)
  // Keep this independent of the replaceable starter Skill test. In particular
  // an older CLI may accept a Widget without the required static presentation.
  files.set('test/widgets.test.mjs',`import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import manifest from '../component/component.json' with {type:'json'}

if (manifest.widgets?.length) test('Every Widget advertises a validated static presentation', () => {
  const cli = process.env.AIDES_COMPONENT_CLI
  assert.ok(cli, 'Set AIDES_COMPONENT_CLI to the reviewed cli/index.mts path.')
  const result = spawnSync(process.execPath, [cli, 'inspect', 'component', '--json'], {encoding:'utf8',maxBuffer:8*1024*1024})
  assert.equal(result.status, 0, result.stderr)
  const info = JSON.parse(result.stdout)
  assert.equal(info.hostRequirements?.widgetPresentation, 1, 'Use tools supporting Widget presentation 1.')
  assert.deepEqual(info.widgetPages, manifest.widgets.map(widget => widget.entry))
})
`)
  const issues=parseReadme(files.get('README.md'),{strict:true}).issues
  if(issues.length) fail('description','description','Write a plain sentence for the Overview.')
  mkdirSync(root)
  init(join(root,'component'),id,summary)
  for(const [file,body] of files) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),body,{flag:'wx'})
  }
  return {id,path:root,description:summary,workflow:pin,
    next:'Replace the starter content. Set GitHub About and verify it with publication about OWNER/comp-'+id+'.'}
}
