# `@pianner/dsh-session-manager`

[![CI](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/NianjunZou/dsh-session-manager/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-informational.svg)](LICENSE)
English: [`README_EN.md`](README_EN.md)

面向 **DeepSeek Harness (DSH)** 的 Codex 风格左侧会话管理器插件（当前目标宿主 `0.4.0-rc.1`，兼容范围 `>=0.3.0-rc.1 <0.5.0-0`）。

本插件在官方 `sidebar.workspaces` 槽位上以可逆覆层方式渲染左侧会话区，不修改 DSH/Harness 源码，也不接管右侧边栏。会话列表、工作区归属、置顶、归档、排序与当前选择始终以 DSH 宿主服务为唯一真相源；停用或卸载后，官方会话区自动无损恢复。详情见 [`PLUGIN-CONTRACT.md`](PLUGIN-CONTRACT.md)。

## 核心能力

- **宿主耐久排序与工作区重排**：支持指针手势拖拽会话行、`Alt+↑/↓` 与行菜单「上移 / 下移」调用 `workspaces.insertSessionBefore` 持久化排序；支持置顶区最小后缀重排与工作区 `workspaces.insertBefore` 排序。
- **单点分层状态指示**：每行固定渲染单个官方 `StateDot`（等待输入 / 执行中 / 已完成未读 / 空闲），并将子智能体与后台任务归属汇总至悬停与无障碍文案；因客户端未提供权威失败位，不以近似代理误报红点。
- **三级视觉层级与外观配置**：置顶会话、项目会话吸顶分区带、工作区目录行与会话行严格分层；支持在插件设置页调节缩进档位（极紧凑 / 紧凑 / 标准 / 宽松 / 超宽松）、行间距与每区块默认行数（5 / 8 / 12），保存即时生效。
- **虚拟子目录与工作区投影归档**：每个工作区支持最多 20 个一级虚拟子目录，支持拖入归置与同工作区内排序；支持整组隐藏与恢复工作区（通过 `dsh-plugin:dsh-session-manager:*` 持久存储折叠、分页、子目录与视图偏好，重载不丢）。
- **清爽顶栏与「需要处理」扁平直达队列**：单行顶栏仅在存在待处理或未读会话时显示「需要处理 N」入口，点开呈现扁平无折叠队列，点击即跳转并自动展开定位；P1–P4 优先级筛选收入视图菜单并在开启时临时显示快捷清除条，同时复用原生 `Toast`、`useSectionScroller` 与 `useContextMenu`。
- **命令面板与内容搜索**：`⌘K` / `Ctrl+K` 打开统一面板，聚合本地标题/工作区匹配与宿主消息索引（优先使用 DSH `0.4.x` 流式 `sessions.searchStream`，向后回退 `0.3.x` `sessions.search`）、会话快捷操作及视图切换。
- **子智能体树与行菜单**：标题栏自绘子智能体下拉列表（展示模型与思考强度，支持直达子会话与侧栏打开）及当前模型/工作区徽标；一级行菜单提供置顶、重命名、分叉、归档与复制 Session ID，二级菜单提供路径复制及基于 `remote.desktopFiles` 的文件管理器定位。

## 兼容性与边界

- **目标宿主**：DeepSeek Harness `^0.4.0-rc.1`（`engines.dsh` 与 `@deepseek-ai/dsh-*` peer 声明 `>=0.3.0-rc.1 <0.5.0-0`，覆盖 `0.4.x` 与 `0.3.0-rc.2`）。
- **排他接管取舍**：启用期间本插件占用单值槽位 `sidebar.workspaces`，官方 `WorkspaceBrowser` 及其声明的 5 个行内/菜单子槽暂不渲染（停用即恢复）；「添加工作区」通过 `uiWorkspace.pickDirectory` 保持等价能力。
- **不提供删除与跨区迁移**：清理仅支持可逆归档，不删除会话或跨工作区移动；未提供原生未读写入接口时仅做只读投影。

## 安装与验证

- **安装**：在 DSH「插件 → 添加插件」安装 `@pianner/dsh-session-manager`，或在本地开发时选择仓库根目录并启用后重启 DSH。
- **版本与发布频道**：正式版（如 `0.8.0`）仅发布至 npm `latest` 频道，DSH 插件页默认自动识别并提示更新；仅在发布 `-rc.*` / `-beta.*` 预发布或提前适配下一代 DSH 时按需使用 `--tag next`（用户可在 DSH 插件页「版本信息」勾选「显示预发布版本」安装），正式版不常驻重复的 `next` 标签。
- **常用命令**：

```bash
npm ci
npm run build         # 从 src/client/{core,copy,styles,body}.js 构建 client/client.js
npm run check         # 执行文档/链接/防泄漏校验与完整 verify 门禁
npm run verify        # build + node --check + npm test + 插件契约检查
npm run lint          # ESLint 源码检查
DSH_SOURCE=<dsh-checkout> npm run verify:align   # 对照宿主源码核验对齐基线
```

## 文档导航

- 代理工程协作指南：[`AGENTS.md`](AGENTS.md)
- 插件边界契约：[`PLUGIN-CONTRACT.md`](PLUGIN-CONTRACT.md)
- 贡献指南：[`CONTRIBUTING.md`](CONTRIBUTING.md)
- 安全策略：[`SECURITY.md`](SECURITY.md)
- 设计文档总目录：[`docs/README.md`](docs/README.md)
  - 主设计文档：[`docs/DESIGN.md`](docs/DESIGN.md)
  - 专题一（侧栏投影与状态存储）：[`docs/design/01-sidebar-projection-and-state.md`](docs/design/01-sidebar-projection-and-state.md)
  - 专题二（子智能体树与搜索）：[`docs/design/02-subagent-tree-and-search.md`](docs/design/02-subagent-tree-and-search.md)
  - 专题三（DOM 生命周期与可逆性）：[`docs/design/03-dom-lifecycle-and-reversibility.md`](docs/design/03-dom-lifecycle-and-reversibility.md)
  - 外部契约真源：[`docs/CONTRACTS.md`](docs/CONTRACTS.md)
  - 研发合规基线：[`docs/STANDARDS.md`](docs/STANDARDS.md)
- 插件详情页：[`docs/DETAIL.md`](docs/DETAIL.md) / [`docs/DETAIL.zh.md`](docs/DETAIL.zh.md)
- 变更日志：[`CHANGELOG.md`](CHANGELOG.md)

## License

MIT — 见 [`LICENSE`](LICENSE)。
