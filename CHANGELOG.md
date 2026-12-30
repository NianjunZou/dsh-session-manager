# Changelog

## [Unreleased]

## 0.8.2 - 2026-12-30

### Fixed
- **插件设置页摘要视图与局部错误边界**：[src/client/body.js](src/client/body.js) 与 [src/client/copy.js](src/client/copy.js) 为 `SessionManagerConfigPage` 增加 `view === 'summary'` 轻量摘要分支及基于 `FailureNotice`（含 `Button` 回退）的 `ConfigErrorBoundary`，重编 [client/client.js](client/client.js) 并补充契约单测，防止配置页异常触发宿主 `SlotErrorBoundary` 摘槽。

## 0.8.1 - 2026-12-30

### 变更与兼容核验

- **DSH 0.4 UI 原语深度复用**：[src/client/body.js](src/client/body.js) 与 [src/client/styles.js](src/client/styles.js) 全面迁移至 `@deepseek-ai/dsh-client-ui-primitives`（`Button`、`Input`、`Menu`、`MenuSurface`、`Modal`、`Pill`、`SegmentedControl`、`SettingsForm`、`StateDot`、`Switch`、`Tag`、`Toast` 等）与 `--dsw-*` 语义化令牌，重新构建 [client/client.js](client/client.js)，并同步更新 [docs/CONTRACTS.md](docs/CONTRACTS.md) 与无障碍/契约/宿主对齐测试。
- **渲染稳定性、Bundle 减重与仓内卫生治理**：`statusCache` 增设值相等引用复用以守卫 `React.memo(SessionRow)`，补齐 `writeClipboard` 原语回退与 `priority`/`takeover`/`archived-workspaces` 跨窗口 `storage` 同步；[scripts/build-client.mjs](scripts/build-client.mjs) 增加构建期注释与空行剥离；清理遗留 `.tgz` 与 `.dsh/task-contract.md` 追踪文件并将 `engines.node` 对齐至 `>=22.19`。
- **DSH 0.4.1 兼容性核验**：在 `engines.dsh: ">=0.3.0-rc.1 <0.5.0-0"` 范围下核验对齐 DSH `0.4.0-rc.1`、`0.4.0-rc.2` 与 `0.4.1-alpha.1`（全部原语导出与 Host/Client 服务契约保持兼容，无需收窄历史兼容下界）。

## 0.8.0 - 2026-12-29

### 路线 A 架构重构与 DSH 0.4 原生能力复用

- **清爽单行顶栏与条件筛选条**：移除常驻占据纵向空间的 `.dsm-filters` 第二排胶囊条，恢复紧凑单行顶栏；优先级筛选（P1–P4）收入视图菜单（`filterLevel:*`），仅在启用优先级筛选时按需显示 `.dsm-active-filters` 快捷清除条。
- **「需要处理」回归扁平直达队列**：顶栏「需要处理 N」按钮（存在待处理或未读会话时按需出现，含等待交互预警态）改为打开扁平、无折叠阻挡的直达队列（等待批准/确认/回答优先、已完成未读次之，按最近活跃排序）；点击任一条直接打开目标会话、自动退出队列并展开定位其所属工作区与子目录。
- **完整 UI 状态持久化与防覆盖修正**：新增版本化存储键 `dsh-plugin:dsh-session-manager:ui-state`（`v: 1`），通过 `dsh-client-store` 持久化 `pinnedCollapsed`、`projectsCollapsed`、`collapsed`（含未分组 `''` 键）、`folderCollapsed`、`pages`、`orderBy`、`archivedFilter`、`groupBy` 与 `priorityFilter`，支持跨窗口 `storage` 同步、高版本只读降级、已删除工作区/子目录自动剪枝，并修复初次挂载时自动定位逻辑覆盖已折叠工作区及遗留 `setLevelCollapsed` 的问题。
- **原生通知与交互复用**：
  - 修复 `clearNotice` 调用 `noticeSource.set(null)` 时把 `null` 字符串化为 `"null"` 导致提示条无法关闭的问题；移除自研底部 `.dsm-notice`，统一改用原生 `@deepseek-ai/dsh-client-ui-primitives` `Toast`。
  - 接入 DSH `0.4.0` 原生 `useSectionScroller`（绑定 `.dsm-body` 实现侧栏滚顶平滑联动）与 `useContextMenu`（在会话行与工作区行挂接原生右键 / `Shift+F10` 菜单）。
- **模块拆分与文档/契约更新**：将双语字典与样式表从 [src/client/body.js](src/client/body.js) 拆分为 [src/client/copy.js](src/client/copy.js) 与 [src/client/styles.js](src/client/styles.js)，经 [scripts/build-client.mjs](scripts/build-client.mjs) 内联产出单文件 [client/client.js](client/client.js)；「已归档工作区」视图同步增加 `.dsm-queue-head` 返回条，不再与项目树叠放。
- **空态布局与视觉细节打磨**：空筛选提示与一键清除移入项目会话区块内；会话行尾操作按钮默认不占位、时间戳贴右对齐并增强当前行与禁用重置按钮对比度；精简侧栏底部接管切换文案避免窄栏截断。

## 0.7.1 - 2026-12-28

### 适配 DSH 0.4.0-rc.1

- **会话内容搜索迁移到流式接口**：DSH `0.4.0-alpha.2` 起移除 `ctx.sessions.search(query, signal)`，
  改为流式 `ctx.sessions.searchStream({ query, archived: 'include' }, signal)`。
  [body.js](src/client/body.js) 现消费 `matches` / `done` 帧并按 `sessionId` 去重、读取
  `hasMore` 与透传 `.code` / `.rpcError.code` 错误码，同时保留 `ctx.sessions.search` 作为 `0.3.x` 回退。
- **命令面板搜索取消收敛**：`CommandPalette` 为每次内容搜索创建受生命周期管理的
  `AbortController`，关闭面板、清空查询或新查询触发时立即中止前序搜索流。
- **对齐与契约测试更新**：`test/alignment.test.js` 默认基线更新为 `0.4.0-rc.1` 并校验
  `sessions.searchStream`；`test/contract.test.js` 补充 `searchStream` 聚合、去重、报错与回退用例；
  `test/plugin.test.js` 同步静态契约检查。

## 0.7.0 - 2026-12-25

### 适配 DSH 0.4.0-alpha.1

- **宿主兼容范围**：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 范围放宽到
  `>=0.3.0-rc.1 <0.5.0-0`，当前安装的 `@deepseek-ai/dsh@0.4.0-alpha.1` 不再以
  `incompatible-version` 拒绝加载；`0.3.0-rc.2` 基线仍通过对齐核验。
- **客户端模块到达边**：DSH 0.4.0 的 web shell 不再把 `@deepseek-ai/dsh-client-ui-primitives`
  当种子模块；`dsh.client.inject` 显式声明它，避免插件 factory 求值前该模块尚未注册。
- **桌面路径打开迁移**：移除已不存在的 `remote.session.canOpenWorkspacePath` /
  `openWorkspacePath` 调用，改用 `remote.desktopFiles.canOpen()` /
  `open({ path, action: 'reveal' })`；注入键改为 Cordis 关联服务写法 `remote:desktopFiles`。
  「在 Finder 中打开 / 在文件管理器中显示」重新由宿主的桌面能力探测决定显隐。
- **对齐核验**：`test/alignment.test.js` 默认基线改为 `0.4.0-alpha.1`，可用 `DSH_RELEASE`
  指定其它版本，并新增 `desktopFiles` Remote 的契约断言；`npm run verify:align` 默认指向
  `~/deepseek-harness-0.4.0-alpha.1` 源码快照。2026-12-25：0.4.0-alpha.1 与 0.3.0-rc.2
  的对齐 lane 各 16/16 通过；`npm test` 218 tests / 202 pass / 16 skipped。

## 0.6.2 - 2026-12-15

### 变更

- **行菜单重排**：把「复制 Session ID」从「更多操作」子菜单上提到一级菜单（位于「归档 / 取消归档」之后），
  常用操作一步直达。「更多操作」只保留上移 / 下移、复制工作目录、复制工作区路径与
  「在 Finder 中打开 / 在文件管理器中显示」。
- 「更多操作」内部分隔线改为仅在存在路径复制或显示项时出现，避免出现末尾悬挂分隔线。
- 菜单项 id 与分发不变（`copyId` 仍在原位置处理），契约测试同步；其余菜单（移到子目录、优先级标记）不变。

