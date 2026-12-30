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

    const DOT = Object.freeze({
      PENDING: 'pending',
      RUNNING: 'running',
      SUBAGENT: 'subagent',
      JOB: 'job',
      FAILED: 'failed',
      UNREAD: 'unread',
      IDLE: 'idle',
    })

    const STATE_DOT = Object.freeze({
      DONE: 'done',
      WARNING: 'warning',
      ONGOING: 'ongoing',
      ERROR: 'error',
      IDLE: 'idle',
    })

    const SUBAGENT_ORIGIN = 'subagent'

    const ARCHIVED_FILTER = Object.freeze({ DEFAULT: 'default', SHOW: 'show', ONLY: 'only' })

    const UNGROUPED_KEY = ''

    const JOB_RUNNING = 'running'
    const JOB_STOPPING = 'stopping'
    const JOB_FAILED = 'failed'

    const EXTERNAL_MODE = 'external'

    const MAX_DEPTH = 64

    function snapshotOf(store) {
      if (!store) return undefined
      if (typeof store.getSnapshot === 'function') return store.getSnapshot()
      if (typeof store.get === 'function') return store.get()
      return undefined
    }

    function pendingKind(value) {
      if (typeof value === 'string') return value
      if (value && typeof value === 'object' && typeof value.kind === 'string') return value.kind
      return undefined
    }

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

    function descendantsOf(children, id) {
      const found = new Set()
      let frontier = children.get(id) || []
      let depth = 0
      while (frontier.length > 0 && depth++ < MAX_DEPTH) {
        const next = []
        for (const child of frontier) {
          if (child === id || found.has(child)) continue
          found.add(child)
          next.push(...(children.get(child) || []))
        }
        frontier = next
      }
      return found
    }

    function buildRollup(list, jobsSnapshot) {
      const children = buildChildren(list)
      const byId = list?.byId || {}
      const projections = list?.projectionsBySession || {}
      const rows = jobsSnapshot?.rows || {}
      const rollup = new Map()

      const projectionValuesOf = (id) => byId[id]?.projectionValues ?? projections[id]?.values

      const ownRecord = (id) => {
        const timing = projectionValuesOf(id)?.subagentTiming
        const isChild = byId[id]?.origin === SUBAGENT_ORIGIN
        const abnormal = isChild && timing && timing.active === undefined && timing.lastTurnCompleted === false ? 1 : 0
        let running = 0
        let stopping = 0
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

    function watchTargets(ids, children) {
      const out = new Set()
      for (const id of ids || []) {
        if (typeof id !== 'string' || id === '') continue
        if (out.has(id)) continue
        out.add(id)
        if (!children || typeof children.get !== 'function') continue
        for (const child of descendantsOf(children, id)) out.add(child)
      }
      return [...out]
    }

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
      const self = status.running === undefined ? record.selfRunning : status.running === true
      const jobBusy = record.jobsRunning + record.jobsStopping
      const subagentBusy = record.subagentsRunning
      const ownJobs = (record.jobsRunningSelf || 0) + (record.jobsStoppingSelf || 0)
      const unread = status.completionUnread === true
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

    function orderByRecency(ids, byId) {
      return ids
        .filter(id => byId?.[id])
        .map(id => ({ id, rank: Number(byId[id].updatedAt) || 0 }))
        .sort((left, right) => (right.rank - left.rank) || (left.id < right.id ? -1 : 1))
        .map(entry => entry.id)
    }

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

    function moveAnchor(input) {
      const order = input.order || []
      const from = order.indexOf(input.movingId)
      if (from === -1) return undefined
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
      if (insertAt === from) return undefined
      if (insertAt < 0 || insertAt > without.length) return undefined
      const anchor = without[insertAt]
      return anchor === undefined ? null : anchor
    }

    function reorderTo(input) {
      const order = input.order || []
      const anchor = moveAnchor(input)
      if (anchor === undefined) return undefined
      const without = order.filter(id => id !== input.movingId)
      const at = anchor === null ? without.length : without.indexOf(anchor)
      return [...without.slice(0, at), input.movingId, ...without.slice(at)]
    }

    function pinRepinPlan(current, desired) {
      let tail = 0
      while (tail < current.length && tail < desired.length
        && current[current.length - 1 - tail] === desired[desired.length - 1 - tail]) tail++
      const changed = desired.length - tail
      return {
        toUnpin: current.slice(0, changed),
        toPin: desired.slice(0, changed).reverse(),
      }
    }

    function visibleTopLevelIds(list) {
      const ids = list?.ids || []
      const byId = list?.byId || {}
      return ids.filter(id => {
        const row = byId[id]
        if (!row) return false
        return row.origin !== SUBAGENT_ORIGIN
      })
    }

    function dotPlan(status) {
      const primary = status.pending ? STATE_DOT.WARNING
        : status.dot === DOT.UNREAD ? STATE_DOT.DONE
            : status.dot === DOT.IDLE ? STATE_DOT.IDLE
              : STATE_DOT.ONGOING
      return { primary }
    }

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
        const sessions = ordered.filter(id => !(pinnedSet.has(id) && !archivedSet.has(id)))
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

    function ungroupedLabel(labels) {
      return labels?.ungrouped || '未分组'
    }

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

    function formatRelative(bucket, strings) {
      if (!bucket || bucket.unit === 'none') return ''
      if (bucket.unit === 'now') return strings.now
      const suffix = strings[bucket.unit]
      return suffix === undefined ? '' : `${bucket.n}${suffix}`
    }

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

    const FOLDER_SCHEMA_VERSION = 1

    const FOLDER_ALL = '__all__'

    const FOLDER_UNFILED = '__unfiled__'

    const FOLDER_NAME_MAX = 40

    const FOLDER_MAX_PER_WORKSPACE = 20

    const FOLDER_INIT = Object.freeze({
      v: FOLDER_SCHEMA_VERSION,
      workspaces: Object.freeze({}),
    })

    const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

    const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/

    function isPlainObject(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value)
    }

    function isSafeKey(key) {
      return typeof key === 'string' && key !== '' && !UNSAFE_KEYS.has(key)
    }

    function isFolderState(state) {
      return isPlainObject(state) && state.v === FOLDER_SCHEMA_VERSION && isPlainObject(state.workspaces)
    }

    function memberSet(memberIds) {
      if (memberIds instanceof Set) return new Set(memberIds)
      return new Set(Array.isArray(memberIds) ? memberIds.filter(id => typeof id === 'string') : [])
    }

    function sanitizeFolder(value) {
      if (!isPlainObject(value)) return undefined
      if (typeof value.id !== 'string' || !value.id.startsWith('f-')) return undefined
      if (typeof value.name !== 'string') return undefined
      const name = value.name.trim()
      if (name === '' || name.length > FOLDER_NAME_MAX || CONTROL_CHARACTERS.test(name)) return undefined
      return { id: value.id, name }
    }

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

    function readFolderState(raw) {
      if (raw === undefined || raw === null || raw === FOLDER_INIT) return { mode: 'empty', state: FOLDER_INIT }
      if (!isPlainObject(raw)) return { mode: 'readonly', reason: 'unrecognized', state: FOLDER_INIT }
      if (raw.v === FOLDER_SCHEMA_VERSION) return { mode: 'ok', state: sanitizeFolderState(raw) }
      if (Number.isInteger(raw.v) && raw.v > FOLDER_SCHEMA_VERSION) return { mode: 'readonly', reason: 'newer', state: FOLDER_INIT }
      return { mode: 'readonly', reason: 'unrecognized', state: FOLDER_INIT }
    }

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

    const SESSION_PAGE_BASE = 5

    const PAGE_SIZE_PRESETS = Object.freeze([5, 8, 12])

    const PAGE_SIZE_DEFAULT = SESSION_PAGE_BASE

    const SESSION_PAGE_AUTO_MAX = 50

    const ARCHIVED_WORKSPACES_SCHEMA_VERSION = 1

    const ARCHIVED_WORKSPACES_INIT = Object.freeze({
      v: ARCHIVED_WORKSPACES_SCHEMA_VERSION,
      workspaceIds: Object.freeze([]),
    })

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

    function archivedWorkspaceIdsOf(raw) {
      return new Set(readArchivedWorkspaces(raw).state.workspaceIds)
    }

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

    function workspaceLabels(workspaces) {
      const labels = new Map()
      for (const workspace of workspaces || []) {
        const label = workspace.title || workspaceLabelOf(workspace.path)
        for (const id of workspace.sessionIds || []) if (!labels.has(id)) labels.set(id, label)
      }
      return labels
    }

    function workspacePaths(workspaces) {
      const paths = new Map()
      for (const workspace of workspaces || []) {
        if (typeof workspace.path !== 'string' || workspace.path === '') continue
        for (const id of workspace.sessionIds || []) if (!paths.has(id)) paths.set(id, workspace.path)
      }
      return paths
    }

    function modelSelectionOf(list, id) {
      const selection = list?.byId?.[id]?.projectionValues?.modelSelection
        ?? list?.projectionsBySession?.[id]?.values?.modelSelection
      const shown = selection?.next ?? selection?.lastUsed
      if (!shown || typeof shown.provider !== 'string' || typeof shown.model !== 'string') return undefined
      if (shown.provider === '' || shown.model === '') return undefined
      const effort = typeof shown.reasoningEffort === 'string' && shown.reasoningEffort !== '' ? shown.reasoningEffort : undefined
      return effort === undefined ? { provider: shown.provider, model: shown.model } : { provider: shown.provider, model: shown.model, effort }
    }

    function modelText(selection) {
      if (!selection) return ''
      return selection.effort === undefined ? selection.model : `${selection.model} · ${selection.effort}`
    }

    function sharedRouteSuffix(models) {
      const ids = [...new Set([...(models || [])].filter(id => typeof id === 'string' && id !== ''))]
      const counts = new Map()
      for (const id of ids) {
        const parts = id.split('-')
        const tail = []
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

    function shortModel(model, suffix = '') {
      const id = String(model ?? '')
      return suffix !== '' && id.endsWith(suffix) && id.length > suffix.length ? id.slice(0, -suffix.length) : id
    }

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

    function subagentEntries(list, children, parentId) {
      const ids = children.get(parentId) || []
      if (ids.length === 0) return []
      const catalog = list?.projectionsBySession?.[parentId]?.values?.subagentCatalog
        ?? list?.byId?.[parentId]?.projectionValues?.subagentCatalog
        ?? []
      const entryOf = new Map()
      for (const entry of Array.isArray(catalog) ? catalog : []) if (entry && typeof entry.id === 'string') entryOf.set(entry.id, entry)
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

    function entryName(entry) {
      return entry.mode === 'continuable' || entry.mode === 'external' ? (entry.name || entry.id) : entry.id
    }

    function completedEntry(entry, summary) {
      return entry.mode !== 'external' && entry.activity === 'inactive'
        && summary?.projectionValues?.subagentTiming?.lastTurnCompleted === true
    }

    function tokenTotal(usage) {
      if (!usage || typeof usage !== 'object') return undefined
      const parts = [usage.uncachedInputTokens, usage.outputTokens, usage.cacheReadTokens, usage.cacheWriteTokens]
      if (parts.every(value => typeof value !== 'number')) return undefined
      return parts.reduce((sum, value) => sum + (typeof value === 'number' ? value : 0), 0)
    }

    function formatTokenCount(value) {
      const scaled = (n) => (n < 100 ? (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.round(n)))
      if (value < 1000) return String(value)
      if (value < 1_000_000) return `${scaled(value / 1000)}K`
      return `${scaled(value / 1_000_000)}M`
    }

    function activeDurationMs(summary, running, now) {
      const timing = summary?.projectionValues?.subagentTiming
      if (!timing || typeof timing.settledMs !== 'number') return undefined
      if (!timing.active) return timing.settledMs
      const end = running ? now : timing.active.through
      return timing.settledMs + Math.max(0, end - timing.active.since)
    }

    function durationParts(ms) {
      const total = Math.floor(Math.max(0, ms) / 1000)
      return {
        days: Math.floor(total / 86400),
        hours: Math.floor(total / 3600) % 24,
        minutes: Math.floor(total / 60) % 60,
        seconds: total % 60,
      }
    }

    function subagentParentOf(list, sessionId) {
      for (const [parentId, snapshot] of Object.entries(list?.projectionsBySession || {})) {
        if (snapshot?.values?.subagentCatalog?.some?.(entry => entry?.id === sessionId)) return parentId
      }
      const row = list?.byId?.[sessionId]
      return row?.origin === 'subagent' && typeof row.parentId === 'string' ? row.parentId : undefined
    }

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

    function explainRenameFailure(message) {
      const text = String(message ?? '')
      const preset = /Unknown agent preset:\s*([^\s"']+)/i.exec(text)
      if (preset !== null) return { kind: 'preset', preset: preset[1] }
      if (/resume failed/i.test(text)) return { kind: 'resume' }
      return { kind: 'other' }
    }

    function explainWorkspaceRenameFailure(message) {
      const text = String(message ?? '')
      if (/workspace\/name-conflict|already in use/i.test(text)) {
        const named = /Workspace name '([^']*)' is already in use/i.exec(text)
        return { kind: 'conflict', name: named === null ? '' : named[1] }
      }
      if (/non-blank title/i.test(text)) return { kind: 'blank' }
      return { kind: 'other' }
    }

    function readTakeover(raw) {
      return raw?.mode === 'off' ? 'off' : 'on'
    }

    const APPEARANCE_DEFAULT = Object.freeze({ indent: 'standard', density: 'standard' })

    const APPEARANCE_PRESETS = Object.freeze({
      indent: Object.freeze(['minimal', 'compact', 'standard', 'roomy', 'expansive']),
      density: Object.freeze(['compact', 'standard', 'roomy']),
    })

    const INDENT_STEP = Object.freeze({
      minimal: 4,
      compact: 8,
      standard: 12,
      roomy: 16,
      expansive: 20,
    })

    const ROW_GAP = Object.freeze({ compact: 0, standard: 2, roomy: 4 })

    function appearanceValue(key, value) {
      return APPEARANCE_PRESETS[key].includes(value) ? value : 'standard'
    }

    function appearanceOf(value) {
      return {
        indent: appearanceValue('indent', value?.indent),
        density: appearanceValue('density', value?.density),
      }
    }

    function isDefaultAppearance(value) {
      const appearance = appearanceOf(value)
      return appearance.indent === 'standard' && appearance.density === 'standard'
    }

    function pageSizeOf(value) {
      return PAGE_SIZE_PRESETS.includes(value?.pageSize) ? value.pageSize : PAGE_SIZE_DEFAULT
    }

    const CONFIG_DEFAULT = Object.freeze({
      ...APPEARANCE_DEFAULT,
      pageSize: PAGE_SIZE_DEFAULT,
    })

    function isDefaultConfig(value) {
      return isDefaultAppearance(value) && pageSizeOf(value) === PAGE_SIZE_DEFAULT
    }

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

    function pageRows(ids, limit, required = 0) {
      const effective = Math.max(Number.isFinite(limit) ? limit : ids.length, required)
      if (effective >= ids.length) return { visible: [...ids], hiddenCount: 0 }
      return { visible: ids.slice(0, effective), hiddenCount: ids.length - effective }
    }

    function nextPageLimit(limit, hiddenCount, base = SESSION_PAGE_BASE) {
      if (hiddenCount <= base) return Number.MAX_SAFE_INTEGER
      return (Number.isFinite(limit) ? limit : base) + base
    }

    function workspaceLabelOf(cwd) {
      if (typeof cwd !== 'string' || cwd === '') return ''
      const parts = cwd.split(/[\\/]+/).filter(part => part !== '')
      return parts.length === 0 ? cwd : parts[parts.length - 1]
    }

    const UI_STATE_SCHEMA_VERSION = 1

    const UI_STATE_MAX_PAGE = 500

    const UI_PRIORITY_LEVELS = Object.freeze(['p1', 'p2', 'p3', 'p4'])
    const UI_PRIORITY_LEGACY = Object.freeze({ red: 'p1', amber: 'p2', green: 'p3', blue: 'p4' })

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
      'config.summary': '配置会话列表缩进、行密度、默认展开行数与左侧接管状态。',
      'config.renderFailed': '会话管理器设置页渲染失败。',
      'config.retry': '重试',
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
      'config.summary': 'Configure sidebar indentation, row density, page size, and sidebar takeover.',
      'config.renderFailed': 'Failed to render Session Manager settings.',
      'config.retry': 'Retry',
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


    /*!
     * @pianner/dsh-session-manager — region stylesheet.
     * Inlined into `client/client.js` by `scripts/build-client.mjs`.
     * License: MIT.
     */

    const css = `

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

    .dsm-heading-row,.dsm-project-header{position:sticky;top:0;z-index:1;display:flex;align-items:center;box-sizing:border-box;height:32px;background:var(--dsw-alias-bg-layer-2);border-bottom:0.5px solid var(--dsw-alias-border-l2)}
    .dsm-heading-header{display:flex;align-items:center;flex:1;min-width:0;height:32px;padding:0 8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;text-align:left;cursor:pointer}
    @media (hover:hover){.dsm-heading-header:hover{background:var(--dsw-alias-interactive-bg-hover)}}
    .dsm-heading-header:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    .dsm-heading-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-secondary)}
    .dsm-heading-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
    .dsm-section-row{position:sticky;top:0;z-index:2;display:flex;align-items:center;height:32px;background:var(--dsw-specific-sidebar-fill)}

    [data-platform='darwin'] .dsm-heading-row,[data-platform='darwin'] .dsm-project-header,[data-platform='darwin'] .dsm-section-row,[data-platform='darwin'] .dsm-queue-head{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
    .dsm-workspace-action{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:20px;flex:0 0 24px;margin-right:4px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);opacity:1;cursor:pointer}
    @media (hover:hover){.dsm-workspace-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}

    .dsm-workspace-menu{opacity:.72}

    .dsm-empty-row{padding:2px 8px 8px 32px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}

    .dsm-workspace-start{margin-left:4px}
    .dsm-section-header{display:flex;align-items:center;flex:1;min-width:0;height:32px;touch-action:none;padding:0 8px;padding-inline-start:var(--dsm-indent-section,20px);border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
    @media (hover:hover){.dsm-section-header:hover{background:var(--dsw-alias-interactive-bg-hover)}}
    .dsm-section-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;margin:0 6px 0 4px}
    .dsm-section-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
    .dsm-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;color:var(--dsw-alias-label-tertiary)}

    .dsm-slot{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px;color:var(--dsw-alias-label-tertiary)}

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

    .dsm-body[data-filter="only"] .dsm-row[data-archived="true"]{opacity:1}
    .dsm-row[data-dragging="true"]{opacity:.45}
    .dsm-row[data-drop="before"]{box-shadow:inset 0 2px 0 0 var(--dsw-alias-state-business-primary)}
    .dsm-row[data-drop="after"]{box-shadow:inset 0 -2px 0 0 var(--dsw-alias-state-business-primary)}
    .dsm-dot-slot{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:20px;position:relative}

    .dsm-dot-slot::after{content:'';position:absolute;inset:-6px -2px}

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
      Button, FailureNotice, Input, Menu, MenuSurface, Modal, Pill, SegmentedControl, SettingsForm, StateDot, Switch, Tag, Toast,
      writeClipboard: writeClipboardPrimitive,
      IconSearchOutlineRegular, IconSlidersTwoOutlineRegular, IconProjectAddOutlineRegular,
      IconFolderCloseRegular, IconFolderOpenRegular, IconChevronDownOutlineRegular,
      IconChevronRightOutlineRegular, IconPlusOutlineRegular, IconPinFillRegular, IconCloseFillRegular,
      IconEllipsisOutlineRegular, IconChevronsUpDownOutlineRegular, IconClockOutlineRegular,
      IconArchiveOffOutlineRegular, IconArchiveCheckOutlineRegular, IconQueueOutlineRegular,
      IconCheckOutlineRegular,
      IconPauseOutlineRegular, IconPlayOutlineRegular,
    } = primitives
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const NS = 'dsh-session-manager'

    const SLOT_PRIORITY = -2

    const PINNED_KEY = '__pinned__'

    const PRIORITY = Object.freeze(['p1', 'p2', 'p3', 'p4'])

    const PRIORITY_LEGACY = Object.freeze({ red: 'p1', amber: 'p2', green: 'p3', blue: 'p4' })

    function priorityLevel(value) {
      if (value === undefined || value === null) return undefined
      const id = PRIORITY_LEGACY[value] ?? value
      return PRIORITY.includes(id) ? id : undefined
    }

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

    const PRIORITY_KEY = 'dsh-session-manager.priority'

    function priorityStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore({}, { persist: { name: 'dsh-session-manager.priority' } })
      } catch {
        return observable({})
      }
    }

    const FOLDER_KEY = 'dsh-plugin:dsh-session-manager:folders'

    const FOLDER_RESERVED_NAMES = Object.freeze(['全部', '未分类', 'All', 'Unfiled'])

    function folderStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore(FOLDER_INIT, { persist: { name: FOLDER_KEY } })
      } catch {
        return observable(FOLDER_INIT)
      }
    }

    const TAKEOVER_KEY = 'dsh-plugin:dsh-session-manager:takeover'

    function takeoverStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore({ mode: 'on' }, { persist: { name: TAKEOVER_KEY } })
      } catch {
        return observable({ mode: 'on' })
      }
    }

    const RESUME_HINT_KEY = 'dsh-plugin:dsh-session-manager:resume-hint'

    function resumeHintStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore({ shown: false }, { persist: { name: RESUME_HINT_KEY } })
      } catch {
        return observable({ shown: false })
      }
    }

    function readResumeHint(raw) {
      return raw?.shown === true
    }

    const ARCHIVED_WORKSPACES_KEY = 'dsh-plugin:dsh-session-manager:archived-workspaces'

    function archivedWorkspacesStore(require) {
      try {
        const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
        return createSnapshotStore(ARCHIVED_WORKSPACES_INIT, { persist: { name: ARCHIVED_WORKSPACES_KEY } })
      } catch {
        return observable(ARCHIVED_WORKSPACES_INIT)
      }
    }

    const UI_STATE_KEY = 'dsh-plugin:dsh-session-manager:ui-state'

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

    const CONFIG_ID = 'dsh-session-manager'

    const BUNDLE_ID = '@pianner/dsh-session-manager'

    const DEFAULT_APPEARANCE_SNAPSHOT = Object.freeze({ value: APPEARANCE_DEFAULT })

    function newFolderId() {
      try {
        if (typeof globalThis.crypto?.randomUUID === 'function') return `f-${globalThis.crypto.randomUUID()}`
      } catch { /* fall through to the timestamp form */ }
      return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    }

    const DRAG_THRESHOLD_PX = 4

    const scrollMemory = new Map()

    let gestureForwarding = false

    const pointerGesture = {
      kind: null, id: null, accountId: null, order: null, scope: null,
      startX: 0, startY: 0, pointerId: null, active: false, moved: false,
      targetId: null, half: null, targetScope: null, folderId: null,
    }

    let markFrame = null
    let markPending = null

    function scheduleMark(onMark, mark) {
      markPending = { onMark, mark }
      if (markFrame !== null) return
      if (typeof requestAnimationFrame !== 'function') { flushMark(); return }
      markFrame = requestAnimationFrame(flushMark)
    }

    function flushMark() {
      markFrame = null
      const pending = markPending
      markPending = null
      if (pending !== null) pending.onMark(pending.mark)
    }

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

    function scrollStep() {
      scrollFrame = null
      const host = pointerGesture.scrollHost
      if (!host || pointerGesture.edge === 0 || pointerGesture.active !== true) return
      host.scrollTop += pointerGesture.edge * 8
      scrollFrame = requestAnimationFrame(scrollStep)
    }

    let scrollFrame = null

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
      try { event.currentTarget?.setPointerCapture?.(event.pointerId) } catch { /* forwarding covers it */ }
      bindGestureForwarding()
      event.stopPropagation?.()
    }

    function bindGestureForwarding() {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
      if (gestureForwarding) return
      gestureForwarding = true
      document.addEventListener('pointermove', forwardGesture, true)
      document.addEventListener('pointerup', forwardGesture, true)
      document.addEventListener('pointercancel', forwardGesture, true)
    }

    function unbindGestureForwarding() {
      if (!gestureForwarding) return
      gestureForwarding = false
      document.removeEventListener('pointermove', forwardGesture, true)
      document.removeEventListener('pointerup', forwardGesture, true)
      document.removeEventListener('pointercancel', forwardGesture, true)
    }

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

    function gestureMove(kind, event, attribute, onMark) {
      if (pointerGesture.kind !== kind || pointerGesture.pointerId !== event.pointerId) return false
      if (!pointerGesture.active) {
        const dx = Math.abs(event.clientX - pointerGesture.startX)
        const dy = Math.abs(event.clientY - pointerGesture.startY)
        if (dx < DRAG_THRESHOLD_PX && dy < DRAG_THRESHOLD_PX) return false
        pointerGesture.active = true
      }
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

    function gestureUp(kind, commit) {
      if (pointerGesture.kind !== kind) return
      const wasActive = pointerGesture.active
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

    function elementUnder(event, attribute) {
      if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
        const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest?.(`[${attribute}]`)
        if (hit) return hit
      }
      const target = event.target
      if (target?.getAttribute?.(attribute) !== undefined && target?.getAttribute?.(attribute) !== null) return target
      return target?.closest?.(`[${attribute}]`) ?? null
    }

    const STYLE_MARKER = 'data-dsh-session-manager'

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

    function StatusCell({ status, t }) {
      const plan = dotPlan(status)
      const label = []
      if (status.pending === 'approval') label.push(t('status.approval'))
      if (status.pending === 'plan-review') label.push(t('status.planReview'))
      if (status.pending === 'question') label.push(t('status.question'))
      if (status.activity.self) label.push(t('status.running'))
      if (status.activity.subagents.running > 0) label.push(t('status.subagents', { n: status.activity.subagents.running }))
      if (status.activity.jobs.own > 0) label.push(t('status.jobs', { n: status.activity.jobs.own }))
      if (status.activity.jobs.subtree > 0) label.push(t('status.subagentJobs', { n: status.activity.jobs.subtree }))
      if (label.length === 0) label.push(status.unread ? t('status.unread') : t('status.idle'))
      const description = label.join('，')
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

    function TimeCell({ status, updatedAt, t }) {
      const now = useSyncExternalStore(clock.subscribe, clock.getSnapshot)
      let text = formatRelative(relativeTime(Number(updatedAt) || 0, now), {
        now: t('time.now'), minutes: t('time.minutes'), hours: t('time.hours'),
        days: t('time.days'), months: t('time.months'), years: t('time.years'),
      })
      if (status.pending === 'approval') text = t('status.approval')
      else if (status.pending === 'plan-review') text = t('status.planReview')
      else if (status.pending === 'question') text = t('status.question')
      return h('span', {
        className: 'dsm-time',
        title: text,
        'data-status-label': status.pending === undefined ? undefined : 'true',
      }, text)
    }

    function hoverTitle(title, workspaceLabel, summary, modelLine) {
      const lines = [title]
      if (workspaceLabel) lines.push(workspaceLabel)
      if (summary?.cwd) lines.push(summary.cwd)
      if (modelLine) lines.push(modelLine)
      return lines.join('\n')
    }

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

    function subagentCopies(entry, t) {
      const name = entry.name || entry.label
      return [
        h(CopyChip, { key: 'name', value: name, label: t('copy.name'), title: t('copy.nameTitle', { value: name }), t }),
        h(CopyChip, { key: 'id', value: entry.id, label: t('copy.id'), title: t('copy.idTitle', { value: entry.id }), t }),
      ]
    }

    function SubagentList({ parentId, entries, currentId, onOpen, t }) {
      return h('div', { className: 'dsm-subs-list', role: 'group', 'aria-label': t('subagents.list') },
        entries.map((entry) => {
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
          { id: pinned ? 'unpin' : 'pin', label: pinned ? t('menu.unpin') : t('menu.pin') },
          { id: 'rename', label: t('menu.rename') },
          { id: 'fork', label: t('menu.fork') },
          { id: archived ? 'unarchive' : 'archive', label: archived ? t('menu.unarchive') : t('menu.archive') },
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
        const more = [
          { id: 'moveUp', label: t('menu.moveUp') },
          { id: 'moveDown', label: t('menu.moveDown') },
        ]
        const references = []
        if (summary?.cwd) references.push({ id: 'copyCwd', label: t('menu.copyCwd') })
        if (workspacePath) references.push({ id: 'copyWorkspacePath', label: t('menu.copyWorkspacePath') })
        if (workspacePath && canReveal) references.push({ id: 'revealWorkspace', label: revealLabel })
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
      const modelLine = model === undefined ? '' : t('hover.model', { model: modelText(model) })
      const titleNode = h('span', { className: 'dsm-title', title: hoverTitle(title, workspaceLabel ?? workspaceHint, summary, modelLine) }, ...titleParts(title, titleMatch))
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
        draggable: false,
        'data-current': String(sessionId === currentId),
        'data-archived': String(archived),
        'data-unread': String(status.unread),
        'data-dragging': String(dragging),
        'data-drop': drop || undefined,
        'data-dsm-session': sessionId,
        'data-dsm-scope': scope,
        'data-flat': flat ? 'true' : undefined,
        'data-stacked': stacked ? 'true' : undefined,
        'aria-selected': String(sessionId === currentId),
        onClick: (event) => {
          if (pointerGesture.moved) { pointerGesture.moved = false; event?.preventDefault?.(); return }
          if (event?.target?.closest?.('[role="menu"], [role="menuitem"], [data-stub="menu-list"]')) return
          if (event?.target?.closest?.('.dsm-select')) return
          onOpen(sessionId)
        },
        ...contextMenuProps,
        onPointerDown: canReorder ? (event) => {
          if (event.target?.closest?.('button, a, input, [role="menuitem"], [role="menu"]')) return
          gestureDown('session', sessionId, event, { accountId, order: accountOrder, scope })
        } : undefined,
        onPointerMove: canReorder ? (event) => {
          if (pointerGesture.accountId !== accountId) return
          const active = gestureMove('session', event, 'data-dsm-session', (mark) => {
            if (mark !== null && mark.scope !== pointerGesture.scope) {
              onDragOverRow(null)
              return
            }
            onDragOverRow(mark === null ? null : { sessionId: mark.id, half: mark.half })
          })
          if (active && pointerGesture.published !== true) {
            pointerGesture.published = true
            onDragStart({ sessionId, accountId })
          }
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
          if (folderId === null && onAssignFolder !== undefined && event !== undefined) {
            const hit = elementUnder(event, 'data-dsm-folder-id')
            if (hit?.getAttribute?.('data-dsm-folder-ws') === accountId) {
              folderId = hit.getAttribute('data-dsm-folder-id')
            }
          }
          const targetScope = pointerGesture.targetScope
          const crossFolder = hasRowTarget && typeof targetScope === 'string' && targetScope !== pointerGesture.scope
            && typeof accountId === 'string' && targetScope.startsWith(`${accountId}:`)
          if (crossFolder) {
            const targetFolder = targetScope.slice(accountId.length + 1)
            folderId = targetFolder === '' ? null : targetFolder
          }
          pointerGesture.folderId = null
          onFolderOver?.(null)
          if (active && (bulkMulti || !hasRowTarget || crossFolder) && folderId !== null && onAssignFolder !== undefined) {
            pointerGesture.kind = null
            pointerGesture.active = false
            pointerGesture.moved = true
            pointerGesture.element = null
            unbindGestureForwarding()
            flushMark()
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

    const SessionRowCell = React.memo(SessionRow)
    const NO_SUBAGENTS = Object.freeze([])

    function Section(props) {
      const {
        sectionKey, workspaceId, label, path, count, expanded, onToggle, sessions, renderRow, menu, emptyLabel,
        onStart,
        drop, dragging,
        onDragStart, onDragOver, onDragEnd,
        pageLimit, pageRequired, pageExpanded, onShowMore, onCollapsePage, expandLabel, collapseLabel,
        folder, heading = false, body, getContextMenuTriggerProps,

      } = props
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
        ...(path === undefined ? {} : { title: path }),
        'aria-expanded': String(expanded),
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
        ...(onDragStart === undefined ? {} : {
          'data-dsm-group': sectionKey,
        }),
      },
      h('div', { className: heading ? 'dsm-heading-row' : 'dsm-section-row', ...(sectionContextProps ?? {}) }, header,
        menu ?? null,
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

    function WorkspaceMenu({
      onRename, onNew, renameLabel, newLabel, t,
      folderLabel, onNewFolder,
      selectLabel, selectActive = false, onSelectMode,
      archiveLabel, archiveBlockedLabel, archiveBlocked = false, onArchive,
    }) {
      const [open, setOpen] = useState(false)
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

    function routeSuffixOf(list) {
      const models = []
      for (const id of Object.keys(list?.byId || {})) {
        const selection = modelSelectionOf(list, id)
        if (selection !== undefined) models.push(selection.model)
      }
      return sharedRouteSuffix(models)
    }

    function formatDuration(ms, t) {
      const { days, hours, minutes, seconds } = durationParts(ms)
      const pad = value => String(value).padStart(2, '0')
      if (days > 0) return t('sa.duration.days', { days, hours })
      if (hours > 0) return t('sa.duration.hours', { hours, minutes: pad(minutes), seconds: pad(seconds) })
      if (minutes > 0) return t('sa.duration.minutes', { minutes, seconds: pad(seconds) })
      return t('sa.duration.seconds', { seconds })
    }

    function useTicker(active) {
      const [now, setNow] = useState(() => Date.now())
      useEffect(() => {
        if (!active) return undefined
        const timer = window.setInterval(() => setNow(Date.now()), 1000)
        return () => window.clearInterval(timer)
      }, [active])
      return now
    }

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

    function SubagentDropdown({ rootId, currentId, variant, title, openTitle, useSessions, useSessionStatus, actions, t, footer, keepEmpty = false }) {
      const prevStatusCacheRef = useRef(new Map())

      const list = useSessions(snapshot => snapshot)
      const statuses = useSessionStatus ? useSessionStatus(value => value) : undefined
      const [open, setOpen] = useState(false)
      const [expanded, setExpanded] = useState(() => new Set())
      const [place, setPlace] = useState(null)
      const triggerRef = useRef(null)
      const panelRef = useRef(null)
      const pinned = useRef(false)
      const timers = useRef({ open: 0, close: 0 })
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

    function portal(node) {
      try {
        const { createPortal } = require('react-dom')
        return typeof createPortal === 'function' && typeof document !== 'undefined' && document.body ? createPortal(node, document.body) : node
      } catch {
        return node
      }
    }

    function RootSubagentAction(props) {
      const { sessionId, useSession, useSessions, useSessionStatus, useProjection, actions, renderSlot, hooks, useFooterAvailable, t } = props
      const addressed = useSession ? useSession(snapshot => snapshot?.subagent != null) : false
      const listedChild = useSessions(state => state?.byId?.[sessionId]?.origin === 'subagent')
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

    function SessionWorkspaceBadge({ sessionId, useSessions, useWorkspaces, workspaceList, t }) {
      const prevStatusCacheRef = useRef(new Map())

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

    function TakeoverFooterAction({ takeover, resumeHint, setTakeover, t, wide }) {
      const snapshot = useSyncExternalStore(takeover.subscribe, takeover.getSnapshot)
      const hintState = useSyncExternalStore(resumeHint.subscribe, resumeHint.getSnapshot)
      const active = readTakeover(snapshot) === 'on'
      const label = active ? t('toggle.yield') : t('toggle.resume')
      const [hint, setHint] = useState(null)
      const toggle = () => {
        const next = !active
        setTakeover(next)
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
        wide === true ? h('span', { className: 'dsm-takeover-label' }, label) : null),
        hint === null ? null : h(Toast, {
          key: hint,
          text: t('toggle.hint'),
          holdMs: 5200,
          onDone: () => setHint(null),
        }))
    }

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

      const prevStatusCacheRef = useRef(new Map())

      const list = useSessions(snapshot => snapshot)
      const workspaceState = useWorkspaces(snapshot => snapshot)
      const jobsState = useJobs(snapshot => snapshot)
      const statuses = useSessionStatus(snapshot => snapshot)
      const notice = useNotice ? useNotice(value => value) : undefined
      const priorities = useSyncExternalStore(priorityStore.subscribe, priorityStore.getSnapshot)
      const activeUiStateStore = uiStateStore ?? FALLBACK_UI_STATE_STORE
      const uiStateSnapshot = useSyncExternalStore(activeUiStateStore.subscribe, activeUiStateStore.getSnapshot)
      const uiStateRead = useMemo(() => readUiState(uiStateSnapshot), [uiStateSnapshot])
      const uiState = uiStateRead.state
      const workspaceArchiveSnapshot = useSyncExternalStore(workspaceArchiveStore.subscribe, workspaceArchiveStore.getSnapshot)
      const workspaceArchiveRead = useMemo(() => readArchivedWorkspaces(workspaceArchiveSnapshot), [workspaceArchiveSnapshot])
      const archivedWorkspaceIds = useMemo(() => new Set(workspaceArchiveRead.state.workspaceIds), [workspaceArchiveRead])
      const appearanceSnapshot = useSyncExternalStore(appearanceSource.subscribe, appearanceSource.getSnapshot)
      const appearance = useMemo(() => appearanceOf(appearanceSnapshot?.value), [appearanceSnapshot])
      const pageSize = useMemo(() => pageSizeOf(appearanceSnapshot?.value), [appearanceSnapshot])
      const nativeOpenSnapshot = useSyncExternalStore(nativeOpenSource.subscribe, nativeOpenSource.getSnapshot)
      const canRevealWorkspace = nativeOpenSnapshot.available === true
      const folderSnapshot = useSyncExternalStore(folderStore.subscribe, folderStore.getSnapshot)
      const folderRead = useMemo(() => readFolderState(folderSnapshot), [folderSnapshot])
      const folderReadonly = folderRead.mode === 'readonly'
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
      const [pinPlan, setPinPlan] = useState(null)
      const [attentionOpen, setAttentionOpen] = useState(false)
      const [workspaceArchiveView, setWorkspaceArchiveView] = useState(false)
      const [paletteOpen, setPaletteOpen] = useState(false)
      const [bulk, setBulk] = useState(null)
      const [bulkMenuOpen, setBulkMenuOpen] = useState(false)
      const [bulkConfirm, setBulkConfirm] = useState(null)
      const [workspaceArchiveConfirm, setWorkspaceArchiveConfirm] = useState(null)
      const [folderDrop, setFolderDrop] = useState(null)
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

      const statusCache = useMemo(() => {
        const prevMap = prevStatusCacheRef.current
        const cache = new Map()
        for (const id of list?.ids || []) {
          const next = statusOf(id, { rollup, statusSnapshot: statuses })
          const prev = prevMap.get(id)
          const same = prev !== undefined
            && prev.waiting === next.waiting
            && prev.unread === next.unread
            && prev.running === next.running
            && prev.activity.self === next.activity.self
            && prev.activity.since === next.activity.since
            && prev.activity.subagents.running === next.activity.subagents.running
            && prev.activity.jobs.own === next.activity.jobs.own
            && prev.activity.jobs.subtree === next.activity.jobs.subtree
          cache.set(id, same ? prev : next)
        }
        prevStatusCacheRef.current = cache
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

      const attention = useMemo(() => {
        const busy = new Set()
        for (const id of visibleBaseIds) {
          if (statusOfId(id).dot !== DOT.IDLE) busy.add(id)
        }
        return busy
      }, [visibleBaseIds, rollup, statuses])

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
        return { ...priorityFilteredTree, pinned: [], groups }
      }, [priorityFilteredTree, groupBy, priorities, t])

      const visibleSessionIds = useMemo(() => new Set([
        ...displayTree.pinned,
        ...displayTree.groups.flatMap(group => group.sessions),
      ]), [displayTree])

      const workspaceOf = useMemo(() => workspaceOfSession(workspaces), [workspaces])
      const currentWorkspaceId = useMemo(
        () => (currentId === undefined ? undefined : workspaceOf.get(currentId)),
        [currentId, workspaceOf],
      )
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

      const pinnedOrder = useMemo(() => {
        if (pinPlan === null) return displayTree.pinned
        const known = new Set(displayTree.pinned)
        return [...pinPlan.filter(id => known.has(id)), ...displayTree.pinned.filter(id => !pinPlan.includes(id))]
      }, [pinPlan, displayTree.pinned])

      const archivedSet = useMemo(() => new Set(workspaceState?.archivedSessionIds || []), [workspaceState])
      const pinnedSet = useMemo(() => new Set(workspaceState?.pinnedSessionIds || []), [workspaceState])

      const reorderPinned = useCallback(async (order, sessionId, input) => {
        const desired = reorderTo({ order, movingId: sessionId, ...input })
        if (desired === undefined) return
        const plan = pinRepinPlan(order, desired)
        if (plan.toUnpin.length === 0) return
        const blocked = [...new Set([...plan.toUnpin, ...plan.toPin])].filter(id => archivedSet.has(id))
        if (blocked.length > 0) {
          reportFailure(new Error(`${t('notice.pinArchived')}${blocked.join(', ')}`))
          return
        }
        setPinPlan(desired)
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
        const path = await pickDirectory()
        if (path === null || path === undefined || path === '') return // cancelled
        await createWorkspace({ path })
      }, [createWorkspace, pickDirectory])

      const workspaceLabelBySession = useMemo(() => workspaceLabels(workspaces), [workspaces])
      const workspacePathBySession = useMemo(() => workspacePaths(workspaces), [workspaces])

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

      const handleDragOverRow = useCallback((next) => setDropTarget((current) => {
        if (next === null || next === undefined) return current === null ? current : null
        return current && current.sessionId === next.sessionId && current.half === next.half ? current : next
      }), [])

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
        const bulkActive = bulk !== null && typeof accountId === 'string' && bulk.workspaceId === accountId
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
          onDragOverRow: bulkMulti ? handleDragOverMulti : handleDragOverRow,
          onDragEnd: handleDragEnd,
          onOpen: onOpenOverride ?? open,
          onSelectAction: selectAction,
          onMove: move,
          canReorder: onOpenOverride !== undefined ? false : (typeof accountId === 'string' && accountId !== ''),
          priority: priorityLevel(priorities?.[sessionId]),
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
      }, [archivedSet, bulk, byId, currentId, drag, dropTarget, folderOptionsCache, getContextMenuTriggerProps,
        handleAssignFolder, modelIndex, registerRow, subagentIndex,
        handleDragEnd, handleDragOverMulti, handleDragOverRow, handleFolderOver, handleToggleSelect, move, open,
        canRevealWorkspace, pinnedSet, priorities, selectAction, statusCache, statusOfId, t,
        workspaceLabelBySession, workspacePathBySession, workspaceOf])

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
          const required = requiredPageLimit(group.sessions, attention, currentId)
          const limit = Math.max(pages[group.key] ?? pageSize, pageSize, required)
          ids.push(...pageRows(group.sessions, limit, required).visible)
        }
        return ids
      }, [attention, attentionOpen, collapsed, currentId, folderCollapsed, folderViews, needsAttention, pageSize, pages, pinnedCollapsed, pinnedOrder, projectsCollapsed, displayTree, wide, workspaceArchiveView])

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

      const folderReorderHandlers = (workspaceId) => ({
        onPointerDown: (event) => {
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
          startLabel: t('action.newSession'),
          pageLimit: Math.max(pages[group.key] ?? pageSize, pageSize),
          pageRequired: requiredPageLimit(group.sessions, attention, currentId),
          pageExpanded: Math.max(pages[group.key] ?? pageSize, pageSize) > pageSize,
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
          onStart: group.workspaceId === undefined ? undefined : () => startSession(group.workspaceId),
          drag: groupDrag,
          drop: groupDrop && groupDrop.key === group.key ? groupDrop.half : null,
          dragging: groupDrag === group.key,
          onDragStart: group.workspaceId === undefined ? undefined : setGroupDrag,
          onDragOver: (next) => setGroupDrop((current) => {
            if (next === null || next === undefined) return current === null ? current : null
            return current && current.key === next.key && current.half === next.half ? current : next
          }),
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
        return h('div', { className: 'dsm-region' },
          h('button', { type: 'button', className: 'dsm-section-header', onClick: expandSidebar, 'aria-label': t('section.workspaces') }, h(IconChevronRightOutlineRegular, { size: 12 })))
      }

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
          h('button', {
            type: 'button',
            className: 'dsm-head-action',
            title: t('palette.open'),
            'aria-label': t('palette.open'),
            onClick: () => setPaletteOpen(true),
          }, h(IconSearchOutlineRegular, { size: 16 })),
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
                setWorkspaceArchiveView(value => !value)
                setAttentionOpen(false)
              } else if (id === 'yieldTakeover') setTakeover(false)
              setViewOpen(false)
            },
            onClose: () => setViewOpen(false),
            align: 'end',
            dense: true,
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
              : h('div', { className: 'dsm-empty' }, t('sessions.loading')),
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

    function CommandPalette({ open, items, onClose, onSearch, t }) {
      const [query, setQuery] = useState('')
      const [index, setIndex] = useState(0)
      const searchRef = useRef(onSearch)
      searchRef.current = onSearch
      const [content, setContent] = useState([])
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

    const ConfigErrorBoundary = typeof React.Component === 'function'
      ? class ConfigErrorBoundary extends React.Component {
        constructor(props) {
          super(props)
          this.state = { error: null }
        }

        static getDerivedStateFromError(error) {
          return { error }
        }

        componentDidCatch(error) {
          console.error('[dsh-session-manager] config page render error:', error)
        }

        render() {
          if (this.state.error) {
            const detail = this.state.error?.message ? String(this.state.error.message) : ''
            const message = detail ? `${this.props.message} (${detail})` : this.props.message
            return FailureNotice
              ? h(FailureNotice, {
                message,
                retryLabel: this.props.retryLabel,
                onRetry: () => this.setState({ error: null }),
              })
              : h('div', { className: 'dsm-config-root', role: 'alert' },
                h('p', { className: 'dsm-config-note' }, message),
                h(Button, { size: 'sm', variant: 'outline', onClick: () => this.setState({ error: null }) }, this.props.retryLabel))
          }
          return this.props.children
        }
      }
      : null

    function SessionManagerConfigBody({ t, scope, takeover, setTakeover }) {
      const subscribe = useCallback(listener => scope.subscribe(listener), [scope])
      const getSnapshot = useCallback(() => scope.getSnapshot(), [scope])
      const snapshot = useSyncExternalStore(subscribe, getSnapshot)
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

    function SessionManagerConfigPage(props) {
      const { t, view } = props
      if (view === 'summary') return t('config.summary')
      const content = h(SessionManagerConfigBody, props)
      return ConfigErrorBoundary
        ? h(ConfigErrorBoundary, {
          message: t('config.renderFailed'),
          retryLabel: t('config.retry'),
        }, content)
        : content
    }

    const inject = ['slots', 'sessions', 'workspaces', 'uiWorkspace', 'locale']

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-session-manager: dictionaries')

      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute(STYLE_MARKER, '1')
        style.textContent = css
        document.head.append(style)
        return () => style.remove()
      }, 'dsh-session-manager: region styles')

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
      const hostT = ctx.locale.bind(NS)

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
          } else if (event.key === PRIORITY_KEY) {
            if (event.newValue === null) { priorities.set({}); return }
            try { priorities.set(JSON.parse(event.newValue)) } catch { /* ignore malformed remote value */ }
          } else if (event.key === TAKEOVER_KEY) {
            if (event.newValue === null) { takeover.set({ mode: 'on' }); return }
            try { takeover.set(JSON.parse(event.newValue)) } catch { /* ignore malformed remote value */ }
          } else if (event.key === ARCHIVED_WORKSPACES_KEY) {
            if (event.newValue === null) { workspaceArchive.set(ARCHIVED_WORKSPACES_INIT); return }
            try { workspaceArchive.set(JSON.parse(event.newValue)) } catch { /* ignore malformed remote value */ }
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
        const active = error?.rpcError?.code === 'workspace/session-active'
        const prefix = active ? '' : hostT('notice.failed')
        noticeSource.set(active ? hostT('notice.sessionActive') : `${prefix}${error?.message || String(error)}`, 'warn')
        console.warn('[dsh-session-manager] action failed', error)
      }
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
            pinSessionAsync: sessionId => Promise.resolve().then(() => ctx.uiWorkspace.pinSession(sessionId)),
            unpinSessionAsync: sessionId => Promise.resolve().then(() => ctx.uiWorkspace.unpinSession(sessionId)),
            archiveSession: sessionId => invoke(() => ctx.uiWorkspace.archiveSession(sessionId)),
          setTakeover: next => takeover.set({ mode: next ? 'on' : 'off' }),
          reportNotice: message => noticeSource.set(String(message), 'success'),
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
              try { Promise.resolve(ctx.sessions.refresh?.()).catch(() => {}) } catch { /* projection only */ }
            }),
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
              if (typeof writeClipboardPrimitive === 'function') {
                const ok = await writeClipboardPrimitive(text)
                if (ok !== false) return
              }
              if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return }
              throw new Error(hostT('notice.copyFailed'))
            }),
            clearNotice: () => noticeSource.set(null),
            priorityStore: priorities,
            folderStore: folders,
            workspaceArchiveStore: workspaceArchive,
            uiStateStore: uiState,
            folderActions,
            uiStateActions,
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
            setWorkspaceArchived: (workspaceId, archived) => {
              const read = readArchivedWorkspaces(workspaceArchive.getSnapshot())
              if (read.mode === 'readonly') return
              const next = setWorkspaceArchived(read.state, workspaceId, archived)
              if (next !== read.state) workspaceArchive.set(next)
            },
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
                noticeSource.set(`${hostT('notice.revealFailed')}: ${message}`, 'warn')
                console.warn('[dsh-session-manager] reveal workspace path failed', result.error)
              }).catch((error) => {
                noticeSource.set(`${hostT('notice.revealFailed')}: ${error?.message || String(error)}`, 'warn')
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

      ctx.inject(['remote', 'remote:desktopFiles'], (scoped) => {
        const desktopFiles = scoped.get('remote')?.desktopFiles
        if (typeof desktopFiles?.canOpen !== 'function') return
        let alive = true
        Promise.resolve(desktopFiles.canOpen()).then((result) => {
          if (alive) nativeOpenSource.setAvailable(result?.ok === true && result.value === true)
        }).catch(() => { /* a failed probe reads as no desktop */ })
        scoped.effect(() => () => { alive = false; nativeOpenSource.setAvailable(false) }, 'dsh-session-manager: native open availability')
      })

      ctx.effect(() => {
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
        order: -20,
        locale: NS,
        registrant: '@pianner/dsh-session-manager',
        inject: () => ({
          workspaceList: ctx.workspaces?.list === undefined ? undefined : {
            getSnapshot: () => ctx.workspaces.list.getSnapshot(),
            subscribe: listener => ctx.workspaces.list.subscribe(listener),
          },
        }),
      }, SessionWorkspaceBadge]])), 'dsh-session-manager: session workspace')
      ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => tryRegister('session model', [[{
        name: 'conversation.session.header.actions',
        id: 'dsh-session-manager-model',
        order: -5,
        locale: NS,
        registrant: '@pianner/dsh-session-manager',
      }, SessionModelBadge]])), 'dsh-session-manager: session model')
    }

    module.exports = { inject, apply }

    return module.exports
  },
})
