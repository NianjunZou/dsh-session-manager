/**
 * Contract lane: evaluate the shipped bundle the way the client module system
 * does, then drive the registered region with fake host services.
 *
 * This replaces the previous DOM-projection browser lane. The projection is gone,
 * so what needs proving changed: the registration shape, that the injected
 * actions reach the Host services with Host identities, that a drag and a
 * keyboard move both resolve to `insertSessionBefore`, and that the rendered
 * tree carries one row per visible session with the expected status marks.
 *
 * React, the primitives and the DOM are stubbed to the minimum the bundle
 * touches. The stub keeps real per-instance state and re-renders on demand, so
 * the drag path (which legitimately holds its in-flight source in component
 * state) is exercised for real rather than short-circuited.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const bundle = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8')

/**
 * Minimal but stateful `react` stand-in: enough to render one tree, dispatch
 * handlers, re-render, and collect effect cleanups.
 * @returns {object} the stub plus its render driver.
 */
function createReact() {
  const instances = []
  let cursor = 0
  let effects = []
  let current = null

  const hook = () => current

  function walk(element) {
    if (element === null || element === undefined || element === false) return null
    if (typeof element === 'string' || typeof element === 'number') return String(element)
    if (typeof element.type === 'function') {
      const slot = cursor++
      const existing = instances[slot]
      const instance = existing && existing.type === element.type
        ? existing
        : (instances[slot] = { type: element.type, cursor: 0, refCursor: 0, state: [], refs: [], effectCursor: 0 })
      instance.cursor = 0
      instance.refCursor = 0
      instance.effectCursor = 0
      const previous = current
      current = instance
      const rendered = element.type(element.props)
      current = previous
      return walk(rendered)
    }
    const footerChildren = element.props.footer === undefined
      ? []
      : (Array.isArray(element.props.footer) ? element.props.footer : [element.props.footer]).map(walk).filter(Boolean)
    return {
      type: element.type,
      props: { ...element.props, footer: footerChildren },
      children: [...element.props.children.map(walk).filter(Boolean), ...footerChildren],
    }
  }

  return {
    // The lane renders through its own hook shim; memo is an optimization only,
    // so it stays an identity wrapper here (the browser harness uses real React).
    memo(component) { return component },
    createElement(type, props, ...children) {
      return {
        type,
        props: { ...(props || {}), children: children.flat().filter(child => child !== null && child !== undefined && child !== false) },
      }
    },
    useState(initial) {
      const instance = hook()
      const index = instance.cursor++
      if (!(index in instance.state)) instance.state[index] = typeof initial === 'function' ? initial() : initial
      return [instance.state[index], (next) => {
        instance.state[index] = typeof next === 'function' ? next(instance.state[index]) : next
      }]
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      subscribe(() => {})
      return getSnapshot()
    },
    useEffect(effect, deps) {
      const instance = hook()
      const index = instance.effectCursor++
      const previous = instance.effectDeps?.[index]
      const changed = previous === undefined || deps === undefined
        || deps.length !== previous.length
        || deps.some((value, at) => !Object.is(value, previous[at]))
      if (!changed) return
      instance.effectDeps = instance.effectDeps || []
      instance.effectCleanups = instance.effectCleanups || []
      // React runs the previous cleanup before the next effect body; without
      // that, a listener removed only by its cleanup would look permanent.
      const prior = instance.effectCleanups[index]
      if (typeof prior === 'function') prior()
      instance.effectCleanups[index] = undefined
      instance.effectDeps[index] = deps
      // The wrapper has to *return* the cleanup: a block body alone swallowed it,
      // so `render()` never collected one and no lane could prove an unmount
      // releases what it opened.
      effects.push(() => {
        instance.effectCleanups[index] = effect()
        return instance.effectCleanups[index]
      })
    },
    useMemo(compute) { return compute() },
    useCallback(fn) { return fn },
    useRef(initial = null) {
      const instance = hook()
      const index = instance.refCursor++
      if (!(index in instance.refs)) instance.refs[index] = { current: initial }
      return instance.refs[index]
    },
    render(Component, props) {
      cursor = 0
      effects = []
      const tree = walk(this.createElement(Component, props))
      const cleanups = []
      for (const effect of effects) {
        const cleanup = effect()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
      }
      return { tree, cleanups }
    },
  }
}

/** Evaluate the shipped bundle and capture its registration. */
function loadBundle() {
  const react = createReact()
  let registration = null
  const styleEl = { setAttribute() {}, remove() { this.removed = true }, textContent: '' }
  const documentListeners = new Set()
  const windowListeners = new Map()
  const clipboardWrites = []
  const sandbox = {
    console,
    navigator: { clipboard: { writeText: async (text) => { clipboardWrites.push(text) } } },
    document: {
      head: { append: () => {} },
      createElement: () => styleEl,
      addEventListener: (type) => { documentListeners.add(type) },
      removeEventListener: (type) => { documentListeners.delete(type) },
    },
    AbortController,
    queueMicrotask,
    window: {
      setInterval: () => 1,
      clearInterval: () => {},
      // The search input is debounced; the lane runs the callback immediately so
      // one render is one request.
      setTimeout: (callback) => { callback(); return 1 },
      clearTimeout: () => {},
      addEventListener(type, listener) {
        const bucket = windowListeners.get(type) ?? new Set()
        bucket.add(listener)
        windowListeners.set(type, bucket)
      },
      removeEventListener(type, listener) { windowListeners.get(type)?.delete(listener) },
      __ModuleLoader__: { load(options) { registration = options } },
    },
  }
  sandbox.globalThis = sandbox
  runInNewContext(bundle, sandbox)
  assert.ok(registration, 'the bundle must register with the module loader')
  const exports = registration.factory(spec => {
    if (spec === 'react') return react
    if (spec === '@deepseek-ai/dsh-client-ui-primitives') {
      // The primitives are stubbed as marker host elements rather than as
      // components returning null: the lane needs their props to stay visible
      // in the rendered tree (which dot state, which menu rows).
      const marker = name => props => ({ type: `stub-${name}`, props: props || {}, children: [] })
      const base = {
        StateDot: marker('statedot'), Menu: marker('menu'), MenuSurface: marker('menu-surface'), Modal: marker('modal'),
        Button: marker('button'), FailureNotice: marker('failure-notice'), Input: marker('input'), Switch: marker('switch'),
        SegmentedControl: marker('segmented-control'), Pill: marker('pill'), Tag: marker('tag'),
        SettingsForm: marker('settings-form'), Toast: marker('toast'),
        writeClipboard: async (text) => { clipboardWrites.push(text); return true },
      }
      // Every `Icon*` export is one marker component, so the lane can tell a
      // real icon seat from a text glyph.
      return new Proxy(base, {
        get: (target, key) => (key in target
          ? target[key]
          : (typeof key === 'string' && key.startsWith('Icon') ? marker('icon') : undefined)),
      })
    }
    throw new Error(`unexpected require(${spec})`)
  })
  return { exports, registration, react, styleEl, documentListeners, windowListeners, clipboardWrites }
}

/** Fixtures: two workspaces, a pinned session, a running subtree and a failed job. */
function fixtures() {
  const byId = {
    pinned: { id: 'pinned', displayTitle: 'Pinned one', running: false, blank: false, retainedBy: { mainView: 1 }, updatedAt: 1 },
    'w1-a': { id: 'w1-a', displayTitle: 'Alpha', running: true, blank: false, retainedBy: { mainView: 0 }, updatedAt: 5, cwd: '/tmp/w1' },
    'w1-b': { id: 'w1-b', displayTitle: 'Beta', running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 4 },
    'w1-c': { id: 'w1-c', displayTitle: 'Cee', running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 3 },
    child: { id: 'child', parentId: 'w1-a', origin: 'subagent', displayTitle: 'Child', running: true, blank: false, retainedBy: { mainView: 0 }, updatedAt: 3 },
    'w2-a': { id: 'w2-a', displayTitle: 'Gamma', running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 2 },
  }
  return {
    list: { ids: ['pinned', 'w1-a', 'w1-b', 'w1-c', 'child', 'w2-a'], byId, phase: 'ready', projectionsBySession: {} },
    workspaces: {
      phase: 'ready', state: 'ready',
      items: [
        { workspaceId: 'w1', title: 'alpha', path: '/tmp/alpha', sessionIds: ['w1-a', 'pinned', 'w1-b', 'w1-c'] },
        { workspaceId: 'w2', title: 'beta', path: '/tmp/beta', sessionIds: ['w2-a'] },
      ],
      pinnedSessionIds: ['pinned'],
      archivedSessionIds: [],
    },
    statuses: new Map(),
    jobs: { rows: { 'w1-a': [{ id: 'job-1', status: 'failed', label: 'build', finishedAt: 1000 }] } },
  }
}

/** Build a fake client context and apply the plugin to it. */
function applyPlugin({ withJobs = true, configForms = undefined, remote = undefined } = {}) {
  const { exports, react, styleEl, documentListeners, windowListeners, clipboardWrites } = loadBundle()
  const calls = []
  const dictionaries = {}
  const effects = []
  let registered = null
  const registrations = []
  let pickResult = '/tmp/picked'
  let searchResult = { items: [], hasMore: false }
  let searchReply = null
  const jobs = fixtures().jobs
  // The Host materializes a session's job roster only while some surface watches
  // it, so the fake records every open stream the way the real service does:
  // refcounted, released by the returned disposer.
  const watched = new Map()
  const jobsService = {
    state: { getSnapshot: () => jobs, subscribe: () => () => {} },
    watchRows(sessionId) {
      calls.push(['watchRows', sessionId])
      watched.set(sessionId, (watched.get(sessionId) || 0) + 1)
      return () => {
        calls.push(['releaseRows', sessionId])
        const left = (watched.get(sessionId) || 1) - 1
        if (left <= 0) watched.delete(sessionId)
        else watched.set(sessionId, left)
      }
    },
  }
  const ctx = {
    effect(factory, label) { effects.push({ label, dispose: factory() }) },
    get: name => (name === 'jobs' ? (withJobs ? jobsService : undefined) : name === 'configForms' ? configForms : name === 'remote' ? remote : undefined),
    inject(names, callback) {
      calls.push(['inject', names])
      if (names.includes('configForms') && configForms !== undefined) {
        callback({
          get: name => (name === 'configForms' ? configForms : undefined),
          effect: (factory, label) => ctx.effect(factory, label),
          slots: ctx.slots,
        })
      }
      if (names.includes('remote:desktopFiles') && remote !== undefined) {
        callback({
          get: name => (name === 'remote' ? remote : undefined),
          effect: (factory, label) => ctx.effect(factory, label),
          slots: ctx.slots,
        })
      }
    },
    locale: {
      register: (ns, dicts) => { dictionaries[ns] = dicts; calls.push(['locale.register', ns, Object.keys(dicts)]); return () => {} },
      // The host half binds the namespace for its own notices; the fake
      // resolves against the registered zh dictionary.
      bind: ns => (key) => dictionaries[ns]?.zh?.[key] ?? key,
    },
    slots: {
      inject(name, callback) { calls.push(['slots.inject', name]); callback() },
      register(options, Component) {
        const entry = { options, Component }
        registrations.push(entry)
        if (options.name === 'sidebar.workspaces') registered = entry
        return () => {
          const at = registrations.indexOf(entry)
          if (at >= 0) registrations.splice(at, 1)
          if (registered === entry) registered = null
        }
      },
    },
    uiWorkspace: {
      openSession: id => calls.push(['openSession', id]),
      startSession: id => calls.push(['startSession', id]),
      pinSession: id => calls.push(['pinSession', id]),
      unpinSession: id => calls.push(['unpinSession', id]),
      archiveSession: id => calls.push(['archiveSession', id]),
      unarchiveSession: id => calls.push(['unarchiveSession', id]),
      forkSession: id => calls.push(['forkSession', id]),
      pickDirectory: () => { calls.push(['pickDirectory']); return Promise.resolve(pickResult) },
    },
    sessions: {
      searchResultLimit: 5,
      search: (query) => {
        calls.push(['search', query])
        return Promise.resolve(searchReply ?? { ok: true, value: searchResult })
      },
      using: (id, options, run) => {
        calls.push(['sessions.using', id, options.source])
        return Promise.resolve(run({ binding: { session: { rename: title => calls.push(['rename', id, title]) } } }))
      },
    },
    workspaces: {
      insertSessionBefore: (w, s, before) => calls.push(['insertSessionBefore', w, s, before]),
      insertBefore: (w, before) => calls.push(['insertBefore', w, before]),
      rename: (w, title) => { calls.push(['renameWorkspace', w, title]); return Promise.resolve({}) },
      create: input => { calls.push(['createWorkspace', input.path]); return Promise.resolve({}) },
      // A class instance like the Host source: its methods need `this`.
      list: new (class {
        constructor() { this.snapshot = fixtures().workspaces; this.listeners = new Set() }
        getSnapshot() { return this.snapshot }
        subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener) }
      })(),
    },
  }
  exports.apply(ctx)
  assert.ok(registered, 'apply must register the sidebar browsing region')
  const injected = registered.options.inject()
  return {
    calls, clipboardWrites, effects, registered, registrations, injected, exports, react, styleEl, documentListeners, windowListeners, watched,
    setPickResult(result) { pickResult = result },
    setSearchResult(result) { searchResult = result },
    setSearchReply(reply) { searchReply = reply },
  }
}

/** Depth-first walk of a rendered tree. */
function walk(node, visit) {
  if (!node || typeof node === 'string') return
  visit(node)
  for (const child of node.children || []) walk(child, visit)
}

/** The actions menu belonging to one row. */
function menuOfRow(tree, sessionId) {
  let row = null
  walk(tree, node => { if (node.props?.['data-dsm-session'] === sessionId) row = node })
  let menu = null
  if (row) walk(row, node => { if (node.type === 'stub-menu') menu = node })
  return menu
}

/** Every rendered row, in order. */
function rowsOf(tree) {
  const rows = []
  walk(tree, node => { if (node.props?.['data-dsm-session']) rows.push(node) })
  return rows
}

/** Every node carrying one class name, in render order. */
function nodesWithClass(tree, className) {
  const nodes = []
  walk(tree, node => { if (node.props?.className === className) nodes.push(node) })
  return nodes
}

/** Nodes carrying `className` as one token among others. */
function nodesWithClassToken(tree, className) {
  const nodes = []
  walk(tree, node => {
    const value = node.props?.className
    if (typeof value === 'string' && value.split(/\s+/).includes(className)) nodes.push(node)
  })
  return nodes
}

/** A v1 folder fixture: two folders on w1 and one unfiled member. */
function folderState() {
  return {
    v: 1,
    workspaces: {
      w1: {
        folders: [{ id: 'f-1', name: 'Design' }, { id: 'f-2', name: 'Triage' }],
        assign: { 'w1-a': 'f-1', 'w1-b': 'f-2' },
      },
    },
  }
}

/**
 * Render the registered region with the fixture host snapshots.
 * @param {object} applied - capture returned by {@link applyPlugin}.
 * @param {object} overrides - extra component props (e.g. `wide: false`).
 * @returns {{tree: object, render: Function}} the tree plus a re-render function.
 */
function renderRegion(applied, overrides = {}) {
  const data = fixtures()
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
    ...overrides,
  }
  const render = () => applied.react.render(applied.registered.Component, props)
  const first = render()
  return { tree: first.tree, cleanups: first.cleanups, render, data, props }
}

