# dsh-session-manager 0.6.0：结构与设计

> 状态：当前实现的结构说明（0.7.0 适配 DSH `0.4.0-alpha.1`，结构沿用 0.6.0；绑定范围 `>=0.3.0-rc.1 <0.5.0-0`，已对齐 dsh-v0.4.0-alpha.1 与 dsh-v0.3.0-rc.2，源码级 `verify:align` 各 16/16 通过）。
> 本文只描述**现在是什么样、为什么这样**，不重复 README 的功能清单，也不重复
> `PLUGIN-CONTRACT.md` 的硬约束条文；三者互为索引：
> 功能 → `README.md`，契约 → `PLUGIN-CONTRACT.md`，使用步骤 → `docs/USAGE.md`。
>
> 前代设计文档 `docs/DESIGN-0.1.7.md`、`docs/DESIGN-0.2.0.md` 描述的是 0.1/0.2 阶段，
> 其结论仍有效，但入口与视图模型在 0.6.0 已经收敛，以本文为准。

---

## 0. 结论摘要

1. **插件是投影层**：会话、工作区、置顶、归档、顺序、当前选择全部由宿主拥有；插件只读这些
   快照并把它们画出来，所有写操作都调用宿主的 workspace/session 服务。
2. **接管是排他的**：插件占用 `sidebar.workspaces` 单占位 cell，官方 `WorkspaceBrowser` 不再
   渲染；`takeover` 开关一关，注册被注销，官方列表原样回来。
3. **两种自有数据**：`folders`（虚拟子目录）与 `archived-workspaces`（工作区投影归档）住在插件
   命名空间；后者是宿主没有对应能力的状态，前者是纯展示分组。两者都可整体丢弃且不迁移。
4. **一个视图模型**：树 + 过滤器 + 分组方式。任何"筛选"都只是对同一棵树的行过滤，不替换列表；
   唯一的例外是「已归档工作区」列表——它是恢复面板，不是浏览视图。
5. **入口是分层的**：头部（标题 + 图标动作）、筛选胶囊条、行菜单、视图菜单、命令面板、批量条，
   每个动作只出现在一个"层"里，不在两处重复。

---

## 1. 运行形态与边界

| 事实 | 取值 | 依据 |
| --- | --- | --- |
| 宿主绑定 | `engines.dsh: >=0.3.0-rc.1 <0.4.0-0`，全部 `@deepseek-ai/dsh-*` peer 同为两段式范围 | `package.json` |
| 占用槽位 | `sidebar.workspaces`（排他、最低 priority） | `src/client/body.js` `slots.inject` |
| 注入服务 | `slots`、`sessions`、`workspaces`、`uiWorkspace`、`locale` | 同上 `const inject` |
| 宽/窄两态 | `wide` 渲染完整侧栏；窄态只返回一个展开按钮（56px rail） | `if (!wide)` 分支 |
| 回退方式 | `takeover` store 置 `off` → 注销注册 → 官方列表恢复 | `takeoverStore` / `slots.inject` |

**为什么排他**：官方 `sidebar.workspaces` 是单占位 cell，插件要么整块接管、要么完全不出现；
不存在"在官方列表里插一段"的中间态（行内子槽可以，但它们只能装饰单行，撑不起分组树）。

---

## 2. 分层与文件职责

```
src/index.js             宿主半段入口：apply()，把 client 注册进 profile
src/client/core.js       纯派生层：无 DOM、无 React、无宿主全局（94 个导出）
src/client/body.js       视图层 + host 半段：41 个组件、注册、注入面、样式与文案
client/client.js         构建产物：core 内联 + body 拼接（scripts/build-client.mjs 生成，勿手改）
```

- **core 是唯一允许写"规则"的地方**：状态点词表、分组派生、排序、分页、优先级等级、文件夹
  数据校验、归档工作区校验。它读取的快照形状固定为四个：
  `sessions.list`、`uiSession.sessionStatus`、`jobs.state`、`workspaces.list`。
- **body 只做三件事**：把快照投影成 DOM、把用户动作转成宿主调用、持有纯 UI 状态（展开/折叠、
  批量选择、对话框开合、面板输入框）。
- **host 半段在同一个文件末尾**：`apply()` 里创建 store、组装注入面（`inject`）、注册 slot、
  注册设置页。它不渲染任何东西。

