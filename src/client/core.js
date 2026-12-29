/*!
 * @pianner/dsh-session-manager — pure derivation core.
 *
 * No DOM, no React, no host globals: every function here is a pure projection of
 * host snapshots the client already reads. Keeping it pure is what makes the
 * session state model, the ordering rules and the subtree rollup unit-testable
 * without a browser, and it is the single place the UI layer asks "what is this
 * session's state / order / next position".
 *
 * Sources (all read-only, all owned by the Host):
 * - `sessions.list`      -> SessionListState  (ids, byId, projectionsBySession)
 * - `uiSession.sessionStatus` -> SessionStatusSnapshot (Map<SessionId, SessionStatus>)
 * - `jobs.state`         -> { rows: Record<SessionId, JobView[]> }
 * - `workspaces.list`    -> WorkspaceSnapshot (items, pinnedSessionIds, archivedSessionIds)
 *
 * Ordering follows the Host's own contract: `workspace.sessionIds` is the durable
 * manual order, and reordering is written through the Host service
 * `workspaces.insertSessionBefore(workspaceId, sessionId, beforeSessionId?)`.
 * Nothing here invents a second source of truth.
 * License: MIT.
 */

/** Status dot kinds, most significant first. */
export const DOT = Object.freeze({
  PENDING: 'pending',
  RUNNING: 'running',
  SUBAGENT: 'subagent',
  JOB: 'job',
  FAILED: 'failed',
  UNREAD: 'unread',
  IDLE: 'idle',
})

/**
 * The five primary dot states, spelled exactly like the Host's own `StateDot`
 * vocabulary so the plugin can render the shipped component instead of forking
 * it. Anything more specific is a *qualifier* rendered beside the primary dot.
 */
export const STATE_DOT = Object.freeze({
  DONE: 'done',
  WARNING: 'warning',
  ONGOING: 'ongoing',
  ERROR: 'error',
  IDLE: 'idle',
})

/**
 * Qualifier vocabulary, kept as plain strings on {@link statusOf}.activity.
 *
 * The row paints exactly **one** glyph, so these are not separate marks any
 * more: they are the sentences the dot's tooltip composes ("1 个子会话执行中，
 * 1 个子会话的后台任务执行中"). A row with four concurrent facts still shows a
 * single dot; the breakdown is one hover away instead of four extra circles.
 */

/** Session row origin the Host uses for delegated children. */
export const SUBAGENT_ORIGIN = 'subagent'

/** Archived-row visibility, mirroring the Host browser's three-way filter. */
export const ARCHIVED_FILTER = Object.freeze({ DEFAULT: 'default', SHOW: 'show', ONLY: 'only' })

/** Flat-list account key for sessions outside every workspace. */
export const UNGROUPED_KEY = ''

/** A terminal job status a user asked for is not a failure. */
const JOB_RUNNING = 'running'
const JOB_STOPPING = 'stopping'
const JOB_FAILED = 'failed'

/** Catalog modes the Host itself skips when materializing rows. */
const EXTERNAL_MODE = 'external'

/** Defensive bound on parent-chain walks; host trees are shallow, cycles are not expected. */
const MAX_DEPTH = 64

/**
 * Read one host observable/store snapshot through either accessor shape.
 * @param {unknown} store - object exposing `getSnapshot()` or `get()`.
 * @returns {any} the current snapshot, or undefined when the store is absent.
 */
export function snapshotOf(store) {
  if (!store) return undefined
  if (typeof store.getSnapshot === 'function') return store.getSnapshot()
  if (typeof store.get === 'function') return store.get()
  return undefined
}

/**
 * Normalize a pending-interaction value to its kind string.
 * @param {unknown} value - `SessionStatus.pendingInteraction` (string or object).
 * @returns {string|undefined} one of `approval` / `plan-review` / `question`.
 */
export function pendingKind(value) {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && typeof value.kind === 'string') return value.kind
  return undefined
}

/**
 * Direct subagents of every session, merged from the two host-published edges.
 *
 * `byId[*].parentId` covers rows the Host materialized for a child that has a
 * live scope; `projectionValues.subagentCatalog` covers the parent's own durable
 * catalog, which also survives after the child scope is gone. Rows the Host
 * itself filters out (`mode: 'external'`) are excluded, so the edges here are
 * the same subagent edges the Host publishes.
 *
 * Only `origin === 'subagent'` rows become edges here. A forked session also
 * carries a `parentId` — the Host records the seed lineage as `parentSessionId`
 * — but it is an independent top-level session, not a delegated child: folding
 * its run into the source row would light the source as busy while only the
 * fork works.
 *
 * @param {any} list - `sessions.list` snapshot.
 * @returns {Map<string, string[]>} parent id -> ordered child ids.
 */
export function buildChildren(list) {
  const children = new Map()
  const add = (parentId, childId) => {
    if (typeof parentId !== 'string' || typeof childId !== 'string' || parentId === childId) return
    const bucket = children.get(parentId)
    if (!bucket) children.set(parentId, [childId])
    else if (!bucket.includes(childId)) bucket.push(childId)
  }
  const byId = list?.byId
  if (!byId || typeof byId !== 'object') return children
  for (const row of Object.values(byId)) {
    if (!row || typeof row.id !== 'string') continue
    if (row.origin !== SUBAGENT_ORIGIN) continue
    add(row.parentId, row.id)
  }
  for (const [parentId, projection] of Object.entries(list.projectionsBySession || {})) {
    for (const entry of projection?.values?.subagentCatalog || []) {
      if (!entry || entry.mode === EXTERNAL_MODE) continue
      add(parentId, entry.id)
    }
  }
  return children
}

/**
 * Every descendant id of one session, breadth-first and cycle-safe.
 * @param {Map<string, string[]>} children - output of {@link buildChildren}.
 * @param {string} id - root session id.
 * @returns {Set<string>} descendant ids (never includes `id`).
 */
export function descendantsOf(children, id) {
  const found = new Set()
  let frontier = children.get(id) || []
  let depth = 0
  while (frontier.length > 0 && depth++ < MAX_DEPTH) {
    const next = []
    for (const child of frontier) {
      // A malformed cyclic edge back to the root must not make the root its own
      // descendant: callers use this set as "everything below this session".
      if (child === id || found.has(child)) continue
      found.add(child)
      next.push(...(children.get(child) || []))
    }
    frontier = next
  }
  return found
}

/**
 * Aggregate one session and its whole subtree into a single record.
 *
 * The aggregation is post-order over the tree, so a subtree is folded exactly
 * once per snapshot instead of once per rendered row: `statusOf` becomes a map
 * lookup rather than the O(rows x sessions) upward walk the previous revision
 * needed.
 *
 * Every counter has exactly one host source:
 * - `subagentsTotal` / `subagentsRunning` -> `subagentCatalog` + `byId[child].running`
 * - `jobs*` -> `jobs.state.rows` for every session in the tree
 * - `abnormalTurns` -> `projectionValues.subagentTiming` with no open turn and a
 *   last closed turn that did not complete normally
 *
 * @param {any} list - `sessions.list` snapshot.
 * @param {any} jobsSnapshot - `jobs.state` snapshot, or undefined when the job service is absent.
 * @returns {{children: Map<string, string[]>, rollup: Map<string, object>}}
 */
export function buildRollup(list, jobsSnapshot) {
  const children = buildChildren(list)
  const byId = list?.byId || {}
  const projections = list?.projectionsBySession || {}
  const rows = jobsSnapshot?.rows || {}
  const rollup = new Map()

  // Projections reach the client on the list row when the Host published one,
  // and in the shared per-session map otherwise (a cold or never-opened child).
  // Both are partial, possibly stale hints, so absence degrades to "unknown".
  const projectionValuesOf = (id) => byId[id]?.projectionValues ?? projections[id]?.values

  const ownRecord = (id) => {
    const timing = projectionValuesOf(id)?.subagentTiming
    // `lastTurnCompleted === false` with no open turn is the only durable
    // "this child's last turn ended abnormally" signal the client can read.
    // `subagentTiming` is defined for descriptor-backed child sessions only; a
    // top-level session carrying it is a stale hint, not a failure.
    const isChild = byId[id]?.origin === SUBAGENT_ORIGIN
    const abnormal = isChild && timing && timing.active === undefined && timing.lastTurnCompleted === false ? 1 : 0
    let running = 0
    let stopping = 0
    // A settled failure is news only while it is the newest thing the tree did.
    // The roster keeps every settled job for inspection, so counting them all
    // would keep a long-finished session red for days.
    let newestSettledAt = -1
    let newestFailed = 0
    for (const job of rows[id] || []) {
      if (!job) continue
      if (job.status === JOB_RUNNING) { running++; continue }
      if (job.status === JOB_STOPPING) { stopping++; continue }
      const at = Number(job.finishedAt)
      if (!Number.isFinite(at)) continue
      if (at > newestSettledAt) {
        newestSettledAt = at
        newestFailed = job.status === JOB_FAILED ? 1 : 0
      } else if (at === newestSettledAt && job.status === JOB_FAILED) {
        newestFailed++
      }
    }
    return {
      selfRunning: byId[id]?.running === true,
      subagentsTotal: (children.get(id) || []).length,
      subagentsRunning: 0,
      // The roster is per session, so own and delegated jobs are counted apart:
      // "my background job" and "a subagent's background job" are different
      // news on the row, and folding them into one number hid that.
      jobsRunning: running,
      jobsStopping: stopping,
      jobsRunningSelf: running,
      jobsStoppingSelf: stopping,
      jobsRunningSubtree: 0,
      jobsStoppingSubtree: 0,
      jobsFailed: newestFailed,
      settledAt: newestSettledAt,
      abnormalTurns: abnormal,
    }
  }

  const visit = (id, guard) => {
    const cached = rollup.get(id)
    if (cached) return cached
    if (guard.has(id) || guard.size > MAX_DEPTH * MAX_DEPTH) {
      // A cycle is a host-contract violation, not a rendering input: degrade to
      // the session's own facts instead of looping.
      const leaf = ownRecord(id)
      rollup.set(id, leaf)
      return leaf
    }
    guard.add(id)
    const record = ownRecord(id)
    for (const child of children.get(id) || []) {
      const childRecord = visit(child, guard)
      record.subagentsRunning += childRecord.selfRunning ? 1 : 0
      record.subagentsRunning += childRecord.subagentsRunning
      record.jobsRunning += childRecord.jobsRunning
      record.jobsStopping += childRecord.jobsStopping
      record.jobsRunningSubtree += childRecord.jobsRunning
      record.jobsStoppingSubtree += childRecord.jobsStopping
      // The tree's newest settled job wins outright: a later success anywhere
      // in the subtree retires every earlier failure.
      if (childRecord.settledAt > record.settledAt) {
        record.settledAt = childRecord.settledAt
        record.jobsFailed = childRecord.jobsFailed
      } else if (childRecord.settledAt === record.settledAt && childRecord.settledAt >= 0) {
        record.jobsFailed += childRecord.jobsFailed
      }
      record.abnormalTurns += childRecord.abnormalTurns
    }
    guard.delete(id)
    rollup.set(id, record)
    return record
  }

  for (const id of Object.keys(byId)) visit(id, new Set())
  return { children, rollup }
}