/** A row element as the pointer handlers see it: identity plus its box. */
const rowElement = (id, top = 0, height = 32, scope = null) => ({
  getAttribute: name => (name === 'data-dsm-session' || name === 'data-dsm-group'
    ? id
    : name === 'data-dsm-scope' ? scope : null),
  getBoundingClientRect: () => ({ top, bottom: top + height, height, left: 0, right: 240 }),
})
/** A pointer press/move/release on one row. The region reads the row under it. */
const pointerEvent = (over = {}) => ({
  button: 0,
  pointerType: 'mouse',
  pointerId: 1,
  preventDefault() {},
  clientX: 40,
  clientY: 8,
  currentTarget: { setPointerCapture() {}, releasePointerCapture() {} },
  ...over,
})
const keyEvent = (key) => {
  const event = { altKey: true, key, preventDefault() {}, stopPropagation() {} }
  return event
}
const withTarget = (event, node) => { event.target = node; event.currentTarget = node; return event }
const moves = calls => calls.filter(call => call[0] === 'insertSessionBefore')

/**
 * Copy a value into this realm. Arrays built inside the sandbox carry that
 * realm's `Array.prototype`, which `deepStrictEqual` refuses to match even when
 * the contents are identical.
 */
const plain = value => JSON.parse(JSON.stringify(value))

test('apply registers the browsing cell, its dictionaries and its styles reversibly', () => {
  const applied = applyPlugin()
  assert.deepEqual(applied.calls[0], ['locale.register', 'dsh-session-manager', ['zh', 'en']])
  assert.deepEqual(applied.calls[1], ['slots.inject', 'sidebar.workspaces'])
  assert.equal(applied.registered.options.name, 'sidebar.workspaces')
  assert.equal(applied.registered.options.priority, -2)
  assert.equal(applied.registered.options.locale, 'dsh-session-manager')
  assert.equal(applied.registered.options.registrant, '@pianner/dsh-session-manager')
  assert.equal(applied.exports.inject.includes('jobs'), false, 'jobs stays optional')
  renderRegion(applied)
  // `ctx.effect` owns the region's lifecycle: disposing it must undo the style
  // element, which is the only DOM the plugin ever owns.
  for (const effect of applied.effects) if (typeof effect.dispose === 'function') effect.dispose()
  assert.equal(applied.styleEl.removed, true)
})

test('the injected face reaches the host services with host identities', async () => {
  const applied = applyPlugin()
  const face = applied.injected
  face.open('w1-a')
  face.pinSession('w1-a')
  face.unpinSession('w1-a')
  face.archiveSession('w1-a')
  face.unarchiveSession('w1-a')
  face.forkSession('w1-a')
  await face.renameSession('w1-a', 'renamed')
  face.insertSessionBefore('w1', 'w1-b', 'w1-a')
  await new Promise(resolve => setImmediate(resolve))
  // The guarded actions settle on microtasks, so the lane compares the set
  // rather than one interleaving.
  const actions = applied.calls
    .filter(call => call[0] !== 'slots.inject' && call[0] !== 'locale.register' && call[0] !== 'inject')
    .map(call => JSON.stringify(call))
    .sort()
  assert.deepEqual(actions, [
    ['openSession', 'w1-a'],
    ['pinSession', 'w1-a'],
    ['unpinSession', 'w1-a'],
    ['archiveSession', 'w1-a'],
    ['unarchiveSession', 'w1-a'],
    ['forkSession', 'w1-a'],
    ['sessions.using', 'w1-a', 'workspaceOperation'],
    ['rename', 'w1-a', 'renamed'],
    ['insertSessionBefore', 'w1', 'w1-b', 'w1-a'],
  ].map(call => JSON.stringify(call)).sort())
  assert.deepEqual(face.hooks.notice.getSnapshot(), null)
})

test('the region renders one row per visible session with the pinned block first', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  // Subagent rows are never listed; the pinned session leads its own block.
  assert.deepEqual(rowsOf(tree).map(row => row.props['data-dsm-session']),
    ['pinned', 'w1-a', 'w1-b', 'w1-c', 'w2-a'])
  // The pinned block is a heading, the two workspace blocks are directory rows.
  const sections = []
  walk(tree, node => {
    if (node.props?.className === 'dsm-section-header') sections.push(['workspace', node.props['aria-expanded']])
    if (node.props?.className === 'dsm-heading-header') sections.push(['heading', node.props['aria-expanded']])
  })
  assert.deepEqual(plain(sections),
    [['heading', 'true'], ['heading', 'true'], ['workspace', 'true'], ['workspace', 'true']],
    'the two fixed headings, then two workspace blocks, and no empty bucket')
})

test('a row names its owning workspace on hover, grouped and pinned rows included', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const tooltips = new Map()
  for (const row of rowsOf(tree)) {
    const titles = []
    walk(row, node => { if (node.props?.className === 'dsm-title') titles.push(node.props.title) })
    tooltips.set(row.props['data-dsm-session'], titles[0] ?? '')
  }
  // A grouped row paints no workspace name — the block header says it once — so
  // the tooltip is the only place a truncated title can still be placed.
  assert.deepEqual(tooltips.get('w1-a').split('\n').slice(0, 2), ['Alpha', 'alpha'])
  // The pinned block spans workspaces: nothing but the tooltip can name the owner.
  assert.deepEqual(tooltips.get('pinned').split('\n').slice(0, 2), ['Pinned one', 'alpha'])
  assert.deepEqual(tooltips.get('w2-a').split('\n').slice(0, 2), ['Gamma', 'beta'])
})

test('a refused content search keeps the host error code', async () => {
  const applied = applyPlugin()
  // The host reports a disabled index by code; the wording is not contract.
  applied.setSearchReply({ ok: false, error: { code: 'SESSION_QUERY_SEARCH_DISABLED', message: 'index unavailable' } })
  await assert.rejects(applied.injected.searchSessions('alpha'), (error) => {
    assert.equal(error.code, 'SESSION_QUERY_SEARCH_DISABLED')
    assert.equal(error.message, 'index unavailable')
    return true
  })
  applied.setSearchReply({ ok: false, error: { message: 'boom' } })
  await assert.rejects(applied.injected.searchSessions('alpha'), (error) => error.code === undefined && error.message === 'boom')
})

test('searchSessions consumes searchStream frames in DSH 0.4.0-alpha.2+ and preserves errors', async () => {
  const { exports } = loadBundle()
  const streamCalls = []
  let registered = null
  const ctx = {
    effect(factory) { return factory() },
    get: () => undefined,
    inject() {},
    locale: { register: () => () => {}, bind: () => key => key },
    slots: {
      inject(_name, cb) { return cb() },
      register(options, Component) {
        if (options.name === 'sidebar.workspaces') registered = { options, Component }
        return () => {}
      },
    },
    uiWorkspace: {},
    workspaces: {
      list: { getSnapshot: () => fixtures().workspaces, subscribe: () => () => {} },
    },
    sessions: {
      async *searchStream(request, signal) {
        streamCalls.push({ request, signal })
        if (request.query === 'fail') {
          const err = new Error('stream unavailable')
          err.rpcError = { code: 'SESSION_QUERY_SEARCH_DISABLED' }
          throw err
        }
        yield { type: 'matches', items: [{ sessionId: 'w1-a', snippet: 'first' }] }
        yield { type: 'matches', items: [{ sessionId: 'w1-a', snippet: 'updated' }, { sessionId: 'w2-a', snippet: 'second' }] }
        yield { type: 'done', hasMore: true, available: true, complete: true }
      },
    },
  }
  exports.apply(ctx)
  const injected = registered.options.inject()
  const controller = new AbortController()
  const out = await injected.searchSessions('alpha', controller.signal)
  assert.equal(streamCalls.length, 1)
  assert.deepEqual(plain(streamCalls[0].request), { query: 'alpha', archived: 'include' })
  assert.equal(streamCalls[0].signal, controller.signal)
  assert.deepEqual(plain(out), {
    items: [
      { sessionId: 'w1-a', snippet: 'updated' },
      { sessionId: 'w2-a', snippet: 'second' },
    ],
    hasMore: true,
  })
  await assert.rejects(
    injected.searchSessions('fail', controller.signal),
    (error) => error.code === 'SESSION_QUERY_SEARCH_DISABLED' && error.message === 'stream unavailable',
  )
})

test('a workspace row reads like the shipped one: folder seat, chevron, path tooltip', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  // The group header carries the host's canonical directory as a tooltip only.
  const titles = []
  walk(tree, node => {
    if (node.props?.className === 'dsm-section-header') titles.push(node.props.title)
  })
  // The pinned heading is not a directory at all, so only workspaces carry a path.
  assert.deepEqual(plain(titles), ['/tmp/alpha', '/tmp/beta'])
  // Each workspace row has a 16x20 folder seat and a chevron; the pinned block
  // has the chevron but no folder, because it is not a directory.
  const slots = []
  walk(tree, node => {
    if (node.props?.className === 'dsm-slot') slots.push(node.children[0]?.type)
  })
  assert.deepEqual(plain(slots), ['stub-icon', 'stub-icon'], 'one folder seat per workspace group')
  const chevrons = []
  walk(tree, node => { if (node.props?.className === 'dsm-chevron') chevrons.push(node.type) })
  // One chevron per fold: the pinned block, the project block, two workspaces.
  assert.equal(chevrons.length, 4, 'pinned block, project block and two workspaces')
  // The project block is a heading that folds every workspace group at once.
  const dividers = []
  walk(tree, node => {
    if (node.props?.className !== 'dsm-project-header') return
    dividers.push([node.props.role, node.props['aria-level'], node.children[0].props.className])
  })
  assert.deepEqual(plain(dividers), [['heading', 2, 'dsm-heading-header']])
})

test('the pin badge is not repeated inside the pinned block', () => {
  const applied = applyPlugin()
  // Every row in that block is pinned, so the badge would only cost the title its
  // width; a pinned row seen anywhere else still carries it (asserted statically
  // in the plugin lane, where the badge's condition is locked).
  const badges = []
  walk(renderRegion(applied).tree, node => { if (node.props?.className === 'dsm-pin') badges.push(node.props['aria-label']) })
  assert.deepEqual(badges, [])
})

test('one dot per row: anything running spins it, and no extra glyph is painted', () => {
  const applied = applyPlugin()
  // Alpha's own agent runs; its child runs too.
  const { tree } = renderRegion(applied)
  const states = []
  walk(tree, node => { if (node.type === 'stub-statedot') states.push(node.props.state) })
  assert.ok(states.includes('ongoing'), 'a row with running work renders the spinner')
  // Resting rows keep the cell but paint nothing: the neutral idle dot read as a
  // second grey shape next to the spinner, so the column says "quiet" by absence.
  const slots = []
  walk(tree, node => { if (node.props?.className === 'dsm-dot-slot') slots.push(node.props) })
  const resting = slots.filter(slot => slot['data-dot'] === 'none')
  assert.ok(resting.length > 0, 'idle rows keep their cell')
  assert.ok(states.length < slots.length, 'idle rows paint no shipped dot')
  for (const slot of resting) assert.equal(slot.title, 'status.idle', 'the quiet row still names itself')

  // A session whose only activity is a background job: the same single spinner,
  // and nothing beside the title. The old design painted a second amber mark for
  // the very same fact.
  const data = fixtures()
  data.list.byId['w2-a'].running = false
  data.jobs.rows['w2-a'] = [{ id: 'job-2', status: 'running', label: 'deploy' }]
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }
  const jobOnly = applied.react.render(applied.registered.Component, props)
  let gamma = null
  walk(jobOnly.tree, node => {
    if (node.props?.['data-dsm-session'] === 'w2-a') gamma = node
  })
  const own = []
  const extra = []
  walk(gamma, node => {
    if (node.type === 'stub-statedot') own.push(node.props.state)
    if (node.props?.className === 'dsm-marks' || node.props?.['data-kind']) extra.push(node.props.className)
  })
  assert.deepEqual(plain(own), ['ongoing'], 'a job-running row uses the one dot')
  assert.deepEqual(plain(extra), [], 'no qualifier glyphs are rendered any more')
})

test('the dot title carries the composition that the glyphs used to', () => {
  const applied = applyPlugin()
  const data = fixtures()
  // The row's own agent and its subagent are both idle, so the only facts left
  // are two background jobs with different owners. One dot, one sentence.
  data.list.byId['w1-a'].running = false
  data.list.byId.child.running = false
  data.jobs.rows['w1-a'] = [{ id: 'own-1', status: 'running', label: 'own' }]
  data.jobs.rows.child = [{ id: 'kid-1', status: 'running', label: 'kid' }]
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }
  const { tree } = applied.react.render(applied.registered.Component, props)
  let alpha = null
  walk(tree, node => { if (node.props?.['data-dsm-session'] === 'w1-a') alpha = node })
  const slots = []
  walk(alpha, node => {
    if (node.props?.className === 'dsm-dot-slot') slots.push(node.props)
  })
  assert.equal(slots.length, 1, 'exactly one status cell per row')
  assert.equal(slots[0].title, 'status.jobs:{"n":1}，status.subagentJobs:{"n":1}')
  assert.deepEqual(plain(slots[0]['data-dot']), 'ongoing')
})

test('a running fork spins its own row, never its source', () => {
  const applied = applyPlugin()
  const data = fixtures()
  // A fork carries `parentSessionId` (seed lineage) but stays an independent
  // row: the source keeps resting while only the fork runs.
  data.list.ids = [...data.list.ids, 'forked']
  data.list.byId.forked = {
    id: 'forked', parentId: 'w1-a', displayTitle: 'Forked', running: true,
    blank: false, retainedBy: { mainView: 0 }, updatedAt: 6,
  }
  data.workspaces.items[0].sessionIds = [...data.workspaces.items[0].sessionIds, 'forked']
  data.list.byId['w1-a'].running = false
  data.list.byId.child.running = false
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }
  const { tree } = applied.react.render(applied.registered.Component, props)
  const slotOf = (id) => {
    let row = null
    walk(tree, node => { if (node.props?.['data-dsm-session'] === id) row = node })
    assert.notEqual(row, null, `row ${id} renders`)
    const slots = []
    walk(row, node => { if (node.props?.className === 'dsm-dot-slot') slots.push(node.props) })
    assert.equal(slots.length, 1, 'exactly one status cell per row')
    return slots[0]
  }
  const source = slotOf('w1-a')
  assert.equal(plain(source['data-dot']), 'none', 'the source row keeps resting')
  assert.equal(source.title, 'status.idle')
  const fork = slotOf('forked')
  assert.equal(plain(fork['data-dot']), 'ongoing', 'the fork reports its own run')
})

test('a running subtree and a live job fold into one dot; a settled failure never paints', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const dots = []
  walk(tree, node => {
    if (node.type === 'stub-statedot') dots.push(node.props.state)
    if (node.props?.['data-kind']) dots.push(`mark:${node.props['data-kind']}`)
  })
  // Alpha is running because its child is a live subagent and its own agent is
  // at work. The failed job in its roster is history, not a row state.
  assert.equal(dots.includes('error'), false, 'no row may claim a failure')
  assert.equal(dots.some(state => String(state).startsWith('mark:')), false, 'no mark glyphs')
  const titles = []
  walk(tree, node => { if (node.props?.className === 'dsm-dot-slot') titles.push(node.props.title) })
  assert.ok(titles.includes('status.running，status.subagents:{"n":1}'), 'the dot names the composition')
})

test('a drag drop resolves a durable host anchor instead of reordering locally', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const source = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-c')
  source.props.onPointerDown(pointerEvent())
  // Past the threshold, then over alpha's upper half: insert before alpha.
  source.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-a') }))
  rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-c')
    .props.onPointerUp(pointerEvent())
  assert.deepEqual(moves(applied.calls), [['insertSessionBefore', 'w1', 'w1-c', 'w1-a']])
})

test('a gesture that never leaves the list still commits where its marker points', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const source = () => rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-c')
  source().props.onPointerDown(pointerEvent())
  source().props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-a') }))
  // Released where the marker points: no drop event exists in this model.
  source().props.onPointerUp(pointerEvent())
  assert.deepEqual(moves(applied.calls), [['insertSessionBefore', 'w1', 'w1-c', 'w1-a']])
})

