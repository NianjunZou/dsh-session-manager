/*!
 * @pianner/dsh-session-manager — region stylesheet.
 * Inlined into `client/client.js` by `scripts/build-client.mjs`.
 * License: MIT.
 */

export const css = `
/* Typography and metrics follow the shipped browsing rows (ui-workspace
 * Rows.module.css / WorkspaceBrowser.module.css) so the region reads as part
 * of the shell rather than as a plugin: 32px rows, a 16x20 leading cell, a
 * 14px/20px title, a 10px/16px trailing time and the same radius tokens. */
.dsm-region{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;-webkit-app-region:no-drag}
.dsm-head{display:flex;align-items:center;gap:2px;flex:none;padding:0 8px;height:36px}
.dsm-head-label{flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);padding-inline-start:4px}
.dsm-head-spacer{flex:1}
.dsm-head-attention{display:inline-flex;align-items:center;gap:4px;flex:none;box-sizing:border-box;height:24px;padding:0 7px;border:0;border-radius:var(--dsw-radius-sm);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent);color:var(--dsw-alias-state-business-primary);font:inherit;font-size:11px;line-height:16px;font-weight:600;cursor:pointer}
.dsm-head-attention:hover{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 22%,transparent)}
.dsm-head-attention:focus-visible{outline:2px solid var(--dsw-alias-focus-ring);outline-offset:-2px}
.dsm-head-attention[data-pending='true']{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-state-warn-primary)}
.dsm-head-attention[data-pending='true']:hover{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 24%,transparent)}
.dsm-head-attention[data-active='true']{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-inverted)}
.dsm-head-attention-count{font-variant-numeric:tabular-nums}
.dsm-active-filters{display:flex;align-items:center;gap:4px;flex:none;box-sizing:border-box;padding:0 8px 6px;overflow-x:auto;scrollbar-width:none}
.dsm-active-filters::-webkit-scrollbar{display:none}
.dsm-chip{display:inline-flex;align-items:center;gap:4px;flex:none;box-sizing:border-box;height:22px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:11px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:20px;white-space:nowrap;cursor:pointer}
.dsm-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsm-chip:focus-visible{outline:2px solid var(--dsw-alias-focus-ring);outline-offset:-1px}
.dsm-chip[data-active='true']{border-color:transparent;background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-inverted)}
.dsm-chip-count{font-variant-numeric:tabular-nums;opacity:.85}
.dsm-chip-clear{padding:0 6px;border-style:dashed}
.dsm-takeover{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:28px;flex:none;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dsm-takeover:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsm-takeover:focus-visible{outline:2px solid var(--dsw-alias-focus-ring);outline-offset:-2px}
.dsm-takeover-seat{display:flex;flex-direction:column;align-items:center;flex:none;width:100%;min-width:0;padding:0 4px;box-sizing:border-box}
.dsm-takeover[data-wide='true']{width:100%;justify-content:flex-start;gap:6px;padding:0 8px;border-radius:var(--dsw-radius-md)}
.dsm-takeover-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;text-align:left}
.dsm-head-action{position:relative;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:26px;height:26px;flex:0 0 26px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dsm-head-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsm-head-action:focus-visible{outline:2px solid var(--dsw-alias-focus-ring);outline-offset:-2px}
.dsm-head-action[data-filtered='true']::after{content:'';position:absolute;top:4px;right:4px;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-state-business-primary)}
.dsm-body{flex:1;min-height:0;overflow-y:auto;padding:0 8px 8px}
.dsm-queue-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;box-sizing:border-box;height:32px;padding:0 8px;margin-bottom:4px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.dsm-queue-title{font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.dsm-queue-back{box-sizing:border-box;height:22px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:20px;cursor:pointer}
.dsm-queue-back:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsm-list{display:flex;flex-direction:column;gap:var(--dsm-list-gap,2px)}
.dsm-folder-body{display:flex;flex-direction:column;gap:var(--dsm-list-gap,2px)}
.dsm-folder-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.dsm-folder-mark{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-business-primary)}
/* Blue already means drag/drop and selection in this region; a folder that
   holds a session waiting on the operator uses the waiting colour. */
.dsm-folder-mark[data-tone='pending']{background:var(--dsw-alias-state-warn-primary)}
.dsm-folder-group{margin:1px 0 3px;position:relative}
.dsm-folder-group[data-dsm-folder-side='before'] .dsm-folder-row{box-shadow:inset 0 2px 0 var(--dsw-alias-state-business-primary)}
.dsm-folder-group[data-dsm-folder-side='after'] .dsm-folder-row{box-shadow:inset 0 -2px 0 var(--dsw-alias-state-business-primary)}
.dsm-folder-group[data-dsm-drop='true'] .dsm-folder-row{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent);border-radius:var(--dsw-radius-sm);outline:1px dashed var(--dsw-alias-state-business-primary);outline-offset:-1px}
.dsm-folder-row{display:flex;align-items:center;height:28px;padding:0 4px}
.dsm-folder-header{display:flex;align-items:center;flex:1;min-width:0;height:28px;padding:0 8px;padding-inline-start:var(--dsm-indent-folder,44px);border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14px;line-height:20px;font-weight:400;text-align:left;cursor:pointer}
.dsm-folder-header:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.dsm-folder-header:focus-visible{outline:2px solid var(--dsw-alias-focus-ring);outline-offset:-2px}
.dsm-folder-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsm-folder-row .dsm-folder-count{margin-inline-start:6px}
.dsm-folder-action{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:20px;flex:0 0 24px;margin-right:4px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);opacity:0;cursor:pointer}
.dsm-folder-row:hover .dsm-folder-action,.dsm-folder-row:focus-within .dsm-folder-action{opacity:1}
.dsm-folder-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsm-dialog-hint{margin:8px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dsm-dialog-body{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
.dsm-dialog-error{margin:8px 0 0;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
/* The plugin page's appearance form. The Plugins page draws the bundle title,
 * icon and save frame; these rules only lay out the two option groups. */
.dsm-config-root{display:flex;flex-direction:column;gap:16px}
.dsm-config-intro{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.dsm-config-group{display:flex;flex-direction:column;gap:4px}
.dsm-config-label{font-size:13px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsm-config-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dsm-config-options{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.dsm-config-option{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.dsm-config-option[data-checked='true']{border-color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,transparent)}
.dsm-config-option input{margin:0;accent-color:var(--dsw-alias-state-business-primary)}
.dsm-config-reset{align-self:flex-start;box-sizing:border-box;height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.dsm-config-reset:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsm-config-reset:disabled{color:var(--dsw-alias-label-tertiary);border-color:var(--dsw-alias-border-l1);cursor:default}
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
.dsm-heading-row,.dsm-project-header{position:sticky;top:0;z-index:1;display:flex;align-items:center;box-sizing:border-box;height:32px;background:var(--dsw-alias-bg-layer-2);border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsm-heading-header{display:flex;align-items:center;flex:1;min-width:0;height:32px;padding:0 8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;text-align:left;cursor:pointer}
.dsm-heading-header:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsm-heading-header:focus-visible{outline:2px solid var(--dsw-alias-focus-ring);outline-offset:-2px}
.dsm-heading-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dsm-heading-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.dsm-workspace-action{margin-right:4px}
.dsm-section-row{position:sticky;top:0;z-index:2;display:flex;align-items:center;height:32px;background:var(--dsw-specific-sidebar-fill)}
/* macOS: the sidebar is window vibrancy and the host makes its own fill
 * transparent there, so a themed opaque fill reads as a foreign slab. Mirror
 * the host's own treatment — a faint wash of the label ink sitting in the
 * glass — and blur the rows that travel underneath. */
[data-platform='darwin'] .dsm-heading-row,[data-platform='darwin'] .dsm-project-header,[data-platform='darwin'] .dsm-section-row,[data-platform='darwin'] .dsm-queue-head{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.dsm-workspace-action{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:20px;flex:0 0 24px;margin-right:4px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);opacity:1;cursor:pointer}
.dsm-workspace-action:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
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
.dsm-section-header:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsm-section-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600;margin:0 6px 0 4px}
.dsm-section-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.dsm-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;color:var(--dsw-alias-label-tertiary)}
/* The 16x20 leading cell the shipped rows use for a status dot or a folder. */
.dsm-slot{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px;color:var(--dsw-alias-label-tertiary)}
/* Priority ink is one accent hue in four weights — solid for the top rank, fading
 * tints below, grey for the lowest. Status keeps red/amber/green/neutral to
 * itself, so a chip can never be read as a state. */
.dsm-priority{flex:none;margin-left:4px;padding:0 4px;border-radius:var(--dsw-radius-xs);font-size:10px;line-height:14px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,currentColor 22%,transparent)}
.dsm-priority[data-level="p1"]{color:var(--dsw-alias-label-primary-inverted);background:var(--dsw-alias-state-business-primary)}
.dsm-priority[data-level="p2"]{background:color-mix(in srgb,currentColor 45%,transparent)}
.dsm-priority[data-level="p3"]{background:color-mix(in srgb,currentColor 22%,transparent)}
.dsm-priority[data-level="p4"]{color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,currentColor 10%,transparent)}
.dsm-head-action[data-active="true"]{color:var(--dsw-alias-state-business-primary)}
.dsm-bulk{position:sticky;top:0;z-index:4;display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.dsm-bulk-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dsm-bulk-actions{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-left:auto}
.dsm-bulk-action{box-sizing:border-box;height:22px;padding:0 6px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:20px;cursor:pointer}
.dsm-bulk-action:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsm-bulk-action:disabled{color:var(--dsw-alias-label-tertiary);cursor:default;opacity:.6}
.dsm-bulk-sep{flex:none;width:1px;height:14px;margin:0 2px;background:var(--dsw-alias-border-l1)}
.dsm-bulk-secondary{border-color:transparent;color:var(--dsw-alias-label-secondary)}
.dsm-bulk-secondary:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.dsm-bulk-action[data-level="p1"]{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary)}
.dsm-bulk-action[data-level="p4"]{color:var(--dsw-alias-label-secondary)}
.dsm-bulk-hint{flex:1 0 100%;font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary)}
.dsm-select{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;margin-right:2px;cursor:pointer}
.dsm-select-box{width:13px;height:13px;margin:0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}
.dsm-attn-badge{display:inline-flex;align-items:center;justify-content:center;min-width:15px;height:15px;margin-inline-start:2px;padding:0 3px;border-radius:7px;font-size:10px;line-height:15px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary-inverted);background:var(--dsw-alias-state-business-primary)}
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
.dsm-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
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
.dsm-hit{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%,transparent);border-radius:2px;color:inherit;font-weight:600}
.dsm-row[data-unread="true"] .dsm-title{font-weight:600}
.dsm-workspace{flex:none;max-width:30%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
.dsm-snippet{flex:0 1 auto;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
.dsm-subs{flex:none;margin-left:4px;padding:0 5px;border:0;border-radius:var(--dsw-radius-xs);font:inherit;font-size:10px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,currentColor 12%,transparent);cursor:pointer}
.dsm-subs[data-running="true"]{color:var(--dsw-alias-state-business-primary)}
.dsm-subs:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dsm-subs-list{display:flex;flex-direction:column;margin:0 0 2px 22px;padding-left:8px;border-left:1px solid var(--dsw-alias-border-l2)}
.dsm-sub{display:flex;align-items:center;gap:6px;min-width:0;padding:2px 6px;border-radius:var(--dsw-radius-sm);font-size:12px;line-height:18px;cursor:pointer}
.dsm-sub:hover,.dsm-sub:focus-visible{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent));outline:none}
.dsm-sub[data-current="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent)}
.dsm-sub-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-tertiary))}
.dsm-sub[data-running="true"] .dsm-sub-dot{background:var(--dsw-alias-state-business-primary)}
.dsm-sub-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsm-sub-model{flex:none;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.dsm-sa-root{position:relative;display:inline-flex;align-items:center;gap:10px;min-width:0}
.dsm-sa-root-switcher{margin-left:6px}
.dsm-sa-trigger,.dsm-sa-switcher{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:3px 2px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.dsm-sa-trigger:hover,.dsm-sa-trigger:focus-visible{color:var(--dsw-alias-label-primary);outline:none}
.dsm-sa-trigger-icon{position:relative;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px}
.dsm-sa-trigger-icon>svg:first-child{display:none}
.dsm-sa-trigger-icon[data-running="false"]>svg:first-child{display:block}
.dsm-sa-switcher{min-width:0;max-width:244px;font-size:14px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dsm-sa-switcher[data-ancestor="true"]{font-weight:400;color:var(--dsw-alias-label-tertiary)}
.dsm-sa-switcher-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsm-sa-panel{position:fixed;z-index:100;box-sizing:border-box;display:flex;flex-direction:column;padding:6px;overflow:hidden;border-radius:var(--dsw-radius-xl,12px);border:0.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-prominent);outline:none}
.dsm-sa-body{display:flex;flex-direction:column;min-height:0;overflow:auto}
.dsm-sa-node{position:relative;min-width:0}
.dsm-sa-row{position:relative;display:flex;align-items:flex-start;gap:4px;width:100%;box-sizing:border-box;padding:0 2px;border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-primary);font-size:12px;line-height:17px;cursor:pointer;outline:none}
.dsm-sa-row[aria-disabled="true"]{cursor:default}
.dsm-sa-click{display:flex;flex:1;align-items:flex-start;gap:7px;min-width:0;padding:4px 6px;border-radius:var(--dsw-radius-md)}
.dsm-sa-row:hover>.dsm-sa-click,.dsm-sa-row:focus-visible>.dsm-sa-click{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent))}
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
.dsm-sa-aside:hover,.dsm-sa-aside:focus-visible{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 10%,transparent));color:var(--dsw-alias-label-primary);outline:none}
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
.dsm-copy:hover,.dsm-copy:focus-visible{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,currentColor 12%,transparent);outline:none}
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
.dsm-row:focus-visible,.dsm-action:focus-visible,.dsm-section-header:focus-visible{outline:2px solid var(--dsw-alias-focus-ring);outline-offset:-2px}
.dsm-overflow{display:block;width:100%;height:28px;padding:0 12px;padding-inline-start:var(--dsm-indent-overflow,52px);border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer}
.dsm-overflow:hover{background:transparent;color:var(--dsw-alias-label-secondary)}
.dsm-empty{display:flex;flex-direction:column;gap:8px;padding:16px 12px;text-align:center;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
.dsm-empty-action{align-self:center;padding:0;border:0;background:none;font:inherit;font-size:13px;line-height:20px;color:var(--dsw-alias-link);cursor:pointer}
.dsm-archive-row{display:flex;align-items:center;gap:8px;box-sizing:border-box;height:32px;padding:0 8px 0 28px;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary)}
.dsm-archive-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsm-archive-row[data-orphan='true'] .dsm-archive-label{color:var(--dsw-alias-label-tertiary);font-style:italic}
.dsm-archive-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.dsm-archive-count{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.dsm-archive-restore{flex:none;height:22px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:20px;cursor:pointer}
.dsm-archive-restore:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}
.dsm-archive-hint{margin-top:4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-quaternary)}
.dsm-palette{display:flex;flex-direction:column;gap:6px}
.dsm-palette-input{height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px}
.dsm-palette-input:focus{outline:none;border-color:var(--dsw-alias-focus-ring)}
.dsm-palette-list{display:flex;flex-direction:column;gap:2px;max-height:360px;overflow:auto;overscroll-behavior:contain}
.dsm-palette-item{display:flex;align-items:center;gap:8px;flex:none;box-sizing:border-box;min-height:30px;padding:0 8px;border:0;border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;line-height:18px;text-align:left;cursor:pointer}
.dsm-palette-item[data-active='true']{background:var(--dsw-alias-interactive-bg-hover);box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary)}
.dsm-palette-section{flex:none;margin:6px 0 2px;padding:0 8px;font-size:10px;line-height:14px;letter-spacing:.04em;color:var(--dsw-alias-label-quaternary)}
.dsm-palette-label{flex:1;min-width:6ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsm-palette-hint{max-width:46%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsm-palette-hint{flex:none;margin-left:auto;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.dsm-palette-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-quaternary)}
.dsm-confirm-body{margin:0 0 12px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.dsm-confirm-actions{display:flex;justify-content:flex-end;gap:8px}
.dsm-confirm-cancel,.dsm-confirm-danger{height:28px;padding:0 12px;border-radius:var(--dsw-radius-sm);font-size:12px;cursor:pointer}
.dsm-confirm-cancel{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary)}
.dsm-confirm-danger{border:1px solid transparent;background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-primary-inverted)}
.dsm-rename-form{display:grid;gap:12px}
.dsm-dialog-detail{margin-top:4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);word-break:break-word}
.dsm-rename-input{box-sizing:border-box;width:100%;padding:6px 8px;font:inherit;font-size:14px;font-weight:400;line-height:22px;color:var(--dsw-alias-label-primary);background:transparent;border:1px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-lg)}
.dsm-dialog-actions{display:flex;justify-content:flex-end;gap:8px}
.dsm-dialog-actions button{font:inherit;font-size:13px;padding:4px 12px;cursor:pointer}
.dsm-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`