/**
 * Session ids whose job roster must be watched to paint the given rows.
 *
 * The Host keeps a job roster only for sessions a surface asked to watch
 * (`ctx.jobs.watchRows`), and a row's status folds its whole subtree — so the
 * set is every visible row **plus** its descendants, deduplicated across rows.
 * Watching only the visible ids would drop a background job that a child session
 * owns; watching everything would open a stream per session in every collapsed
 * project.
 *
 * @param {Iterable<string>} ids - session ids of the rows about to render.
 * @param {Map<string, string[]>} children - `buildRollup` children index.
 * @returns {string[]} watch targets, first-seen order.
 */
export function watchTargets(ids, children) {
  const out = new Set()
  for (const id of ids || []) {
    if (typeof id !== 'string' || id === '') continue
    // An id reached as an earlier row's descendant already contributed its own
    // subtree, so re-walking it would only repeat work.
    if (out.has(id)) continue
    out.add(id)
    if (!children || typeof children.get !== 'function') continue
    for (const child of descendantsOf(children, id)) out.add(child)
  }
  return [...out]
}

/**
 * Layered status of one session: who, if anyone, is still at work.
 *
 * Precedence is fixed here and nowhere else:
 * `pending > running > subagent > job > unread > idle`.
 *
 * The client exposes **no** failure state for a session — `SessionStatus` has
 * only running / pendingInteraction / completionUnread — and the two proxies
 * that look like one both false-positive in real use: the job roster retains
 * every settled job for inspection, and `subagentTiming.lastTurnCompleted` is
 * false for an interrupted or still-waiting child. A row therefore never shows
 * a failure; the raw counts stay available as {@link statusOf} `facts` for
 * surfaces that can attribute them precisely.
 *
 * @param {string} id - session id.
 * @param {object} context - `{ rollup, statusSnapshot }`.
 * @returns {{dot: string, pending: (string|undefined), activity: object, unread: boolean, facts: object}}
 */
export function statusOf(id, context) {
  const status = context.statusSnapshot?.get?.(id) || {}
  const pending = pendingKind(status.pendingInteraction)
  const record = context.rollup?.get?.(id) || {
    selfRunning: false,
    subagentsTotal: 0,
    subagentsRunning: 0,
    jobsRunning: 0,
    jobsStopping: 0,
    jobsRunningSelf: 0,
    jobsStoppingSelf: 0,
    jobsRunningSubtree: 0,
    jobsStoppingSubtree: 0,
    jobsFailed: 0,
    abnormalTurns: 0,
  }
  // The session's own status is authoritative while the client has observed it;
  // the list row's `running` is the documented display fallback before that.
  const self = status.running === undefined ? record.selfRunning : status.running === true
  const jobBusy = record.jobsRunning + record.jobsStopping
  const subagentBusy = record.subagentsRunning
  const ownJobs = (record.jobsRunningSelf || 0) + (record.jobsStoppingSelf || 0)
  const unread = status.completionUnread === true
  // Raw, unattributed failure counts. They are deliberately not mapped to a
  // row state; see the doc comment above.
  const facts = { jobsFailed: record.jobsFailed, abnormalTurns: record.abnormalTurns }

  let dot = DOT.IDLE
  if (pending) dot = DOT.PENDING
  else if (self) dot = DOT.RUNNING
  else if (subagentBusy > 0) dot = DOT.SUBAGENT
  else if (jobBusy > 0) dot = DOT.JOB
  else if (unread) dot = DOT.UNREAD

  return {
    dot,
    pending,
    activity: {
      self,
      subagents: { running: subagentBusy, total: record.subagentsTotal },
      // `own` is this session's roster, `subtree` is every job owned by a
      // descendant: the row reports them as two marks, never one merged count.
      jobs: {
        running: record.jobsRunning + record.jobsStopping,
        own: ownJobs,
        subtree: jobBusy - ownJobs,
      },
    },
    unread,
    facts,
  }
}

/**
 * Order a list of session ids by current activity.
 * @param {readonly string[]} ids - member ids.
 * @param {Record<string, {updatedAt?: number}>} byId - session summaries.
 * @returns {string[]} ids sorted by `updatedAt` descending, id ascending on ties.
 */
export function orderByRecency(ids, byId) {
  return ids
    .filter(id => byId?.[id])
    .map(id => ({ id, rank: Number(byId[id].updatedAt) || 0 }))
    .sort((left, right) => (right.rank - left.rank) || (left.id < right.id ? -1 : 1))
    .map(entry => entry.id)
}

/**
 * Visible account members in the selected order.
 *
 * Manual order is the Host's durable `workspace.sessionIds`, taken as-is: the
 * plugin never keeps a private order table, so a stale browser-local order can
 * never shadow the Host's own.
 *
 * @param {object} input - `{ memberIds, orderBy, pinnedSessionIds, archivedSessionIds }`.
 * @returns {string[]} pinned members first, then the remaining members in order.
 */
export function orderMembers(input) {
  const members = (input.memberIds || []).filter(id => typeof id === 'string')
  const ordered = input.orderBy === 'updated'
    ? orderByRecency(members, input.byId)
    : [...members]
  const archived = new Set(input.archivedSessionIds || [])
  const present = new Set(ordered)
  const pinned = (input.pinnedSessionIds || []).filter(id => present.has(id) && !archived.has(id))
  const pinnedSet = new Set(pinned)
  return [...pinned, ...ordered.filter(id => !pinnedSet.has(id))]
}

/**
 * Resolve a drag or keyboard move into the Host's `beforeSessionId` anchor.
 *
 * Returns `undefined` for a no-op (so callers skip the host call entirely) and
 * `null` for "append at the end", which is exactly the Host's contract for an
 * omitted anchor.
 *
 * @param {object} input - `{ order, movingId, targetId, half }`, where `half` is `before` or `after`.
 * @returns {string|null|undefined} anchor id, `null` to append, `undefined` when nothing changes.
 */
export function moveAnchor(input) {
  const order = input.order || []
  const from = order.indexOf(input.movingId)
  if (from === -1) return undefined
  // Every index below is an index into the order WITHOUT the moving row: that
  // is the array the anchor is read from, so drag halves and keyboard steps
  // cannot drift apart by the one slot the removal shifts.
  const without = order.filter(id => id !== input.movingId)
  let insertAt
  if (input.direction !== undefined) {
    insertAt = from + (input.direction === 'up' ? -1 : 1)
  } else {
    if (input.targetId === input.movingId) return undefined
    const targetIndex = without.indexOf(input.targetId)
    if (targetIndex === -1) return undefined
    insertAt = targetIndex + (input.half === 'after' ? 1 : 0)
  }
  // Re-inserting at the source index restores the current order exactly.
  if (insertAt === from) return undefined
  if (insertAt < 0 || insertAt > without.length) return undefined
  const anchor = without[insertAt]
  // An omitted anchor is the Host's own spelling for "append".
  return anchor === undefined ? null : anchor
}

/**
 * The desired order after moving one member to an anchor, as an explicit list.
 *
 * @param {object} input - `{ order, movingId, targetId, half, direction }`, the
 *   same shape {@link moveAnchor} takes.
 * @returns {string[]|undefined} the reordered ids, or `undefined` for a no-op.
 */
export function reorderTo(input) {
  const order = input.order || []
  const anchor = moveAnchor(input)
  if (anchor === undefined) return undefined
  const without = order.filter(id => id !== input.movingId)
  const at = anchor === null ? without.length : without.indexOf(anchor)
  return [...without.slice(0, at), input.movingId, ...without.slice(at)]
}

/**
 * The Host writes that realize a pinned-block order.
 *
 * The registry's pin set is prepend-on-pin and exposes no move operation, so the
 * only durable reordering is to unpin the changed prefix and pin it back in
 * reverse — each pin lands at the front, so the last one written leads. Only the
 * part that actually differs is written: the longest agreeing tail is left
 * alone, which makes a short move cheap and a long one proportional to it.
 *
 * @param {string[]} current - pinned ids in Host order.
 * @param {string[]} desired - pinned ids in the wanted order.
 * @returns {{toUnpin: string[], toPin: string[]}} writes in the order they must run.
 */
export function pinRepinPlan(current, desired) {
  let tail = 0
  while (tail < current.length && tail < desired.length
    && current[current.length - 1 - tail] === desired[desired.length - 1 - tail]) tail++
  const changed = desired.length - tail
  return {
    toUnpin: current.slice(0, changed),
    // Prepending walks this list, so the head of the wanted order is written last.
    toPin: desired.slice(0, changed).reverse(),
  }
}

/**
 * Session ids the plugin renders, in Host order, excluding subagent rows.
 * @param {any} list - `sessions.list` snapshot.
 * @returns {string[]} top-level session ids in host list order.
 */
export function visibleTopLevelIds(list) {
  const ids = list?.ids || []
  const byId = list?.byId || {}
  return ids.filter(id => {
    const row = byId[id]
    if (!row) return false
    return row.origin !== SUBAGENT_ORIGIN
  })
}

/**
 * Translate a layered status into the row's single dot.
 *
 * One row, one glyph. The dot speaks the Host's own five-state vocabulary
 * (`StateDot`), so the plugin renders the shipped component and inherits theme,
 * animation and reduced-motion behavior:
 *
 * - waiting on the user -> `warning`;
 * - anything running, whoever runs it (this agent, a subagent, a job) -> the
 *   `ongoing` spinner;
 * - finished and unread -> `done`;
 * - nothing to say -> `idle` (the row keeps an empty slot, not a grey dot).
 *
 * The *composition* — how many subagents, how many jobs, and whose — is a
 * sentence, not a second glyph: {@link statusOf}.activity feeds the dot's
 * tooltip. Four extra circles beside the title read as noise far faster than
 * the one hover helps.
 *
 * @param {object} status - output of {@link statusOf}.
 * @returns {{primary: string}} the `StateDot` state for the row's leading cell.
 */
export function dotPlan(status) {
  const primary = status.pending ? STATE_DOT.WARNING
    : status.dot === DOT.UNREAD ? STATE_DOT.DONE
        : status.dot === DOT.IDLE ? STATE_DOT.IDLE
          : STATE_DOT.ONGOING
  return { primary }
}

/**
 * Whether one session is a visible list member under the archived filter.
 * Mirrors the Host browser: subagent rows are never listed, only the current
 * blank is listed, and the filter is three-way.
 *
 * @param {string} id - session id.
 * @param {object} input - `{ byId, currentId, archivedSessionIds, archivedFilter }`.
 * @returns {boolean} true when the row belongs in the list.
 */