test('a flick that renders no frame still commits the row it ended on', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  // Every handler below belongs to the same render: a real flick can start and
  // end between frames, so the commit must come from the gesture, not from the
  // marker state the frame never painted.
  const source = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-c')
  source.props.onPointerDown(pointerEvent())
  source.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-a') }))
  source.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-b') }))
  source.props.onPointerUp(pointerEvent())
  assert.deepEqual(moves(applied.calls),
    [['insertSessionBefore', 'w1', 'w1-c', 'w1-b']],
    'the last marked row wins even though nothing re-rendered')
})

test('a press that never crosses the threshold is a click, not a reorder', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const source = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-c')
  source.props.onPointerDown(pointerEvent())
  source.props.onPointerMove(pointerEvent({ clientY: 10, target: rowElement('w1-a') }))
  rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-c')
    .props.onPointerUp(pointerEvent())
  assert.deepEqual(moves(applied.calls), [], 'a nudge must not reorder')
  // And the click that follows still opens the session.
  rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-c')
    .props.onClick(pointerEvent())
  assert.deepEqual(applied.calls.filter(call => call[0] === 'openSession'), [['openSession', 'w1-c']])
})

test('the click that ends a gesture does not also open the session', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const source = () => rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-c')
  source().props.onPointerDown(pointerEvent())
  source().props.onPointerMove(pointerEvent({ clientY: 20, target: rowElement('w1-a') }))
  source().props.onPointerUp(pointerEvent())
  source().props.onClick(pointerEvent())
  assert.deepEqual(applied.calls.filter(call => call[0] === 'openSession'), [], 'the gesture opened a session')
  // Only the gesture's own click is swallowed.
  source().props.onClick(pointerEvent())
  assert.deepEqual(applied.calls.filter(call => call[0] === 'openSession'), [['openSession', 'w1-c']])
})

test('pressing the row actions never arms a reorder gesture', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const row = rowsOf(region.tree).find(candidate => candidate.props['data-dsm-session'] === 'w1-c')
  // The press lands on the actions button, whose ancestor chain answers `closest`.
  const onButton = { closest: selector => (selector.includes('button') ? { tagName: 'BUTTON' } : null) }
  row.props.onPointerDown(pointerEvent({ target: onButton }))
  row.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-a') }))
  row.props.onPointerUp(pointerEvent())
  assert.deepEqual(moves(applied.calls), [], 'the menu press must not move the session')
  // The same press on the row body still drags.
  const plain = rowsOf(region.render().tree).find(candidate => candidate.props['data-dsm-session'] === 'w1-c')
  plain.props.onPointerDown(pointerEvent())
  plain.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-a') }))
  rowsOf(region.render().tree).find(candidate => candidate.props['data-dsm-session'] === 'w1-c')
    .props.onPointerUp(pointerEvent())
  assert.deepEqual(moves(applied.calls), [['insertSessionBefore', 'w1', 'w1-c', 'w1-a']])
})

test('a gesture only takes rows the host can actually move', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const gestures = {}
  walk(tree, node => {
    const id = node.props?.['data-dsm-session']
    if (id) gestures[id] = typeof node.props.onPointerDown === 'function'
  })
  for (const id of ['pinned', 'w1-a', 'w1-b', 'w1-c', 'w2-a']) assert.equal(gestures[id], true, id)
  // The ungrouped bucket has no account to write into, so it takes no gesture.
  const data = fixtures()
  data.workspaces.items = [{ workspaceId: 'w1', title: 'alpha', path: '/tmp/alpha', sessionIds: ['w1-a'] }]
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  }
  let loose = null
  walk(applied.react.render(applied.registered.Component, props).tree, node => {
    if (node.props?.['data-dsm-session'] === 'w1-b') loose = node
  })
  assert.equal(loose.props.onPointerDown, undefined)
})

test('the pinned block reorders through the pin set the host actually owns', async () => {
  const applied = applyPlugin()
  const data = fixtures()
  data.workspaces.pinnedSessionIds = ['p1', 'p2', 'p3']
  for (const id of ['p1', 'p2', 'p3']) {
    data.list.byId[id] = { id, displayTitle: id, running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 10 }
  }
  data.list.ids = ['p1', 'p2', 'p3', ...data.list.ids]
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }
  const region = {
    render: () => applied.react.render(applied.registered.Component, props),
    get tree() { return this.render().tree },
  }
  const source = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'p3')
  source.props.onPointerDown(pointerEvent())
  // Drop p3 above p1: the wanted order is p3, p1, p2.
  source.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('p1') }))
  rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'p3')
    .props.onPointerUp(pointerEvent())
  await new Promise(resolve => setImmediate(resolve))
  // Pin prepends, so the head of the wanted order is written last.
  assert.deepEqual(applied.calls.filter(call => call[0] === 'unpinSession'), [
    ['unpinSession', 'p1'], ['unpinSession', 'p2'], ['unpinSession', 'p3'],
  ])
  assert.deepEqual(applied.calls.filter(call => call[0] === 'pinSession'), [
    ['pinSession', 'p2'], ['pinSession', 'p1'], ['pinSession', 'p3'],
  ])
  // And a pinned move never touches a workspace account.
  assert.deepEqual(moves(applied.calls), [])
})

test('the view-options menu is controlled by its anchor', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const headerMenu = (tree) => {
    let found = null
    walk(tree, node => {
      if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'orderManual')) found = node
    })
    return found
  }
  const menu = headerMenu(region.tree)
  assert.ok(menu, 'the header renders the view-options menu')
  // `Menu` renders nothing until it is told to: an anchor without an opener and
  // a menu without `open` is a button that appears to do nothing.
  assert.equal(menu.props.open, false)
  // The archived three-way filter moved into the command palette; the menu keeps
  // ordering and the auto-archive policy only.
  assert.deepEqual(plain(menu.props.selectedIds), ['orderManual', 'groupWorkspace', 'archivedDefault'])
  assert.equal(menu.props.align, 'end')
  assert.equal(menu.props.portal, true)
  menu.props.anchor.props.onClick()
  const opened = headerMenu(region.render().tree)
  assert.equal(opened.props.open, true, 'the anchor opens the menu')
  opened.props.onSelect('orderUpdated')
  const picked = headerMenu(region.render().tree)
  assert.equal(picked.props.open, false, 'a selection closes the menu')
  assert.deepEqual(plain(picked.props.selectedIds), ['orderUpdated', 'groupWorkspace', 'archivedDefault'])
})

/** A fake shared settings form: one accepted Config plus one revision-fenced write. */
function configScope(initial = { indent: 'standard', density: 'standard', pageSize: 5 }) {
  const writes = []
  let snapshot = {
    status: 'ready',
    value: initial,
    base: initial,
    user: {},
    writable: true,
    revision: 1,
  }
  const listeners = new Set()
  const publish = () => { for (const listener of listeners) listener() }
  return {
    writes,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    mutate(ops, revision) {
      writes.push([ops, revision])
      const value = { ...snapshot.value }
      for (const op of ops) value[op.path[0]] = op.value
      snapshot = { ...snapshot, value, revision: (revision ?? snapshot.revision) + 1 }
      publish()
      return Promise.resolve(true)
    },
    set(value, extra = {}) {
      snapshot = { ...snapshot, value, ...extra }
      publish()
    },
    setWritable(writable) {
      snapshot = { ...snapshot, writable }
      publish()
    },
  }
}

/** The settings service face the plugin reads, serving one fake scope. */
function configFormsOf(scope) {
  return {
    get(id) {
      assert.equal(id, 'dsh-session-manager')
      return scope
    },
  }
}

test('the left list paints the accepted plugin Config and keeps every row', () => {
  const scope = configScope({ indent: 'compact', density: 'roamy' })
  const applied = applyPlugin({ configForms: configFormsOf(scope) })
  const region = renderRegion(applied)
  const rootStyle = tree => nodesWithClass(tree, 'dsm-region')[0].props.style
  // A bad density falls back alone; the accepted indent still applies.
  assert.equal(rootStyle(region.tree)['--dsm-indent-row'], '24px')
  assert.equal(rootStyle(region.tree)['--dsm-indent-folder'], '32px')
  assert.equal(rootStyle(region.tree)['--dsm-indent-flat'], '12px')
  assert.equal(rootStyle(region.tree)['--dsm-list-gap'], '2px')
  const before = rowsOf(region.tree).map(row => row.props['data-dsm-session'])
  // A settings commit reaches the running list without a reload.
  scope.set({ indent: 'roomy', density: 'compact' })
  const next = region.render().tree
  assert.equal(rootStyle(next)['--dsm-indent-row'], '40px')
  assert.equal(rootStyle(next)['--dsm-list-gap'], '0px')
  assert.deepEqual(rowsOf(next).map(row => row.props['data-dsm-session']), before)

  // A Host without the settings service still renders the shipped metrics.
  const bare = renderRegion(applyPlugin())
  assert.equal(nodesWithClass(bare.tree, 'dsm-region')[0].props.style['--dsm-indent-row'], '32px')
})

test('the configured page size bounds a workspace block without hiding attention rows', () => {
  const ids = Array.from({ length: 9 }, (_, index) => `s${index}`)
  const byId = {}
  for (const id of ids) {
    byId[id] = { id, displayTitle: id, running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 9 }
  }
  const scope = configScope({ indent: 'standard', density: 'standard', pageSize: 8 })
  const applied = applyPlugin({ configForms: configFormsOf(scope) })
  const view = renderRegion(applied, {
    useSessions: selector => selector({ ids, byId, phase: 'ready', projectionsBySession: {} }),
    useWorkspaces: selector => selector({
      phase: 'ready',
      state: 'ready',
      items: [{ workspaceId: 'w1', title: 'alpha', path: '/tmp/alpha', sessionIds: ids }],
      pinnedSessionIds: [],
      archivedSessionIds: [],
    }),
    useSessionStatus: selector => selector(new Map()),
    useJobs: selector => selector({ rows: {} }),
  })
  const rendered = rowsOf(view.tree).map(node => node.props['data-dsm-session'])
  assert.equal(rendered.length, 8, 'the configured page size is the default page')
  assert.equal(rendered[0], 's0')
  assert.ok(nodesWithClassToken(view.tree, 'dsm-overflow').length === 1, 'the hidden row offers "show more"')
  // A waiting row raises the page past the default, even with the smaller
  // configured page, because attention must never be folded away.
  const attention = configScope({ indent: 'standard', density: 'standard', pageSize: 5 })
  const attentionApplied = applyPlugin({ configForms: configFormsOf(attention) })
  const raised = renderRegion(attentionApplied, {
    useSessions: selector => selector({ ids, byId, phase: 'ready', projectionsBySession: {} }),
    useWorkspaces: selector => selector({
      phase: 'ready',
      state: 'ready',
      items: [{ workspaceId: 'w1', title: 'alpha', path: '/tmp/alpha', sessionIds: ids }],
      pinnedSessionIds: [],
      archivedSessionIds: [],
    }),
    useSessionStatus: selector => selector(new Map([['s5', { pendingInteraction: 'approval' }]])),
    useJobs: selector => selector({ rows: {} }),
  })
  assert.equal(rowsOf(raised.tree).length, 6, 'the page grows to the attention row')
})

test('the plugin page stages and saves the Host Config in one revision-fenced write', async () => {
  const scope = configScope()
  const applied = applyPlugin({ configForms: configFormsOf(scope) })
  const page = applied.registrations.find(entry => entry.options.name === 'plugins.bundle.config')
  assert.ok(page, 'the bundle registers its own configuration page')
  assert.equal(page.options.key, '@pianner/dsh-session-manager')
  const renderPage = () => applied.react.render(page.Component, { view: 'page', ...(page.options.inject?.() ?? {}) }).tree
  const formOf = tree => {
    let found = null
    walk(tree, node => { if (node.type === 'stub-settings-form') found = node })
    return found
  }
  const controlsOf = tree => {
    const found = []
    walk(tree, node => { if (node.type === 'stub-segmented-control') found.push(node) })
    return found
  }

  let tree = renderPage()
  const indentCtrl = controlsOf(tree).find(node => node.props.id === 'dsm-config-indent')
  assert.ok(indentCtrl, 'the page renders SegmentedControl for indent')
  assert.equal(indentCtrl.props.value, 'standard')
  indentCtrl.props.onChange('compact')
  tree = renderPage()
  const pageSizeCtrl = controlsOf(tree).find(node => node.props.id === 'dsm-config-pageSize')
  assert.ok(pageSizeCtrl, 'the page renders SegmentedControl for pageSize')
  pageSizeCtrl.props.onChange('8')
  tree = renderPage()
  const form = formOf(tree)
  assert.equal(form.props.flushStart, true)
  assert.equal(form.props.state.available, true)
  assert.equal(form.props.state.writable, true)
  assert.equal(form.props.state.dirty, true)
  const takeoverSwitches = []
  walk(tree, node => { if (node.type === 'stub-switch' && node.props?.className === 'dsm-config-takeover') takeoverSwitches.push(node) })
  assert.equal(takeoverSwitches.length, 1, 'takeover renders as official Switch outside SettingsForm save draft')
  form.props.onSave()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(plain(scope.writes), [[[
    { op: 'set', path: ['indent'], value: 'compact' },
    { op: 'set', path: ['pageSize'], value: 8 },
  ], 1]])
  assert.equal(scope.getSnapshot().value.indent, 'compact')
  assert.equal(scope.getSnapshot().value.pageSize, 8)
  tree = renderPage()
  assert.equal(formOf(tree).props.state.dirty, false, 'a landed save clears the staged draft')

  // Reset stages the shipped defaults; it still needs the page's own Save.
  scope.set({ indent: 'roomy', density: 'roomy' })
  tree = renderPage()
  const reset = []
  walk(tree, node => { if (node.props?.className === 'dsm-config-reset') reset.push(node) })
  assert.equal(reset.length, 1)
  reset[0].props.onClick()
  assert.equal(formOf(renderPage()).props.state.dirty, true)
  formOf(renderPage()).props.onSave()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(plain(scope.writes[1][0]), [
    { op: 'set', path: ['indent'], value: 'standard' },
    { op: 'set', path: ['density'], value: 'standard' },
  ])
})

test('a read-only settings document disables the controls and never writes', () => {
  const scope = configScope()
  scope.setWritable(false)
  const applied = applyPlugin({ configForms: configFormsOf(scope) })
  const page = applied.registrations.find(entry => entry.options.name === 'plugins.bundle.config')
  const tree = applied.react.render(page.Component, { view: 'page', ...(page.options.inject?.() ?? {}) }).tree
  const controls = []
  walk(tree, node => { if (node.type === 'stub-segmented-control') controls.push(node) })
  assert.equal(controls.length, 3)
  assert.equal(controls.every(node => node.props.disabled === true), true)
  let form = null
  walk(tree, node => { if (node.type === 'stub-settings-form') form = node })
  assert.equal(form.props.state.writable, false)
  form.props.onSave()
  assert.deepEqual(scope.writes, [])
})

test('both fixed sections fold on their own and keep their headers', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const headerOf = (tree, className, index = 0) => {
    const found = []
    walk(tree, node => { if (node.props?.className === className) found.push(node) })
    return found[index]
  }
  const rowCount = tree => rowsOf(tree).length
  const full = rowCount(region.tree)
  // The project fold hides every workspace group in one gesture.
  // Both fixed sections use the same heading control: 0 = pinned, 1 = project.
  const projectToggle = headerOf(region.tree, 'dsm-heading-header', 1)
  assert.equal(projectToggle.props['aria-expanded'], 'true')
  projectToggle.props.onClick()
  const folded = region.render()
  assert.equal(rowCount(folded.tree) < full, true, 'folding the project block hides its rows')
  assert.ok(headerOf(folded.tree, 'dsm-project-header'), 'the header stays')
  headerOf(folded.tree, 'dsm-heading-header', 1).props.onClick()
  assert.equal(rowCount(region.render().tree), full, 'and it opens again')
  // The pinned fold is its own, and the two do not interfere.
  headerOf(region.tree, 'dsm-heading-header', 0).props.onClick()
  assert.equal(rowCount(region.render().tree) < full, true, 'folding the pinned block hides its rows')
})