## 0.6.1 - 2026-12-15

### 修复（0.6.0 设计评审 P1）

- **恢复视图**：移除 `workspaceArchiveOpen` 分支残留的未定义 `setPriorityView(false)`，
  「已归档工作区」恢复入口不再抛 `ReferenceError`。
- **批量归档确认**：移除确认回调里残留的未定义 `setSelected(new Set())`；确认后正确调用
  `archiveMany`，批量归档恢复可用。
- **命令面板可见性一致**：本地会话列表与宿主 `sessions.search` 命中都经过同一个
  `visibleSessionIds`（归档会话、归档工作区成员与当前筛选隐藏的行不再出现在面板）。
- **优先级分组保留行能力**：按优先级分组时每行按自身 `workspaceOf` 取工作区与成员顺序，
  拖拽排序、Alt+↑/↓、行菜单移动、多选批量与目录操作重新到达宿主调用。
- **「需要处理」计数同源**：`needsAttention` / `attention` 从 `priorityFilteredTree` 的可见集合
  派生；徽标数字与过滤后可渲染行数一致，归档会话/归档工作区不进入计数。
- **工作区归档确认**：归档前弹出确认，写明工作区与会话数，并提示其中运行中 / 等待输入 /
  未读的会话数量；确认后才隐藏，当前会话所在工作区仍禁用。
- **验证**：新增 4 条行为契约测试（归档确认→隐藏→恢复视图、命令面板可见性、优先级分组移动、
  需要处理计数一致）。`npm run verify` 217 tests / 202 pass / 0 fail / 15 skipped；
  `npm run verify:align` 在 `~/deepseek-harness-0.3.0-rc.2` 上 15/15 通过。

### 清理

- 删除已不在生产路径的 `buildSearchNodes` 及其本地搜索辅助函数与对应测试；
  删除 `locateSession` 的旧 `priorityView` 分支与注入面未使用的 `searchResultLimit`。
- 文档同步：新增 `docs/DESIGN-1.0-session-manager.md`、`docs/REVIEW-0.6.0-design.md`；
  更新 `docs/DESIGN-0.6.0.md`、README/README_EN 与测试基线；`verify:align` 默认宿主
  checkout 指向 `$HOME/deepseek-harness-0.3.0-rc.2`。

## 0.6.0 - 2026-12-15

### 新功能

- **命令面板（⌘K / Ctrl+K）**：一个入口收起重复控件——搜会话（本地标题 + 宿主内容索引，
  命中带片段、去重后并到同一列表）、新建会话、置顶 / 取消置顶、归档当前会话、复制会话 ID，
  以及切换「只看归档 / 优先级视图 / 需要处理 / 已归档工作区」。面板只执行宿主动作与
  视图切换，不新增存储键（命名空间键集合由测试锁住），关闭即移除键盘监听与未完成的搜索请求。
- **工作区归档（插件级投影）**：工作区「⋯」菜单新增归档项。归档后该分组连同其会话一起从
  列表、搜索、优先级视图与「需要处理」中消失；当前会话所在的工作区的该项为禁用态，避免把
  正在读的行藏掉。视图菜单新增「已归档工作区」入口，可逐条**取消归档**；恢复后再次点击归档
  即重新隐藏，形成「归档 → 恢复 → 再归档」闭环。
- **状态归属**：写入插件命名空间 `dsh-plugin:dsh-session-manager:archived-workspaces`，存宿主
  `workspaceId`、带 schema 版本、未知版本只读。工作区记录、成员关系、会话归档标记与顺序
  **一律不写**——宿主没有工作区级归档能力，`@deepseek-ai/dsh-workspace` 只暴露
  `archiveSession` / `unarchiveSession`。
- **失败与空态**：宿主已删除的工作区仍会出现在归档列表里（标记为孤立项），可直接移除，
  不需要手改存储；读不到存储时为空集，界面照常渲染。

### 变更

- **兼容范围改为两段式**：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 由 `>=0.3.0-rc.1` 收紧为
  `>=0.3.0-rc.1 <0.4.0-0`，上限排除 0.4 的预发布；对齐基线标为 `dsh-v0.3.0-rc.2`，对齐 lane 现在
  在 rc.2 源码上 15/15 通过（此前只能自跳过）。
- **工作区行只留两个座位**：行尾只剩「⋯」菜单与「新建会话」，新建文件夹、多选、工作区归档
  都进菜单。此前一个座位即便按钮在静止态不可见，也要占掉 28px 名字宽度——五个座位 ≈140px，
  在约 230px 的侧栏里把工作区名字压成了省略号。
- **视图菜单精简**：归档三态（隐藏 / 显示 / 只看）从菜单移进命令面板，菜单只保留排序、
  工作区归档与「切回官方会话区」。同一件事只剩一个入口来源。
- **行菜单瘦身**：排序（上移 / 下移）与复制（Session ID / 工作目录 / 工作区路径 / 在 Finder 中
  显示）收进「更多操作」子菜单，菜单首屏只留每行真正要做的决定；菜单项 id 未变，键盘与既有
  测试路径不受影响。
- **搜索框移除，搜索统一到面板**：顶部的输入框、打开/关闭状态、防抖与清除按钮一并删除，
  搜索只剩一个入口——`⌘K` 面板（本地标题命中 + 宿主内容索引，命中带片段并去重）。
  删除的是一套重复 UI 与生命周期，不是搜索能力。
- **「需要处理」改为过滤器**：不再替换整个列表，而是在同一棵树上过滤行（工作区与目录结构保留，
  空分组自动收起）；面板与头部按钮都只切换这个开关。
- **移除「待回看」整组**：本地存储里该键从未被写入过（零使用），行菜单标记、行内标记、头部计数
  按钮、过滤器与 `review-later` 存储键一并删除；数据键消失即不再写。
- **移除「自动归档」整组**：7 / 30 / 90 天策略同样零使用，视图菜单档位、扫描定时器、
  `auto-archive` 存储键与「将归档 N 个」的预估一并删除。归档仍可由多选 + 确认弹窗手动完成。
- **优先级改为「过滤器 + 分组方式」**：不再替换整个列表。命令面板里 P1/P2/P3/P4 各是一条开关
  （可同时开，取交集）；视图菜单新增「分组方式：按工作区 / 按优先级」，按优先级分组时同一棵树
  重排成 P1→P4 + 未标记分区，级别过滤与「需要处理」过滤照旧叠加。头部 `P` 徽标与
  `dsm-levels` 独占视图删除；批量设级从该视图移进工作区多选条（选中行后 P1–P4 / 清除），
  批量归档也一并回到多选条。
- **批量归档前确认**：多选归档不再一键执行，先弹出确认并写明将归档多少个会话；确认后才调用
  宿主的批量归档。
- **修复可选缺陷**：`if (!wide)` 提前返回之后原本还有 `useRef` / `useEffect`，侧栏在宽窄之间
  切换时 hooks 数量会变（React 会抛 "Rendered fewer hooks than expected"）。滚动恢复的 ref 与
  effect 现在位于提前返回之前，窄侧栏渲染不再改变 hook 数量。

- **命令面板视觉修整**：列表项改为 `flex:none` 定高，长列表不再把文字压到一起；命令与会话之间
  有分区标题；选中项用底色 + 左侧强调条标出；命令精简为搜索、新建、需要处理与当前会话动作，
  视图类开关回归视图菜单。
- **优先级筛选回到视图菜单**：4 个等级是同一菜单里的勾选项，点选不关闭菜单，可连续选 P1+P3；
  「分组方式」仍在菜单里（按工作区 / 按优先级）。

- **头部筛选条（chips）**：标题下常驻一行筛选胶囊——「需要处理（计数）」与 P1–P4，
  选中实心、可叠加，右侧清除按钮一次复位。筛选是「模式」，所以状态始终可见，不再只能
  打开视图菜单才知道当前在筛什么；窄侧栏不渲染这一行。

- **筛选入口去重**：等级筛选只留在头部胶囊条，视图菜单与命令面板里重复的 4 条等级命令删除；
  「需要处理」也只在胶囊条上切换，面板回归纯搜索 + 会话动作。

### 边界

- 这是**投影隐藏，不是隐私边界**：会话日志、prompt 与文件路径仍在 profile 目录内，直接读文件
  的人依然看得到。需要真正的隔离请用独立 profile 或系统账号。