export function isVisibleMember(id, input) {
  const row = input.byId?.[id]
  if (!row) return false
  if (row.origin === SUBAGENT_ORIGIN) return false
  if (row.blank === true && id !== input.currentId) return false
  const archived = (input.archivedSessionIds || []).includes(id)
  if (input.archivedFilter === ARCHIVED_FILTER.ONLY) return archived
  if (input.archivedFilter === ARCHIVED_FILTER.SHOW) return true
  return !archived
}

/**
 * Build the rendered tree: the global pinned block plus one block per workspace.
 *
 * Membership comes from `workspaces.items[*].sessionIds` (never from `cwd`, which
 * a moved session keeps), order from the Host's durable manual order or from
 * recency, and non-archived pinned sessions are lifted out of their workspace
 * block exactly as the previous revision did. A registered workspace that holds
 * no session at all is still a group: its header is this list's only "new
 * session" seat, so dropping it made a freshly added empty directory
 * unreachable here. A workspace whose rows are merely filtered out (pinned,
 * archived) keeps the old behavior — a header with nothing under it would claim
 * the workspace is empty when it is not. The ungrouped bucket has no such seat
 * and still disappears when it is empty.
 *
 * @param {object} input - `{ list, workspaces, orderBy, archivedFilter, currentId, expandedKeys, archivedWorkspaceIds }`.
 * @returns {{pinned: string[], groups: Array<object>, total: number}}
 */
export function computeGroups(input) {
  const list = input.list
  const byId = list?.byId || {}
  const workspaces = input.workspaces || []
  const pinnedSessionIds = input.pinnedSessionIds || []
  const archivedSessionIds = input.archivedSessionIds || []
  const view = {
    byId,
    currentId: input.currentId,
    archivedSessionIds,
    archivedFilter: input.archivedFilter || ARCHIVED_FILTER.DEFAULT,
  }
  const archivedSet = new Set(archivedSessionIds)
  const pinnedSet = new Set(pinnedSessionIds)
  // A workspace archived through this plugin keeps its host record, membership
  // and session archive flags. Only this projection drops it, together with
  // every session it holds, so nothing about it leaks into another view.
  const archivedWorkspaceSet = new Set(input.archivedWorkspaceIds || [])
  const hiddenByWorkspace = archivedWorkspaceMembers(workspaces, archivedWorkspaceSet)
  const accounted = new Set()
  for (const workspace of workspaces) for (const id of workspace.sessionIds || []) accounted.add(id)

  const pinned = pinnedSessionIds.filter(id => isVisibleMember(id, view) && !archivedSet.has(id) && !hiddenByWorkspace.has(id))

  const groups = []
  const build = (key, workspaceId, label, cwd, memberIds, keepEmpty = false) => {
    const visible = memberIds.filter(id => isVisibleMember(id, view) && !hiddenByWorkspace.has(id))
    const ordered = orderMembers({
      memberIds: visible,
      orderBy: input.orderBy,
      pinnedSessionIds,
      archivedSessionIds,
      byId,
    })
    // Pinned rows live in the pinned block, so drop them here unless archived
    // (an archived pin keeps its slot, matching the archived filter's intent).
    const sessions = ordered.filter(id => !(pinnedSet.has(id) && !archivedSet.has(id)))
    // A workspace with no session at all keeps its group (see the doc comment);
    // a workspace whose rows are only filtered out, and the ungrouped bucket,
    // do not.
    if (sessions.length === 0 && (keepEmpty !== true || memberIds.length > 0)) return
    groups.push({
      key,
      workspaceId,
      label,
      cwd,
      expanded: (input.expandedKeys || []).includes(key),
      sessions,
    })
  }

  for (const workspace of workspaces) {
    if (archivedWorkspaceSet.has(workspace.workspaceId)) continue
    const title = workspace.title || workspace.path || String(workspace.workspaceId)
    build(
      String(workspace.workspaceId),
      workspace.workspaceId,
      title,
      typeof workspace.path === 'string' ? workspace.path : undefined,
      workspace.sessionIds || [],
      true,
    )
  }

  const ungrouped = (list?.ids || []).filter(id => byId[id] && !accounted.has(id))
  build(UNGROUPED_KEY, undefined, ungroupedLabel(input.labels), undefined, ungrouped)

  return { pinned, groups, total: (list?.ids || []).length }
}

/**
 * Label of the bucket holding sessions outside every workspace.
 * @param {object|undefined} labels - `{ ungrouped }` from the caller's dictionary.
 * @returns {string} localized label.
 */
function ungroupedLabel(labels) {
  return labels?.ungrouped || '未分组'
}

/**
 * Structured relative-time bucket for the row's fixed time column.
 *
 * Buckets match the Host's shared `relativeTime` so every surface dating the
 * same session agrees; only the words differ, and those come from the plugin's
 * own dictionary.
 *
 * @param {number} timestamp - epoch ms from the host summary.
 * @param {number} now - current epoch ms.
 * @returns {{unit: string, n: number}} `unit` is one of
 *   `now` / `minutes` / `hours` / `days` / `months` / `years`; `n` is 0 for `now`.
 */
export function relativeTime(timestamp, now) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return { unit: 'none', n: 0 }
  const diff = Math.max(0, now - timestamp)
  const MIN = 60_000
  const HOUR = 3_600_000
  const DAY = 86_400_000
  if (diff < MIN) return { unit: 'now', n: 0 }
  if (diff < HOUR) return { unit: 'minutes', n: Math.floor(diff / MIN) }
  if (diff < DAY) return { unit: 'hours', n: Math.floor(diff / HOUR) }
  if (diff < 30 * DAY) return { unit: 'days', n: Math.floor(diff / DAY) }
  if (diff < 365 * DAY) return { unit: 'months', n: Math.floor(diff / (30 * DAY)) }
  return { unit: 'years', n: Math.floor(diff / (365 * DAY)) }
}

/**
 * Render a {@link relativeTime} bucket with the plugin's own dictionary words.
 * @param {{unit: string, n: number}} bucket - structured relative time.
 * @param {object} strings - `{ now, minutes, hours, days, months, years }` suffixes.
 * @returns {string} the row's trailing label; empty when the bucket is unknown.
 */
export function formatRelative(bucket, strings) {
  if (!bucket || bucket.unit === 'none') return ''
  if (bucket.unit === 'now') return strings.now
  const suffix = strings[bucket.unit]
  return suffix === undefined ? '' : `${bucket.n}${suffix}`
}

/**
 * Split one workspace's members into the pinned block and the ordinary block.
 * @param {object} input - `{ order, pinnedSessionIds, archivedSessionIds }`.
 * @returns {{pinned: string[], ordinary: string[]}} members of each block, in order.
 */
export function splitPinned(input) {
  const pinnedSet = new Set(input.pinnedSessionIds || [])
  const archived = new Set(input.archivedSessionIds || [])
  const pinned = []
  const ordinary = []
  for (const id of input.order || []) {
    if (pinnedSet.has(id) && !archived.has(id)) pinned.push(id)
    else ordinary.push(id)
  }
  return { pinned, ordinary }
}

/* ------------------------------------------------------------------ *
 * Virtual subfolders
 *
 * The Host has no session-level folder concept: `SessionSummary` carries no
 * folder/tag/group field and `WorkspaceView` cannot nest. A subfolder is
 * therefore plugin-owned presentation data, never a second copy of a host
 * value. It is stored as one versioned JSON value; every function below is a
 * pure projection/update so the model can be tested without a browser.
 *
 * Invariants live in `docs/DESIGN-0.2.0.md` §3.3. In particular: folder ids
 * start with `f-`, names are trimmed to 1..40 code units, assignments only
 * point at a folder of the same workspace, and an unknown schema version is
 * read-only so an older plugin cannot overwrite a newer one.
 * ------------------------------------------------------------------ */

/** Current persisted folder schema version. */
export const FOLDER_SCHEMA_VERSION = 1
/** Chip id for the "all folders" view. */
export const FOLDER_ALL = '__all__'
/** Chip id for sessions without an assignment. */
export const FOLDER_UNFILED = '__unfiled__'
/** Maximum folder name length, in UTF-16 code units. */
export const FOLDER_NAME_MAX = 40
/** Maximum folders per workspace; keeps the row submenu inside one screen. */
export const FOLDER_MAX_PER_WORKSPACE = 20

/** The immutable empty state, also the store's initial value. */
export const FOLDER_INIT = Object.freeze({
  v: FOLDER_SCHEMA_VERSION,
  workspaces: Object.freeze({}),
})

/** Keys that must never become object keys read from persisted JSON. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
/** Control characters are not valid in a display name. */
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/

/**
 * Whether a value is a plain JSON object (not null, not an array).
 * @param {unknown} value - candidate.
 * @returns {boolean} true for plain objects.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Whether a key read from persisted JSON is safe to use as an object key.
 * @param {unknown} key - candidate key.
 * @returns {boolean} true when the key is a non-empty safe string.
 */
function isSafeKey(key) {
  return typeof key === 'string' && key !== '' && !UNSAFE_KEYS.has(key)
}

/**
 * Whether a value is a v1 folder state.
 * @param {unknown} state - candidate state.
 * @returns {boolean} true for `{ v: 1, workspaces: object }`.
 */
function isFolderState(state) {
  return isPlainObject(state) && state.v === FOLDER_SCHEMA_VERSION && isPlainObject(state.workspaces)
}

/**
 * The member set of a workspace, accepting either an array or a Set.
 * @param {Iterable<string>|undefined} memberIds - workspace session ids.
 * @returns {Set<string>} the ids.
 */
function memberSet(memberIds) {
  if (memberIds instanceof Set) return new Set(memberIds)
  return new Set(Array.isArray(memberIds) ? memberIds.filter(id => typeof id === 'string') : [])
}

/**
 * Normalize one persisted folder entry.
 * @param {unknown} value - candidate folder.
 * @returns {{id: string, name: string}|undefined} a valid folder, or undefined.
 */
function sanitizeFolder(value) {
  if (!isPlainObject(value)) return undefined
  if (typeof value.id !== 'string' || !value.id.startsWith('f-')) return undefined
  if (typeof value.name !== 'string') return undefined
  const name = value.name.trim()
  if (name === '' || name.length > FOLDER_NAME_MAX || CONTROL_CHARACTERS.test(name)) return undefined
  return { id: value.id, name }
}

/**
 * Build a sanitized v1 state from an arbitrary JSON value.
 *
 * The input is never mutated. Duplicate folder ids, invalid names, unsafe
 * keys and assignments to missing folders are dropped. Empty workspace
 * records are omitted so repeated writes cannot grow the value without bound.
 *
 * @param {unknown} raw - parsed persisted value.
 * @returns {object} a v1 state (possibly {@link FOLDER_INIT}).
 */