**构建契约**：`core.js` 不得出现 `import`，只允许 `export function` / `export const`；
`build-client.mjs` 会剥掉 `export` 前缀并把两份源码拼进一个 `factory(require)` 体。这是
DSH client 模块加载器只认单文件的限制导致的，不是偏好。

---

## 3. 数据所有权

| 状态 | 所有者 | 插件怎么用 |
| --- | --- | --- |
| 会话记录、标题、状态、子智能体 | 宿主 | 只读 `sessions.list` / `useSessions` |
| 工作区成员、标题、顺序 | 宿主 | 只读 `workspaces.list`；写走 `workspaces.*` |
| 置顶集合 | 宿主 | 读 `pinnedSessionIds`；写 `pinSession`/`unpinSession` |
| 归档标记 | 宿主 | 读 `archivedSessionIds`；写 `archiveSession`/`unarchiveSession` |
| 会话手动顺序 | 宿主 | `insertSessionBefore`（拖拽/Alt+↑↓ 都由它落盘） |
| 当前会话 | 宿主 | 读 `retainedBy.mainView`，不自己维护 |
| 优先级标签 | **插件** | 存储键 `dsh-session-manager.priority`（0.1.7 起的 legacy 键，未迁移） |
| 虚拟子目录 | **插件** | `dsh-plugin:dsh-session-manager:folders`，版本化 schema |
| 工作区投影归档 | **插件** | `dsh-plugin:dsh-session-manager:archived-workspaces`，版本化 schema |
| 接管开关 | **插件** | `dsh-plugin:dsh-session-manager:takeover` |
| 回退提示已读 | **插件** | `dsh-plugin:dsh-session-manager:resume-hint` |
| 展开/折叠、批量选择、面板输入、对话框 | 运行时 | React 本地 state，不落盘 |

**命名空间键集合由测试锁死**（`test/plugin.test.js`）：新增一个持久化键必须同时改测试，
以免悄悄长出第二个真相源。`priority` 是历史遗留的非命名空间键，暂按原样保留。

---

## 4. 视图模型：树 → 过滤 → 分组

派生链只有一条，所有渲染都读链尾：

```
host snapshots
   ↓ computeGroups()            分组成「置顶块 + 每个工作区 + 未分组」；归档工作区跳过
   ↓ filteredTree               行过滤：attentionOnly（需要处理）+ priorityFilter（P1–P4 交集）
   ↓ displayTree                分组方式：workspace（原样）| priority（P1→P4 + 未标记）
   ↓ render                     置顶 Section + 项目 Section + 各工作区分组（可含目录小节）
```

三条不变量：

1. **过滤只删行**，不删结构：一个工作区如果被过滤空，分组整块消失；有行则结构（含目录）保留。
2. **分组只重排**，不删行：`groupBy = 'priority'` 时，置顶行并入等级桶，避免同一行出现两次。
3. **归档工作区在 `computeGroups` 内被剔除**：它的成员不进入任何跨工作区视图；命令面板的本地列表与
   宿主 `sessions.search` 命中都再经过同一个 `visibleSessionIds` 可见性集合。

「已归档工作区」是唯一不读这条链的视图：它是恢复面板，列出被隐藏的工作区（含已从宿主删除的
孤立项），点「取消归档」即恢复。

---

## 5. 入口矩阵

| 层 | 承载什么 | 不承载什么 |
| --- | --- | --- |
| 头部标题行 | 标题、命令面板入口、视图菜单入口、添加工作区 | 筛选、视图切换 |
| 筛选胶囊条 | 「需要处理」+ P1–P4（可叠加）+ 清除 | 任何非筛选动作 |
| 行菜单 | 置顶、重命名、分叉、归档、复制 Session ID、移到目录、更多（排序/复制路径/在 Finder 显示）、优先级等级 | 全局视图开关 |
| 视图菜单 | 排序方式、分组方式、归档三态、工作区归档、切回官方 | 筛选等级（已在胶囊条） |
| 命令面板（⌘K） | 搜索会话（本地 + 宿主内容索引）、新建会话、当前会话的置顶/归档/复制 ID | 视图类开关 |
| 批量条 | 选择计数、移到子目录、全选、P1–P4/清除、批量归档、退出 | 单会话动作 |

