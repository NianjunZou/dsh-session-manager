/**
 * Exact-source alignment lane.
 *
 * Every host touchpoint this plugin depends on — declared client inject rows,
 * peer ranges, the slot it occupies, the services it calls, the primitives it
 * renders, the standard hooks it reads and the state tokens it paints with — is
 * checked against a real DSH checkout. It is the only lane that can distinguish
 * "our tests pass" from "we are aligned with the release we claim".
 *
 * It is opt-in and self-skipping: the repository stays self-contained, and the
 * lane runs where a checkout exists.
 *
 *   DSH_SOURCE=~/deepseek-harness npm test
 *
 * Without `DSH_SOURCE` the lane reports itself skipped, so an unverified claim
 * is visible instead of silently green.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const source = process.env.DSH_SOURCE ? resolve(process.env.DSH_SOURCE) : undefined
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const code = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8')

/**
 * The DSH release this lane is pinned to. Bump it together with the README
 * compatibility note whenever the maintained baseline moves; the lane verifies
 * one release at a time by design.
 */
const RELEASE = process.env.DSH_RELEASE ?? '0.4.0-rc.1'

/** The host range the manifest and every DSH peer must carry. */
const RANGE = '>=0.3.0-rc.1 <0.5.0-0'

const skip = source === undefined
  ? 'set DSH_SOURCE=<dsh checkout> to run the exact-source alignment lane'
  : false

/** Read one file under the checkout. */
const read = relative => readFileSync(join(source, relative), 'utf8')

/** Concatenate every file matching a predicate under a checkout subtree. */
function scan(relativeDir, predicate = () => true) {
  const root = join(source, relativeDir)
  if (!existsSync(root)) return ''
  const out = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      if (entry === 'node_modules' || entry === 'lib' || entry === 'tests') continue
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) walk(full)
      else if (predicate(entry)) out.push(readFileSync(full, 'utf8'))
    }
  }
  walk(root)
  return out.join('\n')
}

/** Every workspace package in the checkout, as `name -> package.json`. */
function workspacePackages() {
  const packages = new Map()
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      if (entry === 'node_modules' || entry.startsWith('.')) continue
      const full = join(dir, entry)
      if (!statSync(full).isDirectory()) continue
      const manifest = join(full, 'package.json')
      if (existsSync(manifest)) {
        try {
          const parsed = JSON.parse(readFileSync(manifest, 'utf8'))
          if (parsed.name) packages.set(parsed.name, { path: full, manifest: parsed })
        } catch { /* a malformed manifest is not this lane's business */ }
      }
      walk(full)
    }
  }
  for (const top of ['packages', 'apps', 'vendor']) {
    const dir = join(source, top)
    if (existsSync(dir)) walk(dir)
  }
  return packages
}

/**
 * Compare two DSH release strings with semver precedence: numeric core first,
 * then dot-separated prerelease identifiers, where a release outranks its own
 * prereleases and a numeric identifier ranks below an alphanumeric one.
 *
 * The lane only needs `>=lower <upper`, so it stays independent of whatever the
 * checkout happens to have installed.
 */
function compareReleases(a, b) {
  const parse = (value) => {
    const [core, prerelease = ''] = value.split('-', 2)
    return {
      core: core.split('.').map(Number),
      prerelease: prerelease === ''
        ? []
        : prerelease.split('.').map((id) => (/^\d+$/.test(id) ? Number(id) : id)),
    }
  }
  const left = parse(a)
  const right = parse(b)
  for (let index = 0; index < Math.max(left.core.length, right.core.length); index += 1) {
    const delta = (left.core[index] ?? 0) - (right.core[index] ?? 0)
    if (delta !== 0) return Math.sign(delta)
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return Math.sign(right.prerelease.length - left.prerelease.length)
  }
  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index += 1) {
    const one = left.prerelease[index]
    const other = right.prerelease[index]
    if (one === undefined || other === undefined) return one === undefined ? -1 : 1
    if (one === other) continue
    const oneNumeric = typeof one === 'number'
    const otherNumeric = typeof other === 'number'
    if (oneNumeric && otherNumeric) return Math.sign(one - other)
    if (oneNumeric !== otherNumeric) return oneNumeric ? -1 : 1
    return one < other ? -1 : 1
  }
  return 0
}

/** Test one `>=lower <upper` range the way the DSH runtime reads it. */
function inRange(version, lower, upper) {
  return compareReleases(version, lower) >= 0 && compareReleases(version, upper) < 0
}