- 禁用插件后 slot 注册随生命周期消失，官方会话区会把工作区照常显示回来（符合插件契约的回滚要求）。
- **宿主绑定抬到 0.3.0**：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 范围改为 `>=0.3.0`，
  0.2.x 宿主不再加载本插件。0.3.0 的原生侧边栏已自带会话搜索、置顶、归档（含三态筛选与
  「归档该工作区全部会话」）、会话/工作区重命名、分叉、未读标记与分组视图，后续重构将按需
  复用这些能力而不是重复实现。

## 0.5.2 - 2026-11-30

0.2.3-alpha.3 维护线的补丁版本：把 0.4.3（0.2.2-rc.5 线）的三处修复移植过来。0.5.1 里这三处仍然
存在，装在 0.2.3-alpha.3 上的宿主升级到 0.5.2 才能拿到同样的修复。

### 修复

- **新增工作区不再「点了没反应」**：宿主的 `workspaces.create({ path })` 成功后，只要目录里还没有
  会话，`computeGroups` 原来会整组丢弃，插件视图里既没有标题也没有新建入口，只能临时切回官方会话区
  给目录建一个会话才会出现。现在「一个会话都没有」的工作区照常成组：标题 + 行内 `+` 都在，展开后
  还有一行「暂无会话，点右侧 + 新建」占位提示。因为归档 / 置顶 / 其它过滤而暂时没有可见行的工作区
  维持原行为（那时显示空标题会假称「这个工作区没有会话」）。
- **侧栏底部切换按钮的图标引用**：0.4.2 漏了 `IconPauseOutlineRegular` / `IconPlayOutlineRegular`
  两个 import，footer 槽每次启动都报 `ReferenceError`、按钮不挂载。0.5 线在 `2dca062` 已带上该修复，
  本次移植一并确认。

### 新增

- **工作区重命名**：工作区标题行新增 `⋯` 菜单（悬停显示、静止时保持可读），里面有「重命名工作区」
  和「新建会话」。走宿主 `workspaces.rename(workspaceId, title)`：标题所有权、重名拒绝都在宿主侧，
  对话框等待结果，空名 / 重名（`workspace/name-conflict`）会给出明确提示而不是静默关闭；成功后
  由宿主推送刷新列表。
- **切回官方会话区后找得回来**：宽侧栏时底部按钮显示文字（「暂停接管，回到官方会话区」/「启用会话管理器」），
  窄的 56px 侧栏仍只显示图标并用 tooltip 说明。第一次点「回到官方会话区」时会用宿主的 Toast 提示
  「点左下角的 ▶ 可重新启用」，提示只在每个 profile 出现一次。另外「插件」页的插件配置区增加了
  「接管左侧会话区」开关，即使 `sidebar.footer.action` 注册失败也还有一条可回退的路。

### 说明

- 与 0.4.3 的差异只在绑定版本、文档与 CHANGELOG：`src/client/{core,body}.js` 与 0.4.3 完全一致，
  `client/client.js` 由同一份源码构建；0.2.2-rc.5 及以下的宿主仍应留在 0.4.3。
## 0.5.1 - 2026-11-29

### 版本与兼容

- **绑定 DSH `0.2.3-alpha.3`**：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 范围改为
  `>=0.2.3-alpha.3 <0.3.0-0`，低于该版本的宿主不再加载本插件。
- **对齐 lane 跟随 0.2.3-alpha.3 的 Client 包重构**：`ui-slots`、`ui-primitives`、`ui-dockkit`、
  `client-store` 的导出与样式迁到 `src/client/`，lane 读取路径同步（`ui-slots/src/client/index.ts`、
  `ui-primitives/src/client/{index.ts,StateDot.tsx,StateDot.module.css,Menu.tsx,icons/index.tsx}`、
  `client-store/src/client/index.ts`）。这些包的 `/client` 导出值未变，插件运行时代码不需要改。

## 0.5.0 - 2026-11-26

### 版本与兼容（破坏性：更低的宿主不再加载）

- **绑定 DSH `0.2.3-alpha.2`**：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 范围固定为
  `>=0.2.3-alpha.2 <0.3.0`，并新增 `@deepseek-ai/dsh-client-ui-session-status` peer。低于该版本的宿主
  （含桌面版 0.2.2-rc.5）会拒绝加载本插件，避免旧 DSH 升级插件后被新客户端契约影响。
- **对齐 lane 迁移**：`test/alignment.test.js` 的 `RELEASE` 改为 `0.2.3-alpha.2`；`useSessionStatus` /
  `SessionStatus` 迁到 `packages/client/ui-session-status`，任务面板来源由 `JobListAction.tsx` 改为
  `JobsSection.tsx`；新增「原生行子座位仍存在且 kind 未变」断言。

### 复用审计（无行为变更）

- 会话状态表、内容索引搜索、置顶/归档/分叉/重命名、`StateDot`/`Menu`/`Modal`、主题 token 与
  `dsh-client-store` 均已是原生能力，本版把这条边界写进 README 的「与官方会话区的关系」。
- 行内子槽（`leading` / `trailing` / `hover` / `row.action`）**不可复用**：`ui-slots` 拒绝同名子槽的
  二次声明（`already declared`），且 `renderSlot` 越界抛 `SlotOwnershipError`。曾尝试由本插件声明并
  转发，验证后回退，结论与证据已记录。

## 0.4.2 - 2026-11-25

### 修复

- **分叉会话不再被当成子智能体汇总**：fork 会话与源会话之间只有种子血缘，它本身是独立会话。
  此前左栏把 fork 行也算作源会话的委派子会话，fork 跑 turn 时源会话行一起转圈，标题栏的
  「N 个子智能体」也把 fork 列进去。现在只为 `origin === 'subagent'` 的委派子会话建立父子边：
  fork 运行时源会话保持自己的 idle / 等待 / 未读状态，fork 行照常显示自己的 ongoing；
  真正的子智能体汇总（状态点、后台任务归属、子智能体下拉）不变。旧版本宿主留下的、
  header 里带 `parentSession` 的 fork 会话同样受这个修复保护。

## 0.4.1 - 2026-11-25

### 新增

- **插件配置**：为插件的 Host Config 增加「层级缩进」「行间距」「每区块默认行数」
  （5 / 8 / 12，默认 5）三个 volatile 字段。层级缩进扩到五档（极紧凑 / 紧凑 / 标准 / 宽松 /
  超宽松，会话行起点 16 / 24 / 32 / 40 / 48px），原来的「紧凑」仍是 24px，只新增两侧档位。
  行间距保持三档（0 / 2 / 4px），因为 0 已是最紧。打开「插件」页里的
  `@pianner/dsh-session-manager` 详情，在配置区即可编辑并保存。默认档位与之前的固定排版
  完全一致，首次使用没有任何视觉变化；保存后左侧列表立即重绘，不需要重启。每区块行数只决定
  「展开其余会话」的起点，有等待或未读会话时区块仍会自动抬升，不会把需要处理的会话藏起来。
  配置由宿主设置文档保存，不另建插件私有存储；会话内容、顺序、置顶、归档和所有操作都不受影响。
- **行菜单补两项**：复制工作区路径；宿主支持桌面目录打开时，再显示「在 Finder 中打开 /
  在文件管理器中显示」。目录打开走宿主会话 Remote 的 `openWorkspacePath({ action: 'reveal' })`，
  不支持的宿主不显示该项，也不做本地兜底命令。
- **缩进不再是硬编码值**：分区标题、工作区、子目录标题、子目录内会话行与「展开其余会话」
  各自读取一个带默认值的自定义属性（`--dsm-indent-*`），因此排版调整不需要改样式表，
  停用插件也不会留下额外规则。

## 0.4.0 - 2026-11-22

### 新增

- **自绘子智能体下拉，替换原生的**：标题栏的「N 个子智能体」入口（主会话）与子会话的标题切换器都由本插件
  重新实现（按原生槽位 id/优先级遮蔽 `subagent-catalog` 与 `conversation.session.header.lineage`）。
  每行在原生内容（状态、标签、`名字 · 模式 · 状态`、token、活跃时长、侧栏打开）之外多一行
  `模型 · 思考强度`（没记录强度时显示「默认强度」）；悬停该行出现「名称」「ID」复制按钮，复制不会打开子会话。
  展开下级、键盘上下/Home/End/Enter/左右、Esc 关闭、悬停打开与点击固定沿用原生交互；
  agent-team 任务板所在的 `conversation.session.header.actions.subagent.footer` 槽照常保留。
  注册被宿主拒绝时，原生下拉不受影响。
