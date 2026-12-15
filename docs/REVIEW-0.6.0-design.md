# dsh-session-manager 0.6.0 设计评审（阶段 1.5）

> 评审对象：`docs/DESIGN-0.6.0.md`、`src/client/core.js`、`src/client/body.js`、`package.json`、README/USAGE 与测试基线。
> 评审方式：只读核对（不修改实现）。工作区干净，HEAD=`730ba35`。
> 基线复跑：`npm test` = 223 tests / **208 pass / 0 fail / 15 skipped**；`npm run verify:align` = 15 tests / 12 pass / **3 fail**（`DSH_SOURCE` 默认为 `~/deepseek-harness`，实际版本 `0.2.3-alpha.4`，期望 `0.3.0-rc.2`）。

## 评审单

```text
Verdict: CONDITIONAL
Scope: dsh-session-manager 0.6.0（design doc + 当前实现 + 测试基线）
Contract delta:
  - 宿主 API/槽位：无新增或修改；仍排他占用 `sidebar.workspaces`，仍只读宿主快照并调用宿主 action。
  - 插件持久化：新增 `dsh-plugin:dsh-session-manager:archived-workspaces`（v1，host workspaceId 数组）；
    `review-later` 与 `auto-archive` 两个键停止写入（旧数据不迁移、不清理）。
  - 入口：新增命令面板（⌘K）、筛选胶囊条（需要处理 + P1–P4）、视图菜单分组方式；移除优先级独占视图、
    顶部搜索框、待回看、自动归档。
  - 安装范围：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 由 `>=0.2.3-alpha.3 <0.3.0-0`
    变为 `>=0.3.0-rc.1 <0.4.0-0`（老宿主不再加载，属有意破坏）。
Compat class: semantic（投影/交互语义）+ install-range；无 wire / source / binary 契约变更
Decision: additive + 明确抬高宿主下限；不新增第二真相源
```

**▶ L0 意图对齐：基本成立，但有一处承诺没有落到接口。** 设计意图（树 + 过滤 + 分组、不写宿主、每个动作一层入口、归档工作区整组隐藏）能映射到现有派生链与宿主调用。不一致的是：README 与设计文档承诺「工作区归档后其会话从搜索中消失」，但命令面板同时存在**第二条会话列表路径**，不经过 `computeGroups → filteredTree → displayTree`（见 P1-2）。

**▶ L1 接口面：可冻结。** 宿主契约保持只读快照 + action；`engines`/peer 范围和排他槽位都写入 `package.json` 与设计文档；无新增跨进程 wire 字段。`verify:align` 未能对 rc.2 源码跑通（环境 `DSH_SOURCE` 是 0.2.3），只能按运行版 ASAR 人工核对——这是验证缺口，不是契约失败。

**▶ L2 数据模型：可接受。** 四个命名空间键 + 一个 legacy `dsh-session-manager.priority` 有明确归属；v1 schema 对更高版本只读；孤立 workspaceId 可在恢复面板移除。待处理项是死代码与多窗口同步边界（P2-1、P2-3）。

**▶ L3 业务与状态：发现 1 个运行时 ReferenceError 与 3 个投影/状态语义缺口（P1-1 ~ P1-4）。** 这些缺口都位于 0.6.0 新增或刚重构的路径上，现有 208 个测试没有覆盖到。

**▶ L4 兼容与回退：路径成立，结论仍是 CONDITIONAL。** takeover 开关会注销占位注册、官方列表恢复；旧存储键不删不迁，重新启用插件后数据可读；但上述 P1 未修前不能把 0.6.0 标为可发布。

## P0（阻塞开工）

无。未发现宿主 API 破坏、鉴权缺失或幂等契约缺失；设计基线与「宿主拥有真相、插件只做投影」的契约方向成立。

## P1（发布/验收前必须修复）

### P1-1 点击「已归档工作区」触发未定义符号，事件处理抛错

- **证据**：`src/client/body.js:3838-3843` 的 `workspaceArchiveOpen` 分支仍调用 `setPriorityView(false)`；全仓仅此一处引用，`priorityView` 状态在优先级改过滤器时已删除，且 ESLint 配置 `no-undef: "off"`（`eslint.config.js:12`），所以 lint 不报错。
- **影响**：`onSelect('workspaceArchiveOpen')` 抛 `ReferenceError: setPriorityView is not defined`。`setWorkspaceArchiveView(value => !value)` 先于该行调用，但事件回调中途抛错，恢复面板切换的行为不可靠（是否提交取决于 React 批处理），且会留下未捕获错误；README:72-73 承诺的「取消归档 → 恢复 → 再归档」闭环在此存在缺陷。
- **要求**：移除对旧视图 setter 的引用，恢复当前单一视图状态机；并补一条契约测试真实调用 `workspaceArchiveOpen`（列出已归档工作区、恢复、再次归档）。

