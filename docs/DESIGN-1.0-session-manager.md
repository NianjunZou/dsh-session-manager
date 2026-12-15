# session-manager 1.0 最佳实践设计：会话即任务单元（最小组织层）

> 状态：设计方案，未实现。基线：DSH `0.3.0-rc.2`、`dsh-session-manager 0.6.0`。
> 范围：**只设计现有 `dsh-session-manager` 插件的演进**，不新建任务工作台、不引入独立任务实体。
> 一句话：DSH 管会话如何运行；session-manager 只让“会话作为任务单元”更好扫、更好找、更好取舍。

---

## 0. 结论摘要（先定方向）

1. **产品形态不变**：继续做左侧会话管理器（继续占 `sidebar.workspaces`，保留切回原生列表的逃生门）；**不新建任务面板/任务工作台**。
2. **只保留一条核心模型**：一个列表，回答三个问题——**现在什么需要我处理、工作分布在哪、去哪里继续**。所有能力都附着在会话行/工作区行上；不新增 Task、Project、Inbox 等上位实体。
3. **插件只拥有人给的三个组织轴**：优先级（P1–P4，importance）、虚拟子目录（place，纯呈现）、工作区投影归档（hide/restore，按需）；其余事实全部来自宿主。
4. **派生状态不落库**：运行中、等待输入、未读、归档、置顶、顺序、工作区成员、会话标题、Goal/Todo/Schedule 状态全部读宿主；“需要处理”是派生值，不是插件状态。
5. **DSH 0.3.0-rc.2 的新能力用而不占**：Goal、Todo、Plan/Timeline、Team 共享任务、Schedule 都是会话/宿主维护的执行信号；插件只做轻显示或跳转，不复制、不编辑、不建第二套定时/目标系统。
6. **不扩架构**：继续现有 `core.js`（纯派生）+ `body.js`（视图/宿主注入面）+ `client/client.js` 构建产物；不新增 host domain / 新 Remote / 新持久化键。
7. **下一步不是加功能，而是收口正确性**：先修设计评审列出的 P1（尤其是投影可见性、优先级分组丢行能力、计数同源、归档安全、测试缺口），再谈可选增强。

---

## 1. 第一性原理：在 session-manager 里“任务-会话管理”是什么

用户在 DSH 里同时开很多会话。打开侧边栏，他实际只想回答三件事：

1. **现在什么需要我处理？**（等待输入 / 已完成未读 / 运行中）
2. **我的工作分布在哪？**（哪个工作区、哪个目录/主题、哪一级重要）
3. **我去哪里继续？**（打开、分叉、恢复、归档）

DSH 的会话已经是“一次工作尝试”的完整单元：有标题、工作区归属、状态、子智能体、目标、计划、交付物。**对个人使用来说，会话就是任务单元**；再在其上造一层 Task 会引入同步、归属、迁移三重成本，却不增加“打开哪个会话”的效率。

因此 session-manager 的定位是**最小组织层（a minimal organization layer）**，而不是任务管理工作台：

| 关注点 | 谁的问题 | 谁维护 |
| --- | --- | --- |
| **Importance**：这条工作重要到什么程度 | 人 | 插件：P1–P4 |
| **Place**：它在哪个工作区/目录 | 人 + 宿主 | 宿主工作区 + 插件虚拟子目录 |
| **Attention**：它现在是否需要我 | 宿主事实 | 宿主状态 → 派生，不存储 |
| **Identity**：这是什么（工作区/模式/模型/标题） | 宿主 | 标题栏与行的只读展示 |
| **Execution**：跑得怎样、目标是啥、计划到哪 | 宿主 | Goal / Todo / Plan / Team Task / Schedule，插件只引用 |

**一条硬规则**：凡是宿主已经知道的事实，插件只读、只派生；凡是插件存的东西，只能是“人对组织的判断”（priority、folder、workspace 归档）。不新增第 6 个持久化概念。

---

## 2. 外部实践能借什么、不能借什么