- **标题栏显示当前会话模型**：主会话与子会话的标题栏都多一个 `模型 · 思考强度` 标签，紧跟在预设标签（如「标准模式」）之后，
  不插在子智能体入口与后台任务之间。
- **标题栏显示所在工作区**：标题后多一个文件夹标签写着工作区名（子会话显示其主会话的工作区），
  悬停看完整路径。它和旁边的「标准模式」一样只是文字，不可点击、没有悬停高亮。
- **下拉布局**：每行回到两行字（标签；`名字 · 模型 · 思考强度`），模式与运行状态放进行的悬停提示；
  「名称」「ID」复制按钮在悬停时紧跟在子会话标题后面（标题单行，过长时省略，完整标题在悬停提示里），
  不遮挡右侧的 token 与时长，也不挤压模型名；
  列表与标题栏去掉所有模型都带的同一段路由后缀（从会话里出现过的模型名中自动识别，不写死任何厂商），悬停仍显示全名；
  标题栏窄于 460px 时，子智能体入口收成图标（运行时带圆点），模型与工作区标签只留图标/思考强度。
- **左侧会话行只计正在运行的子会话**：有子会话在跑时标题后显示运行数（不再显示「运行/总数」），
  点开只列出正在运行的那些；历史子会话看标题栏下拉。
- **打开的会话一定看得见**：从别处打开会话（系统通知、搜索、链接）时，左侧会展开藏住它的置顶区 / 项目区 /
  工作区分组 / 子目录（优先级视图下是对应级别），并把这一行滚到可见处；只在打开的会话变化时做一次，
  之后你再折叠也不会被反复展开。与会话通知插件配合时，点通知后列表能直接对上。
- **跨子目录拖到某一行 = 移到那个目录**：此前把会话拖到另一个子目录里的某一行上什么都不发生；
  现在该目录高亮，松手即把会话归到那个目录（目录内顺序仍按各自目录计）。跨工作区仍然拒绝。
- **置顶区重排失败不丢置顶**：宿主没有调整置顶顺序的接口，重排要先取消再重新置顶；现在每一步都等宿主确认，
  中途失败时把本次取消掉、还没重新置顶的会话按原顺序补回去。
- 数据全部只读宿主投影（`subagentCatalog`、`modelSelection`、`tokenUsage`、`subagentTiming`），
  不建插件私有副本。这些覆盖了 dsh-subagent-workspace-ui 被引入的用途（看子会话用的模型和思考强度）。

## 0.3.1 - 2026-11-21

### 修复

- **分组内会话的悬停补齐工作区**：此前只有搜索与「需要处理」两个列表把工作区传给行，
  项目会话说到底靠表头表达归属——标题被截断、置顶行移出分组、优先级视图跨工作区时，
  行上就没有任何地方能读到「这条属于哪个工作区」。现在每行都按宿主
  `workspaces.list.items[*].sessionIds` 解析归属，只喂给悬停提示（`hoverTitle`），
  行内视觉不变（组内仍不重复画工作区名）。

### 说明

- 不改宿主数据：归属仍只读 `workspaces.list`，插件不新建归属表，停用后官方列表照旧。

### 优化（内容搜索）

- **索引慢不再一直转圈**：内容搜索 6 秒仍未返回时，提示「内容索引仍在准备，先显示标题与工作区匹配」，
  本地匹配照常显示，请求继续跑，结果回来后自动补上。首次搜索时 SQLite 索引需要现建，这一步可能超过 30 秒。
- **「内容搜索未开启」不再锁死**：此前收到一次 `SESSION_QUERY_SEARCH_DISABLED` 后，本次打开期间就不再请求；
  现在 60 秒后重新探测，启用「会话搜索」插件后无需刷新即可恢复内容搜索。
- **保留宿主错误码**：`{ ok: false }` 拆包时把 `error.code` 带到抛出的错误上，「未开启」判定按错误码走，不再依赖报错文案。

## 0.3.0 - 2026-11-12

本版只做「归档」，不做删除：所有清出动作都是可恢复的归档。

### 新增

- **内容搜索不可用时静默降级**：DSH base 与 web-app 都以 `openAt: 'never'` 挂载 `session-query-sqlite`，
  内容检索每次都会以 `SESSION_QUERY_SEARCH_DISABLED` 拒绝。现在识别一次后不再重复请求，列表回落到
  标题 / 工作区匹配，并显示中性提示「内容搜索未开启」，不再把宿主错误原文贴在结果上方。
- **本地搜索增强**：多关键词按 **AND** 收窄（此前是整串子串匹配）、NFKC 归一（全角/大小写）、
  标题命中高亮、结果保留工作区归属与内容摘要。
- **「需要处理」入口**：头部队列按钮带计数，只列「等待输入」与「已完成未读」，按最近活跃排序。
- **归档闭环**：优先级视图勾选后可**批量归档**；视图菜单可设 **7 / 30 / 90 天未活动自动归档**
  （只归档、可恢复；跳过置顶、已归档、运行中、当前会话与子会话）。归档视图沿用工作区分组。
- **目录归置**：会话行可直接拖到目录标题上归置（拖动时目录高亮，拖到「未分类」即移出目录）；
  目录标题之间也可拖动排序（同一工作区内，落点画前/后插入线）。
- **一键回退官方会话区**：视图菜单「回到官方会话区」或侧栏底部按钮；回退时**注销**占位注册
  （只渲染 null 仍会遮蔽官方列表），官方会话区随即恢复；底部按钮再切回。
- **批量转移**：工作区表头（悬停）的圆圈勾选图标进入多选，勾选后可「移到子目录」（含「未分类」），
  或直接拖动任一所选行到目录标题整批归置；选中范围限定在同一个工作区（切换工作区即重置），
  写入是一次存储更新；多选拖动不画行间插入线（单行插入表达不了多选）。
- **重命名失败可读**：把 `resume failed … Unknown agent preset: X` 翻译成「该会话的 Agent 预设「X」已不在
  当前 profile 中，宿主无法恢复它」，并在下方保留宿主原文；这类会话在预设恢复前既不能恢复也不能改名。
- **重命名失败不再「无声」**：会话重命名被宿主拒绝时，弹窗内显示宿主原文并保持打开（此前只把失败吞掉，
  看起来像保存无效）；成功后主动刷新一次会话列表投影，且刷新不阻塞弹窗关闭。
- **多选可退出**：进入后该图标变成常驻的关闭按钮（不用再悬停），点它或批量条上的「完成」都能退出；
  此前只有批量条一个出口，条被滚动/遮挡时会像「关不掉」。
- **行悬停信息**：标题 + 工作区 + 目录，标题被截断时仍能辨认会话。
- **滚动位置记忆**：会话树 / 搜索 / 需要处理 / 优先级四个视图各自记住滚动位置。

### 变更

- 版本 `0.3.0`。

### 评审整改（同版本内）

按 `dsm-design-review-2026-11-13.md` 落地：

- **文案**：补 `bulk.count` 词典键；宿主动作通知改走 `ctx.locale.bind(NS)`，英文界面不再出中文；
  新增「字面 `t()` 键必须 zh/en 齐备」的契约测试。
- **层级**：工作区名改半粗（主标题），目录名降为常规 + 次级色，目录内会话行再深一级（48px），
  三级缩进不再同列、字重不再倒置。
- **流畅度（行级 memo）**：`SessionRow` 改用 `React.memo`，每行只收原始值/稳定引用（`dragging`、
  `dropHalf`、缓存过的 `status`/`folderOptions`、稳定回调）；拖拽标记、jobs/status tick 只重渲受影响的
  行。harness 实测：6 行列表里一次拖拽标记由「6 行全渲」降为 **1 行**。
- **流畅度（时钟）**：`now` 从 region state 下沉为共享分钟时钟 + 每行 `TimeCell` 自订阅，分钟跳只重渲时间列。
- **搜索**：结果行改两行（标题优先），loading 用独立文案，不再复用 placeholder。
- **批量**：多选入口常驻低透明度并标注「仅当前工作区」；优先级批量条分三组，归档移到组尾用次要样式。
- **自动归档**：档位预演「将归档 N 个」，成功后给出可恢复提示。
- **视觉细节**：提示条按语气分边框；「只看归档」整列不再整体变暗；三级计数统一 11px + 等宽数字；
  rail 与目录加号改为图标；footer 接管开关改用播放/暂停图标；空目录不再占两行；
  目录 attention 点在有等待会话时用琥珀；空态按 `phase` 区分加载与真空。