设计规则：**同一件事只有一个入口**。新增动作时先问"它属于哪一层"，确定后不得在第二层复制。

---

## 6. 交互与手势

- **拖拽不用 HTML5 DnD**：行与分组都是指针手势（`pointerdown/move/up`），因为原生 `draggable`
  会在行内元素上被继承并触发 `pointercancel`，把手势打断。落点通过 `data-dsm-*` 标记读取。
- **置顶区重排是"重写最小后缀"**：宿主 `pin` 是前插语义、没有 move API，所以插件计算目标顺序
  与当前集合的差异，只重写变化的后缀（`pinRepinPlan`）。拖动过程中先显示目标顺序，写完后收敛。
- **workspace 拖拽**直接调 `insertBefore`；目录（folder）拖拽只在同一工作区内生效。
- **分页**：每个区块默认 `pageSize` 行；有等待/未读的行会把页抬到它所在的位置（前 50 行内），
  保证需要处理的行永不被折叠藏住。
- **键盘**：行内 `Alt+↑/↓` 移动、菜单项可键盘遍历、面板 `↑↓ + Enter + Esc`、胶囊条可 Tab 到达。
- **hooks 顺序**：`if (!wide)` 提前返回之前不得再出现 hook；滚动恢复的 ref/effect 已在提前返回
  之前（0.6.0 修复）。

---

## 7. 存储与版本化

四个命名空间键 + 一个 legacy 键，全部通过 `@deepseek-ai/dsh-client-store` 的
`createSnapshotStore(init, { persist: { name } })` 创建；宿主没有该包时退化为内存 observable。

| 键 | 形状 | 只读策略 |
| --- | --- | --- |
| `dsh-plugin:…:folders` | `{ v: 1, workspaces: { [wsId]: { folders, assign } } }` | `v > 1` → readonly，不写 |
| `dsh-plugin:…:archived-workspaces` | `{ v: 1, workspaceIds: string[] }` | 同上 |
| `dsh-plugin:…:takeover` | `{ mode: 'on' \| 'off' }` | 读时归一，未知值按 `on` |
| `dsh-plugin:…:resume-hint` | `{ shown: boolean }` | 一次性提示 |
| `dsh-session-manager.priority`（legacy） | `{ [sessionId]: 'p1'…'p4' }` | 旧值（颜色名）自动映射到等级 |

**只读语义**：任何 schema 版本高于当前实现的快照一律不写、按空态渲染，避免旧插件覆盖新数据。
**清理语义**：`cleanup` 只撤注册与监听，不删任何持久化键。

---

## 8. 生命周期与回滚

```
apply()           校验服务 → 创建 store → 注册 slot / 设置页 / 快捷键开关
render            投影快照；所有 DOM 节点由插件持有
action            调用宿主服务；失败进提示条，不吞错误
cleanup           注销 slot、移除 window 监听、清空 rowElements 映射、撤样式
```

- **takeover 关闭**：`ctx.effect` 的 dispose 会注销 `sidebar.workspaces` 注册，官方列表立即回来；
  插件自己的 4 个持久化键保留，重新开启后恢复。
- **停用/卸载插件**：同上，官方列表完整；`resume-hint` 之类的标记不影响宿主。
- **滚动/监听**：`window` 上只有 ⌘K 一个监听，effect 返回清理函数；`document` 上的监听归
  `Modal` 组件所有，随组件卸载释放。

---

## 9. 0.3.0 → 0.6.0 演进

DSH 0.3.0 的原生侧边栏已经自带：会话搜索、置顶、归档（含三态筛选与「归档该工作区全部会话」）、
会话/工作区重命名、分叉、未读标记、分组视图。0.6.0 因此做了一次**减重**，原则是"原生有的不再
自绘，插件只保留原生没有的组织能力"。

**删除**

| 项 | 原因 |
| --- | --- |
| 顶部搜索框（输入框、开合状态、防抖、清除按钮） | 搜索统一到命令面板；宿主内容索引仍在用 |
| 「待回看」整组 | 本地存储零写入（实证），功能无人使用 |
| 「自动归档」7/30/90 天策略 | 同上，零使用 |
| 优先级视图（独占列表、等级分区、`P` 徽标） | 改为「过滤器 + 分组方式」，不再替换列表 |
| 主头部「需要处理」队列按钮 | 并入筛选胶囊条，避免两处重复 |

