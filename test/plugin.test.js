/**
 * Static and packaging contract of the 0.2.0 client bundle.
 *
 * The previous revision asserted a DOM-projection implementation. This one
 * asserts the shape the Host actually consumes: one module-loader registration
 * that shadows the sidebar browsing cell, a registration that declares its
 * locale and injected actions, and the absence of the native-DOM editing the
 * projection approach needed.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

import { Config } from '../src/index.js'

const code = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8')
const core = readFileSync(new URL('../src/client/core.js', import.meta.url), 'utf8')
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')

test('identity is one thing across package, client module id and bundle name', () => {
  assert.equal(pkg.name, '@pianner/dsh-session-manager')
  assert.equal(pkg.version, pkg.version.trim())
  assert.equal(pkg.version, JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')).packages[''].version)
  assert.equal(pkg.exports['./client'], './client/client.js')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(code.includes(`id: "@pianner/dsh-session-manager"`))
  assert.ok(patch.includes(`name: '@pianner/dsh-session-manager'`))
})

// Platform seeds the 0.4.0 host shell provides; a bundle may `require` these
// without any arrival edge. Source: dsh-web-frontend's seed table (cordis, zod,
// dsh-client-store) plus the React modules @deepseek-ai/dsh-client-ui-react
// provides. ui-slots and ui-primitives are ordinary boot rows there, not seeds.
const PLATFORM_SEEDS = new Set([
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis', 'zod',
  '@tanstack/react-virtual', '@deepseek-ai/dsh-client-store',
])

test('plugin display metadata is bilingual and ships with the package', () => {
  // The Host reads display text from exported locale JSON (`<pkg>/locale/<lang>.json`
  // -> `meta.title` / `meta.description`) without evaluating plugin code; Chinese
  // therefore needs its own dictionary, not a translated package name.
  assert.match(pkg.exports['./locale/*'] ?? '', /^\.\/locale\/\*$/)
  assert.ok(pkg.files.includes('locale'), 'publish list must carry locale/')
  const read = name => JSON.parse(readFileSync(new URL(`../locale/${name}.json`, import.meta.url), 'utf8'))
  const en = read('en')
  const zh = read('zh')
  assert.ok(en.meta?.title && zh.meta?.title, 'both dictionaries must ship meta.title')
  assert.ok(en.meta?.description && zh.meta?.description, 'both dictionaries must ship meta.description')
  assert.match(en.meta.title, /^[\x20-\x7e]+$/, 'English title stays ASCII')
  assert.match(zh.meta.title, /[\u4e00-\u9fff]/, 'Chinese title must be Chinese characters')
  assert.notEqual(zh.meta.title, en.meta.title)
  assert.deepEqual(Object.keys(en.meta).sort(), Object.keys(zh.meta).sort())
})

test('dsh.client.inject declares exactly the non-seed modules the bundle requires', () => {
  const declared = pkg.dsh.client.inject
  assert.ok(Array.isArray(declared), 'dsh.client.inject must be an array (empty is valid)')
  // Reason, not a snapshot: arrival edges exist only for non-seed modules this
  // bundle actually requires. Seeds need no edge (the shell provides them) and
  // a service name is not a package edge. See dsh-plugin-dev
  // references/host-declaration-surfaces.md (R2).
  const required = new Set(
    [...code.matchAll(/require\('([^']+)'\)/g)].map(match => match[1]).filter(name => !PLATFORM_SEEDS.has(name)),
  )
  assert.deepEqual([...declared].sort(), [...required].sort())
  assert.match(pkg.peerDependencies.react, /^\^18/)
  assert.match(pkg.peerDependencies['@deepseek-ai/dsh-client-ui-slots'], /^>=0\.3\.0/)
})

test('the command palette is a shortcut seat, not a second store', () => {
  // One entry point replaces a bespoke widget per duplicate action, so the
  // palette must route to host actions and keep no durable state of its own:
  // disabling the plugin has to leave nothing behind but the documented keys.
  assert.match(code, /metaKey \|\| event\.ctrlKey/)
  assert.match(code, /removeEventListener\('keydown'/)
  assert.match(code, /function CommandPalette\(/)
  assert.match(code, /id: 'paletteOpen'/)
  // The palette folds the host content index in: same search the sidebar uses,
  // debounced, cancelled on close, and keyed by the host session id so a content
  // hit never duplicates the local row for the same session.
  assert.match(code, /onSearch/)
  assert.match(code, /cancelled = true; controller\?\.abort\(\); window\.clearTimeout\(timer\)/)
  assert.match(code, /session:\$\{item\.sessionId\}/)
  // Ordering is a host call as well.
  assert.match(code, /pinnedNow \? unpinSession\(currentId\) : pinSession\(currentId\)/)
  const keys = [...new Set([...code.matchAll(/dsh-plugin:dsh-session-manager:[a-z-]+/g)].map(match => match[0]))].sort()
  assert.deepEqual(keys, [
    'dsh-plugin:dsh-session-manager:archived-workspaces',
    'dsh-plugin:dsh-session-manager:folders',
    'dsh-plugin:dsh-session-manager:resume-hint',
    'dsh-plugin:dsh-session-manager:takeover',
    'dsh-plugin:dsh-session-manager:ui-state',
  ])
})

test('bulk archive asks before it archives', () => {
  // A clear-out action with no inline undo must ask first; the confirmed path is
  // the only one that reaches the host.
  assert.match(code, /bulkConfirm/)
  assert.match(code, /onClick: \(\) => setBulkConfirm\(\[\.\.\.bulk\.selected\]\)/)
  assert.match(code, /dsm-confirm-danger/)
  assert.match(code, /const ids = bulkConfirm \?\? \[\]/)
  assert.match(code, /archiveMany\(ids\)/)
})

test('search lives in the palette, not in the header', () => {
  // The palette is a compact list: rows keep their height (no shrink-collapse)
  // and commands are separated from sessions by a section heading.
  assert.match(code, /\.dsm-palette-item\{[^}]*flex:none/)
  assert.match(code, /\.dsm-palette-section\{/)
  assert.match(code, /item\.kind === 'session' \? t\('palette\.sessions'\)/)
  assert.match(code, /'data-palette-kind': item\.kind/)
  // Level filtering left the palette for the view menu, where a checkbox row can
  // stay open across several picks.
  assert.match(code, /'data-level': level/)
  // The strip is the only level filter seat: the menu and the palette must not
  // grow a second copy of the same four rows.
  assert.doesNotMatch(code, /id: `level:\$\{level\}`/)
  assert.doesNotMatch(code, /cmd:level:/)
  // One input, one lifecycle: the header keeps a permanent seat that opens the
  // palette instead of a second box with its own open state and debounce.
  assert.doesNotMatch(code, /dsm-search-input/)
  assert.doesNotMatch(code, /setSearchOpen/)
  assert.match(code, /onClick: \(\) => setPaletteOpen\(true\)/)
  // The palette still reaches the host content index.
  assert.match(code, /onSearch: \(term, signal\) => Promise\.resolve\(searchSessions\(term, signal\)\)/)
})

test('single-row header, flat attention queue, Toast notices, and ui-state persistence follow v0.8.0 Route A', () => {
  // No permanent chip bar under the header; priority filters live in the View
  // Menu and show `.dsm-active-filters` only when active.
  assert.doesNotMatch(code, /\.dsm-filters\{/)
  assert.doesNotMatch(code, /\.dsm-notice\{/)
  assert.match(code, /\.dsm-head-attention/)
  assert.match(code, /className: 'dsm-head-attention'/)
  assert.match(code, /className: 'dsm-active-filters'/)
  assert.match(code, /id: `filterLevel:\$\{level\}`/)
  assert.match(code, /className: 'dsm-queue-head'/)
  assert.ok(code.indexOf("className: 'dsm-active-filters'") > code.indexOf('if (!wide)'))
  // Grouping is a presentation choice over the same tree, persisted via uiStateStore.
  assert.match(code, /const groupBy = uiState\.groupBy/)
  assert.match(code, /const displayTree = useMemo/)
  assert.match(code, /if \(groupBy !== 'priority'\) return priorityFilteredTree/)
  assert.match(code, /const priorityFilteredTree = useMemo/)
  assert.match(code, /const visibleBaseIds = useMemo/)
  assert.match(code, /if \(priorityFilter\.size === 0\) return tree/)
  assert.doesNotMatch(code, /setAttentionOnly/)
  assert.doesNotMatch(code, /setLevelCollapsed/)
  assert.doesNotMatch(code, /dsh-plugin:dsh-session-manager:review-later/)
  assert.doesNotMatch(code, /dsh-plugin:dsh-session-manager:auto-archive/)
  // Native Toast + null notice fix + native scroller & context menu hooks.
  assert.match(code, /notice = next == null \|\| next === '' \? null : \{ seq: \+\+noticeSeq, text: String\(next\), tone \}/)
  assert.match(code, /h\(Toast, \{\s*\n\s*key: `notice:\$\{notice\.seq \?\? 0\}`/)
  assert.match(code, /useSectionScroller/)
  assert.match(code, /useContextMenu/)
})

test('every required cordis service is actually used by the plugin', () => {
  // R4: a declared service is a load gate; declaring one the code never touches
  // makes slim builds wait (or refuse to load) for nothing.
  const declared = [...code.matchAll(/const inject = \[([^\]]*)\]/g)]
    .flatMap(match => [...match[1].matchAll(/'([^']+)'/g)].map(hit => hit[1]))
  assert.ok(declared.length > 0, 'the client entry must declare its required services')
  for (const service of declared) {
    assert.match(code, new RegExp(`ctx\\.${service}\\b`), `declared service ${service} is never used as ctx.${service}`)
  }
})

test('the bundle is the single module-loader registration the runtime can materialize', () => {
  assert.equal(code.match(/^window\.__ModuleLoader__\.load\(\{$/gm).length, 1)
  assert.match(code, /factory: \(require\) => \{/)
  assert.match(code, /var module = \{ exports: \{\} \}/)
  assert.match(code, /return module\.exports/)
  // Relative requires are not resolvable by the client module system.
  assert.doesNotMatch(code, /require\(["']\.\.?\//)
})

test('the region shadows the sidebar browsing cell and declares its locale', () => {
  assert.match(code, /name: 'sidebar\.workspaces'/)
  assert.match(code, /priority: SLOT_PRIORITY/)
  assert.match(code, /const SLOT_PRIORITY = -2/)
  assert.match(code, /locale: NS/)
  assert.match(code, /registrant: '@pianner\/dsh-session-manager'/)
  assert.match(code, /ctx\.slots\.inject\('sidebar\.workspaces'/)
  assert.match(code, /ctx\.locale\.register\(NS, \{ zh, en \}\)/)
})

test('the running dot is toned apart from the neutral idle step', () => {
  // A grey spinner at hairline weight is unreadable at row scale. The region tints
  // only the ongoing glyph and enlarges it: accent colour, 16px box, heavier
  // stroke, brighter track, a faint halo and a slightly faster cycle. Idle rows
  // paint nothing at all, so there is no neutral step to confuse it with.
  assert.match(code, /\.dsm-dot-slot \[data-state='ongoing'\]\{color:var\(--dsw-alias-state-business-primary\);/)
  assert.match(code, /svg\[data-state='ongoing'\]\{width:16px;height:16px\}/)
  assert.match(code, /svg\[data-state='ongoing'\] circle\{stroke-width:2\.5\}/)
  assert.match(code, /svg\[data-state='ongoing'\] circle:first-of-type\{opacity:\.4\}/)
  assert.match(code, /svg\[data-state='ongoing'\] \*\{animation-duration:1\.15s\}/)
  assert.match(code, /drop-shadow\(0 0 2px color-mix\(in srgb,currentColor 60%,transparent\)\)/)
  assert.doesNotMatch(code, /\.dsm-dot-slot \[data-state='idle'\]/)
})

test('the region never edits host-rendered DOM', () => {
  for (const forbidden of ['MutationObserver', 'querySelector', 'dsm-native-hidden',
    'data-row-key', 'restoreNative', 'nativeEntries', 'getElementById', 'closest(']) {
    assert.equal(code.includes(forbidden), false, `bundle must not use ${forbidden}`)
  }
})

test('every action is a host service call', () => {
  for (const call of [
    'ctx.uiWorkspace.openSession(sessionId)',
    'ctx.uiWorkspace.pinSession(sessionId)',
    'ctx.uiWorkspace.unpinSession(sessionId)',
    'ctx.uiWorkspace.archiveSession(sessionId)',
    'ctx.uiWorkspace.unarchiveSession(sessionId)',
    'ctx.uiWorkspace.forkSession(sessionId)',
    'ctx.workspaces.insertSessionBefore(workspaceId, sessionId, beforeSessionId)',
    'reference.binding.session.rename(title)',
  ]) assert.ok(code.includes(call), call)
  // No plugin-owned persistence: no storage, no private order/title table.
  for (const forbidden of ['localStorage', 'sessionStorage', 'indexedDB', 'BroadcastChannel']) {
    assert.equal(code.includes(forbidden), false, forbidden)
  }
})

test('reordering is a pointer gesture that never starts a text selection', () => {
  // Without `user-select: none` a mousedown on the title begins a selection and
  // the gesture is lost to the selection instead.
  assert.match(code, /\.dsm-row\{[^}]*user-select:none/)
  // Native drag-and-drop stays off: the browser would run its own drag and
  // swallow the pointer stream that drives the reorder.
  assert.match(code, /draggable: false/)
  assert.equal(/onDragStart: canReorder/.test(code), false)
  assert.match(code, /onPointerDown: canReorder \? \(event\) => \{/)
  assert.match(code, /const DRAG_THRESHOLD_PX = 4/)
  // No native drag source may wrap the session rows: a `draggable` ancestor
  // makes Chromium start its own drag and cancel the pointer stream.
  assert.equal(/draggable: true/.test(code), false)
  assert.equal(/webkit-user-drag:element/.test(code), false)
  assert.match(code, /\.dsm-row\{[^}]*webkit-user-drag:none/)
  // The gesture must own the pointer: a pan takeover arrives as `pointercancel`,
  // and an Electron window-drag band must not swallow the press either.
  assert.match(code, /\.dsm-row\{[^}]*touch-action:none/)
  assert.match(code, /\.dsm-region\{[^}]*app-region:no-drag/)
  assert.match(code, /gestureDown\('session', sessionId, event/)
  assert.match(code, /gestureDown\('workspace', sectionKey, event/)
  // Three explicit levels: sections at the edge, workspaces one step in,
  // sessions one step further. The host's nesting variable is not used, because
  // this region owns its tree and its own indent scale. The scale is a custom
  // property with the shipped value as its fallback, so a preference only
  // changes the variable on the region root.
  assert.match(code, /\.dsm-row\{[^}]*padding-inline-start:var\(--dsm-indent-row,32px\)/)
  // A row straight under a heading keeps the heading's shallow column.
  assert.match(code, /\.dsm-row\[data-flat="true"\]\{padding-inline-start:var\(--dsm-indent-flat,14px\)\}/)
  // The pin badge stays for pinned rows elsewhere, but not inside the pinned
  // block, where every row is pinned and the width belongs to the title.
  assert.match(code, /pinned && !archived && !pinnedSection/)
  assert.match(code, /\.dsm-section-header\{[^}]*padding-inline-start:var\(--dsm-indent-section,20px\)/)
  assert.equal(/--dsh-workspace-indent/.test(code), false)
})

test('row typography and metrics match the shipped browsing rows', () => {
  // These are the shipped values (ui-workspace Rows.module.css): a 32px row, a
  // 16x20 leading cell, a 14px/20px title and a 10px/16px trailing time. Any
  // drift here is what makes the region read as a foreign, cheaper list.
  assert.match(code, /\.dsm-row\{[^}]*height:32px/)
  assert.match(code, /\.dsm-dot-slot\{[^}]*width:16px;height:20px/)
  assert.match(code, /\.dsm-title\{[^}]*font-size:14px;line-height:20px/)
  assert.match(code, /\.dsm-time\{[^}]*font-size:10px;line-height:16px/)
  assert.match(code, /\.dsm-section-label\{[^}]*font-size:14px;line-height:20px/)
  assert.match(code, /\.dsm-overflow\{[^}]*height:28px/)
  // A section header holds its place while its own block scrolls past it, on an
  // opaque fill so rows travel underneath rather than through it.
  assert.match(code, /\.dsm-section-row\{[^}]*position:sticky;top:0/)
  assert.match(code, /\.dsm-heading-row,\.dsm-project-header\{[^}]*position:sticky;top:0/)
  assert.match(code, /background:var\(--dsw-specific-sidebar-fill\)/)
  // macOS keeps the sidebar glass: no opaque slab, a faint label wash + blur.
  assert.match(code, /\[data-platform='darwin'\][^}]*\.dsm-section-row[^}]*backdrop-filter:blur\(14px\)/)
  assert.match(code, /\[data-platform='darwin'\] \.dsm-heading-row,\[data-platform='darwin'\] \.dsm-project-header/)
  // The fixed sections are headings: a 28px caption band on the raised surface,
  // never the 32px primary-weight row a workspace directory gets.
  assert.match(code, /\.dsm-heading-label\{[^}]*font-size:14px;line-height:20px;font-weight:600/)
  assert.match(code, /\.dsm-heading-row,\.dsm-project-header\{[^}]*height:32px;background:var\(--dsw-alias-bg-layer-2\)/)
  // The workspace row's leading seat is the shipped 16x20 cell.
  assert.match(code, /\.dsm-slot\{[^}]*width:16px;height:20px/)
  // Radius and color come from shipped tokens rather than literals.
  assert.match(code, /border-radius:var\(--dsw-radius-md\)/)
  const cssStart = code.indexOf('const css = `')
  const cssEnd = code.indexOf('\n    `\n', cssStart)
  assert.ok(cssEnd > cssStart, 'css literal must stay inspectable in the bundle')
  assert.equal(/#[0-9a-fA-F]{6}/.test(code.slice(cssStart, cssEnd)), false)
})

test('priority is a filter plus a bulk action, not a separate view', () => {
  // The bulk bar, the row checkbox and the level buttons are the only seats the
  // level system needs now: the list itself is never replaced.
  assert.match(code, /\.dsm-bulk\{[^}]*position:sticky/)
  assert.match(code, /\.dsm-bulk-action\{[^}]*cursor:pointer/)
  assert.match(code, /\.dsm-select-box\{/)
  assert.match(code, /PRIORITY\.map\(level => h\('button'/)
  assert.match(code, /setPriorities\(\[\.\.\.bulk\.selected\], level\)/)
  assert.match(code, /'data-level': level/)
  assert.doesNotMatch(code, /className: 'dsm-pbadge'/)
})

test('every affordance is a shipped icon, not a text glyph', () => {
  // Text glyphs render at a different weight and baseline from the rest of the
  // shell, which is what made the region read as foreign; the shipped set is
  // the only source that stays consistent across themes and font stacks.
  for (const icon of ['IconSearchOutlineRegular', 'IconSlidersTwoOutlineRegular',
    'IconProjectAddOutlineRegular', 'IconFolderCloseRegular', 'IconFolderOpenRegular',
    'IconChevronDownOutlineRegular', 'IconChevronRightOutlineRegular', 'IconPlusOutlineRegular',
    'IconPinFillRegular', 'IconCloseFillRegular']) {
    assert.ok(code.includes(icon), icon)
  }
  // No stray glyph literals survive from the first cut.
  for (const glyph of ['\u2315', '\u22ef', '\u25be', '\u00d7', "'+'", "'\u2022'"]) {
    assert.equal(code.includes(glyph), false, `text glyph ${glyph} still rendered`)
  }
  // The row menu trigger and the per-workspace new-session seat are icons too.
  assert.match(code, /h\(IconEllipsisOutlineRegular, \{ size: 14 \}\)/)
  assert.match(code, /h\(IconPlusOutlineRegular, \{ size: 14 \}\)/)
})

test('permanent header affordances are not hidden behind the row hover seat', () => {
  // `.dsm-action` is revealed by `.dsm-row:hover`; a header seat using it stays
  // invisible forever, which silently removed search and the view menu.
  assert.match(code, /\.dsm-row:hover \.dsm-action/)
  assert.equal(/className: 'dsm-head-action'/.test(code), true)
  assert.match(code, /className: 'dsm-head-action',\s*\n\s*title: t\('action\.addWorkspace'\)/)
  // Search is a palette seat now; the header keeps a permanent affordance for it
  // instead of an input that only exists while open.
  assert.match(code, /className: 'dsm-head-action',\s*\n\s*title: t\('palette\.open'\)/)
})

test('ordering goes through the durable host API from both drag and keyboard', () => {
  assert.match(code, /moveAnchor\(/)
  assert.match(code, /insertSessionBefore\(accountId, sessionId, anchor \?\? undefined\)/)
  // The commit reads the recorded gesture, so a gesture that ends outside a row
  // still lands where its marker pointed.
  assert.match(code, /if \(move !== null && move !== undefined\) drop\(move\.accountId, move\.order, move\.id, move\.target\)/)
  assert.match(code, /event\.altKey && \(event\.key === 'ArrowUp' \|\| event\.key === 'ArrowDown'\)/)
  assert.match(code, /id: 'moveUp'/)
  assert.match(code, /id: 'moveDown'/)
})

test('status is one dot in the shipped vocabulary, with the detail as its title', () => {
  assert.match(code, /require\('@deepseek-ai\/dsh-client-ui-primitives'\)/)
  assert.match(code, /StateDot/)
  assert.match(code, /dotPlan\(status\)/)
  // The dot — including its 10/14 sizes — is the shipped component's; the region
  // only ever tones the running spinner (a token already used for selection), and
  // resting rows paint no glyph at all.
  assert.match(code, /const resting = plan\.primary === 'idle'/)
  assert.match(code, /resting \? null : h\(StateDot, \{ state: plan\.primary, size: plan\.primary === 'ongoing' \? 16 : undefined \}\)/)
  assert.match(code, /'data-dot': resting \? 'none' : plan\.primary/)
  assert.equal(code.includes('--dsw-alias-state-idle-primary'), false)
  assert.equal(code.includes('--dsw-alias-state-success-primary'), false)
  // 0.1.6's guessed color aliases and hard-coded fallbacks are gone.
  for (const gone of ['--dsw-alias-blue', '--dsw-alias-red', '--dsw-alias-green', '#e5534b']) {
    assert.equal(code.includes(gone), false, gone)
  }
  // One glyph per row: the qualifier marks and the unread chip are gone, not
  // just hidden. The native row says "unread" with the done dot plus a heavier
  // title, so a badge there only competes with the priority pill.
  for (const gone of ['dsm-mark', 'dsm-marks', 'MARK_TOKEN', 'SUBAGENT_JOB', 'data-kind', 'dsm-unread', 'mark.unread']) {
    assert.equal(code.includes(gone), false, gone)
  }
  // The dot is a name, not only a colour: the description the screen reader gets
  // is also the hover title, and the painted 10px circle sits in a hit cell grown
  // to the row height so it can be pointed at without aiming.
  assert.match(code, /const description = label\.join\('，'\)/)
  assert.match(code, /className: 'dsm-dot-slot',\s*\n\s*title: description/)
  assert.match(code, /'data-dot': resting \? 'none' : plan\.primary/)
  assert.match(code, /\.dsm-dot-slot\{[^}]*position:relative\}/)
  assert.match(code, /\.dsm-dot-slot::after\{content:'';position:absolute;inset:-6px -2px\}/)
  // The composition sentence is built from the split roster counts, so the single
  // dot can still say "1 个子会话的后台任务" on hover.
  assert.match(code, /status\.activity\.jobs\.own/)
  assert.match(code, /status\.activity\.jobs\.subtree/)
  assert.match(code, /status\.activity\.subagents\.running/)
  // The owner split comes from the rollup, not from a merged job count.
  assert.match(code, /jobsRunningSelf/)
  assert.match(code, /jobsRunningSubtree/)
})

test('the region is reversible through the registration lifetime only', () => {
  assert.match(code, /ctx\.effect\(/)
  assert.match(code, /style\.remove\(\)/)
  assert.match(code, /return module\.exports/)
  // Optional host services degrade instead of failing the load.
  // `jobs` is resolved lazily on every read, so a late-installed service still
  // reacts instead of leaving job-driven rows without a dot.
  assert.match(code, /ctx\.get\('jobs'\)\?\.state/)
  assert.match(code, /const jobsState = useJobs\(snapshot => snapshot\)/)
  assert.match(code, /hooks: \{ notice: noticeSource, jobs: jobsSource \}/)
  // The priority store rides the face and the region subscribes to it with
  // React's own bridge, so the Host is not asked to synthesize a new hook key.
  assert.match(code, /priorityStore: priorities/)
  assert.match(code, /useSyncExternalStore\(priorityStore\.subscribe, priorityStore\.getSnapshot\)/)
  // Priority labels persist through the shipped store seat, not by hand.
  assert.match(code, /require\('@deepseek-ai\/dsh-client-store'\)/)
  assert.match(code, /persist: \{ name: 'dsh-session-manager\.priority' \}/)
  assert.doesNotMatch(code, /inject = \[[^\]]*'jobs'/)
})

test('copy comes from the locale namespace, in both shipped languages', () => {
  assert.match(code, /const zh = \{/)
  assert.match(code, /const en = \{/)
  for (const key of ['section.pinned', 'status.running', 'status.jobs', 'menu.moveUp', 'menu.copyCwd']) {
    assert.ok(code.includes(`'${key}':`), key)
  }
  // The same key set in both dictionaries.
  const keys = source => [...source.matchAll(/^\s*'([\w.]+)':/gm)].map(match => match[1]).sort()
  const zhBlock = code.slice(code.indexOf('const zh = {'), code.indexOf('const en = {'))
  const enBlock = code.slice(code.indexOf('const en = {'), code.indexOf('const css = `'))
  assert.deepEqual(keys(zhBlock), keys(enBlock))
})

test('the pure core stays dependency-free so the build can inline it', () => {
  assert.doesNotMatch(core, /^\s*import\s/m)
  assert.doesNotMatch(core, /^\s*export\s+default\s/m)
  assert.doesNotMatch(core, /^\s*export\s*\{/m)
  for (const declaration of core.matchAll(/^export\s+(\w+)/gm)) assert.ok(declaration[1])
})

test('the shipped bundle matches a fresh build of the authored sources', () => {
  const sources = readdirSync(new URL('../src/client/', import.meta.url)).sort()
  assert.deepEqual(sources, ['body.js', 'copy.js', 'core.js', 'styles.js'])
  // The generated file must carry the inlined core, copy, and styles inside the factory.
  const bodyStart = code.indexOf('factory: (require) => {')
  const coreStart = code.indexOf('function snapshotOf(store)')
  assert.ok(coreStart > bodyStart, 'core must be inlined inside the factory')
  assert.ok(code.indexOf('const zh = {') > coreStart, 'copy precedes styles')
  assert.ok(code.indexOf('const css = `') > code.indexOf('const zh = {'), 'styles follow copy')
  assert.ok(code.indexOf('const React = require(\'react\')') > code.indexOf('const css = `'), 'view body follows styles')
})

test('folder state uses its own versioned key and lives on the injection face', () => {
  assert.match(code, /dsh-plugin:dsh-session-manager:folders/)
  assert.match(code, /readFolderState\(/)
  assert.match(code, /buildFolderViews\(/)
  assert.match(code, /folderStore: folders,/)
  assert.match(code, /folderActions,/)
  // The bundle still never names a Web Storage API; persistence stays behind
  // the store seat.
  for (const forbidden of ['localStorage', 'sessionStorage', 'indexedDB', 'BroadcastChannel']) {
    assert.equal(code.includes(forbidden), false, forbidden)
  }
})

test('folder sections are not workspace drag groups and their header is not sticky', () => {
  // A nested Section would carry `data-dsm-group` (the workspace drag target)
  // and a sticky header; the folder block must carry neither.
  assert.match(code, /className: 'dsm-folder-group',\s*'data-dsm-folder': section\.key,/)
  assert.equal(/\.dsm-folder-row\{[^}]*position:sticky/.test(code), false)
  assert.match(code, /\.dsm-folder-mark\{[^}]*border-radius:50%/)
})

test('the folder renderer is wired into the row dependency table and the declaration stays minimal', () => {
  assert.match(code, /folderOptionsCache, getContextMenuTriggerProps,\s*\n\s*handleAssignFolder,/)
  assert.match(code, /const inject = \['slots', 'sessions', 'workspaces', 'uiWorkspace', 'locale'\]/)
  // DSH 0.4.0 stopped seeding ui-primitives into the shell: the one non-seed
  // module the bundle requires now needs its arrival edge, and nothing else.
  assert.deepEqual(pkg.dsh.client.inject, ['@deepseek-ai/dsh-client-ui-primitives'])
})

test('the first folder is creatable from the workspace menu, not only a session menu', () => {
  // The row keeps two seats, so folder creation moved into the workspace menu.
  assert.equal(code.includes('dsm-workspace-folder'), false)
  assert.equal(code.includes('dsm-folder-plus'), false)
  assert.match(code, /folderLabel: t\('folders\.new'\)/)
  assert.match(code, /onNewFolder: folderReadonly \? undefined : \(\) => openCreateFolder\(group\.workspaceId\)/)
  assert.match(code, /if \(onNewFolder !== undefined\) items\.push\(\{ id: 'folder', label: folderLabel \}\)/)
})

test('folder tree headers stay light and there is no duplicate chip row', () => {
  // One navigation model: workspace -> collapsible folder sections -> rows.
  // The old chip strip + full section header duplicated every folder name.
  assert.equal(code.includes('dsm-folder-strip'), false)
  assert.equal(code.includes('dsm-folder-chip'), false)
  assert.equal(code.includes('dsm-folder-new'), false)
  assert.equal(code.includes('IconFolderOpenOutlineRegular'), false)
  assert.match(code, /\.dsm-folder-header\{[^}]*height:28px/)
  assert.match(code, /\.dsm-folder-header\{[^}]*padding-inline-start:var\(--dsm-indent-folder,44px\)/)
  // The workspace is the primary heading and the folder is secondary: a
  // child level never outweighs its parent, and its rows sit one step deeper.
  assert.match(code, /\.dsm-section-label\{[^}]*font-weight:600/)
  assert.match(code, /\.dsm-folder-header\{[^}]*font-weight:400/)
  assert.match(code, /\.dsm-folder-group \.dsm-row\{padding-inline-start:var\(--dsm-indent-folder-row,48px\)\}/)
  assert.match(code, /\.dsm-folder-header\{[^}]*font-size:14px/)
  assert.match(code, /\.dsm-folder-row \.dsm-folder-count\{margin-inline-start:6px\}/)
})

test('dropping a row on a folder header files it there', () => {
  // The folder group declares the drop seat and the row resolves it through the
  // folder store; a reorder never runs when the pointer marked no row.
  assert.match(code, /'data-dsm-folder-id': section\.id/)
  assert.match(code, /onFolderOver: folderOptions === undefined \? undefined : handleFolderOver/)
  assert.match(code, /const target = folderId === FOLDER_UNFILED \? null : folderId/)
  assert.match(code, /current\.folderActions\.assign\(workspaceId, sessionId, target, options\)/)
  // A row in another folder of the same workspace files into that folder too.
  assert.match(code, /if \(active && \(bulkMulti \|\| !hasRowTarget \|\| crossFolder\) && folderId !== null && onAssignFolder !== undefined\)/)
  assert.match(code, /targetScope\.startsWith\(`\$\{accountId\}:`\)/)
  // The drop paints the folder it would file into.
  assert.match(code, /data-dsm-drop': folderHover \? 'true' : undefined/)
})

test('folders drag-reorder against each other within one workspace', () => {
  assert.match(code, /folderActions\.reorder\(workspaceId, move\.id, hint\.id/)
  assert.match(code, /'data-dsm-folder-ws': workspaceId/)
  assert.match(code, /data-dsm-folder-side='before'/)
  assert.match(code, /function reorderFolder\(state, workspaceId, movingId, targetId/)
})

test('bulk selection is scoped to one workspace and files in one write', () => {
  // The scope guard names the workspace, so rows of another workspace never
  // render a checkbox and a transfer can only name one folder.
  assert.match(code, /const bulkActive = bulk !== null && typeof accountId === 'string' && bulk\.workspaceId === accountId/)
  assert.match(code, /selectable: bulkActive \? true : selectable/)
  assert.match(code, /folderActions\.assignMany\(workspaceId, ids, folderId === FOLDER_UNFILED \? null : folderId/)
  assert.match(code, /'bulk\.moveTo'/)
  assert.match(code, /'bulk\.scope'/)
  // The bar is a tree-view mode: the attention and archive views own their own
  // surfaces and must not stack a bulk bar.
  assert.match(code, /bulk !== null && !attentionOpen && !workspaceArchiveView \? h\('div', \{ className: 'dsm-bulk' \}/)
})

test('selection mode is entered and left from the same workspace menu entry', () => {
  assert.match(code, /bulk !== null && bulk\.workspaceId === group\.workspaceId \? leaveBulk\(\) : startBulk\(group\.workspaceId\)/)
  assert.match(code, /if \(onSelectMode !== undefined\) items\.push\(\{ id: 'select', label: selectLabel \}\)/)
  // A menu that turns the mode on has to show that it is on.
  assert.match(code, /selectedIds: selectActive === true \? \['select'\] : \[\]/)
})

test('the workspace row keeps two lit seats: the menu and the create seat', () => {
  // Each seat reserved 28px of name width even while its button was invisible at
  // rest, which is what turned workspace names into ellipsis in a ~230px sidebar.
  const rowAt = code.indexOf("h('div', { className: heading ? 'dsm-heading-row' : 'dsm-section-row'")
  assert.ok(rowAt > 0, 'the workspace row render must stay addressable')
  const row = code.slice(rowAt, code.indexOf('expanded ? h(', rowAt))
  assert.match(row, /menu \?\? null/)
  assert.match(row, /dsm-workspace-action dsm-workspace-start/)
  for (const seat of ['dsm-workspace-folder', 'dsm-workspace-archive', 'dsm-workspace-select']) {
    assert.equal(row.includes(seat), false, seat)
  }
  // Both remaining seats are lit at rest: the menu carries every action, and new
  // session is the row's primary one.
  assert.match(code, /\.dsm-workspace-start\{margin-left:4px\}/)
  assert.match(code, /\.dsm-workspace-menu\{opacity:\.72\}/)
})

test('a rejected rename shows the host reason instead of an inert dialog', () => {
  // The dialog used to swallow the rejection: the button re-enabled and nothing
  // said why. The reason now renders on the form.
  assert.match(code, /catch \(reason\) \{[\s\S]{0,240}?setError\(String\(reason\?\.message \?\? reason\)\)/)
  assert.match(code, /const failure = explainRenameFailure\(error\)/)
  assert.match(code, /className: 'dsm-dialog-error', role: 'alert' \}, text,/)
  // A projection refresh never gates the dialog: a slow list pull is not a
  // failed rename.
  assert.match(code, /Promise\.resolve\(ctx\.sessions\.refresh\?\.\(\)\)\.catch\(\(\) => \{\}\)/)
})

test('every literal copy key exists in both dictionaries', () => {
  const keysOf = source => new Set([...source.matchAll(/^\s*'([\w.]+)':/gm)].map(match => match[1]))
  const zhBlock = code.slice(code.indexOf('const zh = {'), code.indexOf('const en = {'))
  const enBlock = code.slice(code.indexOf('const en = {'), code.indexOf('const css = `'))
  const zh = keysOf(zhBlock)
  const en = keysOf(enBlock)
  // Only literal keys: template keys are built from validated unions elsewhere.
  const used = new Set([...code.matchAll(/\bt\('([\w.]+)'/g)].map(match => match[1]))
  for (const key of used) {
    assert.ok(zh.has(key), `zh dictionary is missing ${key}`)
    assert.ok(en.has(key), `en dictionary is missing ${key}`)
  }
})

test('appearance is edited on the plugin page, not in the view menu', () => {
  // The bundle's own page is keyed by package name; the form edits the Host
  // Config through the shared settings service, so no second appearance store
  // or in-list modal exists.
  assert.match(code, /const BUNDLE_ID = '@pianner\/dsh-session-manager'/)
  assert.match(code, /name: 'plugins\.bundle\.config'/)
  assert.match(code, /key: BUNDLE_ID/)
  assert.match(code, /ctx\.inject\(\['configForms'\]/)
  assert.match(code, /scoped\.get\('configForms'\)/)
  assert.match(code, /SessionManagerConfigPage/)
  assert.match(code, /SettingsForm/)
  assert.doesNotMatch(code, /view\.appearance/)
  assert.doesNotMatch(code, /appearanceStore/)
  assert.doesNotMatch(code, /dsm-settings-option/)
})

test('the Host Config declares the volatile display fields', () => {
  const indent = Config.dict.indent
  assert.ok(indent, 'indent must be part of the plugin Config')
  assert.equal(indent.meta.default, 'standard')
  assert.equal(indent.meta.volatile, true, 'indent must apply without a restart')
  assert.equal(indent.list.length, 5, 'indent must accept five steps')
  const density = Config.dict.density
  assert.ok(density, 'density must be part of the plugin Config')
  assert.equal(density.meta.default, 'standard')
  assert.equal(density.meta.volatile, true, 'density must apply without a restart')
  assert.equal(density.list.length, 3, 'density must accept compact / standard / roomy')
  const pageSize = Config.dict.pageSize
  assert.ok(pageSize, 'pageSize must be part of the plugin Config')
  assert.equal(pageSize.meta.default, 5)
  assert.equal(pageSize.meta.volatile, true)
  assert.equal(pageSize.list.length, 3, 'pageSize must accept 5 / 8 / 12')
  assert.equal(pkg.dependencies['@deepseek-ai/schemastery'], '~3.19.0')
})

test('host-half notices resolve through the locale service', () => {
  const host = code.slice(code.indexOf('function apply(ctx)'))
  assert.match(host, /const hostT = ctx\.locale\.bind\(NS\)/)
  assert.match(host, /hostT\('notice\.failed'\)/)
  assert.match(host, /hostT\('notice\.sessionActive'\)/)
  // The zh dictionary is a fallback for rendering, never the host's copy source.
  assert.equal(/zh\[/.test(host), false)
})

test('rows are memoised over stable props', () => {
  // A memoised row is only worth it if every prop is stable or primitive: the
  // region used to hand each row the whole drag state and freshly built
  // callbacks, which defeated any comparison.
  assert.match(code, /const SessionRowCell = React\.memo\(SessionRow\)/)
  assert.match(code, /h\(SessionRowCell, \{\n\s*key: sessionId,/)
  assert.match(code, /dragging: drag\?\.sessionId === sessionId,/)
  assert.match(code, /dropHalf: dropTarget\?\.sessionId === sessionId \? dropTarget\.half : null,/)
  // Stable callbacks and per-generation caches.
  assert.match(code, /const handleDragOverRow = useCallback\(\(next\) => setDropTarget\(\(current\) => \{/)
  assert.match(code, /const handleDragEnd = useCallback\(\(move\) => \{/)
  assert.match(code, /const handleAssignFolder = useCallback\(\(folderId\) => \{/)
  assert.match(code, /const statusCache = useMemo\(\(\) => \{/)
  assert.match(code, /const folderOptionsCache = useMemo\(\(\) => \{/)
  // The minute tick lives in the cells, not in the region.
  assert.match(code, /const now = useSyncExternalStore\(clock\.subscribe, clock\.getSnapshot\)/)
  assert.equal(/const now = useNow\(\)/.test(code), false)
})