export function sanitizeFolderState(raw) {
  if (!isPlainObject(raw) || raw.v !== FOLDER_SCHEMA_VERSION) return FOLDER_INIT
  const workspaces = {}
  for (const [workspaceId, workspace] of Object.entries(isPlainObject(raw.workspaces) ? raw.workspaces : {})) {
    if (!isSafeKey(workspaceId) || !isPlainObject(workspace)) continue
    const folders = []
    const seen = new Set()
    for (const candidate of Array.isArray(workspace.folders) ? workspace.folders : []) {
      const folder = sanitizeFolder(candidate)
      if (!folder || seen.has(folder.id)) continue
      seen.add(folder.id)
      folders.push(folder)
    }
    const assign = {}
    for (const [sessionId, folderId] of Object.entries(isPlainObject(workspace.assign) ? workspace.assign : {})) {
      if (!isSafeKey(sessionId) || typeof folderId !== 'string' || !seen.has(folderId)) continue
      assign[sessionId] = folderId
    }
    if (folders.length > 0 || Object.keys(assign).length > 0) workspaces[workspaceId] = { folders, assign }
  }
  return Object.keys(workspaces).length === 0 ? FOLDER_INIT : { v: FOLDER_SCHEMA_VERSION, workspaces }
}

/**
 * Classify a store snapshot before rendering or writing.
 *
 * `empty` and `ok` are writable; `readonly` must not be written at all. A
 * future integer version is treated as newer so an older plugin cannot
 * destroy it; anything else is unrecognized (array, string, missing `v`, ...).
 *
 * @param {unknown} raw - store snapshot.
 * @returns {{ mode: 'empty'|'ok'|'readonly', reason?: 'newer'|'unrecognized', state: object }} classification.
 */
export function readFolderState(raw) {
  if (raw === undefined || raw === null || raw === FOLDER_INIT) return { mode: 'empty', state: FOLDER_INIT }
  if (!isPlainObject(raw)) return { mode: 'readonly', reason: 'unrecognized', state: FOLDER_INIT }
  if (raw.v === FOLDER_SCHEMA_VERSION) return { mode: 'ok', state: sanitizeFolderState(raw) }
  if (Number.isInteger(raw.v) && raw.v > FOLDER_SCHEMA_VERSION) return { mode: 'readonly', reason: 'newer', state: FOLDER_INIT }
  return { mode: 'readonly', reason: 'unrecognized', state: FOLDER_INIT }
}

/**
 * Assign many sessions to one folder in a single write.
 *
 * Bulk filing is one gesture, so it is one store write: a per-row loop would
 * repaint the tree once per row and could leave a half-filed view on failure.
 * @param {object} state - v1 state.
 * @param {string} workspaceId - owning workspace.
 * @param {readonly string[]} sessionIds - sessions to file.
 * @param {string|null|undefined} folderId - target folder, or null/undefined for unfiled.
 * @returns {object} the new state, or the input reference when nothing changes.
 */
export function assignSessions(state, workspaceId, sessionIds, folderId) {
  if (!isFolderState(state) || !Array.isArray(sessionIds)) return state
  const entry = foldersOf(state, workspaceId)
  const target = folderId === null || folderId === undefined ? null : String(folderId)
  if (target !== null && !entry.folders.some(folder => folder.id === target)) return state
  const ids = []
  for (const id of sessionIds) {
    if (!isSafeKey(id)) continue
    if ((entry.assign[id] ?? null) === target) continue
    if (!ids.includes(id)) ids.push(id)
  }
  if (ids.length === 0) return state
  return withWorkspace(state, workspaceId, (draft) => {
    for (const id of ids) {
      if (target === null) delete draft.assign[id]
      else draft.assign[id] = target
    }
    return true
  })
}

/**
 * Read one workspace's folders and assignments as immutable copies.
 * @param {object} state - sanitized v1 state.
 * @param {string} workspaceId - host workspace id.
 * @returns {{ folders: Array<{id: string, name: string}>, assign: Record<string, string> }} the workspace entry.
 */
export function foldersOf(state, workspaceId) {
  const entry = isSafeKey(workspaceId) && isPlainObject(state?.workspaces)
    ? state.workspaces[workspaceId]
    : undefined
  const folders = []
  const seen = new Set()
  for (const candidate of Array.isArray(entry?.folders) ? entry.folders : []) {
    const folder = sanitizeFolder(candidate)
    if (!folder || seen.has(folder.id)) continue
    seen.add(folder.id)
    folders.push(folder)
  }
  const assign = {}
  for (const [sessionId, folderId] of Object.entries(isPlainObject(entry?.assign) ? entry.assign : {})) {
    if (!isSafeKey(sessionId) || typeof folderId !== 'string' || !seen.has(folderId)) continue
    assign[sessionId] = folderId
  }
  return { folders, assign }
}

/**
 * Validate a folder name against the current workspace.
 * @param {unknown} name - proposed name.
 * @param {readonly object[]} folders - sibling folders.
 * @param {{ reserved?: readonly string[], exceptId?: string }} [options] - reserved labels and the renamed folder.
 * @returns {'empty'|'tooLong'|'invalid'|'duplicate'|'reserved'|undefined} the error code, or undefined.
 */
export function folderNameError(name, folders, options = {}) {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (trimmed === '') return 'empty'
  if (trimmed.length > FOLDER_NAME_MAX) return 'tooLong'
  if (CONTROL_CHARACTERS.test(trimmed)) return 'invalid'
  const lower = trimmed.toLocaleLowerCase()
  const reserved = Array.isArray(options.reserved) ? options.reserved : []
  if (reserved.some(value => typeof value === 'string' && value.toLocaleLowerCase() === lower)) return 'reserved'
  const exceptId = options.exceptId
  if ((folders || []).some(folder => folder && folder.id !== exceptId
    && typeof folder.name === 'string' && folder.name.toLocaleLowerCase() === lower)) return 'duplicate'
  return undefined
}

/**
 * Apply a mutation to one workspace entry, cloning only the changed path.
 *
 * The mutator returns `true` when it changed something. An unchanged draft is
 * discarded and the original state reference is returned, which lets callers
 * skip a store write entirely.
 *
 * @param {object} state - v1 state.
 * @param {string} workspaceId - target workspace.
 * @param {(draft: { folders: object[], assign: Record<string, string> }) => boolean} mutate - editor.
 * @returns {object} the new state, or the input reference when nothing changed.
 */
function withWorkspace(state, workspaceId, mutate) {
  if (!isFolderState(state) || !isSafeKey(workspaceId)) return state
  const current = state.workspaces[workspaceId]
  const draft = {
    folders: Array.isArray(current?.folders) ? current.folders.map(folder => ({ id: folder.id, name: folder.name })) : [],
    assign: isPlainObject(current?.assign) ? { ...current.assign } : {},
  }
  if (mutate(draft) !== true) return state
  const workspaces = { ...state.workspaces }
  if (draft.folders.length === 0 && Object.keys(draft.assign).length === 0) delete workspaces[workspaceId]
  else workspaces[workspaceId] = draft
  return { v: FOLDER_SCHEMA_VERSION, workspaces }
}

/**
 * Create one folder in a workspace.
 * @param {object} state - v1 state.
 * @param {string} workspaceId - target workspace.
 * @param {{ id: string, name: string }} input - stable id and display name.
 * @returns {object} the new state, or the input reference on any validation failure.
 */
export function createFolder(state, workspaceId, input = {}) {
  if (!isFolderState(state) || !isSafeKey(workspaceId)) return state
  const { id, name } = input
  if (typeof id !== 'string' || !id.startsWith('f-')) return state
  const entry = foldersOf(state, workspaceId)
  if (entry.folders.length >= FOLDER_MAX_PER_WORKSPACE) return state
  if (entry.folders.some(folder => folder.id === id)) return state
  if (folderNameError(name, entry.folders) !== undefined) return state
  const trimmed = name.trim()
  return withWorkspace(state, workspaceId, (draft) => {
    draft.folders.push({ id, name: trimmed })
    return true
  })
}

/**
 * Rename one folder without changing its id.
 * @param {object} state - v1 state.
 * @param {string} workspaceId - target workspace.
 * @param {string} folderId - folder to rename.
 * @param {string} name - new display name.
 * @returns {object} the new state, or the input reference when unchanged/invalid.
 */
export function renameFolder(state, workspaceId, folderId, name) {
  if (!isFolderState(state)) return state
  const entry = foldersOf(state, workspaceId)
  const index = entry.folders.findIndex(folder => folder.id === folderId)
  if (index === -1) return state
  if (folderNameError(name, entry.folders, { exceptId: folderId }) !== undefined) return state
  const trimmed = name.trim()
  if (entry.folders[index].name === trimmed) return state
  return withWorkspace(state, workspaceId, (draft) => {
    draft.folders[index] = { id: folderId, name: trimmed }
    return true
  })
}

/**
 * Delete one folder and every assignment pointing at it.
 * Sessions are not touched: they simply become unfiled.
 * @param {object} state - v1 state.
 * @param {string} workspaceId - target workspace.
 * @param {string} folderId - folder to delete.
 * @returns {object} the new state, or the input reference when absent.
 */
export function deleteFolder(state, workspaceId, folderId) {
  if (!isFolderState(state)) return state
  const entry = foldersOf(state, workspaceId)
  if (!entry.folders.some(folder => folder.id === folderId)) return state
  return withWorkspace(state, workspaceId, (draft) => {
    draft.folders = draft.folders.filter(folder => folder.id !== folderId)
    for (const [sessionId, assigned] of Object.entries(draft.assign)) {
      if (assigned === folderId) delete draft.assign[sessionId]
    }
    return true
  })
}

/**
 * Move one folder one slot up or down.
 * @param {object} state - v1 state.
 * @param {string} workspaceId - target workspace.
 * @param {string} folderId - folder to move.
 * @param {'up'|'down'} direction - movement direction.
 * @returns {object} the new state, or the input reference at a boundary/unknown folder.
 */
export function moveFolder(state, workspaceId, folderId, direction) {
  if (!isFolderState(state)) return state
  const entry = foldersOf(state, workspaceId)
  const index = entry.folders.findIndex(folder => folder.id === folderId)
  if (index === -1) return state
  const next = direction === 'up' ? index - 1 : direction === 'down' ? index + 1 : index
  if (next < 0 || next >= entry.folders.length || next === index) return state
  return withWorkspace(state, workspaceId, (draft) => {
    const moved = draft.folders[index]
    draft.folders[index] = draft.folders[next]
    draft.folders[next] = moved
    return true
  })
}

/**
 * Move one folder to a slot before or after another folder.
 *
 * Drag ordering is expressed as "this folder now sits before/after that one",
 * so the caller never has to translate a pixel position into an index.
 * @param {object} state - v1 state.
 * @param {string} workspaceId - target workspace.
 * @param {string} movingId - folder being moved.
 * @param {string} targetId - folder the move is anchored to.
 * @param {'before'|'after'} [position] - side of the anchor to land on.
 * @returns {object} the new state, or the input reference when nothing changes.
 */
