---
id: dsh-session-manager-design
title: '@pianner/dsh-session-manager 系统设计文档'
status: active
version: 0.8.1
target_host: 'DeepSeek Harness >=0.3.0-rc.1 <0.5.0-0 (verified on 0.4.0-rc.1 / 0.4.1-alpha.1)'
updated: 2026-12-30
---

# `@pianner/dsh-session-manager` 系统设计文档

> **文档规范声明**：本文档参照 Google Engineering Design Doc 与 Apache Hadoop Specification 结构编写。文中 **MUST / MUST NOT / SHOULD / MAY** 遵循 RFC 2119 规范语义。各关键子系统的状态机、算法模型与边界矩阵独立成章，见 [design/](README.md#文档地图)。

---

## 1. 背景与定位（Context & Scope）

DSH 原生左侧工作区浏览单元（`sidebar.workspaces`）受限于单占座槽位架构，无法在不改造核心包的前提下提供多级虚拟子目录、工作区投影归档、P1–P4 优先级分级、指针拖拽耐久排序、⌘K 统一命令面板及富信息子智能体下拉树。

`@pianner/dsh-session-manager` 以**纯客户端可逆覆层**形态接入 DSH，在保持全部宿主数据（会话、工作区、置顶、归档、耐久顺序、当前选择）单真源归属的前提下，通过排他槽位占位渲染 Codex 风格左侧会话管理视图。

### 1.1 目标（Goals）
- **G1 — 宿主数据单一真相源**：会话、工作区、置顶、归档、手动顺序与当前会话只读写 DSH 宿主服务，插件绝不自建平行会话库。
- **G2 — 投影派生的唯一渲染链**：基于 `computeGroups -> priorityFilteredTree -> displayTree` 统一渲染工作区视图、优先级分组与 ⌘K 搜索可见集，「需要处理」视图改为从同一可见集派生的扁平直达队列。
- **G3 — 可逆接管、UI 状态持久与原生能力复用**：全量副作用托管于 `ctx.effect`，复用原生 `Toast`、`useSectionScroller` 与 `useContextMenu`，并通过版本化 `ui-state` 持久化折叠/分页/视图偏好。
- **G4 — 跨 DSH 0.3/0.4 契约对齐**：以单一源码同时适配 DSH `0.4.0-rc.1`（`searchStream`、`remote.desktopFiles`、`dsh-client-ui-primitives` 显式注入）并保留 `0.3.0-rc.2` 回退。

### 1.2 非目标（Non-Goals）
- **NG1 — 不接管右侧边栏或修改 DSH/ASAR 源码**：作用面严格限定于左侧 `sidebar.workspaces` 与少量会话头动作槽位。
- **NG2 — 不提供破坏性永久删除或跨工作区移动**：仅支持可逆会话归档与插件级工作区投影隐藏（真删除工作区须先切回官方列表）。
- **NG3 — 不替代宿主提供内容全文索引或失败位推测**：内容搜索与失败语义完全依赖宿主能力，缺失时降级而非误报。

---

## 2. 系统全景架构与模块拓扑

### 2.1 系统架构图

```mermaid
flowchart LR
  subgraph HOST["DSH Web Client Host (0.4.0-rc.1 / 0.3.0-rc.2)"]
    SLOTS["ctx.slots (sidebar.workspaces / header.actions / footer.action / bundle.config)"]
    SVC["sessions / workspaces / uiWorkspace / jobs / remote:desktopFiles"]
    STORE["dsh-client-store (dsh-plugin:dsh-session-manager:*)"]
  end

  subgraph SRC["@pianner/dsh-session-manager (ESM + Single-File Client Bundle)"]
    HOSTENTRY["src/index.js<br/>Host Config Schema (indent / density / pageSize)"]
    CORE["src/client/core.js<br/>纯函数派生层 (无 DOM / 无 React)"]
    COPY["src/client/copy.js + styles.js<br/>双语字典与内置样式表"]
    BODY["src/client/body.js<br/>视图组件 · 指针手势 · ⌘K · 注入面 apply()"]
    BUNDLE["client/client.js<br/>build-client.mjs 生成物"]
  end

  HOSTENTRY -.Config Schema.-> BODY
  CORE --> BUNDLE
  COPY --> BUNDLE
  BODY --> BUNDLE
  SLOTS <--> BUNDLE
  BUNDLE --> SVC
  BUNDLE <--> STORE
```

### 2.2 模块职责映射表

| 模块文件 | 职责边界 | 所属专题 |
|---|---|---|
| [src/index.js](../src/index.js) | Host 侧导出 `name`、`Config`（`indent` / `density` / `pageSize` volatile 外观字段）与空 `apply()`，供插件设置页统一编辑持久化。 | 总览 / [专题一](design/01-sidebar-projection-and-state.md) |
| [src/client/core.js](../src/client/core.js) | 无 `import` 纯派生层：状态点聚合（`statusOf`）、分组树（`computeGroups`）、排序（`orderMembers` / `pinRepinPlan`）、分页抬升（`requiredPageLimit`）、文件夹/归档/UI 状态校验（`readUiState` / `patchUiState` / `pruneUiState`）与子智能体目录归一化。 | [专题一](design/01-sidebar-projection-and-state.md) / [专题二](design/02-subagent-tree-and-search.md) |
| [src/client/copy.js](../src/client/copy.js) / [src/client/styles.js](../src/client/styles.js) | 静态 `zh` / `en` 文案词典与全 `--dsw-alias-*` 令牌样式表，构建期由 `build-client.mjs` 去 `export` 内联。 | [专题一](design/01-sidebar-projection-and-state.md) |
| [src/client/body.js](../src/client/body.js) | React 视图层与宿主注入面：UI 组件、指针拖拽手势、扁平「需要处理」直达队列、`⌘K` 命令面板、原生 `Toast` / `useSectionScroller` / `useContextMenu` 绑定与 `ctx.effect` 槽位注册。 | [专题二](design/02-subagent-tree-and-search.md) / [专题三](design/03-dom-lifecycle-and-reversibility.md) |
| [client/client.js](../client/client.js) | 由 `scripts/build-client.mjs` 将 `core.js`、`copy.js`、`styles.js` 去 `export` 内联并与 `body.js` 拼接生成的单一浏览器端入口。 | [专题三](design/03-dom-lifecycle-and-reversibility.md) |

---

## 3. 核心系统不变量（Core Invariants）

所有变更 **MUST** 维持以下系统不变量（由 `test/*.test.js`、`scripts/check-plugin-contract.mjs` 与 [scripts/check.mjs](../scripts/check.mjs) 共同守卫）：

1. **宿主单真源不变量**：会话、工作区、置顶、归档、手动顺序与当前会话 **MUST NOT** 在插件存储中复制第二份权威状态；所有写入 **MUST** 调用宿主服务并在失败时向用户显式提示。
2. **纯派生与单文件构建不变量**：`src/client/core.js` **MUST NOT** 出现 `import` 或 DOM/React 引用；任何对 `src/client/*` 的修改 **MUST** 经 `npm run build` 同步生成 `client/client.js`。
3. **版本化持久化与只读降级不变量**：插件自有持久化键集合固定为 `dsh-plugin:dsh-session-manager:{folders,archived-workspaces,ui-state,takeover,resume-hint}` 与历史键 `dsh-session-manager.priority`；读取高于当前 schema 版本的快照时 **MUST** 降级为只读态，禁止旧版本插件覆写新版本数据。
4. **单点无误报不变量**：每条会话行 **MUST** 仅渲染 1 个官方 `StateDot`（`等待 > 执行中 > 已完成未读 > 空闲`），**MUST NOT** 基于 `jobsFailed` 或 `lastTurnCompleted === false` 渲染红点误报。
5. **停用无残留与数据安全不变量**：`cleanup()` / `dispose()` **MUST** 注销全部槽位注册、移除 `data-dsh-session-manager` 样式与 DOM、解绑全局键盘与 `storage` 监听，且 **MUST NOT** 删除用户持久化的文件夹/归档工作区/优先级数据或篡改宿主数据。

---

## 4. 核心子系统专题索引

1. **[专题一：左侧栏投影模型、虚拟子目录、工作区归档与存储契约](design/01-sidebar-projection-and-state.md)** — `computeGroups -> filteredTree -> displayTree` 派生链、层次缩进外观配置、文件夹/工作区归档与版本化存储矩阵。
2. **[专题二：状态点聚合、子智能体层级树与流式内容搜索](design/02-subagent-tree-and-search.md)** — 单点优先级规则、子智能体/后台任务归属计数、标题栏下拉与 `⌘K` `searchStream` 聚合取消机制。
3. **[专题三：排他槽位接管、DOM 标记生命周期与停用可逆性](design/03-dom-lifecycle-and-reversibility.md)** — 单占位槽位边界、指针拖拽手势防打断、置顶区最小后缀重排及完整 `cleanup` 恢复链路。

---

## 5. 安全、隐私与风控模型（Security, Privacy & Compliance）

- **仅投影展示与权限边界**：工作区归档为前端投影隐藏，绝不篡改宿主磁盘记录；所有路径/文件定位操作委托宿主 `remote.desktopFiles.open({ action: 'reveal' })`。
- **行预览零日志泄漏**：悬停预览仅使用元数据（标题、工作区路径、子目录名），不读取会话消息正文日志。
- **防泄漏静态门禁**：[scripts/check.mjs](../scripts/check.mjs) 与 CI `leak-scan` 禁止本机家目录路径、私网 IP、内部构建哈希或密钥/令牌进入源码或文档。

---

## 6. 架构决策记录（ADRs & Alternatives Considered）

| ADR | 决策 | 否决的备选方案与原因 |
|---|---|---|
| **ADR-001** | 在单值槽位 `sidebar.workspaces` 上排他占座，通过 `takeover` 开关支持一键回退 | 否决 **在原生列表内局部 DOM 补丁注入**（React 协调与原生子槽所有权冲突脆弱，排他占座可确保整棵树视觉与键盘交互一致且停用 100% 无损恢复） |
| **ADR-002** | `core.js` 纯函数 + `body.js` 拼接生成单文件 `client/client.js` | 否决 **多文件浏览器模块动态加载**（DSH client loader 要求单文件 `window.__ModuleLoader__.load` 产物，拼接构建兼顾模块化测试与零消费者构建） |
| **ADR-003** | 使用指针手势（`pointerdown/move/up`）实现拖拽，并在 `document` 上转发防丢失 | 否决 **HTML5 Drag and Drop**（行内子元素会继承 `draggable` 并触发 `pointercancel` 打断手势；指针手势支持跨容器落点与边缘帧级自动滚动） |
| **ADR-004** | 清爽单行顶栏 + 按需「需要处理」扁平队列 + 视图菜单筛选（仅激活时展示 `.dsm-active-filters`）+ 原生 `Toast` / `useSectionScroller` / `useContextMenu` 复用 | 否决 **顶部常驻第二排胶囊条与树内 `attentionOnly` 过滤**（常驻条挤占侧栏空间，树过滤会把待处理会话锁在已折叠工作区内且需要手动退出） |
| **ADR-005** | 不展示会话级失败红点，仅在悬停/无障碍文案透出事实 | 否决 **沿用 `jobsFailed` 或 `lastTurnCompleted === false` 推断失败**（两项代理在历史结算任务与中断场景均高频误报，待宿主暴露权威失败位后再接入） |

---

## 7. 兼容性、迁移与回滚设计（Compatibility, Migration & Rollback）

- **DSH `0.3.x` / `0.4.x` 双向兼容**：`engines.dsh` 声明为 `>=0.3.0-rc.1 <0.5.0-0`；优先调用 `sessions.searchStream` 与 `remote.desktopFiles`，在 `0.3.x` 宿主自动回退至 `sessions.search`。
- **历史键自动映射**：`dsh-session-manager.priority` 中的旧颜色名自动映射为 `p1..p4` 等级；未知高版本 `folders` / `archived-workspaces` 快照自动按只读渲染。
- **零损失回滚**：在侧栏底部点击切回官方列表或卸载本插件，原生 `WorkspaceBrowser` 与 5 个原生子槽即刻恢复；宿主数据无需任何迁移或清理。

---

## 8. 测试与验收策略（Testing & Verification Strategy）

### 8.1 自动化门禁（`npm run check` & `npm run verify`）
1. **静态与契约门禁（[scripts/check.mjs](../scripts/check.mjs) + [scripts/check-plugin-contract.mjs](../scripts/check-plugin-contract.mjs)）**：校验 `package.json`、引号化 `cordis.patch.yml`、`locale/*.json` 与 `DETAIL*.md`、图标体积、文档完整性与相对链接、防泄漏、JS 语法及插件生命周期/不变量。
2. **四层测试矩阵（`test/*.test.js`，219 项用例）**：
   - [core.test.js](../test/core.test.js)：纯函数派生规则、状态点优先级、排序/最小后缀置顶重排、分页抬升、文件夹与工作区归档校验；
   - [contract.test.js](../test/contract.test.js)：假 React 渲染真实 `client/client.js` 产物，验证槽位注册、交互菜单、手势拖拽、`searchStream`、命令面板与清理恢复；
   - [plugin.test.js](../test/plugin.test.js)：源码与生成物一致性、持久化键集合锁定、双语词典与无冗余旧符号检查；
   - [a11y.test.js](../test/a11y.test.js)：无障碍角色、键盘导航与对比度属性校验；
   - [alignment.test.js](../test/alignment.test.js)：设 `DSH_SOURCE` 时针对真实 DSH 源码校验槽位、服务、Icon 与 API 契约（未提供源码时显式自跳过）。

### 8.2 实机与台架验收
- 交互样式与指针手势在维护者本地浏览器台架与桌面端 `desktop` profile 中按需复验，不随仓库分发内部台架构建产物。
