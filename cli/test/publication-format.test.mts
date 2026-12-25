import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {parseReadme, parseChangelog, resolvePublicationLinks} from '../lib/publication.mjs'

const sample = (name:string) => readFileSync(new URL('../../conformance/publication/' + name, import.meta.url), 'utf8')
const english = sample('README.md')
const chinese = sample('README.zh-Hans.md')
const log = sample('CHANGELOG.md')
const strict = {strict: true}
const translated = {strict: true, locale: 'zh-Hans'}
const source = {repository:'Aides-Project/comp-demo', commit:'a'.repeat(40)}

test('nine README headings, six display sections and stable translated IDs', () => {
  const en = parseReadme(english, strict)
  const zh = parseReadme(chinese, translated)
  assert.deepEqual(en.issues, [])
  assert.deepEqual(zh.issues, [])
  const expected = ['overview', 'features', 'getting-started', 'examples', 'requirements', 'permissions']
  for (const {sections} of [en, zh]) assert.deepEqual(sections.map(s => s.id), expected)
  assert.equal(zh.sections[2].title, '开始使用')
  assert.doesNotMatch(JSON.stringify(en.sections), /synthetic|LICENSE|test case/)
  assert.ok(parseReadme(chinese.replace(' {#overview}', ''), translated).issues.length)
  assert.ok(parseReadme(english.split('## License')[0], strict).issues.length)
  assert.ok(parseReadme(english.replace('Getting started', 'Getting Started'), strict).issues.length)
  assert.equal(parseReadme(english.replace('Getting started', 'Getting Started')).sections.length, 6)
})

test('old, incomplete or ambiguous READMEs do not expose neighboring developer text', () => {
  const legacy = parseReadme('# Demo\nBuild here.\n## Develop\nNever include this.')
  assert.deepEqual(legacy.sections, [])
  assert.ok(legacy.issues.length)
  const partial = parseReadme('## Overview\nA.\n## Other\nDeveloper commands.\n## Features\nB.\n# Demo\nHidden.')
  assert.deepEqual(partial.sections.map(s => s.markdown), ['A.', 'B.'])
  const duplicate = parseReadme(english + '\n## Overview\nOther.', strict)
  assert.match(duplicate.issues.join(), /Duplicate/)
  assert.ok(!duplicate.sections.some(s => s.id === 'overview'))
  assert.ok(parseReadme('## Examples\n### Empty\n').issues.some(s => s.includes('Empty')))
})

test('section parser respects opaque fences and normalizes CRLF and BOM', () => {
  const example = '~~~md\n## Development\n~~~\n````sh\n## Overview\n```\n````'
  const input = '\uFEFF## Examples ###\n' + example + '\n  ## Development\nNever include.'
  assert.equal(parseReadme(input.replaceAll('\n','\r\n')).sections[0].markdown, example)
  const fenced = '## 2.0.0\n~~~md\n## 1.0.0\nOld.\n~~~'
  assert.equal(parseChangelog(fenced, '1.0.0').markdown, '')
  assert.throws(() => parseReadme('## Overview\n~~~\n## Development'))
  assert.throws(() => parseReadme('## Overview\nText\n\nDevelopment\n------\nHidden'))
})