test('a priority label ranks the row without borrowing a status colour', () => {
  const applied = applyPlugin()
  const writes = []
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(fixtures().list),
    useWorkspaces: selector => selector(fixtures().workspaces),
    useSessionStatus: selector => selector(fixtures().statuses),
    useJobs: selector => selector(fixtures().jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
    setPriority: (sessionId, value) => { writes.push([sessionId, value]) },
  }
  // Labels live in the plugin's own store: seed it through the real face write.
  props.priorityStore.set({ 'w1-a': 'p1', 'w1-b': 'red' })
  const tree = applied.react.render(applied.registered.Component, props).tree
  const labelled = rowsOf(tree).find(row => row.props['data-dsm-session'] === 'w1-a')
  assert.equal(labelled.props['data-priority'], 'p1')
  const pill = []
  walk(labelled, node => { if (node.props?.className === 'dsm-priority') pill.push([node.children[0], node.props['data-level']]) })
  // Rank is spelled out, and the palette itself is the stylesheet's business.
  assert.deepEqual(plain(pill), [['P1', 'p1']])
  // A colour stored by the first cut still resolves to the rank it meant.
  const legacy = rowsOf(tree).find(row => row.props['data-dsm-session'] === 'w1-b')
  assert.equal(legacy.props['data-priority'], 'p1')
  const plain3 = rowsOf(tree).find(row => row.props['data-dsm-session'] === 'w1-c')
  assert.equal(plain3.props['data-priority'], undefined)
  // No priority rule may borrow a status hue: red/amber/green/neutral stay the
  // status vocabulary's own.
  const css = applied.styleEl.textContent
  const priorityRules = css.split('}').filter(block => block.includes('.dsm-priority'))
  assert.equal(priorityRules.some(block => /success|warn|error|idle/.test(block)), false)
  // The menu marks the current label and offers the rest.
  const menu = menuOfRow(tree, 'w1-a')
  assert.equal(menu.props.selectedIds.includes('priority:p1'), true)
  const ids = plain(menu.props.items.map(item => item.id))
  for (const id of ['priority:p1', 'priority:p2', 'priority:p3', 'priority:p4', 'priority:none']) {
    assert.equal(ids.includes(id), true, id)
  }
  menu.props.onSelect('priority:p3')
  menu.props.onSelect('priority:none')
  assert.deepEqual(plain(writes), [['w1-a', 'p3'], ['w1-a', 'none']])
})

test('the row menu is controlled, and only a real value is marked', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  // One menu per row: address it through the row that owns it.
  const rowMenu = (tree, id = 'w1-a') => {
    let row = null
    walk(tree, node => { if (node.props?.['data-dsm-session'] === id) row = node })
    let found = null
    walk(row, node => { if (node.type === 'stub-menu') found = node })
    return found
  }
  const menu = rowMenu(region.tree)
  assert.equal(menu.props.open, false)
  // Only a real value is ticked: a toggle's state lives in its label.
  assert.deepEqual(plain(menu.props.selectedIds), [])
  // The anchor stops the row's own click so opening the menu never opens the session.
  menu.props.anchor.props.onClick({ stopPropagation: () => {} })
  assert.equal(rowMenu(region.render().tree, 'w1-a').props.open, true)
  rowMenu(region.render().tree, 'w1-a').props.onSelect('archive')
  assert.equal(rowMenu(region.render().tree, 'w1-a').props.open, false)
  assert.deepEqual(applied.calls.filter(call => call[0] === 'archiveSession'), [['archiveSession', 'w1-a']])
})

test('show more steps past the attention requirement', () => {
  const applied = applyPlugin()
  const data = fixtures()
  // One workspace, many sessions, and a running one deep enough that attention
  // alone has already opened the block past the next page step.
  const ids = Array.from({ length: 21 }, (unused, index) => `s${index}`)
  const byId = {}
  ids.forEach((id, index) => {
    byId[id] = { id, displayTitle: `Session ${index}`, running: index === 11, blank: false, retainedBy: { mainView: 0 }, updatedAt: 1000 - index, cwd: '/tmp/many' }
  })
  data.list = { ids, byId, phase: 'ready', projectionsBySession: {} }
  data.workspaces = {
    phase: 'ready', state: 'ready',
    items: [{ workspaceId: 'w1', title: 'many', path: '/tmp/many', sessionIds: ids }],
    pinnedSessionIds: [], archivedSessionIds: [],
  }
  const render = () => applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs ?? { rows: {} }),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  })
  const region = render()
  const visible = () => rowsOf(region.tree).length
  const opened = visible()
  assert.equal(opened, 12, 'the running session at index 11 holds the block open that far')
  let control = null
  walk(region.tree, node => { if (node.props?.className === 'dsm-overflow') control = node })
  assert.ok(control, 'the block offers a way to show more')
  control.props.onClick()
  const after = render()
  let grown = 0
  walk(after.tree, node => { if (node.props?.['data-dsm-session']) grown += 1 })
  assert.equal(grown > opened, true, `showing more must reveal rows (${opened} -> ${grown})`)
})

test('the priority filter keeps the tree and composes by level', () => {
  const applied = applyPlugin()
  const data = fixtures()
  data.workspaces.pinnedSessionIds = []
  const render = () => applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  })
  const listed = (tree) => {
    const ids = []
    walk(tree, node => { if (node.props?.['data-dsm-session']) ids.push(node.props['data-dsm-session']) })
    return plain(ids)
  }
  applied.injected.priorityStore.set({ 'w1-a': 'p1', 'w1-b': 'p3' })
  // Idle header has no permanent filter chip strip.
  let idleStrip = null
  walk(render().tree, node => {
    if (node.props?.className === 'dsm-active-filters') idleStrip = node
  })
  assert.equal(idleStrip, null, 'active filter strip is hidden at rest')
  const clickLevelViaViewMenu = (level) => {
    let menu = null
    walk(render().tree, node => {
      if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === `filterLevel:${level}`)) menu = node
    })
    assert.ok(menu, 'the view menu offers filterLevel:' + level)
    menu.props.onSelect(`filterLevel:${level}`)
  }
  assert.equal(listed(render().tree).includes('w1-b'), true, 'unfiltered lists both')
  clickLevelViaViewMenu('p1')
  const filteredTree = render().tree
  assert.deepEqual(listed(filteredTree), ['w1-a'], 'only P1 remains')
  let activeStrip = null
  walk(filteredTree, node => { if (node.props?.className === 'dsm-active-filters') activeStrip = node })
  assert.ok(activeStrip, 'conditional active filter strip appears when priority filter is active')
  let heading = null
  walk(filteredTree, node => { if (node.props?.className === 'dsm-project-header') heading = node })
  assert.ok(heading, 'the project structure stays')
})
test('a new priority label reaches the rows immediately', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const pillOf = (tree, id) => {
    let row = null
    walk(tree, node => { if (node.props?.['data-dsm-session'] === id) row = node })
    let pill = null
    walk(row, node => { if (node.props?.className === 'dsm-priority') pill = node })
    return pill
  }
  assert.equal(pillOf(region.tree, 'w1-a'), null, 'nothing is labelled yet')
  // The store is the plugin's own; writing to it must repaint the row it names.
  applied.injected.setPriority('w1-a', 'p2')
  const label = pillOf(region.render().tree, 'w1-a')
  assert.ok(label, 'the row shows its label without any other change')
  assert.equal(label.children[0], 'P2')
  applied.injected.setPriority('w1-a', 'none')
  assert.equal(pillOf(region.render().tree, 'w1-a'), null, 'and clearing it repaints too')
})

test('a row under a heading is shallow, a row in a workspace is nested', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const flat = rowsOf(tree).map(row => [row.props['data-dsm-session'], row.props['data-flat']])
  // Pinned rows hang straight off the heading; workspace rows are one level in.
  // `plain()` round-trips through JSON, so an absent prop reads as null.
  assert.deepEqual(plain(flat), [
    ['pinned', 'true'], ['w1-a', null], ['w1-b', null], ['w1-c', null], ['w2-a', null],
  ])
})

test('a pinned row shows no toggle tick, only its label', () => {
  const applied = applyPlugin()
  const data = fixtures()
  // Pinned rows are lifted into the pinned block and still carry their menu.
  // (An archived one is hidden by the default filter, so it cannot be addressed.)
  data.workspaces.pinnedSessionIds = ['w1-a']
  const tree = applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }).tree
  let row = null
  walk(tree, node => { if (node.props?.['data-dsm-session'] === 'w1-a') row = node })
  let menu = null
  walk(row, node => { if (node.type === 'stub-menu') menu = node })
  assert.deepEqual(plain(menu.props.selectedIds), [], '打勾只表示"当前取值"，与固定/归档无关')
  // The state is spelled by the labels instead.
  assert.deepEqual(
    plain(menu.props.items.filter(item => item.id === 'unpin' || item.id === 'pin' || item.id === 'archive' || item.id === 'unarchive')
      .map(item => [item.id, item.label])),
    [['unpin', 'menu.unpin'], ['archive', 'menu.archive']],
  )
})

test('dropping a row on its own slot writes nothing', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const source = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-c')
  source.props.onPointerDown(pointerEvent())
  source.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-a') }))
  // Cee's own slot: beta's lower half is exactly where cee already sits.
  source.props.onPointerMove(pointerEvent({ clientY: 200, target: rowElement('w1-b', 180) }))
  rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-c')
    .props.onPointerUp(pointerEvent())
  assert.deepEqual(moves(applied.calls), [])
})

test('a gesture from another workspace account is refused rather than guessed', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const source = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-a')
  source.props.onPointerDown(pointerEvent())
  // A session never leaves its workspace: a row in another account is not a target.
  source.props.onPointerMove(pointerEvent({ clientY: 20, target: rowElement('w2-a') }))
  rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-a')
    .props.onPointerUp(pointerEvent())
  // The target row belongs to another account, so its handler never fires:
  // an unmatched account is not a move the Host API can express.
  assert.deepEqual(moves(applied.calls), [])
})

test('Alt+Arrow moves one slot through the same host call', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const alpha = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-a')
  alpha.props.onKeyDown(withTarget(keyEvent('ArrowDown'), alpha))
  // Moving down one slot means "insert before the member after next": that is
  // what puts alpha between beta and cee instead of leaving it in place.
  assert.deepEqual(moves(applied.calls), [['insertSessionBefore', 'w1', 'w1-a', 'w1-c']])
})

test('the first row cannot move up and writes nothing', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const alpha = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-a')
  alpha.props.onKeyDown(withTarget(keyEvent('ArrowUp'), alpha))
  assert.deepEqual(moves(applied.calls), [])
})

test('the row menu exposes pin, rename, fork, archive, move and copy rows', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const rowMenu = menuOfRow(tree, 'w1-a')
  assert.ok(rowMenu, 'each row carries its own actions menu')
  const actions = menu => plain(menu.props.items
    .filter(item => item.id && item.type !== 'separator')
    .map(item => item.id))
  // Copy Session ID is a top-level row: it is fetched far more often than the
  // ordering/path helpers that remain in the 「更多操作」 submenu.
  assert.deepEqual(actions(rowMenu),
    ['pin', 'rename', 'fork', 'archive', 'copyId', 'folder', 'more',
      'priority-label', 'priority:p1', 'priority:p2', 'priority:p3', 'priority:p4', 'priority:none'])
  assert.deepEqual(plain(rowMenu.props.items.filter(item => item.type === 'separator').map(item => item.id)),
    ['sep-folder', 'sep-more', 'sep-priority'])
  const topCopy = rowMenu.props.items.find(item => item.id === 'copyId')
  assert.equal(topCopy.type, undefined, 'copyId is a top-level action, not a submenu')
  assert.equal(topCopy.submenu, undefined)
  const moreItems = rowMenu.props.items.find(item => item.id === 'more')
  assert.deepEqual(plain(moreItems.submenu.filter(item => item.type !== 'separator').map(item => item.id)),
    ['moveUp', 'moveDown', 'copyCwd', 'copyWorkspacePath'])
  assert.equal(moreItems.submenu.some(item => item.id === 'copyId'), false, 'copyId must not be hidden in more')
  // Copying the working directory is offered only when the host summary has one.
  const noCwd = menuOfRow(tree, 'w1-b')
  assert.deepEqual(actions(noCwd),
    ['pin', 'rename', 'fork', 'archive', 'copyId', 'folder', 'more',
      'priority-label', 'priority:p1', 'priority:p2', 'priority:p3', 'priority:p4', 'priority:none'])
  assert.deepEqual(plain(menuOfRow(tree, 'w1-b').props.items.find(item => item.id === 'more')
    .submenu.filter(item => item.type !== 'separator').map(item => item.id)),
  ['moveUp', 'moveDown', 'copyWorkspacePath'])
})

test('the row menu copies and reveals the workspace path when the host supports it', async () => {
  const requests = []
  const remote = {
    desktopFiles: {
      canOpen: async () => ({ ok: true, value: true }),
      open: async (request) => { requests.push(request); return { ok: true, value: { opened: true } } },
    },
  }
  const applied = applyPlugin({ remote })
  await new Promise(resolve => setImmediate(resolve))
  const { tree } = renderRegion(applied)
  const menu = menuOfRow(tree, 'w1-a')
  const more = menu.props.items.find(item => item.id === 'more')
  assert.ok(more.submenu.some(item => item.id === 'copyWorkspacePath'))
  assert.ok(more.submenu.some(item => item.id === 'revealWorkspace'))
  menu.props.onSelect('copyWorkspacePath')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(applied.clipboardWrites, ['/tmp/alpha'])
  menu.props.onSelect('revealWorkspace')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(plain(requests), [{ path: '/tmp/alpha', action: 'reveal' }])
})

test('a menu selection routes to the host service', async () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const menu = menuOfRow(tree, 'w1-a')
  assert.ok(menu, 'the row menu must render')
  menu.props.onSelect('pin')
  menu.props.onSelect('moveDown')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(applied.calls.filter(call => call[0] === 'pinSession'), [['pinSession', 'w1-a']])
  assert.deepEqual(moves(applied.calls), [['insertSessionBefore', 'w1', 'w1-a', 'w1-c']])
})

test('the archive filter shows, hides and isolates archived sessions', () => {
  const applied = applyPlugin()
  const data = fixtures()
  data.workspaces.archivedSessionIds = ['w1-c']
  const render = () => applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  })
  const ids = tree => rowsOf(tree).map(row => row.props['data-dsm-session'])
  // The three-way archive filter now lives in the command palette: the menu
  // opens it, the item is then clicked by its own data seat.
  const runMenu = (id) => {
    let menu = null
    walk(render().tree, node => {
      if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'orderUpdated')) menu = node
    })
    assert.ok(menu, 'the view-options menu renders')
    menu.props.onSelect(id)
  }
  // Default hides it, "show" lists it among the rest, "only" isolates it.
  assert.equal(ids(render().tree).includes('w1-c'), false, '默认隐藏归档')
  runMenu('archivedShow')
  assert.equal(ids(render().tree).includes('w1-c'), true, '显示归档时列出')
  runMenu('archivedOnly')
  assert.deepEqual(plain(ids(render().tree)), ['w1-c'], '只看归档时只剩下它')
})