**保留并强化**

| 项 | 0.6.0 的形态 |
| --- | --- |
| 虚拟子目录 | 不变（工作区 → 目录 → 会话的树） |
| 优先级 P1–P4 | 行尾胶囊 + 行菜单设级 + 批量条批量设级 + 头部筛选胶囊 |
| 工作区投影归档 | 新增：整组隐藏、可恢复、不写宿主 |
| 命令面板 | 新增：⌘K，搜索 + 会话动作，命令/会话分区 |
| 筛选胶囊条 | 新增：筛选是"模式"，模式必须始终可见 |
| 分组方式 | 新增：按工作区 / 按优先级，两个视图共用同一棵树 |

---

## 10. 测试策略与验证缺口

四层，全部在 `npm test` 内：

| 文件 | 类型 | 覆盖 |
| --- | --- | --- |
| `test/core.test.js` | 纯单测 | 派生规则：状态点、排序、分页、等级、文件夹校验、归档工作区过滤 |
| `test/contract.test.js` | 渲染契约 | 用假 React 渲染真实 bundle：注册、行、分区、拖拽手势、对话框、面板 |
| `test/plugin.test.js` | 源码断言 | bundle 形状、命名空间键集合、样式存在性、无残留旧符号 |
| `test/alignment.test.js` | 宿主对齐 | 按 `DSH_SOURCE` 核对契约位置；无源码时跳过 |

当前基线：**202 通过 / 0 失败**，`npm run verify` 另外跑 `build + node --check + lint(0 警告) +
契约脚本（5 项）`。

**验证缺口（必须如实记录）**：

- 源码级对齐已在 `dsh-v0.3.0-rc.2` 的干净 worktree（`~/deepseek-harness-0.3.0-rc.2`）上跑通：
  `DSH_SOURCE=~/deepseek-harness-0.3.0-rc.2 npm run verify:align` = 15 pass / 0 fail。
- UI 行为未做浏览器级自动化（DSH Web GUI 需要配对，playwright 直连返回 401）；面板与胶囊条
  通过源码断言 + 假 React 渲染覆盖，实际观感需人工确认。

---

## 11. 已知限制

1. **接管即重画**：排他占用的代价是官方每个功能都得自己提供入口；换来的是一条统一的树。
2. **优先级是插件状态**：换机器/换 profile 不跟随；宿主没有标签能力，无法交给宿主。
3. **工作区归档是投影**：数据仍在磁盘，不是隐私边界；停用插件后工作区会回来。
4. **子目录只一级、每工作区上限 20**：更深的层级没有实现，也没有计划。
5. **面板搜索的内容索引可能不可用**：宿主 `openAt: 'never'` 时只有本地标题匹配，面板会静默降级。
6. **不提供删除工作区**：宿主有 `deleteWorkspace`，但删除工作区是不可逆的破坏性操作，接管层
   不暴露它——它只从宿主删除，连同该工作区的会话归属一起消失，没有撤销路径。真要删就走逃生门：
   点左下角「暂停接管，回到官方会话区」，在官方列表里删完，再点 ▶ 接管回来。反过来，重命名
   必须自留：官方列表被取代后它没有别的入口，而 `title` 与 `path` 分离、会话靠 `workspaceId`
   关联，改名只动显示名，没有副作用。

---

## 12. 符号索引

| 想知道 | 看哪里 |
| --- | --- |
| 树怎么来的 | `core.js` `computeGroups` |
| 过滤与分组 | `body.js` `filteredTree` / `displayTree` |
| 排序与分页 | `core.js` `orderMembers` / `pageRows` / `requiredPageLimit` |
| 置顶重排 | `core.js` `pinRepinPlan`，`body.js` `movePinned` |
| 工作区归档 | `core.js` `readArchivedWorkspaces` / `setWorkspaceArchived` / `archivedWorkspaceMembers` |
| 目录数据 | `core.js` `readFolderState` / `createFolder` / `assignSession` |
| 面板 | `body.js` `CommandPalette` + `paletteItems` |
| 胶囊条 | `body.js` `dsm-filters` 段 |
| 注册与注入面 | `body.js` 文件末尾 `apply()` / `inject` |
