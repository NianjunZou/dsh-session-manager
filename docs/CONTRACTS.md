---
id: dsh-session-manager-contracts
title: '外部契约真源（DSH >=0.3.0-rc.1 <0.5.0-0）'
status: active
version: 0.8.1
target_host: 'DeepSeek Harness >=0.3.0-rc.1 <0.5.0-0 (verified on 0.4.0-rc.1 / 0.4.1-alpha.1)'
updated: 2026-12-30
---

# 外部契约真源（DSH `>=0.3.0-rc.1 <0.5.0-0`）

> 返回 [文档总目录](README.md) ｜ 主设计文档：[DESIGN.md](DESIGN.md)

本文档汇总 `@pianner/dsh-session-manager` 依赖的 DeepSeek Harness 宿主与 Web Client 服务契约。全部触点由 [test/alignment.test.js](../test/alignment.test.js) 对照宿主源码持续核验（当前默认对齐基线 `0.4.0-rc.1`，向下覆盖 `0.3.0-rc.2`）。

---

## 1. Host 与 Client 声明面

- **Host 入口（[src/index.js](../src/index.js)）**：导出 `name = 'dsh-session-manager'`、volatile `Config`（`indent` / `density` / `pageSize`）及空 `apply()`。
- **Client 到达边（[package.json](../package.json)）**：`dsh.client.inject` 显式声明 `@deepseek-ai/dsh-client-ui-primitives`（DSH 0.4 web shell 不再默认预置为种子模块）。
- **Client 根注入（[src/client/body.js](../src/client/body.js)）**：`inject = ['slots', 'sessions', 'workspaces', 'uiWorkspace', 'locale']`，其他扩展服务均经 `ctx.inject([...])` 或 `ctx.get(...)` 延迟获取。

---

## 2. 宿主服务契约

| 服务 | 调用接口 | 版本兼容与降级说明 |
|---|---|---|
| `workspaces` | `list`、`rename`、`create`、`insertBefore`、`insertSessionBefore` | 耐久工作区/会话排序与命名唯一真相源 |
| `uiWorkspace` | `openSession`、`startSession`、`pinSession`、`unpinSession`、`archiveSession`、`unarchiveSession`、`forkSession`、`pickDirectory` | 会话动作直接触发，失败经原生 `Toast` 显式报告 |
| `uiSidebar` / `uiContextMenu` | `useSectionScroller`、`useContextMenu`（经槽位/根注入按需接收，缺省安全降级） | 绑定 `.dsm-body` 滚顶联动与会话/工作区原生右键菜单 |
| `sessions` | `list`、`using(..., s => s.rename(title))`、`refresh`、`refreshProjections`、`searchStream` / `search` | `0.4.0-alpha.2+` 使用流式 `searchStream({ query, archived: 'include' }, signal)`；`0.3.x` 自动回退 `search` |
| `uiSession` | `sessionStatus`（`running` / `pendingInteraction` / `completionUnread`） | 只读消费状态信号；不存在失败位时不误报 |
| `jobs` | `state` / `watchRows(sessionId)`（经 `ctx.get('jobs')` 动态绑定） | 延迟挂载或缺失时安全降级为无后台任务计数 |
| `remote:desktopFiles` | `desktopFiles.canOpen()` / `open({ path, action: 'reveal' })` | `0.4.0` 替代已移除的 `remote.session.openWorkspacePath`；无桌面能力时隐藏行菜单项 |
| `configForms` / `sidebarRight` | `configForms.get(CONFIG_ID)`、`sidebarRight.openResource` | 缺失时保留默认外观配置或忽略右侧栏跳转 |

---

## 3. 注册槽位与持久化契约

- **Client 槽位**：
  - `sidebar.workspaces`（`priority: SLOT_PRIORITY`，排他占位左侧会话区）
  - `sidebar.footer.action`（`id: 'dsh-session-manager-takeover'`，一键回退/接管切换）
  - `plugins.bundle.config`（`key: '@pianner/dsh-session-manager'`，插件设置表单）
  - `conversation.session.header.actions`（`subagent-catalog`、`dsh-session-manager-workspace`、`dsh-session-manager-model`）与 `conversation.session.header.lineage`
- **UI 原语（`@deepseek-ai/dsh-client-ui-primitives`）**：复用 `Button`、`Input`、`Menu`、`MenuSurface`、`Modal`、`Pill`、`SegmentedControl`、`SettingsForm`、`StateDot`、`Switch`、`Tag`、`Toast` 等官方原语与 `--dsw-*` 语义化样式令牌，替代手写控件与自研弹层样式。
- **持久化存储（`@deepseek-ai/dsh-client-store`）**：使用 `createSnapshotStore(init, { persist: { name } })` 持久化 `dsh-plugin:dsh-session-manager:*` 键集；包缺失时回退纯内存 observable。
