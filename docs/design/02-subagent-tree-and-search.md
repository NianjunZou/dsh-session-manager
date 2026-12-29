---
id: session-manager-design-02-subagent-search
title: '专题二：状态点聚合、子智能体层级树与流式内容搜索'
status: active
version: 0.7.1
updated: 2026-12-29
---

# 专题二：状态点聚合、子智能体层级树与流式内容搜索

> 上一篇：[专题一：侧栏投影与状态](01-sidebar-projection-and-state.md) ｜ 返回 [主设计文档](../DESIGN.md) ｜ [文档总目录](../README.md) ｜ 下一篇：[专题三：DOM 生命周期与可逆性](03-dom-lifecycle-and-reversibility.md)

**涉及源码**：[src/client/core.js](../../src/client/core.js)、[src/client/body.js](../../src/client/body.js)

---

## 1. 单点分层 `StateDot` 聚合模型

每行恒定渲染一个官方 `StateDot`，按严格优先级折叠状态并在悬停与读屏文案（`aria-label` / `title`）中展开完整归属构成：

| 优先级 | 状态词表 | 判定来源（`statusOf`） | 悬停/读屏归属说明 |
|---|---|---|---|
| **1（最高）** | `pending`（琥珀点 + 等待标签） | `uiSession.sessionStatus.pendingInteraction` | 显示等待批准 / 等待计划确认 / 等待回答 |
| **2** | `running`（转圈主点） | 本会话 `sessionStatus.running`、运行中子智能体或 `jobs.state.rows` | 分别计数本会话、子会话与后台任务（`jobs.own` / `jobs.subtree`） |
| **3** | `unread`（绿点 + 标题加粗） | `sessionStatus.completionUnread` | 提示已完成未读 |
| **4（兜底）** | `idle`（中性灰点） | 以上均不成立 | 保持列宽稳定，不出现行内抖动 |

- **不显示失败红点**：`jobs.state.rows` 保留已结算失败任务且 `subagentTiming.lastTurnCompleted === false` 覆盖主动打断/等待场景，均存在误报。相关计数保留在 `statusOf().facts`（`jobsFailed` / `abnormalTurns`）供精确诊断消费。

---

## 2. 子智能体树与标题栏接管

- **列表行轻量化**：左侧会话行仅展示运行中的子智能体计数，避免挤占窄侧栏标题宽度。
- **标题栏子智能体下拉（`RootSubagentAction`）**：在 `conversation.session.header.actions` 以 `id: 'subagent-catalog'` 注册，展示每个子智能体的模型名、思考强度与运行态，支持直达或侧栏打开（`sidebarRight.openResource`）；并声明 `conversation.session.header.actions.subagent.footer` 以保留原生团队任务面板。
- **导航与徽标**：通过 `conversation.session.header.lineage`（`SubagentLineage`）提供子会话面包屑返回，并在标题栏补充工作区徽标（`SessionWorkspaceBadge`）与当前模型徽标（`SessionModelBadge`）。

---

## 3. `⌘K` 命令面板与流式内容搜索

`CommandPalette` 将本地匹配与宿主内容搜索合并为单一列表，所有结果均经过 `visibleSessionIds` 过滤（剔除归档工作区与当前筛选隐藏项）：

1. **双代检索兼容（`searchSessions`）**：
   - **DSH `0.4.x`**：优先迭代 `ctx.sessions.searchStream({ query, archived: 'include' }, signal)`，消费 `matches` 与 `done` 帧、按 `sessionId` 去重、读取 `hasMore` 并透传 `.code` / `.rpcError.code`。
   - **DSH `0.3.x`**：自动回退 `ctx.sessions.search(query, signal)`，维持相同返回结构与错误码传递。
2. **静态降级与生命周期隔离**：
   - 当宿主内容索引未开启返回 `SESSIONS_QUERY_SEARCH_DISABLED` 时，识别错误码后静默回退到本地多关键词 AND + 全角/大小写归一匹配，并展示中性提示条。
   - 每次搜索分配独立 `AbortController`；关闭面板、清空输入或触发新查询时立即 `abort()` 在途流。
