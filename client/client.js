/*!
 * @pianner/dsh-session-manager — generated client bundle. DO NOT EDIT.
 * Source of truth: src/client/core.js + src/client/copy.js + src/client/styles.js + src/client/body.js
 * Rebuild with: npm run build
 * License: MIT.
 */
window.__ModuleLoader__.load({
  id: "@pianner/dsh-session-manager",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    // ---- inlined from src/client/core.js ----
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
    const DOT = Object.freeze({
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
    const STATE_DOT = Object.freeze({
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
    const SUBAGENT_ORIGIN = 'subagent'

    /** Archived-row visibility, mirroring the Host browser's three-way filter. */
    const ARCHIVED_FILTER = Object.freeze({ DEFAULT: 'default', SHOW: 'show', ONLY: 'only' })

    /** Flat-list account key for sessions outside every workspace. */
    const UNGROUPED_KEY = ''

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
    function snapshotOf(store) {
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
    function pendingKind(value) {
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
    function buildChildren(list) {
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
    function descendantsOf(children, id) {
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
    function buildRollup(list, jobsSnapshot) {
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
    function watchTargets(ids, children) {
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
    function statusOf(id, context) {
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
    function orderByRecency(ids, byId) {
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
    function orderMembers(input) {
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
    function moveAnchor(input) {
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
    function reorderTo(input) {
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
    function pinRepinPlan(current, desired) {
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
    function visibleTopLevelIds(list) {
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
    function dotPlan(status) {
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
    function isVisibleMember(id, input) {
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
    function computeGroups(input) {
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
    function relativeTime(timestamp, now) {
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
    function formatRelative(bucket, strings) {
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
    function splitPinned(input) {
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
    const FOLDER_SCHEMA_VERSION = 1
    /** Chip id for the "all folders" view. */
    const FOLDER_ALL = '__all__'
    /** Chip id for sessions without an assignment. */
    const FOLDER_UNFILED = '__unfiled__'
    /** Maximum folder name length, in UTF-16 code units. */
    const FOLDER_NAME_MAX = 40
    /** Maximum folders per workspace; keeps the row submenu inside one screen. */
    const FOLDER_MAX_PER_WORKSPACE = 20

    /** The immutable empty state, also the store's initial value. */
    const FOLDER_INIT = Object.freeze({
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
    function sanitizeFolderState(raw) {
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
    function readFolderState(raw) {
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
    function assignSessions(state, workspaceId, sessionIds, folderId) {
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
    function foldersOf(state, workspaceId) {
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
    function folderNameError(name, folders, options = {}) {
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
    function createFolder(state, workspaceId, input = {}) {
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
    function renameFolder(state, workspaceId, folderId, name) {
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
    function deleteFolder(state, workspaceId, folderId) {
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
    function moveFolder(state, workspaceId, folderId, direction) {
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
    function reorderFolder(state, workspaceId, movingId, targetId, position = 'before') {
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
    function assignSession(state, workspaceId, sessionId, folderId) {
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
    function pruneAssign(state, workspaceId, memberIds) {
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
    function workspaceOfSession(workspaces) {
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
    function buildFolderView(input) {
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
    function buildFolderViews(input) {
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
    const SESSION_PAGE_BASE = 5
    /** The page-size presets the plugin config accepts. */
    const PAGE_SIZE_PRESETS = Object.freeze([5, 8, 12])
    /** Shipped page size; also the fallback for a Host that serves no Config. */
    const PAGE_SIZE_DEFAULT = SESSION_PAGE_BASE
    /** Highest page a session with live attention raises on its own. */
    const SESSION_PAGE_AUTO_MAX = 50
    /** Current persisted schema for the plugin-owned archived-workspace set. */
    const ARCHIVED_WORKSPACES_SCHEMA_VERSION = 1
    /** Immutable empty archived-workspace state, also the store's initial value. */
    const ARCHIVED_WORKSPACES_INIT = Object.freeze({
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
    function readArchivedWorkspaces(raw) {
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
    function archivedWorkspaceIdsOf(raw) {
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
    function setWorkspaceArchived(state, workspaceId, archived) {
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
    function archivedWorkspaceMembers(workspaces, archivedIds) {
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
    function workspaceLabels(workspaces) {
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
    function workspacePaths(workspaces) {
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
    function modelSelectionOf(list, id) {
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
    function modelText(selection) {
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
    function sharedRouteSuffix(models) {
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
    function shortModel(model, suffix = '') {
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
    function workspaceForSession(list, workspaces, sessionId) {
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
    function subagentEntries(list, children, parentId) {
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
    function catalogOf(list, statuses, parentId) {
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
    function entryName(entry) {
      return entry.mode === 'continuable' || entry.mode === 'external' ? (entry.name || entry.id) : entry.id
    }

    /**
     * Whether a child's last closed turn completed normally.
     * @param {{mode?: string, activity?: string}} entry - catalog entry with activity.
     * @param {any} summary - the child's `sessions.list.byId` row.
     * @returns {boolean}
     */
    function completedEntry(entry, summary) {
      return entry.mode !== 'external' && entry.activity === 'inactive'
        && summary?.projectionValues?.subagentTiming?.lastTurnCompleted === true
    }

    /**
     * Total tokens a session used, from its `tokenUsage` projection.
     * @param {any} usage - `projectionValues.tokenUsage`.
     * @returns {number|undefined}
     */
    function tokenTotal(usage) {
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
    function formatTokenCount(value) {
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
    function activeDurationMs(summary, running, now) {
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
    function durationParts(ms) {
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
    function subagentParentOf(list, sessionId) {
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
    function locateSession({ sessionId, pinnedOrder = [], groups = [], folderViews = {} }) {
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
    function requiredPageLimit(ids, attention, currentId) {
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
    function explainRenameFailure(message) {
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
    function explainWorkspaceRenameFailure(message) {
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
    function readTakeover(raw) {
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
    const APPEARANCE_DEFAULT = Object.freeze({ indent: 'standard', density: 'standard' })

    /** The allowed value for each preference; the order is the settings UI order. */
    const APPEARANCE_PRESETS = Object.freeze({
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
    function appearanceOf(value) {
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
    function isDefaultAppearance(value) {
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
    function pageSizeOf(value) {
      return PAGE_SIZE_PRESETS.includes(value?.pageSize) ? value.pageSize : PAGE_SIZE_DEFAULT
    }

    /** The complete shipped configuration: appearance plus paging. */
    const CONFIG_DEFAULT = Object.freeze({
      ...APPEARANCE_DEFAULT,
      pageSize: PAGE_SIZE_DEFAULT,
    })

    /**
     * Whether a value equals the shipped configuration (the reset button's
     * enabled condition).
     * @param {unknown} value - plugin configuration.
     * @returns {boolean} true when every preference is the shipped value.
     */
    function isDefaultConfig(value) {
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
    function appearanceStyle(state) {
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
    function pageRows(ids, limit, required = 0) {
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
    function nextPageLimit(limit, hiddenCount, base = SESSION_PAGE_BASE) {
      if (hiddenCount <= base) return Number.MAX_SAFE_INTEGER
      return (Number.isFinite(limit) ? limit : base) + base
    }

    /**
     * Display label of a directory: its final path segment.
     * @param {string|undefined} cwd - a session's recorded directory.
     * @returns {string} the basename, or an empty string when there is none.
     */
    function workspaceLabelOf(cwd) {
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
    const UI_STATE_SCHEMA_VERSION = 1
    /** Highest bounded per-block page size accepted from storage. */
    const UI_STATE_MAX_PAGE = 500

    const UI_PRIORITY_LEVELS = Object.freeze(['p1', 'p2', 'p3', 'p4'])
    const UI_PRIORITY_LEGACY = Object.freeze({ red: 'p1', amber: 'p2', green: 'p3', blue: 'p4' })

    /** Immutable default UI state, also the fallback when storage is empty or unusable. */
    const UI_STATE_INIT = Object.freeze({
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
    function isSafeUiKey(key) {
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
    function readUiState(raw) {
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
    function patchUiState(state, patch) {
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
    function pruneUiState(state, validWorkspaceKeys, validFolderKeys) {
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

    // ---- end src/client/core.js ----

    // ---- inlined from src/client/copy.js ----
    /*!
     * @pianner/dsh-session-manager — bilingual UI dictionaries (zh / en).
     * Inlined into `client/client.js` by `scripts/build-client.mjs`.
     * License: MIT.
     */

    const zh = {
      'section.workspaces': '工作区',
      'attention.title': '需要处理',
      'attention.back': '返回列表',
      'attention.show': '需要处理 {n}',
      'attention.exit': '退出「需要处理」',
      'attention.none': '没有等待你处理的会话',
      'section.pinned': '置顶会话',
      'section.ungrouped': '未分组',
      'section.unmarked': '未标记',
      'section.projects': '项目会话',
      'action.newSession': '新建会话',
      'action.addWorkspace': '添加工作区',
      'sessions.expand': '展开其余 {n} 个会话',
      'sessions.collapse': '收起',
      'sessions.loading': '加载中…',
      'search.aria': '会话搜索',
      'search.placeholder': '搜索标题、ID或工作区',
      'search.loading': '搜索中…',
      'search.clear': '清除搜索',
      'search.none': '没有匹配的会话',
      'search.more': '结果较多，请细化查询',
      'search.failed': '搜索失败：',
      'search.local': '内容搜索未开启，仅匹配标题、ID与工作区',
      'search.slow': '内容索引仍在准备，先显示标题、ID与工作区匹配',
      'status.approval': '等待批准',
      'status.planReview': '等待计划确认',
      'status.question': '等待回答',
      'status.running': '正在执行',
      'status.subagents': '{n} 个子会话执行中',
      'subagents.toggle': '{running} 个子会话执行中',
      'subagents.list': '子会话',
      'subagents.modelUnknown': '模型未知',
      'subagents.running': '执行中',
      'hover.model': '模型：{model}',
      'effort.default': '默认强度',
      'sa.count': '{n} 个子智能体',
      'sa.countRunning': '{n} 个子智能体，{running} 个正在运行',
      'sa.switcher': '切换子智能体：{title}',
      'sa.tree': '子智能体会话',
      'sa.loading': '正在加载子智能体…',
      'sa.idle': '尚未加载子智能体',
      'sa.loadError': '无法加载子智能体',
      'sa.retry': '重试',
      'sa.mode.external': '外部任务',
      'sa.mode.oneShot': '一次性',
      'sa.mode.continuable': '可继续',
      'sa.mode.unknown': '模式未知',
      'sa.activity.running': '正在运行',
      'sa.activity.completed': '已完成',
      'sa.activity.inactive': '当前未运行',
      'sa.expand': '展开 {label} 的下级子智能体',
      'sa.collapse': '收起 {label} 的下级子智能体',
      'sa.openAside': '在侧边栏打开',
      'sa.openAsideLabel': '在侧边栏打开 {label}',
      'sa.tokens': '{value} tok',
      'sa.duration.seconds': '{seconds}秒',
      'sa.duration.minutes': '{minutes}分{seconds}秒',
      'sa.duration.hours': '{hours}小时{minutes}分{seconds}秒',
      'sa.duration.days': '{days}天{hours}小时',
      'ws.label': '工作区：{name}',
      'copy.name': '名称',
      'copy.id': 'ID',
      'copy.nameTitle': '复制子会话名称：{value}',
      'copy.idTitle': '复制子会话 ID：{value}',
      'copy.done': '已复制',
      'copy.failed': '复制失败',
      'status.subagentJobs': '{n} 个子会话的后台任务执行中',
      'status.jobs': '{n} 个本会话的后台任务执行中',
      'status.unread': '已完成，未读',
      'status.idle': '空闲',
      'mark.pinned': '已置顶',
      'time.now': '刚刚',
      'time.minutes': ' 分钟',
      'time.hours': ' 小时',
      'time.days': ' 天',
      'time.months': ' 月',
      'time.years': ' 年',
      'menu.pin': '置顶会话',
      'menu.unpin': '取消置顶',
      'menu.rename': '重命名',
      'menu.renameWorkspace': '重命名工作区',
      'menu.workspace': '工作区操作',
      'menu.fork': '分叉会话',
      'menu.archive': '归档会话',
      'menu.unarchive': '取消归档',
      'menu.more': '更多操作',
      'menu.moveUp': '上移',
      'menu.moveDown': '下移',
      'menu.copyId': '复制 Session ID',
      'menu.copyCwd': '复制工作目录',
      'menu.copyWorkspacePath': '复制工作区路径',
      'menu.revealFinder': '在 Finder 中打开',
      'menu.revealFiles': '在文件管理器中显示',
      'menu.label': '会话操作',
      'view.order': '顺序',
      'view.orderManual': '手动顺序',
      'view.orderUpdated': '最近活跃',
      'view.archived': '归档',
      'view.archivedDefault': '隐藏归档',
      'view.archivedShow': '显示归档',
      'view.archivedOnly': '只看归档',
      'view.workspaceArchive': '工作区归档',
      'view.workspaceArchiveOpen': '已归档工作区',
      'palette.title': '命令面板',
      'palette.open': '命令面板（⌘K）',
      'palette.placeholder': '搜索会话，或输入命令…',
      'palette.empty': '没有匹配项',
      'palette.hint': '↑↓ 选择 · Enter 执行 · Esc 关闭',
      'palette.newSession': '新建会话',
      'palette.archivedOnly': '只看归档会话',
      'palette.archivedHide': '隐藏归档会话',
      'palette.archivedShow': '显示归档会话',
      'palette.levelFilter': '只看 {level}',
      'palette.levelClear': '清除等级过滤',
      'palette.groupWorkspace': '按工作区分组',
      'palette.groupPriority': '按优先级分组',
      'view.group': '分组方式',
      'view.groupWorkspace': '按工作区',
      'view.groupPriority': '按优先级',
      'view.levelFilter': '优先级筛选',
      'view.levelClear': '清除等级筛选',
      'view.priorityFilter': '优先级筛选',
      'view.priorityClear': '清除优先级筛选',
      'palette.sessions': '会话',
      'palette.commands': '命令',
      'palette.attention': '需要处理',
      'palette.attentionOpen': '打开「需要处理」队列',
      'palette.attentionClose': '关闭「需要处理」队列',
      'palette.archiveCurrent': '归档当前会话',
      'palette.pinCurrent': '置顶当前会话',
      'palette.unpinCurrent': '取消置顶当前会话',
      'palette.copyCurrentId': '复制当前会话 ID',
      'palette.on': '已开启',
      'filter.empty': '没有符合当前筛选的会话',
      'filter.label': '筛选',
      'filter.clear': '清除筛选',
      'palette.workspaceArchive': '已归档工作区',
      'action.archiveWorkspace': '归档工作区',
      'action.archiveWorkspaceBlocked': '当前会话所在工作区不能归档',
      'workspaceArchive.empty': '还没有归档的工作区',
      'workspaceArchive.hint': '归档只从本插件的列表隐藏，会话与文件不受影响',
      'workspaceArchive.restore': '取消归档',
      'workspaceArchive.sessions': '{n} 个会话',
      'workspaceArchive.confirmTitle': '归档工作区',
      'workspaceArchive.confirmBody': '将归档工作区「{name}」及其 {n} 个会话。它们会从本插件列表中隐藏，可从「已归档工作区」恢复。',
      'workspaceArchive.confirmActive': '其中 {n} 个会话正在运行、等待输入或未读。',
      'workspaceArchive.confirmAction': '归档工作区',
      'notice.workspaceArchived': '已归档工作区「{name}」，可从视图菜单的「已归档工作区」恢复',
      'view.yield': '回到官方会话区',
      'toggle.yield': '暂停接管',
      'toggle.resume': '启用会话管理器',
      'toggle.hint': '已切回官方会话区，点左下角的 ▶ 可重新启用会话管理器',
      'bulk.archive': '归档',
      'bulk.confirmTitle': '归档所选会话',
      'bulk.confirmBody': '将归档 {n} 个会话。它们会从默认列表消失，可从「只看归档」恢复。',
      'bulk.confirmAction': '归档',
      'bulk.selectMode': '批量选择',
      'bulk.selectModeFull': '批量选择（仅当前工作区）',
      'bulk.moveTo': '移到子目录',
      'bulk.all': '全选本工作区',
      'bulk.exit': '完成',
      'bulk.count': '已选 {n} 个',
      'bulk.scope': '仅当前工作区',
      'notice.filedMany': '已把 {n} 个会话移入「{name}」',
      'notice.archiveBulkFailed': '有 {n} 个会话没能归档（可能在运行或已归档）',
      'notice.filed': '已移入「{name}」',
      'view.options': '视图选项',
      'config.intro': '只调整左侧会话列表的显示密度，不改动会话、顺序、置顶、归档或任何操作。',
      'config.indent': '层级缩进',
      'config.indentHint': '工作区与子目录越深，起点越靠右；五档都不改变行的内容。',
      'config.density': '行间距',
      'config.densityHint': '相邻会话行之间的垂直间隔。',
      'config.indent.minimal': '极紧凑',
      'config.indent.compact': '紧凑',
      'config.indent.standard': '标准（默认）',
      'config.indent.roomy': '宽松',
      'config.indent.expansive': '超宽松',
      'config.density.compact': '紧凑',
      'config.density.standard': '标准（默认）',
      'config.density.roomy': '宽松',
      'config.pageSize': '每区块默认行数',
      'config.pageSizeHint': '超过这个行数时显示「展开其余会话」；有等待或未读会话时仍会自动多显示。',
      'config.pageSize.5': '5 行',
      'config.pageSize.8': '8 行',
      'config.pageSize.12': '12 行',
      'config.reset': '恢复默认',
      'config.note': '设置保存在宿主设置文档里；保存后立即生效，不需要重启。',
      'config.takeover': '接管左侧会话区',
      'config.takeoverHint': '关闭后左侧回到官方会话区；随时可以在这里或侧栏左下角重新启用。',
      'config.takeoverOn': '接管中',
      'config.takeoverOff': '已回到官方会话区',
      'config.loading': '正在读取配置…',
      'config.unavailable': '宿主当前没有提供这份配置。',
      'config.readonly': '当前设置文档只读。',
      'config.save': '保存',
      'config.saving': '保存中…',
      'config.saveFailed': '保存未生效，请重试。',
      'dialog.renameTitle': '重命名会话',
      'dialog.renameWorkspaceTitle': '重命名工作区',
      'rename.presetGone': '无法重命名：该会话的 Agent 预设「{preset}」已不在当前 profile 中，宿主无法恢复它。请恢复该预设后再试。',
      'rename.resumeFailed': '无法重命名：宿主恢复该会话失败（详情见下方原文）。',
      'rename.workspaceConflict': '已有同名工作区「{name}」，请换一个名称。',
      'rename.workspaceBlank': '工作区名称不能为空，请填写一个名称。',
      'dialog.nameLabel': '会话名称',
      'dialog.workspaceNameLabel': '工作区名称',
      'dialog.save': '保存',
      'dialog.cancel': '取消',
      'dialog.close': '关闭',
      'notice.sessionActive': '会话仍在运行，请先停止活动再归档。',
      'notice.failed': '会话操作失败：',
      'notice.revealFailed': '无法打开该工作区目录',
      'notice.pinArchived': '归档会话不能置顶，已跳过：',
      'menu.priority': '优先级标记',
      'priority.none': '清除标记',
      'priority.p1': 'P1 · 最高',
      'priority.p2': 'P2 · 较高',
      'priority.p3': 'P3 · 普通',
      'priority.p4': 'P4 · 参考',
      'notice.copyFailed': '无法写入剪贴板',
      'empty.none': '暂无会话',
      'empty.workspace': '暂无会话，点右侧 + 新建',
      'view.priority': '优先级视图',
      'view.priorityExit': '退出优先级视图',
      'bulk.selected': '已选 {n} 个',
      'bulk.marked': '选中已标记',
      'bulk.none': '清空选择',
      'bulk.done': '完成',
      'bulk.hint': '勾选会话后按 P1–P4 批量设置',
      'bulk.select': '选择会话',
      'priority.empty': '还没有标记优先级的会话',
      'folders.unfiled': '未分类',
      'folders.new': '新建子目录',
      'folders.rename': '重命名子目录',
      'folders.moveUp': '上移',
      'folders.moveDown': '下移',
      'folders.delete': '删除子目录',
      'folders.moveTo': '移到子目录',
      'folders.none': '未分类',
      'folders.newHere': '新建子目录…',
      'folders.current': '（当前）',
      'folders.nameLabel': '子目录名称',
      'folders.namePlaceholder': '输入名称',
      'folders.createTitle': '新建子目录',
      'folders.renameTitle': '重命名子目录',
      'folders.createHint': '只用于分类，不会在磁盘创建目录。',
      'folders.deleteTitle': '删除子目录',
      'folders.deleteBody': '{name} 中的 {n} 个会话会回到未分类，会话本身不会被删除。',
      'folders.deleteConfirm': '删除',
      'folders.mark': '含需要关注的会话',
      'folders.readonly': '子目录数据来自更新版本，当前只读。',
      'folders.error.empty': '名称不能为空',
      'folders.error.tooLong': '名称过长（最多 40 个字符）',
      'folders.error.invalid': '名称包含不可用字符',
      'folders.error.duplicate': '已有同名子目录',
      'folders.error.reserved': '该名称保留给内置视图',
      'folders.error.max': '每个工作区最多 20 个子目录',
      'folders.error.failed': '子目录操作失败，请重试',
    }

    const en = {
      'section.workspaces': 'Workspaces',
      'attention.title': 'Needs you',
      'attention.back': 'Back to list',
      'attention.show': 'Needs you {n}',
      'attention.exit': 'Leave “needs you”',
      'attention.none': 'Nothing is waiting on you',
      'section.pinned': 'Pinned',
      'section.unmarked': 'Unlabelled',
      'section.ungrouped': 'Ungrouped',
      'section.projects': 'Project sessions',
      'action.newSession': 'New session',
      'action.addWorkspace': 'Add workspace',
      'sessions.expand': 'Show {n} more sessions',
      'sessions.collapse': 'Collapse',
      'sessions.loading': 'Loading…',
      'search.aria': 'Session search',
      'search.placeholder': 'Search title, ID, or workspace',
      'search.loading': 'Searching…',
      'search.clear': 'Clear search',
      'search.none': 'No matching sessions',
      'search.more': 'More results — refine your query',
      'search.failed': 'Search failed: ',
      'search.local': 'Content search is off — matching titles, IDs, and workspaces only',
      'search.slow': 'Content index is still warming up — showing title, ID, and workspace matches first',
      'status.approval': 'Waiting for approval',
      'status.planReview': 'Waiting for plan review',
      'status.question': 'Waiting for an answer',
      'status.running': 'Running',
      'status.subagents': '{n} subagent(s) running',
      'subagents.toggle': '{running} subagent(s) running',
      'subagents.list': 'Subagents',
      'subagents.modelUnknown': 'model unknown',
      'subagents.running': 'running',
      'hover.model': 'Model: {model}',
      'effort.default': 'default effort',
      'sa.count': '{n} subagents',
      'sa.countRunning': '{n} subagents, {running} running',
      'sa.switcher': 'Switch subagent: {title}',
      'sa.tree': 'Subagent sessions',
      'sa.loading': 'Loading subagents…',
      'sa.idle': 'Subagents not loaded yet',
      'sa.loadError': 'Unable to load subagents',
      'sa.retry': 'Retry',
      'sa.mode.external': 'external',
      'sa.mode.oneShot': 'one-shot',
      'sa.mode.continuable': 'continuable',
      'sa.mode.unknown': 'mode unknown',
      'sa.activity.running': 'running',
      'sa.activity.completed': 'completed',
      'sa.activity.inactive': 'not running',
      'sa.expand': 'Expand subagents of {label}',
      'sa.collapse': 'Collapse subagents of {label}',
      'sa.openAside': 'Open in sidebar',
      'sa.openAsideLabel': 'Open {label} in sidebar',
      'sa.tokens': '{value} tok',
      'sa.duration.seconds': '{seconds}s',
      'sa.duration.minutes': '{minutes}m {seconds}s',
      'sa.duration.hours': '{hours}h {minutes}m {seconds}s',
      'sa.duration.days': '{days}d {hours}h',
      'ws.label': 'Workspace: {name}',
      'copy.name': 'Name',
      'copy.id': 'ID',
      'copy.nameTitle': 'Copy subagent name: {value}',
      'copy.idTitle': 'Copy subagent ID: {value}',
      'copy.done': 'Copied',
      'copy.failed': 'Copy failed',
      'status.subagentJobs': '{n} background job(s) from subagents',
      'status.jobs': '{n} background job(s) of this session',
      'status.unread': 'Finished, unread',
      'status.idle': 'Idle',
      'mark.pinned': 'Pinned',
      'time.now': 'now',
      'time.minutes': 'm',
      'time.hours': 'h',
      'time.days': 'd',
      'time.months': 'mo',
      'time.years': 'y',
      'menu.pin': 'Pin session',
      'menu.unpin': 'Unpin session',
      'menu.rename': 'Rename',
      'menu.renameWorkspace': 'Rename workspace',
      'menu.workspace': 'Workspace actions',
      'menu.fork': 'Fork session',
      'menu.archive': 'Archive session',
      'menu.unarchive': 'Unarchive session',
      'menu.more': 'More actions',
      'menu.moveUp': 'Move up',
      'menu.moveDown': 'Move down',
      'menu.copyId': 'Copy session ID',
      'menu.copyCwd': 'Copy working directory',
      'menu.copyWorkspacePath': 'Copy workspace path',
      'menu.revealFinder': 'Show in Finder',
      'menu.revealFiles': 'Reveal in file manager',
      'menu.label': 'Session actions',
      'view.order': 'Order',
      'view.orderManual': 'Manual order',
      'view.orderUpdated': 'Recent activity',
      'view.archived': 'Archived',
      'view.archivedDefault': 'Hide archived',
      'view.archivedShow': 'Show archived',
      'view.archivedOnly': 'Archived only',
      'view.workspaceArchive': 'Workspace archive',
      'view.workspaceArchiveOpen': 'Archived workspaces',
      'palette.title': 'Command palette',
      'palette.open': 'Command palette (⌘K)',
      'palette.placeholder': 'Search sessions or type a command…',
      'palette.empty': 'Nothing matches',
      'palette.hint': '↑↓ to move · Enter to run · Esc to close',
      'palette.newSession': 'New session',
      'palette.archivedOnly': 'Archived sessions only',
      'palette.archivedHide': 'Hide archived sessions',
      'palette.archivedShow': 'Show archived sessions',
      'palette.levelFilter': 'Only {level}',
      'palette.levelClear': 'Clear level filter',
      'palette.groupWorkspace': 'Group by workspace',
      'palette.groupPriority': 'Group by priority',
      'view.group': 'Group by',
      'view.groupWorkspace': 'By workspace',
      'view.groupPriority': 'By priority',
      'view.levelFilter': 'Filter by priority',
      'view.levelClear': 'Clear level filter',
      'view.priorityFilter': 'Filter by priority',
      'view.priorityClear': 'Clear priority filter',
      'palette.sessions': 'Sessions',
      'palette.commands': 'Commands',
      'palette.attention': 'Needs attention',
      'palette.attentionOpen': 'Open “needs you” queue',
      'palette.attentionClose': 'Close “needs you” queue',
      'palette.archiveCurrent': 'Archive current session',
      'palette.pinCurrent': 'Pin current session',
      'palette.unpinCurrent': 'Unpin current session',
      'palette.copyCurrentId': 'Copy current session ID',
      'palette.on': 'On',
      'filter.empty': 'No session matches the current filters',
      'filter.label': 'Filters',
      'filter.clear': 'Clear filters',
      'palette.workspaceArchive': 'Archived workspaces',
      'action.archiveWorkspace': 'Archive workspace',
      'action.archiveWorkspaceBlocked': 'The current session keeps its workspace visible',
      'workspaceArchive.empty': 'No archived workspace yet',
      'workspaceArchive.hint': 'Archiving only hides the group in this plugin; sessions and files stay untouched',
      'workspaceArchive.restore': 'Restore',
      'workspaceArchive.sessions': '{n} sessions',
      'workspaceArchive.confirmTitle': 'Archive workspace',
      'workspaceArchive.confirmBody': 'Archive workspace "{name}" and its {n} sessions. They will be hidden from this plugin list and can be restored from "Archived workspaces".',
      'workspaceArchive.confirmActive': '{n} of them are running, waiting for input, or unread.',
      'workspaceArchive.confirmAction': 'Archive workspace',
      'notice.workspaceArchived': 'Archived workspace "{name}". Restore it from "Archived workspaces" in the view menu.',
      'view.yield': 'Back to the shipped session list',
      'toggle.yield': 'Pause takeover',
      'toggle.resume': 'Enable session manager',
      'toggle.hint': 'Back on the shipped session list. Press ▶ at the bottom left to enable the session manager again.',
      'bulk.archive': 'Archive',
      'bulk.confirmTitle': 'Archive selected sessions',
      'bulk.confirmBody': 'Archiving {n} sessions. They leave the default list and stay recoverable under "archived only".',
      'bulk.confirmAction': 'Archive',
      'bulk.selectMode': 'Select sessions',
      'bulk.selectModeFull': 'Select sessions (this workspace only)',
      'bulk.moveTo': 'Move to folder',
      'bulk.all': 'Select all here',
      'bulk.exit': 'Done',
      'bulk.count': '{n} selected',
      'bulk.scope': 'This workspace only',
      'notice.filedMany': 'Filed {n} sessions into “{name}”',
      'notice.archiveBulkFailed': '{n} sessions could not be archived (running or already archived)',
      'notice.filed': 'Filed into “{name}”',
      'view.options': 'View options',
      'config.intro': 'Adjusts display density in the left session list only. Sessions, order, pins, archive and every action stay unchanged.',
      'config.indent': 'Hierarchy indent',
      'config.indentHint': 'Deeper workspaces and folders start further right; no option changes a row’s contents.',
      'config.density': 'Row spacing',
      'config.densityHint': 'Vertical gap between adjacent session rows.',
      'config.indent.minimal': 'Minimal',
      'config.indent.compact': 'Compact',
      'config.indent.standard': 'Standard (default)',
      'config.indent.roomy': 'Roomy',
      'config.indent.expansive': 'Expansive',
      'config.density.compact': 'Compact',
      'config.density.standard': 'Standard (default)',
      'config.density.roomy': 'Roomy',
      'config.pageSize': 'Rows per block',
      'config.pageSizeHint': 'Show “show N more” past this many rows; waiting or unread sessions still raise the block automatically.',
      'config.pageSize.5': '5 rows',
      'config.pageSize.8': '8 rows',
      'config.pageSize.12': '12 rows',
      'config.reset': 'Reset to default',
      'config.note': 'Saved in the host settings document; applies immediately, no restart needed.',
      'config.takeover': 'Take over the sidebar list',
      'config.takeoverHint': 'Turning it off restores the shipped list; re-enable it here or from the sidebar foot.',
      'config.takeoverOn': 'Taken over',
      'config.takeoverOff': 'Shipped list restored',
      'config.loading': 'Reading configuration…',
      'config.unavailable': 'The host does not serve this configuration.',
      'config.readonly': 'This settings document is read-only.',
      'config.save': 'Save',
      'config.saving': 'Saving…',
      'config.saveFailed': 'The save did not apply; try again.',
      'dialog.renameTitle': 'Rename session',
      'dialog.renameWorkspaceTitle': 'Rename workspace',
      'rename.presetGone': 'Cannot rename: this session records agent preset “{preset}”, which this profile no longer mounts, so the host cannot resume it. Restore the preset and try again.',
      'rename.resumeFailed': 'Cannot rename: the host failed to resume this session (details below).',
      'rename.workspaceConflict': 'A workspace named “{name}” already exists. Pick another name.',
      'rename.workspaceBlank': 'A workspace name cannot be blank.',
      'dialog.nameLabel': 'Session name',
      'dialog.workspaceNameLabel': 'Workspace name',
      'dialog.save': 'Save',
      'dialog.cancel': 'Cancel',
      'dialog.close': 'Close',
      'notice.sessionActive': 'The session is still running; stop its activity before archiving.',
      'notice.failed': 'Session action failed: ',
      'notice.revealFailed': 'Could not open the workspace directory',
      'notice.pinArchived': 'An archived session cannot be pinned; skipped: ',
      'menu.priority': 'Priority label',
      'priority.none': 'Clear label',
      'priority.p1': 'P1 · highest',
      'priority.p2': 'P2 · high',
      'priority.p3': 'P3 · normal',
      'priority.p4': 'P4 · reference',
      'notice.copyFailed': 'Could not write to the clipboard',
      'empty.none': 'No sessions',
      'empty.workspace': 'No sessions yet — press + to start one',
      'view.priority': 'Priority view',
      'view.priorityExit': 'Leave priority view',
      'bulk.selected': '{n} selected',
      'bulk.marked': 'Select labelled',
      'bulk.none': 'Clear selection',
      'bulk.done': 'Done',
      'bulk.hint': 'Tick sessions, then pick P1–P4 to label them in bulk',
      'bulk.select': 'Select session',
      'priority.empty': 'No session carries a priority yet',
      'folders.unfiled': 'Unfiled',
      'folders.new': 'New subfolder',
      'folders.rename': 'Rename subfolder',
      'folders.moveUp': 'Move up',
      'folders.moveDown': 'Move down',
      'folders.delete': 'Delete subfolder',
      'folders.moveTo': 'Move to subfolder',
      'folders.none': 'Unfiled',
      'folders.newHere': 'New subfolder…',
      'folders.current': '(current)',
      'folders.nameLabel': 'Subfolder name',
      'folders.namePlaceholder': 'Enter a name',
      'folders.createTitle': 'New subfolder',
      'folders.renameTitle': 'Rename subfolder',
      'folders.createHint': 'Only groups sessions; no folder is created on disk.',
      'folders.deleteTitle': 'Delete subfolder',
      'folders.deleteBody': 'The {n} session(s) in {name} will move to Unfiled; the sessions themselves are not deleted.',
      'folders.deleteConfirm': 'Delete',
      'folders.mark': 'Contains sessions needing attention',
      'folders.readonly': 'Folder data comes from a newer version; read-only.',
      'folders.error.empty': 'Name cannot be empty',
      'folders.error.tooLong': 'Name is too long (max 40 characters)',
      'folders.error.invalid': 'Name contains invalid characters',
      'folders.error.duplicate': 'A subfolder with this name already exists',
      'folders.error.reserved': 'This name is reserved for a built-in view',
      'folders.error.max': 'A workspace can have at most 20 subfolders',
      'folders.error.failed': 'Subfolder action failed; try again',
    }

    // ---- end src/client/copy.js ----

    // ---- inlined from src/client/styles.js ----
    /*!
     * @pianner/dsh-session-manager — region stylesheet.
     * Inlined into `client/client.js` by `scripts/build-client.mjs`.
     * License: MIT.
     */

    const css = `
    /* Typography and metrics follow the shipped browsing rows (ui-workspace
     * Rows.module.css / WorkspaceBrowser.module.css) so the region reads as part
     * of the shell rather than as a plugin: 32px rows, a 16x20 leading cell, a
     * 14px/20px title, a 10px/16px trailing time and the same radius tokens. */
    .dsm-region{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;-webkit-app-region:no-drag}
    .dsm-head{display:flex;align-items:center;gap:2px;flex:none;padding:0 8px;height:36px}
    .dsm-head-label{flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);padding-inline-start:4px}
    .dsm-head-spacer{flex:1}
    .dsm-head-attention{display:inline-flex;align-items:center;gap:4px;flex:none;box-sizing:border-box;height:24px;padding:0 7px;border:0;border-radius:var(--dsw-radius-sm);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent);color:var(--dsw-alias-state-business-primary);font:inherit;font-size:11px;line-height:16px;font-weight:500;cursor:pointer}
    @media (hover:hover){.dsm-head-attention:hover{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 22%,transparent)}}
    .dsm-head-attention:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    .dsm-head-attention[data-pending='true']{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-state-warn-primary)}
    @media (hover:hover){.dsm-head-attention[data-pending='true']:hover{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 24%,transparent)}}
    .dsm-head-attention[data-active='true']{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-inverted)}
    .dsm-head-attention-count{font-variant-numeric:tabular-nums}
    .dsm-active-filters{display:flex;align-items:center;gap:4px;flex:none;box-sizing:border-box;padding:0 8px 6px;overflow-x:auto;scrollbar-width:none}
    .dsm-active-filters::-webkit-scrollbar{display:none}
    .dsm-chip{display:inline-flex;align-items:center;gap:4px;flex:none;box-sizing:border-box;height:22px;padding:0 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;corner-shape:round;background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:20px;white-space:nowrap;cursor:pointer}
    @media (hover:hover){.dsm-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
    .dsm-chip:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}
    .dsm-chip[data-active='true']{border-color:transparent;background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-inverted)}
    .dsm-chip-count{font-variant-numeric:tabular-nums;opacity:.85}
    .dsm-chip-clear{padding:0 6px;border-style:dashed;border-width:1px}
    .dsm-takeover{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:28px;flex:none;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
    @media (hover:hover){.dsm-takeover:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
    .dsm-takeover:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    .dsm-takeover-seat{display:flex;flex-direction:column;align-items:center;flex:none;width:100%;min-width:0;padding:0 4px;box-sizing:border-box}
    .dsm-takeover[data-wide='true']{width:100%;justify-content:flex-start;gap:6px;padding:0 8px;border-radius:var(--dsw-radius-md)}
    .dsm-takeover-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;text-align:left}
    .dsm-head-action{position:relative;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:26px;height:26px;flex:0 0 26px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
    @media (hover:hover){.dsm-head-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
    .dsm-head-action:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    .dsm-head-action[data-filtered='true']::after{content:'';position:absolute;top:4px;right:4px;width:5px;height:5px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-state-business-primary)}
    .dsm-body{flex:1;min-height:0;overflow-y:auto;padding:0 8px 8px}
    .dsm-queue-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;box-sizing:border-box;height:32px;padding:0 8px;margin-bottom:4px;border-bottom:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
    .dsm-queue-title{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
    .dsm-queue-back{height:24px;padding:0 8px;font-size:11px;line-height:18px}
    .dsm-list{display:flex;flex-direction:column;gap:var(--dsm-list-gap,2px)}
    .dsm-folder-body{display:flex;flex-direction:column;gap:var(--dsm-list-gap,2px)}
    .dsm-folder-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
    .dsm-folder-mark{flex:none;width:6px;height:6px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-state-business-primary)}
    /* Blue already means drag/drop and selection in this region; a folder that
       holds a session waiting on the operator uses the waiting colour. */
    .dsm-folder-mark[data-tone='pending']{background:var(--dsw-alias-state-warn-primary)}
    .dsm-folder-group{margin:1px 0 3px;position:relative}
    .dsm-folder-group[data-dsm-folder-side='before'] .dsm-folder-row{box-shadow:inset 0 2px 0 var(--dsw-alias-state-business-primary)}
    .dsm-folder-group[data-dsm-folder-side='after'] .dsm-folder-row{box-shadow:inset 0 -2px 0 var(--dsw-alias-state-business-primary)}
    .dsm-folder-group[data-dsm-drop='true'] .dsm-folder-row{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent);border-radius:var(--dsw-radius-sm);outline:1px dashed var(--dsw-alias-state-business-primary);outline-offset:-1px}
    .dsm-folder-row{display:flex;align-items:center;height:28px;padding:0 4px}
    .dsm-folder-header{display:flex;align-items:center;flex:1;min-width:0;height:28px;padding:0 8px;padding-inline-start:var(--dsm-indent-folder,44px);border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14px;line-height:20px;font-weight:400;text-align:left;cursor:pointer}
    @media (hover:hover){.dsm-folder-header:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
    .dsm-folder-header:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    .dsm-folder-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dsm-folder-row .dsm-folder-count{margin-inline-start:6px}
    .dsm-folder-action{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:20px;flex:0 0 24px;margin-right:4px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);opacity:0;cursor:pointer}
    .dsm-folder-row:hover .dsm-folder-action,.dsm-folder-row:focus-within .dsm-folder-action{opacity:1}
    @media (hover:hover){.dsm-folder-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
    .dsm-dialog-hint{margin:8px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
    .dsm-dialog-body{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
    .dsm-dialog-error{margin:8px 0 0;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
    /* The plugin page's appearance form. The Plugins page draws the bundle title,
     * icon and save frame; these rules lay out the appearance and takeover panels. */
    .dsm-config-shell{display:flex;flex-direction:column;gap:24px}
    .dsm-config-root{display:flex;flex-direction:column;gap:14px}
    .dsm-config-intro{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
    .dsm-config-panel{display:flex;flex-direction:column;gap:14px;padding:14px 16px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform)}
    .dsm-config-group{display:flex;flex-direction:column;gap:6px}
    .dsm-config-label{font-size:13px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}
    .dsm-config-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
    .dsm-config-takeover-row{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .dsm-config-takeover-text{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
    .dsm-config-reset{align-self:flex-start}
    .dsm-config-note{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
    .dsm-danger{color:var(--dsw-alias-state-error-primary)}
    .dsm-group{margin-bottom:4px;position:relative}
    .dsm-group[data-drop="before"]::before,.dsm-group[data-drop="after"]::after{content:"";position:absolute;z-index:6;left:2px;right:2px;height:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary)}
    .dsm-group[data-drop="before"]::before{top:-1px}
    .dsm-group[data-drop="after"]::after{bottom:-1px}
    .dsm-group[data-dragging="true"]{opacity:.45}
    /* A section header stays while its own block scrolls past: the sidebar fill is
     * opaque so rows travel underneath it instead of through it. */
    /* Fixed sections are headings, not rows: a 32px band on the raised surface, so
     * they never read as another workspace directory. */
    .dsm-heading-row,.dsm-project-header{position:sticky;top:0;z-index:1;display:flex;align-items:center;box-sizing:border-box;height:32px;background:var(--dsw-alias-bg-layer-2);border-bottom:0.5px solid var(--dsw-alias-border-l2)}
    .dsm-heading-header{display:flex;align-items:center;flex:1;min-width:0;height:32px;padding:0 8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;text-align:left;cursor:pointer}
    @media (hover:hover){.dsm-heading-header:hover{background:var(--dsw-alias-interactive-bg-hover)}}
    .dsm-heading-header:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    .dsm-heading-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-secondary)}
    .dsm-heading-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
    .dsm-section-row{position:sticky;top:0;z-index:2;display:flex;align-items:center;height:32px;background:var(--dsw-specific-sidebar-fill)}
    /* macOS: the sidebar is window vibrancy and the host makes its own fill
     * transparent there, so a themed opaque fill reads as a foreign slab. Mirror
     * the host's own treatment — a faint wash of the label ink sitting in the
     * glass — and blur the rows that travel underneath. */
    [data-platform='darwin'] .dsm-heading-row,[data-platform='darwin'] .dsm-project-header,[data-platform='darwin'] .dsm-section-row,[data-platform='darwin'] .dsm-queue-head{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
    .dsm-workspace-action{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:20px;flex:0 0 24px;margin-right:4px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);opacity:1;cursor:pointer}
    @media (hover:hover){.dsm-workspace-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
    /* The workspace menu is the discoverable route to renaming a workspace, so it
     * keeps a readable resting opacity instead of appearing only on hover. */
    .dsm-workspace-menu{opacity:.72}
    /* A workspace with no session yet: the header above owns the create seat, this
     * line is what tells the reader the block is empty rather than broken. */
    .dsm-empty-row{padding:2px 8px 8px 32px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
    /* Two seats per workspace row, both lit at rest: the menu and the create seat.
     * Every other workspace action lives in the menu, so no invisible seat can eat
     * the name width. */
    .dsm-workspace-start{margin-left:4px}
    .dsm-section-header{display:flex;align-items:center;flex:1;min-width:0;height:32px;touch-action:none;padding:0 8px;padding-inline-start:var(--dsm-indent-section,20px);border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
    @media (hover:hover){.dsm-section-header:hover{background:var(--dsw-alias-interactive-bg-hover)}}
    .dsm-section-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;margin:0 6px 0 4px}
    .dsm-section-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
    .dsm-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;color:var(--dsw-alias-label-tertiary)}
    /* The 16x20 leading cell the shipped rows use for a status dot or a folder. */
    .dsm-slot{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px;color:var(--dsw-alias-label-tertiary)}
    /* Priority ink is one accent hue in four weights — solid for the top rank, fading
     * tints below, grey for the lowest. Status keeps red/amber/green/neutral to
     * itself, so a chip can never be read as a state. */
    .dsm-priority{flex:none;margin-left:4px;padding:0 4px;border-radius:var(--dsw-radius-xs);font-size:10px;line-height:14px;font-weight:500;letter-spacing:.02em;color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,currentColor 22%,transparent)}
    .dsm-priority[data-level="p1"]{color:var(--dsw-alias-label-primary-inverted);background:var(--dsw-alias-state-business-primary)}
    .dsm-priority[data-level="p2"]{background:color-mix(in srgb,currentColor 45%,transparent)}
    .dsm-priority[data-level="p3"]{background:color-mix(in srgb,currentColor 22%,transparent)}
    .dsm-priority[data-level="p4"]{color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,currentColor 10%,transparent)}
    .dsm-head-action[data-active="true"]{color:var(--dsw-alias-state-business-primary)}
    .dsm-bulk{position:sticky;top:0;z-index:4;display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding:6px 8px;border-bottom:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
    .dsm-bulk-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
    .dsm-bulk-actions{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-left:auto}
    .dsm-bulk-action{box-sizing:border-box;height:22px;padding:0 6px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:20px;cursor:pointer}
    @media (hover:hover){.dsm-bulk-action:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
    .dsm-bulk-action:disabled{color:var(--dsw-alias-label-tertiary);cursor:default;opacity:.6}
    .dsm-bulk-sep{flex:none;width:0.5px;height:14px;margin:0 2px;background:var(--dsw-alias-border-l2)}
    .dsm-bulk-secondary{border-color:transparent;color:var(--dsw-alias-label-secondary)}
    @media (hover:hover){.dsm-bulk-secondary:hover:not(:disabled){color:var(--dsw-alias-label-primary)}}
    .dsm-bulk-action[data-level="p1"]{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary)}
    .dsm-bulk-action[data-level="p4"]{color:var(--dsw-alias-label-secondary)}
    .dsm-bulk-hint{flex:1 0 100%;font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary)}
    .dsm-select{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;margin-right:2px;cursor:pointer}
    .dsm-select-box{width:13px;height:13px;margin:0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}
    .dsm-row:has(.dsm-select-box:checked){background:var(--dsw-alias-interactive-bg-hover)}
    .dsm-pin{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px;margin-left:6px;color:var(--dsw-alias-label-caption)}
    .dsm-row[data-flat="true"]{padding-inline-start:var(--dsm-indent-flat,14px)}
    .dsm-row[data-stacked="true"]{height:auto;min-height:48px;padding-top:4px;padding-bottom:4px;contain-intrinsic-size:auto 48px}
    .dsm-stack{display:flex;flex-direction:column;justify-content:center;flex:1;min-width:0;margin:0 6px 0 4px}
    .dsm-stack-main{display:flex;align-items:center;gap:4px;min-width:0}
    .dsm-stack-main .dsm-title{flex:1;margin:0}
    .dsm-stack-sub{display:flex;align-items:center;gap:6px;min-width:0;margin-top:1px}
    .dsm-stack-sub .dsm-snippet{max-width:60%}
    .dsm-stack-sub .dsm-workspace{flex:none;max-width:40%}
    .dsm-folder-group .dsm-row{padding-inline-start:var(--dsm-indent-folder-row,48px)}
    .dsm-row{content-visibility:auto;contain-intrinsic-size:auto 32px;position:relative;display:flex;align-items:center;box-sizing:border-box;width:100%;height:32px;gap:0;padding:0 8px;padding-inline-start:var(--dsm-indent-row,32px);border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-primary);cursor:pointer;user-select:none;-webkit-user-drag:none;touch-action:none}
    @media (hover:hover){.dsm-row:hover{background:var(--dsw-alias-interactive-bg-hover)}}
    .dsm-row[data-current="true"]{background:var(--dsw-alias-interactive-bg-hover)}
    .dsm-row[data-archived="true"]{opacity:.6}
    /* In the archived-only view every row is archived: dimming them all reads as
       a disabled list rather than as a state marker. */
    .dsm-body[data-filter="only"] .dsm-row[data-archived="true"]{opacity:1}
    .dsm-row[data-dragging="true"]{opacity:.45}
    .dsm-row[data-drop="before"]{box-shadow:inset 0 2px 0 0 var(--dsw-alias-state-business-primary)}
    .dsm-row[data-drop="after"]{box-shadow:inset 0 -2px 0 0 var(--dsw-alias-state-business-primary)}
    .dsm-dot-slot{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:20px;position:relative}
    /* The painted dot is 10px inside a 16x20 cell; the overlay grows the hover /
       click target to the full row height without moving a single pixel of layout. */
    .dsm-dot-slot::after{content:'';position:absolute;inset:-6px -2px}
    /* Running must read as active at row scale. The shipped StateDot paints the
       ongoing spinner in label-tertiary, which collapses into the neutral idle step
       sitting in the same column; tint the shipped glyph with the accent this region
       already uses for selection and drop targets. */
    .dsm-dot-slot [data-state='ongoing']{color:var(--dsw-alias-state-business-primary);filter:drop-shadow(0 0 2px color-mix(in srgb,currentColor 60%,transparent))}
    .dsm-dot-slot svg[data-state='ongoing']{width:16px;height:16px}
    .dsm-dot-slot svg[data-state='ongoing'] circle{stroke-width:2.5}
    .dsm-dot-slot svg[data-state='ongoing'] circle:first-of-type{opacity:.4}
    .dsm-dot-slot svg[data-state='ongoing'] *{animation-duration:1.15s}
    .dsm-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;font-size:14px;line-height:20px;margin:0 6px 0 4px}
    .dsm-hit{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%,transparent);border-radius:var(--dsw-radius-xs);color:inherit;font-weight:500}
    .dsm-row[data-unread="true"] .dsm-title{font-weight:500}
    .dsm-workspace{flex:none;max-width:30%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
    .dsm-snippet{flex:0 1 auto;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
    .dsm-subs{flex:none;margin-left:4px;padding:0 5px;border:0;border-radius:var(--dsw-radius-xs);font:inherit;font-size:10px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,currentColor 12%,transparent);cursor:pointer}
    .dsm-subs[data-running="true"]{color:var(--dsw-alias-state-business-primary)}
    .dsm-subs:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
    .dsm-subs-list{display:flex;flex-direction:column;margin:0 0 2px 22px;padding-left:8px;border-left:0.5px solid var(--dsw-alias-border-l2)}
    .dsm-sub{display:flex;align-items:center;gap:6px;min-width:0;padding:2px 6px;border-radius:var(--dsw-radius-sm);font-size:12px;line-height:18px;cursor:pointer}
    @media (hover:hover){.dsm-sub:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent))}}
    .dsm-sub:focus-visible{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent));outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}
    .dsm-sub[data-current="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent)}
    .dsm-sub-dot{flex:none;width:6px;height:6px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-tertiary))}
    .dsm-sub[data-running="true"] .dsm-sub-dot{background:var(--dsw-alias-state-business-primary)}
    .dsm-sub-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dsm-sub-model{flex:none;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
    .dsm-sa-root{position:relative;display:inline-flex;align-items:center;gap:10px;min-width:0}
    .dsm-sa-root-switcher{margin-left:6px}
    .dsm-sa-trigger,.dsm-sa-switcher{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:3px 2px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
    @media (hover:hover){.dsm-sa-trigger:hover,.dsm-sa-switcher:hover{color:var(--dsw-alias-label-primary)}}
    .dsm-sa-trigger:focus-visible,.dsm-sa-switcher:focus-visible{color:var(--dsw-alias-label-primary);outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
    .dsm-sa-trigger-icon{position:relative;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px}
    .dsm-sa-trigger-icon>svg:first-child{display:none}
    .dsm-sa-trigger-icon[data-running="false"]>svg:first-child{display:block}
    .dsm-sa-switcher{min-width:0;max-width:244px;font-size:14px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}
    .dsm-sa-switcher[data-ancestor="true"]{font-weight:400;color:var(--dsw-alias-label-tertiary)}
    .dsm-sa-switcher-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dsm-sa-panel{position:fixed;z-index:100;box-sizing:border-box;display:flex;flex-direction:column;padding:6px;overflow:hidden;border:0;border-radius:var(--dsw-radius-lg);box-shadow:var(--dsw-elevation-prominent);outline:none}
    .dsm-sa-body{display:flex;flex-direction:column;min-height:0;overflow:auto}
    .dsm-sa-node{position:relative;min-width:0}
    .dsm-sa-row{position:relative;display:flex;align-items:flex-start;gap:4px;width:100%;box-sizing:border-box;padding:0 2px;border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-primary);font-size:12px;line-height:17px;cursor:pointer;outline:none}
    .dsm-sa-row[aria-disabled="true"]{cursor:default}
    .dsm-sa-click{display:flex;flex:1;align-items:flex-start;gap:7px;min-width:0;padding:4px 6px;border-radius:var(--dsw-radius-md)}
    @media (hover:hover){.dsm-sa-row:hover>.dsm-sa-click{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent))}}
    .dsm-sa-row:focus-visible>.dsm-sa-click{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent))}
    .dsm-sa-dot{display:inline-flex;flex:none;align-items:center;justify-content:center;width:14px;height:17px}
    .dsm-sa-disclosure,.dsm-sa-disclosure-space{flex:none;width:14px;height:27px}
    .dsm-sa-disclosure{display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
    .dsm-sa-disclosure svg{transition:transform 120ms ease}
    .dsm-sa-disclosure[data-open="true"] svg{transform:rotate(90deg)}
    .dsm-sa-content{display:flex;flex:1;flex-direction:column;gap:1px;min-width:0}
    .dsm-sa-label{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
    .dsm-sa-label[data-current="true"]{font-weight:500}
    .dsm-sa-meta{display:flex;align-items:center;gap:5px;min-width:0;color:var(--dsw-alias-label-tertiary)}
    .dsm-sa-name{flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dsm-sa-sep{flex:none}
    .dsm-sa-model-name{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:11px;font-variant-numeric:tabular-nums}
    .dsm-sa-model-name[data-unknown="true"]{color:var(--dsw-alias-label-tertiary)}
    .dsm-sa-title{display:flex;align-items:center;gap:6px;min-width:0}
    .dsm-sa-copies{display:none;flex:none;gap:2px}
    .dsm-sa-row:hover .dsm-sa-copies,.dsm-sa-row:focus-within .dsm-sa-copies{display:inline-flex}
    .dsm-sa-metrics{display:grid;grid-template-rows:17px 15px;flex:none;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:15px;font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
    .dsm-sa-metrics>span:first-child{line-height:17px}
    .dsm-sa-side{box-sizing:border-box;flex:none;width:28px;height:28px;margin:-1px -4px 0 0}
    .dsm-sa-side[data-current="true"]{display:grid;place-items:center;color:var(--dsw-alias-label-primary)}
    .dsm-sa-aside{display:inline-flex;align-items:center;justify-content:center;padding:6px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
    @media (hover:hover){.dsm-sa-aside:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 10%,transparent));color:var(--dsw-alias-label-primary)}}
    .dsm-sa-aside:focus-visible{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 10%,transparent));color:var(--dsw-alias-label-primary);outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}
    .dsm-sa-children{position:relative;margin-left:16px;padding-left:3px;border-left:0.5px solid var(--dsw-alias-border-l3,var(--dsw-alias-border-l2))}
    .dsm-sa-notice{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
    .dsm-sa-notice[data-error="true"]{color:var(--dsw-alias-state-error-primary)}
    .dsm-sa-retry{padding:3px 5px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:inherit;font:inherit;cursor:pointer}
    @container (max-width:460px){.dsm-sa-count{display:none}.dsm-sa-trigger{width:28px;height:28px;padding:0;justify-content:center}.dsm-sa-trigger-icon>svg:first-child{display:block}.dsm-sa-trigger-icon>:not(:first-child){position:absolute;right:-3px;top:-3px;transform:scale(.6)}.dsm-model-badge-name,.dsm-ws-badge-name{display:none}}
    .dsm-ws-badge{display:inline-flex;align-items:center;gap:4px;max-width:200px;min-width:0;padding:0 2px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;cursor:default}
    .dsm-ws-badge-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dsm-model-badge{display:inline-flex;align-items:center;gap:5px;max-width:260px;min-width:0;padding:0 2px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
    .dsm-model-badge-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dsm-effort{padding:0 5px;border-radius:var(--dsw-radius-xs);font-size:11px;line-height:16px;color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,currentColor 16%,transparent);flex:none;white-space:nowrap}
    .dsm-effort[data-default="true"]{color:var(--dsw-alias-label-tertiary)}
    .dsm-copy{flex:none;padding:0 4px;border:0;border-radius:var(--dsw-radius-xs);font:inherit;font-size:10px;line-height:16px;color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer}
    .dsm-sub .dsm-copy{visibility:hidden}
    .dsm-sub:hover .dsm-copy,.dsm-sub:focus-within .dsm-copy{visibility:visible}
    @media (hover:hover){.dsm-copy:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,currentColor 12%,transparent)}}
    .dsm-copy:focus-visible{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,currentColor 12%,transparent);outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}
    .dsm-copy[data-state="done"]{color:var(--dsw-alias-state-business-primary)}
    .dsm-copy[data-state="failed"]{color:var(--dsw-alias-state-error-primary)}
    .dsm-time{flex:none;margin-left:6px;text-align:right;white-space:nowrap;font-size:10px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}
    .dsm-row[data-current="true"] .dsm-time,.dsm-row:hover .dsm-time{color:color-mix(in srgb,var(--dsw-alias-label-primary) 85%,transparent)}
    .dsm-action{display:none;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:20px;flex:0 0 24px;margin-left:4px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);opacity:0;cursor:pointer;font:inherit;font-size:13px}
    /* Hover hands the trailing cell to the actions, exactly like the shipped rows:
     * the time and the pin marker step aside instead of competing with them. The
     * exception is a slot carrying a state label (waiting for approval / plan review
     * / an answer): that text is the only place a waiting row spells the state out,
     * so it stays put while the pointer is in the row. */
    .dsm-row:hover .dsm-time:not([data-status-label="true"]),.dsm-row:focus-within .dsm-time:not([data-status-label="true"]),
    .dsm-row:hover .dsm-pin,.dsm-row:focus-within .dsm-pin{display:none}
    .dsm-row:hover .dsm-action,.dsm-row:focus-within .dsm-action,.dsm-action[aria-expanded="true"]{display:inline-flex;opacity:1}
    .dsm-row:focus-visible,.dsm-action:focus-visible,.dsm-section-header:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    .dsm-overflow{display:block;width:100%;height:28px;padding:0 12px;padding-inline-start:var(--dsm-indent-overflow,52px);border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer}
    @media (hover:hover){.dsm-overflow:hover{background:transparent;color:var(--dsw-alias-label-secondary)}}
    .dsm-empty{display:flex;flex-direction:column;gap:8px;padding:16px 12px;text-align:center;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
    .dsm-empty-action{align-self:center;color:var(--dsw-alias-link)}
    .dsm-archive-row{display:flex;align-items:center;gap:8px;box-sizing:border-box;height:32px;padding:0 8px 0 28px;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary)}
    @media (hover:hover){.dsm-archive-row:hover{background:var(--dsw-alias-interactive-bg-hover)}}
    .dsm-archive-row[data-orphan='true'] .dsm-archive-label{color:var(--dsw-alias-label-tertiary);font-style:italic}
    .dsm-archive-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
    .dsm-archive-count{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary)}
    .dsm-archive-restore{flex:none;height:24px;padding:0 8px;font-size:11px;line-height:18px}
    .dsm-archive-hint{margin-top:4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-quaternary)}
    .dsm-palette{display:flex;flex-direction:column;gap:6px}
    .dsm-palette-input{width:100%}
    .dsm-palette-list{display:flex;flex-direction:column;gap:2px;max-height:360px;overflow:auto;overscroll-behavior:contain}
    .dsm-palette-item{display:flex;align-items:center;gap:8px;flex:none;box-sizing:border-box;min-height:30px;padding:0 8px;border:0;border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;line-height:18px;text-align:left;cursor:pointer}
    .dsm-palette-item[data-active='true']{background:var(--dsw-alias-interactive-bg-hover);box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary)}
    .dsm-palette-section{flex:none;margin:6px 0 2px;padding:0 8px;font-size:10px;line-height:14px;letter-spacing:.04em;color:var(--dsw-alias-label-quaternary)}
    .dsm-palette-label{flex:1;min-width:6ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dsm-palette-hint{flex:none;max-width:46%;margin-left:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
    .dsm-palette-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-quaternary)}
    .dsm-confirm-body{margin:0 0 10px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
    .dsm-rename-form{display:grid;gap:12px}
    .dsm-dialog-field{display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary)}
    .dsm-dialog-detail{margin-top:4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);word-break:break-word}
    .dsm-rename-input{width:100%}
    .dsm-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
    `

    // ---- end src/client/styles.js ----

    /*!
     * @pianner/dsh-session-manager — client body.
     *
     * This file is the authored half of the client bundle. It is not loaded by the
     * browser directly: `scripts/build-client.mjs` inlines `src/client/core.js`
     * (the pure derivation layer) above it and wraps the whole thing in the
     * `window.__ModuleLoader__.load({ id, factory })` shell that produces
     * `client/client.js`.
     *
     * Rules this file follows on purpose (DSH client-component contract):
     * - the slot registrant is a module-scope, stable function component;
     * - live values arrive through the registration's `inject` face, never through
     *   a Cordis context handed to a component;
     * - the component subscribes through the renderer-bound `use*` hooks only;
     * - user-visible copy comes from the plugin's locale namespace;
     * - every action is a Host service call, so nothing here is a second source of
     *   truth for session, workspace, pin, archive or order state.
     * Sections, in file order:
     *   1. constants and small helpers (gesture, stores, formatting)
     *   2. copy (zh / en) — every user-visible string lives here
     *   3. styles — one stylesheet, read by the region's style effect
     *   4. view components — row, section, folder, dialogs
     *   5. the region — state, derivations, and the rendered tree
     *   6. the host half — registration, stores, and host-service actions
     * License: MIT.
     */

    const React = require('react')
    const primitives = require('@deepseek-ai/dsh-client-ui-primitives')

    const {
      // `Toast` is the shell's own transient banner: it portals to the body, so the
      // one-time hint after yielding is not clipped by the sidebar foot.
      Button, Input, Menu, MenuSurface, Modal, Pill, SegmentedControl, SettingsForm, StateDot, Switch, Tag, Toast,
      writeClipboard: writeClipboardPrimitive,
      // The shipped icon set: text glyphs read as a different weight and baseline
      // than every other affordance in the shell, which is what makes a region
      // look foreign.
      IconSearchOutlineRegular, IconSlidersTwoOutlineRegular, IconProjectAddOutlineRegular,
      IconFolderCloseRegular, IconFolderOpenRegular, IconChevronDownOutlineRegular,
      IconChevronRightOutlineRegular, IconPlusOutlineRegular, IconPinFillRegular, IconCloseFillRegular,
      IconEllipsisOutlineRegular, IconChevronsUpDownOutlineRegular, IconClockOutlineRegular,
      IconArchiveOffOutlineRegular, IconArchiveCheckOutlineRegular, IconQueueOutlineRegular,
      IconCheckOutlineRegular,
      // The takeover footer toggles between pause and play: both are rendered, so an
      // omission here is a runtime ReferenceError in the footer action entry.
      IconPauseOutlineRegular, IconPlayOutlineRegular,
    } = primitives
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    /** Locale namespace registered by this plugin. */
    const NS = 'dsh-session-manager'

    /**
     * Shadowing rank of this registration.
     *
     * The shipped browser registers at the default 0 and the slot renders the
     * lowest live rank; this entry deliberately shadows it. `-1` is already taken
     * by another published occupant of the same cell, and two registrations at the
     * same rank on a single cell throw, so this plugin sits one step lower.
     */
    const SLOT_PRIORITY = -2

    /**
     * The pinned block's reorder scope. The block spans workspaces, so it is not an
     * account; its order comes from the registry's pin set, which is written by
     * pin/unpin rather than by a move.
     */
    const PINNED_KEY = '__pinned__'
    /**
     * Priority levels, encoded as rank rather than hue.
     *
     * The theme's only hues are the four state colours (red/amber/green/business
     * blue) plus neutrals, so a colour-coded priority would always be read as a
     * session state — and the drag insertion line already owns the business blue.
     * Rank is therefore carried by a digit pill in the one non-state accent, which
     * is also the only form that stays readable without colour.
     */
    const PRIORITY = Object.freeze(['p1', 'p2', 'p3', 'p4'])
    /** The pill's ink: a raw palette step, because no alias exists for labels. */
    /** Labels stored by the first cut, before rank replaced hue. */
    const PRIORITY_LEGACY = Object.freeze({ red: 'p1', amber: 'p2', green: 'p3', blue: 'p4' })

    /**
     * Normalize a stored priority label.
     * @param {string|undefined} value - stored value.
     * @returns {string|undefined} a level id, or `undefined` for "no label".
     */
    /* ------------------------------------------------------------------ *
     * Constants and small helpers.
     * ------------------------------------------------------------------ */

    function priorityLevel(value) {
      if (value === undefined || value === null) return undefined
      const id = PRIORITY_LEGACY[value] ?? value
      return PRIORITY.includes(id) ? id : undefined
    }

    /**
     * A tiny observable with the store contract (`getSnapshot`/`subscribe`/`set`).
     * @param {object} initial - starting snapshot.
     * @returns {object} the observable.
     */
    function observable(initial) {
      let snapshot = initial
      const listeners = new Set()
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set(next) {
          snapshot = next
          for (const listener of listeners) listener()
        },
      }
    }

    /**
     * The priority labels, persisted through the store seat when it is composed.
     *
     * `dsh-client-store` owns the persistence contract (a JSON value under its own
     * storage key), so the plugin neither invents one nor touches browser storage
     * itself. A host without that
     * package still gets working labels for the session, they just do not survive a
     * restart — the region reads the same observable either way.
     *
     * @param {Function} require - the module loader's resolve function.
     * @returns {object} an observable of `{ [sessionId]: priorityId }`.
     */
    function priorityStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore({}, { persist: { name: 'dsh-session-manager.priority' } })
      } catch {
        return observable({})
      }
    }

    /** Namespaced key for the plugin-owned virtual folder data. */
    const FOLDER_KEY = 'dsh-plugin:dsh-session-manager:folders'
    /** Names owned by the built-in views, rejected in both UI languages. */
    const FOLDER_RESERVED_NAMES = Object.freeze(['全部', '未分类', 'All', 'Unfiled'])

    /**
     * The virtual folder data, persisted through the store seat when it is composed.
     *
     * The value is the versioned schema from `core.js` (`FOLDER_INIT` when empty),
     * so `readFolderState` can classify it before any render or write. A host
     * without `dsh-client-store` gets an in-memory store: the UI works for this
     * mount and the default fallback is the same empty state.
     *
     * @param {Function} require - the module loader's resolve function.
     * @returns {object} the versioned folder store.
     */
    function folderStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore(FOLDER_INIT, { persist: { name: FOLDER_KEY } })
      } catch {
        return observable(FOLDER_INIT)
      }
    }

    /**
     * Whether this window renders the region at all.
     *
     * Persisted through the same store seat as the other plugin-owned state, so the
     * bundle never names a Web Storage API itself. Yielding disposes the slot
     * registration — a null-rendering occupant would still shadow the shipped
     * browser, so disposal is the only real revert.
     */
    const TAKEOVER_KEY = 'dsh-plugin:dsh-session-manager:takeover'

    /**
     * @param {Function} require - the module loader's resolve function.
     * @returns {object} the takeover store (`{ mode: 'on' | 'off' }`).
     */
    function takeoverStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore({ mode: 'on' }, { persist: { name: TAKEOVER_KEY } })
      } catch {
        return observable({ mode: 'on' })
      }
    }

    /** Namespaced key for the one-time "where the switch went" marker. */
    const RESUME_HINT_KEY = 'dsh-plugin:dsh-session-manager:resume-hint'

    /**
     * The one-time resume hint marker.
     *
     * Persisted next to the takeover choice so a second yield never repeats the
     * banner. A store that cannot persist degrades to "not shown yet", which only
     * repeats a hint.
     * @param {Function} require - the module loader's resolve function.
     * @returns {object} the hint store (`{ shown: boolean }`).
     */
    function resumeHintStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore({ shown: false }, { persist: { name: RESUME_HINT_KEY } })
      } catch {
        return observable({ shown: false })
      }
    }

    /**
     * Whether the resume hint was already shown in this profile.
     * @param {unknown} raw - the stored value.
     * @returns {boolean} true once the banner has been shown.
     */
    function readResumeHint(raw) {
      return raw?.shown === true
    }

    /** Namespaced key for the plugin-owned archived-workspace set. */
    const ARCHIVED_WORKSPACES_KEY = 'dsh-plugin:dsh-session-manager:archived-workspaces'

    /**
     * The archived-workspace set, persisted through the store seat.
     *
     * The host exposes no workspace-level archive flag, so this is plugin-only
     * durable user data: the versioned state in `core.js` names host workspace IDs
     * and only ever removes groups from this plugin's own projection. Host records,
     * membership and session archive flags are never written. A host without
     * `dsh-client-store` still renders; the set is then empty after a restart.
     *
     * @param {Function} require - the module loader's resolve function.
     * @returns {object} the archived-workspace store.
     */
    function archivedWorkspacesStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore(ARCHIVED_WORKSPACES_INIT, { persist: { name: ARCHIVED_WORKSPACES_KEY } })
      } catch {
        return observable(ARCHIVED_WORKSPACES_INIT)
      }
    }

    /** Namespaced key for persisted sidebar UI state (collapse, paging, view prefs). */
    const UI_STATE_KEY = 'dsh-plugin:dsh-session-manager:ui-state'

    /**
     * Persisted sidebar UI state store, degrading to an in-memory store when
     * `dsh-client-store` is unavailable.
     * @param {Function} require - the module loader's resolve function.
     * @returns {object} the versioned UI-state store.
     */
    function uiStateStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore(UI_STATE_INIT, { persist: { name: UI_STATE_KEY } })
      } catch {
        return observable(UI_STATE_INIT)
      }
    }

    const NOOP_SCROLLER = Object.freeze({ bindScrollerRef: () => {} })
    function useNoopSectionScroller() { return NOOP_SCROLLER }
    const NOOP_CONTEXT_MENU = Object.freeze({ getTriggerProps: (_target, handlers = {}) => handlers })
    function useNoopContextMenu() { return NOOP_CONTEXT_MENU }
    const FALLBACK_UI_STATE_STORE = Object.freeze({
      getSnapshot: () => UI_STATE_INIT,
      subscribe: () => () => {},
    })

    /** Plugin row id whose Host Config the settings form edits. */
    const CONFIG_ID = 'dsh-session-manager'
    /** Package name that keys this bundle's page on the Plugins page. */
    const BUNDLE_ID = '@pianner/dsh-session-manager'
    /**
     * One stable snapshot for a Host that serves no settings service. A fresh
     * object per `getSnapshot()` call makes React's external-store contract spin,
     * so the fallback is frozen once.
     */
    const DEFAULT_APPEARANCE_SNAPSHOT = Object.freeze({ value: APPEARANCE_DEFAULT })

    /**
     * Generate a stable folder id. The `f-` prefix keeps folder ids distinct from
     * the row-menu action ids (`folder:new`, `folder:none`).
     * @returns {string} a new folder id.
     */
    function newFolderId() {
      try {
        if (typeof globalThis.crypto?.randomUUID === 'function') return `f-${globalThis.crypto.randomUUID()}`
      } catch { /* fall through to the timestamp form */ }
      return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    }
    /** Pointer travel before a press becomes a drag rather than a click. */
    const DRAG_THRESHOLD_PX = 4
    /**
     * The active pointer gesture, shared by every row and workspace header because
     * exactly one gesture can be live at a time and it crosses elements.
     *
     * The shipped rows and project rows use native HTML5 drag-and-drop. Two things
     * make that unusable here. A native drag source is inherited by descendants:
     * `draggable` on the workspace container made *session* rows start a native drag,
     * and `-webkit-user-drag: element` overrode `draggable="false"`, so Chromium
     * fired `dragstart` and then `pointercancel` — killing whatever gesture was in
     * progress. And a native drag is invisible to the test lanes. A pointer gesture
     * is plain DOM input: it behaves identically in the harness and in the app, one
     * gesture owns the interaction, and a gesture that ends in a gap still commits
     * from the last marked target.
     */
    // The sidebar is one scroller reused by four views. Remembering its offset per
    // view keeps a switch (or a takeover round-trip) from throwing the reader back
    // to the top of a long list.
    const scrollMemory = new Map()

    let gestureForwarding = false

    const pointerGesture = {
      kind: null, id: null, accountId: null, order: null, scope: null,
      startX: 0, startY: 0, pointerId: null, active: false, moved: false,
      targetId: null, half: null, targetScope: null, folderId: null,
    }

    /**
     * Pending marker publication, coalesced to one per animation frame.
     *
     * `pointermove` fires far faster than the display refreshes, and a published
     * marker re-renders the list, so handling each event individually repeats the
     * same work several times per frame for a result only the last one can show. A
     * page without animation frames (a hidden tab) publishes immediately.
     */
    let markFrame = null
    let markPending = null

    /**
     * Publish a marker on the next frame.
     * @param {Function} onMark - the row's marker callback.
     * @param {object|null} mark - `{id, half}`, or `null` to clear.
     * @returns {void}
     */
    function scheduleMark(onMark, mark) {
      markPending = { onMark, mark }
      if (markFrame !== null) return
      if (typeof requestAnimationFrame !== 'function') { flushMark(); return }
      markFrame = requestAnimationFrame(flushMark)
    }

    /** Publish whatever marker is pending, if any. */
    function flushMark() {
      markFrame = null
      const pending = markPending
      markPending = null
      if (pending !== null) pending.onMark(pending.mark)
    }

    /**
     * Keep the list scrolling while the pointer rests in an edge zone.
     *
     * Scrolling from `pointermove` writes `scrollTop` once per event, and every
     * write is a forced layout of the whole list; one frame loop instead scrolls at
     * the display's own rate and stops the moment the pointer leaves the zone.
     *
     * @param {object} event - the pointer event.
     * @returns {void}
     */
    function trackEdgeScroll(event) {
      const host = event.currentTarget?.closest?.('.dsm-body')
      if (!host) return
      const box = host.getBoundingClientRect()
      const EDGE = 24
      pointerGesture.scrollHost = host
      pointerGesture.edge = event.clientY < box.top + EDGE ? -1
        : event.clientY > box.bottom - EDGE ? 1 : 0
      if (pointerGesture.edge === 0 || scrollFrame !== null) return
      if (typeof requestAnimationFrame !== 'function') return
      scrollFrame = requestAnimationFrame(scrollStep)
    }

    /** One frame of edge scrolling. */
    function scrollStep() {
      scrollFrame = null
      const host = pointerGesture.scrollHost
      if (!host || pointerGesture.edge === 0 || pointerGesture.active !== true) return
      host.scrollTop += pointerGesture.edge * 8
      scrollFrame = requestAnimationFrame(scrollStep)
    }

    let scrollFrame = null

    /** Start a gesture on the element the pointer went down on. */
    function gestureDown(kind, id, event, extra) {
      if (event.button !== 0 && event.pointerType === 'mouse') return
      pointerGesture.kind = kind
      pointerGesture.id = id
      pointerGesture.accountId = extra?.accountId ?? null
      pointerGesture.order = extra?.order ?? null
      pointerGesture.scope = extra?.scope ?? null
      pointerGesture.startX = event.clientX
      pointerGesture.startY = event.clientY
      pointerGesture.pointerId = event.pointerId
      pointerGesture.active = false
      pointerGesture.moved = false
      pointerGesture.targetId = null
      pointerGesture.half = null
      pointerGesture.targetScope = null
      pointerGesture.folderId = null
      pointerGesture.published = false
      pointerGesture.edge = 0
      pointerGesture.element = event.currentTarget ?? null
      // Capture keeps the gesture alive while the pointer crosses other elements.
      // A host that refuses or silently loses capture would otherwise deliver the
      // moves to whatever sits under the pointer and the gesture would die without
      // a trace, so the same stream is forwarded to the row element.
      try { event.currentTarget?.setPointerCapture?.(event.pointerId) } catch { /* forwarding covers it */ }
      bindGestureForwarding()
      // A press inside a workspace row must not also start the workspace gesture.
      event.stopPropagation?.()
    }

    /**
     * Forward pointer events to the gesture element when capture did not deliver
     * them (a refused `setPointerCapture`, or a host that drops capture mid-drag).
     * A delivered event targets the element itself, so it is never forwarded twice.
     */
    function bindGestureForwarding() {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
      if (gestureForwarding) return
      gestureForwarding = true
      document.addEventListener('pointermove', forwardGesture, true)
      document.addEventListener('pointerup', forwardGesture, true)
      document.addEventListener('pointercancel', forwardGesture, true)
    }

    /** Stop forwarding once the gesture is over. */
    function unbindGestureForwarding() {
      if (!gestureForwarding) return
      gestureForwarding = false
      document.removeEventListener('pointermove', forwardGesture, true)
      document.removeEventListener('pointerup', forwardGesture, true)
      document.removeEventListener('pointercancel', forwardGesture, true)
    }

    /**
     * Re-dispatch one pointer event on the gesture's own element.
     * @param {object} event - the event seen on the document.
     */
    function forwardGesture(event) {
      if (pointerGesture.kind === null) { unbindGestureForwarding(); return }
      if (event.button !== undefined && event.type === 'pointerup' && event.button !== 0) return
      const element = pointerGesture.element
      if (!element || element === event.target || element.contains?.(event.target)) return
      const clone = new PointerEvent(event.type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        isPrimary: event.isPrimary,
        button: event.type === 'pointerup' ? 0 : event.button,
        buttons: event.type === 'pointerup' ? 0 : event.buttons,
        clientX: event.clientX,
        clientY: event.clientY,
      })
      element.dispatchEvent(clone)
    }

    /**
     * Advance a gesture: publish the marked target and return whether it is active.
     *
     * @param {string} kind - gesture family owning the pointer.
     * @param {object} event - the pointer event.
     * @param {string} attribute - data attribute naming a candidate element.
     * @param {Function} onMark - called with `{id, half}` (or `null`) on change.
     * @returns {boolean} whether this gesture is active.
     */
    function gestureMove(kind, event, attribute, onMark) {
      if (pointerGesture.kind !== kind || pointerGesture.pointerId !== event.pointerId) return false
      if (!pointerGesture.active) {
        const dx = Math.abs(event.clientX - pointerGesture.startX)
        const dy = Math.abs(event.clientY - pointerGesture.startY)
        if (dx < DRAG_THRESHOLD_PX && dy < DRAG_THRESHOLD_PX) return false
        pointerGesture.active = true
      }
      // Dragging to the list's edge scrolls it, so a long sidebar stays reachable.
      trackEdgeScroll(event)
      const hit = elementUnder(event, attribute)
      const targetId = hit?.getAttribute?.(attribute)
      if (targetId === undefined || targetId === null || targetId === pointerGesture.id) {
        if (pointerGesture.targetId === null) return true
        pointerGesture.targetId = null
        pointerGesture.half = null
        pointerGesture.targetScope = null
        scheduleMark(onMark, null)
        return true
      }
      const rect = hit.getBoundingClientRect()
      const half = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
      const targetScope = hit?.getAttribute?.('data-dsm-scope') ?? null
      if (pointerGesture.targetId !== targetId || pointerGesture.half !== half
        || pointerGesture.targetScope !== targetScope) {
        pointerGesture.targetId = targetId
        pointerGesture.half = half
        pointerGesture.targetScope = targetScope
        scheduleMark(onMark, { id: targetId, half, scope: targetScope })
      }
      return true
    }

    /**
     * Finish a gesture. `commit` runs only when the press actually travelled, and
     * the click that follows is swallowed so a reorder never also opens a session.
     *
     * @param {string} kind - gesture family owning the pointer.
     * @param {Function} commit - called with the recorded target, if any.
     * @returns {void}
     */
    function gestureUp(kind, commit) {
      if (pointerGesture.kind !== kind) return
      const wasActive = pointerGesture.active
      // The commit is read from the gesture itself, never from React state: the
      // state exists to paint the marker, so a flick that starts and ends inside one
      // frame would otherwise commit nothing. A target that declares a different
      // folder scope is not a legal drop even if the marker was painted before the
      // scope check ran.
      const inScope = pointerGesture.targetScope === null || pointerGesture.targetScope === pointerGesture.scope
      const move = !wasActive || pointerGesture.targetId === null || !inScope ? null : {
        accountId: pointerGesture.accountId,
        order: pointerGesture.order,
        id: pointerGesture.id,
        target: { id: pointerGesture.targetId, half: pointerGesture.half, scope: pointerGesture.targetScope },
      }
      pointerGesture.kind = null
      pointerGesture.active = false
      pointerGesture.moved = wasActive
      pointerGesture.edge = 0
      pointerGesture.element = null
      unbindGestureForwarding()
      if (!wasActive) return
      flushMark()
      commit(move)
    }

    /**
     * The element carrying `attribute` under a pointer position.
     *
     * @param {object} event - the pointer event.
     * @param {string} attribute - the data attribute to look for.
     * @returns {object|null} the element, or `null`.
     */
    function elementUnder(event, attribute) {
      if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
        const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest?.(`[${attribute}]`)
        if (hit) return hit
      }
      const target = event.target
      if (target?.getAttribute?.(attribute) !== undefined && target?.getAttribute?.(attribute) !== null) return target
      return target?.closest?.(`[${attribute}]`) ?? null
    }



    /** Attribute marker every owned style element carries, so cleanup can find it. */
    const STYLE_MARKER = 'data-dsh-session-manager'

    /**
     * One minute clock shared by every time cell.
     *
     * The region used to hold `now` in state, so one minute tick re-rendered the
     * whole tree; subscribing per cell keeps the tick local to the labels that show
     * it. The interval exists only while some cell is mounted.
     */
    const clock = (() => {
      let now = Date.now()
      let timer = null
      const listeners = new Set()
      const tick = () => { now = Date.now(); for (const listener of listeners) listener() }
      return {
        getSnapshot: () => now,
        subscribe(listener) {
          listeners.add(listener)
          if (timer === null) timer = window.setInterval(tick, 60_000)
          return () => {
            listeners.delete(listener)
            if (listeners.size === 0 && timer !== null) { window.clearInterval(timer); timer = null }
          }
        },
      }
    })()

    /**
     * One row's status presentation: a single dot, with the full composition as its
     * hover title and its screen-reader text.
     *
     * The row used to paint a dot per activity family; four circles beside a title
     * read as noise long before they answered anything. One dot answers "is this row
     * doing something, waiting on me, or finished unread"; the sentence says who and
     * how much.
     *
     * @param {object} props - `{ status, t }` where status is a `statusOf` record.
     * @returns {object} the row's leading cell.
     */
    /* ------------------------------------------------------------------ *
     * View components.
     * ------------------------------------------------------------------ */

    function StatusCell({ status, t }) {
      const plan = dotPlan(status)
      const label = []
      if (status.pending === 'approval') label.push(t('status.approval'))
      if (status.pending === 'plan-review') label.push(t('status.planReview'))
      if (status.pending === 'question') label.push(t('status.question'))
      // The breakdown, in a fixed order: who is running, then which work they own.
      if (status.activity.self) label.push(t('status.running'))
      if (status.activity.subagents.running > 0) label.push(t('status.subagents', { n: status.activity.subagents.running }))
      if (status.activity.jobs.own > 0) label.push(t('status.jobs', { n: status.activity.jobs.own }))
      if (status.activity.jobs.subtree > 0) label.push(t('status.subagentJobs', { n: status.activity.jobs.subtree }))
      if (label.length === 0) label.push(status.unread ? t('status.unread') : t('status.idle'))
      // One description for both audiences: the screen reader reads it from the
      // hidden text, and a sighted user gets it on hover.
      const description = label.join('，')
      // Resting rows paint no glyph at all. The shipped neutral idle dot read as
      // "status unknown" beside a live spinner, and at 32px row height the two greys
      // were the same shape; a quiet row is better said by the empty cell than by a
      // dot that means nothing is happening. The 16x20 cell stays so every title keeps
      // the same left edge, and the state still reaches screen readers through the
      // hidden text and hover title.
      const resting = plan.primary === 'idle'
      return h('span', {
        className: 'dsm-dot-slot',
        title: description,
        'data-dot': resting ? 'none' : plan.primary,
      },
        resting ? null : h(StateDot, { state: plan.primary, size: plan.primary === 'ongoing' ? 16 : undefined }),
        h('span', { className: 'dsm-visually-hidden' }, description),
      )
    }

    /**
     * The trailing label: the pending kind when one is waiting, otherwise the
     * session's relative time. Replacing the time (rather than adding a badge) keeps
     * the column width stable, which is what the shipped rows do too.
     * @param {object} props - `{ status, updatedAt, now, t }`.
     * @returns {object} the time cell.
     */
    function TimeCell({ status, updatedAt, t }) {
      const now = useSyncExternalStore(clock.subscribe, clock.getSnapshot)
      let text = formatRelative(relativeTime(Number(updatedAt) || 0, now), {
        now: t('time.now'), minutes: t('time.minutes'), hours: t('time.hours'),
        days: t('time.days'), months: t('time.months'), years: t('time.years'),
      })
      if (status.pending === 'approval') text = t('status.approval')
      else if (status.pending === 'plan-review') text = t('status.planReview')
      else if (status.pending === 'question') text = t('status.question')
      // "Waiting for approval" is the one trailing label that is a state, not a
      // timestamp: hovering used to hide it exactly when the user moved in to read
      // the row, so the state was legible only from a distance.
      return h('span', {
        className: 'dsm-time',
        title: text,
        'data-status-label': status.pending === undefined ? undefined : 'true',
      }, text)
    }

    /**
     * The row's hover text: the full title, where the session lives, and its
     * directory. Titles truncate in a 32px row, so the tooltip is often the only
     * place the whole label is readable.
     * @param {string} title - the row title.
     * @param {string|undefined} workspaceLabel - the owning workspace, when known.
     * @param {object|undefined} summary - the session summary.
     * @returns {string} a multi-line tooltip.
     */
    function hoverTitle(title, workspaceLabel, summary, modelLine) {
      const lines = [title]
      if (workspaceLabel) lines.push(workspaceLabel)
      if (summary?.cwd) lines.push(summary.cwd)
      if (modelLine) lines.push(modelLine)
      return lines.join('\n')
    }

    /**
     * Write text to the clipboard: the async API first, then a hidden textarea for
     * contexts where the API is unavailable (non-secure origins, older shells).
     *
     * @param {string} text - the text to copy.
     * @returns {Promise<void>} resolves once copied, rejects otherwise.
     */
    function writeClipboard(text) {
      if (typeof writeClipboardPrimitive === 'function') {
        return Promise.resolve(writeClipboardPrimitive(text)).then((ok) => {
          if (ok === false) throw new Error('copy unavailable')
        })
      }
      if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
      return new Promise((resolve, reject) => {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.cssText = 'position:fixed;top:-1000px;opacity:0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand?.('copy') === true
        area.remove()
        if (ok) resolve(); else reject(new Error('copy unavailable'))
      })
    }

    /**
     * A small text button that copies one value and says so for a moment. Its
     * events stop at the button, so a copy never opens the row or closes the
     * surrounding dropdown.
     *
     * @param {object} props - `value`, `label`, `title`, `t`.
     * @returns {object} the button.
     */
    function CopyChip({ value, label, title, t, part }) {
      const [state, setState] = useState('idle')
      useEffect(() => {
        if (state === 'idle') return undefined
        const timer = window.setTimeout(() => setState('idle'), 1200)
        return () => window.clearTimeout(timer)
      }, [state])
      const stop = (event) => { event.stopPropagation() }
      return h('button', {
        type: 'button',
        className: 'dsm-copy',
        'data-state': state,
        'data-part': part,
        title,
        'aria-label': title,
        onPointerDown: stop,
        onKeyDown: stop,
        onClick: (event) => {
          event.preventDefault()
          event.stopPropagation()
          Promise.resolve().then(() => writeClipboard(value)).then(() => setState('done'), () => setState('failed'))
        },
      }, state === 'done' ? t('copy.done') : state === 'failed' ? t('copy.failed') : label)
    }

    /**
     * Copy buttons for one subagent: its delegation name (falling back to the
     * label) and its session id.
     *
     * @param {object} props - `entry`, `t`.
     * @returns {object[]} the two buttons.
     */
    function subagentCopies(entry, t) {
      const name = entry.name || entry.label
      return [
        h(CopyChip, { key: 'name', value: name, label: t('copy.name'), title: t('copy.nameTitle', { value: name }), t }),
        h(CopyChip, { key: 'id', value: entry.id, label: t('copy.id'), title: t('copy.idTitle', { value: entry.id }), t }),
      ]
    }

    /**
     * The expandable list of a session's direct subagents: what each one is
     * called, whether it runs, and which model and reasoning effort it uses —
     * the one thing the native lineage dropdown does not show.
     *
     * @param {object} props - `entries`, `currentId`, `onOpen`, `t`.
     * @returns {object} the group.
     */
    function SubagentList({ parentId, entries, currentId, onOpen, t }) {
      return h('div', { className: 'dsm-subs-list', role: 'group', 'aria-label': t('subagents.list') },
        entries.map((entry) => {
          // A child opens through its direct-parent address, as the native catalog
          // does: a bare id only resolves while the child still has a live scope.
          const target = typeof entry.mode === 'string' && entry.mode !== 'external' && entry.mode !== 'unknown'
            ? { parentSessionId: parentId, childSessionId: entry.id, mode: entry.mode }
            : entry.id
          const model = modelText(entry.model)
          const tip = [entry.label, model ? t('hover.model', { model }) : t('subagents.modelUnknown'), entry.running ? t('subagents.running') : null]
            .filter(Boolean).join('\n')
          return h('div', {
            key: entry.id,
            className: 'dsm-sub',
            role: 'treeitem',
            tabIndex: 0,
            title: tip,
            'data-running': String(entry.running),
            'data-current': String(entry.id === currentId),
            'data-dsm-subagent': entry.id,
            'aria-selected': String(entry.id === currentId),
            onClick: (event) => { event.stopPropagation(); onOpen(target) },
            onKeyDown: (event) => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); onOpen(target) }
            },
          },
          h('span', { className: 'dsm-sub-dot', 'aria-hidden': 'true' }),
          h('span', { className: 'dsm-sub-label' }, entry.label),
          h('span', { className: 'dsm-sub-model' }, model || t('subagents.modelUnknown')),
          ...subagentCopies(entry, t))
        }))
    }

    /**
     * Split a title into plain and highlighted parts for the search rows.
     *
     * `matchRanges` returns merged `[start, end)` offsets over the same string the
     * row renders, so the split is byte-for-byte the title text rather than a
     * normalized copy that would shift offsets.
     * @param {string} title - the row's title.
     * @param {Array<[number, number]>|undefined} ranges - ranges to mark.
     * @returns {Array<string|object>} text and `<mark>` nodes in order.
     */
    function titleParts(title, ranges) {
      if (!Array.isArray(ranges) || ranges.length === 0) return [title]
      const parts = []
      let cursor = 0
      for (const [start, end] of ranges) {
        if (start > cursor) parts.push(title.slice(cursor, start))
        parts.push(h('mark', { className: 'dsm-hit', key: `hit-${start}-${end}` }, title.slice(start, end)))
        cursor = end
      }
      if (cursor < title.length) parts.push(title.slice(cursor))
      return parts
    }

    /**
     * One session row: leading status cell, marks, title, time, and the actions menu.
     *
     * The row is the drag source and the drop target for the durable reorder: the
     * drop resolves a `beforeSessionId` anchor through the pure `moveAnchor` and
     * hands it to the Host, which owns the resulting order.
     *
     * @param {object} props - row data, account order, handlers and copy.
     * @returns {object} the row.
     */
    function SessionRow({
      sessionId, summary, status, accountId, accountOrder, currentId, archived, pinned,
      t, dragging = false, dropHalf = null, onDragStart, onDragOverRow, onDragEnd, onOpen, onSelectAction, onMove,
      workspaceLabel, workspaceHint, workspacePath, canReveal = false, snippet, titleMatch,
      canReorder = false, priority, flat = false,
      pinnedSection = false, selectable = false, selected = false, onToggleSelect, toggleLabel,
      groupedByPriority = false, folderOptions, scope, onFolderOver, onAssignFolder, bulkMulti = false,
      stacked = false, model, subagents = NO_SUBAGENTS, registerRow, getContextMenuTriggerProps,
    }) {
      const [menuOpen, setMenuOpen] = useState(false)
      const [subsOpen, setSubsOpen] = useState(false)
      const revealLabel = typeof document !== 'undefined'
        && document.documentElement?.getAttribute?.('data-platform') === 'darwin'
        ? t('menu.revealFinder') : t('menu.revealFiles')
      const menuItems = useMemo(() => {
        const items = [
          // The id states the action, not the state: a label swap alone left the
          // unpin/unarchive items dispatching their opposite ("取消置顶" re-pinned).
          { id: pinned ? 'unpin' : 'pin', label: pinned ? t('menu.unpin') : t('menu.pin') },
          { id: 'rename', label: t('menu.rename') },
          { id: 'fork', label: t('menu.fork') },
          { id: archived ? 'unarchive' : 'archive', label: archived ? t('menu.unarchive') : t('menu.archive') },
          // Copying the session id is used far more often than the other
          // reference actions, so it sits at the top level instead of in the
          // 「更多操作」 submenu. The id is unchanged so dispatchers/tests match.
          { id: 'copyId', label: t('menu.copyId') },
        ]
        if (folderOptions !== undefined) {
          const check = h(IconCheckOutlineRegular, { size: 14 })
          const submenu = []
          if (folderOptions.readonly) {
            submenu.push({ id: 'folder:readonly', label: t('folders.readonly'), disabled: true })
          } else {
            if (folderOptions.folders.length > 0) {
              submenu.push({
                id: 'folder:none',
                label: t('folders.none'),
                icon: folderOptions.current === null ? check : undefined,
              })
              for (const folder of folderOptions.folders) {
                const current = folder.id === folderOptions.current
                submenu.push({
                  id: `folder:${folder.id}`,
                  label: current
                    ? h('span', null, folder.name, h('span', { className: 'dsm-visually-hidden' }, t('folders.current')))
                    : folder.name,
                  icon: current ? check : undefined,
                })
              }
              submenu.push({ type: 'separator', id: 'sep-folder-new' })
            }
            submenu.push({ id: 'folder:new', label: t('folders.newHere'), disabled: !folderOptions.canCreate })
          }
          items.push(
            { type: 'separator', id: 'sep-folder' },
            { id: 'folder', label: t('folders.moveTo'), submenu },
          )
        }
        // Ordering and the remaining reference actions (paths, reveal) fold into
        // one submenu so the top level stays short. The session id was promoted to
        // the top level in 0.6.2 because it is copied frequently.
        const more = [
          { id: 'moveUp', label: t('menu.moveUp') },
          { id: 'moveDown', label: t('menu.moveDown') },
        ]
        const references = []
        if (summary?.cwd) references.push({ id: 'copyCwd', label: t('menu.copyCwd') })
        if (workspacePath) references.push({ id: 'copyWorkspacePath', label: t('menu.copyWorkspacePath') })
        if (workspacePath && canReveal) references.push({ id: 'revealWorkspace', label: revealLabel })
        // Only separate the ordering pair from the reference rows when at least
        // one of those rows exists; otherwise the submenu would end in a divider.
        if (references.length > 0) more.push({ type: 'separator', id: 'sep-copy' }, ...references)
        items.push(
          { type: 'separator', id: 'sep-more' },
          { id: 'more', label: t('menu.more'), submenu: more },
        )
        items.push({ type: 'separator', id: 'sep-priority' })
        items.push({ type: 'label', id: 'priority-label', text: t('menu.priority') })
        for (const level of PRIORITY) {
          items.push({ id: `priority:${level}`, label: t(`priority.${level}`) })
        }
        items.push({ id: 'priority:none', label: t('priority.none') })
        return items
      }, [archived, canReveal, folderOptions, pinned, revealLabel, summary?.cwd, t, workspacePath])

      const title = String(summary?.displayTitle || summary?.title || sessionId)
      const drop = dropHalf
      // The tooltip always names the owning workspace. A row that sits inside a
      // workspace group does not paint the name — the group header says it once —
      // but the truncated title still has to be identifiable on its own, so the
      // hover-only `workspaceHint` fills the line the visible label would have.
      const modelLine = model === undefined ? '' : t('hover.model', { model: modelText(model) })
      const titleNode = h('span', { className: 'dsm-title', title: hoverTitle(title, workspaceLabel ?? workspaceHint, summary, modelLine) }, ...titleParts(title, titleMatch))
      // Only children that run now: the history lives in the header dropdown.
      const runningSubagents = subagents.filter(entry => entry.running)
      const subsNode = runningSubagents.length === 0 ? null : h('button', {
        type: 'button',
        className: 'dsm-subs',
        'data-running': 'true',
        'aria-expanded': String(subsOpen),
        title: t('subagents.toggle', { running: runningSubagents.length }),
        'aria-label': t('subagents.toggle', { running: runningSubagents.length }),
        onClick: (event) => { event.stopPropagation(); setSubsOpen(value => !value) },
      }, String(runningSubagents.length))
      const workspaceNode = workspaceLabel === undefined ? null : h('span', { className: 'dsm-workspace' }, workspaceLabel)
      const snippetNode = snippet === undefined || snippet === '' ? null : h('span', { className: 'dsm-snippet', title: snippet }, snippet)
      const pinnedNode = pinned && !archived && !pinnedSection
        ? h('span', { className: 'dsm-pin', role: 'img', 'aria-label': t('mark.pinned'), title: t('mark.pinned') },
          h(IconPinFillRegular, { size: 14 }))
        : null
      const priorityNode = priority === undefined || groupedByPriority ? null : h('span', {
        className: 'dsm-priority',
        title: t(`priority.${priority}`),
        'data-level': priority,
      }, priority.toUpperCase())
      const hasSub = workspaceNode !== null || snippetNode !== null
      const rowKeyDown = (event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault(); event.stopPropagation(); onOpen(sessionId); return
        }
        // Keyboard parity for the drag: same Host write, same ordering rules.
        if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
          event.preventDefault(); event.stopPropagation()
          onMove(accountId, accountOrder, sessionId, event.key === 'ArrowUp' ? 'up' : 'down')
        }
      }
      const contextMenuProps = typeof getContextMenuTriggerProps === 'function'
        ? getContextMenuTriggerProps(
          { kind: 'session', value: { sessionId, displayTitle: title } },
          { tabIndex: 0, onKeyDown: rowKeyDown },
        )
        : { tabIndex: 0, onKeyDown: rowKeyDown }
      const row = h('div', {
        ref: registerRow === undefined ? undefined : element => registerRow(sessionId, element),
        className: 'dsm-row',
        'data-priority': priority,
        role: 'treeitem',
        // Reordering is a pointer gesture, not a native drag: `draggable` stays off
        // so the browser cannot start its own drag and swallow the pointer stream.
        // Only a session the Host can move takes the gesture at all — a pinned row's
        // order lives in the registry-global pin set, which has no move API, and the
        // ungrouped bucket has no workspace account to write into.
        draggable: false,
        'data-current': String(sessionId === currentId),
        'data-archived': String(archived),
        'data-unread': String(status.unread),
        'data-dragging': String(dragging),
        'data-drop': drop || undefined,
        'data-dsm-session': sessionId,
        'data-dsm-scope': scope,
        // A row directly under a heading is a top-level item, not a nested one: it
        // keeps the heading's own shallow column instead of the project indent.
        'data-flat': flat ? 'true' : undefined,
        // Search results stack the title over its provenance: a 32px line cannot
        // hold title + workspace + snippet without shrink-to-nothing titles.
        'data-stacked': stacked ? 'true' : undefined,
        'aria-selected': String(sessionId === currentId),
        onClick: (event) => {
          // A gesture that reordered rows must not also open one.
          if (pointerGesture.moved) { pointerGesture.moved = false; event?.preventDefault?.(); return }
          // A menu surface may render inside the row (the shipped `Menu` portals, but
          // a host without portals would bubble its clicks here): never open a
          // session because an item was chosen.
          if (event?.target?.closest?.('[role="menu"], [role="menuitem"], [data-stub="menu-list"]')) return
          // Selecting for a bulk edit is not opening.
          if (event?.target?.closest?.('.dsm-select')) return
          onOpen(sessionId)
        },
        ...contextMenuProps,
        onPointerDown: canReorder ? (event) => {
          // A press on the row's own controls — the actions menu, a future inline
          // button — is not a reorder gesture: arming one there made the menu
          // unclickable, because a few pixels of travel turned the click into a
          // reorder and the click that followed was swallowed.
          if (event.target?.closest?.('button, a, input, [role="menuitem"], [role="menu"]')) return
          gestureDown('session', sessionId, event, { accountId, order: accountOrder, scope })
        } : undefined,
        onPointerMove: canReorder ? (event) => {
          // A session never leaves its workspace account, so a row in another one is
          // not a target at all: no marker, and nothing to commit.
          if (pointerGesture.accountId !== accountId) return
          const active = gestureMove('session', event, 'data-dsm-session', (mark) => {
            if (mark !== null && mark.scope !== pointerGesture.scope) {
              onDragOverRow(null)
              return
            }
            onDragOverRow(mark === null ? null : { sessionId: mark.id, half: mark.half })
          })
          // One publication per gesture: the latch lives on the gesture, so a burst
          // of moves cannot each queue the same state write.
          if (active && pointerGesture.published !== true) {
            pointerGesture.published = true
            onDragStart({ sessionId, accountId })
          }
          // A folder header is a second kind of drop target: the row under the
          // pointer wins when there is one, otherwise the folder group it sits in.
          if (onFolderOver !== undefined) {
            const hit = elementUnder(event, 'data-dsm-folder-id')
            const folderId = hit?.getAttribute?.('data-dsm-folder-id') ?? null
            if (pointerGesture.folderId !== folderId) {
              pointerGesture.folderId = folderId
              onFolderOver(folderId)
            }
          }
        } : undefined,
        onPointerUp: canReorder ? (event) => {
          let folderId = pointerGesture.folderId
          const active = pointerGesture.active
          const hasRowTarget = pointerGesture.targetId !== null
          // A fast flick can release on a folder without a move event that marked
          // it; the release point decides, not the last published marker.
          if (folderId === null && onAssignFolder !== undefined && event !== undefined) {
            const hit = elementUnder(event, 'data-dsm-folder-id')
            if (hit?.getAttribute?.('data-dsm-folder-ws') === accountId) {
              folderId = hit.getAttribute('data-dsm-folder-id')
            }
          }
          // A row in another folder of the same workspace cannot take a reorder
          // (folder order is per folder), so dropping on it files the session into
          // that row's folder instead of silently doing nothing.
          const targetScope = pointerGesture.targetScope
          const crossFolder = hasRowTarget && typeof targetScope === 'string' && targetScope !== pointerGesture.scope
            && typeof accountId === 'string' && targetScope.startsWith(`${accountId}:`)
          if (crossFolder) {
            const targetFolder = targetScope.slice(accountId.length + 1)
            folderId = targetFolder === '' ? null : targetFolder
          }
          pointerGesture.folderId = null
          onFolderOver?.(null)
          // Filing into a folder is a drop on the folder, not a reorder: only when
          // the pointer never marked a row, so the two gestures cannot fight.
          // A multi-selection files as a whole, so a row target cannot veto it.
          if (active && (bulkMulti || !hasRowTarget || crossFolder) && folderId !== null && onAssignFolder !== undefined) {
            pointerGesture.kind = null
            pointerGesture.active = false
            pointerGesture.moved = true
            pointerGesture.element = null
            unbindGestureForwarding()
            flushMark()
            // The drag is over: clearing it through the same end-of-gesture path as
            // a reorder, or the row keeps its `data-dragging` half-opacity and the
            // filed row reads as a different colour.
            onDragEnd(null)
            onAssignFolder(folderId)
            return
          }
          gestureUp('session', onDragEnd)
        } : undefined,
        onPointerCancel: canReorder ? () => {
          pointerGesture.folderId = null
          onFolderOver?.(null)
          gestureUp('session', onDragEnd)
        } : undefined,
      },
      // The priority view lists rows for bulk editing: the checkbox leads the row so
      // the selection column is fixed, and the title still opens the session.
      selectable ? h('label', {
        className: 'dsm-select',
        title: toggleLabel,
        onClick: event => event.stopPropagation(),
      },
      h('input', {
        type: 'checkbox',
        className: 'dsm-select-box',
        checked: selected,
        'aria-label': `${toggleLabel}: ${title}`,
        onChange: (event) => { event.stopPropagation(); onToggleSelect?.(sessionId) },
      })) : null,
      h(StatusCell, { status, t }),
      // No "unread" chip: the native row says it with the done dot and a heavier
      // title, and a second badge beside the title only competes with the priority
      // pill for the same strip of width.
      // The badge marks a pinned session among unpinned ones. Inside the pinned
      // block every row is pinned, so it would only eat the title's width.
      // The label sits opposite the status dot as text, so the two can never be
      // confused: a coloured round dot is always status, a digit pill is priority.
      // In the priority view the level is the section heading, so repeating it on
      // every row would only cost the title its width.
      ...(stacked
        ? [h('span', { className: 'dsm-stack' },
          h('span', { className: 'dsm-stack-main' }, titleNode, pinnedNode, priorityNode, subsNode),
          hasSub ? h('span', { className: 'dsm-stack-sub' }, snippetNode, workspaceNode) : null)]
        : [titleNode, workspaceNode, snippetNode, pinnedNode, priorityNode, subsNode]),
      h(TimeCell, { status, updatedAt: summary?.updatedAt, t }),
      h(Menu, {
        open: menuOpen,
        anchor: h('button', {
          type: 'button',
          className: 'dsm-action',
          title: t('menu.label'),
          'aria-label': t('menu.label'),
          'aria-haspopup': 'menu',
          'aria-expanded': String(menuOpen),
          onClick: (event) => { event.stopPropagation(); setMenuOpen(value => !value) },
        }, h(IconEllipsisOutlineRegular, { size: 14 })),
        items: menuItems,
        // The active rows carry the shipped check mark instead of a decorated label.
        // Only a real value is checked. Pin and archive are toggles whose label
        // already spells the state (「置顶会话」/「取消置顶」), so checking them said
        // "pinned/archived" about a row that was neither.
        selectedIds: priority === undefined ? [] : [`priority:${priority}`],
        onSelect: (id) => {
          setMenuOpen(false)
          onSelectAction(id, sessionId, accountId, accountOrder)
        },
        onClose: () => setMenuOpen(false),
        align: 'end',
        dense: true,
        portal: true,
      }),
      )
      if (!subsOpen || runningSubagents.length === 0) return row
      return h(React.Fragment, null, row, h(SubagentList, { parentId: sessionId, entries: runningSubagents, currentId, onOpen, t }))
    }

    // Rows are pure views over stable props: memoising them means a drop marker or a
    // status tick only re-renders the rows whose own props changed.
    const SessionRowCell = React.memo(SessionRow)
    const NO_SUBAGENTS = Object.freeze([])

    /**
     * One collapsible block: the global pinned block, a workspace, or the ungrouped bucket.
     *
     * The header is a real toggle button; the "new session" seat and the workspace
     * drag source live beside it rather than inside it, so neither nests an
     * interactive control in a button.
     *
     * @param {object} props - block data, handlers and copy.
     * @returns {object} the block.
     */
    function Section(props) {
      const {
        sectionKey, workspaceId, label, path, count, expanded, onToggle, sessions, renderRow, menu, emptyLabel,
        onStart,
        drop, dragging,
        onDragStart, onDragOver, onDragEnd,
        pageLimit, pageRequired, pageExpanded, onShowMore, onCollapsePage, expandLabel, collapseLabel,
        folder, heading = false, body, getContextMenuTriggerProps,

      } = props
      // The region owns ordering, so it also owns how many rows a block shows; the
      // page never hides a session that needs attention or the current one.
      const page = pageRows(sessions, pageLimit === undefined ? sessions.length : pageLimit, pageRequired ?? 0)
      const overflowing = page.hiddenCount > 0
      const showPageControl = overflowing || pageExpanded === true
      const sectionContextProps = !heading && workspaceId !== undefined && typeof getContextMenuTriggerProps === 'function'
        ? getContextMenuTriggerProps(
          { kind: 'workspace', value: { workspaceId, displayTitle: String(label), path: path ?? '' } },
          { tabIndex: -1 },
        )
        : null
      const header = h('button', {
        type: 'button',
        className: heading ? 'dsm-heading-header' : 'dsm-section-header',
        // The host's canonical workspace directory, shown only on hover. It is a
        // tooltip, never a second name for the group.
        ...(path === undefined ? {} : { title: path }),
        'aria-expanded': String(expanded),
        // The workspace row is the gesture's source; its own click still toggles.
        onPointerDown: onDragStart === undefined ? undefined : (event) => {
          gestureDown('workspace', sectionKey, event, {})
        },
        onPointerMove: onDragStart === undefined ? undefined : (event) => {
          const active = gestureMove('workspace', event, 'data-dsm-group', (mark) => {
            onDragOver(mark === null ? null : { key: mark.id, half: mark.half })
          })
          if (active && pointerGesture.published !== true) {
            pointerGesture.published = true
            onDragStart(sectionKey)
          }
        },
        onPointerUp: onDragStart === undefined ? undefined : () => { gestureUp('workspace', onDragEnd) },
        onPointerCancel: onDragStart === undefined ? undefined : () => { gestureUp('workspace', onDragEnd) },
        onClick: () => {
          if (pointerGesture.moved) { pointerGesture.moved = false; return }
          onToggle(sectionKey)
        },
      },
      h('span', { className: 'dsm-chevron', 'aria-hidden': 'true' },
        expanded ? h(IconChevronDownOutlineRegular, { size: 12 }) : h(IconChevronRightOutlineRegular, { size: 12 })),
      folder === false ? null : h('span', { className: 'dsm-slot', 'aria-hidden': 'true' },
        expanded ? h(IconFolderOpenRegular, { size: 16 }) : h(IconFolderCloseRegular, { size: 16 })),
      h('span', { className: heading ? 'dsm-heading-label' : 'dsm-section-label' }, label),
      count === undefined ? null : h('span', { className: heading ? 'dsm-heading-count' : 'dsm-section-count' }, String(count)),
      )
      return h('div', {
        className: 'dsm-group',
        'data-dsm-group': sectionKey,
        'data-heading': heading ? 'true' : undefined,
        'data-dragging': String(dragging === true),
        'data-drop': drop || undefined,
        // A workspace row reorders by the same pointer gesture a session uses: a
        // native drag source here would wrap every session row inside it and let
        // Chromium start that drag instead of the row's own gesture.
        ...(onDragStart === undefined ? {} : {
          'data-dsm-group': sectionKey,
        }),
      },
      h('div', { className: heading ? 'dsm-heading-row' : 'dsm-section-row', ...(sectionContextProps ?? {}) }, header,
        menu ?? null,
        // Two seats only: the workspace menu carries every action that is not
        // "create a session", and the create seat stays rightmost. Reserved seats
        // are what squeezed workspace names into ellipsis — each one costs 28px of
        // a ~230px sidebar even when its button is at rest.
        onStart === undefined ? null : h('button', {
          type: 'button',
          className: 'dsm-workspace-action dsm-workspace-start',
          title: props.startLabel,
          'aria-label': props.startLabel,
          onClick: (event) => { event.stopPropagation(); onStart(sectionKey) },
        }, h(IconPlusOutlineRegular, { size: 14 }))),
      expanded ? h('div', { className: body === undefined ? 'dsm-list' : 'dsm-folder-body' },
        body === undefined ? page.visible.map(renderRow) : body,
        body === undefined && sessions.length === 0 && emptyLabel !== undefined
          ? h('div', { className: 'dsm-empty-row' }, emptyLabel)
          : null) : null,
      expanded && body === undefined && showPageControl ? h('button', {
        type: 'button',
        className: 'dsm-overflow',
        'aria-expanded': String(!overflowing),
        onClick: () => { if (overflowing) onShowMore(); else onCollapsePage() },
      }, overflowing ? expandLabel(page.hiddenCount) : collapseLabel) : null,
      )
    }

    /**
     * One folder section: a collapsible group inside a workspace.
     *
     * It deliberately does not reuse `Section`: that component marks its wrapper
     * with `data-dsm-group` (the workspace drag target) and its header is sticky.
     * A nested folder header must be neither.
     *
     * @param {object} props - section data, paging and handlers.
     * @returns {object} the folder block.
     */
    function FolderSection(props) {
      const {
        section, header = true, expanded, onToggle, menu, marked = false, pending = false, renderRow, folderHover = false,
        workspaceId, reorderHandlers, reorderHint,
        pageLimit, pageRequired, pageExpanded, onShowMore, onCollapsePage, expandLabel, collapseLabel, t,
      } = props
      const page = pageRows(section.sessions, pageLimit === undefined ? section.sessions.length : pageLimit, pageRequired ?? 0)
      const overflowing = page.hiddenCount > 0
      const showPage = expanded && (overflowing || pageExpanded === true)
      return h('div', {
        className: 'dsm-folder-group',
        'data-dsm-folder': section.key,
        'data-dsm-folder-id': section.id,
        'data-dsm-folder-ws': workspaceId,
        'data-dsm-drop': folderHover ? 'true' : undefined,
        'data-dsm-folder-side': reorderHint === null || reorderHint === undefined ? undefined : reorderHint,
      },
        header ? h('div', { className: 'dsm-folder-row', ...(reorderHandlers ?? {}) },
          h('button', {
            type: 'button',
            className: 'dsm-folder-header',
            'aria-expanded': String(expanded),
            onClick: () => onToggle(section.key),
          },
          h('span', { className: 'dsm-chevron', 'aria-hidden': 'true' },
            expanded ? h(IconChevronDownOutlineRegular, { size: 10 }) : h(IconChevronRightOutlineRegular, { size: 10 })),
          h('span', { className: 'dsm-folder-label' }, section.kind === 'unfiled' ? t('folders.unfiled') : section.name),
          marked ? h('span', {
            className: 'dsm-folder-mark',
            role: 'img',
            'data-tone': pending ? 'pending' : undefined,
            'aria-label': t('folders.mark'),
            title: t('folders.mark'),
          }) : null,
          h('span', { className: 'dsm-folder-count' }, String(section.sessions.length)),
          ),
          menu ?? null,
        ) : null,
        expanded ? h('div', { className: 'dsm-list' },
          page.visible.map(renderRow),
        ) : null,
        showPage ? h('button', {
          type: 'button',
          className: 'dsm-overflow',
          'aria-expanded': String(!overflowing),
          onClick: () => { if (overflowing) onShowMore(); else onCollapsePage() },
        }, overflowing ? expandLabel(page.hiddenCount) : collapseLabel) : null,
      )
    }

    /**
     * The workspace actions menu.
     *
     * A workspace title row used to carry only collapse, the folder seat and the
     * create seat, so a workspace could not be renamed at all. This is the seat
     * that names it; the create item stays beside rename because a workspace with
     * no session yet has the same entry point here.
     * @param {object} props - rename/create handlers and copy.
     * @returns {object} the controlled menu.
     */
    function WorkspaceMenu({
      onRename, onNew, renameLabel, newLabel, t,
      folderLabel, onNewFolder,
      selectLabel, selectActive = false, onSelectMode,
      archiveLabel, archiveBlockedLabel, archiveBlocked = false, onArchive,
    }) {
      const [open, setOpen] = useState(false)
      // The workspace menu is the single home for workspace-level actions: the row
      // itself keeps only the menu seat and the create seat. Archiving is a
      // projection switch owned by this plugin, never a host write; the workspace
      // holding the open session keeps the entry disabled instead of disappearing.
      const items = [
        { id: 'rename', label: renameLabel },
        { id: 'new', label: newLabel },
      ]
      if (onNewFolder !== undefined) items.push({ id: 'folder', label: folderLabel })
      if (onSelectMode !== undefined) items.push({ id: 'select', label: selectLabel })
      if (onArchive !== undefined) {
        items.push({
          id: 'archive',
          label: archiveBlocked === true ? archiveBlockedLabel : archiveLabel,
          disabled: archiveBlocked === true,
        })
      }
      return h(Menu, {
        open,
        anchor: h('button', {
          type: 'button',
          className: 'dsm-workspace-action dsm-workspace-menu',
          title: t('menu.workspace'),
          'aria-label': t('menu.workspace'),
          'aria-haspopup': 'menu',
          onClick: (event) => { event.stopPropagation(); setOpen(value => !value) },
        }, h(IconEllipsisOutlineRegular, { size: 14 })),
        items,
        // A menu that turns selection mode on has to show that it is on; the
        // shipped menu marks it through `selectedIds`, not a per-item flag.
        selectedIds: selectActive === true ? ['select'] : [],
        onSelect: (id) => {
          setOpen(false)
          if (id === 'rename') onRename()
          else if (id === 'new') onNew()
          else if (id === 'folder' && onNewFolder !== undefined) onNewFolder()
          else if (id === 'select' && onSelectMode !== undefined) onSelectMode()
          else if (id === 'archive' && onArchive !== undefined && archiveBlocked !== true) onArchive()
        },
        onClose: () => setOpen(false),
        align: 'end',
        dense: true,
        portal: true,
      })
    }

    /**
     * The per-folder actions menu.
     * @param {object} props - position, action handler and copy.
     * @returns {object} the controlled menu.
     */
    function FolderMenu({ index, total, onSelect, t }) {
      const [open, setOpen] = useState(false)
      return h(Menu, {
        open,
        anchor: h('button', {
          type: 'button',
          className: 'dsm-folder-action',
          title: t('menu.label'),
          'aria-label': t('menu.label'),
          'aria-haspopup': 'menu',
          onClick: (event) => { event.stopPropagation(); setOpen(value => !value) },
        }, h(IconEllipsisOutlineRegular, { size: 14 })),
        items: [
          { id: 'rename', label: t('folders.rename') },
          { id: 'up', label: t('folders.moveUp'), disabled: index <= 0 },
          { id: 'down', label: t('folders.moveDown'), disabled: index >= total - 1 },
          { type: 'separator', id: 'sep-folder-actions' },
          { id: 'delete', label: t('folders.delete'), danger: true },
        ],
        onSelect: (id) => { setOpen(false); onSelect(id) },
        onClose: () => setOpen(false),
        align: 'end',
        dense: true,
        portal: true,
      })
    }

    /**
     * Create / rename / delete dialog for one folder.
     *
     * Validation is local (the same `folderNameError` the store uses), so an
     * invalid name never reaches a store write. `onSubmit` returns false to keep
     * the dialog open when the store refused the change (for example a full
     * workspace or a read-only snapshot).
     *
     * @param {object} props - request, sibling folders, submit and copy.
     * @returns {object|null} the dialog while a request is pending.
     */
    function FolderDialog({ request, folders, reserved, onSubmit, onCancel, t }) {
      const [value, setValue] = useState('')
      const [error, setError] = useState(undefined)
      const [busy, setBusy] = useState(false)
      useEffect(() => {
        setValue(request?.name ?? '')
        setError(undefined)
        setBusy(false)
      }, [request])
      if (!request) return null

      if (request.mode === 'delete') {
        return h(Modal, {
          open: true,
          tone: 'warning',
          onClose: onCancel,
          title: t('folders.deleteTitle'),
          closeLabel: t('dialog.close'),
          footer: [
            h(Button, { key: 'cancel', variant: 'ghost', onClick: onCancel }, t('dialog.cancel')),
            h(Button, {
              key: 'confirm',
              variant: 'primary',
              className: 'dsm-danger',
              'data-modal-autofocus': true,
              disabled: busy,
              onClick: () => { if (!busy) { setBusy(true); onSubmit(request) } },
            }, t('folders.deleteConfirm')),
          ],
        },
        h('div', { className: 'dsm-dialog-body' },
          t('folders.deleteBody', { name: request.name ?? '', n: request.count ?? 0 })),
        )
      }

      const submit = () => {
        if (busy) return
        if (request.mode === 'rename' && value.trim() === request.name) {
          onCancel()
          return
        }
        const code = folderNameError(value, folders, { reserved, exceptId: request.folderId })
        if (code !== undefined) { setError(code); return }
        if (request.mode === 'create' && folders.length >= FOLDER_MAX_PER_WORKSPACE) {
          setError('max')
          return
        }
        setBusy(true)
        const ok = onSubmit(request, value.trim())
        if (ok === false) {
          setBusy(false)
          setError('failed')
        }
      }

      return h(Modal, {
        open: true,
        onClose: onCancel,
        title: request.mode === 'rename' ? t('folders.renameTitle') : t('folders.createTitle'),
        closeLabel: t('dialog.close'),
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onCancel }, t('dialog.cancel')),
          h(Button, {
            key: 'save',
            variant: 'primary',
            disabled: busy,
            onClick: submit,
          }, t('dialog.save')),
        ],
      },
      h('form', {
        className: 'dsm-rename-form',
        onSubmit: (event) => { event.preventDefault(); submit() },
      },
      h('label', { className: 'dsm-dialog-field' }, t('folders.nameLabel'),
        h(Input, {
          className: 'dsm-rename-input',
          value,
          'data-modal-autofocus': true,
          required: true,
          placeholder: t('folders.namePlaceholder'),
          onChange: (event) => { setValue(event.target.value); setError(undefined) },
        })),
      request.mode === 'create' ? h('p', { className: 'dsm-dialog-hint' }, t('folders.createHint')) : null,
      error === undefined ? null : h('div', { className: 'dsm-dialog-error', role: 'alert' }, t(`folders.error.${error}`)),
      ))
    }

    /**
     * The route suffix shared by every model id the session list knows.
     * @param {any} list - `sessions.list` snapshot.
     * @returns {string}
     */
    function routeSuffixOf(list) {
      const models = []
      for (const id of Object.keys(list?.byId || {})) {
        const selection = modelSelectionOf(list, id)
        if (selection !== undefined) models.push(selection.model)
      }
      return sharedRouteSuffix(models)
    }

    /**
     * Duration text in the native dropdown's shape: `38分33秒`, `2小时14分03秒`, `3天4小时`.
     * @param {number} ms - milliseconds.
     * @param {Function} t - translator.
     * @returns {string}
     */
    function formatDuration(ms, t) {
      const { days, hours, minutes, seconds } = durationParts(ms)
      const pad = value => String(value).padStart(2, '0')
      if (days > 0) return t('sa.duration.days', { days, hours })
      if (hours > 0) return t('sa.duration.hours', { hours, minutes: pad(minutes), seconds: pad(seconds) })
      if (minutes > 0) return t('sa.duration.minutes', { minutes, seconds: pad(seconds) })
      return t('sa.duration.seconds', { seconds })
    }

    /**
     * Re-render once a second while `active`, for running children's clocks.
     * @param {boolean} active - whether anything is running.
     * @returns {number} the current time.
     */
    function useTicker(active) {
      const [now, setNow] = useState(() => Date.now())
      useEffect(() => {
        if (!active) return undefined
        const timer = window.setInterval(() => setNow(Date.now()), 1000)
        return () => window.clearInterval(timer)
      }, [active])
      return now
    }

    /**
     * One level of the subagent tree. Each row: status, label, `name · mode ·
     * activity`, `model · effort`, tokens and active time; on hover, copy name and
     * copy id; at the end, open in the sidebar (or the current-row check).
     *
     * @param {object} props - level data and actions.
     * @returns {object} the rows.
     */
    function SubagentRows(props) {
      const {
        parentId, currentId, list, statuses, expanded, level, actions, t, onToggle, onClose,
      } = props
      const catalog = catalogOf(list, statuses, parentId) ?? { state: 'idle', entries: [] }
      const suffix = useMemo(() => routeSuffixOf(list), [list])
      const now = useTicker(catalog.entries.some(entry => entry.activity === 'running'))
      const canExpand = entry => entry.mode !== 'external' && (catalogOf(list, statuses, entry.id)?.entries.length ?? 0) > 0
      const reserveDisclosure = catalog.entries.some(canExpand)
      const notice = catalog.entries.length > 0 ? null
        : catalog.state === 'loading' ? h('div', { className: 'dsm-sa-notice' }, t('sa.loading'))
          : catalog.state === 'error' ? h('div', { className: 'dsm-sa-notice', 'data-error': 'true' },
            h('span', null, catalog.error?.message ?? t('sa.loadError')),
            h('button', { type: 'button', className: 'dsm-sa-retry', onClick: () => actions.prepare(parentId) }, t('sa.retry')))
            : catalog.state === 'idle' ? h('div', { className: 'dsm-sa-notice' }, t('sa.idle')) : null
      return h(React.Fragment, null, notice, catalog.entries.map((entry) => {
        const external = entry.mode === 'external'
        const summary = list?.byId?.[entry.id]
        const label = entry.label || summary?.title || entryName(entry)
        const name = entryName(entry)
        const current = entry.id === currentId
        const expandable = canExpand(entry)
        const open = expandable && expanded.has(entry.id)
        const completed = completedEntry(entry, summary)
        const mode = external ? t('sa.mode.external') : entry.mode === 'one-shot' ? t('sa.mode.oneShot')
          : entry.mode === 'continuable' ? t('sa.mode.continuable') : t('sa.mode.unknown')
        const activity = external ? undefined
          : entry.activity === 'running' ? t('sa.activity.running') : completed ? t('sa.activity.completed') : t('sa.activity.inactive')
        const model = modelSelectionOf(list, entry.id)
        const tokens = tokenTotal(summary?.projectionValues?.tokenUsage)
        const duration = activeDurationMs(summary, entry.activity === 'running', now)
        const address = { parentSessionId: parentId, childSessionId: entry.id, mode: entry.mode }
        const registerRow = (element) => {
          if (element) props.rowRegistry.set(entry.id, element)
          else props.rowRegistry.delete(entry.id)
        }
        const openChild = () => { if (external) return; actions.open(address); onClose() }
        return h('div', { key: entry.id, className: 'dsm-sa-node' },
          h('div', {
            ref: external ? undefined : registerRow,
            className: 'dsm-sa-row',
            role: 'treeitem',
            tabIndex: external ? -1 : 0,
            'aria-level': level,
            'aria-disabled': external || undefined,
            'aria-current': current || undefined,
            ...(expandable ? { 'aria-expanded': open } : {}),
            'data-dsm-subagent': entry.id,
            title: [label, [name, mode, activity].filter(Boolean).join(' · '), model ? `${model.provider}/${model.model}${model.effort ? ` · ${model.effort}` : ''}` : null]
              .filter(Boolean).join('\n'),
            onClick: openChild,
            onKeyDown: (event) => {
              if (event.target !== event.currentTarget) return
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); openChild() }
              else if ((event.key === 'ArrowRight' && expandable && !open) || (event.key === 'ArrowLeft' && open)) {
                event.preventDefault(); event.stopPropagation(); onToggle(entry.id)
              }
            },
          },
          expandable
            ? h('button', {
              type: 'button',
              tabIndex: -1,
              className: 'dsm-sa-disclosure',
              'data-open': String(open),
              'aria-label': t(open ? 'sa.collapse' : 'sa.expand', { label }),
              onClick: (event) => { event.preventDefault(); event.stopPropagation(); onToggle(entry.id) },
            }, h(IconChevronRightOutlineRegular, { size: 12 }))
            : reserveDisclosure ? h('span', { className: 'dsm-sa-disclosure-space' }) : null,
          h('div', { className: 'dsm-sa-click' },
            h('span', { className: 'dsm-sa-dot' },
              h(StateDot, { state: entry.activity === 'running' ? 'ongoing' : completed ? 'done' : 'idle' })),
            h('span', { className: 'dsm-sa-content' },
              // The copy buttons sit inline after the label text: they take the
              // end of the label's last line, never the metrics column.
              h('span', { className: 'dsm-sa-title' },
                h('span', { className: 'dsm-sa-label', 'data-current': String(current) }, label),
                h('span', { className: 'dsm-sa-copies' },
                  h(CopyChip, { value: name, label: t('copy.name'), title: t('copy.nameTitle', { value: name }), t }),
                  h(CopyChip, { value: entry.id, label: t('copy.id'), title: t('copy.idTitle', { value: entry.id }), t }))),
              h('span', { className: 'dsm-sa-meta' },
                h('span', { className: 'dsm-sa-name' }, name),
                h('span', { className: 'dsm-sa-sep', 'aria-hidden': 'true' }, '·'),
                model === undefined
                  ? h('span', { className: 'dsm-sa-model-name', 'data-unknown': 'true' }, t('subagents.modelUnknown'))
                  : h(React.Fragment, null,
                    h('span', { className: 'dsm-sa-model-name' }, shortModel(model.model, suffix)),
                    h('span', { className: 'dsm-effort', 'data-default': String(model.effort === undefined) }, model.effort ?? t('effort.default'))))),
            tokens === undefined && duration === undefined ? null : h('span', { className: 'dsm-sa-metrics' },
              h('span', null, tokens === undefined ? '' : t('sa.tokens', { value: formatTokenCount(tokens) })),
              h('span', null, duration === undefined ? '' : formatDuration(duration, t))),
            current
              ? h('span', { className: 'dsm-sa-side', 'data-current': 'true', 'aria-hidden': 'true' }, h(IconCheckOutlineRegular, { size: 16 }))
              : external || actions.openAside === undefined ? h('span', { className: 'dsm-sa-side' })
                : h('button', {
                  type: 'button',
                  className: 'dsm-sa-side dsm-sa-aside',
                  title: t('sa.openAside'),
                  'aria-label': t('sa.openAsideLabel', { label }),
                  onClick: (event) => { event.preventDefault(); event.stopPropagation(); actions.openAside(address); onClose() },
                  onKeyDown: (event) => { event.stopPropagation() },
                }, h(IconChevronRightOutlineRegular, { size: 16 })))),
          open ? h('div', { className: 'dsm-sa-children', role: 'group' },
            h(SubagentRows, { ...props, parentId: entry.id, level: level + 1 })) : null)
      }))
    }

    /**
     * The subagent dropdown: a trigger (a count on a root session, the current
     * child's title on a child) and a tree panel over the catalog rooted at
     * `rootId`. Replaces the native catalog so every row can carry the model.
     *
     * @param {object} props - `rootId`, `currentId`, `variant`, `title`, `openTitle`,
     * `useSessions`, `useSessionStatus`, `actions`, `t`, `footer`.
     * @returns {object|null}
     */
    function SubagentDropdown({ rootId, currentId, variant, title, openTitle, useSessions, useSessionStatus, actions, t, footer, keepEmpty = false }) {
      const list = useSessions(snapshot => snapshot)
      const statuses = useSessionStatus ? useSessionStatus(value => value) : undefined
      const [open, setOpen] = useState(false)
      const [expanded, setExpanded] = useState(() => new Set())
      const [place, setPlace] = useState(null)
      const triggerRef = useRef(null)
      const panelRef = useRef(null)
      const pinned = useRef(false)
      const timers = useRef({ open: 0, close: 0 })
      // Rows register their element by id; focus order is document order.
      const rowRegistry = useMemo(() => new Map(), [])
      const focusableRows = () => [...rowRegistry.values()].sort((a, b) => (
        typeof a.compareDocumentPosition === 'function' && (a.compareDocumentPosition(b) & 4) ? -1 : 1))
      const catalog = catalogOf(list, statuses, rootId)
      const entries = catalog?.entries ?? []
      const running = entries.filter(entry => entry.activity === 'running').length
      const currentEntry = currentId === undefined ? undefined : entries.find(entry => entry.id === currentId)
      const switcherTitle = currentEntry ? (currentEntry.label || entryName(currentEntry)) : title
      const visible = variant === 'switcher' || keepEmpty || entries.length > 0 || catalog?.state === 'error'

      const timerBag = () => (timers.current ??= { open: 0, close: 0 })
      const clearTimers = () => {
        window.clearTimeout(timerBag().open)
        window.clearTimeout(timerBag().close)
      }
      const measure = () => {
        const rect = triggerRef.current?.getBoundingClientRect?.()
        // Without a measurable trigger (it is unmounting) the panel opens at the
        // window inset rather than not at all.
        if (!rect) return { top: 16, left: 16, width: 380, maxHeight: 560 }
        const width = Math.min(380, window.innerWidth - 32)
        const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16))
        const below = window.innerHeight - rect.bottom - 16
        return below >= 240
          ? { top: rect.bottom + 5, left, width, maxHeight: Math.min(560, below) }
          : { bottom: window.innerHeight - rect.top + 5, left, width, maxHeight: Math.min(560, rect.top - 16) }
      }
      const change = (next, restoreFocus = false) => {
        clearTimers()
        if (next) {
          setPlace(measure())
          setOpen(true)
          actions.prepare(rootId)
        } else {
          pinned.current = false
          setOpen(false)
          setExpanded(new Set())
          if (restoreFocus) queueMicrotask(() => triggerRef.current?.focus?.())
        }
      }
      const hoverOpen = () => {
        clearTimers()
        if (open) return
        timerBag().open = window.setTimeout(() => change(true), 150)
      }
      const hoverClose = () => {
        clearTimers()
        if (pinned.current) return
        timerBag().close = window.setTimeout(() => change(false), 120)
      }
      const toggleBranch = (id) => {
        setExpanded((current) => {
          const next = new Set(current)
          if (next.has(id)) next.delete(id); else { next.add(id); actions.prepare(id) }
          return next
        })
      }

      useEffect(() => {
        if (!open) return undefined
        const outside = (event) => {
          if (triggerRef.current?.contains?.(event.target) || panelRef.current?.contains?.(event.target)) return
          change(false)
        }
        const escape = (event) => { if (event.key === 'Escape') { event.preventDefault(); change(false, true) } }
        const reflow = () => setPlace(measure())
        document.addEventListener('pointerdown', outside)
        document.addEventListener('keydown', escape)
        window.addEventListener('resize', reflow)
        return () => {
          document.removeEventListener('pointerdown', outside)
          document.removeEventListener('keydown', escape)
          window.removeEventListener('resize', reflow)
        }
      }, [open])
      useEffect(() => () => clearTimers(), [])
      useEffect(() => { if (!visible && open) change(false) }, [visible, open])

      if (!visible) return null

      const focusAt = (index) => {
        const items = focusableRows()
        if (items.length > 0) items[(index + items.length) % items.length]?.focus?.()
      }
      const navigate = (event) => {
        const items = focusableRows()
        const index = items.indexOf(document.activeElement)
        if (event.key === 'ArrowDown') { event.preventDefault(); focusAt(index + 1) }
        else if (event.key === 'ArrowUp') { event.preventDefault(); focusAt(index < 0 ? items.length - 1 : index - 1) }
        else if (event.key === 'Home') { event.preventDefault(); focusAt(0) }
        else if (event.key === 'End') { event.preventDefault(); focusAt(items.length - 1) }
      }
      const countLabel = t('sa.count', { n: entries.length })
      const trigger = h('button', {
        ref: triggerRef,
        type: 'button',
        className: variant === 'switcher' ? 'dsm-sa-switcher' : 'dsm-sa-trigger',
        'data-ancestor': String(variant === 'switcher' && openTitle !== undefined),
        'aria-haspopup': 'dialog',
        'aria-expanded': String(open),
        'aria-label': variant === 'switcher' ? t('sa.switcher', { title: switcherTitle }) : (running > 0 ? t('sa.countRunning', { n: entries.length, running }) : countLabel),
        title: variant === 'switcher' ? undefined : countLabel,
        onPointerEnter: (event) => { if (event.pointerType !== 'touch') hoverOpen() },
        onClick: () => {
          if (openTitle !== undefined) { change(false); openTitle(); return }
          if (open && pinned.current) { change(false, true); return }
          pinned.current = true
          if (!open) change(true)
          queueMicrotask(() => panelRef.current?.focus?.())
        },
        onKeyDown: (event) => {
          if (event.key !== 'ArrowDown') return
          event.preventDefault()
          pinned.current = true
          if (!open) change(true)
          queueMicrotask(() => focusAt(0))
        },
      }, variant === 'switcher'
        ? [h('span', { key: 'title', className: 'dsm-sa-switcher-title' }, switcherTitle), h(IconChevronsUpDownOutlineRegular, { key: 'icon', size: 14 })]
        : [h('span', { key: 'icon', className: 'dsm-sa-trigger-icon', 'data-running': String(running > 0) },
          h(IconQueueOutlineRegular, { size: 14 }),
          running > 0 ? h(StateDot, { state: 'ongoing' }) : null),
        h('span', { key: 'count', className: 'dsm-sa-count' }, countLabel)])

      const panel = open && place !== null ? h(MenuSurface, {
        ref: panelRef,
        compact: true,
        className: 'dsm-sa-panel',
        role: 'dialog',
        tabIndex: -1,
        'aria-label': t('sa.tree'),
        'data-dsm-subagent-panel': 'true',
        style: {
          ...(place.top !== undefined ? { top: `${place.top}px` } : { bottom: `${place.bottom}px` }),
          left: `${place.left}px`,
          width: `${place.width}px`,
          maxHeight: `${place.maxHeight}px`,
        },
        onPointerEnter: (event) => { if (event.pointerType !== 'touch') clearTimers() },
        onPointerLeave: hoverClose,
        onKeyDown: navigate,
      },
      h('div', { className: 'dsm-sa-body' },
        h('div', { role: 'tree', 'aria-label': t('sa.tree') },
          h(SubagentRows, {
            parentId: rootId, currentId, list, statuses, expanded, level: 1, actions, t, rowRegistry,
            onToggle: toggleBranch, onClose: () => change(false),
          })),
        footer ?? null)) : null

      return h('div', {
        className: variant === 'switcher' ? 'dsm-sa-root dsm-sa-root-switcher' : 'dsm-sa-root',
        'data-dsm-subagent-action': 'true',
        onPointerLeave: hoverClose,
      }, trigger, panel === null ? null : portal(panel))
    }

    /**
     * Portal a node to `document.body`, falling back to inline rendering where
     * the DOM renderer is unavailable.
     * @param {object} node - the element.
     * @returns {object}
     */
    function portal(node) {
      try {
        const { createPortal } = require('react-dom')
        return typeof createPortal === 'function' && typeof document !== 'undefined' && document.body ? createPortal(node, document.body) : node
      } catch {
        return node
      }
    }

    /**
     * Header action for a root session: the subagent count and its dropdown.
     * Child sessions render nothing here — their lineage switcher owns it.
     * @param {object} props - session-scoped slot props plus `actions`.
     * @returns {object|null}
     */
    function RootSubagentAction(props) {
      const { sessionId, useSession, useSessions, useSessionStatus, useProjection, actions, renderSlot, hooks, useFooterAvailable, t } = props
      const addressed = useSession ? useSession(snapshot => snapshot?.subagent != null) : false
      const listedChild = useSessions(state => state?.byId?.[sessionId]?.origin === 'subagent')
      // The renderer turns each `hooks.<name>` of the inject face into a
      // `use<Name>` selector prop (the region reads `useNotice` the same way); the
      // raw `hooks` object only reaches a component outside the renderer.
      const footerAvailable = typeof useFooterAvailable === 'function'
        ? useFooterAvailable(value => value) === true
        : hooks?.footerAvailable ? useSyncExternalStore(hooks.footerAvailable.subscribe, hooks.footerAvailable.getSnapshot) : false
      const teamTasks = useProjection ? useProjection('agentTeam', team => team?.enabled === true && (team.tasks || []).some(task => task.status !== 'deleted')) : false
      const teamFailure = useProjection ? useProjection('agentTeam', team => team?.enabled === true && team.failure !== undefined) : false
      if (addressed || listedChild) return null
      const footer = footerAvailable && typeof renderSlot === 'function'
        ? renderSlot('conversation.session.header.actions.subagent.footer', {})
        : null
      return h(SubagentDropdown, {
        key: sessionId,
        rootId: sessionId,
        variant: 'count',
        useSessions,
        useSessionStatus,
        actions,
        t,
        footer,
        keepEmpty: footerAvailable && (teamTasks === true || teamFailure === true),
      })
    }

    /**
     * Breadcrumb lineage for a child session: a switcher over its siblings and a
     * count over its own children. Root sessions render nothing.
     * @param {object} props - lineage slot props plus `actions`.
     * @returns {object|null}
     */
    function SubagentLineage(props) {
      const { lineageSessionId, displayTitle, openTitle, useSession, useSessions, useSessionStatus, actions, t } = props
      const address = useSession ? useSession(snapshot => snapshot?.subagent?.address) : undefined
      const parentId = useSessions(state => (address?.childSessionId === lineageSessionId ? address.parentSessionId : subagentParentOf(state, lineageSessionId)))
      if (parentId === undefined) return null
      const shared = { useSessions, useSessionStatus, actions, t }
      return h(React.Fragment, null,
        h(SubagentDropdown, {
          key: `switcher:${lineageSessionId}`,
          rootId: parentId,
          currentId: lineageSessionId,
          variant: 'switcher',
          title: displayTitle,
          ...(openTitle === undefined ? {} : { openTitle }),
          ...shared,
        }),
        openTitle === undefined ? h(SubagentDropdown, { key: `children:${lineageSessionId}`, rootId: lineageSessionId, variant: 'count', ...shared }) : null)
    }

    /**
     * The workspace the current session belongs to (a subagent shows its root's),
     * at the head of the header actions. Passive text like the preset label next
     * to it: a hover fill on this one item alone read as "this does something".
     * The tooltip carries the workspace path.
     * @param {object} props - session-scoped slot props plus `workspaceList`.
     * @returns {object|null}
     */
    function SessionWorkspaceBadge({ sessionId, useSessions, useWorkspaces, workspaceList, t }) {
      const list = useSessions(snapshot => snapshot)
      const fromHook = typeof useWorkspaces === 'function' ? useWorkspaces(snapshot => snapshot) : undefined
      const fromStore = useSyncExternalStore(
        workspaceList?.subscribe ?? NOOP_SUBSCRIBE,
        workspaceList?.getSnapshot ?? NOOP_SNAPSHOT,
      )
      const items = (fromHook ?? fromStore)?.items
      const workspace = useMemo(() => workspaceForSession(list, items, sessionId), [list, items, sessionId])
      if (!workspace) return null
      const label = workspace.title || workspaceLabelOf(workspace.path)
      return h('span', {
        className: 'dsm-ws-badge',
        title: [t('ws.label', { name: label }), workspace.path].filter(Boolean).join('\n'),
        'data-dsm-session-workspace': workspace.workspaceId,
      },
      h(IconFolderCloseRegular, { size: 14 }),
      h('span', { className: 'dsm-ws-badge-name' }, label))
    }

    const NOOP_SUBSCRIBE = () => () => {}
    const NOOP_SNAPSHOT = () => undefined

    /**
     * The model and reasoning effort the current session runs on, beside the
     * header actions. Hidden while the Host has not recorded a selection.
     * @param {object} props - session-scoped slot props.
     * @returns {object|null}
     */
    function SessionModelBadge({ sessionId, useSessions, t }) {
      const model = useSessions(state => modelSelectionOf(state, sessionId), (a, b) => modelText(a) === modelText(b))
      const suffix = useSessions(state => routeSuffixOf(state))
      if (model === undefined) return null
      const text = modelText(model)
      return h('span', {
        className: 'dsm-model-badge',
        title: t('hover.model', { model: `${model.provider}/${text}` }),
        'data-dsm-session-model': sessionId,
      },
      h('span', { className: 'dsm-model-badge-name' }, shortModel(model.model, suffix)),
      h('span', { className: 'dsm-effort', 'data-default': String(model.effort === undefined) }, model.effort ?? t('effort.default')))
    }

    /**
     * The sidebar foot action that hands the region back, or takes it again.
     *
     * It lives in a different slot from the region on purpose: while the region is
     * yielded its registration is disposed, so this is the only way back without a
     * reload. The wide sidebar names it in words because a bare 16px icon at the
     * very bottom was effectively undiscoverable.
     * @param {object} props - owner width, injected takeover/hint stores and copy.
     * @returns {object} the toggle (plus the one-time hint banner).
     */
    function TakeoverFooterAction({ takeover, resumeHint, setTakeover, t, wide }) {
      const snapshot = useSyncExternalStore(takeover.subscribe, takeover.getSnapshot)
      const hintState = useSyncExternalStore(resumeHint.subscribe, resumeHint.getSnapshot)
      const active = readTakeover(snapshot) === 'on'
      const label = active ? t('toggle.yield') : t('toggle.resume')
      const [hint, setHint] = useState(null)
      const toggle = () => {
        const next = !active
        setTakeover(next)
        // The region unmounts on yield, so the hint cannot live inside it: it is
        // shown once, from this seat, through the shell's own banner.
        if (next === false && readResumeHint(hintState) === false) {
          resumeHint.set({ shown: true })
          setHint(`hint-${Date.now()}`)
        }
      }
      return h('div', { className: 'dsm-takeover-seat' },
        h('button', {
          type: 'button',
          className: 'dsm-takeover',
          'data-wide': String(wide === true),
          title: label,
          'aria-label': label,
          'aria-pressed': String(active),
          onClick: toggle,
        }, h(active ? IconPauseOutlineRegular : IconPlayOutlineRegular, { size: 16 }),
        // A bare 16px icon at the sidebar foot was the only way back; the wide
        // sidebar names it in words, the 56px rail keeps the icon.
        wide === true ? h('span', { className: 'dsm-takeover-label' }, label) : null),
        hint === null ? null : h(Toast, {
          key: hint,
          text: t('toggle.hint'),
          holdMs: 5200,
          onDone: () => setHint(null),
        }))
    }

    /**
     * The region occupant: the whole session-browsing surface.
     *
     * It is deliberately a single stable component: the slot renderer keeps one
     * instance for the registration's lifetime, and every live value it renders
     * arrives as a prop bound by the renderer (`use*` hooks) or by this
     * registration's `inject` face (actions).
     *
     * @param {object} props - owner share, standard hooks, injected actions and copy.
     * @returns {object} the browsing region.
     */
    /* ------------------------------------------------------------------ *
     * The region: state, derivations, and the rendered tree.
     * ------------------------------------------------------------------ */

    function SessionManagerRegion(props) {
      const {
        wide, expandSidebar, useSessions, useWorkspaces, useSessionStatus, useJobs, t,
        useSectionScroller, useContextMenu,
        open, startSession, pinSession, unpinSession, archiveSession, unarchiveSession,
        renameSession, renameWorkspace, forkSession, insertSessionBefore, insertWorkspaceBefore, copyText,
        pickDirectory, createWorkspace, searchSessions, useNotice, clearNotice,
        setPriority, setPriorities, priorityStore, folderStore, folderActions, watchRows,
        archiveMany, setTakeover, reportNotice, pinSessionAsync, unpinSessionAsync,
        workspaceArchiveStore, setWorkspaceArchived, uiStateStore, uiStateActions,
        appearanceSource, nativeOpenSource, revealWorkspacePath,
      } = props

      const sectionScroller = (typeof useSectionScroller === 'function' ? useSectionScroller : useNoopSectionScroller)()
      const { getTriggerProps: getContextMenuTriggerProps } = (typeof useContextMenu === 'function' ? useContextMenu : useNoopContextMenu)()

      const list = useSessions(snapshot => snapshot)
      const workspaceState = useWorkspaces(snapshot => snapshot)
      // The optional job roster: absent on a build without the job service, in which
      // case every job counter stays at zero and the rest of the region still works.
      const jobsState = useJobs(snapshot => snapshot)
      const statuses = useSessionStatus(snapshot => snapshot)
      const notice = useNotice ? useNotice(value => value) : undefined
      // Priority labels are the plugin's own state; the region subscribes to the
      // store React itself rather than asking the Host to synthesize another hook.
      const priorities = useSyncExternalStore(priorityStore.subscribe, priorityStore.getSnapshot)
      const activeUiStateStore = uiStateStore ?? FALLBACK_UI_STATE_STORE
      const uiStateSnapshot = useSyncExternalStore(activeUiStateStore.subscribe, activeUiStateStore.getSnapshot)
      const uiStateRead = useMemo(() => readUiState(uiStateSnapshot), [uiStateSnapshot])
      const uiState = uiStateRead.state
      // Workspace archiving is plugin-owned projection state: the host has no
      // workspace-level archive flag, so this store only decides which groups this
      // list draws. A newer schema is read-only, exactly like the other stores.
      const workspaceArchiveSnapshot = useSyncExternalStore(workspaceArchiveStore.subscribe, workspaceArchiveStore.getSnapshot)
      const workspaceArchiveRead = useMemo(() => readArchivedWorkspaces(workspaceArchiveSnapshot), [workspaceArchiveSnapshot])
      const archivedWorkspaceIds = useMemo(() => new Set(workspaceArchiveRead.state.workspaceIds), [workspaceArchiveRead])
      // Layout preferences are part of this plugin's Host Config, not a second
      // store: the settings page writes the accepted document and this subscription
      // paints it. A Host that never serves Config still renders the shipped values.
      const appearanceSnapshot = useSyncExternalStore(appearanceSource.subscribe, appearanceSource.getSnapshot)
      const appearance = useMemo(() => appearanceOf(appearanceSnapshot?.value), [appearanceSnapshot])
      // The configured page size is the default and the "show more" step; a
      // session with live attention still raises its own page independently.
      const pageSize = useMemo(() => pageSizeOf(appearanceSnapshot?.value), [appearanceSnapshot])
      const nativeOpenSnapshot = useSyncExternalStore(nativeOpenSource.subscribe, nativeOpenSource.getSnapshot)
      const canRevealWorkspace = nativeOpenSnapshot.available === true
      const folderSnapshot = useSyncExternalStore(folderStore.subscribe, folderStore.getSnapshot)
      const folderRead = useMemo(() => readFolderState(folderSnapshot), [folderSnapshot])
      const folderReadonly = folderRead.mode === 'readonly'
      // Component-level failures are reported through the same notice channel the
      // injected actions use, so a rejected pick/create is never silent.
      const reportFailure = props.reportFailure ?? (() => {})
      const updateUiState = useCallback((patch) => {
        if (typeof uiStateActions?.update === 'function') return uiStateActions.update(patch)
        const raw = activeUiStateStore.getSnapshot()
        const read = readUiState(raw)
        if (read.mode === 'readonly') return false
        const next = patchUiState(read.state, patch)
        if (next === read.state) return false
        activeUiStateStore.set?.(next)
        return true
      }, [activeUiStateStore, uiStateActions])
      const readLatestUiState = useCallback(
        () => readUiState(activeUiStateStore.getSnapshot()).state,
        [activeUiStateStore],
      )
      const orderBy = uiState.orderBy
      const archivedFilter = uiState.archivedFilter
      const groupBy = uiState.groupBy
      const projectsCollapsed = uiState.projectsCollapsed
      const pinnedCollapsed = uiState.pinnedCollapsed
      const collapsed = uiState.collapsed
      const folderCollapsed = uiState.folderCollapsed
      const pages = uiState.pages
      const priorityFilter = useMemo(() => new Set(uiState.priorityFilter), [uiState.priorityFilter])
      const setOrderBy = useCallback(next => updateUiState({
        orderBy: typeof next === 'function' ? next(readLatestUiState().orderBy) : next,
      }), [readLatestUiState, updateUiState])
      const setArchivedFilter = useCallback(next => updateUiState({
        archivedFilter: typeof next === 'function' ? next(readLatestUiState().archivedFilter) : next,
      }), [readLatestUiState, updateUiState])
      const setGroupBy = useCallback(next => updateUiState({
        groupBy: typeof next === 'function' ? next(readLatestUiState().groupBy) : next,
      }), [readLatestUiState, updateUiState])
      const setProjectsCollapsed = useCallback(next => updateUiState({
        projectsCollapsed: typeof next === 'function' ? next(readLatestUiState().projectsCollapsed) : next,
      }), [readLatestUiState, updateUiState])
      const setPinnedCollapsed = useCallback(next => updateUiState({
        pinnedCollapsed: typeof next === 'function' ? next(readLatestUiState().pinnedCollapsed) : next,
      }), [readLatestUiState, updateUiState])
      const setCollapsed = useCallback(next => updateUiState({
        collapsed: typeof next === 'function' ? next(readLatestUiState().collapsed) : next,
      }), [readLatestUiState, updateUiState])
      const setFolderCollapsed = useCallback(next => updateUiState({
        folderCollapsed: typeof next === 'function' ? next(readLatestUiState().folderCollapsed) : next,
      }), [readLatestUiState, updateUiState])
      const setPages = useCallback(next => updateUiState({
        pages: typeof next === 'function' ? next(readLatestUiState().pages) : next,
      }), [readLatestUiState, updateUiState])
      const setPriorityFilter = useCallback((next) => {
        const current = new Set(readLatestUiState().priorityFilter)
        const resolved = typeof next === 'function' ? next(current) : next
        updateUiState({ priorityFilter: resolved instanceof Set ? [...resolved] : resolved })
      }, [readLatestUiState, updateUiState])

      const [viewOpen, setViewOpen] = useState(false)
      // While a pin reorder runs the block shows its target order: the Host applies
      // the change one write at a time, and the intermediate orders are not states
      // the user asked for. The override is transient — the Host order ends up
      // identical, and the override is dropped as soon as the writes settle.
      const [pinPlan, setPinPlan] = useState(null)
      // Transient flat queue panel for waiting/unread sessions ("Needs you").
      const [attentionOpen, setAttentionOpen] = useState(false)
      // The workspace-archive view is the restore surface: it lists what the plugin
      // currently hides, so archiving never becomes a one-way door.
      const [workspaceArchiveView, setWorkspaceArchiveView] = useState(false)
      // One entry point for the actions a takeover list would otherwise redraw one
      // by one: search, archive, and the view switches. ⌘K / Ctrl+K opens it.
      const [paletteOpen, setPaletteOpen] = useState(false)
      // Bulk selection is scoped to one workspace: a transfer target is a folder
      // of that workspace, so selecting across workspaces could not name one.
      const [bulk, setBulk] = useState(null)
      const [bulkMenuOpen, setBulkMenuOpen] = useState(false)
      // Archiving a selection is a clear-out action with no inline undo, so it asks
      // first: the modal is the one place that can say how many rows will leave.
      const [bulkConfirm, setBulkConfirm] = useState(null)
      // Hiding a whole workspace is a clear-out action too; ask before it leaves,
      // and name how many sessions in it are currently active or asking for input.
      const [workspaceArchiveConfirm, setWorkspaceArchiveConfirm] = useState(null)
      // The folder currently under a dragged row, painted as a drop target.
      const [folderDrop, setFolderDrop] = useState(null)
      // The folder a drag would reorder against (painted as a before/after rule).
      const [folderHint, setFolderHint] = useState(null)
      const [folderDialog, setFolderDialog] = useState(null)
      const [drag, setDrag] = useState(null)
      const [dropTarget, setDropTarget] = useState(null)
      const [groupDrag, setGroupDrag] = useState(null)
      const [groupDrop, setGroupDrop] = useState(null)
      const [rename, setRename] = useState(null)

      const byId = list?.byId || {}
      const currentId = useMemo(() => {
        const found = Object.values(byId).find(row => (row.retainedBy?.mainView ?? 0) > 0)
        return found?.id
      }, [byId])

      const { children, rollup } = useMemo(() => buildRollup(list, jobsState), [list, jobsState])
      // Per snapshot, so a memoised row only re-renders when its own entries change.
      const subagentIndex = useMemo(() => {
        const index = new Map()
        for (const parentId of children.keys()) {
          const entries = subagentEntries(list, children, parentId)
          if (entries.length > 0) index.set(parentId, entries)
        }
        return index
      }, [list, children])
      const modelIndex = useMemo(() => {
        const index = new Map()
        for (const id of Object.keys(list?.byId || {})) {
          const selection = modelSelectionOf(list, id)
          if (selection !== undefined) index.set(id, selection)
        }
        return index
      }, [list])

      // One status object per session per (rollup, statuses) generation. Rows are
      // memoised and the region reads status in several derivations, so the identity
      // has to be stable across renders that changed neither input.
      const statusCache = useMemo(() => {
        const cache = new Map()
        for (const id of list?.ids || []) cache.set(id, statusOf(id, { rollup, statusSnapshot: statuses }))
        return cache
      }, [list, rollup, statuses])
      const statusOfId = useCallback(
        (id) => statusCache.get(id) ?? statusOf(id, { rollup, statusSnapshot: statuses }),
        [rollup, statusCache, statuses],
      )

      const workspaces = workspaceState?.items || []
      const expandedKeys = useMemo(
        () => workspaces.map(workspace => String(workspace.workspaceId)).filter(key => collapsed[key] !== true).concat(collapsed[''] !== true ? [''] : []),
        [workspaces, collapsed],
      )

      const tree = useMemo(() => computeGroups({
        list,
        workspaces,
        orderBy,
        archivedFilter,
        pinnedSessionIds: workspaceState?.pinnedSessionIds || [],
        archivedSessionIds: workspaceState?.archivedSessionIds || [],
        currentId,
        expandedKeys,
        archivedWorkspaceIds,
        labels: { ungrouped: t('section.ungrouped') },
      }), [list, workspaces, orderBy, archivedFilter, workspaceState, currentId, expandedKeys, archivedWorkspaceIds, t])

      // Priority filtering is applied first, so the attention count reflects what
      // the user is actually looking at. Then “needs you” derives from that same
      // visible set, never from the whole roster: an archived session, a session in
      // an archived workspace, or one hidden by the priority filter must not raise
      // the chip count or the row count.
      const priorityFilteredTree = useMemo(() => {
        if (priorityFilter.size === 0) return tree
        const keep = (id) => {
          const level = priorityLevel(priorities?.[id])
          return level !== undefined && priorityFilter.has(level)
        }
        return {
          ...tree,
          pinned: tree.pinned.filter(keep),
          groups: tree.groups
            .map(group => ({ ...group, sessions: group.sessions.filter(keep) }))
            .filter(group => group.sessions.length > 0),
        }
      }, [tree, priorityFilter, priorities])
      const visibleBaseIds = useMemo(
        () => [...priorityFilteredTree.pinned, ...priorityFilteredTree.groups.flatMap(group => group.sessions)],
        [priorityFilteredTree],
      )

      // A session that needs attention must never be hidden behind a page. Both
      // sets below read the visible base, so the page guard and the chip count
      // agree with the rows they belong to.
      const attention = useMemo(() => {
        const busy = new Set()
        for (const id of visibleBaseIds) {
          if (statusOfId(id).dot !== DOT.IDLE) busy.add(id)
        }
        return busy
      }, [visibleBaseIds, rollup, statuses])

      // “Needs you” is the two states a person has to act on (pending approval /
      // plan / answer first, then finished unread, each ordered by recency).
      const needsAttention = useMemo(() => {
        const pending = []
        const unread = []
        for (const id of visibleBaseIds) {
          const dot = statusOfId(id).dot
          if (dot === DOT.PENDING) pending.push(id)
          else if (dot === DOT.UNREAD) unread.push(id)
        }
        return [
          ...orderByRecency([...new Set(pending)], list.byId),
          ...orderByRecency([...new Set(unread)], list.byId),
        ]
      }, [visibleBaseIds, list.byId, rollup, statuses])
      const hasPendingAttention = useMemo(
        () => needsAttention.some(id => statusOfId(id).pending !== undefined),
        [needsAttention, statusCache, statuses],
      )

      // Grouping is a presentation choice over the filtered tree, never a second
      // list: “by priority” regroups the same rows into P1 → P4 (+ unlabelled).
      const displayTree = useMemo(() => {
        if (groupBy !== 'priority') return priorityFilteredTree
        const buckets = PRIORITY.map(level => ({ key: `level:${level}`, level, label: t(`priority.${level}`), sessions: [] }))
        const unlabelled = []
        for (const id of [...priorityFilteredTree.pinned, ...priorityFilteredTree.groups.flatMap(group => group.sessions)]) {
          const level = priorityLevel(priorities?.[id])
          const bucket = level === undefined ? undefined : buckets.find(candidate => candidate.level === level)
          if (bucket) bucket.sessions.push(id)
          else unlabelled.push(id)
        }
        const groups = buckets.filter(bucket => bucket.sessions.length > 0).map(bucket => ({
          key: bucket.key,
          label: bucket.label,
          cwd: undefined,
          sessions: bucket.sessions,
        }))
        if (unlabelled.length > 0) groups.push({ key: 'level:none', label: t('section.unmarked'), cwd: undefined, sessions: unlabelled })
        // Pinned rows are part of the level buckets above: a second pinned block
        // would list the same row twice under a different heading.
        return { ...priorityFilteredTree, pinned: [], groups }
      }, [priorityFilteredTree, groupBy, priorities, t])

      // One visibility set for every session surface after filtering. The command
      // palette is a second list seat, not a second source of truth: local rows and
      // host-search hits both pass through this set, so archiving a workspace or
      // filtering by attention/priority hides the same sessions everywhere.
      const visibleSessionIds = useMemo(() => new Set([
        ...displayTree.pinned,
        ...displayTree.groups.flatMap(group => group.sessions),
      ]), [displayTree])

      const workspaceOf = useMemo(() => workspaceOfSession(workspaces), [workspaces])
      // The workspace holding the open session keeps its archive seat disabled: the
      // row being read must not disappear underneath the user.
      const currentWorkspaceId = useMemo(
        () => (currentId === undefined ? undefined : workspaceOf.get(currentId)),
        [currentId, workspaceOf],
      )
      // The archive list is the restore surface. A workspace deleted on the host
      // keeps its id here, so orphans are listed too and remain removable — editing
      // plugin storage by hand is not a recovery path.
      const archivedWorkspaces = useMemo(() => {
        const known = new Set(workspaces.map(workspace => workspace.workspaceId))
        return {
          items: workspaces.filter(workspace => archivedWorkspaceIds.has(workspace.workspaceId)),
          orphans: [...archivedWorkspaceIds].filter(id => !known.has(id)),
        }
      }, [workspaces, archivedWorkspaceIds])
      const workspaceMembers = useMemo(
        () => new Map(workspaces.map(workspace => [workspace.workspaceId, workspace.sessionIds || []])),
        [workspaces],
      )
      const workspaceReady = workspaceState?.phase === 'ready' && workspaceState?.state !== 'loading'
      const folderEntries = useMemo(() => {
        const entries = new Map()
        for (const workspace of workspaces) entries.set(workspace.workspaceId, foldersOf(folderRead.state, workspace.workspaceId))
        return entries
      }, [workspaces, folderRead.state])
      const folderViews = useMemo(
        () => folderReadonly
          ? {}
          : buildFolderViews({ groups: displayTree.groups, state: folderRead.state }),
        [folderReadonly, displayTree, folderRead.state],
      )

      // Membership never changes here, only order, so a plain reordering is enough.
      const pinnedOrder = useMemo(() => {
        if (pinPlan === null) return displayTree.pinned
        const known = new Set(displayTree.pinned)
        return [...pinPlan.filter(id => known.has(id)), ...displayTree.pinned.filter(id => !pinPlan.includes(id))]
      }, [pinPlan, displayTree.pinned])

      const archivedSet = useMemo(() => new Set(workspaceState?.archivedSessionIds || []), [workspaceState])
      const pinnedSet = useMemo(() => new Set(workspaceState?.pinnedSessionIds || []), [workspaceState])

      /**
       * Reorder the pinned block through pin/unpin.
       *
       * The registry's pin set is prepend-on-pin with no move operation, so the
       * block is reordered by rewriting the part that differs — see
       * {@link pinRepinPlan}. The block shows the wanted order while the writes run,
       * because the Host passes through orders nobody asked for on the way.
       *
       * @param {string[]} order - pinned ids in Host order.
       * @param {string} sessionId - the moved id.
       * @param {object} input - `{ targetId, half }` or `{ direction }`.
       * @returns {Promise<void>} resolves when the Host has been told.
       */
      const reorderPinned = useCallback(async (order, sessionId, input) => {
        const desired = reorderTo({ order, movingId: sessionId, ...input })
        if (desired === undefined) return
        const plan = pinRepinPlan(order, desired)
        if (plan.toUnpin.length === 0) return
        // The registry refuses to pin an archived session, and a plan that touches
        // one cannot be expressed at all: refuse it whole rather than half-apply it.
        const blocked = [...new Set([...plan.toUnpin, ...plan.toPin])].filter(id => archivedSet.has(id))
        if (blocked.length > 0) {
          reportFailure(new Error(`${t('notice.pinArchived')}${blocked.join(', ')}`))
          return
        }
        setPinPlan(desired)
        // The Host has no move for pins, so a reorder is unpin + re-pin. Each write
        // is awaited; if one fails, every session this plan unpinned and did not
        // re-pin is pinned back (in its original order), so a failure can shuffle
        // the block but never drop a pin.
        const unpin = typeof unpinSessionAsync === 'function' ? unpinSessionAsync : unpinSession
        const pin = typeof pinSessionAsync === 'function' ? pinSessionAsync : pinSession
        const unpinned = []
        const repinned = new Set()
        try {
          for (const id of plan.toUnpin) { await unpin(id); unpinned.push(id) }
          for (const id of plan.toPin) { await pin(id); repinned.add(id) }
        } catch (error) {
          const missing = order.filter(id => unpinned.includes(id) && !repinned.has(id))
          for (const id of [...missing].reverse()) {
            try { await pin(id) } catch { /* reported below */ }
          }
          reportFailure(error)
        } finally {
          setPinPlan(null)
        }
      }, [archivedSet, pinSession, pinSessionAsync, reportFailure, t, unpinSession, unpinSessionAsync])

      const move = useCallback((accountId, order, sessionId, direction) => {
        if (accountId === PINNED_KEY) {
          void reorderPinned(order, sessionId, { direction })
          return
        }
        const anchor = moveAnchor({ order, movingId: sessionId, direction })
        if (anchor === undefined) return
        if (!accountId) return // the ungrouped bucket has no durable host account
        void insertSessionBefore(accountId, sessionId, anchor ?? undefined)
      }, [insertSessionBefore, reorderPinned])

      const addWorkspace = useCallback(async () => {
        // The host picker is a service call, so this works even though the region
        // owns the rendering: `pickDirectory` resolves the deployment's chooser
        // (native dialog or the in-app browser) without going through a slot.
        const path = await pickDirectory()
        if (path === null || path === undefined || path === '') return // cancelled
        await createWorkspace({ path })
      }, [createWorkspace, pickDirectory])

      const workspaceLabelBySession = useMemo(() => workspaceLabels(workspaces), [workspaces])
      const workspacePathBySession = useMemo(() => workspacePaths(workspaces), [workspaces])

      // Per-folder paging. The same derivation the workspace block uses, keyed by
      // the folder section key so a folder's page never collides with a workspace's.
      const folderPageProps = (key, sessions) => {
        const required = requiredPageLimit(sessions, attention, currentId)
        const stored = pages[key] ?? pageSize
        const limit = Math.max(stored, pageSize, required)
        return {
          pageLimit: limit,
          pageRequired: required,
          pageExpanded: limit > pageSize,
          onShowMore: () => setPages((state) => {
            const nextRequired = requiredPageLimit(sessions, attention, currentId)
            const effective = Math.max(state[key] ?? pageSize, pageSize, nextRequired)
            const hidden = sessions.length - pageRows(sessions, effective, nextRequired).visible.length
            return { ...state, [key]: nextPageLimit(effective, hidden, pageSize) }
          }),
          onCollapsePage: () => setPages((state) => {
            const next = { ...state }
            delete next[key]
            return next
          }),
        }
      }

      const folderMenuAction = useCallback((workspaceId, section, action) => {
        if (action === 'rename') {
          setFolderDialog({ mode: 'rename', workspaceId, folderId: section.id, name: section.name })
          return
        }
        if (action === 'delete') {
          const entry = folderEntries.get(workspaceId)
          const count = Object.values(entry?.assign ?? {}).filter(folderId => folderId === section.id).length
          setFolderDialog({ mode: 'delete', workspaceId, folderId: section.id, name: section.name, count })
          return
        }
        if (action === 'up' || action === 'down') folderActions.move(workspaceId, section.id, action)
      }, [folderActions, folderEntries])

      const openCreateFolder = (workspaceId) => {
        if (typeof workspaceId !== 'string' || workspaceId === '') return
        setFolderDialog({ mode: 'create', workspaceId, name: '' })
      }

      const submitFolderDialog = useCallback((request, name) => {
        const workspaceId = request.workspaceId
        const options = { memberIds: workspaceMembers.get(workspaceId), ready: workspaceReady }
        if (request.mode === 'create') {
          const id = folderActions.create(workspaceId, name, { ...options, sessionId: request.sessionId })
          if (id === undefined) return false
        } else if (request.mode === 'rename') {
          if (folderActions.rename(workspaceId, request.folderId, name) === false) return false
        } else if (request.mode === 'delete') {
          folderActions.remove(workspaceId, request.folderId)
        }
        setFolderDialog(null)
        return true
      }, [folderActions, setFolderDialog, workspaceMembers, workspaceReady])

      const moveGroup = useCallback((order, movingId, target) => {
        const anchor = moveAnchor({ order, movingId, targetId: target.key, half: target.half })
        // `''` is the ungrouped bucket, which has no host registration to move.
        if (anchor === undefined || movingId === '' || anchor === '') return
        void insertWorkspaceBefore(movingId, anchor ?? undefined)
      }, [insertWorkspaceBefore])

      const drop = useCallback((accountId, order, movingId, target) => {
        if (accountId === PINNED_KEY) {
          void reorderPinned(order, movingId, { targetId: target.id, half: target.half })
          return
        }
        const anchor = moveAnchor({ order, movingId, targetId: target.id, half: target.half })
        if (anchor === undefined || !accountId) return
        void insertSessionBefore(accountId, movingId, anchor ?? undefined)
      }, [insertSessionBefore, reorderPinned])

      const selectAction = useCallback((action, sessionId, accountId, order) => {
        if (action.startsWith('folder:')) {
          const workspaceId = workspaceOf.get(sessionId)
          if (!workspaceId) return
          const target = action.slice('folder:'.length)
          if (target === 'readonly') return
          if (target === 'new') {
            const entry = folderEntries.get(workspaceId)
            if (folderReadonly || (entry?.folders.length ?? 0) >= FOLDER_MAX_PER_WORKSPACE) return
            setFolderDialog({ mode: 'create', workspaceId, sessionId })
            return
          }
          folderActions.assign(workspaceId, sessionId, target === 'none' ? null : target, {
            memberIds: workspaceMembers.get(workspaceId), ready: workspaceReady,
          })
          return
        }
        if (action.startsWith('priority:')) {
          setPriority(sessionId, action.slice('priority:'.length))
          return
        }
        if (action === 'rename') {
          setRename({
            kind: 'session',
            sessionId,
            title: String(byId[sessionId]?.displayTitle || byId[sessionId]?.title || sessionId),
          })
          return
        }
        if (action === 'moveUp' || action === 'moveDown') {
          move(accountId, order, sessionId, action === 'moveUp' ? 'up' : 'down')
          return
        }
        if (action === 'copyId') { void copyText(sessionId); return }
        if (action === 'copyCwd') {
          const cwd = byId[sessionId]?.cwd
          if (cwd) void copyText(cwd)
          return
        }
        if (action === 'copyWorkspacePath') {
          const path = workspacePathBySession.get(sessionId)
          if (path) void copyText(path)
          return
        }
        if (action === 'revealWorkspace') {
          const path = workspacePathBySession.get(sessionId)
          if (path) revealWorkspacePath(path)
          return
        }
        if (action === 'pin') { void pinSession(sessionId); return }
        if (action === 'unpin') { void unpinSession(sessionId); return }
        if (action === 'fork') { void forkSession(sessionId); return }
        if (action === 'archive') { void archiveSession(sessionId); return }
        if (action === 'unarchive') { void unarchiveSession(sessionId); return }
      }, [archiveSession, byId, copyText, folderActions, folderEntries, folderReadonly, forkSession, move,
        pinSession, revealWorkspacePath, setPriority, unpinSession, unarchiveSession,
        workspaceMembers, workspaceOf, workspacePathBySession, workspaceReady])

      const startBulk = useCallback((workspaceId) => {
        setBulk({ workspaceId, selected: new Set() })
      }, [])

      const toggleBulk = useCallback((sessionId) => {
        setBulk((current) => {
          if (current === null) return current
          const selected = new Set(current.selected)
          if (selected.has(sessionId)) selected.delete(sessionId)
          else selected.add(sessionId)
          return { ...current, selected }
        })
      }, [])

      const leaveBulk = useCallback(() => setBulk(null), [])

      // Filing a selection is one workspace write, then the mode stays open with an
      // empty selection so several passes are cheap.
      const moveBulkTo = useCallback((folderId) => {
        if (bulk === null || bulk.selected.size === 0) return
        const ids = [...bulk.selected]
        const workspaceId = bulk.workspaceId
        folderActions.assignMany(workspaceId, ids, folderId === FOLDER_UNFILED ? null : folderId, {
          ready: workspaceReady,
          memberIds: workspaceMembers.get(workspaceId),
        })
        const name = folderId === FOLDER_UNFILED
          ? t('folders.unfiled')
          : folderEntries.get(workspaceId)?.folders.find(folder => folder.id === folderId)?.name
        if (name) reportNotice?.(t('notice.filedMany', { n: ids.length, name }))
        setBulk({ workspaceId, selected: new Set() })
      }, [bulk, folderActions, folderEntries, reportNotice, t, workspaceMembers, workspaceReady])

      const selectAllInBulk = useCallback(() => {
        if (bulk === null) return
        const group = tree.groups.find(candidate => candidate.workspaceId === bulk.workspaceId)
        setBulk({ workspaceId: bulk.workspaceId, selected: new Set(group?.sessions ?? []) })
      }, [bulk, tree])

      // Per-row callbacks are stable: a memoised row must not re-render because its
      // parent produced a new closure for the same behaviour.
      const handleDragOverRow = useCallback((next) => setDropTarget((current) => {
        if (next === null || next === undefined) return current === null ? current : null
        return current && current.sessionId === next.sessionId && current.half === next.half ? current : next
      }), [])

      // A multi-selection cannot be expressed as a single-row insertion: it paints
      // no line and clears the marker state a row drag would otherwise keep.
      const handleDragOverMulti = useCallback(() => {
        pointerGesture.targetId = null
        pointerGesture.half = null
        setDropTarget(null)
      }, [])

      const handleDragEnd = useCallback((move) => {
        if (move !== null && move !== undefined) drop(move.accountId, move.order, move.id, move.target)
        setDrag(null)
        setDropTarget(null)
        setFolderDrop(null)
      }, [drop])

      const handleFolderOver = useCallback((folderId) => setFolderDrop(folderId), [])
      const handleToggleSelect = useCallback((sessionId) => toggleBulk(sessionId), [toggleBulk])

      // Bulk state is read at drop time from a ref: one stable callback serves every
      // row without freezing the selection it was created under.
      const bulkRef = useRef(bulk)
      bulkRef.current = bulk
      const filingRef = useRef(null)
      filingRef.current = { folderActions, folderEntries, workspaceMembers, workspaceReady, t, reportNotice }
      const handleAssignFolder = useCallback((folderId) => {
        const sessionId = pointerGesture.id
        const workspaceId = pointerGesture.accountId
        if (!sessionId || !workspaceId) return
        const current = filingRef.current
        const bulkNow = bulkRef.current
        const selected = bulkNow !== null && bulkNow.workspaceId === workspaceId ? [...bulkNow.selected] : []
        const multi = selected.includes(sessionId) && selected.length > 1
        const target = folderId === FOLDER_UNFILED ? null : folderId
        const options = { ready: current.workspaceReady, memberIds: current.workspaceMembers.get(workspaceId) }
        if (multi) {
          current.folderActions.assignMany(workspaceId, selected, target, options)
          setBulk({ workspaceId, selected: new Set() })
        } else {
          current.folderActions.assign(workspaceId, sessionId, target, options)
        }
        const name = folderId === FOLDER_UNFILED
          ? current.t('folders.unfiled')
          : current.folderEntries.get(workspaceId)?.folders.find(folder => folder.id === folderId)?.name
        if (name) {
          current.reportNotice?.(multi
            ? current.t('notice.filedMany', { n: selected.length, name })
            : current.t('notice.filed', { name }))
        }
      }, [])

      // Folder options are per workspace+session; caching them keeps the per-row
      // object identity stable while folders and assignments are unchanged.
      const folderOptionsCache = useMemo(() => {
        const cache = new Map()
        for (const [workspaceId, entry] of folderEntries) {
          for (const sessionId of workspaceMembers.get(workspaceId) || []) {
            cache.set(`${workspaceId}:${sessionId}`, {
              current: entry.assign[sessionId] ?? null,
              folders: entry.folders,
              readonly: folderReadonly,
              canCreate: !folderReadonly && entry.folders.length < FOLDER_MAX_PER_WORKSPACE,
            })
          }
        }
        return cache
      }, [folderEntries, folderReadonly, workspaceMembers])

      // Row elements by session id: the region scrolls the opened session into view
      // without querying DOM.
      const rowElements = useMemo(() => new Map(), [])
      const registerRow = useCallback((id, element) => {
        if (element) rowElements.set(id, element)
        else rowElements.delete(id)
      }, [rowElements])
      const renderRow = useCallback((sessionId, accountId, accountOrder, layout = {}) => {
        const {
          flat = false, pinnedSection = false,
          selectable = false, onToggleSelect, toggleLabel,
          groupedByPriority = false, folderScope,
          workspaceLabel, onOpenOverride,
        } = layout
        const summary = byId[sessionId]
        if (!summary) return null
        const workspaceId = workspaceOf.get(sessionId)
        const folderOptions = workspaceId === undefined
          ? undefined
          : folderOptionsCache.get(`${workspaceId}:${sessionId}`)
        const scope = typeof accountId === 'string' && accountId !== ''
          ? `${accountId}:${folderScope ?? ''}`
          : undefined
        // A bulk selection never leaves its workspace: rows elsewhere are not
        // selectable, so a transfer can only ever name one folder.
        const bulkActive = bulk !== null && typeof accountId === 'string' && bulk.workspaceId === accountId
        // Dragging one selected row drags the whole selection: an insertion between
        // single rows cannot express that, so only folder targets are honoured.
        const bulkMulti = bulkActive && bulk.selected.has(sessionId) && bulk.selected.size > 1
        return h(SessionRowCell, {
          key: sessionId,
          sessionId,
          summary,
          status: statusCache.get(sessionId) ?? statusOfId(sessionId),
          accountId,
          accountOrder,
          currentId,
          archived: archivedSet.has(sessionId),
          pinned: pinnedSet.has(sessionId),
          t,
          dragging: drag?.sessionId === sessionId,
          dropHalf: dropTarget?.sessionId === sessionId ? dropTarget.half : null,
          bulkMulti,
          model: modelIndex.get(sessionId),
          subagents: subagentIndex.get(sessionId),
          registerRow,
          getContextMenuTriggerProps,
          onDragStart: setDrag,
          // `dragover` fires continuously: only a *changed* cell may re-render.
          // A pointer stream is continuous: only a *changed* cell may re-render.
          // A multi-drag paints no insertion line at all: the drop is a folder.
          onDragOverRow: bulkMulti ? handleDragOverMulti : handleDragOverRow,
          onDragEnd: handleDragEnd,
          onOpen: onOpenOverride ?? open,
          onSelectAction: selectAction,
          onMove: move,
          // The pinned block leads the region but its order is the host's pin set,
          // which exposes no move operation; ungrouped rows have no account either.
          canReorder: onOpenOverride !== undefined ? false : (typeof accountId === 'string' && accountId !== ''),
          priority: priorityLevel(priorities?.[sessionId]),
          // Hover-only: the owning workspace for rows grouped under its header, and
          // for the pinned / priority blocks that span workspaces.
          workspaceLabel,
          workspaceHint: workspaceLabelBySession.get(sessionId),
          workspacePath: workspacePathBySession.get(sessionId),
          canReveal: canRevealWorkspace,
          flat,
          pinnedSection,
          selectable: bulkActive ? true : selectable,
          selected: bulkActive ? bulk.selected.has(sessionId) : false,
          onToggleSelect: bulkActive ? handleToggleSelect : onToggleSelect,
          toggleLabel: bulkActive ? t('bulk.selectMode') : toggleLabel,
          groupedByPriority,
          folderOptions,
          scope,
          onFolderOver: folderOptions === undefined ? undefined : handleFolderOver,
          onAssignFolder: folderOptions === undefined ? undefined : handleAssignFolder,
        })
      // `priorities` belongs here: without it the memoised renderer kept writing the
      // labels it saw when it was created, so a new P1–P4 choice only showed up after
      // something else rebuilt the rows.
      }, [archivedSet, bulk, byId, currentId, drag, dropTarget, folderOptionsCache, getContextMenuTriggerProps,
        handleAssignFolder, modelIndex, registerRow, subagentIndex,
        handleDragEnd, handleDragOverMulti, handleDragOverRow, handleFolderOver, handleToggleSelect, move, open,
        canRevealWorkspace, pinnedSet, priorities, selectAction, statusCache, statusOfId, t,
        workspaceLabelBySession, workspacePathBySession, workspaceOf])

      // Priority view: the same rows, grouped by the label they carry. Order inside a
      // ⌘K / Ctrl+K is a window shortcut, so it is subscribed once and removed on
      // cleanup: no listener survives the region, exactly like the drag gestures.
      useEffect(() => {
        const onKeyDown = (event) => {
          if (!(event.metaKey || event.ctrlKey) || String(event.key).toLowerCase() !== 'k') return
          event.preventDefault()
          setPaletteOpen(value => !value)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [])

      const initializedCurrent = useRef(false)
      const hydratedAt = useRef(0)
      const seenWorkspaces = useRef(false)
      const revealed = useRef(null)
      const pendingScroll = useRef(null)
      const revealSession = useCallback((sessionId) => {
        const spot = locateSession({
          sessionId, pinnedOrder, groups: displayTree.groups, folderViews,
        })
        if (spot === undefined) return false
        revealed.current = sessionId
        const latest = readLatestUiState()
        const patch = {}
        if (spot.pinned && latest.pinnedCollapsed === true) patch.pinnedCollapsed = false
        if (spot.groupKey !== undefined) {
          if (latest.projectsCollapsed === true) patch.projectsCollapsed = false
          if (latest.collapsed[spot.groupKey] === true) {
            patch.collapsed = { ...latest.collapsed, [spot.groupKey]: false }
          }
        }
        if (spot.folderKey !== undefined && latest.folderCollapsed[spot.folderKey] === true) {
          patch.folderCollapsed = { ...latest.folderCollapsed, [spot.folderKey]: false }
        }
        if (Object.keys(patch).length > 0) updateUiState(patch)
        pendingScroll.current = sessionId
        return true
      }, [displayTree, folderViews, pinnedOrder, readLatestUiState, updateUiState])
      const openAndReveal = useCallback((sessionId) => {
        revealSession(sessionId)
        open(sessionId)
      }, [open, revealSession])
      const handleOpenFromAttention = useCallback((sessionId) => {
        setAttentionOpen(false)
        openAndReveal(sessionId)
      }, [openAndReveal])

      // Auto-prune deleted workspace/folder/page keys once host snapshots are ready.
      useEffect(() => {
        if (workspaces.length > 0) seenWorkspaces.current = true
        if (!workspaceReady || list?.phase !== 'ready' || typeof uiStateActions?.prune !== 'function') return
        if (workspaces.length === 0 && !seenWorkspaces.current) return
        const accounted = new Set(workspaces.flatMap(workspace => workspace.sessionIds || []))
        const hasUngrouped = (list?.ids || []).some(id => list?.byId?.[id] !== undefined && !accounted.has(id))
        const validWorkspaceKeys = new Set(workspaces.map(workspace => String(workspace.workspaceId)))
        if (hasUngrouped) validWorkspaceKeys.add('')
        const validFolderKeys = new Set()
        for (const [workspaceId, entry] of folderEntries) {
          if (!entry || entry.folders.length === 0) continue
          const wsKey = String(workspaceId)
          validFolderKeys.add(`${wsKey}:u`)
          for (const folder of entry.folders) validFolderKeys.add(`${wsKey}:f:${folder.id}`)
        }
        uiStateActions.prune(validWorkspaceKeys, validFolderKeys)
      }, [folderEntries, list?.byId, list?.ids, list?.phase, uiStateActions, workspaceReady, workspaces])

      // Items are built only while the palette is open: a profile with thousands of
      // sessions must not pay for the list on every unrelated render.
      const paletteItems = useMemo(() => {
        if (!paletteOpen) return []
        const commands = [
          {
            id: 'cmd:new',
            kind: 'command',
            label: t('palette.newSession'),
            run: () => {
              const workspaceId = currentWorkspaceId ?? workspaces[0]?.workspaceId
              if (workspaceId !== undefined) startSession(workspaceId)
            },
          },
          {
            id: 'cmd:attention',
            kind: 'command',
            label: attentionOpen ? t('palette.attentionClose') : t('palette.attentionOpen'),
            hint: needsAttention.length > 0 ? String(needsAttention.length) : undefined,
            run: () => {
              setWorkspaceArchiveView(false)
              setAttentionOpen(value => !value)
            },
          },
        ]
        // Actions on the session being read are offered only when one is open, and
        // each goes through the same host call the row menu uses — the palette is a
        // second seat for those calls, never a second implementation.
        if (currentId !== undefined) {
          const title = String(byId[currentId]?.displayTitle || byId[currentId]?.title || '')
          const pinnedNow = pinnedSet.has(currentId)
          commands.push({
            id: 'cmd:pinCurrent',
            kind: 'command',
            label: t(pinnedNow ? 'palette.unpinCurrent' : 'palette.pinCurrent'),
            hint: title,
            run: () => { void (pinnedNow ? unpinSession(currentId) : pinSession(currentId)) },
          })
          commands.push({
            id: 'cmd:archiveCurrent',
            kind: 'command',
            label: t('palette.archiveCurrent'),
            hint: title,
            run: () => { void archiveSession(currentId) },
          })
          commands.push({
            id: 'cmd:copyCurrentId',
            kind: 'command',
            label: t('palette.copyCurrentId'),
            run: () => { void copyText(currentId) },
          })
        }
        const sessions = Object.values(byId)
          .filter(row => row && visibleSessionIds.has(row.id))
          .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
          .slice(0, 200)
          .map(row => ({
            id: `session:${row.id}`,
            kind: 'session',
            label: String(row.displayTitle || row.title || row.id),
            hint: workspaceLabelBySession.get(row.id),
            run: () => openAndReveal(row.id),
          }))
        return [...commands, ...sessions]
      }, [paletteOpen, byId, workspaces, currentId, currentWorkspaceId, t, archiveSession, openAndReveal, startSession,
        pinSession, unpinSession, copyText, pinnedSet, workspaceLabelBySession, visibleSessionIds, attentionOpen, needsAttention.length])
      // Opening a session from anywhere (a system notification, search, a link)
      // unfolds the blocks that hide its row and scrolls it into view. Do not
      // overwrite persisted collapsed state on initial hydration/mount.
      useEffect(() => {
        if (!initializedCurrent.current) {
          if (!workspaceReady || list?.phase !== 'ready') return
          initializedCurrent.current = true
          hydratedAt.current = Date.now()
          revealed.current = currentId ?? null
          return
        }
        if (currentId === undefined || revealed.current === currentId) return
        if (revealed.current === null && Date.now() - hydratedAt.current < 1500) {
          revealed.current = currentId
          return
        }
        revealSession(currentId)
      }, [currentId, workspaceReady, list?.phase, revealSession])
      useEffect(() => {
        const target = pendingScroll.current
        if (target === null) return
        const element = rowElements.get(target)
        if (!element) return
        pendingScroll.current = null
        element.scrollIntoView?.({ block: 'nearest' })
      })
      // The Host keeps a job roster only for sessions a surface asked to watch, so
      // the region subscribes on behalf of the rows that are actually on screen.
      // A row hidden behind a fold or a page is not watched: a stream per session in
      // every collapsed project would be a lot of traffic for pixels nobody sees.
      const visibleIds = useMemo(() => {
        const ids = []
        if (!wide || workspaceArchiveView) return ids
        if (attentionOpen) return needsAttention
        if (pinnedOrder.length > 0 && !pinnedCollapsed) ids.push(...pinnedOrder)
        if (projectsCollapsed) return ids
        for (const group of displayTree.groups) {
          if (collapsed[group.key] === true) continue
          const view = folderViews[group.key]
          if (view) {
            for (const section of view.sections) {
              if (folderCollapsed[section.key] === true) continue
              const required = requiredPageLimit(section.sessions, attention, currentId)
              const limit = Math.max(pages[section.key] ?? pageSize, pageSize, required)
              ids.push(...pageRows(section.sessions, limit, required).visible)
            }
            continue
          }
          // The page a block shows is max(stored limit, attention requirement), the
          // same derivation its rows and its "show more" control use.
          const required = requiredPageLimit(group.sessions, attention, currentId)
          const limit = Math.max(pages[group.key] ?? pageSize, pageSize, required)
          ids.push(...pageRows(group.sessions, limit, required).visible)
        }
        return ids
      }, [attention, attentionOpen, collapsed, currentId, folderCollapsed, folderViews, needsAttention, pageSize, pages, pinnedCollapsed, pinnedOrder, projectsCollapsed, displayTree, wide, workspaceArchiveView])

      // The key rather than the array: `children` is rebuilt with every snapshot,
      // so depending on the array would re-open every stream on every job tick.
      const watchKey = useMemo(
        () => watchTargets(visibleIds, children).join('\u0000'),
        [children, visibleIds],
      )
      const jobsReady = jobsState !== undefined
      useEffect(() => {
        if (!jobsReady || typeof watchRows !== 'function' || watchKey === '') return undefined
        const releases = []
        for (const id of watchKey.split('\u0000')) {
          const release = watchRows(id)
          if (typeof release === 'function') releases.push(release)
        }
        return () => {
          for (const release of releases) {
            try { release() } catch { /* the service may already be gone */ }
          }
        }
      }, [jobsReady, watchKey, watchRows])

      // The body of a workspace that has folders: one collapsible section per
      // folder, then Unfiled when it still has rows. There is no chip row; the
      // section headers are the tree, so a folder name appears once.
      const folderReorderHandlers = (workspaceId) => ({
        onPointerDown: (event) => {
          // The header's own menu and toggle are controls, not drag handles.
          if (event.target?.closest?.('button, a, input, [role="menu"], [role="menuitem"]')) return
          const folderId = event.currentTarget?.closest?.('[data-dsm-folder-id]')?.getAttribute?.('data-dsm-folder-id')
          if (!folderId) return
          gestureDown('folder', folderId, event, { workspaceId, scope: `folders:${workspaceId}` })
        },
        onPointerMove: (event) => {
          if (pointerGesture.kind !== 'folder') return
          gestureMove('folder', event, 'data-dsm-folder-id', (mark) => {
            const hit = mark === null ? null : elementUnder(event, 'data-dsm-folder-id')
            const sameWorkspace = hit?.getAttribute?.('data-dsm-folder-ws') === workspaceId
            setFolderHint(mark === null || !sameWorkspace ? null : { id: mark.id, half: mark.half })
          })
        },
        onPointerUp: () => {
          const hint = folderHint
          setFolderHint(null)
          gestureUp('folder', (move) => {
            if (move === null || move === undefined || hint === null) return
            folderActions.reorder(workspaceId, move.id, hint.id, hint.half === 'after' ? 'after' : 'before')
          })
        },
        onPointerCancel: () => { setFolderHint(null); gestureUp('folder', () => {}) },
      })

      const renderFolderBody = (group, view) => {
        const folders = view.sections.filter(section => section.kind === 'folder')
        return view.sections
          .filter(section => section.kind === 'folder' || section.sessions.length > 0)
          .map(section => h(FolderSection, {
            key: section.key,
            section,
            expanded: folderCollapsed[section.key] !== true,
            onToggle: key => setFolderCollapsed(state => ({ ...state, [key]: state[key] !== true })),
            marked: section.sessions.some(id => id === currentId || attention.has(id)),
            pending: section.sessions.some(id => statusOfId(id).pending !== undefined),
            folderHover: folderDrop === section.id,
            workspaceId: group.workspaceId,
            reorderHandlers: folderReorderHandlers(group.workspaceId),
            reorderHint: folderHint?.id === section.id ? folderHint.half : null,
            menu: section.kind === 'folder' ? h(FolderMenu, {
              key: `menu:${section.key}`,
              index: folders.findIndex(folder => folder.id === section.id),
              total: folders.length,
              onSelect: action => folderMenuAction(group.workspaceId, section, action),
              t,
            }) : undefined,
            renderRow: sessionId => renderRow(sessionId, group.workspaceId, section.sessions, {
              folderScope: section.id,
            }),
            ...folderPageProps(section.key, section.sessions),
            expandLabel: n => t('sessions.expand', { n }),
            collapseLabel: t('sessions.collapse'),
            t,
          }))
      }

      // Archiving a workspace writes only this plugin's projection set, but it is
      // still a clear-out action: ask first and surface how many sessions would be
      // hidden (especially running / waiting / unread ones).
      const requestArchiveWorkspace = (workspaceId) => {
        const workspace = workspaces.find(candidate => candidate.workspaceId === workspaceId)
        const memberIds = workspace?.sessionIds || workspaceMembers.get(workspaceId) || []
        const active = memberIds.filter((id) => {
          const dot = (statusCache.get(id) ?? statusOfId(id)).dot
          return dot !== DOT.IDLE
        }).length
        setWorkspaceArchiveConfirm({
          workspaceId,
          label: workspace?.title || workspace?.path || String(workspaceId),
          total: memberIds.length,
          active,
        })
      }

      const confirmArchiveWorkspace = () => {
        const request = workspaceArchiveConfirm
        if (request === null) return
        setWorkspaceArchiveConfirm(null)
        setWorkspaceArchived(request.workspaceId, true)
        if (bulk !== null && bulk.workspaceId === request.workspaceId) setBulk(null)
        reportNotice?.(t('notice.workspaceArchived', { name: request.label }))
      }

      const renderGroup = (group) => {
        const view = folderViews[group.key]
        return h(Section, {
          key: group.key || '__ungrouped__',
          sectionKey: group.key,
          workspaceId: group.workspaceId,
          label: group.label,
          path: group.cwd,
          count: undefined,
          expanded: collapsed[group.key] !== true,
          onToggle: key => setCollapsed(state => ({ ...state, [key]: state[key] !== true })),
          getContextMenuTriggerProps,
          sessions: group.sessions,
          // Priority grouping is visual only: a level bucket spans workspaces, so
          // each row must carry its own workspace identity and durable member order.
          // Falling back to group.workspaceId (undefined on level buckets) used to
          // disable drag, keyboard move and bulk selection inside that grouping.
          renderRow: (sessionId) => {
            if (typeof group.workspaceId === 'string') {
              return renderRow(sessionId, group.workspaceId, group.sessions)
            }
            const workspaceId = workspaceOf.get(sessionId)
            const order = workspaceId === undefined
              ? group.sessions
              : (workspaceMembers.get(workspaceId) ?? group.sessions)
            return renderRow(sessionId, workspaceId, order)
          },
          body: view === undefined || view === null ? undefined : renderFolderBody(group, view),
          // A workspace with no session at all is still rendered (see
          // computeGroups), so it needs its own rename entry and an "empty" line
          // under the header that already carries the create seat.
          menu: group.workspaceId === undefined ? undefined : h(WorkspaceMenu, {
            key: `menu:${group.key}`,
            renameLabel: t('menu.renameWorkspace'),
            newLabel: t('action.newSession'),
            onRename: () => setRename({
              kind: 'workspace',
              workspaceId: group.workspaceId,
              title: String(group.label),
            }),
            onNew: () => startSession(group.workspaceId),
            // Everything that used to sit in its own row seat lives here now: each
            // seat reserved 28px of name width whether or not it was visible.
            folderLabel: t('folders.new'),
            onNewFolder: folderReadonly ? undefined : () => openCreateFolder(group.workspaceId),
            selectLabel: bulk !== null && bulk.workspaceId === group.workspaceId ? t('bulk.exit') : t('bulk.selectModeFull'),
            selectActive: bulk !== null && bulk.workspaceId === group.workspaceId,
            onSelectMode: () => (
              bulk !== null && bulk.workspaceId === group.workspaceId ? leaveBulk() : startBulk(group.workspaceId)
            ),
            archiveLabel: t('action.archiveWorkspace'),
            archiveBlockedLabel: t('action.archiveWorkspaceBlocked'),
            archiveBlocked: currentWorkspaceId === group.workspaceId,
            onArchive: () => requestArchiveWorkspace(group.workspaceId),
            t,
          }),
          emptyLabel: group.sessions.length === 0 ? t('empty.workspace') : undefined,
          // The tree has no chip strip, so the workspace header is the only create
          // seat: it stays for both the first folder and every later one.
          startLabel: t('action.newSession'),
          pageLimit: Math.max(pages[group.key] ?? pageSize, pageSize),
          pageRequired: requiredPageLimit(group.sessions, attention, currentId),
          pageExpanded: Math.max(pages[group.key] ?? pageSize, pageSize) > pageSize,
          // The page a block shows is max(stored limit, attention requirement), so
          // "show more" must step from that effective limit: stepping from the
          // stored one left the button dead whenever attention had already opened
          // the block past the next step.
          onShowMore: () => setPages(state => {
            const required = requiredPageLimit(group.sessions, attention, currentId)
            const effective = Math.max(state[group.key] ?? pageSize, pageSize, required)
            const hidden = group.sessions.length - pageRows(group.sessions, effective, required).visible.length
            return { ...state, [group.key]: nextPageLimit(effective, hidden, pageSize) }
          }),
          onCollapsePage: () => setPages((state) => {
            const next = { ...state }
            delete next[group.key]
            return next
          }),
          expandLabel: n => t('sessions.expand', { n }),
          collapseLabel: t('sessions.collapse'),
          // Only a registered workspace can host a new session or be reordered.
          onStart: group.workspaceId === undefined ? undefined : () => startSession(group.workspaceId),
          drag: groupDrag,
          drop: groupDrop && groupDrop.key === group.key ? groupDrop.half : null,
          dragging: groupDrag === group.key,
          onDragStart: group.workspaceId === undefined ? undefined : setGroupDrag,
          onDragOver: (next) => setGroupDrop((current) => {
            if (next === null || next === undefined) return current === null ? current : null
            return current && current.key === next.key && current.half === next.half ? current : next
          }),
          // A pointer gesture has no drop event: the release commits from the
          // last marked target, exactly like a session row.
          onDragEnd: (move) => {
            if (move !== null && move !== undefined) {
              moveGroup(displayTree.groups.map(candidate => candidate.key), move.id, {
                key: move.target.id,
                half: move.target.half,
              })
            }
            setGroupDrag(null)
            setGroupDrop(null)
          },
        })
      }

      // The scroll target is keyed by the active view, so both the ref and its
      // restore effect sit above the narrow rail's early return: a hook that only
      // runs on the wide branch changes the hook count between renders, which React
      // rejects once the sidebar collapses and expands again.
      const viewKey = attentionOpen ? 'attention' : workspaceArchiveView ? 'workspaceArchive' : 'tree'
      const bodyRef = useRef(null)
      const bindBodyRef = useCallback((node) => {
        bodyRef.current = node
        sectionScroller?.bindScrollerRef?.(node)
      }, [sectionScroller])
      useEffect(() => {
        const host = bodyRef.current
        if (!host) return
        host.scrollTop = scrollMemory.get(viewKey) ?? 0
      }, [viewKey])

      if (!wide) {
        // The rail: the shell owns the icon column; the region only needs an entry
        // that expands the sidebar back to its wide form.
        return h('div', { className: 'dsm-region' },
          h('button', { type: 'button', className: 'dsm-section-header', onClick: expandSidebar, 'aria-label': t('section.workspaces') }, h(IconChevronRightOutlineRegular, { size: 12 })))
      }

      // Every indentation rule reads one custom property; the settings page's
      // accepted Config writes them on the region root, so a change repaints without
      // a stylesheet edit.
      const layoutStyle = appearanceStyle(appearance)
      const region = h('div', { className: 'dsm-region', style: layoutStyle },
        h('div', { className: 'dsm-head' },
          h('span', { className: 'dsm-head-label' }, t('section.workspaces')),
          h('span', { className: 'dsm-head-spacer' }),
          needsAttention.length === 0 && !attentionOpen ? null : h('button', {
            type: 'button',
            className: 'dsm-head-attention',
            'data-active': attentionOpen ? 'true' : undefined,
            'data-pending': hasPendingAttention ? 'true' : undefined,
            'aria-pressed': String(attentionOpen),
            title: attentionOpen ? t('attention.exit') : t('attention.show', { n: needsAttention.length }),
            'aria-label': attentionOpen ? t('attention.exit') : t('attention.show', { n: needsAttention.length }),
            onClick: () => {
              setWorkspaceArchiveView(false)
              setAttentionOpen(value => !value)
            },
          }, h(IconQueueOutlineRegular, { size: 14 }),
          h('span', { className: 'dsm-head-attention-count' }, String(needsAttention.length))),
          // Search lives in the palette now: the head keeps one seat for it instead
          // of a second input with its own open state, debounce and clear button.
          h('button', {
            type: 'button',
            className: 'dsm-head-action',
            title: t('palette.open'),
            'aria-label': t('palette.open'),
            onClick: () => setPaletteOpen(true),
          }, h(IconSearchOutlineRegular, { size: 16 })),
          // `Menu` owns no trigger of its own: the anchor's own click toggles the
          // controlled `open`, and the current modes come back as `selectedIds`.
          h(Menu, {
            open: viewOpen,
            anchor: h('button', {
              type: 'button',
              className: 'dsm-head-action',
              'data-filtered': priorityFilter.size > 0 || archivedFilter !== 'default' ? 'true' : undefined,
              title: t('view.options'),
              'aria-label': t('view.options'),
              'aria-haspopup': 'menu',
              onClick: () => setViewOpen(value => !value),
            }, h(IconSlidersTwoOutlineRegular, { size: 16 })),
            items: [
              { id: 'paletteOpen', label: t('palette.open'), icon: h(IconSearchOutlineRegular) },
              { type: 'separator', id: 'sep-palette' },
              { type: 'label', id: 'order-label', text: t('view.order') },
              { id: 'orderManual', label: t('view.orderManual'), icon: h(IconChevronsUpDownOutlineRegular) },
              { id: 'orderUpdated', label: t('view.orderUpdated'), icon: h(IconClockOutlineRegular) },
              { type: 'separator', id: 'sep-group' },
              { type: 'label', id: 'group-label', text: t('view.group') },
              { id: 'groupWorkspace', label: t('view.groupWorkspace'), icon: h(IconFolderCloseRegular) },
              { id: 'groupPriority', label: t('view.groupPriority'), icon: h(IconChevronDownOutlineRegular) },
              { type: 'separator', id: 'sep-priority-filter' },
              { type: 'label', id: 'priority-filter-label', text: t('view.priorityFilter') },
              ...PRIORITY.map(level => ({ id: `filterLevel:${level}`, label: t(`priority.${level}`) })),
              ...(priorityFilter.size > 0 ? [{ id: 'filterLevel:clear', label: t('view.priorityClear') }] : []),
              { type: 'separator', id: 'sep-archived' },
              { type: 'label', id: 'archived-label', text: t('view.archived') },
              { id: 'archivedDefault', label: t('view.archivedDefault'), icon: h(IconArchiveOffOutlineRegular) },
              { id: 'archivedShow', label: t('view.archivedShow'), icon: h(IconQueueOutlineRegular) },
              { id: 'archivedOnly', label: t('view.archivedOnly'), icon: h(IconArchiveCheckOutlineRegular) },
              { type: 'separator', id: 'sep-workspace-archive' },
              { type: 'label', id: 'workspace-archive-label', text: t('view.workspaceArchive') },
              { id: 'workspaceArchiveOpen', label: t('view.workspaceArchiveOpen'), icon: h(IconArchiveCheckOutlineRegular) },
              { type: 'separator', id: 'sep-yield' },
              { id: 'yieldTakeover', label: t('view.yield') },
            ],
            selectedIds: [
              orderBy === 'manual' ? 'orderManual' : 'orderUpdated',
              groupBy === 'priority' ? 'groupPriority' : 'groupWorkspace',
              ...[...priorityFilter].map(level => `filterLevel:${level}`),
              archivedFilter === 'show' ? 'archivedShow'
                : archivedFilter === 'only' ? 'archivedOnly' : 'archivedDefault',
              ...(workspaceArchiveView ? ['workspaceArchiveOpen'] : []),
            ],
            onSelect: (id) => {
              if (id === 'archivedDefault') setArchivedFilter('default')
              else if (id === 'archivedShow') setArchivedFilter('show')
              else if (id === 'archivedOnly') setArchivedFilter('only')
              else if (id === 'paletteOpen') setPaletteOpen(true)
              else if (id === 'orderManual') setOrderBy('manual')
              else if (id === 'orderUpdated') setOrderBy('updated')
              else if (id === 'groupWorkspace') setGroupBy('workspace')
              else if (id === 'groupPriority') setGroupBy('priority')
              else if (id === 'filterLevel:clear') setPriorityFilter(new Set())
              else if (id.startsWith('filterLevel:')) {
                const level = id.slice('filterLevel:'.length)
                setPriorityFilter((current) => {
                  const next = new Set(current)
                  if (next.has(level)) next.delete(level)
                  else next.add(level)
                  return next
                })
              } else if (id === 'workspaceArchiveOpen') {
                // One view at a time: the archive list replaces priority instead of
                // stacking under it.
                setWorkspaceArchiveView(value => !value)
                setAttentionOpen(false)
              } else if (id === 'yieldTakeover') setTakeover(false)
              setViewOpen(false)
            },
            onClose: () => setViewOpen(false),
            align: 'end',
            dense: true,
            // The region clips its overflow, so an in-place list would be cut off.
            portal: true,
          }),
          h('button', {
            type: 'button',
            className: 'dsm-head-action',
            title: t('action.addWorkspace'),
            'aria-label': t('action.addWorkspace'),
            onClick: () => { addWorkspace().catch(reportFailure) },
          }, h(IconProjectAddOutlineRegular, { size: 16 })),
        ),
        // Conditional priority-filter strip: only occupies space while priority
        // filtering is active so the idle header stays single-row.
        priorityFilter.size > 0 && !attentionOpen && !workspaceArchiveView ? h('div', {
          className: 'dsm-active-filters',
          role: 'group',
          'aria-label': t('filter.label'),
        },
        PRIORITY.map(level => h('button', {
          key: `chip:${level}`,
          type: 'button',
          className: 'dsm-chip',
          'data-level': level,
          'data-active': priorityFilter.has(level) ? 'true' : undefined,
          'aria-pressed': String(priorityFilter.has(level)),
          title: t(`priority.${level}`),
          'aria-label': t(`priority.${level}`),
          onClick: () => setPriorityFilter((current) => {
            const next = new Set(current)
            if (next.has(level)) next.delete(level)
            else next.add(level)
            return next
          }),
        }, level.toUpperCase())),
        h('button', {
          type: 'button',
          className: 'dsm-chip dsm-chip-clear',
          title: t('filter.clear'),
          'aria-label': t('filter.clear'),
          onClick: () => setPriorityFilter(new Set()),
        }, h(IconCloseFillRegular, { size: 12 }))) : null,
        bulk !== null && !attentionOpen && !workspaceArchiveView ? h('div', { className: 'dsm-bulk' },
          h('span', { className: 'dsm-bulk-count' }, t('bulk.count', { n: bulk.selected.size })),
          h('span', { className: 'dsm-bulk-actions' },
            h(Menu, {
              open: bulkMenuOpen,
              anchor: h('button', {
                type: 'button',
                className: 'dsm-bulk-action',
                disabled: bulk.selected.size === 0 || folderEntries.get(bulk.workspaceId) === undefined,
                'aria-haspopup': 'menu',
                onClick: () => setBulkMenuOpen(value => !value),
              }, t('bulk.moveTo')),
              items: [
                { id: 'none', label: t('folders.unfiled') },
                ...(folderEntries.get(bulk.workspaceId)?.folders ?? []).map(folder => ({ id: folder.id, label: folder.name })),
              ],
              onSelect: (id) => {
                setBulkMenuOpen(false)
                moveBulkTo(id === 'none' ? FOLDER_UNFILED : id)
              },
              onClose: () => setBulkMenuOpen(false),
              align: 'end',
              dense: true,
              portal: true,
            }),
            h('button', {
              type: 'button',
              className: 'dsm-bulk-action',
              onClick: selectAllInBulk,
            }, t('bulk.all')),
            // Priority is set on the selection here too: it used to live only inside
            // the priority view, which made that view the only way to label in bulk.
            h('span', { className: 'dsm-bulk-sep', 'aria-hidden': 'true' }),
            PRIORITY.map(level => h('button', {
              key: `level:${level}`,
              type: 'button',
              className: 'dsm-bulk-action',
              disabled: bulk.selected.size === 0,
              title: t(`priority.${level}`),
              'aria-label': t(`priority.${level}`),
              onClick: () => setPriorities([...bulk.selected], level),
            }, level.toUpperCase())),
            h('button', {
              type: 'button',
              className: 'dsm-bulk-action',
              disabled: bulk.selected.size === 0,
              title: t('priority.none'),
              'aria-label': t('priority.none'),
              onClick: () => setPriorities([...bulk.selected], 'none'),
            }, t('priority.none')),
            h('span', { className: 'dsm-bulk-sep', 'aria-hidden': 'true' }),
            // Archiving is a clear-out action: it sits at the tail, styled secondary,
            // never between the level buttons it has nothing to do with.
            h('button', {
              type: 'button',
              className: 'dsm-bulk-action dsm-bulk-secondary',
              disabled: bulk.selected.size === 0,
              onClick: () => setBulkConfirm([...bulk.selected]),
            }, t('bulk.archive')),
            h('button', {
              type: 'button',
              className: 'dsm-bulk-action dsm-bulk-done',
              onClick: leaveBulk,
            }, t('bulk.exit')),
          ),
          h('span', { className: 'dsm-bulk-hint' }, t('bulk.scope')),
        ) : null,
        h('div', { className: 'dsm-body', 'data-filter': archivedFilter, ref: bindBodyRef, onScroll: (event) => { scrollMemory.set(viewKey, event.currentTarget.scrollTop) } },
          // --- workspace archive view: what this plugin currently hides ----------
          workspaceArchiveView ? h(React.Fragment, null,
            h('div', { className: 'dsm-queue-head' },
              h('span', { className: 'dsm-queue-title' }, t('view.workspaceArchiveOpen')),
              h(Button, {
                size: 'sm',
                variant: 'outline',
                className: 'dsm-queue-back',
                onClick: () => setWorkspaceArchiveView(false),
              }, t('attention.back'))),
            h('div', { className: 'dsm-list' },
              archivedWorkspaces.items.length === 0 && archivedWorkspaces.orphans.length === 0
                ? h('div', { className: 'dsm-empty' },
                  h('div', null, t('workspaceArchive.empty')),
                  h('div', { className: 'dsm-archive-hint' }, t('workspaceArchive.hint')))
                : null,
              archivedWorkspaces.items.map(workspace => h('div', {
                key: workspace.workspaceId,
                className: 'dsm-archive-row',
              },
              h('span', {
                className: 'dsm-archive-label',
                title: workspace.path,
              }, workspace.title || workspace.path || workspace.workspaceId),
              h('span', { className: 'dsm-archive-count' },
                t('workspaceArchive.sessions', { n: (workspace.sessionIds || []).length })),
              h(Button, {
                size: 'sm',
                variant: 'outline',
                className: 'dsm-archive-restore',
                onClick: () => setWorkspaceArchived(workspace.workspaceId, false),
              }, t('workspaceArchive.restore')),
              )),
              archivedWorkspaces.orphans.map(id => h('div', {
                key: `orphan:${id}`,
                className: 'dsm-archive-row',
                'data-orphan': 'true',
              },
              h('span', { className: 'dsm-archive-label' }, id),
              h(Button, {
                size: 'sm',
                variant: 'outline',
                className: 'dsm-archive-restore',
                onClick: () => setWorkspaceArchived(id, false),
              }, t('workspaceArchive.restore')),
              )),
            ),
          ) : attentionOpen ? h(React.Fragment, null,
            h('div', { className: 'dsm-queue-head' },
              h('span', { className: 'dsm-queue-title' }, `${t('attention.title')} (${needsAttention.length})`),
              h(Button, {
                size: 'sm',
                variant: 'outline',
                className: 'dsm-queue-back',
                onClick: () => setAttentionOpen(false),
              }, t('attention.back'))),
            needsAttention.length === 0
              ? h('div', { className: 'dsm-empty' },
                h('div', null, t('attention.none')),
                h(Button, {
                  size: 'sm',
                  variant: 'ghost',
                  className: 'dsm-empty-action',
                  onClick: () => setAttentionOpen(false),
                }, t('attention.back')))
              : h('div', { className: 'dsm-list' },
                needsAttention.map((sessionId) => {
                  const wsId = workspaceOf.get(sessionId)
                  const wsOrder = wsId === undefined ? needsAttention : (workspaceMembers.get(wsId) ?? needsAttention)
                  return renderRow(sessionId, wsId, wsOrder, {
                    flat: true,
                    workspaceLabel: workspaceLabelBySession.get(sessionId),
                    onOpenOverride: handleOpenFromAttention,
                  })
                })),
          ) : h(React.Fragment, null,
            pinnedOrder.length > 0 ? h(Section, {
              sectionKey: '__pinned__',
              label: t('section.pinned'),
              count: pinnedOrder.length,
              expanded: !pinnedCollapsed,
              onToggle: () => setPinnedCollapsed(value => !value),
              sessions: pinnedOrder,
              // Every row in this block is pinned by definition, so the pin badge is
              // not repeated here: the space belongs to the title.
              renderRow: sessionId => renderRow(sessionId, PINNED_KEY, pinnedOrder, { flat: true, pinnedSection: true }),
              pageLimit: Number.MAX_SAFE_INTEGER,
              folder: false,
              heading: true,
            }) : null,
            workspaceReady ? (displayTree.groups.length === 0 && displayTree.pinned.length === 0 && priorityFilter.size === 0
              ? h('div', { className: 'dsm-empty' },
                h('div', null, t('empty.none')),
                h(Button, {
                  size: 'sm',
                  variant: 'ghost',
                  className: 'dsm-empty-action',
                  onClick: () => { addWorkspace().catch(reportFailure) },
                }, t('action.addWorkspace')))
              : null)
              // Before the Host list is ready, an empty tree is not an empty state.
              : h('div', { className: 'dsm-empty' }, t('sessions.loading')),
            // The project block is one fold around every workspace group, so the two
            // sections read the same way and each keeps its header on screen while it
            // scrolls (Codex's session list does the same).
            h('div', { className: 'dsm-project' },
              h('div', { className: 'dsm-project-header', role: 'heading', 'aria-level': 2 },
                h('button', {
                  type: 'button',
                  className: 'dsm-heading-header',
                  'aria-expanded': String(!projectsCollapsed),
                  onClick: () => setProjectsCollapsed(value => !value),
                },
                h('span', { className: 'dsm-chevron', 'aria-hidden': 'true' },
                  projectsCollapsed
                    ? h(IconChevronRightOutlineRegular, { size: 12 })
                    : h(IconChevronDownOutlineRegular, { size: 12 })),
                h('span', { className: 'dsm-heading-label' }, t('section.projects')),
                displayTree.groups.length > 0 ? h('span', { className: 'dsm-heading-count' }, String(displayTree.groups.length)) : null),
              ),
              projectsCollapsed ? null : (
                workspaceReady && priorityFilter.size > 0 && displayTree.groups.length === 0 && displayTree.pinned.length === 0
                  ? h('div', { className: 'dsm-empty' },
                    h('div', null, t('filter.empty')),
                    h(Button, {
                      size: 'sm',
                      variant: 'ghost',
                      className: 'dsm-empty-action',
                      onClick: () => setPriorityFilter(new Set()),
                    }, t('filter.clear')))
                  : displayTree.groups.map(renderGroup)
              ),
            ),
          ),
        ),
        notice && typeof notice.text === 'string' && notice.text !== ''
          ? h(Toast, {
            key: `notice:${notice.seq ?? 0}`,
            text: notice.text,
            tone: notice.tone === 'success' ? 'success' : undefined,
            holdMs: notice.tone === 'warn' ? 5000 : 3000,
            actions: [{ label: t('dialog.close'), prefix: ' · ', onClick: clearNotice }],
            onDone: clearNotice,
          })
          : null,
        h(CommandPalette, {
          open: paletteOpen,
          items: paletteItems,
          onClose: () => setPaletteOpen(false),
          // The host content index is the same search the sidebar uses; the palette
          // only re-shapes its rows so a hit opens like any other item.
          onSearch: (term, signal) => Promise.resolve(searchSessions(term, signal)).then(result => (result?.items ?? [])
            .filter(item => visibleSessionIds.has(item.sessionId))
            .map(item => ({
              id: `session:${item.sessionId}`,
              kind: 'session',
              label: String(item.title ?? item.sessionId),
              hint: item.snippet,
              run: () => openAndReveal(item.sessionId),
            }))).catch(() => []),
          t,
        }),
        // Bulk archive asks before it acts: the selection can be long, the action
        // has no inline undo, and the count is the whole point of the question.
        h(Modal, {
          open: bulkConfirm !== null,
          tone: 'warning',
          onClose: () => setBulkConfirm(null),
          title: t('bulk.confirmTitle'),
          closeLabel: t('dialog.close'),
          footer: [
            h(Button, { key: 'cancel', variant: 'ghost', onClick: () => setBulkConfirm(null) }, t('dialog.cancel')),
            h(Button, {
              key: 'confirm',
              variant: 'primary',
              className: 'dsm-confirm-danger',
              'data-modal-autofocus': true,
              onClick: () => {
                const ids = bulkConfirm ?? []
                setBulkConfirm(null)
                Promise.resolve(archiveMany(ids)).then((result) => {
                  if (result?.failed > 0) reportFailure(new Error(t('notice.archiveBulkFailed', { n: result.failed })))
                }).catch(reportFailure)
              },
            }, t('bulk.confirmAction')),
          ],
        }, h('p', { className: 'dsm-confirm-body' }, t('bulk.confirmBody', { n: bulkConfirm?.length ?? 0 }))),
        // Workspace projection archive is reversible but surprising on a single
        // click; ask first and call out hidden sessions that are active or waiting.
        h(Modal, {
          open: workspaceArchiveConfirm !== null,
          tone: 'warning',
          onClose: () => setWorkspaceArchiveConfirm(null),
          title: t('workspaceArchive.confirmTitle'),
          closeLabel: t('dialog.close'),
          footer: [
            h(Button, { key: 'cancel', variant: 'ghost', onClick: () => setWorkspaceArchiveConfirm(null) }, t('dialog.cancel')),
            h(Button, {
              key: 'confirm',
              variant: 'primary',
              className: 'dsm-confirm-danger',
              'data-modal-autofocus': true,
              onClick: confirmArchiveWorkspace,
            }, t('workspaceArchive.confirmAction')),
          ],
        }, h('div', { className: 'dsm-confirm' },
          h('p', { className: 'dsm-confirm-body' },
            t('workspaceArchive.confirmBody', {
              name: workspaceArchiveConfirm?.label ?? '',
              n: workspaceArchiveConfirm?.total ?? 0,
            })),
          workspaceArchiveConfirm !== null && workspaceArchiveConfirm.active > 0
            ? h('p', { className: 'dsm-confirm-body' },
              t('workspaceArchive.confirmActive', { n: workspaceArchiveConfirm.active }))
            : null,
        )),
        h(FolderDialog, {
          request: folderDialog,
          folders: folderDialog ? (folderEntries.get(folderDialog.workspaceId)?.folders ?? []) : [],
          reserved: FOLDER_RESERVED_NAMES,
          onSubmit: submitFolderDialog,
          onCancel: () => setFolderDialog(null),
          t,
        }),
        h(RenameDialog, {
          request: rename,
          t,
          onCancel: () => setRename(null),
          onSubmit: async (target, title) => {
            if (target.kind === 'workspace') await renameWorkspace(target.workspaceId, title)
            else await renameSession(target.sessionId, title)
            setRename(null)
          },
        }),
      )
      return region
    }

    /**
     * The rename dialog. It writes through the Host session service, never through a
     * plugin-owned copy of the title.
     * @param {object} props - `{ request, onSubmit, onCancel, t }`.
     * @returns {object|null} the modal while a rename is pending.
     */
    /**
     * The command palette: one seat for the actions this takeover view would
     * otherwise have to redraw one by one.
     *
     * Everything it runs is either a host action the region already owns or a view
     * switch; it keeps no data past the open modal and no state of its own. That is
     * the point of the seat: a takeover list stops growing a bespoke widget per
     * feature and keeps one entry point instead.
     *
     * @param {object} props - `{ open, items, onClose, t }`.
     * @returns {object|null} the modal while open.
     */
    function CommandPalette({ open, items, onClose, onSearch, t }) {
      const [query, setQuery] = useState('')
      const [index, setIndex] = useState(0)
      // The content index is asynchronous and returns matches the local list never
      // had. The callback lives in a ref so a parent re-render does not restart the
      // debounced request, and the request is cancelled when the palette closes.
      const searchRef = useRef(onSearch)
      searchRef.current = onSearch
      const [content, setContent] = useState([])
      // A fresh keystroke starts from the top; the palette never reopens on the
      // previous query, which would make Enter unpredictable.
      useEffect(() => { if (open) { setQuery(''); setIndex(0); setContent([]) } }, [open])
      useEffect(() => {
        const term = String(query ?? '').trim()
        const search = searchRef.current
        if (!open || term === '' || typeof search !== 'function') { setContent([]); return undefined }
        let cancelled = false
        const controller = typeof AbortController === 'function' ? new AbortController() : undefined
        const timer = window.setTimeout(() => {
          Promise.resolve(search(term, controller?.signal)).then((rows) => {
            if (!cancelled) setContent(Array.isArray(rows) ? rows : [])
          }).catch(() => { if (!cancelled) setContent([]) })
        }, 180)
        return () => { cancelled = true; controller?.abort(); window.clearTimeout(timer) }
      }, [open, query])
      const matched = useMemo(() => {
        const list = Array.isArray(items) ? items : []
        const term = String(query ?? '').trim().toLowerCase()
        if (term === '') return list
        const local = list.filter(item => String(item.label ?? '').toLowerCase().includes(term) || String(item.hint ?? '').toLowerCase().includes(term))
        // Content hits come last and never duplicate a row the local list already
        // shows: both use the host session id as their palette id.
        const seen = new Set(local.map(item => item.id))
        const remote = (Array.isArray(content) ? content : []).filter(item => !seen.has(item.id))
        return [...local, ...remote]
      }, [items, query, content])
      useEffect(() => { if (index >= matched.length) setIndex(0) }, [matched, index])
      if (!open) return null
      const run = (item) => { if (item === undefined) return; onClose(); item.run() }
      return h(Modal, {
        open: true,
        onClose,
        title: t('palette.title'),
        closeLabel: t('dialog.close'),
      }, h('div', { className: 'dsm-palette' },
        h(Input, {
          icon: h(IconSearchOutlineRegular, { size: 15 }),
          className: 'dsm-palette-input',
          value: String(query ?? ''),
          'data-modal-autofocus': true,
          placeholder: t('palette.placeholder'),
          'aria-label': t('palette.title'),
          onChange: (event) => { setQuery(event.target.value); setIndex(0) },
          onKeyDown: (event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setIndex(current => (matched.length === 0 ? 0 : (current + 1) % matched.length))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setIndex(current => (matched.length === 0 ? 0 : (current - 1 + matched.length) % matched.length))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              run(matched[index])
            }
          },
        }),
        h('div', { className: 'dsm-palette-list', role: 'listbox', 'aria-label': t('palette.title') },
          matched.length === 0 ? h('div', { className: 'dsm-empty' }, t('palette.empty')) : null,
          // Two sections so commands never read as sessions: the heading appears
          // once, where the kind changes.
          matched.map((item, position) => h(React.Fragment, { key: item.id },
            position > 0 && item.kind !== matched[position - 1].kind
              ? h('div', { className: 'dsm-palette-section' }, item.kind === 'session' ? t('palette.sessions') : t('palette.commands'))
              : null,
            h('button', {
              type: 'button',
              role: 'option',
              className: 'dsm-palette-item',
              'data-dsm-palette': item.id,
              'data-palette-kind': item.kind,
              'aria-selected': String(position === index),
              'data-active': position === index ? 'true' : undefined,
              onMouseEnter: () => setIndex(position),
              onClick: () => run(item),
            }, h('span', { className: 'dsm-palette-label' }, item.label),
            item.hint === undefined ? null : h('span', { className: 'dsm-palette-hint' }, item.hint),
            )),
          )),
        h('div', { className: 'dsm-palette-meta' }, t('palette.hint')),
      ))
    }

    /* ------------------------------------------------------------------ *
     * Dialogs — rename and folder management.
     * ------------------------------------------------------------------ */

    function RenameDialog({ request, onSubmit, onCancel, t }) {
      const [value, setValue] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const renamingWorkspace = request?.kind === 'workspace'
      useEffect(() => { setValue(request ? request.title : ''); setBusy(false); setError(null) }, [request])
      if (!request) return null
      const submit = async () => {
        const title = value.trim()
        if (title === '' || busy) return
        setBusy(true)
        setError(null)
        try {
          await onSubmit(request, title)
        } catch (reason) {
          // A rejected rename used to leave the dialog looking inert: the host's
          // reason now lands on the form, which is the only place it can be read.
          setError(String(reason?.message ?? reason))
        } finally {
          setBusy(false)
        }
      }
      return h(Modal, {
        open: true,
        onClose: onCancel,
        title: t(renamingWorkspace ? 'dialog.renameWorkspaceTitle' : 'dialog.renameTitle'),
        closeLabel: t('dialog.close'),
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onCancel }, t('dialog.cancel')),
          h(Button, {
            key: 'save',
            variant: 'primary',
            disabled: busy,
            onClick: () => { void submit() },
          }, t('dialog.save')),
        ],
      }, h('form', {
        className: 'dsm-rename-form',
        onSubmit: (event) => { event.preventDefault(); void submit() },
      },
      h('label', { className: 'dsm-dialog-field' }, t(renamingWorkspace ? 'dialog.workspaceNameLabel' : 'dialog.nameLabel'),
        h(Input, {
          className: 'dsm-rename-input',
          value,
          'data-modal-autofocus': true,
          required: true,
          onChange: event => setValue(event.target.value),
        })),
      error === null ? null : (() => {
        // A session rename resumes the session, so its failures read as
        // preset/resume; a workspace rename is refused for a blank or duplicate
        // title, and the host's message names the title it refused.
        if (renamingWorkspace) {
          const failure = explainWorkspaceRenameFailure(error)
          if (failure.kind === 'conflict' && failure.name !== '') {
            return h('div', { className: 'dsm-dialog-error', role: 'alert' },
              t('rename.workspaceConflict', { name: failure.name }),
              h('div', { className: 'dsm-dialog-detail' }, error))
          }
          if (failure.kind === 'blank') {
            return h('div', { className: 'dsm-dialog-error', role: 'alert' }, t('rename.workspaceBlank'))
          }
          return h('div', { className: 'dsm-dialog-error', role: 'alert' }, error)
        }
        const failure = explainRenameFailure(error)
        const text = failure.kind === 'preset'
          ? t('rename.presetGone', { preset: failure.preset })
          : failure.kind === 'resume' ? t('rename.resumeFailed') : error
        return h('div', { className: 'dsm-dialog-error', role: 'alert' }, text,
          failure.kind === 'other' ? null : h('div', { className: 'dsm-dialog-detail' }, error))
      })(),
      ))
    }

    /**
     * The plugin's configuration page on the Plugins page.
     *
     * It edits the Host Config (`indent`, `density`) through the shared settings
     * document: every radio stages a draft, Save sends one revision-fenced
     * mutation, and leaving the page (SettingsForm's unmount) drops the draft.
     * The same accepted value is what the sidebar subscribes to, so a save repaints
     * the list without a reload.
     * @param {object} props - `{ t, scope, takeover, setTakeover }`; takeover is
     *   plugin-owned state and edits it outside the settings document.
     * @returns {object} the form (or its loading line).
     */
    function SessionManagerConfigPage({ t, scope, takeover, setTakeover }) {
      // Bind through wrappers: the shared form is a service object and its methods
      // are called with that object as receiver, not as a bare function.
      const subscribe = useCallback(listener => scope.subscribe(listener), [scope])
      const getSnapshot = useCallback(() => scope.getSnapshot(), [scope])
      const snapshot = useSyncExternalStore(subscribe, getSnapshot)
      // Takeover is plugin-owned state, not part of the settings document: this
      // switch has to work when that document is read-only, and it is the fallback
      // path when the sidebar footer seat is unavailable.
      const takeoverSnapshot = useSyncExternalStore(takeover.subscribe, takeover.getSnapshot)
      const takeoverOn = readTakeover(takeoverSnapshot) === 'on'
      const accepted = useMemo(() => ({
        ...appearanceOf(snapshot?.value),
        pageSize: pageSizeOf(snapshot?.value),
      }), [snapshot])
      const [draft, setDraft] = useState(null)
      const [saving, setSaving] = useState(false)
      const [failed, setFailed] = useState(false)
      const staged = draft ?? accepted
      const writable = snapshot?.writable === true
      const dirty = draft !== null && (
        draft.indent !== accepted.indent
        || draft.density !== accepted.density
        || draft.pageSize !== accepted.pageSize
      )
      const status = snapshot?.status
      if (status === undefined || status === 'loading') {
        return h('p', { className: 'dsm-config-note', role: 'status' }, t('config.loading'))
      }
      const change = (key, value) => {
        setDraft({ ...staged, [key]: value })
        setFailed(false)
      }
      const save = () => {
        if (!writable || !dirty || saving) return
        const ops = []
        if (staged.indent !== accepted.indent) ops.push({ op: 'set', path: ['indent'], value: staged.indent })
        if (staged.density !== accepted.density) ops.push({ op: 'set', path: ['density'], value: staged.density })
        if (staged.pageSize !== accepted.pageSize) ops.push({ op: 'set', path: ['pageSize'], value: staged.pageSize })
        if (ops.length === 0) {
          setDraft(null)
          return
        }
        setSaving(true)
        Promise.resolve(scope.mutate(ops, snapshot.revision)).then((ok) => {
          setSaving(false)
          if (ok) { setDraft(null); setFailed(false) } else { setFailed(true) }
        }).catch(() => {
          setSaving(false)
          setFailed(true)
        })
      }
      const choice = (key, labelKey, values, labelOf) => h('div', { className: 'dsm-config-group', key },
        h('div', { className: 'dsm-config-label' }, t(labelKey)),
        h('div', { className: 'dsm-config-hint' }, t(`${labelKey}Hint`)),
        h(SegmentedControl, {
          id: `dsm-config-${key}`,
          label: t(labelKey),
          value: String(staged[key]),
          disabled: !writable || saving,
          options: values.map(value => ({
            value: String(value),
            label: t(labelOf(value)),
          })),
          onChange: (next) => change(key, key === 'pageSize' ? Number(next) : next),
        }))
      return h('div', { className: 'dsm-config-shell' },
        h(SettingsForm, {
          flushStart: true,
          labels: {
            unavailable: t('config.unavailable'),
            readOnly: t('config.readonly'),
            saveFailed: t('config.saveFailed'),
            save: t('config.save'),
            saving: t('config.saving'),
          },
          state: { available: status === 'ready', writable, dirty, invalid: false, saving, failed },
          onSave: save,
          onDiscard: () => { setDraft(null); setFailed(false) },
        },
        h('div', { className: 'dsm-config-root' },
          h('p', { className: 'dsm-config-intro' }, t('config.intro')),
          h('div', { className: 'dsm-config-panel' },
            choice('indent', 'config.indent', APPEARANCE_PRESETS.indent, value => `config.indent.${value}`),
            choice('density', 'config.density', APPEARANCE_PRESETS.density, value => `config.density.${value}`),
            choice('pageSize', 'config.pageSize', PAGE_SIZE_PRESETS, value => `config.pageSize.${value}`)),
          h(Button, {
            size: 'sm',
            variant: 'outline',
            className: 'dsm-config-reset',
            disabled: !writable || saving || isDefaultConfig(staged),
            onClick: () => { setDraft({ ...CONFIG_DEFAULT }); setFailed(false) },
          }, t('config.reset')))),
        h('div', { className: 'dsm-config-panel' },
          h('div', { className: 'dsm-config-takeover-row' },
            h('div', { className: 'dsm-config-takeover-text' },
              h('div', { className: 'dsm-config-label' }, t('config.takeover')),
              h('div', { className: 'dsm-config-hint' }, t('config.takeoverHint')),
              h('div', { className: 'dsm-config-hint' }, takeoverOn ? t('config.takeoverOn') : t('config.takeoverOff'))),
            h(Switch, {
              className: 'dsm-config-takeover',
              checked: takeoverOn,
              label: t('config.takeover'),
              onChange: (next) => setTakeover(next),
            })),
          h('p', { className: 'dsm-config-note' }, t('config.note'))))
    }

    /** Required client services; `jobs` is fetched lazily because a build may omit it. */
    /* ------------------------------------------------------------------ *
     * Host half: registration, stores, and host-service actions.
     * ------------------------------------------------------------------ */

    const inject = ['slots', 'sessions', 'workspaces', 'uiWorkspace', 'locale']

    /**
     * Register the browsing region and its dictionaries.
     * @param {object} ctx - client root context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-session-manager: dictionaries')

      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute(STYLE_MARKER, '1')
        style.textContent = css
        document.head.append(style)
        return () => style.remove()
      }, 'dsh-session-manager: region styles')

      // `ctx.jobs` is installed by the job controller's client half, which this
      // plugin declares in its inject list — but a host may still publish it late.
      // Resolve it on every read and re-point the subscription when it appears, so
      // a job-driven running dot can never be silently lost.
      const jobsSource = (() => {
        const listeners = new Set()
        let inner
        let unsubscribe
        const sync = () => {
          const state = ctx.get('jobs')?.state
          if (state === inner) return
          if (unsubscribe) { try { unsubscribe() } catch { /* already gone */ } unsubscribe = undefined }
          inner = state
          if (inner && typeof inner.subscribe === 'function') {
            unsubscribe = inner.subscribe(() => { for (const listener of listeners) listener() })
          }
        }
        return {
          getSnapshot() { sync(); return inner?.getSnapshot?.() },
          subscribe(listener) {
            listeners.add(listener)
            sync()
            return () => {
              listeners.delete(listener)
              if (listeners.size > 0 || unsubscribe === undefined) return
              try { unsubscribe() } catch { /* already gone */ }
              unsubscribe = undefined
              inner = undefined
            }
          },
        }
      })()

      const priorities = priorityStore(require)
      const folders = folderStore(require)
      const workspaceArchive = archivedWorkspacesStore(require)
      const uiState = uiStateStore(require)
      const takeover = takeoverStore(require)
      const resumeHint = resumeHintStore(require)
      // The plugin's Host Config through the shared settings surface. The settings
      // service is an optional capability: without it the list still renders the
      // shipped defaults and no configuration page is offered. The service may
      // mount after this plugin, so the source attaches when it appears and drops
      // back to the defaults when it goes away.
      const appearanceSource = (() => {
        const listeners = new Set()
        let scope
        let unsubscribe
        const notify = () => { for (const listener of listeners) listener() }
        return {
          getSnapshot: () => scope?.getSnapshot() ?? DEFAULT_APPEARANCE_SNAPSHOT,
          subscribe(listener) {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          },
          attach(next) {
            scope = next
            if (unsubscribe !== undefined) {
              try { unsubscribe() } catch { /* the old service is already gone */ }
              unsubscribe = undefined
            }
            if (scope !== undefined && typeof scope.subscribe === 'function') {
              unsubscribe = scope.subscribe(notify)
            }
            notify()
          },
        }
      })()

      // Native directory reveal through the desktopFiles Remote. Unavailable on a
      // Host without a desktop, so the row menu simply omits the action there.
      const nativeOpenSource = (() => {
        let snapshot = { available: false }
        const listeners = new Set()
        const publish = () => { for (const listener of listeners) listener() }
        return {
          getSnapshot: () => snapshot,
          subscribe(listener) {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          },
          setAvailable(next) {
            if (snapshot.available === next) return
            snapshot = { available: next }
            publish()
          },
        }
      })()
      // The host half has no injected `t`: bind the namespace once so failure
      // notices follow the active language instead of always speaking Chinese.
      const hostT = ctx.locale.bind(NS)

      // Folder writes live on the injection face, next to the priority writes:
      // every action reads the store's current snapshot before applying a pure
      // update, so a render-time closure can never write an older value back.
      const folderActions = (() => {
        const read = () => readFolderState(folders.getSnapshot())
        const write = (next) => {
          if (next === undefined || next === folders.getSnapshot()) return false
          folders.set(next)
          return true
        }
        const editable = (run) => {
          const current = read()
          if (current.mode === 'readonly') return undefined
          return run(current.state)
        }
        const prune = (next, workspaceId, options) => {
          if (options?.ready !== true || !Array.isArray(options.memberIds)) return next
          return pruneAssign(next, workspaceId, options.memberIds)
        }
        return {
          create: (workspaceId, name, options = {}) => editable((state) => {
            const id = typeof options.id === 'string' ? options.id : newFolderId()
            let next = createFolder(state, workspaceId, { id, name })
            if (next === state) return undefined
            if (typeof options.sessionId === 'string') {
              next = assignSession(next, workspaceId, options.sessionId, id)
            }
            next = prune(next, workspaceId, options)
            write(next)
            return id
          }),
          rename: (workspaceId, folderId, name) => editable(
            state => write(renameFolder(state, workspaceId, folderId, name)),
          ),
          remove: (workspaceId, folderId) => editable(
            state => write(deleteFolder(state, workspaceId, folderId)),
          ),
          move: (workspaceId, folderId, direction) => editable(
            state => write(moveFolder(state, workspaceId, folderId, direction)),
          ),
          reorder: (workspaceId, movingId, targetId, position) => editable(
            state => write(reorderFolder(state, workspaceId, movingId, targetId, position)),
          ),
          assign: (workspaceId, sessionId, folderId, options = {}) => editable((state) => {
            const next = prune(assignSession(state, workspaceId, sessionId, folderId), workspaceId, options)
            return write(next)
          }),
          assignMany: (workspaceId, sessionIds, folderId, options = {}) => editable((state) => {
            const next = prune(assignSessions(state, workspaceId, sessionIds, folderId), workspaceId, options)
            return write(next)
          }),
        }
      })()

      const uiStateActions = {
        update: (patch) => {
          const read = readUiState(uiState.getSnapshot())
          if (read.mode === 'readonly') return false
          const next = patchUiState(read.state, patch)
          if (next === read.state) return false
          uiState.set(next)
          return true
        },
        prune: (validWorkspaceKeys, validFolderKeys) => {
          const read = readUiState(uiState.getSnapshot())
          if (read.mode !== 'ok') return false
          const next = pruneUiState(read.state, validWorkspaceKeys, validFolderKeys)
          if (next === read.state) return false
          uiState.set(next)
          return true
        },
      }

      // Another window's write replaces the whole value; adopt it instead of
      // letting this window's next write overwrite it with a stale snapshot.
      ctx.effect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
        const onStorage = (event) => {
          if (!event) return
          if (event.key === FOLDER_KEY) {
            if (event.newValue === null) { folders.set(FOLDER_INIT); return }
            try { folders.set(JSON.parse(event.newValue)) } catch { /* ignore malformed remote value */ }
          } else if (event.key === UI_STATE_KEY) {
            if (event.newValue === null) { uiState.set(UI_STATE_INIT); return }
            try { uiState.set(JSON.parse(event.newValue)) } catch { /* ignore malformed remote value */ }
          }
        }
        window.addEventListener('storage', onStorage)
        return () => {
          if (typeof window.removeEventListener === 'function') window.removeEventListener('storage', onStorage)
        }
      }, 'dsh-session-manager: storage sync')

      let notice = null
      let noticeSeq = 0
      const noticeSource = {
        listeners: new Set(),
        getSnapshot: () => notice,
        subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener) },
        set(next, tone = 'info') {
          notice = next == null || next === '' ? null : { seq: ++noticeSeq, text: String(next), tone }
          for (const listener of this.listeners) listener()
        },
      }

      const report = (error) => {
        // The host refuses to archive a session with running work; name that case
        // explicitly instead of showing a raw carrier failure.
        const active = error?.rpcError?.code === 'workspace/session-active'
        const prefix = active ? '' : hostT('notice.failed')
        noticeSource.set(active ? hostT('notice.sessionActive') : `${prefix}${error?.message || String(error)}`, 'warn')
        console.warn('[dsh-session-manager] action failed', error)
      }
      // Host calls fire synchronously so an interaction is never a frame behind the
      // click that caused it; only their rejection is deferred onto the notice.
      const invoke = (run) => {
        try {
          Promise.resolve(run()).catch(report)
        } catch (error) {
          report(error)
        }
      }

      const registerRegion = () => ctx.slots.register({
          name: 'sidebar.workspaces',
          priority: SLOT_PRIORITY,
          locale: NS,
          registrant: '@pianner/dsh-session-manager',
          inject: () => ({
            open: sessionId => ctx.uiWorkspace.openSession(sessionId),
            // The Host materializes a session's job roster only while some surface
            // watches it (`ctx.jobs.watchRows`). The region decides which sessions are
            // on screen; this is the stable call it hands down, resolved on every use
            // so a late-installed job service is picked up instead of watched forever
            // from a captured undefined.
            watchRows: (sessionId) => {
              const service = ctx.get('jobs')
              if (typeof service?.watchRows !== 'function') return undefined
              try {
                return service.watchRows(sessionId)
              } catch (error) {
                console.warn('[dsh-session-manager] watchRows failed', error)
                return undefined
              }
            },
            startSession: workspaceId => ctx.uiWorkspace.startSession(workspaceId),
            pinSession: sessionId => invoke(() => ctx.uiWorkspace.pinSession(sessionId)),
            unpinSession: sessionId => invoke(() => ctx.uiWorkspace.unpinSession(sessionId)),
            // Awaitable variants for the pinned-block reorder, which has to know
            // whether each write landed so it can put back what it took away.
            pinSessionAsync: sessionId => Promise.resolve().then(() => ctx.uiWorkspace.pinSession(sessionId)),
            unpinSessionAsync: sessionId => Promise.resolve().then(() => ctx.uiWorkspace.unpinSession(sessionId)),
            archiveSession: sessionId => invoke(() => ctx.uiWorkspace.archiveSession(sessionId)),
          setTakeover: next => takeover.set({ mode: next ? 'on' : 'off' }),
          reportNotice: message => noticeSource.set(String(message), 'success'),
            // Bulk archive is one call so a sweep and the priority view share the same
            // failure accounting: each session is still its own host write.
            archiveMany: sessionIds => Promise.allSettled((sessionIds || []).map(
              sessionId => Promise.resolve(ctx.uiWorkspace.archiveSession(sessionId)),
            )).then(results => ({
              archived: results.filter(result => result.status === 'fulfilled').length,
              failed: results.filter(result => result.status === 'rejected').length,
            })),
            unarchiveSession: sessionId => invoke(() => ctx.uiWorkspace.unarchiveSession(sessionId)),
            forkSession: sessionId => invoke(() => ctx.uiWorkspace.forkSession(sessionId)),
            renameSession: (sessionId, title) => ctx.sessions.using(
              sessionId,
              { source: 'workspaceOperation' },
              reference => reference.binding.session.rename(title),
            ).then((result) => {
              if (result?.ok === false) throw new Error(result.error?.message || 'rename failed')
              // The title is a Host projection: nudge a refresh so the row cannot
              // keep showing the old title when no live frame follows the rename.
              // It must not gate the dialog: a slow refresh is not a failed rename.
              try { Promise.resolve(ctx.sessions.refresh?.()).catch(() => {}) } catch { /* projection only */ }
            }),
            // Workspace titles are Host-owned: the dialog awaits this call so a
            // duplicate or blank title keeps the form open with the Host's reason
            // instead of closing on a failure the list never received.
            renameWorkspace: (workspaceId, title) => Promise.resolve().then(
              () => ctx.workspaces.rename(workspaceId, title),
            ),
            insertSessionBefore: (workspaceId, sessionId, beforeSessionId) => invoke(
              () => ctx.workspaces.insertSessionBefore(workspaceId, sessionId, beforeSessionId),
            ),
            insertWorkspaceBefore: (workspaceId, beforeWorkspaceId) => invoke(
              () => ctx.workspaces.insertBefore(workspaceId, beforeWorkspaceId),
            ),
            searchSessions: async (query, signal) => {
              if (typeof ctx.sessions?.searchStream === 'function') {
                const seen = new Map()
                let hasMore = false
                try {
                  for await (const frame of ctx.sessions.searchStream({ query, archived: 'include' }, signal)) {
                    if (signal?.aborted) break
                    if (frame?.type === 'matches' && Array.isArray(frame.items)) {
                      for (const item of frame.items) {
                        if (item?.sessionId !== undefined) seen.set(item.sessionId, item)
                      }
                    } else if (frame?.type === 'done') {
                      hasMore = frame.hasMore === true
                    }
                  }
                } catch (error) {
                  const failure = new Error(error?.message || 'session search failed')
                  const code = error?.code ?? error?.rpcError?.code
                  if (code !== undefined) failure.code = code
                  throw failure
                }
                return { items: [...seen.values()], hasMore }
              }
              const result = await Promise.resolve(ctx.sessions.search(query, signal))
              if (result?.ok === false) {
                // Keep the host's code: the disabled-index check reads it, and a
                // message-only error would hide a rename of the wording.
                const failure = new Error(result.error?.message || 'session search failed')
                if (result.error?.code !== undefined) failure.code = result.error.code
                throw failure
              }
              return result.value
            },
            pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
            createWorkspace: input => ctx.workspaces.create(input),
            reportFailure: report,
            copyText: (text) => invoke(async () => {
              if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return }
              throw new Error(hostT('notice.copyFailed'))
            }),
            clearNotice: () => noticeSource.set(null),
            // The stores themselves ride the face so the region can subscribe on its own.
            priorityStore: priorities,
            folderStore: folders,
            workspaceArchiveStore: workspaceArchive,
            uiStateStore: uiState,
            folderActions,
            uiStateActions,
            // Priority labels are plugin-owned state, so the write lives beside the
            // store rather than in the region that renders it.
            // Bulk edits land as one store write, so a large selection repaints once.
            setPriorities: (sessionIds, priorityId) => {
              const level = priorityLevel(priorityId)
              const next = { ...priorities.getSnapshot() }
              for (const sessionId of sessionIds) {
                if (level === undefined) delete next[sessionId]
                else next[sessionId] = level
              }
              priorities.set(next)
            },
            setPriority: (sessionId, priorityId) => {
              const next = { ...priorities.getSnapshot() }
              const level = priorityLevel(priorityId)
              if (level === undefined) delete next[sessionId]
              else next[sessionId] = level
              priorities.set(next)
            },
            // Workspace archiving is plugin-owned projection state, so the write
            // lives beside the store. A read-only (future-schema) snapshot never
            // writes, which keeps an older plugin from erasing newer marks.
            setWorkspaceArchived: (workspaceId, archived) => {
              const read = readArchivedWorkspaces(workspaceArchive.getSnapshot())
              if (read.mode === 'readonly') return
              const next = setWorkspaceArchived(read.state, workspaceId, archived)
              if (next !== read.state) workspaceArchive.set(next)
            },
            // The region only reads the accepted Config; the settings page owns the
            // writes, so this face stays free of a second appearance store.
            appearanceSource,
            nativeOpenSource,
            revealWorkspacePath: (path) => {
              const desktopFiles = ctx.get('remote')?.desktopFiles
              if (typeof desktopFiles?.open !== 'function') {
                noticeSource.set(hostT('notice.revealFailed'), 'warn')
                return
              }
              Promise.resolve(desktopFiles.open({ path, action: 'reveal' })).then((result) => {
                if (result?.ok !== false) return
                const message = result.error?.message || hostT('notice.revealFailed')
                noticeSource.set(`${hostT('notice.revealFailed')}：${message}`, 'warn')
                console.warn('[dsh-session-manager] reveal workspace path failed', result.error)
              }).catch((error) => {
                noticeSource.set(`${hostT('notice.revealFailed')}：${error?.message || String(error)}`, 'warn')
                console.warn('[dsh-session-manager] reveal workspace path failed', error)
              })
            },
            hooks: { notice: noticeSource, jobs: jobsSource },
          }),
        }, SessionManagerRegion)

      ctx.effect(() => ctx.slots.inject('sidebar.workspaces', () => {
        let dispose
        const arm = () => {
          if (readTakeover(takeover.getSnapshot()) === 'on') {
            if (dispose === undefined) dispose = registerRegion()
            return
          }
          if (dispose === undefined) return
          dispose()
          dispose = undefined
        }
        const stop = takeover.subscribe(arm)
        arm()
        return () => {
          stop()
          if (dispose !== undefined) { dispose(); dispose = undefined }
        }
      }), 'dsh-session-manager: browsing region')

      // Bundles carry their own configuration on the Plugins page. This page edits
      // the accepted Host Config the sidebar also reads, so the two surfaces can
      // never drift into separate stores. `ctx.inject` waits for the optional
      // settings service; without it the plugin still renders its own region.
      ctx.inject(['configForms'], (scoped) => {
        const forms = scoped.get('configForms')
        if (typeof forms?.get !== 'function') return
        const scope = forms.get(CONFIG_ID)
        if (scope === undefined) return
        scoped.effect(() => {
          appearanceSource.attach(scope)
          return () => appearanceSource.attach(undefined)
        }, 'dsh-session-manager: appearance source')
        scoped.effect(() => ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: BUNDLE_ID,
          locale: NS,
          registrant: '@pianner/dsh-session-manager',
          inject: () => ({
            t: hostT,
            scope,
            takeover,
            setTakeover: next => takeover.set({ mode: next ? 'on' : 'off' }),
          }),
        }, SessionManagerConfigPage)), 'dsh-session-manager: plugin configuration')
      })

      // The desktopFiles Remote's availability check gates the row menu's reveal
      // action. Absent on a Host without a desktop, so the action is never shown
      // there. DSH 0.4 removed the Session Remote's openWorkspacePath and
      // canOpenWorkspacePath; desktopFiles is the maintained replacement (and is
      // already published by the 0.3.0-rc.2 baseline).
      ctx.inject(['remote', 'remote:desktopFiles'], (scoped) => {
        const desktopFiles = scoped.get('remote')?.desktopFiles
        if (typeof desktopFiles?.canOpen !== 'function') return
        let alive = true
        Promise.resolve(desktopFiles.canOpen()).then((result) => {
          if (alive) nativeOpenSource.setAvailable(result?.ok === true && result.value === true)
        }).catch(() => { /* a failed probe reads as no desktop */ })
        scoped.effect(() => () => { alive = false; nativeOpenSource.setAvailable(false) }, 'dsh-session-manager: native open availability')
      })

      // The foot of the sidebar carries the way back while the region is handed to
      // the shipped browser: without it, yielding would be a one-way door.
      ctx.effect(() => {
        // The foot action is an extra, not a requirement: a build without the slot
        // (or one that rejects the name) must still mount the browsing region.
        try {
          return ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
            name: 'sidebar.footer.action',
            id: 'dsh-session-manager-takeover',
            order: 900,
            locale: NS,
            registrant: '@pianner/dsh-session-manager',
            inject: () => ({
              takeover,
              resumeHint,
              setTakeover: next => takeover.set({ mode: next ? 'on' : 'off' }),
            }),
          }, TakeoverFooterAction))
        } catch (error) {
          console.warn('[dsh-session-manager] footer toggle unavailable', error)
          return undefined
        }
      }, 'dsh-session-manager: takeover toggle')

      // The subagent dropdown, rebuilt so each row carries its model and effort:
      // the root-session count in the header actions and the child-session
      // breadcrumb switcher both shadow the native seats by id/priority. A
      // registration the Host rejects leaves the native dropdown in place.
      const subagentActions = {
        open: address => ctx.uiWorkspace.openSession(address),
        openAside: (address) => {
          const sidebar = ctx.get('sidebarRight')
          if (typeof sidebar?.openResource !== 'function') return
          const query = new URLSearchParams({ parent: address.parentSessionId, mode: address.mode })
          sidebar.openResource(`dsh-resource://subagentchat/session/${encodeURIComponent(address.childSessionId)}?${query}`, {
            kind: 'subagentchat',
            preferNewPane: true,
          })
        },
        prepare: (parentId) => {
          Promise.resolve().then(async () => {
            await ctx.sessions.refreshProjections?.(parentId)
            const parent = ctx.sessions.list?.getSnapshot?.()?.projectionsBySession?.[parentId]
            if (parent?.state !== 'ready') return
            for (const entry of parent.values?.subagentCatalog ?? []) {
              if (entry.mode === 'external') continue
              const state = ctx.sessions.list.getSnapshot()
              const childState = state.projectionsBySession?.[entry.id]?.state
              if (state.byId?.[entry.id]?.formatStatus === 'migration-required' || childState === 'migration-required' || childState === 'error') continue
              await ctx.sessions.refreshProjections?.(entry.id)
            }
          }).catch(error => console.warn('[dsh-session-manager] subagent catalog refresh failed', error))
        },
      }
      const FOOTER = 'conversation.session.header.actions.subagent.footer'
      const footerAvailable = {
        getSnapshot: () => (ctx.slots.entries?.(FOOTER)?.length ?? 0) > 0,
        subscribe: listener => (typeof ctx.slots.subscribe === 'function' ? ctx.slots.subscribe(FOOTER, listener) : () => {}),
      }
      const tryRegister = (label, variants) => {
        for (const [options, Component] of variants) {
          try { return ctx.slots.register(options, Component) } catch (error) {
            console.warn(`[dsh-session-manager] ${label} registration rejected`, error)
          }
        }
        return undefined
      }
      ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => {
        const base = {
          name: 'conversation.session.header.actions',
          id: 'subagent-catalog',
          priority: SLOT_PRIORITY,
          order: 10,
          locale: NS,
          registrant: '@pianner/dsh-session-manager',
          inject: () => ({ actions: subagentActions, hooks: { footerAvailable } }),
        }
        // The agent-team task board renders into the footer seat the native
        // catalog declares; declaring it here keeps that board visible.
        return tryRegister('subagent catalog', [
          [{ ...base, children: { [FOOTER]: { kind: 'list', scope: 'session' } } }, RootSubagentAction],
          [base, RootSubagentAction],
        ])
      }), 'dsh-session-manager: subagent catalog')
      ctx.effect(() => ctx.slots.inject('conversation.session.header.lineage', () => tryRegister('subagent lineage', [[{
        name: 'conversation.session.header.lineage',
        priority: SLOT_PRIORITY,
        locale: NS,
        registrant: '@pianner/dsh-session-manager',
        inject: () => ({ actions: subagentActions }),
      }, SubagentLineage]])), 'dsh-session-manager: subagent lineage')
      ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => tryRegister('session workspace', [[{
        name: 'conversation.session.header.actions',
        id: 'dsh-session-manager-workspace',
        // Ahead of the preset label (-10): the workspace reads as part of the title.
        order: -20,
        locale: NS,
        registrant: '@pianner/dsh-session-manager',
        inject: () => ({
          // Bound: the Host source keeps its state on `this`, so a detached
          // `subscribe` threw inside the badge and the badge never rendered.
          workspaceList: ctx.workspaces?.list === undefined ? undefined : {
            getSnapshot: () => ctx.workspaces.list.getSnapshot(),
            subscribe: listener => ctx.workspaces.list.subscribe(listener),
          },
        }),
      }, SessionWorkspaceBadge]])), 'dsh-session-manager: session workspace')
      ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => tryRegister('session model', [[{
        name: 'conversation.session.header.actions',
        id: 'dsh-session-manager-model',
        // Right after the preset label (-10): both say how this session runs, and
        // the subagent count (10) and background tasks (20) stay together after it.
        order: -5,
        locale: NS,
        registrant: '@pianner/dsh-session-manager',
      }, SessionModelBadge]])), 'dsh-session-manager: session model')
    }

    module.exports = { inject, apply }

    return module.exports
  },
})