export function reorderFolder(state, workspaceId, movingId, targetId, position = 'before') {
  if (!isFolderState(state) || movingId === targetId) return state
  const entry = foldersOf(state, workspaceId)
  const from = entry.folders.findIndex(folder => folder.id === movingId)
  const anchor = entry.folders.findIndex(folder => folder.id === targetId)
  if (from === -1 || anchor === -1) return state
  const order = entry.folders.map(folder => folder.id).filter(id => id !== movingId)
  const at = order.indexOf(targetId)
  const insert = position === 'after' ? at + 1 : at
  if (insert === from) return state
  order.splice(insert, 0, movingId)
  return withWorkspace(state, workspaceId, (draft) => {
    const byId = new Map(draft.folders.map(folder => [folder.id, folder]))
    draft.folders = order.map(id => byId.get(id))
    return true
  })
}

/**
 * Assign one session to a folder, or to unfiled with `null`.
 * @param {object} state - v1 state.
 * @param {string} workspaceId - owning workspace.
 * @param {string} sessionId - host session id.
 * @param {string|null|undefined} folderId - target folder, or null/undefined for unfiled.
 * @returns {object} the new state, or the input reference when unchanged/invalid.
 */
export function assignSession(state, workspaceId, sessionId, folderId) {
  if (!isFolderState(state) || !isSafeKey(sessionId)) return state
  const entry = foldersOf(state, workspaceId)
  const target = folderId === null || folderId === undefined ? null : String(folderId)
  if (target !== null && !entry.folders.some(folder => folder.id === target)) return state
  const current = entry.assign[sessionId] ?? null
  if (current === target) return state
  return withWorkspace(state, workspaceId, (draft) => {
    if (target === null) delete draft.assign[sessionId]
    else draft.assign[sessionId] = target
    return true
  })
}

/**
 * Drop assignments for sessions that are no longer workspace members.
 *
 * Called only when the Host's workspace snapshot is ready, so a cold start
 * cannot mistake "not listed yet" for "deleted". Archived sessions remain
 * members and keep their assignment.
 *
 * @param {object} state - v1 state.
 * @param {string} workspaceId - workspace to prune.
 * @param {Iterable<string>} memberIds - current `workspace.sessionIds`.
 * @returns {object} the new state, or the input reference when nothing was stale.
 */
export function pruneAssign(state, workspaceId, memberIds) {
  if (!isFolderState(state)) return state
  const entry = foldersOf(state, workspaceId)
  const members = memberSet(memberIds)
  const next = {}
  let changed = false
  for (const [sessionId, folderId] of Object.entries(entry.assign)) {
    if (members.has(sessionId)) next[sessionId] = folderId
    else changed = true
  }
  if (!changed) return state
  return withWorkspace(state, workspaceId, (draft) => {
    draft.assign = next
    return true
  })
}

/**
 * Map every session to the first workspace that accounts for it.
 * @param {readonly object[]|{ items?: readonly object[] }} workspaces - workspace list/snapshot.
 * @returns {Map<string, string>} session id -> workspace id.
 */
export function workspaceOfSession(workspaces) {
  const items = Array.isArray(workspaces)
    ? workspaces
    : Array.isArray(workspaces?.items) ? workspaces.items : []
  const map = new Map()
  for (const workspace of items) {
    if (!workspace || typeof workspace.workspaceId !== 'string') continue
    for (const sessionId of Array.isArray(workspace.sessionIds) ? workspace.sessionIds : []) {
      if (typeof sessionId === 'string' && !map.has(sessionId)) map.set(sessionId, workspace.workspaceId)
    }
  }
  return map
}

/**
 * Derive one workspace group's chips, folder sections and active view.
 *
 * `sessionIds` must already be the group's visible, ordered members (archive
 * filter, blank filter, pinned lift and orderBy applied). Counts therefore
 * match what the region would render. Empty folders and an empty unfiled
 * section are kept: they are stable drop targets and management seats.
 *
 * `active` is `null` in the "all" view, so callers cannot accidentally render
 * a second copy of the full list.
 *
 * @param {{ groupKey: string, sessionIds: readonly string[], entry: {folders: readonly object[], assign: Readonly<Record<string, string>>}, activeId?: string }} input - group inputs.
 * @returns {object|null} the view, or null when the workspace has no folders.
 */
export function buildFolderView(input) {
  const folders = Array.isArray(input?.entry?.folders) ? input.entry.folders : []
  if (folders.length === 0) return null
  const groupKey = typeof input.groupKey === 'string' ? input.groupKey : String(input.groupKey ?? '')
  const sessionIds = Array.isArray(input.sessionIds) ? input.sessionIds : []
  const assign = isPlainObject(input.entry?.assign) ? input.entry.assign : {}
  const buckets = new Map(folders.map(folder => [folder.id, []]))
  const unfiled = []
  for (const sessionId of sessionIds) {
    const folderId = typeof sessionId === 'string' ? assign[sessionId] : undefined
    if (typeof folderId === 'string' && buckets.has(folderId)) buckets.get(folderId).push(sessionId)
    else unfiled.push(sessionId)
  }
  const chips = [
    { id: FOLDER_ALL, kind: 'all', count: sessionIds.length },
    ...folders.map(folder => ({ id: folder.id, kind: 'folder', name: folder.name, count: buckets.get(folder.id).length })),
    { id: FOLDER_UNFILED, kind: 'unfiled', count: unfiled.length },
  ]
  const sections = [
    ...folders.map(folder => ({
      key: `${groupKey}:f:${folder.id}`,
      id: folder.id,
      kind: 'folder',
      name: folder.name,
      sessions: buckets.get(folder.id),
    })),
    { key: `${groupKey}:u`, id: FOLDER_UNFILED, kind: 'unfiled', sessions: unfiled },
  ]
  const activeId = input.activeId === FOLDER_UNFILED || folders.some(folder => folder.id === input.activeId)
    ? input.activeId
    : FOLDER_ALL
  const active = activeId === FOLDER_ALL
    ? null
    : activeId === FOLDER_UNFILED
      ? { key: `${groupKey}:u`, sessions: unfiled }
      : { key: `${groupKey}:f:${activeId}`, sessions: buckets.get(activeId) }
  return { hasFolders: true, activeId, chips, sections, active }
}

/**
 * Derive every workspace group's folder view in one pass.
 * @param {{ groups?: readonly object[], state: object, active?: Readonly<Record<string, string>> }} input - tree + folder state + active ids.
 * @returns {Record<string, object|null>} group key -> view (null when the group has no folders or no workspace).
 */
export function buildFolderViews(input) {
  const views = {}
  const groups = Array.isArray(input?.groups) ? input.groups : []
  const active = isPlainObject(input?.active) ? input.active : {}
  for (const group of groups) {
    if (!group || typeof group.key !== 'string') continue
    if (typeof group.workspaceId !== 'string') {
      views[group.key] = null
      continue
    }
    const entry = foldersOf(input.state, group.workspaceId)
    views[group.key] = buildFolderView({
      groupKey: group.key,
      sessionIds: Array.isArray(group.sessions) ? group.sessions : [],
      entry,
      activeId: Object.prototype.hasOwnProperty.call(active, group.key) ? active[group.key] : undefined,
    })
  }
  return views
}

/* ------------------------------------------------------------------ *
 * Paging
 *
 * Paging is the Host's own semantics, restated as a pure function because this
 * plugin renders the region itself: it bounds how many rows a block shows before
 * it offers to reveal the rest.
 * ------------------------------------------------------------------ */

/** Rows a block shows before any session raises its page. */
export const SESSION_PAGE_BASE = 5
/** The page-size presets the plugin config accepts. */
export const PAGE_SIZE_PRESETS = Object.freeze([5, 8, 12])
/** Shipped page size; also the fallback for a Host that serves no Config. */
export const PAGE_SIZE_DEFAULT = SESSION_PAGE_BASE
/** Highest page a session with live attention raises on its own. */
export const SESSION_PAGE_AUTO_MAX = 50
/** Current persisted schema for the plugin-owned archived-workspace set. */
export const ARCHIVED_WORKSPACES_SCHEMA_VERSION = 1
/** Immutable empty archived-workspace state, also the store's initial value. */
export const ARCHIVED_WORKSPACES_INIT = Object.freeze({
  v: ARCHIVED_WORKSPACES_SCHEMA_VERSION,
  workspaceIds: Object.freeze([]),
})

/**
 * Classify and sanitize the archived-workspace store without mutating its input.
 *
 * The host owns workspace records and exposes no workspace-level archive flag,
 * so this set is plugin-only user data: it names host workspace IDs (never a
 * second ID) and only removes groups from this plugin's own projection. Host
 * records, membership and the session archive set stay untouched. A future
 * schema is read-only so an older plugin cannot erase newer marks.
 *
 * @param {unknown} raw - persisted store value.
 * @returns {{mode: 'empty'|'ok'|'readonly', reason?: 'newer'|'unrecognized', state: object}}
 */
export function readArchivedWorkspaces(raw) {
  if (raw === undefined || raw === null || raw === ARCHIVED_WORKSPACES_INIT) {
    return { mode: 'empty', state: ARCHIVED_WORKSPACES_INIT }
  }
  if (!isPlainObject(raw)) return { mode: 'readonly', reason: 'unrecognized', state: ARCHIVED_WORKSPACES_INIT }
  if (raw.v !== ARCHIVED_WORKSPACES_SCHEMA_VERSION) {
    return Number.isInteger(raw.v) && raw.v > ARCHIVED_WORKSPACES_SCHEMA_VERSION
      ? { mode: 'readonly', reason: 'newer', state: ARCHIVED_WORKSPACES_INIT }
      : { mode: 'readonly', reason: 'unrecognized', state: ARCHIVED_WORKSPACES_INIT }
  }
  const workspaceIds = []
  const seen = new Set()
  for (const id of Array.isArray(raw.workspaceIds) ? raw.workspaceIds : []) {
    if (!isSafeKey(id) || seen.has(id)) continue
    seen.add(id)
    workspaceIds.push(id)
  }
  return workspaceIds.length === 0
    ? { mode: 'ok', state: ARCHIVED_WORKSPACES_INIT }
    : { mode: 'ok', state: { v: ARCHIVED_WORKSPACES_SCHEMA_VERSION, workspaceIds } }
}

/**
 * Return the archived workspace IDs in a snapshot.
 * @param {unknown} raw - persisted store value.
 * @returns {Set<string>} archived host workspace IDs.
 */
export function archivedWorkspaceIdsOf(raw) {
  return new Set(readArchivedWorkspaces(raw).state.workspaceIds)
}

/**
 * Archive or restore one workspace in a writable v1 state.
 *
 * Archiving is a projection switch, not a host write: the workspace record,
 * its sessions and the host archive set are left exactly as they were, so
 * restoring is a single removal from this set.
 *
 * @param {object} state - a sanitized v1 archived-workspace state.
 * @param {string} workspaceId - host workspace ID.
 * @param {boolean} archived - whether the group should stay out of the list.
 * @returns {object} the next state, or the same reference when unchanged/invalid.
 */