test('the claimed DSH release is the checkout under test', { skip }, () => {
  // The declared range must *cover* the release we verified against.
  const range = pkg.peerDependencies['@deepseek-ai/dsh-client-ui-slots']
  assert.equal(range, RANGE)
  const slots = workspacePackages().get('@deepseek-ai/dsh-client-ui-slots')
  assert.ok(slots, 'the checkout must contain the slots package')
  assert.equal(slots.manifest.version, RELEASE)
  // A range that covers the release must also be the version we write down.
  assert.match(pkg.peerDependencies['@deepseek-ai/dsh-client-ui-slots'], /0\.3\.0-rc\.1/)
})

test('every declared client inject row resolves to a real package', { skip }, () => {
  const packages = workspacePackages()
  for (const name of pkg.dsh.client.inject) {
    assert.ok(packages.has(name), `dsh.client.inject lists ${name}, which no workspace package provides`)
  }
  // The placeholder that never existed must stay gone.
  assert.equal(packages.has('@deepseek-ai/dsh-client-runtime'), false)
})

test('every peer range accepts the checkout it claims to support', { skip }, () => {
  const packages = workspacePackages()
  for (const [name, range] of Object.entries(pkg.peerDependencies)) {
    if (name === 'react' || name === 'react-dom') continue
    const found = packages.get(name)
    assert.ok(found, `peer ${name} is not a workspace package`)
    if (name === '@deepseek-ai/cordis') {
      // Cordis versions on its own line; the DSH packages share the release.
      assert.match(found.manifest.version, /^4\./, 'cordis major moved')
      continue
    }
    assert.equal(found.manifest.version, RELEASE, `${name} version moved`)
    assert.equal(range, RANGE, `${name} range changed`)
  }
})

