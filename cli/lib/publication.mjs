// Shared, dependency-free parser for repository documentation. This returns
// untrusted Markdown, never HTML. Render with a restricted Markdown renderer,
// without MDX, raw HTML or executable plugins.
const headings = new Map([
  ['overview', 'Overview'], ['features', 'Features'], ['getting-started', 'Getting started'],
  ['examples', 'Examples'], ['requirements', 'Requirements'], ['permissions', 'Permissions'],
  ['development', 'Development'], ['contributing', 'Contributing'], ['license', 'License']
])
const userSections = new Set(['overview', 'features', 'getting-started', 'examples', 'requirements', 'permissions'])
const categories = ['Added', 'Improved', 'Fixed', 'Changed', 'Removed', 'Security', 'Upgrade']
const stable = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/
const legacy = /\s+(?:\(unreleased\)|[·—–-]\s*unreleased)$/i
const unsafe = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufffd]/u

function destination(value, image, source) {
  const invalid = () => { throw new Error('Expected an HTTPS URL or a repository-relative Markdown link') }
  if (!value || /[\s\\<>"'`()]|&(?:#[^;]*|\w+);/.test(value)) invalid()
  let decoded
  try { decoded = decodeURIComponent(value) } catch { invalid() }
  if (unsafe.test(decoded) || /[\r\n\t\\]|%[0-9a-f]{2}/i.test(decoded)) invalid()
  if (/^https:\/\/[^/]/i.test(value)) {
    const url = URL.parse(value)
    if (!url || url.username || url.password) invalid()
    return value
  }
  const path = decodeURIComponent(value.split(/[?#]/, 1)[0])
  if (decoded.startsWith('/') || /%(?:2f|23|3f)/i.test(value) || path.includes(':') || path.split('/').includes('..')) invalid()
  if (!source) return value
  const {repository, commit} = source
  const file = path ? value.replace(/^\.\//, '') : source.file + value
  return image ? `https://raw.githubusercontent.com/${repository}/${commit}/${file}`
    : `https://github.com/${repository}/blob/${commit}/${file}`
}

// Only inline, single-line links are supported. Do not let definitions in a
// different section silently change a reference when an excerpt is copied.
function inline(line, source) {
  const moduleSyntax = /^\s*(?:import\s*(?:[{"'(*]|[\w$]+\s+from\b)|export\s+(?:[{*]|(?:default|const|let|var|function|class)\b))/
  if (/<[!/?a-z]|\]\s*:/i.test(line) || moduleSyntax.test(line))
    throw new Error('Raw HTML, module syntax and reference definitions are unsupported')
  return line.replace(/\]\(([^)]*)(\)|$)/g, (match, value, end, index) => {
    if (!end) throw new Error('Unclosed Markdown link')
    const label = line.lastIndexOf('[', index)
    const image = label > 0 && line[label - 1] === '!'
    return '](' + destination(value, image, source) + ')'
  })
}

// Parse a bounded ATX document into a tree. A section ends at *any* equal
// or shallower heading, including unrecognized ones. Fenced examples are
// opaque leaves and can never introduce sections or links.
function document(text, source) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 256 * 1024)
    throw new Error('Publication Markdown must be a string of at most 256 KiB')
  if (unsafe.test(text) || !text.isWellFormed()) throw new Error('Invalid publication text')
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  const root = {level: 0, children: []}
  const stack = [root]
  const sections = []
  let fence
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.length > 8192) throw new Error('Publication line exceeds 8192 characters')
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (delimiter && delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = undefined
      continue
    }
    if (delimiter) {
      if (!/^\s*[\w.+-]*\s*$/.test(delimiter[2])) throw new Error('Unsupported fenced code label')
      fence = delimiter[1]
      continue
    }
    if (/^ {0,3}(?:=+|-+)\s*$/.test(line) && lines[i - 1]?.trim())
      throw new Error('Use ATX headings with # markers')
    lines[i] = inline(line, source)
    const match = /^ {0,3}(#{1,6})(?=[ \t]|$)(.*)$/.exec(line)
    if (!match) continue
    const level = match[1].length
    while (stack.at(-1).level >= level) stack.pop().end = i
    const title = match[2].replace(/[ \t]+#+[ \t]*$/, '').trim()
    const node = {level, title, start: i + 1, end: lines.length, children: []}
    stack.at(-1).children.push(node)
    stack.push(node)
    if (level === 2) sections.push(node)
  }
  if (fence) throw new Error('Unclosed code fence')
  const body = node => lines.slice(node.start, node.end).join('\n').trim()
  return {sections, body, lines}
}

export function resolvePublicationLinks(markdown, {repository, commit, file = 'CHANGELOG.md'}) {
  if (!/^[a-z0-9_-]+\/[a-z0-9_-][a-z0-9._-]*$/i.test(repository) ||
      !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit) ||
      !/^(?:README|CHANGELOG)(?:\.[a-z0-9-]+)?\.md$/i.test(file))
    throw new Error('Expected a repository, immutable commit and publication filename')
  return document(markdown, {repository, commit, file}).lines.join('\n')
}

function substantive(markdown) {
  const text = markdown.replace(/^ {0,3}#{1,6}(?:[ \t].*)?$/gm, '').trim()
  return /[\p{L}\p{N}]/u.test(text) &&
    !/^(?:[-*+]\s*)?(?:TODO|TBD|N\/A|Unreleased|Coming soon)[.!…]*$/i.test(text)
}

export function parseReadme(text, {strict = false, locale = 'en'} = {}) {
  const doc = document(text)
  const issues = []
  const selected = new Map()
  for (const node of doc.sections) {
    const marker = /[ \t]+\{#([a-z-]+)\}$/.exec(node.title)
    const title = marker ? node.title.slice(0, marker.index) : node.title
    const id = marker?.[1] ?? title.toLowerCase().replaceAll(' ', '-')
    if (!headings.has(id) || !title) continue
    if (locale !== 'en' && !marker) {
      issues.push(`Missing stable heading ID {#${id}}`)
      continue
    }
    if (locale === 'en' && title !== headings.get(id)) {
      if (strict || marker || title.toLowerCase() !== headings.get(id).toLowerCase()) continue
    }
    if (selected.has(id)) {
      issues.push(`Duplicate section: ${id}`)
      selected.set(id, null)
      continue
    }
    const markdown = doc.body(node)
    if (!substantive(markdown)) {
      issues.push(`Empty section: ${id}`)
      selected.set(id, null)
    } else selected.set(id, {id, title, markdown})
  }
  for (const [id, title] of headings) {
    if (!selected.has(id)) issues.push(`Missing section: ${title}`)
  }
  const sections = [...userSections].map(id => selected.get(id)).filter(Boolean)
  return {sections, issues}
}

function descending(a, b) {
  const left = a.split('.'), right = b.split('.')
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i].length === right[i].length
      ? left[i] > right[i] : left[i].length > right[i].length
  }
  return false
}

function installationLink(body) {
  if (/\[(?:install\b|download\b|安装|下载)[^\]]*\]\(/i.test(body)) return true
  for (const [url] of body.matchAll(/(?:\]\(|https:\/\/)[^\s)]*/gi)) {
    let value
    try { value = decodeURIComponent(url) } catch { return true }
    if (/\/releases\/download\/|\.(?:zip|dmg|pkg)(?:[?#.,]|$)/i.test(value)) return true
  }
  return false
}

export function parseChangelog(text, version, {strict = false, locale = 'en'} = {}) {
  const doc = document(text)
  const issues = []
  const seen = new Set()
  let previous
  let markdown = ''
  if (version != null && !stable.test(version)) issues.push('Expected a stable X.Y.Z version without v')
  if (!doc.sections.length) issues.push('Expected a version or Unreleased section')
  for (const node of doc.sections) {
    const key = node.title.replace(legacy, '')
    const draft = key === 'Unreleased'
    if (!draft && !stable.test(key)) {
      issues.push(`Invalid version heading at line ${node.start}`)
      continue
    }
    if (key !== node.title) issues.push(`Use ## ${key} without a legacy status`)
    if (seen.has(key)) {
      issues.push(`Duplicate version: ${key}`)
      if (key === version) markdown = ''
      continue
    }
    if (previous && (draft || !descending(previous, key))) issues.push(`Expected descending versions before ${key}`)
    seen.add(key)
    if (!draft) previous = key
    const body = doc.body(node)
    if (draft && !body) continue
    if (!substantive(body)) {
      issues.push(`Missing change description: ${key}`)
      continue
    }
    // Neither a changelog nor its translation can publish an installer.
    if (installationLink(body)) {
      issues.push(`Remove download or installation links from ${key}`)
      continue
    }
    if (!draft && key === version) markdown = body
    if (!strict) continue
    const kinds = new Set()
    for (const child of node.children) {
      const kind = child.title
      if (child.level !== 3 || child.children.length || (locale === 'en' && !categories.includes(kind)))
        issues.push(`Invalid change category at line ${child.start}`)
      if (kinds.has(kind)) issues.push(`Duplicate category at line ${child.start}`)
      if (!kind || !substantive(doc.body(child))) issues.push(`Empty category at line ${child.start}`)
      kinds.add(kind)
    }
    if (!draft && key === version && (!kinds.size || doc.lines.slice(node.start, node.children[0].start - 1).join('').trim()))
      issues.push(`Group changes for ${key} under ### Added, Improved, Fixed, Changed, Removed, Security or Upgrade`)
  }
  if (version != null && !seen.has(version)) issues.push(`Missing version: ${version}`)
  return {version, markdown, issues, versions: [...seen].filter(key => key !== 'Unreleased'), unreleased: seen.has('Unreleased')}
}