export function setWorkspaceArchived(state, workspaceId, archived) {
  if (!isPlainObject(state) || state.v !== ARCHIVED_WORKSPACES_SCHEMA_VERSION || !isSafeKey(workspaceId)) return state
  const current = Array.isArray(state.workspaceIds) ? state.workspaceIds.filter(isSafeKey) : []
  const ids = new Set(current)
  if (archived === true) ids.add(workspaceId)
  else ids.delete(workspaceId)
  const next = [...ids]
  if (next.length === current.length && next.every((id, index) => id === current[index])) return state
  return next.length === 0 ? ARCHIVED_WORKSPACES_INIT : { v: ARCHIVED_WORKSPACES_SCHEMA_VERSION, workspaceIds: next }
}

/**
 * Session IDs that belong to an archived workspace.
 *
 * Archiving a workspace hides the whole group, and its sessions leave every
 * cross-workspace surface with it, so the rendered tree and the search
 * projection share this one membership set instead of each deciding again.
 * Host state is never touched.
 *
 * @param {Array<object>} workspaces - host workspace records.
 * @param {Iterable<string>} archivedIds - archived host workspace IDs.
 * @returns {Set<string>} member session IDs to hide.
 */
export function archivedWorkspaceMembers(workspaces, archivedIds) {
  const archived = new Set(archivedIds || [])
  const members = new Set()
  if (archived.size === 0) return members
  for (const workspace of workspaces || []) {
    if (!workspace || !isSafeKey(workspace.workspaceId) || !archived.has(workspace.workspaceId)) continue
    for (const id of workspace.sessionIds || []) if (isSafeKey(id)) members.add(id)
  }
  return members
}

/**
 * Label each session by the workspace that lists it.
 *
 * The first workspace that claims a session wins, which matches how the tree
 * groups members: a session is listed under one account.
 * @param {readonly object[]} workspaces - `workspaces.list` items.
 * @returns {Map<string, string>} session id to workspace label.
 */
export function workspaceLabels(workspaces) {
  const labels = new Map()
  for (const workspace of workspaces || []) {
    const label = workspace.title || workspaceLabelOf(workspace.path)
    for (const id of workspace.sessionIds || []) if (!labels.has(id)) labels.set(id, label)
  }
  return labels
}

/**
 * Map each session id to its workspace's canonical Host path.
 *
 * Only sessions listed by a workspace get an entry; the row menu hides the
 * copy/reveal actions for an ungrouped session, because there is no one path
 * to name. A subagent row resolves through its root workspace before reaching
 * this map in the caller.
 * @param {readonly object[]} workspaces - `workspaces.list` items.
 * @returns {Map<string, string>} session id to workspace path.
 */
export function workspacePaths(workspaces) {
  const paths = new Map()
  for (const workspace of workspaces || []) {
    if (typeof workspace.path !== 'string' || workspace.path === '') continue
    for (const id of workspace.sessionIds || []) if (!paths.has(id)) paths.set(id, workspace.path)
  }
  return paths
}

/**
 * Model route one session runs on, read from the Host's `modelSelection`
 * projection: the pending choice (`next`) wins over the last one used.
 *
 * @param {any} list - `sessions.list` snapshot.
 * @param {string} id - session id.
 * @returns {{provider: string, model: string, effort?: string}|undefined}
 */
export function modelSelectionOf(list, id) {
  const selection = list?.byId?.[id]?.projectionValues?.modelSelection
    ?? list?.projectionsBySession?.[id]?.values?.modelSelection
  const shown = selection?.next ?? selection?.lastUsed
  if (!shown || typeof shown.provider !== 'string' || typeof shown.model !== 'string') return undefined
  if (shown.provider === '' || shown.model === '') return undefined
  const effort = typeof shown.reasoningEffort === 'string' && shown.reasoningEffort !== '' ? shown.reasoningEffort : undefined
  return effort === undefined ? { provider: shown.provider, model: shown.model } : { provider: shown.provider, model: shown.model, effort }
}

/**
 * One-line `model · effort` text; the provider is left out because the
 * model id already names its route in this deployment.
 *
 * @param {{model: string, effort?: string}|undefined} selection
 * @returns {string} the text, or '' when unknown.
 */
export function modelText(selection) {
  if (!selection) return ''
  return selection.effort === undefined ? selection.model : `${selection.model} · ${selection.effort}`
}

/**
 * The gateway route tag on model ids, learned from the ids themselves rather
 * than from a list of vendors: the longest run of trailing lowercase
 * `-segment`s (at least two segments) that at least two distinct ids end in.
 * Ids without it (another provider's models) do not prevent it, and a
 * capitalised segment such as `-Flash` is never part of it.
 *
 * @param {Iterable<string>} models - model ids in view.
 * @returns {string} the tag including its leading `-`, or ''.
 */