- **开发工具**：harness 词典优先复用 bundle 注册的 zh 词典。

### 代码整理（同版本内，行为不变）

- 删除不再使用的文案键（`folders.empty` / `folders.unfiledEmpty`）与空目录样式；
- `Section` 去掉未使用的 `drag` 参数，优先级分区去掉未使用的回调参数；
- 提示条只订阅一次通知源，语气从快照派生；
- 收拢会话状态派生：一处 `statusCache` + `statusOfId()`，区域里所有状态读取走同一缓存；
- 补齐 `renderRow` 的依赖表（`handleDragOverMulti` / `statusOfId`）；
- `body.js` 增加文件分段导航（文案 / 样式 / 视图组件 / Dialog / 区域 / 宿主半部）；
- 清理测试里未使用的局部变量，`npm run lint` 归零（0 problem）。

### 修复（同版本内）

- **拖入目录后同目录其它会话被清空**：归置时把「当前目录小节的行」当成工作区成员交给
  `pruneAssign`，导致同目录其它会话被判为「已不在工作区」而回到未分类。现在改用工作区完整
  成员表做对账。
- **拖入目录后整行变灰**：归置走的是独立分支，没有走 `onDragEnd`，`data-dragging` 的半透明
  一直留着。现在归置结束也走同一收尾路径。
- **拖到目录标题完全没反应**：指针捕获在宿主里可能失效，行收不到后续 `pointermove`/`pointerup`，
  目录落点因此从未被记录。现在手势期间在 document 上转发事件到起始行，并在松手时按坐标再
  命中一次目录；归置成功会在提示条显示「已移入「目录名」」。
- **footer 槽不可用不再拖垮整区**：回退开关的注册包在 try/catch 里，宿主没有该槽时只少一个按钮。

### 验证

- `npm test`：165 项全过（152 pass / 13 skip）；真实浏览器 harness 中「捕获失效」路径已验证。
- `npm run verify:contract`：PASS；`npm run lint`：0 error。
- 与本地 DSH 源码 checkout 的 alignment lane 仍有**既有漂移**（`ui-primitives` 的 `Menu` 把
  `submenu` 类型从 `MenuEntry[]` 收窄为 `MenuItem[]`），与本次改动无关，未伪造通过。

## 0.2.0 - 2026-11-08

### 变更记录

- **基础与虚拟子目录里程碑**：确立单占位 `sidebar.workspaces` 可逆接管模型、`StateDot` 单点语义（不以近似代理误报失败态）与工作区一级虚拟子目录（`dsh-plugin:dsh-session-manager:folders`，每工作区上限 20），并完成首轮 0.1.7 / 0.2.0 验收与双语详情页词典接入。

### 新增

- **虚拟子目录（P0）**：每个工作区最多 20 个一级虚拟子目录；会话行菜单「移到子目录」归置，
  项目分组内「全部 / 各子目录 / 未分类」切换，全部视图按子目录分小节；目录可重命名、上移/下移、
  删除（会话退回未分类）。数据写入命名空间键 `dsh-plugin:dsh-session-manager:folders`（schema v1），
  不写磁盘、不改宿主顺序；未知版本只读；多窗口通过 `storage` 事件收敛。无子目录时列表结构与
  0.1.7 一致。
- **目录内排序作用域**：会话拖动/`Alt+↑↓` 的 anchor 仍写宿主 `insertSessionBefore`，但只在
  「工作区 + 目录」作用域内生效；跨目录拖动被拒绝，不再画出无效插入线。

### 修复

- **目录区改为树（按实机反馈）**：去掉「全部 / 目录 / 未分类」chip 行，改为 工作区 → 可折叠目录 → 会话；
  目录名只出现一次，标题是 28px、14px/20px 的 caption（chevron + 名称 + 一个计数 + attention 点），未分类仅在有会话时显示。
- **首个目录的入口从会话菜单移到工作区表头**：表头常驻 folder-plus（`IconFolderCloseRegular` + CSS 小加号），
  只建目录、不归置会话；会话行菜单仍可「新建并归置」。

### 变更

- **契约修订**：`PLUGIN-CONTRACT.md` 区分「临时 UI 状态」与「耐久插件用户数据」；子目录与
  优先级标签属于后者，命名空间键、版本化、停用保留、手动清理；cleanup 不删耐久数据。
- **版本/兼容**：`0.2.0`；peer 范围改为 `>=0.2.0-alpha.0 <0.3.0-0`（按 DSH 运行时
  `includePrerelease: true` 语义覆盖 0.2.1-alpha.5 / 0.2.2-rc.1，排除 0.3.0-alpha.*）。
- 文档、locale 元数据、README/USAGE/ACCEPTANCE 同步到 0.2.0。

### 验证

- `DSH_SOURCE=<dsh-checkout> node --test`：152 tests / 152 pass（含 13 条 alignment）。
- P1/P2（拖动入目录、目录拖拽排序）已移出 0.2.0；未在真实应用窗口逐项点击。

## 0.2.0 之前的未发布记录

### 新增

- **插件展示名双语化。** 宿主插件页/插件清单的标题与描述来自包内导出的
  `locale/<lang>.json`（`meta.title` / `meta.description`），读取时不执行插件代码
  （`deepseek-harness@dsh-v0.2.1-alpha.5` 的 `boot/app-boot/src/package-meta.ts`：
  `<pkg>/locale/en.json` 为基准词典，同名目录下每个 `<lang>.json` 提供一种语言，
  `package.json#name`/`description` 只作缺省回退）。新增 `locale/en.json`（Session Manager）
  与 `locale/zh.json`（会话管理器）；中文界面下插件名显示汉字，英文界面显示英文名。
  `exports` 增加 `./locale/*`，`files` 增加 `locale`，单测钉住「中文标题必须含汉字、
  英文标题 ASCII、两词典 key 集一致」。

### 优化

- **空闲行不再画灰点；运行中的转圈改成强调色。** 宿主 `StateDot` 的 ongoing 用
  `label-tertiary`（灰）画环、idle 也是中性灰点，在 32px 行高里两态几乎同形同色。
  现在：空闲行**不画任何字形**（16×20 状态格保留，标题左边缘不动，屏幕阅读器/悬停标题
  仍念"空闲"）；运行中只在宿主 spinner 上叠一层本区域已用的强调色
  （`.dsm-dot-slot [data-state='ongoing']` → `state-business-primary`，描边走
  `currentColor`，reduced-motion 静止弧同为蓝色）；并把它做得更醒目：盒子 14→16px、
  描边 2→2.5px、轨道不透明度 .25→.4、加 2px 同色光晕、周期 1.5s→1.15s（宿主两个动画共用
  同一时长，仍同步）；未读仍是绿色 done 点、等待处理仍是琥珀 warning 点。新增断言防止退回
  "每行一个灰点"或"两态同色"。
- **声明面收窄：`dsh.client.inject` 11 → 0。** 该字段是「包到达边」，只用于让已组成的包行先到达，
  **不参与 apply 时序、也不提供模块**（`deepseek-harness@dsh-v0.2.1-alpha.5`：
  `client/modules/src/client/system.ts` 的 arrival 逻辑、`ui-workspace/src/client/index.ts` 的
  "never apply sequencing" 注释）。本插件 bundle 只 `require` 3 个**平台种子**
  （`react` / `@deepseek-ai/dsh-client-store` / `@deepseek-ai/dsh-client-ui-primitives`），种子由
  shell 直接提供，不需要任何到达边；此前声明的 11 个包里，`@deepseek-ai/dsh-client-ui-primitives`
  是种子（no-op 边），其余 10 个并未被 require——多声明只会把「该包到达失败」连到本插件。
- **移除未使用的 `uiSession` 必需服务声明。** 代码里从未调用 `ctx.uiSession`（会话状态经 slot
  标准 props 的 `useSessionStatus` 提供），保留它只会让精简构建白等或在服务缺失时拒绝加载。
- **测试改为理由断言**：`dsh.client.inject` == 「bundle 真实 require 的非种子模块集合」；另新增
  「每个声明的 cordis 服务都必须被 `ctx.<service>` 使用」断言，防止再次漂移回堆声明。

`npm test` 125 项通过（含 `DSH_SOURCE=<checkout>` 的 alignment lane）；`npm run verify` 通过；
`dsh-plugin-dev` 的 preflight 声明面检查由 12 条 WARN 变为「干净：服务 5 项、包边 0 项、真实 require 3 项」。

