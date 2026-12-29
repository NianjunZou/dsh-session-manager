---
id: session-manager-design-01-projection
title: '专题一：左侧栏投影模型、虚拟子目录、工作区归档与存储契约'
status: active
version: 0.7.1
updated: 2026-12-29
---

# 专题一：左侧栏投影模型、虚拟子目录、工作区归档与存储契约

> 返回 [主设计文档](../DESIGN.md) ｜ [文档总目录](../README.md) ｜ 下一篇：[专题二：子智能体树与搜索](02-subagent-tree-and-search.md)

**涉及源码**：[src/client/core.js](../../src/client/core.js)、[src/client/body.js](../../src/client/body.js)、[src/index.js](../../src/index.js)

---

## 1. 视图派生链与入口分层

左侧列表的所有展示均通过同一条单向派生链生成，确保列表、筛选、分组与 ⌘K 搜索看见一致的可见集合：

```text
host snapshots (sessions.list / workspaces.list / sessionStatus / jobs.state)
  └─▶ computeGroups()        按「置顶区 + 工作区 + 未分组」分桶，剔除归档工作区
        └─▶ filteredTree     叠加行过滤（attentionOnly + priorityFilter P1..P4 交集）
              └─▶ displayTree  切换分组方式（workspace 按工作区 | priority 按 P1..P4 + 未标记）
                    └─▶ pageRows() / requiredPageLimit()  默认每块 pageSize 行，有等待/未读自动抬升（前 50 行内）
```

**入口分层原则（One Home Per Action）**：

| 交互层 | 承载能力 |
|---|---|
| 头部标题行 | 标题、`⌘K` 命令面板入口、视图菜单入口、添加工作区 |
| 筛选胶囊条 | `需要处理`、`P1`–`P4`（可叠加交集）、一键清除 |
| 会话行菜单 | 置顶、重命名、分叉、归档、复制 Session ID、`移到子目录`、优先级设定、`更多操作`（排序 / 复制路径 / 文件管理器定位） |
| 视图菜单 | 排序（手动 / 最近活跃）、分组（按工作区 / 按优先级）、归档三态、`已归档工作区` 恢复面板、切回官方列表 |
| 批量操作条 | 同工作区多选计数、批量移入子目录、全选、批量设/清优先级、确认后批量归档 |

---

## 2. 虚拟子目录与工作区投影归档

1. **一级虚拟子目录（`dsh-plugin:dsh-session-manager:folders`）**：
   - 每个工作区最多创建 20 个一级子目录；未分类仅在存在未归类会话时展示。
   - 赋值与排序仅影响显示分组，不写宿主顺序；通过 `window` `storage` 事件在多窗口间收敛。
   - 写入前以完整工作区成员表执行 `pruneAssign()`，避免切分视图误清空同组其他会话的归属。
2. **工作区投影归档（`dsh-plugin:dsh-session-manager:archived-workspaces`）**：
   - 归档后整组从工作区列表、搜索可见集、优先级视图与「需要处理」中隐藏；当前活跃会话所在工作区的归档按钮呈禁用态。
   - 在视图菜单「已归档工作区」可逐条取消归档或移除宿主已删孤立工作区记录；停用插件后原生工作区仍完整可见。
3. **外观配置（Host Config）**：
   - [src/index.js](../../src/index.js) 注册 `indent`（`minimal` / `compact` / `standard` / `roomy` / `expansive`）、`density`（`compact` / `standard` / `roomy`）与 `pageSize`（`5` / `8` / `12`）三项 volatile 配置，保存后即时重绘侧栏。

---

## 3. 版本化存储边界矩阵

| 存储键 | 所有方 | Schema 形状 | 高版本保护 / 清理策略 |
|---|---|---|---|
| `dsh-plugin:dsh-session-manager:folders` | 插件（`dsh-client-store`） | `{ v: 1, workspaces: { [wsId]: { folders, assign } } }` | `v > 1` 强制 `readonly`；`cleanup` 保留 |
| `dsh-plugin:dsh-session-manager:archived-workspaces` | 插件（`dsh-client-store`） | `{ v: 1, workspaceIds: string[] }` | `v > 1` 强制 `readonly`；`cleanup` 保留 |
| `dsh-plugin:dsh-session-manager:takeover` | 插件（`dsh-client-store`） | `{ mode: 'on' \| 'off' }` | 未知值归一化为 `'on'`；`cleanup` 保留 |
| `dsh-plugin:dsh-session-manager:resume-hint` | 插件（`dsh-client-store`） | `{ shown: boolean }` | 一次性引导标记 |
| `dsh-session-manager.priority` | 插件（历史兼容键） | `{ [sessionId]: 'p1' \| 'p2' \| 'p3' \| 'p4' }` | 兼容映射早期颜色名；`cleanup` 保留 |