### P1-2 命令面板绕过了「归档工作区/归档会话」的可见性投影

- **证据**：
  - `src/client/body.js:3502-3514`：面板本地会话列表直接遍历 `Object.values(byId)`，只过滤 blank 与 subagent，**不检查** `archivedWorkspaceIds`、`archivedFilter`、优先级过滤器。
  - `src/client/body.js:4061-4067`：宿主内容索引命中直接映射为可打开行，**未做任何可见性判断**，错误还 `.catch(() => [])` 静默吞掉。
  - `docs/DESIGN-0.6.0.md:104-105` 声称「插件只对返回结果做同一套可见性判断」；`README.md:71-72` 声称归档工作区后会话从「列表、搜索…中消失」。实现与文档相反。
- **影响**（semantic）：被隐藏工作区的会话仍会出现在 ⌘K 列表和全文搜索命中中，用户可以直接打开；「归档工作区 = 整组消失」的承诺只在树视图成立。另一方面，如果产品意图是「面板是全局搜索、故意可见」，也必须改文档与验收口径——不能让两条路径各自定义可见性。
- **要求**：在投影层提供共享的可见会话集合/判定（例如复用 `computeGroups` 的隐藏成员集合与 `archivedFilter`），面板本地列表与宿主搜索结果都经过它；要么明确写清面板为全局入口并更新 README/设计文档。补契约测试：归档工作区后，⌘K 本地列表与 `sessions.search` 命中都不出现其会话。

### P1-3 「按优先级分组」丢掉了工作区身份，行操作静默失效

- **证据**：
  - `src/client/body.js:2995-3004`：`displayTree` 把行重新装进 `level:p1…` 桶时，分组对象没有 `workspaceId`（只有 `key/label/cwd/sessions`）。
  - `src/client/body.js:3678`（`renderGroup`）把 `group.workspaceId` 传给 `renderRow(sessionId, group.workspaceId, …)`；`renderRow` 在 `body.js:3383-3388` 与 `3418-3420` 用 `accountId` 推导 `scope`、`bulkActive`、`canReorder`。`SessionRow` 的指针手势以 `canReorder` 为门（`body.js:1771` 起），行菜单「上移/下移」走 `selectAction` → `move(accountId, …)`，`accountId` 为空时直接返回。
  - `README.md:51` 明确承诺按优先级分组「结构与拖拽保留」。
- **影响**：在「按优先级分组」下，行的拖拽排序、Alt+↑/↓、拖入目录、多选批量操作全部失效；行菜单里「更多操作 → 上移/下移」仍可见但点击无效果（静默 no-op）。这是交互语义回归，不是视觉偏好。
- **要求**：行的工作区身份从 `workspaceOf.get(sessionId)` 等**行自身**数据获取，不能依赖视觉分组对象；分组只负责标题与排序。补测试在 `groupBy='priority'` 下分别验证拖拽/键盘移动/批量选择/拖入目录仍到达宿主调用，或明确降级为只读模式并在 UI/文档中一致声明（不能一边展示可用菜单一边 no-op）。

### P1-4 「需要处理」计数与过滤结果来自不同集合

- **证据**：
  - `src/client/body.js:2934-2944`：`needsAttention` 遍历整个 `list.ids`，只排除 blank/subagent，**不**应用宿主 `archivedSessionIds` 与 `archivedWorkspaceIds`。
  - `src/client/core.js:545-552` 的 `isVisibleMember` 与 `573-625` 的 `computeGroups` 才决定默认过滤下哪些归档会话/归档工作区成员可见。
  - `body.js:2962-2979` 的 `filteredTree` 再拿 `needsAttentionSet` 过滤 `tree`。
- **影响**（semantic）：存在未读/等待输入的归档会话或已归档工作区中的会话时，胶囊条计数会大于过滤后可见行数；点开「需要处理」可能看到 0 行而徽标非 0。在「只看归档」过滤状态下反向也不一致。这会让用户无法信任计数徽标。
- **要求**：计数与过滤共用同一个「可见基数」集合（先应用 `archivedFilter` 与工作区归档隐藏，再按 pending/unread 计数）；补一条带归档会话/归档工作区的契约测试断言「徽标数字 == 过滤后可渲染行数」。

