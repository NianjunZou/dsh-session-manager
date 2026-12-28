# dsh-session-manager

[![CI](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-informational.svg)](LICENSE)
English: [`README_EN.md`](README_EN.md)

A local DSH plugin that gives the left sidebar a Codex-style session list, durable
session ordering, and a layered status indicator.
它在官方 `sidebar.workspaces` slot 上占位渲染左侧会话区，不修改 DSH/Harness 源码，不接管右侧 sidebar。

本插件不会成为 DSH 会话数据的第二真相源：会话、工作区归属、置顶、归档、当前选择、会话顺序等状态始终由 DSH 宿主服务读写，插件只做投影与宿主服务调用。禁用或卸载后，slot 注册随插件生命周期消失，官方会话区自动恢复。详见 [`PLUGIN-CONTRACT.md`](PLUGIN-CONTRACT.md)。

## 目录

- [功能](#功能)
- [兼容性](#兼容性)
- [前置条件](#前置条件)
- [范围与限制](#范围与限制)
- [安装](#安装)
- [开发与验证](#开发与验证)
- [文档](#文档)
- [边界](#边界)
- [License](#license)

## 功能

- **动态调整会话顺序**：拖动行（指针手势，不是 HTML5 拖放：原生拖动会被行/分组上的
  `draggable` 继承并触发 `pointercancel`，把手势打断）、`Alt+↑/↓`、或行菜单「上移 / 下移」，统一调用宿主
  `workspaces.insertSessionBefore`，顺序写入宿主耐久顺序（不是浏览器本地表）。
- **一行一个状态点**：主点用官方 `StateDot` 词表（等待 / 执行中 / 已完成未读 / 空闲），每行恒定一个；
  子会话、后台任务等构成不额外画标记，而是拼进主点的悬停说明与读屏文案。
  **不显示失败态**：客户端 `SessionStatus` 没有失败位，两个可用代理（后台任务 roster、
  `subagentTiming.lastTurnCompleted`）在真实使用中都会误报，详见「状态取舍」。
- **置顶区可拖动重排**：置顶区顺序由宿主 pin 集合决定（`pin` 是前插、没有 move API），
  插件按“改动的最小后缀”把它重写成目标顺序，拖动过程中置顶区直接显示目标顺序。
- **工作区拖动排序**：与官方目录行一样拖标题，调用 `workspaces.insertBefore`。
- **分区与目录分层 + 三级缩进**：置顶会话 / 项目会话是标题带（32px、14px 半粗、次级色、
  抬升底色 + 细线），工作区是缩进一级的目录行（+ 文件夹图标），会话再缩进一级、标题与工作区名
  对齐；直接挂在分区标题下的行（置顶区、搜索结果）用浅缩进贴着标题，不与项目区对齐（同 Codex）。
  这一套是**默认值**，可在「插件」页的会话管理器详情里换成更紧凑或更宽松的层级。
- **插件配置（0.4.1）**：插件的 Host Config 提供「层级缩进」（极紧凑 / 紧凑 / 标准 / 宽松 /
  超宽松，会话行起点分别为 16 / 24 / 32 / 40 / 48px，各层始终保持父子层级）、「行间距」
  （0 / 2 / 4px）与「每区块默认行数」（5 / 8 / 12，默认 5）。打开插件页的
  `@pianner/dsh-session-manager` 详情即可编辑、保存或恢复默认。
  三项都是 volatile 字段，保存后立即生效、无需重启；有等待或未读会话时，区块仍会自动抬升到它所在的行，
  不会被行数限制藏住。设置由宿主设置文档保存，读取的是同一份 accepted Config，不另建插件私有存储；
  不读写任何会话、顺序、置顶或归档数据，换挡后所有行、菜单与操作完全不变。
- **两个分区都可折叠、表头定格**：置顶会话 / 项目会话各自折叠（项目会话一次收起全部工作区分组）；
  滚动时表头钉在顶部，进入某个工作区分组由该分组表头接管（对齐 Codex 会话列表）。
- **优先级过滤 + 分组 + 批量修改（0.6.0）**：命令面板里 P1–P4 各是一条开关（可同时开，取交集）；
  视图菜单「分组方式」可切到**按优先级**分组，同一棵树重排成 P1→P4 + 未标记分区，结构与拖拽保留；
  批量设级在工作区多选条（选中后 P1–P4 / 清除，一次存储写入）。
- **优先级标记 P1–P4（带色分档）**：行尾数字胶囊，四档同属一个强调色
  （`--dsw-alias-state-business-primary`）——P1 实心 + 反色文字、P2 45% 底色、P3 22% 底色、
  P4 灰字 + 10% 灰底。状态色（红 / 琥珀 / 绿 / 中性）只属于状态点，优先级规则里不出现。
  状态经官方 `dsh-client-store` 持久化（键 `dsh-session-manager.priority`），
  0.1.7 早期按颜色存的值会自动映射到等级。
- **虚拟子目录（0.2.0 新增）**：每个工作区可建最多 20 个**一级**虚拟子目录；工作区表头常驻 folder-plus 新建；
  目录在项目分组内以**可折叠树**呈现（工作区 → 目录 → 会话），不再有「全部 / 目录」chip 行；
  目录标题只保留一个计数与 attention 点，未分类仅在有会话时出现。行菜单「移到子目录」归置。子目录只改变显示分组，
  不写磁盘、不改宿主顺序；数据存插件本地键 `dsh-plugin:dsh-session-manager:folders`（版本化 schema），
  停用插件后原生列表完整，重新启用即恢复。详细限制见 [`docs/USAGE.md`](docs/USAGE.md#虚拟子目录020)。
- **搜索降级 + 增强（0.3.0）**：宿主内容索引默认关闭（`openAt: 'never'`）时不再把
  `SESSIONS_QUERY_SEARCH_DISABLED` 当错误刷屏，而是识别一次后静默回落到标题 / ID / 工作区匹配，
  并显示中性提示；本地匹配支持多关键词 AND、全角/大小写归一、标题命中高亮。
- **「需要处理」过滤器（0.3.0，0.6.0 改过滤器）**：头部队列按钮带计数，只保留「等待输入」与
  「已完成未读」的行；它是可叠加的过滤器（工作区与目录结构保留、空分组自动收起），
  不再替换整个列表，命令面板与头部按钮都能切换。
- **归档闭环（0.3.0）**：优先级视图与多选都可批量归档（0.6.0 起先弹确认并写明数量）。
  归档可恢复，**本插件不做删除**；0.6.0 移除了「自动归档」策略（本地零使用）。
- **工作区归档（0.6.0）**：工作区表头新增归档按钮，整组连同其会话从列表、搜索、优先级视图、
  「需要处理」中一起消失；当前会话所在工作区不可归档（按钮禁用）。视图菜单的
  「已归档工作区」可逐条取消归档，恢复后再点归档即重新隐藏。状态存在插件命名空间，**不写宿主**；
  这是投影隐藏而不是隐私边界，禁用插件后官方会话区会把工作区显示回来。
- **命令面板（0.6.0）**：`⌘K` / `Ctrl+K` 打开，一个入口收起重复控件——搜会话（本地标题命中
  与宿主内容索引并到同一列表，后者带片段）、新建会话、置顶 / 取消置顶、归档当前会话、
  复制会话 ID，以及切换「只看归档 / 优先级视图 / 需要处理 / 已归档工作区」。
  面板只调用宿主动作与视图切换，不新增存储键，关闭即移除键盘监听与在途搜索；视图菜单顶部也能打开。
- **搜索结果两行（0.3.0）**：标题独占一行，摘要与工作区放到第二行，标题不再被挤到 2–3 个字。
- **批量入口常驻（0.3.0）**：工作区表头的多选图标不再只在 hover 时出现，标题写明「仅当前工作区」。
- **批量转移（0.3.0，0.6.0 扩展）**：工作区表头（悬停）的圆圈勾选图标进入多选；多选条同时提供 P1–P4 / 清除等级与批量归档，勾选后可「移到子目录」
  （含「未分类」）或**直接拖动任一所选行到目录标题**整批归置；选中范围**限定在同一个工作区**，
  切换工作区会重新开始选。
- **目录拖放（0.3.0）**：会话行可直接拖到目录标题归置（拖到「未分类」即移出），
  目录标题之间也可拖动排序（只在同一工作区内生效）。
- **回退官方会话区（0.3.0）**：视图菜单或侧栏底部按钮一键注销占位、恢复官方列表，再点切回。
- **子智能体下拉与模型（0.4.0）**：标题栏的子智能体下拉由插件自绘，每行带 `模型 · 思考强度` 与名称/ID 复制；
  标题栏显示当前会话模型；左侧会话行只显示正在运行的子会话数。
- **悬停信息与滚动记忆（0.3.0，0.3.1 补齐）**：悬停显示标题 / 工作区 / 目录；分组内的行不重复画
  工作区名，但悬停一定带上（置顶区、优先级视图这类跨工作区列表同样可读）；四个视图各自记住滚动位置。
- 结构：一级标题「工作区」→「置顶会话」标题带（宿主 `pinnedSessionIds` 顺序，与工作区分组去重）
  →「项目会话」标题带 → 各工作区分组（文件夹图标 + 展开/折叠；有子目录时再分小节）。
- 所有图标取官方 `dsh-client-ui-primitives` 图标集（搜索 / 筛选 / 添加工作区 / 文件夹 /
  折叠箭头 / 更多），不使用文字符号，避免字重与基线跟外壳其余部分不一致。
- 会话行折叠为单行标题 + 固定时间列；等待交互时时间列改为等待标签。
- 统一提供置顶（置顶会话 / 取消置顶）、重命名、分叉、归档（归档会话 / 取消归档）、
  复制 Session ID；「移到子目录」与「更多操作」各自为子菜单。更多操作里是上移 / 下移、
  复制工作目录、复制工作区路径；宿主支持打开桌面目录时还会多一条
  「在 Finder 中打开 / 在文件管理器中显示」（走 `remote.desktopFiles` 的
  `open({ path, action: 'reveal' })`，不支持的宿主不显示该项）。
  「复制 Session ID」使用频繁，放一级菜单（0.6.2 从「更多操作」上提）；排序与路径复制仍在子菜单。
- 过滤器：标题下常驻一行胶囊（需要处理 / P1–P4，可叠加、右侧清除），当前筛选一眼可见；
  这是唯一的等级筛选入口（菜单与面板不再重复一份），视图菜单只保留归档三态等低频选项；
- 视图选项：手动顺序 / 最近活跃、分组方式（按工作区 / 按优先级）、工作区归档、切回官方会话区；
  归档三态（隐藏 / 显示 / 只看）与视图切换都在命令面板里，菜单不再重复一份。
- **会话搜索（0.6.0 起只在命令面板）**：顶部输入框已移除，`⌘K` 面板里同时匹配标题与宿主消息
  内容索引（`sessions.searchStream`，对 `0.3.x` 自动回退 `sessions.search`），内容命中带片段并与本地结果去重，按最近活跃排序。
- **会话分页**：每个区块默认显示 5 行，超出时提供「展开其余 N 个会话 / 收起」；
  有运行中、等待或未读状态的会话会自动抬升分页（前 50 行内），永不被折叠隐藏。

## 状态取舍（0.1.7）

DSH 客户端对"会话失败"没有权威信号：`SessionStatus` 只有 `running` / `pendingInteraction` /
`completionUnread`。0.1.x 与 0.1.7 早期版本用两个代理近似它，实测都会误报，因此 0.1.7 不再显示失败态：

| 代理 | 为什么不可靠 |
|---|---|
| `jobs.state.rows[sessionId][*].status === 'failed'` | roster 会**保留已结算的任务**用于查看；一个几天前失败的任务会让会话一直变红，而会话内容本身已正常结束 |
| `subagentTiming.lastTurnCompleted === false` | 对被打断或仍在等待输入的子会话同样为 false，与"失败"不等价 |

这两个事实仍然在 `statusOf(...).facts` 里可用（`jobsFailed` / `abnormalTurns`），
供能精确归因的界面使用。真正的失败位需要宿主提供（见 §上游建议）。

## 兼容性

针对 DSH desktop 的 web client 开发与测试，当前基线是 **`dsh-v0.4.0-rc.1`**（安装版
`@deepseek-ai/dsh@0.4.0-rc.1` 的 client 契约），并保留 **`dsh-v0.3.0-rc.2`** 基线的对齐验证：
`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 范围是 `>=0.3.0-rc.1 <0.5.0-0`：
低于 0.3.0-rc.1 的宿主会拒绝加载本插件，避免旧 DSH 在升级插件后被新客户端契约影响；
上限排除 0.5.0 的预发布。

0.4.0-alpha.1 ～ 0.4.0-rc.1 的宿主变化已在代码里对齐：
- web shell 不再把 `dsh-client-ui-primitives` 当种子模块，`dsh.client.inject` 显式声明它作为到达边；
- `remote.session.openWorkspacePath` / `canOpenWorkspacePath` 被移除，路径「在 Finder 中显示」改用
  `remote.desktopFiles.canOpen()` / `open({ path, action: 'reveal' })`，注入键也改为
  Cordis 的关联服务写法 `remote:desktopFiles`；
- `sessions.search()` 已由流式 `sessions.searchStream()` 取代（0.4.0-alpha.2 起），插件优先调用
  `searchStream({ query, archived: 'include' }, signal)` 并对 `0.3.x` 保留 `sessions.search` 回退；
- 工作区环境拆到 `environments` 后 `WorkspaceView.path` 仍表示默认环境主目录，工作区/归档投影无需迁移。

`test/alignment.test.js` 的 `RELEASE` 默认 `0.4.0-rc.1`，可用 `DSH_RELEASE` 指定其它版本。
`npm run verify:align` 默认对 `~/deepseek-harness-0.4.0-alpha.1`（本机从安装版 ASAR 提取的源码快照，
补入 npm 的 `@deepseek-ai/dsh-client-store@0.4.0-alpha.1`）运行；旧基线用
`DSH_SOURCE=~/deepseek-harness-0.3.0-rc.2 DSH_RELEASE=0.3.0-rc.2 npm run verify:align`。
该 lane 一次只校验一个版本。

## 与官方会话区的关系（0.2.3-alpha.2 已知取舍）

`sidebar.workspaces` 是**排他**的单占位 cell（`kind: 'single'`，最低 priority 渲染）：占位期间由本插件
渲染整个会话区，官方 `WorkspaceBrowser` 不再渲染。它的子槽由官方注册项声明；0.2.3-alpha.2 的
`ui-slots` 有两条硬约束，把「遮蔽者转发这些子槽」这条路关死：

- `ctx.slots.register` 遇到同名子槽已声明时抛 `slot "…" is already declared`——官方注册项已经声明了
  那 5 个子槽，遮蔽者再声明一次会直接失败；
- 组件拿到的 `renderSlot` 只覆盖**本注册项自己声明的** children，越界调用抛 `SlotOwnershipError`。

因此以下贡献在本插件启用期间**不会出现**：

| 子槽 | 缺失的内容 |
|---|---|
| `sidebar.workspaces.session.menu.item` | 官方菜单行（本插件自实现等价菜单）+ **第三方**注册的菜单项 |
| `sidebar.workspaces.session.row.action` | 官方行内悬停按钮 + 第三方的 |
| `sidebar.session.row.leading` / `.trailing` / `.hover` | 官方的定时任务标记、`ui-schedule` 列表、第三方行内装饰（0.2.3-alpha.2 新增 `trailing` 座位） |
| `sidebar.workspaces.directoryFlow` | 官方内嵌目录选择流；本插件改用宿主 `uiWorkspace.pickDirectory` 提供等价的「添加工作区」入口 |

停用或卸载插件后这些贡献立即恢复。这也是本次不做「行内座位复用」的原因：不是没做，而是
单值 slot 的运行时契约不允许遮蔽者转发子槽。

## 前置条件

- macOS 上的 DSH desktop。
- Node.js ≥ 20（跑测试用）。
- 对齐核验（`npm run verify:align`）需要 0.4.0-alpha.1 的 DSH 源码（默认 `~/deepseek-harness-0.4.0-alpha.1`，本机为安装版源码快照）；
  未提供 `DSH_SOURCE` 时该 lane 自跳过，不会伪装成通过。

## 范围与限制

- 只接管左侧 `sidebar.workspaces` slot；不接管右侧 sidebar，不改 DSH/Harness 源码或 ASAR。
- 0.1.7 未实现：官方 `ui-schedule` 的定时任务标记与悬停节（该槽由官方注册，遮蔽者无法重新声明）、
  官方 5 个子槽里第三方注册的菜单项 / 行内按钮（原因见上一节）。
- 不做删除：清出动作只有**归档**，可从「只看归档」或搜索结果恢复。
- 暂不提供：永久删除会话、跨工作区移动、原生“未读”状态的持久化写入——目标 DSH 版本缺少可调用的公开写接口。
- 0.6.0 起不再有自动归档扫描：清理靠手动归档与工作区归档；宿主没有返回新会话 id，因此「新会话自动归入当前目录」未实现。
- 行预览只做**元数据**（标题 / 工作区 / 目录），不含消息正文：会话列表快照（`SessionSummary`）不携带
  预览文本，读日志会把插件变成第二真相源，因此不做。
- 内容搜索依赖宿主的 `session-query` 索引；DSH 默认 `openAt: 'never'`，且 FTS5 的默认分词器对中文整段连写不友好，即便开启索引，中文内容命中率仍低于标题匹配。
- 卸载与回滚见 [`docs/DEPLOY.md`](docs/DEPLOY.md)。

## 安装

从 npm 安装：`dsh plugin --profile <profile> add @pianner/dsh-session-manager`，并在 `dsh.profile.bundles` 中加入 `@pianner/dsh-session-manager`，重启 DSH。也可 clone 本仓库（或使用 `.tgz`）做本地开发安装。完整步骤见 [`docs/DEPLOY.md`](docs/DEPLOY.md)。

本仓库源码版本是 **0.7.1**。发布清单见
[`docs/DEPLOY.md`](docs/DEPLOY.md)，验收记录见 [`docs/ACCEPTANCE-0.2.0.md`](docs/ACCEPTANCE-0.2.0.md)。

## 开发与验证

```bash
npm run build         # 由 src/client/{core,body}.js 生成 client/client.js（单文件 client 入口）
npm test              # 218 条 lane；未设 DSH_SOURCE 时 16 条 alignment 自跳过
npm run verify        # build + node --check + npm test + 插件契约检查
DSH_SOURCE=<dsh-checkout> npm run verify:align   # 对着宿主源码校验 slot / Menu / StateDot / 图标 / API
```

真浏览器交互验收由维护者在本地台架（真 React + 真 DOM + 真鼠标）完成，台架不随仓库分发；
逐项结果与未验收项见 [`docs/ACCEPTANCE-0.2.0.md`](docs/ACCEPTANCE-0.2.0.md)。

`client/client.js` 是**生成物但入库**（npm 包无需消费者构建）：改动 `src/client/*` 后必须重新
`npm run build`，`test/plugin.test.js` 会守住产物与源码的一致性。

仓库的 CI（`.github/workflows/ci.yml` 的 `leak-scan`）会在 push/PR 时扫描本机路径与密钥，防止敏感内容进入仓库。本地可另装一个 pre-commit 防护（放在 `.git/hooks/pre-commit`，不随仓库分发）作为提交前的第一道闸。

## 文档

- [`docs/DESIGN-0.6.0.md`](docs/DESIGN-0.6.0.md) — **当前结构说明**：分层、数据所有权、视图模型、入口矩阵、存储与演进
- [`docs/DESIGN-1.0-session-manager.md`](docs/DESIGN-1.0-session-manager.md) — **下一版最佳实践设计**：会话即任务单元、最小组织层、不新建任务工作台
- [`docs/REVIEW-0.6.0-design.md`](docs/REVIEW-0.6.0-design.md) — 0.6.0 设计评审单（阶段 1.5：CONDITIONAL + P1/P2）
- [`docs/USAGE.md`](docs/USAGE.md) — 使用说明
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — 安装 / 部署 / 卸载 / 发布
- [`docs/ACCEPTANCE-0.1.7.md`](docs/ACCEPTANCE-0.1.7.md) — 0.1.7 验收记录与验证缺口
- [`docs/ACCEPTANCE-0.2.0.md`](docs/ACCEPTANCE-0.2.0.md) — 0.2.0 验收记录与验证缺口
- [`docs/ACCEPTANCE-0.7.0.md`](docs/ACCEPTANCE-0.7.0.md) — 0.7.0 适配 DSH 0.4.0-alpha.1 的验收记录与验证缺口
- [`docs/DESIGN-0.2.0.md`](docs/DESIGN-0.2.0.md) — 0.2.0 虚拟子目录设计
- [`docs/DESIGN-0.1.7.md`](docs/DESIGN-0.1.7.md) — 0.1.7 设计与调研
- [`PLUGIN-CONTRACT.md`](PLUGIN-CONTRACT.md) — 本地 DSH 插件契约

## 边界

本插件只操作 `[data-slot="sidebar.workspaces"]` 左侧会话区；不修改或接管右侧功能区。

## License

MIT — 见 [`LICENSE`](LICENSE)。