export function sharedRouteSuffix(models) {
  const ids = [...new Set([...(models || [])].filter(id => typeof id === 'string' && id !== ''))]
  const counts = new Map()
  for (const id of ids) {
    const parts = id.split('-')
    const tail = []
    // parts[0] is the model name's head; a tag never consumes the whole id.
    for (let at = parts.length - 1; at >= 1 && /^[a-z0-9]+$/.test(parts[at]); at -= 1) {
      tail.unshift(parts[at])
      if (tail.length >= 2) {
        const key = `-${tail.join('-')}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
  }
  let best = ''
  for (const [key, count] of counts) if (count >= 2 && key.length > best.length) best = key
  return best
}

/**
 * A model id without the shared route suffix.
 * @param {string} model - model id.
 * @param {string} suffix - output of {@link sharedRouteSuffix}.
 * @returns {string}
 */
export function shortModel(model, suffix = '') {
  const id = String(model ?? '')
  return suffix !== '' && id.endsWith(suffix) && id.length > suffix.length ? id.slice(0, -suffix.length) : id
}

/**
 * The workspace a session belongs to: its own membership, or the membership
 * of its root ancestor for a subagent (children are not workspace members).
 * @param {any} list - `sessions.list` snapshot.
 * @param {readonly object[]} workspaces - `workspaces.list.items`.
 * @param {string} sessionId - session id.
 * @returns {object|undefined} the workspace item.
 */
export function workspaceForSession(list, workspaces, sessionId) {
  const items = Array.isArray(workspaces) ? workspaces : []
  let id = sessionId
  for (let hops = 0; hops <= MAX_DEPTH && typeof id === 'string'; hops += 1) {
    const found = items.find(item => Array.isArray(item?.sessionIds) && item.sessionIds.includes(id))
    if (found) return found
    id = subagentParentOf(list, id)
  }
  return undefined
}

/**
 * Direct subagents of one session, in catalog order, with what a row needs.
 * The label comes from the parent's catalog (the name the delegation gave the
 * child), then the child's own title.
 *
 * @param {any} list - `sessions.list` snapshot.
 * @param {Map<string, string[]>} children - output of {@link buildChildren}.
 * @param {string} parentId - parent session id.
 * @returns {Array<{id: string, label: string, mode?: string, running: boolean, model?: object}>}
 */
export function subagentEntries(list, children, parentId) {
  const ids = children.get(parentId) || []
  if (ids.length === 0) return []
  const catalog = list?.projectionsBySession?.[parentId]?.values?.subagentCatalog
    ?? list?.byId?.[parentId]?.projectionValues?.subagentCatalog
    ?? []
  const entryOf = new Map()
  for (const entry of Array.isArray(catalog) ? catalog : []) if (entry && typeof entry.id === 'string') entryOf.set(entry.id, entry)
  // The parent's catalog is the order the native dropdown shows (creation
  // order); children known only from `byId[*].parentId` follow it.
  const ordered = [
    ...(Array.isArray(catalog) ? catalog : []).map(entry => entry?.id).filter(id => ids.includes(id)),
    ...ids.filter(id => !entryOf.has(id)),
  ].filter((id, at, all) => all.indexOf(id) === at)
  return ordered.map((id) => {
    const row = list?.byId?.[id]
    const entry = entryOf.get(id)
    const label = String(entry?.label || row?.displayTitle || row?.title || id)
    const model = modelSelectionOf(list, id)
    return {
      id,
      label,
      ...(typeof entry?.name === 'string' && entry.name !== '' ? { name: entry.name } : {}),
      ...(typeof entry?.mode === 'string' ? { mode: entry.mode } : {}),
      running: row?.running === true,
      ...(model === undefined ? {} : { model }),
    }
  })
}

/**
 * One parent's subagent catalog as the dropdown shows it: the Host's
 * `subagentCatalog` projection in creation order, with each child's live run
 * state (session status first, then the list row). The load state follows the
 * native catalog: a projection that already carries a catalog counts as ready.
 *
 * @param {any} list - `sessions.list` snapshot.
 * @param {Map<string, {running?: boolean}>|undefined} statuses - session status map.
 * @param {string} parentId - parent session id.
 * @returns {{state: string, error?: any, entries: Array<object>}|undefined}
 */
export function catalogOf(list, statuses, parentId) {
  const snapshot = list?.projectionsBySession?.[parentId]
  if (snapshot === undefined) return undefined
  const projected = snapshot.values?.subagentCatalog
  const state = snapshot.state === 'idle'
    ? (projected === undefined ? 'idle' : 'ready')
    : (snapshot.state === 'migration-required' && projected !== undefined ? 'ready' : (snapshot.state ?? 'ready'))
  const entries = (Array.isArray(projected) ? projected : [])
    .filter(entry => entry && typeof entry.id === 'string')
    .map((entry) => {
      const running = (statuses?.get?.(entry.id)?.running ?? list?.byId?.[entry.id]?.running) === true
      return { ...entry, activity: running ? 'running' : 'inactive' }
    })
  return { state, ...(snapshot.error ? { error: snapshot.error } : {}), entries }
}

/**
 * The name unique among a row's siblings: the delegation name for continuable
 * and external children, the session id for the rest (same rule as the
 * native dropdown).
 * @param {{id: string, mode?: string, name?: string}} entry - catalog entry.
 * @returns {string} the name.
 */
export function entryName(entry) {
  return entry.mode === 'continuable' || entry.mode === 'external' ? (entry.name || entry.id) : entry.id
}

/**
 * Whether a child's last closed turn completed normally.
 * @param {{mode?: string, activity?: string}} entry - catalog entry with activity.
 * @param {any} summary - the child's `sessions.list.byId` row.
 * @returns {boolean}
 */
export function completedEntry(entry, summary) {
  return entry.mode !== 'external' && entry.activity === 'inactive'
    && summary?.projectionValues?.subagentTiming?.lastTurnCompleted === true
}

/**
 * Total tokens a session used, from its `tokenUsage` projection.
 * @param {any} usage - `projectionValues.tokenUsage`.
 * @returns {number|undefined}
 */
export function tokenTotal(usage) {
  if (!usage || typeof usage !== 'object') return undefined
  const parts = [usage.uncachedInputTokens, usage.outputTokens, usage.cacheReadTokens, usage.cacheWriteTokens]
  if (parts.every(value => typeof value !== 'number')) return undefined
  return parts.reduce((sum, value) => sum + (typeof value === 'number' ? value : 0), 0)
}

/**
 * Compact token count: `950`, `12.1K`, `48.1M` (one decimal under 100).
 * @param {number} value - token count.
 * @returns {string}
 */
export function formatTokenCount(value) {
  const scaled = (n) => (n < 100 ? (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.round(n)))
  if (value < 1000) return String(value)
  if (value < 1_000_000) return `${scaled(value / 1000)}K`
  return `${scaled(value / 1_000_000)}M`
}

/**
 * Whole active-turn time of a child, from its `subagentTiming` projection; an
 * open turn counts up to `now` while the child runs.
 * @param {any} summary - the child's `sessions.list.byId` row.
 * @param {boolean} running - whether the child runs now.
 * @param {number} now - epoch milliseconds.
 * @returns {number|undefined} milliseconds.
 */
export function activeDurationMs(summary, running, now) {
  const timing = summary?.projectionValues?.subagentTiming
  if (!timing || typeof timing.settledMs !== 'number') return undefined
  if (!timing.active) return timing.settledMs
  const end = running ? now : timing.active.through
  return timing.settledMs + Math.max(0, end - timing.active.since)
}

/**
 * Split a duration for display.
 * @param {number} ms - milliseconds.
 * @returns {{days: number, hours: number, minutes: number, seconds: number}}
 */
export function durationParts(ms) {
  const total = Math.floor(Math.max(0, ms) / 1000)
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor(total / 3600) % 24,
    minutes: Math.floor(total / 60) % 60,
    seconds: total % 60,
  }
}

/**
 * The direct parent of a session in the subagent tree, from the parent's
 * catalog first and the child's own row second.
 * @param {any} list - `sessions.list` snapshot.
 * @param {string} sessionId - session id.
 * @returns {string|undefined}
 */
export function subagentParentOf(list, sessionId) {
  for (const [parentId, snapshot] of Object.entries(list?.projectionsBySession || {})) {
    if (snapshot?.values?.subagentCatalog?.some?.(entry => entry?.id === sessionId)) return parentId
  }
  const row = list?.byId?.[sessionId]
  return row?.origin === 'subagent' && typeof row.parentId === 'string' ? row.parentId : undefined
}

/**
 * Where a session sits in the rendered tree, so the region can unfold exactly
 * the blocks that hide it: the pinned block, or its workspace group and
 * folder section.
 *
 * @param {object} input - `sessionId`, `pinnedOrder`, `groups`, `folderViews`.
 * @returns {{pinned?: true, groupKey?: string, folderKey?: string}|undefined}
 */
export function locateSession({ sessionId, pinnedOrder = [], groups = [], folderViews = {} }) {
  if (typeof sessionId !== 'string') return undefined
  if (pinnedOrder.includes(sessionId)) return { pinned: true }
  for (const group of groups) {
    if (!group.sessions?.includes(sessionId)) continue
    const section = folderViews[group.key]?.sections?.find(candidate => candidate.sessions?.includes(sessionId))
    return section ? { groupKey: group.key, folderKey: section.key } : { groupKey: group.key }
  }
  return undefined
}

/**
 * Page a block must open at so nothing that needs attention stays hidden.
 * @param {readonly string[]} ids - the block's members, in render order.
 * @param {Set<string>} attention - sessions at work, waiting or unread.
 * @param {string|undefined} currentId - the session the app is showing.
 * @returns {number} the required page size (0 when nothing requires one).
 */
export function requiredPageLimit(ids, attention, currentId) {
  let index = 0
  let required = 0
  for (const id of ids) {
    index += 1
    if (index > SESSION_PAGE_AUTO_MAX) break
    if (attention.has(id) || id === currentId) required = index
  }
  return required
}

/**
 * Classify a failed session rename by the host's reason.
 *
 * A rename resumes the session first, so a session recorded with an agent
 * preset this deployment no longer mounts cannot be renamed at all. Naming that
 * case keeps the dialog actionable instead of echoing a transport string.
 * @param {unknown} message - the rejection message.
 * @returns {{kind: 'preset', preset: string}|{kind: 'resume'}|{kind: 'other'}} the reason.
 */
export function explainRenameFailure(message) {
  const text = String(message ?? '')
  const preset = /Unknown agent preset:\s*([^\s"']+)/i.exec(text)
  if (preset !== null) return { kind: 'preset', preset: preset[1] }
  if (/resume failed/i.test(text)) return { kind: 'resume' }
  return { kind: 'other' }
}

/**
 * Classify a failed workspace rename by the host's reason.
 *
 * The Host serializes title ownership: a blank title is refused before any
 * write, and a title another workspace already uses is refused with
 * `workspace/name-conflict`. Naming both keeps the dialog actionable instead of
 * echoing a transport string.
 * @param {unknown} message - the rejection message.
 * @returns {{kind: 'conflict', name: string}|{kind: 'blank'}|{kind: 'other'}} the reason.
 */
export function explainWorkspaceRenameFailure(message) {
  const text = String(message ?? '')
  if (/workspace\/name-conflict|already in use/i.test(text)) {
    const named = /Workspace name '([^']*)' is already in use/i.exec(text)
    return { kind: 'conflict', name: named === null ? '' : named[1] }
  }
  if (/non-blank title/i.test(text)) return { kind: 'blank' }
  return { kind: 'other' }
}

/**
 * Read the stored takeover choice.
 *
 * Only an explicit `'off'` yields the region; a missing or malformed value
 * means this window keeps the region, which is the shipped behavior.
 * @param {unknown} raw - the stored value.
 * @returns {'on'|'off'} the normalized mode.
 */
export function readTakeover(raw) {
  return raw?.mode === 'off' ? 'off' : 'on'
}

/* ------------------------------------------------------------------ *
 * Appearance configuration
 *
 * These are Host configuration values, not a second store: the Plugin page
 * edits the plugin row's Config, and the same accepted document reaches the
 * sidebar. Nothing here writes a session, order or pin.
 * ------------------------------------------------------------------ */

/**
 * Shipped defaults, equal to the original metrics. A row without a stored
 * preference (or an older Host that never served the Config) renders exactly
 * as it did before the settings existed.
 */
export const APPEARANCE_DEFAULT = Object.freeze({ indent: 'standard', density: 'standard' })

/** The allowed value for each preference; the order is the settings UI order. */
export const APPEARANCE_PRESETS = Object.freeze({
  // Indent has five steps so the list can be tighter than the old compact
  // preset without changing what the old value means.
  indent: Object.freeze(['minimal', 'compact', 'standard', 'roomy', 'expansive']),
  // Row spacing bottoms out at zero; three steps are enough. Adding 1px/3px
  // variants would look like choice without a visible difference.
  density: Object.freeze(['compact', 'standard', 'roomy']),
})

/**
 * Hierarchy step per indent preset.
 *
 * Every level is expressed as `8 + k * step`, so compact and roomy keep the
 * shipped relative geometry (session row two steps in, folder three, a nested
 * row three steps plus 4px) instead of flattening one level into another.
 */
const INDENT_STEP = Object.freeze({
  minimal: 4,
  compact: 8,
  standard: 12,
  roomy: 16,
  expansive: 20,
})
/** Vertical gap between session rows per density preset. */
const ROW_GAP = Object.freeze({ compact: 0, standard: 2, roomy: 4 })

/**
 * Normalize one preference value, falling back to the shipped default.
 * @param {'indent'|'density'} key - preference name.
 * @param {unknown} value - accepted configuration value.
 * @returns {string} one of {@link APPEARANCE_PRESETS}[key].
 */
function appearanceValue(key, value) {
  return APPEARANCE_PRESETS[key].includes(value) ? value : 'standard'
}

/**
 * Normalize an accepted configuration section into the two preferences the
 * list renders. Unknown fields and invalid values never reach CSS; a missing
 * value is the default, not an error.
 * @param {unknown} value - the Config value (`{ indent, density }`).
 * @returns {{indent: string, density: string}} normalized preferences.
 */
export function appearanceOf(value) {
  return {
    indent: appearanceValue('indent', value?.indent),
    density: appearanceValue('density', value?.density),
  }
}

/**
 * Whether a value carries the shipped appearance defaults.
 * @param {unknown} value - appearance preferences.
 * @returns {boolean} true when both appearance preferences are the shipped values.
 */
export function isDefaultAppearance(value) {
  const appearance = appearanceOf(value)
  return appearance.indent === 'standard' && appearance.density === 'standard'
}

/**
 * Normalize the configured page size.
 *
 * The Host Config schema restricts this to {@link PAGE_SIZE_PRESETS}; a
 * missing or unknown value still falls back to the shipped size so a stale
 * composition cannot make a block vanish or page unboundedly.
 * @param {unknown} value - the Config value (`{ pageSize }`).
 * @returns {number} one of {@link PAGE_SIZE_PRESETS}.
 */
export function pageSizeOf(value) {
  return PAGE_SIZE_PRESETS.includes(value?.pageSize) ? value.pageSize : PAGE_SIZE_DEFAULT
}

/** The complete shipped configuration: appearance plus paging. */
export const CONFIG_DEFAULT = Object.freeze({
  ...APPEARANCE_DEFAULT,
  pageSize: PAGE_SIZE_DEFAULT,
})

/**
 * Whether a value equals the shipped configuration (the reset button's
 * enabled condition).
 * @param {unknown} value - plugin configuration.
 * @returns {boolean} true when every preference is the shipped value.
 */
export function isDefaultConfig(value) {
  return isDefaultAppearance(value) && pageSizeOf(value) === PAGE_SIZE_DEFAULT
}

/**
 * The CSS custom properties that carry one appearance state.
 *
 * Values are inline on the region root rather than written into the
 * stylesheet, so one stylesheet serves every preset and a stopped plugin
 * leaves no rule behind. The fallback in every CSS rule is the shipped default,
 * so a host that never calls this (for example a future read-only schema) still
 * renders the original metrics.
 * @param {unknown} state - appearance state.
 * @returns {Record<string, string>} custom properties for `style`.
 */
export function appearanceStyle(state) {
  const indent = appearanceValue('indent', state?.indent)
  const density = appearanceValue('density', state?.density)
  const step = INDENT_STEP[indent]
  return {
    '--dsm-indent-section': `${8 + step}px`,
    '--dsm-indent-row': `${8 + step * 2}px`,
    '--dsm-indent-folder': `${8 + step * 3}px`,
    '--dsm-indent-folder-row': `${8 + step * 3 + 4}px`,
    '--dsm-indent-flat': `${8 + Math.round(step / 2)}px`,
    '--dsm-indent-overflow': `${8 + step * 3 + 8}px`,
    '--dsm-list-gap': `${ROW_GAP[density]}px`,
  }
}

/**
 * Split a block into the rows it shows and the count it hides.
 * @param {readonly string[]} ids - members in render order.
 * @param {number} limit - the operator's page size.
 * @param {number} [required] - page size attention demands (see {@link requiredPageLimit}).
 * @returns {{visible: string[], hiddenCount: number}} the rendered rows and the remainder.
 */
export function pageRows(ids, limit, required = 0) {
  const effective = Math.max(Number.isFinite(limit) ? limit : ids.length, required)
  if (effective >= ids.length) return { visible: [...ids], hiddenCount: 0 }
  return { visible: ids.slice(0, effective), hiddenCount: ids.length - effective }
}

/**
 * The page size a "show more" click moves to.
 * @param {number} limit - current page size.
 * @param {number} hiddenCount - rows still hidden.
 * @param {number} [base] - the configured page size, defaulting to the shipped one.
 * @returns {number} the next page size; a large sentinel means "reveal all",
 *   which stays JSON-safe (the host's own spelling is `Infinity`).
 */
export function nextPageLimit(limit, hiddenCount, base = SESSION_PAGE_BASE) {
  if (hiddenCount <= base) return Number.MAX_SAFE_INTEGER
  return (Number.isFinite(limit) ? limit : base) + base
}

/**
 * Display label of a directory: its final path segment.
 * @param {string|undefined} cwd - a session's recorded directory.
 * @returns {string} the basename, or an empty string when there is none.
 */
export function workspaceLabelOf(cwd) {
  if (typeof cwd !== 'string' || cwd === '') return ''
  const parts = cwd.split(/[\\/]+/).filter(part => part !== '')
  return parts.length === 0 ? cwd : parts[parts.length - 1]
}

/* ------------------------------------------------------------------ *
 * Persisted UI state
 *
 * Collapse, paging and view preferences persist across reloads through the
 * plugin's versioned store (`dsh-plugin:dsh-session-manager:ui-state`), never
 * transient controls (bulk selection, palette, drag, rename dialogs).
 * ------------------------------------------------------------------ */

/** Current persisted UI-state schema version. */
export const UI_STATE_SCHEMA_VERSION = 1
/** Highest bounded per-block page size accepted from storage. */
export const UI_STATE_MAX_PAGE = 500

const UI_PRIORITY_LEVELS = Object.freeze(['p1', 'p2', 'p3', 'p4'])
const UI_PRIORITY_LEGACY = Object.freeze({ red: 'p1', amber: 'p2', green: 'p3', blue: 'p4' })

/** Immutable default UI state, also the fallback when storage is empty or unusable. */
export const UI_STATE_INIT = Object.freeze({
  v: UI_STATE_SCHEMA_VERSION,
  pinnedCollapsed: false,
  projectsCollapsed: false,
  collapsed: Object.freeze({}),
  folderCollapsed: Object.freeze({}),
  pages: Object.freeze({}),
  orderBy: 'manual',
  archivedFilter: 'default',
  groupBy: 'workspace',
  priorityFilter: Object.freeze([]),
})

/**
 * Whether a key read from UI state storage is safe as a plain-object property.
 * Unlike {@link isSafeKey}, this allows `''` so the ungrouped workspace key
 * persists its collapsed and page state.
 * @param {unknown} key - candidate key.
 * @returns {boolean} true when `key` is a safe string.
 */
export function isSafeUiKey(key) {
  return typeof key === 'string' && !UNSAFE_KEYS.has(key)
}

function sanitizeUiCollapsedMap(raw) {
  if (!isPlainObject(raw)) return {}
  const out = {}
  for (const [key, value] of Object.entries(raw)) {
    if (isSafeUiKey(key) && value === true) out[key] = true
  }
  return out
}

function sanitizeUiPageMap(raw) {
  if (!isPlainObject(raw)) return {}
  const out = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!isSafeUiKey(key) || !Number.isInteger(value) || value <= 0) continue
    if (value === Number.MAX_SAFE_INTEGER || value <= UI_STATE_MAX_PAGE) out[key] = value
  }
  return out
}

function sanitizeUiPriorityFilter(raw) {
  const source = Array.isArray(raw) || raw instanceof Set ? raw : []
  const selected = new Set()
  for (const entry of source) {
    const normalized = UI_PRIORITY_LEGACY[entry] ?? entry
    if (UI_PRIORITY_LEVELS.includes(normalized)) selected.add(normalized)
  }
  return UI_PRIORITY_LEVELS.filter(level => selected.has(level))
}

function equalUiMaps(a, b) {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) if (a[key] !== b[key]) return false
  return true
}

function equalUiArrays(a, b) {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false
  return true
}

function isSameUiState(a, b) {
  return a.v === b.v
    && a.pinnedCollapsed === b.pinnedCollapsed
    && a.projectsCollapsed === b.projectsCollapsed
    && a.orderBy === b.orderBy
    && a.archivedFilter === b.archivedFilter
    && a.groupBy === b.groupBy
    && equalUiMaps(a.collapsed, b.collapsed)
    && equalUiMaps(a.folderCollapsed, b.folderCollapsed)
    && equalUiMaps(a.pages, b.pages)
    && equalUiArrays(a.priorityFilter, b.priorityFilter)
}

/**
 * Classify and sanitize persisted UI state without mutating its input.
 * A future schema is marked read-only so an older plugin never overwrites newer
 * data; unrecognized or corrupt values degrade safely to {@link UI_STATE_INIT}.
 *
 * @param {unknown} raw - persisted store value.
 * @returns {{ mode: 'empty'|'ok'|'readonly'|'fallback', reason?: 'newer'|'unrecognized', state: object }}
 */
export function readUiState(raw) {
  if (raw === undefined || raw === null || raw === UI_STATE_INIT) {
    return { mode: 'empty', state: UI_STATE_INIT }
  }
  if (!isPlainObject(raw)) {
    return { mode: 'fallback', reason: 'unrecognized', state: UI_STATE_INIT }
  }
  if (raw.v !== UI_STATE_SCHEMA_VERSION) {
    return Number.isInteger(raw.v) && raw.v > UI_STATE_SCHEMA_VERSION
      ? { mode: 'readonly', reason: 'newer', state: UI_STATE_INIT }
      : { mode: 'fallback', reason: 'unrecognized', state: UI_STATE_INIT }
  }
  const state = {
    v: UI_STATE_SCHEMA_VERSION,
    pinnedCollapsed: raw.pinnedCollapsed === true,
    projectsCollapsed: raw.projectsCollapsed === true,
    collapsed: sanitizeUiCollapsedMap(raw.collapsed),
    folderCollapsed: sanitizeUiCollapsedMap(raw.folderCollapsed),
    pages: sanitizeUiPageMap(raw.pages),
    orderBy: raw.orderBy === 'updated' ? 'updated' : 'manual',
    archivedFilter: raw.archivedFilter === 'show' || raw.archivedFilter === 'only' ? raw.archivedFilter : 'default',
    groupBy: raw.groupBy === 'priority' ? 'priority' : 'workspace',
    priorityFilter: sanitizeUiPriorityFilter(raw.priorityFilter),
  }
  return {
    mode: 'ok',
    state: isSameUiState(state, UI_STATE_INIT) ? UI_STATE_INIT : state,
  }
}

/**
 * Immutably apply a partial UI-state update to a sanitized v1 state.
 * Drops `false` collapse flags and invalid page entries; returns the exact input
 * reference when the normalized result is unchanged.
 *
 * @param {object} state - current sanitized UI state.
 * @param {object} patch - fields to update.
 * @returns {object} updated UI state, or `state` when unchanged.
 */
export function patchUiState(state, patch) {
  const base = isPlainObject(state) && state.v === UI_STATE_SCHEMA_VERSION
    ? readUiState(state).state
    : UI_STATE_INIT
  if (!isPlainObject(patch)) return base
  const next = {
    v: UI_STATE_SCHEMA_VERSION,
    pinnedCollapsed: patch.pinnedCollapsed !== undefined ? patch.pinnedCollapsed === true : base.pinnedCollapsed,
    projectsCollapsed: patch.projectsCollapsed !== undefined ? patch.projectsCollapsed === true : base.projectsCollapsed,
    collapsed: patch.collapsed !== undefined ? sanitizeUiCollapsedMap(patch.collapsed) : base.collapsed,
    folderCollapsed: patch.folderCollapsed !== undefined ? sanitizeUiCollapsedMap(patch.folderCollapsed) : base.folderCollapsed,
    pages: patch.pages !== undefined ? sanitizeUiPageMap(patch.pages) : base.pages,
    orderBy: patch.orderBy !== undefined ? (patch.orderBy === 'updated' ? 'updated' : 'manual') : base.orderBy,
    archivedFilter: patch.archivedFilter !== undefined
      ? (patch.archivedFilter === 'show' || patch.archivedFilter === 'only' ? patch.archivedFilter : 'default')
      : base.archivedFilter,
    groupBy: patch.groupBy !== undefined ? (patch.groupBy === 'priority' ? 'priority' : 'workspace') : base.groupBy,
    priorityFilter: patch.priorityFilter !== undefined ? sanitizeUiPriorityFilter(patch.priorityFilter) : base.priorityFilter,
  }
  if (isSameUiState(next, base)) return state
  return isSameUiState(next, UI_STATE_INIT) ? UI_STATE_INIT : next
}

/**
 * Remove stale workspace, virtual-folder and page keys that no longer exist.
 * Keeps `'level:*'` collapse keys when grouping by priority.
 *
 * @param {object} state - current sanitized v1 UI state.
 * @param {Iterable<string>} validWorkspaceKeys - active workspace keys (including `''` if ungrouped exists).
 * @param {Iterable<string>} validFolderKeys - active folder section keys (`<ws>:f:<id>` / `<ws>:u`).
 * @returns {object} pruned state, or `state` unchanged when nothing was dropped.
 */
export function pruneUiState(state, validWorkspaceKeys, validFolderKeys) {
  if (!isPlainObject(state) || state.v !== UI_STATE_SCHEMA_VERSION) return state
  const wsKeys = validWorkspaceKeys instanceof Set ? validWorkspaceKeys : new Set(validWorkspaceKeys || [])
  const folderKeys = validFolderKeys instanceof Set ? validFolderKeys : new Set(validFolderKeys || [])
  const collapsed = {}
  let changed = false
  for (const [key, value] of Object.entries(isPlainObject(state.collapsed) ? state.collapsed : {})) {
    if (value === true && (key.startsWith('level:') || wsKeys.has(key))) collapsed[key] = true
    else changed = true
  }
  const folderCollapsed = {}
  for (const [key, value] of Object.entries(isPlainObject(state.folderCollapsed) ? state.folderCollapsed : {})) {
    if (value === true && folderKeys.has(key)) folderCollapsed[key] = true
    else changed = true
  }
  const pages = {}
  for (const [key, value] of Object.entries(isPlainObject(state.pages) ? state.pages : {})) {
    if ((wsKeys.has(key) || folderKeys.has(key)) && Number.isInteger(value) && value > 0) pages[key] = value
    else changed = true
  }
  if (!changed) return state
  const next = { ...state, collapsed, folderCollapsed, pages }
  return isSameUiState(next, UI_STATE_INIT) ? UI_STATE_INIT : next
}
