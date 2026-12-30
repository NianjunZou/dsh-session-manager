---
id: session-manager-design-03-dom-lifecycle
title: '专题三：排他槽位接管、DOM 标记生命周期与停用可逆性'
status: active
version: 0.8.2
updated: 2026-12-30
---

# 专题三：排他槽位接管、DOM 标记生命周期与停用可逆性

> 上一篇：[专题二：子智能体树与搜索](02-subagent-tree-and-search.md) ｜ 返回 [主设计文档](../DESIGN.md) ｜ [文档总目录](../README.md)

**涉及源码**：[src/client/body.js](../../src/client/body.js)、[scripts/check-plugin-contract.mjs](../../scripts/check-plugin-contract.mjs)

---

## 1. 排他槽位接管与原生子槽关系

DSH 的 `sidebar.workspaces` 为 `kind: 'single'` 单占位槽位。本插件以低优先级（`SLOT_PRIORITY`）注册 `SessionManagerRegion` 时，宿主停止渲染内置 `WorkspaceBrowser`；因 `ui-slots` 禁止遮蔽方重声明已被官方声明的同名子槽，以下 5 个原生子槽在接管期间暂不显示，并在关闭 `takeover` 或卸载插件后立即恢复：

| 原生子槽 | 插件替代行为 / 停用恢复 |
|---|---|
| `sidebar.workspaces.session.menu.item` | 插件行菜单提供等价宿主动作 |
| `sidebar.workspaces.session.row.action` | 行菜单与多选批量条承载排序与归档 |
| `sidebar.session.row.leading` / `.trailing` / `.hover` | 停用后立即恢复官方行装饰与 `ui-schedule` 标记 |
| `sidebar.workspaces.directoryFlow` | 改为头部「添加工作区」按钮调用 `uiWorkspace.pickDirectory` |

- **一键回退逃生门**：通过 `sidebar.footer.action`（`dsh-session-manager-takeover`）与视图菜单均可随时切换 `takeover` 开关，不卸载插件即可瞬时切换回原生会话区（如执行永久删除工作区操作）。

---

## 2. 指针手势拖拽与置顶最小后缀重排

1. **指针手势取代 HTML5 DnD**：列表行、工作区分组与子目录标题均采用 `pointerdown` / `pointermove` / `pointerup` 手势（行内控件不武装拖拽），避免浏览器继承 `draggable` 属性触发 `pointercancel` 打断手势；手势期间在 `document` 上转发事件并在松手时按坐标兜底命中目标。
2. **帧合并标记与边缘滚动**：`scheduleMark()` 与 `trackEdgeScroll()` 通过 `requestAnimationFrame` 合并渲染更新，保持高频滑动下的低重绘开销。
3. **耐久排序写入策略**：
   - 普通会话行：`workspaces.insertSessionBefore(workspaceId, sessionId, beforeSessionId)`；跨工作区及未分组行直接拒绝。
   - 置顶区（`pinRepinPlan`）：鉴于宿主仅提供前插式 `pinSession`，仅重放目标序列与当前序列不匹配的最小后缀，减少多余异步写入。

---

## 3. DOM 标记与全量可逆清理矩阵

| 生命周期阶段 | 注册/写入资源 | `dispose` / `cleanup` 逆向操作 |
|---|---|---|
| **语言词典** | `ctx.locale.register(NS, { zh, en })` | `ctx.effect` 自动注销词典 |
| **内联样式表** | `<style data-dsh-session-manager="1">` | `style.remove()` 彻底移除注入样式 |
| **全局监听** | `window` `storage` 与 `⌘K` 监听、`document` 手势/弹窗监听 | 解绑全部监听器并销毁在途 `AbortController` |
| **槽位占据** | `sidebar.workspaces`、`sidebar.footer.action`、`plugins.bundle.config`、`conversation.session.header.*` | 调用各自注册返回的 disposer，原生槽位与 `WorkspaceBrowser` 即刻恢复 |
| 持久化与通知 | 复用原生 `Toast` 替代 `.dsm-notice`，通过 `useSectionScroller` 与 `useContextMenu` 对齐宿主滚动和右键菜单；`ui-state` 持久化折叠/分页/视图偏好并在 `cleanup` 时完整保留 |
