---
id: dsh-session-manager-docs-index
title: '@pianner/dsh-session-manager 设计文档总目录'
status: active
version: 0.7.1
target_host: 'DeepSeek Harness >=0.3.0-rc.1 <0.5.0-0 (verified on 0.4.0-rc.1)'
updated: 2026-12-29
---

# `@pianner/dsh-session-manager` 设计文档体系

本目录是 `@pianner/dsh-session-manager` 的**唯一权威技术文档真源**，参照 **Google Engineering Design Doc** 与 **Apache Hadoop Specification** 范式组织，各层次职责单一、互不重复。

---

## 文档地图

| 文档 | 角色定位 | 适用读者 |
|---|---|---|
| [AGENTS.md](../AGENTS.md) | 工程协作红线、常用命令与 AI 代理检索路由 | AI Agent / 协作者 |
| [DESIGN.md](DESIGN.md) | **主设计文档**：背景目标、非目标、系统全景架构、RFC 2119 核心不变量、安全模型、架构决策记录（ADR）、兼容性与验收策略 | 架构师 / 研发 / 审稿人 |
| [design/01-sidebar-projection-and-state.md](design/01-sidebar-projection-and-state.md) | **专题一**：左侧栏投影派生链、虚拟子目录、工作区投影归档、优先级与版本化存储契约 | 研发 / 存储评审 |
| [design/02-subagent-tree-and-search.md](design/02-subagent-tree-and-search.md) | **专题二**：单点分层 `StateDot` 聚合、子智能体下拉树、命令面板与流式内容搜索 | 研发 / 交互评审 |
| [design/03-dom-lifecycle-and-reversibility.md](design/03-dom-lifecycle-and-reversibility.md) | **专题三**：排他槽位占座、指针手势排序、DOM 标记生命周期与零残留可逆退出 | 研发 / 稳定性评审 |
| [CONTRACTS.md](CONTRACTS.md) | **外部契约真源**：DSH `^0.4.0-rc.1`（兼容 `0.3.0-rc.2`）宿主/客户端 API 与槽位契约 | 研发 / 升级维护者 |
| [STANDARDS.md](STANDARDS.md) | **研发与迭代规范**：DSH 插件合规基线、文档写作/防泄漏规范、DoR/DoD 门禁及升级 SOP | 维护者 / AI Agent |
| [DETAIL.md](DETAIL.md) / [DETAIL.zh.md](DETAIL.zh.md) | DSH 插件管理器详情页元信息（由 `locale/en.json` 与 `locale/zh.json` 引用） | 终端用户 |

---

## 按场景阅读路径

| 场景 | 推荐路径 |
|---|---|
| **架构评审 / 快速理解全局设计与 ADR** | [DESIGN.md](DESIGN.md) → 按需深入 `design/01..03` |
| **排查工作区分组、子目录、工作区归档或排序状态** | [design/01-sidebar-projection-and-state.md](design/01-sidebar-projection-and-state.md) |
| **排查状态点聚合、子智能体下拉、⌘K 面板与 `searchStream`** | [design/02-subagent-tree-and-search.md](design/02-subagent-tree-and-search.md) |
| **排查槽位遮蔽、指针拖拽或停用/回退清理** | [design/03-dom-lifecycle-and-reversibility.md](design/03-dom-lifecycle-and-reversibility.md) |
| **核查 DSH 宿主版本升级兼容性** | [CONTRACTS.md](CONTRACTS.md) → [STANDARDS.md](STANDARDS.md) |