### P1-5 工作区归档是静默的一键隐藏，缺确认/撤销/运行中提示

- **证据**：`src/client/body.js:3659-3664` 的 `archiveWorkspace` 只做 `setWorkspaceArchived(workspaceId, true)` 与清空批量选择，不弹确认、不显示提示条、不检查该工作区是否存在 running/pending 会话；恢复入口只在视图菜单的「已归档工作区」里（`body.js:3798-3803` 一带）。设计文档只写了「当前会话所在工作区不可归档」，没有写运行中会话、误操作与撤销语义。
- **影响**（semantic/交互安全）：点击工作区表头的归档图标即可让整组连同运行中的会话从视野消失，没有 toast/undo；「从列表消失」对正在跑的任务是高风险误操作。宿主原生归档（`archive.confirm` / 已归档筛选的撤销）已证明这类清出动作需要护栏。
- **要求**：至少给出即时提示条 + 撤销动作；若工作区包含 running/pending 会话则确认（或禁止并说明）。把这条写入设计文档的「状态迁移与失败/误操作语义」，并补测试。

### P1-6 测试基线给了虚假安全感：关键路径未覆盖，对齐测试实际红灯

- **证据**：
  - `test/contract.test.js` 中没有任何 `workspaceArchive` / `archiveWorkspace` / `onArchive` / `setWorkspaceArchived` / `workspaceArchiveOpen` 用例（grep 零命中）；工作区归档只有 core 纯函数测试（`test/core.test.js:828` 起）与命名空间键断言（`test/plugin.test.js:89`）。
  - 因此 P1-1 的未定义符号在 `npm test` 208 pass 下未被发现；`test/plugin.test.js` 的大量断言是源码正则（约 212 处），只证明「字符串存在」，不证明分支可执行。
  - `npm run verify:align` 当前 3 fail（预期 0.3.0-rc.2，实际 `DSH_SOURCE` 0.2.3-alpha.4）；`docs/DESIGN-0.6.0.md:3` 写「对齐 dsh-v0.3.0-rc.2」，与 `docs/DESIGN-0.6.0.md:222-223` 的缺口声明自相矛盾。
- **要求**：先补行为级契约测试（菜单分支、面板可见性、优先级分组的拖拽/批量、attention 计数一致、归档恢复闭环）；把 `verify:align` 在正确 0.3.0-rc.2 源码上跑绿或把文档改为「目标对齐、尚未验证」；发布单以「行为测试 + 运行态验收」为准，不以源码断言数量为准。

## P2（可接受，记录）

### P2-1 死代码与文档漂移

- `src/client/core.js:1984` 的 `buildSearchNodes` 及 `sanitizeQuery`/`normalizeSearchText`/`searchTerms` 只在 `test/core.test.js` 被调用，生产 `body.js` 已不再使用；设计文档 `DESIGN-0.6.0.md:47,52-54` 仍把「搜索投影」列为 core 职责。这会让人误以为搜索走统一投影，实际是面板另一条路径（见 P1-2）。
- `src/client/core.js:1717-1727` 的 `locateSession` 还保留 `priorityLevels`/`priorityView` 分支，调用方已不再传这些参数。
- `README.md:104` 写「归档三态与视图切换都在命令面板里」，实际归档三态与分组在视图菜单，面板只有 4 条命令；`DESIGN-0.6.0.md:104` 写「归档工作区在 `computeGroups` 之前被剔除」，实际是在 `computeGroups` 内部判断（`core.js:580-625`）。
- **处理**：删除或接入死代码，更新 README/设计文档；死代码留着会让后续维护者以为存在两条可用的搜索/优先级路径。

### P2-2 命令面板搜索失败被吞成「无结果」

- `body.js:4061-4067` 的 `searchSessions(...).catch(() => [])` 让索引不可用、权限错误或超时与「没有命中」表现完全相同；设计文档仅在边界里写「静默降级」，没有提示。按设计评审口径，未定义的失败语义属于缺口；至少区分「仅本地匹配」与「查询失败」。

### P2-3 只有虚拟目录有跨窗口存储同步

