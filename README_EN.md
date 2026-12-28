# dsh-session-manager

[![CI](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-informational.svg)](LICENSE)
中文: [`README.md`](README.md)

A local DSH plugin that gives the left sidebar a Codex-style session list, durable session
ordering, priority labels and a layered status indicator. It registers its own React occupant on
the official `sidebar.workspaces` slot: while enabled the official browsing cell does not render,
and disabling the plugin restores it. It never modifies DSH/Harness source and never touches the
right sidebar.

The plugin is a **toggleable left-side UI overlay** and is never a second source of truth for DSH
session data: sessions, workspace membership, pinned/archived state, the current selection and the
session order are always read from and written through host services. See
[`PLUGIN-CONTRACT.md`](PLUGIN-CONTRACT.md).

## Contents

- [Features](#features)
- [Compatibility](#compatibility)
- [Prerequisites](#prerequisites)
- [Install](#install)
- [Develop & verify](#develop--verify)
- [Scope & limitations](#scope--limitations)
- [License](#license)

## Features

- **Durable session ordering** by dragging a row (a pointer gesture, not HTML5 drag-and-drop),
  `Alt+↑/↓`, or the row menu's move up / move down. All three call the host's
  `workspaces.insertSessionBefore`; the order lands in the host's durable order, not in browser
  storage. Rows without a host account (the ungrouped bucket) and cross-workspace drags are
  refused.
- **Pinned block reordering** and **workspace reordering** (`workspaces.insertBefore`). The pin set
  is prepend-only and has no move API, so the plugin rewrites only the minimal mismatching suffix
  and shows the target order while dragging.
- **One status dot per row**: the dot reuses the official `StateDot` vocabulary (waiting / running /
  finished-unread / idle) and every row keeps exactly one, idle included; a running subagent, a
  background job and its owner are a sentence in the dot's tooltip and screen-reader text, not extra
  glyphs. Failure is *not* shown: the client `SessionStatus` has no failure bit and both available proxies false-positive
  (see the Chinese README, §状态取舍).
- **Priority view with bulk editing**: sessions grouped by level (empty levels drop out, an
  unlabelled fold sits last), a checkbox per row and a bulk bar to set or clear a level for the
  whole selection in one store write.
- **Priority labels P1–P4**, coloured in four weights of one accent: P1 solid with inverted text,
  P2 45% tint, P3 22% tint, P4 grey. Status hues (red/amber/green/neutral) stay the status
  vocabulary's own. State is persisted through the official `dsh-client-store`.
- **Virtual subfolders (0.2.0)**: up to 20 one-level folders per workspace, assigned from the row
  menu; the project group switches between All / each folder / Unfiled, and the All view groups
  sessions into folder sections. Folders are presentation-only: nothing is written to disk or to
  host order, and the data lives in the namespaced plugin key
  `dsh-plugin:dsh-session-manager:folders`. Disable the plugin and the native list is complete;
  re-enable it and the folders return.
- **Workspace archiving (0.6.0)**: the workspace header carries an archive button. Archiving takes
  the whole group out of the list together with its sessions — they also leave search, the priority
  view and the "needs attention" filter. The workspace holding the open session keeps
  its seat disabled. View options gains an "Archived workspaces" entry that restores one group at a
  time; archiving it again hides it again. The set lives in the namespaced plugin key
  `dsh-plugin:dsh-session-manager:archived-workspaces` and names host workspace IDs only: workspace
  records, membership and session archive flags are never written. This is presentation hiding, not
  a privacy boundary — logs and files stay on disk, and disabling the plugin brings every group back
  through the native browser.
- **Two folding sections with sticky headers** ("pinned" and "project sessions", the latter folds
  every workspace group at once). Section bands, directory rows and session rows are three
  visually distinct levels; rows hanging straight off a heading keep a shallow indent, matching
  Codex. The default keeps exactly those metrics; the plugin page for
  `@pianner/dsh-session-manager` configures the hierarchy indent (minimal / compact / standard /
  roomy / expansive; the session row starts at 16 / 24 / 32 / 40 / 48px), row spacing
  (0 / 2 / 4px), and the default rows per block (5 / 8 / 12), and its Reset restores
  the shipped values. All three are Host Config fields and apply on save without a restart; a
  waiting or unread session still raises its block past the page size. Preferences live in the
  host settings document, not in a second plugin store, and no session, order, pin or archive
  data is touched.
- **Session search** (local title/workspace match merged with the host message index), paging
  ("show N more / collapse", attention rows always visible), view options (manual/recent order,
  hide/show/archived-only), add-workspace (`uiWorkspace.pickDirectory` + `workspaces.create`),
  pin/unpin, rename, fork, archive/unarchive, copy session ID (a top-level item since 0.6.2),
  and a More actions submenu with move up/down, copy working directory, copy workspace path, and
  Show in Finder (or the platform file manager) when the host reports a desktop reveal capability.
- All icons come from the official `dsh-client-ui-primitives` set; typography follows the shipped
  session rows (32px rows, 14px/20px titles, 10px/16px time).

## Compatibility

Verified against **`dsh-v0.4.0-rc.1`**, with the **`dsh-v0.3.0-rc.2`** baseline still supported:
`engines.dsh` and every `@deepseek-ai/dsh-*` peer range are `>=0.3.0-rc.1 <0.5.0-0`. DSH 0.4.0 no longer seeds
`dsh-client-ui-primitives` in the web shell, so `dsh.client.inject` declares it as an arrival edge;
the removed `remote.session.openWorkspacePath` / `canOpenWorkspacePath` calls were replaced by
`remote.desktopFiles.canOpen()` / `open({ path, action: 'reveal' })` with the `remote:desktopFiles`
service key; and the removed `sessions.search()` call was migrated to streaming `sessions.searchStream()`
with a `0.3.x` fallback. `WorkspaceView.path` still names the default environment's main directory.

While enabled, the official browsing cell is shadowed, so the five child slots it declares (session
menu items, row hover buttons, the schedule mark/hover seats and the inline directory flow) do not
render; they return as soon as the plugin is disabled. The inline flow's capability is preserved
through the `uiWorkspace.pickDirectory` service call. See the Chinese README for the full table.

## Prerequisites

- DSH desktop on macOS.
- Node.js >= 20 (for tests).
- The alignment lane (`npm run verify:align`) needs the 0.4.0-alpha.1 DSH source (default
  `~/deepseek-harness-0.4.0-alpha.1`, a source snapshot extracted from the installed build on this
  machine); without `DSH_SOURCE` it reports itself skipped instead of passing. Set `DSH_RELEASE` to
  check another release, e.g. `DSH_SOURCE=~/deepseek-harness-0.3.0-rc.2 DSH_RELEASE=0.3.0-rc.2`.

## Install

0.2.0 is what this repo builds (not yet published); a development profile can still point at it
through a `link:` dependency:

```bash
npm run build                          # regenerate client/client.js
# then fully quit and reopen DeepSeek Harness
```

The publish checklist is in [`docs/DEPLOY.md`](docs/DEPLOY.md); the acceptance record and the
remaining verification gaps are in [`docs/ACCEPTANCE-0.2.0.md`](docs/ACCEPTANCE-0.2.0.md).

## Develop & verify

```bash
npm run build         # regenerate client/client.js from src/client/{core,body}.js
npm test              # 218 lanes: core, contract, bundle static assertions, a11y
npm run verify        # build + node --check + npm test + plugin-contract check
DSH_SOURCE=<dsh-checkout> npm run verify:align   # slot / Menu / StateDot / icons / host APIs
```

`client/client.js` is generated but committed, so the published package needs no consumer build.
Browser-level interaction acceptance runs through a maintainer-local harness (real React, real DOM,
real mouse input) that is not distributed with the repo; the itemised results are in
[`docs/ACCEPTANCE-0.2.0.md`](docs/ACCEPTANCE-0.2.0.md).

## Scope & limitations

- Operates only on `[data-slot="sidebar.workspaces"]`; does not take over the right sidebar.
- The official `ui-schedule` task marks and hover seats (and third-party contributions to the five
  child slots) do not render while the plugin is enabled — those slots are declared by official
  registrations that a shadowing plugin cannot re-declare.
- Not provided: permanent delete, cross-workspace move, native "unread" persistence — the target
  DSH version exposes no callable public write API for these.

## License

MIT — see [`LICENSE`](LICENSE).