test('the occupied cell is still a single root slot the shipped browser fills', { skip }, () => {
  const sidebar = read('packages/client/ui-sidebar/src/client/contract/slots.ts')
  // The declaration may be written on one line or across several, so read the
  // entry body instead of matching a layout.
  const start = sidebar.search(/['"]sidebar\.workspaces['"]:\s*\{/)
  assert.notEqual(start, -1, 'ui-sidebar no longer declares sidebar.workspaces')
  const body = sidebar.slice(sidebar.indexOf('{', start) + 1)
  const declaration = body.slice(0, body.indexOf('}'))
  assert.match(declaration, /kind:\s*'single'/, 'the cell stopped being a single occupant')
  assert.match(declaration, /scope:\s*'root'/, 'the cell stopped being shell-scoped')
  const workspace = read('packages/client/ui-workspace/src/client/index.ts')
  assert.match(workspace, /ctx\.slots\.register\(\s*\{\s*name: 'sidebar\.workspaces'/)
  // Our registration must shadow it, and must not collide with the other
  // published occupant of the same cell.
  assert.match(code, /const SLOT_PRIORITY = -2/)
})

test('the child slots we intentionally orphan still exist where we say they do', { skip }, () => {
  const workspace = read('packages/client/ui-workspace/src/client/index.ts')
  for (const child of ['sidebar.workspaces.session.menu.item', 'sidebar.workspaces.session.row.action']) {
    assert.ok(workspace.includes(child), `${child} is no longer declared by ui-workspace`)
  }
  const workspaceContract = read('packages/client/ui-workspace/src/client/contract/slots.ts')
  for (const child of ['sidebar.session.row.leading', 'sidebar.session.row.hover']) {
    assert.ok(workspaceContract.includes(child), `${child} is no longer declared by ui-workspace`)
  }
  // A shadowing entry cannot re-declare them: the registry throws on a child
  // that is already declared, which is why the README documents the orphaning.
  const slots = read('packages/client/ui-slots/src/client/index.ts')
  assert.match(slots, /is already declared \(by/)
})

test('every host service method we call exists with the arity we use', { skip }, () => {
  // The `uiWorkspace` actions live on the client service class, not on the
  // workspace-controller facade.
  const navigation = read('packages/client/ui-workspace/src/client/navigation.ts')
  for (const method of ['openSession', 'pinSession', 'unpinSession', 'archiveSession',
    'unarchiveSession', 'forkSession']) {
    assert.ok(navigation.includes(`${method}(`), `uiWorkspace.${method} is gone`)
  }
  const service = read('packages/api/workspace-controller/src/client/service.ts')
  assert.match(service, /insertSessionBefore\(\s*workspaceId: WorkspaceId,\s*sessionId: SessionId,\s*beforeSessionId\?: SessionId,?\s*\): Promise<WorkspaceView>/)
  // The directory flow is a service call, so owning the region does not cost it.
  assert.match(navigation, /pickDirectory\(\): Promise<string \| null>/)
  const controller = read('packages/api/workspace-controller/src/client/service.ts')
  assert.match(controller, /create\(input: \{ path: string \}\): Promise<WorkspaceView>/)
  // Renaming a workspace is a service call too: title ownership (blank,
  // duplicate) stays in the Host, and the dialog awaits it so the reason can be
  // shown instead of closing on a write the list never received.
  assert.match(controller, /rename\(workspaceId: WorkspaceId, title: string\): Promise<WorkspaceView>/)
  assert.match(code, /ctx\.workspaces\.rename\(workspaceId, title\)/)
  // Search and paging read two published facts: the bounded host search stream
  // (0.4.0-alpha.2+ replaced unary `search`) and the result cap the browser must honour.
  const sessionService = read('packages/api/session-controller/src/client/sessions/service.ts')
  assert.match(sessionService, /searchStream\(\s*request: SessionSearchStreamRequest,\s*signal: AbortSignal,?\s*\): AsyncIterable<SessionSearchFrame>/)
  assert.match(sessionService, /readonly searchResultLimit = SESSION_SEARCH_RESULT_LIMIT/)
  const sessionTypes = read('packages/api/session-controller/src/types.ts')
  assert.match(sessionTypes, /export interface SessionSearchItem \{[\s\S]*?sessionId: SessionId[\s\S]*?(?:readonly )?snippet: string/)
  // The generation-scoped accessor is generic, hence `using<T>(`.
  const sessions = read('packages/api/session-controller/src/client/sessions/service.ts')
  assert.match(sessions, /async using<T>\(/)
  assert.match(code, /reference\.binding\.session\.rename\(title\)/)
})

test('the hooks and primitives we bind are still exported', { skip }, () => {
  const primitives = read('packages/client/ui-primitives/src/client/index.ts')
  for (const exported of ['StateDot', 'Menu', 'MenuSurface', 'Modal', 'Button', 'Input', 'Switch', 'SegmentedControl', 'Pill', 'Tag', 'SettingsForm', 'Toast', 'writeClipboard']) {
    assert.ok(new RegExp(`export \\{[^}]*\\b${exported}\\b`).test(primitives), `${exported} is gone`)
  }
  const stateDot = read('packages/client/ui-primitives/src/client/StateDot.tsx')
  assert.match(stateDot, /export type StateDotState = 'done' \| 'warning' \| 'ongoing' \| 'error' \| 'idle'/)
  const session = read('packages/client/ui-session/src/client/index.ts')
  assert.ok(session.includes('useSessions'), 'useSessions is no longer published by ui-session')
  // 0.2.3-alpha.2 moved the status table (and its root hook) into ui-session-status.
  const statusClient = read('packages/client/ui-session-status/src/client/index.ts')
  for (const hook of ['useSessionStatus', 'sessionStatus']) {
    assert.ok(statusClient.includes(hook), `${hook} is no longer published by ui-session-status`)
  }
  const workspace = read('packages/client/ui-workspace/src/client/index.ts')
  assert.match(workspace, /useWorkspaces: SnapshotSelectorHook<WorkspaceSnapshot>/,
    'useWorkspaces is no longer published by ui-workspace')
})

test('the sidebar foot seat still tells its occupant how wide the sidebar is', { skip }, () => {
  // The labeled takeover button is only legitimate while the owner hands the
  // occupant the column state; without it the rail would try to render text.
  const sidebar = read('packages/client/ui-sidebar/src/client/SidebarRoot.tsx')
  assert.match(sidebar, /renderSlot\('sidebar\.footer\.action', \{ wide \}\)/)
  const contract = read('packages/client/ui-sidebar/src/client/contract/slots.ts')
  const start = contract.indexOf('interface SidebarFooterActionOwnerProps')
  assert.notEqual(start, -1, 'the footer seat stopped declaring its owner props')
  const body = contract.slice(start, contract.indexOf('}', start))
  assert.match(body, /wide: boolean/, 'the footer occupant no longer learns the sidebar width')
})

test('the state tokens we paint with are the ones the primitives define', { skip }, () => {
  const css = read('packages/client/ui-primitives/src/client/StateDot.module.css')
  for (const token of ['state-success-primary', 'state-warn-primary', 'state-error-primary', 'state-idle-primary']) {
    assert.ok(css.includes(`--dsw-alias-${token}`), `${token} is no longer used by StateDot`)
  }
  // The row paints no state colour of its own for the dot any more: the status
  // dot is the shipped component, and the only state tokens the bundle still
  // names are the ones it paints itself (drag insertion line, notice border).
  for (const token of ['--dsw-alias-state-business-primary', '--dsw-alias-state-warn-primary']) {
    assert.ok(code.includes(token), token)
  }
  // Whatever the theme defines, any mark colour we might reintroduce must exist.
  const tokens = scan('packages/client', name => name.endsWith('.css'))
  for (const token of ['--dsw-alias-state-business-primary', '--dsw-alias-state-warn-secondary',
    '--dsw-alias-state-error-secondary']) {
    assert.ok(tokens.includes(token), `${token} is not defined anywhere in the client styles`)
  }
})

test('the status and projection fields we read are still published', { skip }, () => {
  const status = read('packages/client/ui-session-status/src/client/status.ts')
  for (const field of ['running', 'pendingInteraction', 'completionUnread']) {
    assert.ok(status.includes(field), `SessionStatus.${field} is gone`)
  }
  const summary = read('packages/api/session-controller/src/client/sessions/service.ts')
  for (const field of ['displayTitle', 'parentId', 'retainedBy', 'updatedAt', 'projectionsBySession']) {
    assert.ok(summary.includes(field), `SessionSummary.${field} is gone`)
  }
  const projection = read('packages/subagent/subagent/src/projection-types.ts')
  assert.match(projection, /subagentCatalog: SubagentCatalogEntry\[\]/)
  assert.match(projection, /subagentTiming: SubagentTimingProjection/)
  assert.match(projection, /lastTurnCompleted\?: boolean/)
  for (const mode of ['one-shot', 'external', 'continuable', 'unknown']) {
    assert.ok(projection.includes(`mode: '${mode}'`), `subagent mode ${mode} is gone`)
  }
})

test('the job roster shape we fold is unchanged', { skip }, () => {
  const view = read('packages/jobs/jobs/src/view.ts')
  assert.match(view, /export type JobStatus = 'running' \| 'stopping' \| 'completed' \| 'killed' \| 'failed'/)
  for (const field of ['readonly id', 'readonly label', 'readonly owner', 'readonly status', 'readonly progress', 'readonly detail']) {
    assert.ok(view.includes(field), `JobView.${field} is gone`)
  }
  // The roster is read exactly the way the shipped jobs surface reads it.
  // `ctx.jobs` is installed by the job controller's client half; that package
  // must therefore arrive before this plugin's factory.
  const jobController = read('packages/api/job-controller/src/client/index.ts')
  assert.match(jobController, /installs `ctx\.jobs`/)
  const jobsClient = read('packages/client/ui-jobs/src/client/index.ts')
  assert.match(jobsClient, /inject = \[\s*'jobs'/)
  assert.match(jobsClient, /hooks: \{ jobs: ctx\.jobs\.state \}/)
  // 0.3.0 renamed the jobs surface from JobsSection to JobActivityViews; the
  // roster is still folded the same way, so the lane reads the new file.
  const jobList = read('packages/client/ui-jobs/src/client/JobActivityViews.tsx')
  // 0.3.0 added the roster lookup's optional chain and a per-row filter; what
  // this lane locks is the source of the rows, not the downstream projection.
  assert.match(jobList, /useJobs\(state => state\.rows\[sessionId\]/)
  // The roster is materialized per watched session, so a surface that folds
  // `rows` without opening a watch sees an empty roster forever. 0.3.0 moved the
  // shipped watch into the surface's subscribe callback; the call the plugin
  // makes is still the same one.
  assert.match(jobsClient, /jobs\.watchRows\(sessionId\)/)
  // 0.3.0 dropped the `watchRows` re-export from the ui-jobs client surface; the
  // call above and the service signature below are what the plugin depends on.
  assert.match(read('packages/api/job-controller/src/client/service.ts'),
    /watchRows\(sessionId: SessionId\): \(\) => void/)
  assert.match(code, /jobsSnapshot\?\.rows/)
})

test('the locale registration shape we use is the documented one', { skip }, () => {
  const locale = read('packages/client/locale/src/client/index.ts')
  assert.match(locale, /register\(/)
  assert.match(code, /ctx\.locale\.register\(NS, \{ zh, en \}\)/)
  assert.match(code, /locale: NS/)
})

test('the desktopFiles Remote we use for reveal is still published', { skip }, () => {
  // DSH 0.4.0 removed the Session Remote's openWorkspacePath/canOpenWorkspacePath;
  // desktopFiles is the maintained path opener on both supported host lines.
  const desktop = read('packages/api/workspace-files/src/desktop-files.ts')
  assert.match(desktop, /@Remote\s+canOpen\(\): boolean/)
  assert.match(desktop, /@Remote\s+async open\(/)
  assert.match(code, /ctx\.inject\(\['remote', 'remote:desktopFiles'\]/)
  assert.match(code, /desktopFiles\.canOpen\(\)/)
  assert.match(code, /desktopFiles\.open\(\{ path, action: 'reveal' \}\)/)
})

test('the folder design host assumptions still hold', { skip }, () => {
  const menu = read('packages/client/ui-primitives/src/client/Menu.tsx')
  assert.match(menu, /submenu\?: readonly MenuEntry\[\]/)
  const icons = read('packages/client/ui-primitives/src/client/icons/index.tsx')
  for (const icon of ['IconCheckOutlineRegular', 'IconFolderOpenOutlineRegular']) {
    assert.ok(icons.includes(icon), `${icon} is gone`)
  }
  const store = read('packages/client/store/src/client/index.ts')
  assert.match(store, /persist\?: \{ name: string \}/)
  assert.match(store, /localStorage\.setItem\(name, JSON\.stringify\(state\)\)/)
  const compatibility = read('packages/boot/app-boot/src/plugin-compatibility.ts')
  assert.match(compatibility, /includePrerelease: true/)
})

test('the native row seats this plugin forwards still exist with the same kinds', { skip }, () => {
  // The occupant declares these children itself (0.2.3-alpha.2), so a rename or
  // kind change in the checkout means every foreign contribution stops mounting.
  const contract = read('packages/client/ui-workspace/src/client/contract/slots.ts')
  const expected = [
    ['sidebar.session.row.leading', /inline: true/],
    ['sidebar.session.row.trailing', /inline: true/],
    ['sidebar.session.row.hover', null],
    ['sidebar.workspaces.session.row.action', null],
  ]
  for (const [seat, extra] of expected) {
    const at = contract.indexOf(`'${seat}': { kind: 'list'`)
    assert.notEqual(at, -1, `${seat} is no longer a list seat in ui-workspace`)
    if (extra !== null) {
      const body = contract.slice(at, at + 200)
      assert.match(body, extra, `${seat} lost its inline declaration`)
    }
  }
})

test('native section scroller and context menu hooks we bind still match the shell', { skip }, () => {
  const sidebarContract = read('packages/client/ui-sidebar/src/client/contract/slots.ts')
  assert.match(sidebarContract, /readonly bindScrollerRef: RefCallback<HTMLElement>/)
  assert.match(sidebarContract, /readonly useSectionScroller: UseSectionScroller/)
  const menuTrigger = read('packages/client/ui-context-menu/src/client/trigger.ts')
  assert.match(menuTrigger, /getTriggerProps\(/)
  const workspaceSlots = read('packages/client/ui-workspace/src/client/contract/slots.ts')
  assert.match(workspaceSlots, /workspace:\s*\{\s*readonly workspaceId: WorkspaceId;\s*readonly path: string;\s*readonly displayTitle: string\s*\}/)
})

test('the peer range covers the checkout and excludes the next minor prerelease', { skip }, () => {
  const range = pkg.peerDependencies['@deepseek-ai/dsh-client-ui-slots']
  // The repository uses the two-clause form; assert that shape before reading it
  // so an unexpected range fails here instead of being silently mis-evaluated.
  const bounds = /^>=(\S+) <(\S+)$/.exec(range)
  assert.ok(bounds, `unexpected peer range shape: ${range}`)
  const [, lower, upper] = bounds
  assert.equal(inRange(RELEASE, lower, upper), true, `${RELEASE} must satisfy ${range}`)
  assert.equal(inRange('0.3.0-alpha.0', lower, upper), false, 'a prerelease below the baseline must stay out')
  assert.equal(inRange('0.5.0-alpha.0', lower, upper), false, 'the next minor prerelease must stay out')
})
