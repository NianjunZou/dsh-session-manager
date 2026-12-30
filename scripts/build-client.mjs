#!/usr/bin/env node
/**
 * Bundle the authored client half into the single file the browser module
 * loader can materialize.
 *
 * Why a hand-rolled build: the client module system resolves `require(spec)`
 * only from platform seed words, already-materialized modules and registered
 * package factories — synchronous relative paths are not resolvable — so the
 * shipped client entry must be one self-contained file. A dependency-free
 * concatenation keeps the toolchain at zero packages, and the strict shape
 * assertions below turn any drift in the authored sources into a build failure
 * instead of a subtly broken bundle.
 *
 * Output: `client/client.js`
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MODULES = [
  'src/client/core.js',
  'src/client/copy.js',
  'src/client/styles.js',
]
const BODY = resolve(root, 'src/client/body.js')
const OUT = resolve(root, 'client/client.js')

/** Plugin identity: package name, client module id and bundle name are one thing. */
const PLUGIN_ID = '@pianner/dsh-session-manager'

/**
 * Strip the `export ` prefix from top-level declarations so an ESM source file
 * can be inlined into the factory body, where every name shares one scope.
 * @param {string} source - authored ESM module source.
 * @param {string} relPath - relative path for diagnostics.
 * @returns {string} the same source with top-level `export ` keywords removed.
 */
function inlineModule(source, relPath) {
  if (/^\s*import\s/m.test(source)) {
    throw new Error(`${relPath} must stay dependency-free: found an \`import\` statement`)
  }
  if (/^\s*export\s+default\s/m.test(source) || /^\s*export\s*\{/m.test(source)) {
    throw new Error(`${relPath} must use only \`export function\` / \`export const\` declarations`)
  }
  const stripped = source.replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, '')
  if (/^export\b/m.test(stripped)) {
    throw new Error(`${relPath} has an export form this build cannot inline`)
  }
  return stripped
}

/** Indent a block so the emitted factory body reads as ordinary source. */
function indent(source, spaces) {
  const pad = ' '.repeat(spaces)
  return source.split('\n').map(line => (line === '' ? '' : pad + line)).join('\n')
}

/**
 * Strip standalone full-line comments and non-banner block comments cleanly
 * without touching string literals or code structure, shrinking `client/client.js`.
 */
function stripCommentsAndBlanks(source) {
  const withoutBlockComments = source.replace(/^\s*\/\*(?!\!)[\s\S]*?\*\/\s*$/gm, '')
  const lines = withoutBlockComments.split('\n')
  const kept = []
  let prevBlank = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith('//')) continue
    const blank = trimmed.length === 0
    if (blank && prevBlank) continue
    prevBlank = blank
    kept.push(line)
  }
  return kept.join('\n')
}

const inlined = MODULES.map((relPath) => {
  const source = inlineModule(readFileSync(resolve(root, relPath), 'utf8'), relPath)
  return indent(stripCommentsAndBlanks(source), 4)
}).join('\n\n')
const body = stripCommentsAndBlanks(readFileSync(BODY, 'utf8'))

const bundle = `/*!
 * ${PLUGIN_ID} — generated client bundle. DO NOT EDIT.
 * Source of truth: src/client/core.js + src/client/copy.js + src/client/styles.js + src/client/body.js
 * Rebuild with: npm run build
 * License: MIT.
 */
window.__ModuleLoader__.load({
  id: ${JSON.stringify(PLUGIN_ID)},
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

${inlined}

${indent(body, 4)}
    return module.exports
  },
})
`

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, bundle)
process.stdout.write(`built ${OUT} (${bundle.length} bytes)\n`)