test('the rename dialog offers a field and a submit action', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  menuOfRow(region.tree, 'w1-a').props.onSelect('rename')
  const tree = region.render().tree
  let input = null
  let form = null
  let save = null
  walk(tree, node => {
    if (node.props?.className === 'dsm-rename-input') input = node
    if (node.props?.className === 'dsm-rename-form') form = node
    if (node.type === 'stub-button' && node.props?.variant === 'primary') save = node
  })
  assert.ok(input && form && save, 'the dialog has a field, a form and a save button')
  // The submit itself (typed title → host call) is driven in the browser lane,
  // where a real React owns the dialog's local state.
})

test('fork and the move items reach the host from the row menu', async () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const menu = menuOfRow(region.tree, 'w1-b')
  menu.props.onSelect('fork')
  menu.props.onSelect('moveUp')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(plain(applied.calls.filter(call => call[0] === 'forkSession')), [['forkSession', 'w1-b']])
  // Beta sits between Alpha and Cee, so moving it up anchors it at Alpha.
  assert.deepEqual(plain(applied.calls.filter(call => call[0] === 'insertSessionBefore')),
    [['insertSessionBefore', 'w1', 'w1-b', 'w1-a']])
})

test('pin, unpin, archive and unarchive each reach their own host call', () => {
  const applied = applyPlugin()
  const data = fixtures()
  data.workspaces.pinnedSessionIds = ['pinned', 'w1-a']
  data.workspaces.archivedSessionIds = ['w1-c']
  const tree = applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  }).tree
  const menuOf = (id, source = tree) => {
    let row = null
    walk(source, node => { if (node.props?.['data-dsm-session'] === id) row = node })
    let menu = null
    walk(row, node => { if (node.type === 'stub-menu') menu = node })
    return menu
  }
  // The archived row is hidden by the default filter, so reveal it first: the
  // view-options menu opens the palette and the palette runs the filter.
  const viewMenu = []
  walk(tree, node => {
    if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'orderUpdated')) viewMenu.push(node)
  })
  viewMenu[0].props.onSelect('archivedShow')
  const shown = applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  }).tree
  // A pinned row offers unpin, an archived one offers unarchive — and the ids
  // must say so, or the dispatcher re-runs the opposite action. The choice is
  // read off the label, exactly as a click on that item would dispatch it.
  const idOf = (menu, label) => {
    const item = menu.props.items.find(candidate => candidate.label === label)
    assert.ok(item, `no item labelled ${label}`)
    return item.id
  }
  const pinnedMenu = menuOf('w1-a')
  const archivedMenu = menuOf('w1-c', shown)
  menuOf('w1-b').props.onSelect(idOf(menuOf('w1-b'), 'menu.pin'))
  pinnedMenu.props.onSelect(idOf(pinnedMenu, 'menu.unpin'))
  archivedMenu.props.onSelect(idOf(archivedMenu, 'menu.unarchive'))
  assert.deepEqual(plain(pinnedMenu.props.items.filter(item => ['pin', 'unpin'].includes(item.id)).map(item => [item.id, item.label])),
    [['unpin', 'menu.unpin']], '置顶中的行给出取消置顶')
  assert.deepEqual(plain(archivedMenu.props.items.filter(item => ['archive', 'unarchive'].includes(item.id)).map(item => [item.id, item.label])),
    [['unarchive', 'menu.unarchive']], '已归档的行给出取消归档')
  assert.deepEqual(plain(applied.calls.filter(call =>
    ['pinSession', 'unpinSession', 'archiveSession', 'unarchiveSession'].includes(call[0]))),
  [['pinSession', 'w1-b'], ['unpinSession', 'w1-a'], ['unarchiveSession', 'w1-c']])
})

test('copying reaches the clipboard service with the right value', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const menu = menuOfRow(region.tree, 'w1-a')
  menu.props.onSelect('copyId')
  menu.props.onSelect('copyCwd')
  // No working directory, no copy action: beta has no `cwd` in the fixtures.
  const noCwd = menuOfRow(region.tree, 'w1-b')
  assert.equal(noCwd.props.items.some(item => item.id === 'copyCwd'), false)
  // The top-level copy action works on its own, without opening 「更多操作」.
  assert.equal(noCwd.props.items.some(item => item.id === 'copyId'), true)
  assert.equal(noCwd.props.items.find(item => item.id === 'more').submenu.some(item => item.id === 'copyId'), false)
  // Copying goes straight to the clipboard, so the writes land there rather than
  // in the host call log.
  assert.deepEqual(applied.clipboardWrites, ['w1-a', '/tmp/w1'])
})

test('the view options menu switches ordering and the archived filter', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const options = []
  walk(region.tree, node => {
    if (node.type === 'stub-menu' && node.props.items.some(item => item.id === 'orderUpdated')) options.push(node)
  })
  assert.equal(options.length, 1)
  options[0].props.onSelect('archivedOnly')
  const filtered = rowsOf(region.render().tree)
  // Only archived sessions remain under the archived-only filter; the fixtures
  // have none, so the region renders no rows at all.
  assert.deepEqual(filtered, [])
})

test('a real workspace offers a new-session seat and the pinned block does not', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const seats = []
  walk(tree, node => {
    if (node.props?.['aria-label'] === 'action.newSession') seats.push(node.props.title)
  })
  assert.deepEqual(seats, ['action.newSession', 'action.newSession'], 'one seat per workspace group')
  let seat = null
  walk(tree, node => { if (node.props?.['aria-label'] === 'action.newSession' && seat === null) seat = node })
  seat.props.onClick({ stopPropagation() {} })
  assert.deepEqual(applied.calls.filter(call => call[0] === 'startSession'), [['startSession', 'w1']])
})

test('a workspace header gesture reorders the durable registry order', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const headerOf = (tree, key) => {
    let group = null
    walk(tree, node => { if (node.props?.['data-dsm-group'] === key) group = node })
    let header = null
    walk(group, node => { if (node.props?.className === 'dsm-section-header') header = node })
    return header
  }
  const beta = headerOf(region.tree, 'w2')
  assert.ok(beta, 'the workspace header is the gesture source')
  beta.props.onPointerDown(pointerEvent())
  // Beta pressed, then marked above alpha: beta becomes first in the registry.
  beta.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1') }))
  headerOf(region.render().tree, 'w2').props.onPointerUp(pointerEvent())
  // The face name is `insertWorkspaceBefore`; the Host call it makes is
  // `insertBefore` on the durable registry order.
  assert.deepEqual(
    applied.calls.filter(call => call[0] === 'insertBefore'),
    [['insertBefore', 'w2', 'w1']],
  )
})

test('the ungrouped bucket is not draggable and hosts no new-session seat', () => {
  const applied = applyPlugin()
  const data = fixtures()
  // A session outside every workspace account lands in the ungrouped bucket.
  data.list.byId.loose = { id: 'loose', displayTitle: 'Loose', running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 1 }
  data.list.ids = [...data.list.ids, 'loose']
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  }
  const { tree } = applied.react.render(applied.registered.Component, props)
  let ungrouped = null
  walk(tree, node => { if (node.props?.['data-dsm-group'] === '') ungrouped = node })
  assert.ok(ungrouped, 'the ungrouped bucket renders')
  assert.equal(ungrouped.props.draggable, undefined)
  const seats = []
  walk(tree, node => { if (node.props?.['aria-label'] === 'action.newSession') seats.push(node) })
  assert.equal(seats.length, 2, 'still one seat per registered workspace only')
})

test('the add-workspace entry registers the picked directory with the host', async () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  const entries = []
  walk(tree, node => { if (node.props?.['aria-label'] === 'action.addWorkspace') entries.push(node) })
  assert.equal(entries.length, 1, 'one entry in the region header')
  entries[0].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(applied.calls.filter(call => call[0] === 'pickDirectory' || call[0] === 'createWorkspace'),
    [['pickDirectory'], ['createWorkspace', '/tmp/picked']])
})

test('a cancelled directory pick registers nothing and stays silent', async () => {
  const applied = applyPlugin()
  applied.setPickResult(null)
  const { tree } = renderRegion(applied)
  let entry = null
  walk(tree, node => { if (node.props?.['aria-label'] === 'action.addWorkspace') entry = node })
  entry.props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(applied.calls.filter(call => call[0] === 'createWorkspace'), [])
  assert.equal(applied.injected.hooks.notice.getSnapshot(), null)
})

test('a rejected pick is reported instead of swallowed', async () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied)
  let entry = null
  walk(tree, node => { if (node.props?.['aria-label'] === 'action.addWorkspace') entry = node })
  // Break the host picker for this call only.
  const original = applied.injected.pickDirectory
  const boom = () => Promise.reject(new Error('picker offline'))
  const patched = { ...applied.injected, pickDirectory: boom }
  const data = fixtures()
  const { tree: failureTree } = applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...patched,
  })
  let failureEntry = null
  walk(failureTree, node => { if (node.props?.['aria-label'] === 'action.addWorkspace') failureEntry = node })
  failureEntry.props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.match(String(applied.injected.hooks.notice.getSnapshot()?.text), /picker offline/)
  assert.ok(entry && original)
})

test('the empty state offers the same add-workspace entry', () => {
  const applied = applyPlugin()
  const data = fixtures()
  data.workspaces.items = []
  data.list.ids = []
  data.list.byId = {}
  const { tree } = applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  })
  const empties = []
  walk(tree, node => { if (node.props?.className === 'dsm-empty-action') empties.push(node) })
  assert.equal(empties.length, 1)
})

test('a block pages its rows and reveals the rest on demand', () => {
  const applied = applyPlugin()
  const data = fixtures()
  const ids = Array.from({ length: 7 }, (_, index) => `p${index}`)
  for (const id of ids) {
    data.list.byId[id] = { id, displayTitle: id, running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: Number(id.slice(1)) }
  }
  data.list.ids = [...data.list.ids, ...ids]
  data.workspaces.items = [{ workspaceId: 'w1', title: 'alpha', path: '/tmp/alpha', sessionIds: ids }]
  const props = {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }
  const rowsIn = (tree, key) => {
    let group = null
    walk(tree, node => { if (node.props?.['data-dsm-group'] === key) group = node })
    return group === null ? [] : rowsOf(group).map(row => row.props['data-dsm-session'])
  }
  const first = applied.react.render(applied.registered.Component, props)
  // The default order is the host's own manual order, which the fixture set to
  // `p0..p6`; paging therefore clips the tail, not the head.
  assert.deepEqual(rowsIn(first.tree, 'w1'), ['p0', 'p1', 'p2', 'p3', 'p4'], 'the base page holds five rows')
  let overflow = null
  walk(first.tree, node => {
    if (node.props?.className === 'dsm-overflow' && node.children[0].startsWith('sessions.expand')) overflow = node
  })
  assert.equal(overflow.props['aria-expanded'], 'false')
  assert.equal(overflow.children[0], 'sessions.expand:{"n":2}')
  overflow.props.onClick()
  const second = applied.react.render(applied.registered.Component, props)
  assert.equal(rowsIn(second.tree, 'w1').length, 7, 'one click reveals the remainder')
  let collapse = null
  walk(second.tree, node => {
    if (node.props?.className === 'dsm-overflow' && node.children[0] === 'sessions.collapse') collapse = node
  })
  assert.ok(collapse)
  collapse.props.onClick()
  assert.equal(rowsIn(applied.react.render(applied.registered.Component, props).tree, 'w1').length, 5)
})

test('a session that needs attention is never hidden by the page', () => {
  const applied = applyPlugin()
  const data = fixtures()
  const ids = Array.from({ length: 7 }, (_, index) => `q${index}`)
  for (const id of ids) {
    data.list.byId[id] = { id, displayTitle: id, running: id === 'q6', blank: false, retainedBy: { mainView: 0 }, updatedAt: Number(id.slice(1)) }
  }
  data.list.ids = ids
  data.workspaces.items = [{ workspaceId: 'w1', title: 'alpha', path: '/tmp/alpha', sessionIds: ids }]
  const { tree } = applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  })
  // `q6` runs, so the page opens far enough to include it, and nothing is hidden.
  assert.equal(rowsOf(tree).some(row => row.props['data-dsm-session'] === 'q6'), true)
  let overflow = null
  walk(tree, node => { if (node.props?.className === 'dsm-overflow') overflow = node })
  assert.equal(overflow, null)
})

test('the narrow rail keeps the sidebar expandable and renders no rows', () => {
  const applied = applyPlugin()
  const { tree } = renderRegion(applied, { wide: false })
  assert.deepEqual(rowsOf(tree), [])
  let expanded = 0
  walk(tree, node => { if (node.props?.['aria-label'] === 'section.workspaces') expanded++ })
  assert.equal(expanded, 1)
})

test('the region watches the job roster of every row it paints, and releases on unmount', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  // Every rendered row owns a roster. Without this watch the Host keeps `rows`
  // empty for that session, which is why the "background job running" mark used
  // to appear only for the session the shipped jobs control happened to watch.
  for (const id of ['pinned', 'w1-a', 'w1-b', 'w1-c', 'w2-a']) {
    assert.ok(applied.watched.has(id), `${id} is watched`)
  }
  // A subagent child has no row of its own; its jobs fold into the parent's
  // status, so the parent's watch has to reach the subtree below it.
  assert.ok(applied.watched.has('child'), 'the visible subtree is watched through its parent')
  // The registration's own lifetime releases every stream it opened.
  for (const cleanup of region.cleanups) cleanup()
  assert.equal(applied.watched.size, 0, 'no stream outlives the region')
  // A re-render with the same set opens nothing: the key, not the snapshot
  // identity, decides whether streams are re-established.
  const opened = applied.calls.filter(call => call[0] === 'watchRows').length
  region.render()
  assert.equal(applied.calls.filter(call => call[0] === 'watchRows').length, opened)
})

test('folding a block drops the job streams of the rows it hides', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  let header = null
  walk(region.tree, node => {
    if (node.props?.className === 'dsm-section-header' && node.props?.title === '/tmp/alpha') header = node
  })
  assert.ok(header, 'the alpha workspace header is rendered')
  header.props.onClick()
  region.render()
  // Hidden rows keep no stream: a folded project must not keep paying for
  // rosters nobody can see.
  assert.equal(applied.watched.has('w1-a'), false)
  assert.equal(applied.watched.has('child'), false)
  // The blocks still on screen keep theirs.
  assert.ok(applied.watched.has('pinned'), 'the pinned block stays watched')
  assert.ok(applied.watched.has('w2-a'), 'the other workspace stays watched')
})

test('a host without the job service fails open instead of blocking the region', () => {
  const applied = applyPlugin({ withJobs: false })
  const region = renderRegion(applied, { useJobs: () => undefined })
  assert.ok(rowsOf(region.tree).length > 0, 'the list still renders')
  assert.equal(applied.calls.some(call => call[0] === 'watchRows'), false)
})

test('folders render a tree of sections without becoming workspace drag groups', () => {
  const applied = applyPlugin()
  applied.injected.folderStore.set(folderState())
  const region = renderRegion(applied)
  // The chip strip is gone: folder names live once, as tree section headers.
  assert.equal(nodesWithClass(region.tree, 'dsm-folder-strip').length, 0)
  assert.equal(nodesWithClass(region.tree, 'dsm-folder-chip').length, 0)

  const sections = []
  walk(region.tree, node => { if (node.props?.['data-dsm-folder'] !== undefined) sections.push(node) })
  assert.deepEqual(plain(sections.map(section => section.props['data-dsm-folder'])),
    ['w1:f:f-1', 'w1:f:f-2', 'w1:u'])
  // The folder wrapper must not become a workspace drag target.
  assert.equal(sections[0].props['data-dsm-group'], undefined)
  assert.equal(nodesWithClass(region.tree, 'dsm-folder-header').length, 3)

  assert.deepEqual(plain(rowsOf(region.tree).map(row => row.props['data-dsm-session'])),
    ['pinned', 'w1-a', 'w1-b', 'w1-c', 'w2-a'])
})

