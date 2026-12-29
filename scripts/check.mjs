#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const errors = []

function fail(message) { errors.push(message) }

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
const readme = readFileSync(join(root, 'README.md'), 'utf8')
const hostEntry = readFileSync(join(root, 'src/index.js'), 'utf8')

if (pkg.name !== '@pianner/dsh-session-manager') fail(`Unexpected package.json name: ${pkg.name}`)
if (!pkg.engines?.dsh || !pkg.engines?.node) fail('package.json missing engines.dsh or engines.node')
if (pkg.license !== 'MIT') fail(`Expected MIT license, got: ${pkg.license}`)
for (const scriptName of ['build', 'lint', 'test', 'verify', 'check', 'prepublishOnly']) {
  if (!pkg.scripts?.[scriptName]) fail(`package.json missing scripts.${scriptName}`)
}

const escapedName = pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
if (!new RegExp(`^\\s*name:\\s*(['"])${escapedName}\\1\\s*$`, 'm').test(patch)) {
  fail(`cordis.patch.yml must declare a quoted "name: '${pkg.name}'"`)
}

if (!/export\s+const\s+name\s*=/.test(hostEntry) || !/export\s+function\s+apply\s*\(/.test(hostEntry)) {
  fail('src/index.js must use named exports (name, apply)')
}
if (/\bexport\s+default\b/.test(hostEntry)) {
  fail('src/index.js must not use export default')
}

if (!readme.includes('PLUGIN-CONTRACT.md') || !readme.includes('CONTRIBUTING.md')) {
  fail('README.md must link PLUGIN-CONTRACT.md and CONTRIBUTING.md')
}

for (const lang of ['en', 'zh']) {
  const localePath = join(root, 'locale', `${lang}.json`)
  const locale = JSON.parse(readFileSync(localePath, 'utf8'))
  if (!locale?.meta?.title || !locale?.meta?.description || !locale?.meta?.detail) {
    fail(`locale/${lang}.json missing meta.title/description/detail`)
  } else {
    const detailPath = join(root, locale.meta.detail)
    try {
      const info = statSync(detailPath)
      if (!info.isFile() || info.size === 0 || info.size > 1024 * 1024) {
        fail(`Invalid detail file size for locale/${lang}.json: ${locale.meta.detail}`)
      }
    } catch {
      fail(`Missing detail file referenced by locale/${lang}.json: ${locale.meta.detail}`)
    }
  }
}

const iconStat = statSync(join(root, 'icon.svg'))
if (!iconStat.isFile() || iconStat.size === 0 || iconStat.size > 256 * 1024) {
  fail('icon.svg missing or exceeds 256 KiB')
}

const REQUIRED_DOCS = [
  'AGENTS.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'LICENSE',
  'PLUGIN-CONTRACT.md',
  'README.md',
  'README_EN.md',
  'SECURITY.md',
  'docs/README.md',
  'docs/DESIGN.md',
  'docs/design/01-sidebar-projection-and-state.md',
  'docs/design/02-subagent-tree-and-search.md',
  'docs/design/03-dom-lifecycle-and-reversibility.md',
  'docs/CONTRACTS.md',
  'docs/STANDARDS.md',
  'docs/DETAIL.md',
  'docs/DETAIL.zh.md',
]
for (const rel of REQUIRED_DOCS) {
  try {
    const info = statSync(join(root, rel))
    if (!info.isFile() || info.size === 0) fail(`Required document is empty: ${rel}`)
  } catch {
    fail(`Missing required document: ${rel}`)
  }
}

try {
  statSync(join(root, 'docs/archive'))
  fail('docs/archive must not exist; keep docs/ authoritative and free of draft clutter')
} catch {
  // Expected: no docs/archive clutter.
}

const MACHINE_HOME_RE = /(?:\/Users\/[A-Za-z0-9._-]+\/|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\)/
const PRIVATE_IP_RE = /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/
const SECRET_TOKEN_RE = /\b(?:ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/

function collectFilesByExt(dir, exts) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectFilesByExt(full, exts))
    else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

const markdownFiles = [
  join(root, 'README.md'),
  join(root, 'README_EN.md'),
  join(root, 'AGENTS.md'),
  join(root, 'CONTRIBUTING.md'),
  join(root, 'PLUGIN-CONTRACT.md'),
  join(root, 'CHANGELOG.md'),
  join(root, 'SECURITY.md'),
  ...collectFilesByExt(join(root, 'docs'), ['.md']),
]

const codeFiles = [
  ...collectFilesByExt(join(root, 'src'), ['.js', '.mjs']),
  ...collectFilesByExt(join(root, 'test'), ['.js', '.mjs']),
  join(root, 'client/client.js'),
  join(root, 'eslint.config.js'),
  join(root, 'scripts/build-client.mjs'),
  join(root, 'scripts/check-plugin-contract.mjs'),
  join(root, 'scripts/check.mjs'),
]

for (const file of [...codeFiles, ...markdownFiles, join(root, 'package.json'), join(root, 'cordis.patch.yml')]) {
  const text = readFileSync(file, 'utf8')
  if (MACHINE_HOME_RE.test(text)) {
    fail(`${file} contains a machine-specific absolute home path`)
  }
  if (file !== join(root, 'scripts/check.mjs') && (PRIVATE_IP_RE.test(text) || SECRET_TOKEN_RE.test(text))) {
    fail(`${file} contains a private IP address or secret token pattern`)
  }
}

const MD_LINK_RE = /\[[^\]]*\]\(([^)]+)\)/g
for (const mdFile of markdownFiles) {
  const text = readFileSync(mdFile, 'utf8').replace(/```[\s\S]*?```/g, '')
  for (const match of text.matchAll(MD_LINK_RE)) {
    const rawTarget = match[1].trim()
    if (!rawTarget || /^(?:https?:|mailto:|#)/i.test(rawTarget)) continue
    const cleanPath = rawTarget.split('#')[0].trim()
    if (!cleanPath) continue
    const resolvedTarget = resolve(dirname(mdFile), cleanPath)
    try {
      statSync(resolvedTarget)
    } catch {
      fail(`Broken relative link in ${mdFile}: ${rawTarget}`)
    }
  }
}

for (const file of codeFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
  } catch (error) {
    fail(`Syntax error in ${file}: ${error.stderr?.toString() || error.message}`)
  }
}

if (errors.length > 0) {
  console.error('CHECK FAILED:')
  for (const err of errors) console.error(` - ${err}`)
  process.exit(1)
}
console.log('CHECK PASSED: manifest, cordis patch, plugin contract, locale/detail, icon, docs, anti-leak, and JS syntax verified.')
