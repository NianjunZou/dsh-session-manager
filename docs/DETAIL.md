# Session Manager

Codex-style left session list for DeepSeek Harness workspaces with durable ordering, virtual subfolders, workspace archiving, priority labels, and a unified `⌘K` command palette.

## Key capabilities

- **Durable ordering & workspace hierarchy**: Reorder sessions via pointer drag, `Alt+↑/↓`, or row menu (`workspaces.insertSessionBefore`), reorder pinned sessions and workspaces, and organize sessions under three visual tiers with volatile indent, row density, and page-size settings.
- **Single layered status dot**: Uses DSH's native `StateDot` vocabulary (`waiting` / `running` / `finished-unread` / `idle`) and aggregates subagent and background job activity into tooltips and screen-reader labels.
- **Virtual subfolders & workspace archiving**: Group sessions into up to 20 one-level subfolders per workspace and hide archived workspaces without mutating host records.
- **Priority tags, filters & `⌘K` command palette**: Assign P1–P4 labels individually or in bulk, compose `Needs Attention` and priority filter chips, switch between workspace and priority grouping, and search titles alongside DSH message content (`sessions.searchStream`).
- **Reversible takeover**: Toggle back to the native session list anytime from the sidebar footer or view menu; disabling the plugin restores native UI with zero data migration.

## Limitations

- Targets DeepSeek Harness `>=0.3.0-rc.1 <0.5.0-0` (verified on `0.4.0-rc.1`).
- Occupies the single-value `sidebar.workspaces` slot exclusively while enabled (native row/menu child slots return immediately when disabled).
- Permanent session/workspace deletion and cross-workspace moves are not provided; use reversible archiving or switch back to the native list for workspace deletion.
