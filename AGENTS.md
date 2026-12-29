---
id: dsh-session-manager-agents-guide
title: 'AGENTS.md — @pianner/dsh-session-manager 工程协作指南'
status: active
version: 0.7.1
audience: [agent, human]
source_of_truth: true
updated: 2026-12-29
---

# AGENTS.md — `@pianner/dsh-session-manager`

> 本文档为面向 AI 编程代理与开发者的**机器优先工程边界与文档路由指南**。完整系统设计见 [docs/DESIGN.md](docs/DESIGN.md)，文档地图见 [docs/README.md](docs/README.md)。

---

## 1. 运行环境与常用命令

- **技术栈**：ESM（`"type": "module"`），Node.js `>=20`（运行测试；DSH 运行时推荐 `>=22.19`），客户端单文件生成物 `client/client.js` 由 `scripts/build-client.mjs` 从 `src/client/{core,body}.js` 拼接生成。
- **目标宿主**：DeepSeek Harness `>=0.3.0-rc.1 <0.5.0-0`（以 `0.4.0-rc.1` 为当前对齐基线，保留 `0.3.0-rc.2` 兼容）。
- **常用命令**：
  - 安装开发依赖：`npm ci`
  - 构建浏览器产物：`npm run build`
  - 代码规范检查：`npm run lint`
  - 完整自动化检查（构建、JS 语法、单测、插件契约）：`npm run verify`
  - 文档、链接、防泄漏与全套校验门禁：`npm run check`
  - 仅运行单元测试：`npm test`
  - 按宿主源码对齐校验：`DSH_SOURCE=<dsh-checkout> npm run verify:align`

---

## 2. 按需文档路由（单一真相源原则）

每类事实仅维护于所属层级，避免跨文档重复叙述：

1. **全局架构、目标/非目标、核心不变量、安全模型与 ADR**：[docs/DESIGN.md](docs/DESIGN.md)
2. **专题一：左侧栏投影模型、虚拟子目录、工作区归档与存储契约**：[docs/design/01-sidebar-projection-and-state.md](docs/design/01-sidebar-projection-and-state.md)
3. **专题二：状态点聚合、子智能体层级树与流式内容搜索**：[docs/design/02-subagent-tree-and-search.md](docs/design/02-subagent-tree-and-search.md)
4. **专题三：排他槽位接管、DOM 标记生命周期与停用可逆性**：[docs/design/03-dom-lifecycle-and-reversibility.md](docs/design/03-dom-lifecycle-and-reversibility.md)
5. **DSH 宿主外部契约真源**：[docs/CONTRACTS.md](docs/CONTRACTS.md)
6. **研发合规基线、文档写作约束与 DoR/DoD 门禁**：[docs/STANDARDS.md](docs/STANDARDS.md)
7. **宿主边界契约、安全策略与插件详情页**：[PLUGIN-CONTRACT.md](PLUGIN-CONTRACT.md)、[SECURITY.md](SECURITY.md)、[docs/DETAIL.md](docs/DETAIL.md) / [docs/DETAIL.zh.md](docs/DETAIL.zh.md)

---

## 3. 工程红线（Boundaries）

### Always（必须遵守）
- 修改 `src/client/*` 后 **MUST** 运行 `npm run build` 重新生成 `client/client.js`，并确保 `npm run verify` 与 `npm run check` 全部通过。
- `src/client/core.js` **MUST** 保持纯函数与无 `import` 语法，仅以 `export function` / `export const` 导出（满足 `build-client.mjs` 单文件内联契约）。
- 所有插件副作用（槽位注册、样式注入、事件监听、定时器）**MUST** 挂入 `ctx.effect` 并返回完整清理函数；插件自有 DOM 与 `<style>` **MUST** 携带 `data-dsh-session-manager` 标记并在卸载时彻底移除。
- 插件本地持久化 **MUST** 使用带版本化 schema 的 `dsh-plugin:dsh-session-manager:*` 命名空间（保留既有历史键 `dsh-session-manager.priority`），高版本 schema 一律只读不写；新增持久化键 **MUST** 同步更新契约测试与文档。
- 宿主数据（会话、工作区、置顶、归档、排序、当前选择）**MUST** 仅通过 DSH 宿主服务读写，绝不自建第二份真相源。

### Ask First（先确认再动）
- 新增运行时 npm 依赖，或修改 `package.json` 中的 `engines.dsh` / `peerDependencies` 兼容范围。
- 变更持久化存储键集合、schema 版本升级或调整宿主 `Config` 暴露项。
- 接管新的宿主槽位或改变对原生 `sidebar.workspaces` 子槽的遮蔽行为。

### Never（绝对禁止）
- **禁止**直接手工修改 `client/client.js` 生成物，或修改 DSH/Harness 源码与 ASAR。
- **禁止**在 `cleanup()` / `dispose()` 中删除或改写宿主数据或插件持久化的用户整理数据（子目录、归档工作区、优先级）。
- **禁止**在文档中保留过时版本标签、过程态流水账或重复兄弟文档规约；统一使用相对路径 Markdown 链接。
- **禁止**在仓库提交 `docs/archive/` 临时草稿、本机绝对家目录路径、私网 IP、内部构建哈希或凭据令牌。

---

## 4. Git 提交与文档同步规范

- 使用作者个人 Git 身份与 Conventional Commits（`type(scope): imperative summary`），不直接向 `main` 强推或提交未验证代码。
- 架构、契约或公共行为变更 **MUST** 同步更新 [docs/DESIGN.md](docs/DESIGN.md)、对应 `docs/design/*.md`、[docs/CONTRACTS.md](docs/CONTRACTS.md)、[docs/DETAIL.md](docs/DETAIL.md)、[docs/DETAIL.zh.md](docs/DETAIL.zh.md) 与 [CHANGELOG.md](CHANGELOG.md)。