test('collapsing a folder section hides its rows without touching the host', () => {
  const applied = applyPlugin()
  applied.injected.folderStore.set(folderState())
  const region = renderRegion(applied)
  const headers = nodesWithClass(region.tree, 'dsm-folder-header')
  headers[0].props.onClick()
  const tree = region.render().tree
  assert.deepEqual(plain(rowsOf(tree).map(row => row.props['data-dsm-session'])),
    ['pinned', 'w1-b', 'w1-c', 'w2-a'])
  assert.equal(moves(applied.calls).length, 0)
  assert.equal(applied.calls.some(call => call[0] === 'openSession'), false)
})

test('the row folder submenu marks the current folder and assigns without a host write', () => {
  const applied = applyPlugin()
  applied.injected.folderStore.set(folderState())
  const region = renderRegion(applied)
  const menu = menuOfRow(region.tree, 'w1-a')
  const folder = menu.props.items.find(item => item.id === 'folder')
  assert.ok(folder, 'the row menu offers the folder submenu')
  const entries = folder.submenu.filter(entry => entry.type !== 'separator')
  assert.deepEqual(plain(entries.map(entry => entry.id)),
    ['folder:none', 'folder:f-1', 'folder:f-2', 'folder:new'])
  const current = entries.find(entry => entry.id === 'folder:f-1')
  assert.ok(current?.icon, 'the current folder carries a check icon')
  assert.equal(current.icon.props.size, 14)

  menu.props.onSelect('folder:f-2')
  const snapshot = plain(applied.injected.folderStore.getSnapshot())
  assert.equal(snapshot.workspaces.w1.assign['w1-a'], 'f-2')
  assert.equal(moves(applied.calls).length, 0)
})

test('a read-only folder state hides the switcher and refuses writes', () => {
  const applied = applyPlugin()
  applied.injected.folderStore.set({ v: 2, workspaces: { w1: { folders: [], assign: {} } } })
  const region = renderRegion(applied)
  assert.equal(nodesWithClass(region.tree, 'dsm-folder-strip').length, 0)
  const menu = menuOfRow(region.tree, 'w1-a')
  const folder = menu.props.items.find(item => item.id === 'folder')
  assert.deepEqual(plain(folder.submenu.map(entry => entry.id)), ['folder:readonly'])
  assert.equal(folder.submenu[0].disabled, true)

  const before = applied.injected.folderStore.getSnapshot()
  assert.equal(applied.injected.folderActions.assign('w1', 'w1-a', 'f-1'), undefined)
  assert.equal(applied.injected.folderStore.getSnapshot(), before)
})

test('a drag across folders is refused instead of writing an invalid anchor', () => {
  const applied = applyPlugin()
  applied.injected.folderStore.set(folderState())
  const region = renderRegion(applied)
  const source = rowsOf(region.tree).find(row => row.props['data-dsm-session'] === 'w1-a')
  source.props.onPointerDown(pointerEvent())
  source.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('w1-b', 0, 32, 'w1:f-2') }))
  source.props.onPointerUp(pointerEvent())
  assert.equal(moves(applied.calls).length, 0)
  const target = rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'w1-b')
  assert.equal(target?.props['data-drop'], undefined)
})

test('the create dialog adds the folder and files the invoking session', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  assert.equal(nodesWithClass(region.tree, 'dsm-folder-strip').length, 0)
  const menu = menuOfRow(region.tree, 'w1-a')
  const folder = menu.props.items.find(item => item.id === 'folder')
  assert.deepEqual(plain(folder.submenu.map(entry => entry.id)), ['folder:new'])
  menu.props.onSelect('folder:new')

  let tree = region.render().tree
  const input = nodesWithClass(tree, 'dsm-rename-input')[0]
  assert.ok(input, 'the create dialog offers a name field')
  input.props.onChange({ target: { value: 'New folder' } })
  tree = region.render().tree
  let form = null
  walk(tree, node => { if (node.type === 'form') form = node })
  assert.ok(form, 'the dialog is a form')
  form.props.onSubmit({ preventDefault() {} })

  const snapshot = plain(applied.injected.folderStore.getSnapshot())
  const folders = snapshot.workspaces.w1.folders
  assert.equal(folders.length, 1)
  assert.equal(folders[0].name, 'New folder')
  assert.equal(snapshot.workspaces.w1.assign['w1-a'], folders[0].id)
  assert.equal(moves(applied.calls).length, 0)
})

test('the workspace menu creates the first folder without a session', () => {
  const applied = applyPlugin()
  applied.injected.folderStore.set(folderState())
  const region = renderRegion(applied)
  // Both workspaces expose the menu entry; w1 already has folders, w2 does not.
  // The entry lives in the menu because a dedicated seat cost name width while
  // sitting invisible at rest.
  const menus = (tree) => {
    const found = []
    walk(tree, node => {
      if (node.type !== 'stub-menu') return
      const items = node.props?.items || []
      if (!items.some(item => item.id === 'folder' && item.label === 'folders.new')) return
      found.push(node)
    })
    return found
  }
  assert.equal(menus(region.tree).length, 2)
  menus(region.tree)[1].props.onSelect('folder')

  let tree = region.render().tree
  const input = nodesWithClass(tree, 'dsm-rename-input')[0]
  assert.ok(input, 'the workspace create dialog offers a name field')
  input.props.onChange({ target: { value: 'Workspace only' } })
  tree = region.render().tree
  let form = null
  walk(tree, node => { if (node.type === 'form') form = node })
  assert.ok(form, 'the dialog is a form')
  form.props.onSubmit({ preventDefault() {} })

  const snapshot = plain(applied.injected.folderStore.getSnapshot())
  assert.equal(snapshot.workspaces.w2.folders.length, 1)
  assert.equal(snapshot.workspaces.w2.folders[0].name, 'Workspace only')
  assert.equal(Object.keys(snapshot.workspaces.w2.assign ?? {}).length, 0)
  // The entry survives creation; the new section appears inside the workspace.
  assert.equal(menus(region.render().tree).length, 2)
  assert.ok(nodesWithClass(region.render().tree, 'dsm-folder-header').length >= 4)
})

test('the storage listener adopts another window and is removed on cleanup', () => {
  const applied = applyPlugin()
  const listeners = applied.windowListeners.get('storage')
  assert.ok(listeners && listeners.size > 0, 'apply registers the storage listener')
  const next = {
    v: 1,
    workspaces: { w1: { folders: [{ id: 'f-9', name: 'Remote' }], assign: { 'w1-a': 'f-9' } } },
  }
  for (const listener of listeners) {
    listener({ key: 'dsh-plugin:dsh-session-manager:folders', newValue: JSON.stringify(next) })
  }
  assert.deepEqual(plain(applied.injected.folderStore.getSnapshot()), next)

  for (const effect of applied.effects) if (typeof effect.dispose === 'function') effect.dispose()
  assert.equal((applied.windowListeners.get('storage')?.size ?? 0), 0)
})

test('yielding disposes the region and the footer action takes it back', () => {
  const applied = applyPlugin()
  const footer = applied.registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'the sidebar foot carries the takeover toggle')
  const regions = () => applied.registrations.filter(entry => entry.options.name === 'sidebar.workspaces')
  assert.equal(regions().length, 1)
  footer.options.inject().setTakeover(false)
  assert.equal(regions().length, 0, 'yielding removes the workspace registration')
  footer.options.inject().setTakeover(true)
  assert.equal(regions().length, 1, 'taking over again restores the registration')
})

test('a workspace with no session keeps its header, create seat and rename entry', () => {
  const applied = applyPlugin()
  const data = fixtures()
  const workspaces = {
    ...data.workspaces,
    items: [...data.workspaces.items, { workspaceId: 'w3', title: 'empty', path: '/tmp/empty', sessionIds: [] }],
  }
  const region = renderRegion(applied, { useWorkspaces: selector => selector(workspaces) })
  let group = null
  walk(region.tree, node => { if (node.props?.['data-dsm-group'] === 'w3') group = node })
  // The Host registry lists it, so the list must show it: otherwise the created
  // workspace has no reachable "new session" seat anywhere in this view.
  assert.ok(group, 'the empty workspace renders as a group')
  assert.ok(textsOf(group).includes('empty'), 'the workspace title is shown')
  const seats = []
  walk(group, node => { if (node.props?.['aria-label'] === 'action.newSession') seats.push(node) })
  assert.equal(seats.length, 1, 'the header carries the new-session seat')
  const emptyLines = nodesWithClass(group, 'dsm-empty-row')
  assert.equal(emptyLines.length, 1, 'the empty block says so instead of looking broken')
  assert.deepEqual(textsOf(emptyLines[0]), ['empty.workspace'])
  let menu = null
  walk(group, node => {
    const items = node.type === 'stub-menu' ? node.props?.items || [] : []
    if (items.some(item => item.id === 'rename' && item.label === 'menu.renameWorkspace')) menu = node
  })
  assert.ok(menu, 'the workspace header carries the rename entry')
})

test('the workspace menu opens the rename dialog and the face renames through the host', async () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  let menu = null
  walk(region.tree, node => {
    const items = node.type === 'stub-menu' ? node.props?.items || [] : []
    if (items.some(item => item.id === 'rename' && item.label === 'menu.renameWorkspace')) menu = node
  })
  menu.props.onSelect('rename')
  const tree = region.render().tree
  let modal = null
  walk(tree, node => { if (node.type === 'stub-modal') modal = node })
  assert.equal(modal?.props?.title, 'dialog.renameWorkspaceTitle', 'the dialog is the workspace one')
  // The dialog writes through the Host service with Host identities; a rejected
  // rename keeps the dialog open (the dialog lane drives the rejection).
  await applied.injected.renameWorkspace('w1', 'renamed')
  assert.deepEqual(plain(applied.calls.filter(call => call[0] === 'renameWorkspace')),
    [['renameWorkspace', 'w1', 'renamed']])
})

test('the sidebar foot names itself when wide and hints once after yielding', () => {
  const applied = applyPlugin()
  const footer = applied.registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  const face = footer.options.inject()
  const renderFooter = wide => applied.react.render(footer.Component, { wide, t: key => key, ...face }).tree
  const toasts = (tree) => {
    const found = []
    walk(tree, node => { if (node.type === 'stub-toast') found.push(node) })
    return found
  }
  const wide = renderFooter(true)
  let button = null
  walk(wide, node => { if (node.props?.className === 'dsm-takeover') button = node })
  assert.equal(button.props['data-wide'], 'true')
  // The wide sidebar names the way back in words instead of a lone icon.
  assert.deepEqual(textsOf(wide), ['toggle.yield'])
  const rail = renderFooter(false)
  assert.deepEqual(textsOf(rail), [], 'the 56px rail renders the icon only')
  let railButton = null
  walk(rail, node => { if (node.props?.className === 'dsm-takeover') railButton = node })
  assert.equal(railButton.props.title, 'toggle.yield', 'the tooltip still names the action')
  // Yielding once says where the switch went; the button itself flips.
  button.props.onClick()
  const yielded = renderFooter(true)
  assert.deepEqual(textsOf(yielded), ['toggle.resume'])
  assert.equal(toasts(yielded).length, 1)
  assert.equal(toasts(yielded)[0].props.text, 'toggle.hint')
  toasts(yielded)[0].props.onDone()
  const quiet = renderFooter(true)
  assert.equal(toasts(quiet).length, 0)
  let again = null
  walk(quiet, node => { if (node.props?.className === 'dsm-takeover') again = node })
  again.props.onClick()
  const back = renderFooter(true)
  let claimed = null
  walk(back, node => { if (node.props?.className === 'dsm-takeover') claimed = node })
  claimed.props.onClick()
  const second = renderFooter(true)
  assert.equal(toasts(second).length, 0, 'the hint is shown once per profile')
})

test('filing a row into a folder keeps that folder other sessions', () => {
  const applied = applyPlugin()
  const injected = applied.injected
  const members = ['w1-a', 'pinned', 'w1-b', 'w1-c']
  injected.folderActions.create('w1', 'Design', { id: 'f-1', memberIds: members, ready: true })
  injected.folderActions.create('w1', 'Triage', { id: 'f-2', memberIds: members, ready: true })
  // Two sessions already filed in Design; the drag files a third into Triage.
  injected.folderActions.assign('w1', 'w1-a', 'f-1', { ready: true, memberIds: members })
  injected.folderActions.assign('w1', 'w1-b', 'f-1', { ready: true, memberIds: members })
  const region = renderRegion(applied)
  const row = rowsOf(region.tree).find(node => node.props?.['data-dsm-session'] === 'w1-c')
  assert.ok(row, 'the unfiled row renders')
  const folder = {
    getAttribute: name => (name === 'data-dsm-folder-id' ? 'f-2' : name === 'data-dsm-folder-ws' ? 'w1' : null),
    closest: selector => (selector === '[data-dsm-folder-id]' ? folder : null),
    getBoundingClientRect: () => ({ top: 0, bottom: 28, height: 28, left: 0, right: 240 }),
  }
  row.props.onPointerDown(pointerEvent({ currentTarget: rowElement('w1-c') }))
  row.props.onPointerMove(pointerEvent({ clientX: 20, clientY: 40, target: folder }))
  row.props.onPointerUp()
  const membersOf = (tree, folderId) => {
    let group = null
    walk(tree, node => { if (node.props?.['data-dsm-folder-id'] === folderId) group = node })
    return rowsOf(group).map(node => node.props['data-dsm-session'])
  }
  const tree = region.render().tree
  // The bug this pins: pruning used the section's rows instead of the
  // workspace's members, so filing one row emptied every other folder.
  assert.deepEqual(membersOf(tree, 'f-1').sort(), ['w1-a', 'w1-b'])
  assert.deepEqual(membersOf(tree, 'f-2').sort(), ['w1-c'])
  // The gesture is over: no row may keep `data-dragging` (its half-opacity is
  // what made a filed row look recoloured).
  const dragging = rowsOf(tree).filter(node => node.props?.['data-dragging'] === 'true')
  assert.deepEqual(dragging, [])
})


/** A fixture where w1-a has three subagents, one of them running, each with a model. */
function subagentFixture() {
  const data = fixtures()
  const sel = (model, effort) => ({ modelSelection: { lastUsed: { provider: 'gateway-a', model, ...(effort ? { reasoningEffort: effort } : {}) } } })
  data.list.byId.child.projectionValues = { ...sel('DeepSeek-V4.1-Flash', 'high'), tokenUsage: { uncachedInputTokens: 1000, outputTokens: 500, cacheReadTokens: 48_000_000, cacheWriteTokens: 0 } }
  data.list.byId.done = { id: 'done', parentId: 'w1-a', origin: 'subagent', displayTitle: 'Done', running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 1, projectionValues: sel('Opus') }
  data.list.byId.old = { id: 'old', parentId: 'w1-a', origin: 'subagent', displayTitle: 'Old', running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 1 }
  data.list.projectionsBySession = {
    'w1-a': { state: 'ready', values: { subagentCatalog: [
      { id: 'child', label: 'stage one', name: 'stage-1', mode: 'continuable' },
      { id: 'done', label: 'stage two', name: 'stage-2', mode: 'continuable' },
      { id: 'old', mode: 'one-shot' },
    ] } },
  }
  return data
}

function slotProps(applied, data, extra = {}) {
  return {
    useSessions: (selector) => selector(data.list),
    useSessionStatus: selector => selector(data.statuses),
    useSession: selector => selector({ subagent: null }),
    useProjection: () => false,
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...extra,
  }
}

const textsOf = (node) => {
  const out = []
  walk(node, n => { for (const child of n.props?.children || []) if (typeof child === 'string') out.push(child) })
  return out
}
const findAll = (tree, test) => { const hits = []; walk(tree, node => { if (test(node)) hits.push(node) }); return hits }