## 0.1.7 - 2026-10-20

### 破坏性变更

- **接管方式改为官方 slot 占位**。0.1.x 用 DOM 投影（隐藏原生行 + `MutationObserver` + 自绘 DOM）
  实现接管；0.1.7 改为在 `sidebar.workspaces` 上以 `priority: -2` 注册一个 React 占位者
  （官方以默认 0 注册，slot 渲染最低的存活 rank）。`client/client.js` 因此从手写 DOM 代码变为由
  `src/client/{core,body}.js` 构建出的单文件模块（提交进仓库，`npm run build` 可复现）。
- **启用期间官方会话区不再渲染**，其 5 个子槽（`session.menu.item`、`session.row.action`、
  `session.row.leading`、`session.row.hover`、`workspaces.directoryFlow`）由官方注册项声明且无法被
  遮蔽者重新声明，因此官方与第三方注册到这些槽的贡献在启用期间不会出现。停用即恢复。
  已知影响：官方 `ui-schedule` 的定时任务标记/列表、第三方插件注册的会话菜单项。
- 相对时间改用宿主共享的 bucket 集合（`now|minutes|hours|days|months|years`），不再有「周」档：
  同一会话在所有 DSH 界面里读法一致。

### 新增

- **优先级视图入口改成 P 徽标；勾选框固定在最前面。** 之前用官方
  `IconChecklistOutlineRegular`（勾选清单）容易被读成"待办清单"而不是这插件的优先级；
  现在是一个带细边框的圆角 **P** 徽标（10px 粗体、16×16，视图打开时变成强调色实心 + 反白），
  徽标本身是装饰（`aria-hidden`），可访问名由按钮的 `aria-label` 给出。行内的勾选框移到
  状态点之前，成为每行的第一个子元素——选择列位置固定，不会随标题长度漂移。

- **优先级视图 + 批量改优先级。** 头部新增「优先级视图」开关（`IconChecklistOutlineRegular`，
  `aria-pressed` 表达状态）：列表按等级重排成 `P1…P4` 分区（空等级不占位），最后是「未标记」分区
  （默认折叠，需要给未标记的会话打标时再展开）。视图打开时列表上方出现批量条：**已选 N 个**、
  P1–P4、「清除标记」、「选中已标记」、「清空选择」、「完成」；每行的勾选框走原生
  `input[type=checkbox]`（点标题仍然是打开会话）。批量写入在 face 上合成**一次** store 写入
  （`setPriorities`），选中很多行也只重绘一次；退出视图恢复置顶/项目结构并清空选择。
  这一条正是为了解决"会话做完了、取消置顶时忘了清优先级，之后一个个改很麻烦"。

- **动态调整会话顺序**：拖动、`Alt+↑/↓`、行菜单「上移 / 下移」三条路径统一调用宿主
  `workspaces.insertSessionBefore(workspaceId, sessionId, beforeSessionId)`，写入宿主耐久顺序。
  未分组会话（无宿主账户）不参与排序，跨工作区拖动会被拒绝。
- **置顶区拖动重排**。宿主 pin 集合是前插语义且没有 move API，插件按 `pinRepinPlan` 只重写
  「与目标顺序不一致的最小后缀」（unpin 后按目标顺序逆序 pin），拖动过程中置顶区直接显示目标顺序，
  避免暴露宿主逐个写入的中间态；计划里出现归档会话时整体中止并提示。
- **工作区拖动重排**：走 `workspaces.insertBefore(workspaceId, beforeWorkspaceId)`。
- **分层状态小圆点**：主点复用官方 `StateDot` 五态；限定标记覆盖子会话执行中、后台任务执行中、
  已完成未读；后缀数量用 `--dsw-alias-state-*` token 上色。优先级改为
  `等待 > 本会话执行中 > 子会话在跑 > 后台任务在跑 > 已完成未读 > 空闲`，一个事实只给一个点。
- **优先级标记 P1–P4（带色分档）**：行菜单新增「优先级标记」——P1 最高 / P2 较高 / P3 普通 /
  P4 参考 / 清除，行尾显示数字胶囊。四档同属一个强调色
  （`--dsw-alias-state-business-primary`）：**P1** 实心 chip + 反色文字
  （`--dsw-alias-label-primary-inverted`）、**P2** 45% 底色、**P3** 22% 底色、**P4** 灰字
  （`--dsw-alias-label-secondary`）+ 10% 灰底。状态色（红 / 琥珀 / 绿 / 中性）只属于状态点，
  优先级规则里不出现，静态 lane 会拦住回归。状态经官方 `@deepseek-ai/dsh-client-store` 持久化
  （键 `dsh-session-manager.priority`），重启与重装插件均保留；宿主没有该包时退化为会话内有效。
  0.1.7 开发早期按颜色存储的值（`red|amber|green|blue`）会自动映射到等级。
- **会话搜索**：标题 / 工作区名本地匹配 + 宿主 `sessions.search` 内容索引合并，250ms 防抖、
  上一请求 abort、查询按宿主 wire 契约清洗（去 NUL、500 UTF-16 码元上限、不截断代理对），
  命中上限时提示细化查询。
- **会话分页**：每区块默认 5 行 + 「展开其余 N 个会话 / 收起」；有活动或未读状态的会话自动抬升
  分页（前 50 行内），不会被折叠隐藏。
- **视图选项菜单**：手动顺序 / 最近活跃、隐藏 / 显示 / 只看归档。
- **「添加工作区」入口**：走宿主 `uiWorkspace.pickDirectory` + `workspaces.create`。
- **两个分区可折叠、表头定格**：「置顶会话」「项目会话」各自折叠（项目会话一次收起/展开全部
  工作区分组）；表头在各自区块滚动时钉在顶部（`position: sticky` + 侧栏不透明底色
  `--dsw-specific-sidebar-fill`），进入某个工作区分组后由该分组表头接管。
- **分区 / 目录 / 会话三层视觉分离**：两个分区是 32px、14px 半粗、次级色的标题带
  （抬升底色 `--dsw-alias-bg-layer-2` + 细下边线），工作区目录缩进一级并带文件夹图标，
  会话再缩进一级、标题与工作区名对齐；直接挂在分区标题下的行（置顶区、搜索结果）用浅缩进
  贴着标题（同 Codex），不跟项目区对齐。不再使用宿主的 `--dsh-workspace-indent`
  （该变量在真实窗口里把会话推到很深的位置）。
- **工程侧**：`src/client/core.js` 为纯派生层（子会话树索引、一次后序 rollup、状态优先级、
  排序解算、分页与查询清洗）；`npm run build` 零依赖打包；`test/contract.test.js` 用假模块加载器
  驱动注册面与交互路径；`test/a11y.test.js` 断言新渲染面；`test/alignment.test.js` 对着宿主源码
  校验契约。当前 112 条 lane（无宿主源码时 11 条对齐 lane 自动跳过），见
  `docs/ACCEPTANCE-0.1.7.md`。

### 行为修订（实测反馈驱动）

- **会话行不再显示失败态。** 客户端 `SessionStatus` 没有失败位；0.1.x 起的两个代理信号都会误报：
  后台任务 roster 会保留已结算任务（几天前的失败让已正常结束的会话一直变红），
  `subagentTiming.lastTurnCompleted === false` 对被打断/仍在等待输入的子会话同样为真。
  两个计数仍保留在 `statusOf(...).facts`，由能精确归因的界面使用。
- **`jobs` 服务改为惰性解析**：原实现在 `apply` 时一次性捕获 `ctx.get('jobs')?.state`，
  若 job 控制器晚于本插件安装，就会永久丢失「后台任务在跑」的信号（表现为正在执行的会话没有圆点）。
  现在每次读取都重新解析，并把 `@deepseek-ai/dsh-api-job-controller` 声明进 `dsh.client.inject`。
- **图标全部改用官方图标集**（`dsh-client-ui-primitives`）：搜索、视图选项、添加工作区、
  文件夹、折叠箭头、行内「更多」、图钉、行内「新建会话」；此前用的文字符号
  （`⌕`/`⋮`/`▾`/`+`/`⋯`）字重与基线都和外壳不一致，是「显得廉价」的主要来源。
