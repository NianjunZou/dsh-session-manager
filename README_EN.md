# `@pianner/dsh-session-manager`

[![CI](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-informational.svg)](LICENSE)
中文: [`README.md`](README.md)

A Codex-style left session manager plugin for **DeepSeek Harness (DSH)**, targeting **`0.4.0-rc.1`** (`>=0.3.0-rc.1 <0.5.0-0`).

It registers an exclusive, reversible React occupant on the official `sidebar.workspaces` slot without modifying DSH/Harness source code or touching the right sidebar. Sessions, workspace membership, pin/archive flags, manual ordering, and the active selection always remain owned by DSH host services; disabling or uninstalling the plugin immediately restores the native list. See [`PLUGIN-CONTRACT.md`](PLUGIN-CONTRACT.md).

## Features

- **Durable session & workspace ordering**: Pointer-gesture row drag, `Alt+↑/↓`, and row menu Move Up/Down write through `workspaces.insertSessionBefore`; pinned block dragging rewrites the minimal suffix; workspace dragging writes through `workspaces.insertBefore`.
- **Single layered status dot**: Reuses the official `StateDot` vocabulary (waiting / running / finished-unread / idle) with subagent and background job counts aggregated into hover and accessibility labels (no false-positive failure dots).
- **Three-tier hierarchy & volatile appearance settings**: Configurable indent preset, row density, and block page size in Host Config (`plugins.bundle.config`), taking effect immediately without restart.
- **Virtual subfolders, workspace archiving & persistent UI state**: Up to 20 one-level folders per workspace, reversible whole-workspace hiding, and persisted collapse/paging/view preferences under `dsh-plugin:dsh-session-manager:*` versioned keys without altering host records.
- **Clean single-row header & direct-jump "Needs you" queue**: Header shows the `Needs you` queue trigger only when sessions require action; picking a row in the flat queue jumps directly and unfolds its ancestors. Priority filters live in the View Menu with a conditional active-filter strip, reusing native `Toast`, `useSectionScroller`, and `useContextMenu`.
- **Command palette & streaming search**: `⌘K` / `Ctrl+K` palette combining local title/workspace matching with `sessions.searchStream` (with `0.3.x` `sessions.search` fallback), session actions, and view switches.
- **Subagent dropdown & file reveal**: Header subagent dropdown showing model and reasoning effort, workspace/model badges, and file manager reveal via `remote.desktopFiles`.

## Compatibility

- Targets DeepSeek Harness **`0.4.0-rc.1`** (`engines.dsh` and all `@deepseek-ai/dsh-*` peers use `>=0.3.0-rc.1 <0.5.0-0`, covering `0.4.x` and `0.3.0-rc.2`).
- Declares `@deepseek-ai/dsh-client-ui-primitives` in `dsh.client.inject`, calls `remote.desktopFiles` (`remote:desktopFiles`), and uses `sessions.searchStream` with `sessions.search` fallback.
- While enabled on single-occupant `sidebar.workspaces`, the five native child slots on `WorkspaceBrowser` do not render; disabling the plugin restores them immediately.

## Install & Verification

Install `@pianner/dsh-session-manager` via DSH **Plugins → Add Plugin**, or point a local development profile to this repository root after running:

- **Release channels**: Stable releases (e.g. `0.8.0`) publish to the npm `latest` dist-tag only so DSH surfaces updates automatically. Prereleases (`-rc.*` / `-beta.*`, e.g. early compatibility previews for an upcoming DSH line) publish on demand with `--tag next` and appear in DSH under **Show prereleases**; stable versions do not keep a duplicate `next` tag.

```bash
npm ci
npm run build         # build client/client.js from src/client/{core,copy,styles,body}.js
npm run check         # run doc, link, anti-leak, contract, and test gates
npm run verify        # build + node --check + npm test + plugin contract check
npm run lint          # ESLint check
DSH_SOURCE=<dsh-checkout> npm run verify:align   # verify alignment against DSH source
```

## Documentation

- Agent Guide: [`AGENTS.md`](AGENTS.md)
- Plugin Contract: [`PLUGIN-CONTRACT.md`](PLUGIN-CONTRACT.md)
- Contributing Guide: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Security Policy: [`SECURITY.md`](SECURITY.md)
- Documentation Map: [`docs/README.md`](docs/README.md)
- System Design & Specs: [`docs/DESIGN.md`](docs/DESIGN.md)
- External Contracts & Standards: [`docs/CONTRACTS.md`](docs/CONTRACTS.md), [`docs/STANDARDS.md`](docs/STANDARDS.md)
- Plugin Details: [`docs/DETAIL.md`](docs/DETAIL.md) / [`docs/DETAIL.zh.md`](docs/DETAIL.zh.md)
- Changelog: [`CHANGELOG.md`](CHANGELOG.md)

## License

MIT — see [`LICENSE`](LICENSE).