| 来源 | 关键事实 | 对 session-manager 的取舍 |
| --- | --- | --- |
| [Anthropic — Building a session browser](https://platform.claude.com/cookbook/claude-agent-sdk-05-building-a-session-browser) | “agent loop is half the product; the other half is session management”；会话行需要摘要、最后修改时间、分支、cwd、自定义标题/标签；列表、只读加载、重命名、分页、fork 是基础原语 | **借**：行只展示最高价值元数据；分页提升注意力行的水位线。**不借**：把会话浏览器扩成多层级任务管理系统 |
| [Cursor 3.11 — Side chat & conversation search](https://cursor.com/cn/changelog/side-chat) | side chat 是持久、完整的对话；Cmd+K 本地索引成千上万会话；按位置/项目分组 | **借**：搜索必须快，复用宿主 `sessions.search`；一个会话可以分支/续聊，侧栏只负责找到它。**不借**：本机重造一套索引 |
| [codex-sessions](https://pkg.go.dev/github.com/Uri2001/codex-sessions) | “Last Request” 显示最近真实用户请求，帮助按意图认出会话；fuzzy 搜索全字段 | **借**：会话标题之外，宿主的标题/目标/最新请求才是识别信号；插件不再发明 `nextAction` 字段。**不借**：删日志/迁移的自定义会话管理 |
| [Linear Method — Principles](https://linear.app/method/introduction) / [Write issues not user stories](https://linear.app/method/write-issues-not-user-stories) | 任务要短、具体、有明确 outcome；最小字段；不要“为工具打工” | **借**：行信息少而准；优先级一目了然；不为每个会话强迫填描述。**不借**：完整 issue/project/cycle 体系 |
| [GTD — What is GTD](https://gettingthingsdone.com/what-is-gtd/) | Capture → Clarify（next action）→ Organize → Reflect → Engage | **借**：快速打开/新建会话（Capture），优先级与目录（Organize），需要处理筛选（Engage）。**不借**：Inbox/任务复盘工作流（session-manager 不是 GTD 工具） |

**收敛出的五条原则**

1. **一屏回答三个问题**：需要处理、分布在哪、去哪继续；没有第四个入口。
2. **最小人工元数据**：优先级（4 档）+ 子目录（呈现）+ 工作区隐藏（按需）；其余都来自宿主。
3. **状态派生且同源**：所有徽标/过滤/行来自同一可见集合，不出现“计数 3、列表 0”。
4. **原生能力优先**：搜索、置顶、归档、重命名、分叉、顺序、删除、状态标记等全部调宿主；插件不成为第二真相。
5. **Fail open**：宿主能力缺失时原生列表能回来；插件不阻塞会话本身。

---

## 3. DSH 0.3.0-rc.2 的事实与分工

### 3.1 原生已有（不再重造）

运行版 `0.3.0-rc.2` 的 `dsh-client-ui-workspace` 已支持：会话搜索、置顶/取消置顶、归档（含三态筛选）、重命名、分叉、工作区添加/重命名/删除、工作区与会话拖拽排序、分组/平铺视图、已读/未读、运行水位线、子代理与附属会话隐藏、定时任务行标记、无会话工作区保留标题等。

**本插件的去留**：这些行为全部通过宿主 API 调用，插件不复制它们的持久状态；但**继续保留 `sidebar.workspaces` 排他接管**，因为只有完整接管才能提供：
- 工作区 → 虚拟子目录 → 会话的三层树；
- 优先级徽标、优先级菜单/批量设级、按优先级分组；
- 跨工作区/当前工作区的派生「需要处理」筛选；
- 工作区投影归档（宿主无工作区隐藏能力）。
原生列表通过现有 takeover 开关随时回退。这是“一个会话管理器”的产品边界，不扩成官方侧栏的完整克隆。

### 3.2 新宿主能力：引用，不接管

| 宿主能力 | 归属/范围（0.3.0-rc.2 文档） | session-manager 中的用法（只读/跳转） |
| --- | --- | --- |
| **Goal** `ctx.goals` | 每个会话至多一个持久目标；状态 active / paused / blocked / complete；事件溯源存在会话日志；有 revision CAS | 任务上下文：可选在行/悬浮提示显示 goal 阶段或 blocked 原因，点击打开会话；**不编辑 goal、不写新的目标、不存副本** |
| **Todo**（`todo_write` 投影） | 单会话模型任务清单；整表替换 | 仅由会话面板/原生成面展示；插件不在列表重画 |
| **Plan 模式** | 会话级计划状态，计划正文在右栏评审 | 只在当前会话上下文中使用原生界面；插件不接管 |
| **Timeline**（实验） | 会话内任务树与进度条 | 由原插件提供；session-manager 不复制任务树 |
| **Team 共享任务** | 一个 Team 根会话树内共享任务板 | 由原生会话面板展示；插件不把全局列表建在某个会话日志上 |
| **Schedule** | 宿主级定时任务，可指向已有/新建会话；规则、状态、历史、暂停恢复均由宿主管理 | 仅识别“有活动调度”的行级标记可放会话行（若确需）；不重造定时器；不提供第二套自动归档/提醒 |
| **Session Query / Search** | 跨 live/persisted 会话查询、全文搜索、标题观察、关系追踪 | 命令面板复用 `sessions.search`；不建本地索引、不缓存会话真相 |
| **Workspace / Session services** | 列表、创建、分叉、重命名、归档、pin、顺序 | 所有写操作经 `ctx.uiWorkspace` / `ctx.sessions`；插件不直写宿主存储 |

> 结论：**新能力是“任务上下文”的只读来源，不是新任务工作台的理由。** 任何显示（如 goal blocked）必须有宿主投影直接提供，不允许再建一份 `goal` 到插件存储的拷贝。

---

## 4. 数据模型（唯一允许持久化的东西）

沿用当前 0.6.0 的存储，不新增键：

| 键 | owner | 形状 | 用途 |
| --- | --- | --- | --- |
| `dsh-session-manager.priority`（legacy，不迁移） | 插件 | `{ [sessionId]: 'p1' \| 'p2' \| 'p3' \| 'p4' }` | **Importance**：行徽标、行菜单 P1–P4、批量设级、筛选/分组 |
| `dsh-plugin:dsh-session-manager:folders` | 插件 | `{ v: 1, workspaces: { [workspaceId]: { folders, assign } } }` | **Place**：每工作区最多 20 个一级虚拟子目录；纯呈现，不写磁盘/宿主顺序 |
| `dsh-plugin:dsh-session-manager:archived-workspaces` | 插件 | `{ v: 1, workspaceIds: string[] }` | **Hide/restore**：工作区投影隐藏；不写宿主；孤立 id 可恢复 |
| `dsh-plugin:dsh-session-manager:takeover` | 插件 | `{ mode: 'on' \| 'off' }` | 是否占用 `sidebar.workspaces` |
| `dsh-plugin:dsh-session-manager:resume-hint` | 插件 | `{ shown: boolean }` | 一次性回退提示 |

**明确不存**：Task/TaskId、nextAction、outcome、dueAt、scheduleIds、goal 副本、session 标题/状态/子代理、attention 集合、view 状态（展开/折叠/批量选择均在 React 本地状态）。

### 4.1 派生状态与同源规则

```
宿主快照（sessions / sessionStatus / workspaces / projection）
   │
   ├─ computeGroups()        工作区成员、归档筛选、顺序；跳过已归档工作区
   │
   ├─ filteredTree           attention（需要处理）+ priorityFilter（P1–P4，可叠加交集）
   │
   └─ displayTree            分组方式：按工作区（原样）| 按优先级（P1→P4+未标记，仅重排）
```

**必须成立的不变量**（也是设计评审列出的问题在模型上的修正）：

1. **一个可见集合**：树、搜索/命令面板、行槽、注意力计数从同一个可见性判定派生；不存在绕过 `archivedWorkspaces` / `archivedFilter` 的第二条会话列表路径。
2. **计数 == 过滤结果**：`需要处理 N` 的 N 只能数“当前可见集合中 pending/unread 的会话”；归档会话、归档工作区成员、被筛选隐藏的行不进入计数。
3. **分组不改能力**：按优先级重排后，行仍保留其工作区身份（拖拽、Alt+↑/↓、拖入子目录、多选批量、行菜单移动都仍到达宿主）；不允许“纯视觉分组”让操作静默失效。
4. **一个动作一个出口**：同一动作只在一层出现；过滤/视图开关在固定位置，不在面板与菜单重复第二份。
5. **未知更高 schema 只读**：`folders` / `archived-workspaces` 的未来版本快照不覆盖；清理只撤注册/监听，不删用户键。

---

## 5. 界面：只有一个列表，一个筛选带

```
┌─ 侧栏 ─────────────────────────────────────────────┐
│ 工作区            ⌘K   ⚙(视图菜单)   ＋             │  ← 标题行：只放入口
│ [需要处理 2] [P1] [P2] [P3] [P4]  ×                │  ← 唯一筛选带（当前状态可见）
│                                                    │
│ 置顶（置顶由宿主管理）                              │
│   ● 会话标题 …                          P1  3m     │
│                                                    │
│ 项目会话                                            │
│  ▾ workspace-A · /path                     ⋯        │
│    ▾ 子目录 · 需求                                │
│       ● 会话标题（状态点/子会话/模型在标题）…  P1   │
│    ▸ 子目录 · 资料                                │
│  ▸ workspace-B                                      │
└────────────────────────────────────────────────────┘
```

- **标题行**：工作区标题、命令面板入口、视图菜单、添加工作区；窄侧栏恢复只保留展开按钮。
- **筛选带**：唯一的过滤入口——`需要处理` + `P1–P4`（可叠加，`×` 清除）；选中态实心，当前筛选一眼可见。**不再有“优先级视图”整屏替换**。
- **列表**：按工作区（默认）或按优先级分组；子目录只在工作区内；行内容只保留：状态点、标题、优先级徽标、时间；悬停显示标题/工作区/目录（以及可选的原生 goal 状态）。置顶块由宿主 pin 顺序驱动。
- **行菜单**：置顶、重命名、分叉、归档、移到子目录、更多（上移/下移/复制 ID/复制目录/在 Finder 中显示）、P1–P4/清除；全部走既有动作分发与宿主调用。
- **批量**：仅当前工作区多选；多选条放「移到子目录 / 全选 / P1–P4/清除 / 归档（带确认）/ 退出」；不改跨工作区归属。
- **工作区行**：`⋯` 菜单包含重命名、新建会话、新建目录、批量选择、归档工作区投影（带撤销/确认）；当前会话所在工作区不可归档。
- **命令面板（⌘K）**：只保留「搜索会话（宿主 `sessions.search` + 本地标题兜底）+ 新建会话 + 置顶/归档当前会话 + 复制当前会话 ID」；**不放视图开关、优先级筛选**（已在筛选带）。列表行按“命令 / 会话”分区，固定行高。
- **状态覆盖**：空工作区有空态与添加入口；过滤空态显示“没有符合当前筛选的会话”；加载中显示宿主状态；动作失败必须可见（提示条/Toast），禁止静默吞掉。

**不做**：独立的优先级视图、独立任务面板、全局 Inbox、目标编辑面板、调度面板、任务详情工作台。这些要么原生已有（会话面板/计划/自动化页），要么不是 session-manager 的职责。

---

## 6. 技术架构（保持现有最小实现）

- **继续现有分层**：`src/client/core.js`（纯派生，无 DOM/React/宿主全局）+ `src/client/body.js`（视图 + host 半段注入面）+ `client/client.js`（构建产物）。`core` 负责 `computeGroups`、排序、分页、优先级等级、文件夹/归档工作区 schema 与过滤；`body` 负责投影、交互、宿主调用。
- **继续用宿主 API**：会话/工作区读通过 `ctx.sessions` / `useSessions` / `useWorkspaces` / `useSessionStatus` / `useJobs`；写通过 `ctx.uiWorkspace`（pin/archive/rename/fork/order/create/start）与 `ctx.sessions`（open/search）；搜索用宿主 `sessions.search`。不在宿主存储、会话日志、插件私有存储里复制宿主真相。
- **继续用 `dsh-client-store` 的命名空间轻量存储**：priority/folders/archived-workspaces/takeover/resume-hint；不新增 storageDomain/Remote/RPC。若未来出现“多窗口强一致/大容量”需求，另立独立项目评估，不塞进本设计。
- **继续保留 takeover 逃生门**：关闭时注销 `sidebar.workspaces` 注册，官方 `WorkspaceBrowser` 原样回来；任务/优先级/目录标记保留，重新开启即恢复。
- **与原生新能力的接线方式**（如需要）：只读宿主投影（如 goal/todo/team）、只读宿主调度状态；若需要显示，优先从 `sessions.list` 的投影/宿主 hooks 读，不建副本。任何新增显示需先证明用户问题存在，并作为独立小改动；不在本设计默认范围内。
- **删除死代码/漂移**（评审发现）：`buildSearchNodes` 等搜索投影已不在生产路径、`locateSession` 的 `priorityView` 分支已无调用；一并清理；`README`/设计文档与实现对齐。测试改为覆盖行为分支（如视图菜单 `workspaceArchiveOpen`、面板可见性、优先级分组的拖拽/批量、计数一致），不靠源码正则堆积。

**为什么不是新任务工作台**：插件的作用半径越小，宿主升级时越稳；一个 Task 域、一个任务流、一套任务面板会带来新 schema、远程服务、迁移和 UI 面积，但对“在 50 个会话里决定点开哪个”没有直接收益。把已有的 3 个组织轴做对，用户每天都用得上。

---

## 7. Scope freeze：明确不做什么

- 不引入 `Task`/`Project`/`Inbox` 数据模型；不新增 `nextAction`/`outcome`/`dueAt` 字段；不新增任务↔会话多对多关系。
- 不新建任务面板/任务工作台/新侧栏（除现有 `sidebar.workspaces` 接管外）。
- 不重造搜索索引（复用宿主 `sessions.search`，保留本地标题兜底）；不重造定时/提醒（宿主 Schedule 已有）；不重造 Goal/Todo/Plan/Timeline/Team Task（原生或实验插件已有）。
- 不做自动归档/自动删除/AI 自动生成任务；不做外部任务系统同步（Linear/Jira 等）。
- 不把当前看板的权限/隐藏当成隐私边界；工作区归档仍是投影。
- 不在 0.6.x 上再叠加新持久化键或新插件服务。

---

## 8. 实施顺序与验收

### 8.1 先收口（按设计评审的 P1）

1. 修复 `setPriorityView` 未定义导致的恢复视图分支异常；补真实调用 `workspaceArchiveOpen` 的契约测试。
2. 统一可见性：命令面板的本地会话列表与 `sessions.search` 命中必须经过与树相同的可见性判定（归档工作区/归档会话/归档三态）；或明确声明面板为全局入口并修正文档与实际承诺的二选一（本次推荐前者，保持「工作区归档 = 整组隐藏」语义一致）。
3. 修复按优先级分组时行丢失工作区身份（`accountId` 由 `group.workspaceId` 推导为 undefined）导致拖拽/键盘移动/多选批量失效；分组仅负责视觉重排，不改变行的可操作性。
4. 修复「需要处理」计数与过滤集合不同源（排除归档会话、归档工作区成员，按当前归档三态计算）。
5. 为工作区归档增加撤销/确认（尤其含 running/pending 会话时）；并在文档记录失败/误操作语义。
6. 把 `verify:align` 对齐到运行版 `0.3.0-rc.2` 的源码，或在文档中明确“仅 ASAR 人工核对”；补足工作区归档 UI 路径的行为测试。

### 8.2 之后才考虑的可选小增强（只有出现真实需求才做）

- 行/悬停只读展示宿主 Goal 阶段（blocked/paused）与阻塞原因，用于“这条会话现在卡住了”的识别；不建编辑能力、不存副本。
- 会话行显示宿主 Schedule 的活动标记（如果接管后原生行标记被遮挡造成信息缺失）；只读，不管理调度。
- 若要引入 Task 层（跨会话）、独立工作台或多窗口强一致存储：作为**新的单独项目/提案**评估，不在 `session-manager` 里自然膨胀。

### 8.3 验收

- 三条用户问题在 3 秒内可回答：需要处理（计数与行一致）、分布（工作区/子目录/优先级可扫）、继续（行点击打开会话）。
- 启用/停用本插件后：原生 `WorkspaceBrowser` 可完整回退；宿主 session/workspace/pin/archive/order 不被插件改写（除宿主 action 明确写入）；插件 5 个键的 schema 兼容/只读语义正确。
- 所有显示/筛选/计数来自同一可见集合；无死代码/死分支；宿主 0.3.0-rc.2 对齐证据和真实 UI 行为测试通过。
- 不以“再加一个视图/面板/实体”作为完成标准；以“减少选择成本和错误”为完成标准。

---

## 9. 证据索引

**外部来源（2026-12-15 读取）**

- [Building a session browser — Claude Cookbook](https://platform.claude.com/cookbook/claude-agent-sdk-05-building-a-session-browser)：会话管理是产品的另一半；行元数据、只读加载、分页、重命名/标签/fork。
- [Cursor 3.11 侧边聊天与对话搜索](https://cursor.com/cn/changelog/side-chat)：persistent side chat；本地索引 Cmd+K；项目/位置分组。
- [codex-sessions](https://pkg.go.dev/github.com/Uri2001/codex-sessions)：Last Request 列与意图识别、fuzzy 搜索。
- [Linear Method — Principles](https://linear.app/method/introduction)、[Write issues not user stories](https://linear.app/method/write-issues-not-user-stories)：短、具体、明确 outcome；最小字段；不要为工具打工。
- [Getting Things Done](https://gettingthingsdone.com/what-is-gtd/)：Capture → Clarify → Organize → Reflect → Engage。

**DSH 0.3.0-rc.2 运行版证据**（安装位置 `DSH_INSTALL_DIR` 内 `@deepseek-ai/*` 包 README/源码）

- `dsh-client-ui-workspace/README.zh.md`：原生会话列表能力全集；`src/client/contract/slots.ts`：行槽（`sidebar.session.row.*`）与 `sidebar.workspaces.session.menu.item`；行槽只给 sessionId，不能按行绑定 Session。
- `dsh-client-ui-sidebar/README.zh.md`：`sidebar.panellist` 全局面板入口；`src/client/contract/slots.ts`。
- `dsh-client-ui-session-panel/README.zh.md`：`sessionPanelActivities` 原生分栏（子智能体、共享任务、计划、交付物、Schedule）。
- `dsh-client-ui-goal/README.zh.md`、`dsh-goal/README.zh.md`：每会话一个持久 Goal（active/paused/blocked/complete，CAS，事件溯源在会话日志）。
- `dsh-tool-todo/README.zh.md`、`dsh-client-ui-agent-team/README.zh.md`、`dsh-agent-team/README.zh.md`、`dsh-timeline/README.zh.md`：Todo、Team 共享任务、Timeline 都是会话/团队范围内；不复制。
- `dsh-schedule/README.zh.md`：宿主级 Schedule（目标、规则、生命周期、历史由宿主管理）。
- `dsh-storage-domain/README.zh.md`：若未来出现插件自有跨会话数据才考虑的 host 存储；本设计**不新增**。
- 当前运行时 `cordis_inspect Runtime.getVersion()` = `0.3.0-rc.2`；相关 `@deepseek-ai/dsh-*` 包版本均为 `0.3.0-rc.2`。

**本仓库现状**

- `docs/DESIGN-0.6.0.md`：当前实现结构；`docs/REVIEW-0.6.0-design.md`：阶段 1.5 设计评审单（CONDITIONAL）；本设计是评审后的取舍结果。