- **排版对齐官方会话行**（ui-workspace `Rows.module.css`）：32px 行高、16×20 前置状态格、
  标题 14px/20px、时间 10px/16px、`--dsw-radius-*` 圆角。之前标题未设字号（继承默认字级），
  列表因此显得比外壳其他部分更大、更廉价。
- **会话行加 `user-select: none`**：官方会话行有该声明，缺失时鼠标按下会先触发文本选择，
  浏览器不再启动 HTML5 拖动，表现为「无法拖动会话」。
- **头部入口常显**：搜索、视图选项、添加工作区、新建会话原先复用了行内 hover 才显示的
  `.dsm-action`，在头部永远不会变得可见（搜索与筛选因此「消失」）。
- **图钉只出现在置顶区之外。** 它不可点，且在「置顶会话」里每行都已置顶，属于纯占位；
  实测同一个标题的可用宽度从 **99px → 121px**（340px 视口）。置顶行出现在搜索结果里时仍带图钉。
- **置顶措辞统一**：菜单与标记此前混用「固定」，现在统一为「置顶会话」/「取消置顶」，
  图钉提示为「已置顶」，与分区名「置顶会话」一致（宿主侧仍是 pin 集合）。

### 性能

- **拖动期间的刷新收敛到每帧至多一次。** 之前每个 `pointermove` 都会写一次插入标记 → 整表重渲染；
  现在标记发布经 `requestAnimationFrame` 合并（无 rAF 的宿主立即发布），边缘自动滚动也从
  「每个 move 写一次 `scrollTop`」（每次都是整表强制布局）改为**按帧滚动**，指针离开边缘即停。
- **一次手势只发布一次「开始拖动」**：原先用渲染闭包里的 `drag === null` 判断，快速滑动的前几帧
  会重复写入同一个状态；现在用挂在手势对象上的 latch。
- **提交改为读取手势本身，而不是 React 状态**：这既让「同一帧内开始并结束的快速拖动」能正确落位
  （之前这种甩动会**什么都不发生**），也让标记发布可以安全地按帧合并。
- 实测（`dev/browser` 台架，360 会话/93 行）：跨 40 行的甩动 → 标记写入 **0 次**、仍然落在最后
  悬停的那一行；60 次移动跨 42 行的扫描与「原地移动」相比耗时无差异（每次标记重渲染 < 1ms，
  无 long task，帧间隔最大 23ms）。

### 修复

- **macOS 上目录行与分区带不再是一块"深色板"。** 侧栏在 macOS 上是窗口 vibrancy，宿主为此把自己的
  填充改成 `transparent`（源码注释：不透明填充会盖住 vibrancy、读起来像一块外来板）；而本插件给
  吸顶表头用的是不透明的 `--dsw-specific-sidebar-fill`，于是每一行目录都成了一块比侧栏更深的色块。
  现在 `[data-platform='darwin']` 下三个吸顶面改用宿主自己的做法——标签墨色 6% 的淡淡一层 +
  `backdrop-filter: blur(14px)`（非 macOS 仍然是原来的不透明填充，Windows/web 不受影响）。

- **重命名此前在台架里"看起来没生效"（台架缺口，已补齐）。** 插件按宿主契约走
  `ctx.sessions.using(id, {source:'workspaceOperation'}, ref => ref.binding.session.rename(title))`，
  而台架的 `sessions.using` 只 `resolve({ok:true})`、不执行回调，于是既没有宿主调用、也没有报错。
  台架现在按真实回调形状执行；真键盘输入 + Enter 实测得到 `renameSession(id, 新标题)`。
  同时台架补上 `archiveSession` / `unarchiveSession` 的状态模拟（此前归档后菜单不会变成「取消归档」）。

- **「取消置顶」其实在重新置顶（同一类缺陷也让「取消归档」失效）。** 行菜单这两个开关只换**标签**、
  不换 **id**：置顶中的行发出 `pin` + 文案「取消置顶」，而分发器按 id 分派，于是走到 `pinSession`
  （对已置顶会话是空操作，表现为「取消置顶没反应」）；归档同理，`unarchiveSession` 分支永远不可达。
  现在 id 描述动作（`unpin` / `unarchive`），并补上双向回归 lane——用旧产物跑会失败（已验证）。

- **会话拖动彻底不可用（根因已定位并修复）。** 用真实浏览器输入复现后确认：行上的
  `-webkit-user-drag: element` 会**覆盖** `draggable="false"`，而工作区容器上的
  `draggable="true"` 会被其内部的会话行**继承**；两者合起来让 Chromium 在按下并移动后启动
  **原生拖动**，紧接着抛出 `pointercancel` 取消指针流。于是任何按指针/原生拖动的实现都会在
  移动第一步就失效（也解释了此前「完全没反应」的现象）。
  现在：行与工作区标题一律**不再**声明原生拖动源（`draggable: false` + `-webkit-user-drag: none`），
  排序统一走**指针手势**（`pointerdown/move/up/cancel` + 4px 阈值 + 指针捕获），松手时按最后
  标记的目标提交同一条耐久 API；手势结束后的那次 click 被吞掉，不会顺带打开会话或折叠工作区。
  验证：真实鼠标事件在 `dev/browser/harness.html`（真 React + 真 DOM）中完成会话重排
  `insertSessionBefore('w1','w1-c','w1-a')` 与工作区重排 `insertWorkspaceBefore('w2','w1')`，
  且全程 **零** `dragstart` / `pointercancel` / `selectstart`。
- **行内「更多」按钮点不开。** 行上的 `pointerdown` 会把手势布防在整行上，按在「⋯」上也会布防：
  只要移动几像素就跨过 4px 阈值变成拖动排序，紧随其后的那次 click 又被吞掉，于是菜单永远打不开
  （在大列表里还伴随无声的会话重排）。现在按下落在行自身的控件（`button`/`a`/`input`/菜单）时
  不再布防手势；真实鼠标事件已验证点「⋯」打开菜单且不产生任何宿主调用。
- **视图筛选菜单与行内菜单此前完全打不开。** `Menu` 是受控组件（官方用法见
  `ui-workspace/WorkspaceBrowser.tsx` 的 `ViewOptionsMenu`）：必须传 `open`，并由 `anchor`
  自己的 `onClick` 切换；当前模式通过 `selectedIds` 回显。此前既没有 `open`，anchor 也没有
  `onClick`，所以点击筛选按钮没有任何反应；行内 `⋯` 同一个缺陷。两处均改为受控，并补上
  `align: 'end'` / `dense` / `portal`（region 会裁剪溢出，就地渲染的菜单会被切掉）。
- **行菜单不再给「固定/归档」打勾。** 那两个是开关，标签本身已写明当前状态，而 `Menu` 的勾选
  语义是「当前取值」，于是一个既没置顶也没归档的会话被标上两个勾；现在只有优先级这种真正的
  取值才带勾。行自身的 `onClick` 也会忽略落在 `[role="menu"] / [role="menuitem"]` 上的目标，
  菜单即使在无 portal 的宿主里就地渲染，选菜单项也不会被当成打开会话。
- **选了 P1–P4 后胶囊不刷新。** `renderRow` 是 `useCallback`，依赖数组漏了 `priorities`，
  于是记忆化的渲染函数一直用创建时的快照；宿主里因为 store 落盘、重挂载后才「看起来正常」。
  现在 `priorities` 在依赖里，写入后立刻重绘（真浏览器实测：点 P2 → 行上出现 `P2` 胶囊）。
- **「展开其余 N 个会话」在注意力展开超过一页时是死按钮。** 显示行数是
  `max(已存页码, 注意力要求)`，而「展开」从**已存页码**起跳；当注意力已经把区块撑到下一页步长
  之外，点它行数不变。现在从**生效页码**起跳（`Math.max(stored, required)`），并加了回归 lane
  （用旧产物跑会失败，已验证）。
- `dsh.client.inject` 之前声明了**不存在**的 `@deepseek-ai/dsh-client-runtime`（CHANGELOG 0.1.1
  声称已修，但 package.json 从未改到），0.1.7 换成真实包名并补 `peerDependencies`。

- **后台任务标记基本不出现**：插件读 `jobs.state.rows`，却从未调用宿主 `ctx.jobs.watchRows(sessionId)`，
  而宿主只为被订阅的会话维护任务 roster。结果只有当前打开会话（官方任务列表顺带订阅）偶尔亮出
  「后台任务执行中」标记。现在按「当前渲染出来的行 ∪ 其子树」（`watchTargets`）订阅：折叠 / 翻页的
  行不订阅，展开时补订阅，卸载或注册生命周期结束时全部释放；宿主缺少 jobs 服务时 fail open。
