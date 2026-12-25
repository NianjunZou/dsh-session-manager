# 0.7.0 验收记录（适配 DSH 0.4.0-alpha.1）

> 状态：**静态与源码对齐 lane 全绿；真实桌面窗口已确认插件侧栏、页脚开关与配置页注册生效；
> 未在真实窗口点击「在 Finder 中打开」。**
> 分支：`feat/workspace-archive`（本记录写于 0.7.0 发布前；工作树含 0.6.2 的既有改动）。
> 日期：2026-12-25。

## 1. 环境

| 项 | 值 |
|---|---|
| DSH 运行版本 | `0.4.0-alpha.1`（`cordis_inspect` Host `Runtime.getVersion`） |
| 安装目录 | `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh` |
| profile | `desktop`（插件为 `link:` 到本仓库） |
| 插件版本 | `0.7.0`（本次发布；此前 npm 最新发布为 `0.6.1`） |
| 0.4.0-alpha.1 源码快照 | `~/deepseek-harness-0.4.0-alpha.1`（从安装版 ASAR 的各包 `src` 提取，补入 npm 的 `@deepseek-ai/dsh-client-store@0.4.0-alpha.1`） |
| 旧基线源码 | `~/deepseek-harness-0.3.0-rc.2`（git worktree，保留用于回归） |

## 2. 适配内容

| 宿主变化 | 插件改动 |
|---|---|
| `engines.dsh` 与 peer 上限 `<0.4.0-0` 拒绝 0.4.0-alpha.1 | 放宽到 `>=0.3.0-rc.1 <0.5.0-0`，同步 `package-lock.json` |
| 0.4.0 web shell 不再把 `dsh-client-ui-primitives` 当种子模块 | `dsh.client.inject` 声明 `@deepseek-ai/dsh-client-ui-primitives` 为到达边 |
| `remote.session.canOpenWorkspacePath` / `openWorkspacePath` 已移除 | 改用 `remote.desktopFiles.canOpen()` / `open({ path, action: 'reveal' })`，注入键改为 `remote:desktopFiles` |
| 对齐 lane 只认一个基线 | `RELEASE` 默认 `0.4.0-alpha.1`，可用 `DSH_RELEASE` 指定；新增 desktopFiles 契约断言 |

`WorkspaceView.path` 在 0.4.0 仍表示默认环境主目录，工作区列表、归档与排序投影未迁移。
未改动 DSH/Harness 源码或 ASAR，未写宿主存储。

## 3. 自动化结果

```bash
npm run verify
# build + node --check + 218 tests / 202 pass / 0 fail / 16 skipped + verify:contract PASS
npm run lint
# 通过（无输出）
DSH_SOURCE=$HOME/deepseek-harness-0.4.0-alpha.1 node --test test/alignment.test.js
# 16 tests / 16 pass / 0 fail
DSH_SOURCE=$HOME/deepseek-harness-0.3.0-rc.2 DSH_RELEASE=0.3.0-rc.2 node --test test/alignment.test.js
# 16 tests / 16 pass / 0 fail
```

`npm test` 未设 `DSH_SOURCE` 时 16 条 alignment 自跳过（`skipped`），不计入通过。

## 4. 运行验收（当前 desktop profile）

| 检查 | 结果 |
|---|---|
| `plugin_manager list_bundles` | `@pianner/dsh-session-manager@0.7.0` 无 `error`，`rows` 含 `dsh-session-manager`；此前为 `incompatible-version` |
| `plugin_manager list_plugins` | `include:dsh-session-manager`，`enabled=true`，`fiberPhase=active` |
| `cordis_inspect` client `Slots`：`sidebar.workspaces` | `@pianner/dsh-session-manager` priority `-2` active；内置 `Uv` priority 0 inactive（遮蔽生效） |
| `cordis_inspect` client `Slots`：`sidebar.footer.action` | `dsh-session-manager-takeover` active |
| `cordis_inspect` client `Slots`：`plugins.bundle.config` | `@pianner/dsh-session-manager` active |
| `cordis_inspect` client `Slots`：`conversation.session.header.actions` | `subagent-catalog`、`dsh-session-manager-workspace`、`dsh-session-manager-model` 均 active |
| `cordis_inspect` host `Config` | `include:dsh-session-manager` 已挂载，`status=schema` |
| 桌面窗口截图 | 侧栏为插件自绘的工作区/会话列表（工作区表头、置顶图标、分页「展开其余 N 个会话」），非原生列表 |

## 5. 未验证 / 验证缺口

| 项 | 状态 | 原因 |
|---|---|---|
| 真实窗口点击「在 Finder 中打开 / 在文件管理器中显示」 | **未实测** | 桌面窗口处于离屏/最小化状态，CUA 窗口级 `mouseMove` 返回 `NATIVE_ERROR: Accessibility resolve window ID failed`；未为验收恢复/扰动用户窗口。契约测试覆盖了 `desktopFiles.canOpen/open` 的调用与失败提示。 |
| 桌面宿主上 `desktopFiles.canOpen()` 的实际返回值 | **未直接读取** | 依赖插件运行时探测；无窗口内 JS 求值入口。 |
| 其它交互（搜索、置顶、归档、命令面板、配置保存等） | **回归靠测试** | 本轮未在真实窗口逐项点击；0.6.x 的既有测试与 0.4.0 对齐断言通过。 |
| 停用 → 原生恢复 → 重新启用 | **未实测** | 未为验收切换用户 profile 的插件开关。 |

## 6. 回滚

- 代码：`git checkout -- <本次改动的文件>` 或应用工作区备份 `tmp/dsm-before-0.7.patch` 的反向补丁。
- 运行：本机 profile 的 `link:` 指向同一目录，回退源码后重新加载即可；宿主 `workspace.json` /
  `schedule.json` 未由本插件改写，无数据迁移需要回滚。