- `body.js:4592-4598` 只监听 `storage` 事件的 `FOLDER_KEY`；`archived-workspaces`（以及 legacy priority）没有同等同步。多窗口同时打开时，另一个窗口的隐藏/恢复状态在刷新前可能保持旧值（由代码结构推断，未实测）。需明确「多窗口是否支持」；若支持，为归档工作区补同步或说明刷新语义。

### P2-4 接管排他槽位的长期耦合（已接受风险，建议写 ADR）

- 设计正确地在 `sidebar.workspaces` 上做单占位接管并保留 takeover 回退；但 0.3.0 原生已有搜索/置顶/归档/重命名/分叉，本插件仍在自绘这些入口。每次 DSH 升级（当前锁定 `>=0.3.0-rc.1 <0.4.0-0`）都要人工核对槽位与客户端组件。现有文档承认「接管即重画」，建议补一份 ADR：哪些能力未来迁回原生、哪些必须留在插件，避免下次升级重复返工。

### P2-5 优先级使用非命名空间 legacy 键

- `dsh-session-manager.priority` 未按 `dsh-plugin:<id>:` 命名空间化；`PLUGIN-CONTRACT.md` 明确把它列为遗留例外。可接受，但应在发布说明中给出保留/迁移期限，避免新键与旧键长期并存。

## 值得保留的设计（评审确认）

1. **宿主所有权边界清楚**：`computeGroups`/`buildSearchNodes` 读宿主快照，写操作全部经 `ctx.uiWorkspace`/`ctx.sessions`；停用插件宿主数据不变。
2. **派生分层**：core 纯函数（无 DOM/React/宿主全局）+ body 视图与注入面分离；避免把业务规则散落在组件事件里。
3. **版本化插件存储**：`readArchivedWorkspaces`/`readFolderState` 对未知更高 schema 只读；孤立 workspaceId 可恢复，不需要手改存储。
4. **可回退的接管**：takeover 关闭注销 slot 注册，官方列表原样回来；这是「影响半径最小化」的正确做法。
5. **过滤/分组模型方向正确**：同一棵树上的过滤器 + 分组方式，比独占视图更易组合；修复 P1-2/P1-3/P1-4 后，这一模型可以成为插件的稳定核心。

## Open questions（每条一句话，期望作者一句话回答）

1. 命令面板是「全局命令入口，故意包含已归档/已隐藏会话」，还是必须遵守工作区归档/归档筛选的可见性承诺？
2. 「按优先级分组」必须保留拖拽/批量/行菜单移动，还是允许作为只读呈现方式（若只读，菜单为何仍显示上移/下移）？
3. 隐藏含 running/pending 会话的工作区时，选择「确认后隐藏」还是「一键隐藏 + 撤销 toast」？

## Verification gap

- 未做设计评审阶段的代码修改与修复验证；以上 P1 均为只读代码证据，其中 P1-1 可由一次点击复现、P1-2/P1-3/P1-4 由代码路径推断且缺对应测试。
- `verify:align` 未能在 0.3.0-rc.2 源码上通过（当前环境 `DSH_SOURCE` 是 0.2.3-alpha.4，3 fail）；UI 未做浏览器级自动化。
- 多窗口同步（P2-3）为代码结构推断，未在两窗口实测。

## Frozen contract（若 P1 修复后冻结）

- **宿主读写边界**：会话/工作区/置顶/归档/顺序只读快照；写只经宿主 action（`archiveSession`、`unarchiveSession`、`pinSession`、`unpinSession`、`rename`、`forkSession`、`insertSessionBefore`、`insertBefore`、`insertWorkspaceBefore` 等）。任何新写操作不得直写宿主存储。
- **插件持久化**：`dsh-plugin:dsh-session-manager:folders` v1、`dsh-plugin:dsh-session-manager:archived-workspaces` v1、`dsh-plugin:dsh-session-manager:takeover`、`dsh-plugin:dsh-session-manager:resume-hint`、legacy `dsh-session-manager.priority`；未知更高版本只读，cleanup 不删用户键。
- **槽位与版本**：排他占位 `sidebar.workspaces`；`engines.dsh` 与 peer 范围 `>=0.3.0-rc.1 <0.4.0-0`；takeover 关闭必须注销注册、恢复官方列表。
- **投影不变量（需修复后成立）**：树视图/面板列表/宿主搜索命中共享同一可见性判定；优先级分组保留行的工作区身份与可执行动作；attention 计数来自同一可见基数。