test('the left-list chip counts only running subagents', () => {
  const applied = applyPlugin()
  const data = subagentFixture()
  const props = {
    wide: true, expandSidebar: () => {}, useNotice: selector => selector(undefined),
    useWorkspaces: selector => selector(data.workspaces), useJobs: selector => selector(data.jobs),
    ...slotProps(applied, data), ...applied.injected,
  }
  const tree = applied.react.render(applied.registered.Component, props).tree
  const chip = findAll(tree, node => node.props?.className === 'dsm-subs')[0]
  assert.ok(chip, 'w1-a has a running subagent')
  assert.deepEqual(chip.props.children, ['1'], 'one running, history not summed')
  data.list.byId.child.running = false
  const idle = applied.react.render(applied.registered.Component, props).tree
  assert.equal(findAll(idle, node => node.props?.className === 'dsm-subs').length, 0, 'no chip when nothing runs')
})

test('the rebuilt catalog shadows the native seats and shows each child with its model', async () => {
  const applied = applyPlugin()
  const data = subagentFixture()
  const catalog = applied.registrations.find(entry => entry.options.name === 'conversation.session.header.actions' && entry.options.id === 'subagent-catalog')
  assert.ok(catalog, 'the native catalog id is shadowed')
  assert.ok(catalog.options.priority < 0, 'with a winning priority')
  assert.ok(catalog.options.children?.['conversation.session.header.actions.subagent.footer'], 'the team footer seat is kept')
  const lineage = applied.registrations.find(entry => entry.options.name === 'conversation.session.header.lineage')
  assert.ok(lineage && lineage.options.priority < 0, 'the lineage switcher is shadowed')

  const props = slotProps(applied, data, { sessionId: 'w1-a', ...catalog.options.inject('w1-a') })
  const event = { stopPropagation() {}, preventDefault() {}, pointerType: 'mouse' }
  const trigger = findAll(applied.react.render(catalog.Component, props).tree, node => node.props?.className === 'dsm-sa-trigger')[0]
  assert.ok(trigger, 'a root session shows the count trigger')
  trigger.props.onClick(event)
  const tree = applied.react.render(catalog.Component, props).tree
  const rows = findAll(tree, node => node.props?.className === 'dsm-sa-row')
  assert.deepEqual(rows.map(row => row.props['data-dsm-subagent']), ['child', 'done', 'old'], 'catalog order')
  const first = textsOf(rows[0])
  for (const want of ['stage one', 'stage-1', 'DeepSeek-V4.1-Flash', 'high']) assert.ok(first.includes(want), want)
  // Two text lines: mode and activity live in the row tooltip, not a third line.
  assert.equal(rows[0].props.title, 'stage one\nstage-1 · sa.mode.continuable · sa.activity.running\ngateway-a/DeepSeek-V4.1-Flash · high')
  assert.ok(first.some(text => text.startsWith('sa.tokens:') && text.includes('48')), 'tokens shown')
  assert.ok(textsOf(rows[1]).includes('effort.default'), 'a missing effort says default')
  assert.ok(textsOf(rows[2]).includes('subagents.modelUnknown'))

  // Copy name and id without opening; then open the row as a subagent address.
  const [copyName, copyId] = findAll(rows[0], node => node.props?.className === 'dsm-copy')
  copyName.props.onClick(event)
  copyId.props.onClick(event)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(applied.clipboardWrites.slice(-2), ['stage-1', 'child'])
  assert.ok(!applied.calls.some(call => call[0] === 'openSession'))
  rows[1].props.onClick(event)
  assert.equal(JSON.stringify(applied.calls.filter(call => call[0] === 'openSession').at(-1)),
    JSON.stringify(['openSession', { parentSessionId: 'w1-a', childSessionId: 'done', mode: 'continuable' }]))
})

test('a child session gets the switcher and its own model badge', () => {
  const applied = applyPlugin()
  const data = subagentFixture()
  const lineage = applied.registrations.find(entry => entry.options.name === 'conversation.session.header.lineage')
  const props = slotProps(applied, data, { lineageSessionId: 'child', displayTitle: 'Child', ...lineage.options.inject('child') })
  const tree = applied.react.render(lineage.Component, props).tree
  const switcher = findAll(tree, node => node.props?.className === 'dsm-sa-switcher')[0]
  assert.ok(switcher)
  assert.ok(textsOf(switcher).includes('stage one'), 'the switcher names the current child by its label')
  const rootProps = slotProps(applied, data, { lineageSessionId: 'w1-a', displayTitle: 'Alpha', ...lineage.options.inject('w1-a') })
  assert.equal(applied.react.render(lineage.Component, rootProps).tree, null, 'a root session has no breadcrumb')

  const badge = applied.registrations.find(entry => entry.options.id === 'dsh-session-manager-model')
  // Between the preset label (-10) and the subagent count (10): never between
  // the count and background tasks (20).
  assert.ok(badge.options.order > -10 && badge.options.order < 10, `model badge order ${badge.options.order}`)
  const badgeTree = applied.react.render(badge.Component, slotProps(applied, data, { sessionId: 'child' })).tree
  assert.deepEqual(textsOf(badgeTree), ['DeepSeek-V4.1-Flash', 'high'])
  assert.equal(applied.react.render(badge.Component, slotProps(applied, data, { sessionId: 'w1-b' })).tree, null)
})

test('the header names the session workspace as passive text, a subagent its root workspace', () => {
  const applied = applyPlugin()
  const data = subagentFixture()
  const badge = applied.registrations.find(entry => entry.options.id === 'dsh-session-manager-workspace')
  assert.ok(badge, 'registered in the header actions')
  assert.ok(badge.options.order < -10, 'ahead of the preset label')
  const face = badge.options.inject('child')
  // Without the global useWorkspaces hook the badge reads the Host source,
  // whose methods depend on `this`.
  const fallback = applied.react.render(badge.Component, slotProps(applied, data, { sessionId: 'child', ...face })).tree
  assert.ok(textsOf(fallback).includes('alpha'), 'the Host workspace source is read bound')
  const props = slotProps(applied, data, { sessionId: 'child', useWorkspaces: selector => selector(data.workspaces), ...face })
  const tree = applied.react.render(badge.Component, props).tree
  assert.ok(textsOf(tree).includes('alpha'), 'a subagent shows its root session workspace')
  assert.match(tree.props.title, /\/tmp\/alpha/)
  // Like the preset label beside it: not a button, nothing to click.
  assert.equal(tree.type, 'span')
  assert.equal(tree.props.onClick, undefined)
  const orphan = applied.react.render(badge.Component, { ...props, sessionId: 'nowhere' }).tree
  assert.equal(orphan, null, 'no badge for a session outside every workspace')
})

test('opening a session elsewhere unfolds the blocks that hide its row', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const headerOf = (tree, className, index = 0) => {
    const found = []
    walk(tree, node => { if (node.props?.className === className) found.push(node) })
    return found[index]
  }
  // Fold the whole project block: w2-a is no longer painted.
  headerOf(region.tree, 'dsm-heading-header', 1).props.onClick()
  const folded = region.render().tree
  assert.ok(!rowsOf(folded).some(row => row.props['data-dsm-session'] === 'w2-a'))
  // A system notification (or any other surface) opens w2-a.
  region.data.list.byId.pinned.retainedBy = { mainView: 0 }
  region.data.list.byId['w2-a'].retainedBy = { mainView: 1 }
  region.render()
  const shown = region.render().tree
  assert.ok(rowsOf(shown).some(row => row.props['data-dsm-session'] === 'w2-a'), 'its block unfolds')
  assert.equal(applied.calls.some(call => call[0] === 'openSession'), false, 'revealing never opens anything')
})

test('the catalog keeps the team board seat through the renderer hook prop', () => {
  const applied = applyPlugin()
  const data = subagentFixture()
  const catalog = applied.registrations.find(entry => entry.options.name === 'conversation.session.header.actions' && entry.options.id === 'subagent-catalog')
  const face = catalog.options.inject('w1-b')
  delete face.hooks
  const footerCalls = []
  // A root session with no subagents but a team task: the renderer hands the
  // footer availability as `useFooterAvailable`, never as raw `hooks`.
  const props = slotProps(applied, data, {
    sessionId: 'w1-b',
    ...face,
    useFooterAvailable: selector => selector(true),
    useProjection: (_key, selector) => selector({ enabled: true, tasks: [{ status: 'pending' }] }),
    renderSlot: (key) => { footerCalls.push(key); return { type: 'team-board', props: { children: [] } } },
  })
  const event = { stopPropagation() {}, preventDefault() {}, pointerType: 'mouse' }
  const first = applied.react.render(catalog.Component, props).tree
  const trigger = findAll(first, node => node.props?.className === 'dsm-sa-trigger')[0]
  assert.ok(trigger, 'the entry shows for a team with tasks even without subagents')
  trigger.props.onClick(event)
  const opened = applied.react.render(catalog.Component, props).tree
  assert.ok(findAll(opened, node => node.type === 'team-board').length === 1, 'the team board renders at the bottom')
  assert.deepEqual(footerCalls.filter(key => key === 'conversation.session.header.actions.subagent.footer').length > 0, true)
})

test('a running subagent in the left list opens through its parent address', () => {
  const applied = applyPlugin()
  const data = subagentFixture()
  const props = {
    wide: true, expandSidebar: () => {}, useNotice: selector => selector(undefined),
    useWorkspaces: selector => selector(data.workspaces), useJobs: selector => selector(data.jobs),
    ...slotProps(applied, data), ...applied.injected,
  }
  const render = () => applied.react.render(applied.registered.Component, props).tree
  findAll(render(), node => node.props?.className === 'dsm-subs')[0].props.onClick({ stopPropagation() {} })
  const row = findAll(render(), node => node.props?.className === 'dsm-sub')[0]
  row.props.onClick({ stopPropagation() {} })
  assert.equal(JSON.stringify(applied.calls.filter(call => call[0] === 'openSession').at(-1)),
    JSON.stringify(['openSession', { parentSessionId: 'w1-a', childSessionId: 'child', mode: 'continuable' }]))
})

test('a pinned reorder that fails half-way pins back what it took away', async () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const pinned = ['p1', 'p2', 'p3']
  for (const id of pinned) region.data.list.byId[id] = { id, displayTitle: id, running: false, blank: false, retainedBy: { mainView: 0 }, updatedAt: 1 }
  region.data.workspaces.pinnedSessionIds = [...pinned]
  region.data.workspaces.items[0].sessionIds.push(...pinned)
  const writes = []
  let failed = false
  region.props.unpinSessionAsync = async (id) => { writes.push(['unpin', id]) }
  region.props.pinSessionAsync = async (id) => {
    writes.push(['pin', id])
    // The first re-pin of the plan fails.
    if (!failed) { failed = true; throw new Error('pin refused') }
  }
  const tree = region.render().tree
  const source = rowsOf(tree).find(row => row.props['data-dsm-session'] === 'p3')
  source.props.onPointerDown(pointerEvent())
  source.props.onPointerMove(pointerEvent({ clientY: 4, target: rowElement('p1') }))
  rowsOf(region.render().tree).find(row => row.props['data-dsm-session'] === 'p3').props.onPointerUp(pointerEvent())
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve))
  const unpinned = writes.filter(([kind]) => kind === 'unpin').map(([, id]) => id)
  const repinned = writes.filter(([kind]) => kind === 'pin').slice(1).map(([, id]) => id)
  // Everything the plan unpinned is pinned again after the failure.
  for (const id of unpinned) assert.ok(repinned.includes(id), `${id} is pinned back`)
  assert.ok(unpinned.length > 0)
})

test('workspace archive confirms, hides, restores and the archived view opens', () => {
  const applied = applyPlugin()
  const region = renderRegion(applied)
  const workspaceMenu = (tree, key) => {
    let group = null
    walk(tree, node => { if (node.props?.['data-dsm-group'] === key) group = node })
    assert.ok(group, `workspace group ${key} renders`)
    let menu = null
    walk(group, node => {
      if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'select')) menu = node
    })
    return menu
  }
  const viewMenu = (tree) => {
    let menu = null
    walk(tree, node => {
      if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'orderUpdated')) menu = node
    })
    return menu
  }
  let tree = region.tree
  const menu = workspaceMenu(tree, 'w2')
  assert.ok(menu, 'workspace menu exposes archive')
  menu.props.onSelect('archive')
  tree = region.render().tree
  assert.deepEqual(plain(applied.injected.workspaceArchiveStore.getSnapshot().workspaceIds), [],
    'archiving opens a confirmation instead of hiding immediately')
  let confirmModal = null
  walk(tree, node => {
    if (node.type === 'stub-modal' && node.props.open === true && node.props.title === 'workspaceArchive.confirmTitle') confirmModal = node
  })
  assert.ok(confirmModal, 'archive workspace confirmation renders')
  let confirm = null
  walk(confirmModal, node => { if (node.props?.className === 'dsm-confirm-danger') confirm = node })
  assert.ok(confirm, 'archive workspace confirmation exposes its confirm action')
  confirm.props.onClick()
  tree = region.render().tree
  assert.deepEqual(plain(applied.injected.workspaceArchiveStore.getSnapshot().workspaceIds), ['w2'])
  let hiddenGroup = null
  walk(tree, node => { if (node.props?.['data-dsm-group'] === 'w2') hiddenGroup = node })
  assert.equal(hiddenGroup, null, 'confirmed workspace is hidden')

  const views = viewMenu(tree)
  assert.ok(views, 'view menu renders')
  views.props.onSelect('workspaceArchiveOpen')
  tree = region.render().tree
  let restore = null
  walk(tree, node => { if (node.props?.className === 'dsm-archive-restore') restore = node })
  assert.ok(restore, 'archived workspace view opens without a ReferenceError')
  restore.props.onClick()
  tree = region.render().tree
  assert.deepEqual(plain(applied.injected.workspaceArchiveStore.getSnapshot().workspaceIds), [])
  let backBtn = null
  walk(tree, node => { if (node.props?.className === 'dsm-queue-back') backBtn = node })
  assert.ok(backBtn, 'workspace archive view exposes back-to-list button')
  backBtn.props.onClick()
  tree = region.render().tree
  let restoredGroup = null
  walk(tree, node => { if (node.props?.['data-dsm-group'] === 'w2') restoredGroup = node })
  assert.ok(restoredGroup, 'restored workspace returns to the tree')
})

test('command palette uses the same visibility projection for local rows and host search', async () => {
  const applied = applyPlugin()
  applied.injected.workspaceArchiveStore.set({ v: 1, workspaceIds: ['w2'] })
  const region = renderRegion(applied)
  let open = null
  walk(region.tree, node => {
    if (node.props?.className === 'dsm-head-action' && node.props.title === 'palette.open') open = node
  })
  assert.ok(open, 'header palette entry renders')
  open.props.onClick()
  let tree = region.render().tree
  const paletteHas = (id) => {
    let found = false
    walk(tree, node => { if (node.props?.['data-dsm-palette'] === id) found = true })
    return found
  }
  assert.equal(paletteHas('session:w2-a'), false, 'local palette list hides an archived workspace')
  assert.equal(paletteHas('session:w1-a'), true)

  applied.setSearchResult({
    items: [
      { sessionId: 'w2-a', snippet: 'from hidden workspace' },
      { sessionId: 'w1-a', snippet: 'from visible workspace' },
    ],
    hasMore: false,
  })
  let input = null
  walk(tree, node => { if (node.props?.className === 'dsm-palette-input') input = node })
  assert.ok(input, 'palette input renders')
  input.props.onChange({ target: { value: 'gamma' } })
  tree = region.render().tree
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
  tree = region.render().tree
  assert.equal(paletteHas('session:w2-a'), false, 'host search hits also obey workspace visibility')
  assert.equal(paletteHas('session:w1-a'), true)
})

