import { mkdirSync, writeFileSync, lstatSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fail } from './archive.mts'
import { init } from './project.mts'
import { idPattern } from './validator.mts'
import { parseReadme } from './publication.mjs'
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
  const references=(name:string)=>files.get('.github/workflows/'+name+'.yml')!.split(/\r?\n/)
    .filter(line=>/^\s*uses:/.test(line)).map(line=>
      /^ +uses: Aides-Project\/components\/\.github\/workflows\/(check|release)\.yml@([a-f\d]{40}) *$/.exec(line))
  const checks=references('check'), releases=references('release')
  const pin=checks[0]?.[2]
  if(!pin || checks.length!==1 || checks[0]?.[1]!=='check' ||
     releases.map(item=>item?.[1]).sort().join()!=='check,release' || !releases.every(item=>item?.[2]===pin))
    fail('pin','template','Review and align all three reusable workflow references before creating a project.')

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
Replace the starter Skill, tests and documentation before distribution.

~~~sh
node "$AIDES_COMPONENT_CLI" validate
node "$AIDES_COMPONENT_CLI" publication check
node --test 'test/**/*.test.{js,mjs,cjs,ts,mts,cts}'
node "$AIDES_COMPONENT_CLI" package
node "$AIDES_COMPONENT_CLI" verify dist/*.zip dist/*.sha256
~~~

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