test('strict target picks only that version and a missing translation can fall back per version', () => {
  const localized = sample('CHANGELOG.zh-Hans.md')
  const result = parseChangelog(log, '1.2.0', strict)
  assert.deepEqual(result.issues, [])
  assert.equal(result.version, '1.2.0')
  assert.deepEqual(result.versions, ['1.2.0','1.1.0'])
  assert.equal(result.unreleased, true)
  assert.match(result.markdown, /^### Added/)
  assert.doesNotMatch(result.markdown, /Unreleased|Improved|contrast/)
  assert.deepEqual(parseChangelog(localized, '1.2.0', translated).issues, [])
  const missing = parseChangelog(localized, '1.1.0', translated)
  assert.equal(missing.markdown, '')
  assert.match(missing.issues.join(), /Missing version/)
  assert.match(parseChangelog(log, '1.1.0', strict).markdown, /contrast/)
})

test('legacy suffixes and paragraphs match exactly without publishing draft or preview text', () => {
  for (const suffix of [' · Unreleased', ' (unreleased)', ' — unreleased']) {
    const input = '## Unreleased\nFuture.\n## 1.4.0' + suffix + '\nNew.\n## 1.3.0' + suffix +
      '\nOld.\n## 1.3.0-beta.2\nPreview.'
    const old = parseChangelog(input, '1.3.0')
    assert.equal(old.markdown, 'Old.')
    assert.ok(old.issues.length)
    assert.equal(parseChangelog(input, '1.3.0-beta.2').markdown, '')
    assert.equal(parseChangelog(input, 'Unreleased').markdown, '')
    assert.ok(parseChangelog(input, '1.3.0', strict).issues.length)
  }
  assert.equal(parseChangelog('## 1.2.0\n- Previous form.', '1.2.0').markdown, '- Previous form.')
  assert.deepEqual(parseChangelog('## Unreleased', undefined, strict).issues, [])
  assert.equal(parseChangelog(log, undefined, strict).markdown, '')
})

test('draft and release validation enforce distinct, descending versions and substantive categories', () => {
  const failures = [
    '## 1.2.0\nNo category.', '## 1.2.0\n### Fixed\n- TODO', '## 1.2.0\n### Fixed',
    '## 1.2.0\n### Notes\n- News.', '## 1.2.0\n### Added\n### Fixed\n- News.',
    '## 1.2.0\n### Fixed\n- News.\n### Fixed\n- Duplicated.',
    '## 1.2.0\n### Fixed\n- News.\n## Unreleased', '## 01.2.0\n### Fixed\n- News.',
    '## 1.2.0\n### Fixed\n- News.\n## 1.10.0\nLater.', '## Unreleased\n## Unreleased',
    '## v1.2.0\n### Added\n- News.', '## 1.2.0\n### Added\n- [Download](pkg.zip)'
  ]
  for (const bad of failures) assert.ok(parseChangelog(bad, '1.2.0', strict).issues.length, bad)
  const duplicate = parseChangelog(log + '\n## 1.2.0 · Unreleased\nOther.', '1.2.0')
  assert.equal(duplicate.markdown, '')
  assert.match(duplicate.issues.join(), /Duplicate/)
  assert.deepEqual(parseChangelog('## 1.10.0\nUpdated.\n## 1.9.0\nEarlier.', undefined, strict).issues, [])
})

test('installation links cannot appear in a release body even with legacy input', () => {
  for (const link of ['[下载](https://example.org/)', '[Use](pack%2ezip)', 'https://example.org/releases/download/v1/asset']) {
    const log = parseChangelog('## 1.2.0\n- See ' + link, '1.2.0')
    assert.equal(log.markdown, '')
    assert.match(log.issues.join(), /installation links/)
  }
})

test('publication link targets are safe and repository-relative paths pin an immutable revision', () => {
  for (const commit of ['a'.repeat(40), 'b'.repeat(64)]) {
    const sample = '[Guide](./docs/start.md#use) ![Cards](art/deck.png) [Here](#hint) [Site](https://example.org/)'
    const result = resolvePublicationLinks(sample, {...source, commit})
    const repo = source.repository
    assert.equal(result, `[Guide](https://github.com/${repo}/blob/${commit}/docs/start.md#use) ` +
      `![Cards](https://raw.githubusercontent.com/${repo}/${commit}/art/deck.png) ` +
      `[Here](https://github.com/${repo}/blob/${commit}/CHANGELOG.md#hint) [Site](https://example.org/)`)
  }
  assert.throws(() => resolvePublicationLinks('[Guide](doc)', {...source, commit:'main'}))
  assert.throws(() => resolvePublicationLinks('[Guide](doc)', {...source, repository:'../repo'}))
  assert.equal(resolvePublicationLinks('~~~\n[Guide](doc)\n~~~', source), '~~~\n[Guide](doc)\n~~~')
})

test('reject excessive and unsafe inputs before selecting sections', () => {
  for (const path of [
    '/file', '../outside', 'docs/../../outside', '//host', 'http://example.org/', 'https://u:p@example.org/',
    'javascript:foo', 'data:text/html,foo', 'file:/tmp/path', 'aides://install/test', 'vbscript:payload',
    'javascript&colon;foo', 'j&#x61;vascript:foo', 'java%73cript:foo', '%2F%2Fevil', '%2e%2e/a',
    'dir/%252e%252e/file', '\\host', 'a%00b', 'docs%23/../../etc', '\nhttps://example.org/'
  ]) assert.throws(() => parseReadme('## Overview\n[More](' + path + ')'), path)
  for (const bad of [
    '<script>alert(1)</script>', '<img src="x">', '<!-- marker -->', 'import Stuff from "module"',
    'export default {}', '[link]: javascript:bad', 'A\u0000B', 'A\u202eB', 'a'.repeat(8193),
    '中\n'.repeat(70_000), '\uD800'
  ]) assert.throws(() => parseChangelog('## 1.0.0\n'+bad, '1.0.0'), bad.slice(0,80))
})