test('priority grouping keeps row workspace identity for keyboard and drag moves', async () => {
  const applied = applyPlugin()
  applied.injected.priorityStore.set({ 'w1-a': 'p1', 'w1-b': 'p1', 'w2-a': 'p1' })
  const region = renderRegion(applied)
  let views = null
  walk(region.tree, node => {
    if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'orderUpdated')) views = node
  })
  assert.ok(views)
  views.props.onSelect('groupPriority')
  const tree = region.render().tree
  const row = rowsOf(tree).find(candidate => candidate.props['data-dsm-session'] === 'w1-b')
  assert.ok(row, 'w1-b renders in a priority bucket')
  assert.equal(typeof row.props.onPointerDown, 'function', 'priority rows remain draggable')
  row.props.onKeyDown(withTarget(keyEvent('ArrowDown'), row))
  await new Promise(resolve => setImmediate(resolve))
  const calls = moves(applied.calls)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].slice(0, 3), ['insertSessionBefore', 'w1', 'w1-b'])
  const rowMenu = menuOfRow(tree, 'w1-b')
  assert.ok(rowMenu)
  rowMenu.props.onSelect('moveDown')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(moves(applied.calls).length, 2, 'row menu move reaches the host inside priority grouping')
})

test('needs-attention header entry opens a flat queue and directly jumps to the picked session', () => {
  const applied = applyPlugin()
  const data = fixtures()
  data.workspaces.archivedSessionIds = ['w1-c']
  applied.injected.workspaceArchiveStore.set({ v: 1, workspaceIds: ['w2'] })
  const statuses = new Map([
    ['w1-a', { pendingInteraction: 'approval' }],
    ['w1-c', { completionUnread: true }],
    ['w2-a', { pendingInteraction: 'question' }],
  ])
  // Collapse workspace w1 so a waiting session would normally be hidden inside a folded group.
  applied.injected.uiStateActions.update({ collapsed: { w1: true } })
  const render = () => applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }).tree
  let tree = render()
  let attnBtn = null
  walk(tree, node => {
    if (node.props?.className === 'dsm-head-attention') attnBtn = node
  })
  assert.ok(attnBtn, 'needs-attention header pill renders')
  assert.match(attnBtn.props.title, /"n":1/, 'archived session and archived workspace do not raise the count')
  assert.equal(rowsOf(tree).some(row => row.props['data-dsm-session'] === 'w1-a'), false, 'w1 is initially collapsed in the tree')
  attnBtn.props.onClick()
  tree = render()
  let queueHead = null
  walk(tree, node => { if (node.props?.className === 'dsm-queue-head') queueHead = node })
  assert.ok(queueHead, 'clicking needs-attention opens the flat queue panel')
  const queueRows = rowsOf(tree)
  assert.deepEqual(plain(queueRows.map(row => row.props['data-dsm-session'])), ['w1-a'], 'flat queue reveals waiting sessions even when their workspace was collapsed')
  queueRows[0].props.onClick({})
  tree = render()
  assert.deepEqual(applied.calls.filter(call => call[0] === 'openSession'), [['openSession', 'w1-a']])
  let queueAfter = null
  walk(tree, node => { if (node.props?.className === 'dsm-queue-head') queueAfter = node })
  assert.equal(queueAfter, null, 'picking a session closes the flat queue back to the tree')
  assert.ok(rowsOf(tree).some(row => row.props['data-dsm-session'] === 'w1-a'), 'jumping also unfolds its collapsed workspace')
})

test('notices render via native Toast and clearNotice hides instead of showing "null"', () => {
  const applied = applyPlugin()
  const noticeSource = applied.injected.hooks.notice
  const renderWithNotice = () => applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(fixtures().list),
    useWorkspaces: selector => selector(fixtures().workspaces),
    useSessionStatus: selector => selector(fixtures().statuses),
    useJobs: selector => selector(fixtures().jobs),
    useNotice: selector => selector(noticeSource.getSnapshot()),
    t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
    ...applied.injected,
  }).tree

  applied.injected.reportNotice('filed cleanly')
  let tree = renderWithNotice()
  let toast = null
  walk(tree, node => { if (node.type === 'stub-toast') toast = node })
  assert.ok(toast, 'active notice renders through native Toast')
  assert.equal(toast.props.text, 'filed cleanly')
  assert.equal(toast.props.tone, 'success')

  applied.injected.clearNotice()
  assert.equal(noticeSource.getSnapshot(), null, 'clearNotice sets notice snapshot to null, never "null"')
  tree = renderWithNotice()
  toast = null
  walk(tree, node => { if (node.type === 'stub-toast') toast = node })
  assert.equal(toast, null, 'cleared notice unmounts Toast cleanly')
})

test('ui-state persists collapse, paging, and view prefs without clobbering on initial mount and prunes deleted workspaces', () => {
  const first = applyPlugin()
  const data = fixtures()
  const renderRegionWith = (plugin) => {
    const render = () => plugin.react.render(plugin.registered.Component, {
      wide: true,
      expandSidebar: () => {},
      useSessions: selector => selector(data.list),
      useWorkspaces: selector => selector(data.workspaces),
      useSessionStatus: selector => selector(data.statuses),
      useJobs: selector => selector(data.jobs),
      useNotice: selector => selector(undefined),
      t: key => key,
      ...plugin.injected,
    })
    return { render, tree: render().tree }
  }
  const firstRegion = renderRegionWith(first)
  // Collapse workspace w1 and projects, plus update orderBy & groupBy via menus/buttons.
  let w1Header = null
  walk(firstRegion.tree, node => {
    if (node.props?.['data-dsm-group'] === 'w1') {
      walk(node, child => { if (child.props?.className === 'dsm-section-header' && !w1Header) w1Header = child })
    }
  })
  assert.ok(w1Header)
  w1Header.props.onClick()
  let views = null
  walk(firstRegion.tree, node => {
    if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'orderUpdated')) views = node
  })
  views.props.onSelect('orderUpdated')
  const saved = plain(first.injected.uiStateStore.getSnapshot())
  assert.equal(saved.collapsed.w1, true)
  assert.equal(saved.orderBy, 'updated')

  // Fresh mount seeded with persisted ui-state where currentId ('pinned' or 'w1-a') sits inside w1.
  const second = applyPlugin()
  second.injected.uiStateStore.set(saved)
  data.list.byId.pinned.retainedBy = { mainView: 0 }
  data.list.byId['w1-a'].retainedBy = { mainView: 1 }
  const secondRegion = renderRegionWith(second)
  assert.equal(rowsOf(secondRegion.tree).some(row => row.props['data-dsm-session'] === 'w1-a'), false,
    'initial mount does not unfold persisted collapsed workspace holding currentId')
  assert.equal(second.injected.uiStateStore.getSnapshot().orderBy, 'updated', 'view preference restored across reload')

  // Deleting workspace w2 triggers automatic pruning of stale keys once workspaceReady.
  second.injected.uiStateActions.update({ collapsed: { w1: true, deletedWs: true }, pages: { deletedWs: 10 } })
  assert.equal(second.injected.uiStateStore.getSnapshot().collapsed.deletedWs, true)
  secondRegion.render()
  assert.equal(second.injected.uiStateStore.getSnapshot().collapsed.deletedWs, undefined, 'deleted workspace collapse key pruned')
  assert.equal(second.injected.uiStateStore.getSnapshot().pages.deletedWs, undefined, 'deleted workspace page key pruned')
  assert.equal(second.injected.uiStateStore.getSnapshot().collapsed.w1, true, 'live workspace collapse key kept')

  // Late initial currentId hydration right after mount must not clobber persisted collapse state,
  // whereas explicitly switching to another session inside the collapsed workspace reveals it.
  const third = applyPlugin()
  const thirdData = fixtures()
  delete thirdData.list.byId.pinned.retainedBy
  third.injected.uiStateStore.set({ ...saved, collapsed: { w1: true } })
  const renderThird = () => third.react.render(third.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(thirdData.list),
    useWorkspaces: selector => selector(thirdData.workspaces),
    useSessionStatus: selector => selector(thirdData.statuses),
    useJobs: selector => selector(thirdData.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...third.injected,
  })
  let thirdRender = renderThird()
  assert.equal(rowsOf(thirdRender.tree).some(row => row.props['data-dsm-session'] === 'w1-a'), false,
    'ready snapshot with no currentId keeps w1 collapsed')
  thirdData.list.byId['w1-a'].retainedBy = { mainView: 1 }
  thirdRender = renderThird()
  assert.equal(rowsOf(thirdRender.tree).some(row => row.props['data-dsm-session'] === 'w1-a'), false,
    'late initial currentId hydration within startup window preserves collapsed workspace')
  delete thirdData.list.byId['w1-a'].retainedBy
  thirdData.list.byId['w1-b'].retainedBy = { mainView: 2 }
  renderThird()
  thirdRender = renderThird()
  assert.equal(rowsOf(thirdRender.tree).some(row => row.props['data-dsm-session'] === 'w1-b'), true,
    'switching currentId to another session unfolds its collapsed workspace')
})

test('empty priority filter message and clear action render inside .dsm-project', () => {
  const applied = applyPlugin()
  const data = fixtures()
  const render = () => applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  })
  let { tree } = render()
  let views = null
  walk(tree, node => {
    if (node.type === 'stub-menu' && node.props.items?.some(item => item.id === 'filterLevel:p1')) views = node
  })
  assert.ok(views)
  views.props.onSelect('filterLevel:p1')
  ;({ tree } = render())
  let projectNode = null
  walk(tree, node => { if (node.props?.className === 'dsm-project') projectNode = node })
  assert.ok(projectNode)
  let projectEmpty = null
  let clearButton = null
  walk(projectNode, node => {
    if (node.props?.className === 'dsm-empty') projectEmpty = node
    if ((node.type === 'button' || node.type === 'stub-button') && node.props?.className === 'dsm-empty-action') clearButton = node
  })
  assert.ok(projectEmpty, 'filter.empty renders inside .dsm-project')
  assert.ok(clearButton, 'filter.clear renders inside .dsm-empty')
  clearButton.props.onClick()
  ;({ tree } = render())
  assert.equal(rowsOf(tree).some(row => row.props['data-dsm-session'] === 'w1-a'), true, 'clicking filter.clear restores sessions')
})

test('useSectionScroller and useContextMenu bind to body and rows cleanly', () => {
  const applied = applyPlugin()
  const data = fixtures()
  let scrollerBound = null
  const openedMenus = []
  const fakeContextMenu = () => ({
    getTriggerProps: (target, handlers = {}) => ({
      ...handlers,
      onContextMenu: (event) => {
        handlers.onContextMenu?.(event)
        openedMenus.push(target)
      },
    }),
  })
  const tree = applied.react.render(applied.registered.Component, {
    wide: true,
    expandSidebar: () => {},
    useSectionScroller: () => ({ bindScrollerRef: (el) => { scrollerBound = el } }),
    useContextMenu: fakeContextMenu,
    useSessions: selector => selector(data.list),
    useWorkspaces: selector => selector(data.workspaces),
    useSessionStatus: selector => selector(data.statuses),
    useJobs: selector => selector(data.jobs),
    useNotice: selector => selector(undefined),
    t: key => key,
    ...applied.injected,
  }).tree
  let body = null
  walk(tree, node => { if (node.props?.className === 'dsm-body') body = node })
  assert.ok(body && typeof body.props.ref === 'function', '.dsm-body binds section scroller ref')
  const fakeEl = { scrollTop: 0 }
  body.props.ref(fakeEl)
  assert.equal(scrollerBound, fakeEl, 'bindScrollerRef receives .dsm-body element')

  const row = rowsOf(tree).find(candidate => candidate.props['data-dsm-session'] === 'w1-a')
  assert.equal(typeof row.props.onContextMenu, 'function')
  row.props.onContextMenu({})
  let wsRow = null
  walk(tree, node => {
    if (node.props?.['data-dsm-group'] === 'w1') {
      walk(node, child => { if (child.props?.className === 'dsm-section-row' && !wsRow) wsRow = child })
    }
  })
  assert.equal(typeof wsRow.props.onContextMenu, 'function')
  wsRow.props.onContextMenu({})
  assert.deepEqual(openedMenus.map(entry => [entry.kind, entry.value.sessionId ?? entry.value.workspaceId]), [
    ['session', 'w1-a'],
    ['workspace', 'w1'],
  ])
})

test('plugins.bundle.config supports summary view and ErrorBoundary fallback', () => {
  const scope = { getSnapshot: () => ({ status: 'ready', value: {} }), subscribe: () => () => {}, mutate: async () => true }
  const applied = applyPlugin({ configForms: { get: () => scope } })
  const configEntry = applied.registrations.find(entry => entry.options.name === 'plugins.bundle.config')
  assert.ok(configEntry, 'plugins.bundle.config must register')
  const injected = configEntry.options.inject()
  assert.equal(configEntry.Component({ ...injected, view: 'summary' }), '配置会话列表缩进、行密度、默认展开行数与左侧接管状态。')

  // Load with React.Component to exercise the boundary class.
  let registration = null
  const sandbox = {
    console,
    navigator: {},
    document: { head: { append: () => {} }, createElement: () => ({ setAttribute() {}, remove() {} }), addEventListener: () => {}, removeEventListener: () => {} },
    AbortController,
    queueMicrotask,
    window: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {}, addEventListener: () => {}, removeEventListener: () => {}, __ModuleLoader__: { load(opts) { registration = opts } } },
  }
  sandbox.globalThis = sandbox
  runInNewContext(readFileSync(new URL('../client/client.js', import.meta.url), 'utf8'), sandbox)
  class FakeComponent {
    constructor(props) { this.props = props; this.state = {} }
    setState(partial) {
      const next = typeof partial === 'function' ? partial(this.state, this.props) : partial
      this.state = { ...this.state, ...next }
    }
  }
  const fakeReact = {
    Component: FakeComponent,
    Fragment: 'Fragment',
    memo: c => c,
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useMemo: fn => fn(),
    useRef: init => ({ current: init }),
    useCallback: fn => fn,
    useSyncExternalStore: (_sub, snap) => snap(),
  }
  const FailureNotice = props => ({ type: 'stub-failure-notice', props })
  const exportsWithComp = registration.factory(spec => {
    if (spec === 'react') return fakeReact
    if (spec === '@deepseek-ai/dsh-client-ui-primitives') {
      return new Proxy({ FailureNotice, Button: props => ({ type: 'stub-button', props }) }, { get: (t, k) => t[k] ?? (() => null) })
    }
    throw new Error(`unexpected: ${spec}`)
  })
  const regs = []
  exportsWithComp.apply({
    effect: fn => fn(),
    get: name => (name === 'configForms' ? { get: () => scope } : undefined),
    inject: (names, cb) => {
      if (names.includes('configForms')) cb({ get: n => (n === 'configForms' ? { get: () => scope } : undefined), effect: fn => fn(), slots: { inject: (_, c) => c(), register: (o, C) => { regs.push({ options: o, Component: C }); return () => {} } } })
    },
    locale: { register: () => () => {}, bind: () => k => k },
    slots: { inject: (_, c) => c(), register: (o, C) => { regs.push({ options: o, Component: C }); return () => {} } },
    uiWorkspace: {},
    sessions: {},
    workspaces: {},
  })
  const boundCfg = regs.find(entry => entry.options.name === 'plugins.bundle.config')
  const el = boundCfg.Component({ ...boundCfg.options.inject(), view: 'page' })
  const Boundary = el.type
  assert.equal(Boundary.prototype instanceof FakeComponent, true)
  const inst = new Boundary(el.props)
  inst.state = Boundary.getDerivedStateFromError(new Error('crash'))
  const fallback = inst.render()
  assert.equal(fallback.type, FailureNotice)
  assert.match(fallback.props.message, /config\.renderFailed.*crash/)
  assert.equal(fallback.props.retryLabel, 'config.retry')
  fallback.props.onRetry()
  assert.equal(inst.state.error, null)
})