- **状态点无法解释、也不好吃准**：主点补 `title`（与读屏文案同源，例如
  「正在执行，1 个子会话执行中，1 个本会话的后台任务执行中」）；`.dsm-dot-slot` 用伪元素把命中区
  扩到行高（`inset:-6px -2px`，视觉与布局不变）；等待类状态的时间列在悬停 / 聚焦时不再被行尾菜单
  顶掉（`:not([data-status-label="true"])`）。
- **一行一个点**：行内不再为「子会话在跑 / 本会话任务 / 子会话任务」各画一个限定标记（含"蓝环 +
  琥珀芯"那版）。一行的四个事实由「主点 + 悬停说明」表达：有活在跑就是一个转圈，点上的 `title` 说清
  "谁在跑、几件任务、任务归谁"。四个圆点并排比一句话更难读，且容易出现"转圈 + 琥珀点"这种同一事实
  看似两件事的画法。
- **状态点与官方行完全对齐**：空闲行也画官方中性灰点（每行恒定一个点，列不会忽有忽无）；
  去掉「未读」文字胶囊（绿点 + 加粗标题已足够，额外标记只会和优先级胶囊抢宽度）；主点不再
  覆盖 `size`，大小与动画全部交给官方 `StateDot`（14px 转圈 / 10px 实心）。
- **后台任务按归属计数**：roster 按会话存，rollup 之前只留合并后的 `jobsRunning`，导致"本会话的任务"
  与"子会话的任务"只能挤进一个数字。现在 `buildRollup` 分开累计 `jobsRunningSelf` /
  `jobsRunningSubtree`，`statusOf(...).activity.jobs` 给出 `own` / `subtree`，供那一条悬停说明使用。

### 测试

- 新增 `watchTargets` 纯函数单测；contract lane 增加「每个渲染行都在订阅、子树也在订阅、卸载与折叠
  均释放」与「无 jobs 服务 fail open」用例；修好 stub 收集 effect cleanup 时吞掉返回值的问题（此前
  没有任何 lane 能证明卸载会释放自己打开的东西）。
- exact-source lane 增加 `watchRows` 契约断言（`ui-jobs` 客户端绑定与 job-controller 服务声明）。

## 0.1.6 - 2026-10-12

- Added a **red "failed" dot** for a background job in the session tree that settled as `failed` (the only failure the host exposes to the client). Precedence is now 等待(pending) > 正在执行(running) > 任务失败(failed) > 已完成未读 > 空闲; a `failed` job that settles while work is running again is superseded by the blue dot, and a user-requested `killed` job is not treated as a failure.
  - A failed main agent or subagent is deliberately NOT marked: `SessionStatus` and `SessionSummary` carry no failure flag, so "the run ended" and "the run failed" are indistinguishable on the client. Reading the session log to guess would make the plugin a second source of truth, which the plugin contract forbids.
- `client/client.js`: `statusOf` now also reports `failed`, `statusLabel` adds 任务失败, and `.dsm-dot-failed` uses `--dsw-alias-red` with a `#e5534b` fallback.

## 0.1.5 - 2026-10-12

- Published to npm as **`@pianner/dsh-session-manager`**. The unscoped name `dsh-session-manager` is already taken on npm by an unrelated package, so the package, the client module id and the `cordis.patch.yml` bundle name all moved to the `@pianner` scope; the install docs now lead with `dsh plugin --profile <profile> add @pianner/dsh-session-manager`.

- The session now shows the running (blue) dot while a subagent runs under a waiting main agent: the client re-projects the host `sessions.list` `parentId` / `origin` / `running` state (via `hasRunningDescendant`) so a parent whose own main agent is idle still reads as running while any host-projected descendant runs. No other behavior change.
- The session now also shows the running (blue) dot while **anything in its session tree is still at work**: a background job owned by the session, a still-running subagent/team member, or a background job owned by one of those subagents. The client reads the host `jobs` rosters (status `running` / `stopping`) and keeps one reference-counted `watchRows()` per session in the tree under each mounted row — including subagent rows, which are filtered out of the rendered list and would otherwise never be watched. `jobs` is an OPTIONAL injection: a DSH build without the job service still loads the plugin and falls back to the main-agent/subagent signal. Watches are read-only (no `observe()`, no output consumption) and released on cleanup.

## 0.1.4 - 2026-10-08

- Kept the package name unscoped as `dsh-session-manager` across the coupled identifiers (client module id, `cordis.patch.yml` bundle `name`, package-name test assertion) and distributed it directly as a `.tgz` package rather than publishing to npm. No behavior change.

## 0.1.3 - 2026-10-08

- Packaging prep for npm: added `publishConfig` (public access, official registry) and trimmed the published `files` to runtime + docs (dropped `test/` and `scripts/` from the tarball; the working tree and local dev scripts are unchanged).
- `docs/DEPLOY.md`: documented the `dsh plugin --profile <profile> add <plugin-dir>` CLI install as the recommended method, alongside the manual profile-edit steps, and noted the plugin is not yet on npm.

## 0.1.2 - 2026-10-08

- Documented the supported install channel (a local clone referenced from the DSH profile via `link:` / `file:` dependencies; not published to npm or dshmarket) and added a table of contents to `README.md` and `README_EN.md`.
- Centralized user-facing literals in `client/client.js` into a single `const STRINGS` table. Values are byte-identical to the previously inlined literals, so the rendered UI is unchanged.
- Added `test/a11y.test.js`: static regression assertions for the accessibility roles/aria markers used by the client (`menu`, `menuitem`, `treeitem`, `heading`, `alert`, `[role="tree"]`, `aria-selected`, `aria-expanded`, `aria-hidden`, and the visually hidden status label).
- Added an ESLint flat config (`eslint.config.js`) with a `lint` script, `eslint` / `@eslint/js` dev dependencies, and a `Lint` step in CI.
- Idle sessions no longer show a grey status dot: the base `.dsm-dot` is transparent while keeping its 7px placeholder, so only running = blue / pending = amber / done = green remain; the unread emphasis (dot halo and the "unread" badge) moved from blue to green so it can no longer be mistaken for a running session.
- Indented project-session rows one level under their expanded workspace group so the hierarchy reads more clearly; pinned-section rows stay flat.

## 0.1.1 - 2026-10-08

- Fixed `dsh.client.inject` in the plugin manifest to declare the real DSH client-module packages that provide the services the client uses (`@deepseek-ai/dsh-api-session-controller`, `@deepseek-ai/dsh-api-workspace-controller`, `@deepseek-ai/dsh-client-ui-session`, `@deepseek-ai/dsh-client-ui-workspace`, `@deepseek-ai/dsh-cordis-client-runner`), replacing the non-existent `@deepseek-ai/dsh-client-runtime` placeholder. Verified against DSH `0.2.0-rc.2` source (service providers) and a published reference plugin.

## 0.1.0 - 2026-10-08

- Implemented P0 Codex-style pinned section with host-order projection, pin de-duplication from workspace rows, unpin restoration, and independent collapse state.
- Added `uiSession.sessionStatus` projection for pending interaction, running, and completion-unread states with distinct labels/markers.
- Added workspace-header hover titles from host workspace `path` values, with cleanup restoring any pre-existing native title attribute.
- Added project-session sectioning below pinned sessions; session titles truncate on one line while timestamps use a stable right-aligned column with minute/hour/day/week/month/year formatting.
- Normalized the visible hierarchy to `工作区` → `置顶会话` → one `项目会话` block, with duplicate project headers collapsed and any temporary native-label normalization restored on cleanup.
- Reconciled native workspace rows against host membership; added bounded-scope backfill for ordinary migrated sessions on fully expanded live views, without regrouping by old `cwd` or guessing native page quotas.
- Preserved native per-workspace `overflow:<workspace>` / “展开其余会话” controls and their pagination handlers.
- Restored native pin-button cleanup and active-pin exclusion on pending/error fallbacks; empty/all-archived native trees defer backfill rather than guessing the private view filter.

- Initial local plugin skeleton and left-session takeover design.
- Kept the plugin source as the single source of truth; DSH profile and workspace reference it through symlinks only.
- Replaced fragile row projection with owned DOM markers, stable row reuse, nested-group isolation, native pin-control scoping, keyboard-safe menu handling, rename dialog, and explicit action errors.
- Added an executable `verify:contract` gate for the shared local-plugin contract.
