---
id: dsh-session-manager-standards
title: '研发合规基线、文档规范与迭代升级 SOP'
status: active
version: 0.8.0
target_host: 'DeepSeek Harness >=0.3.0-rc.1 <0.5.0-0'
updated: 2026-12-30
---

# 研发合规基线、文档规范与迭代升级 SOP

> 返回 [文档总目录](README.md) ｜ 主设计文档：[DESIGN.md](DESIGN.md) ｜ 外部契约：[CONTRACTS.md](CONTRACTS.md)

本文档定义 `@pianner/dsh-session-manager` 的 **DSH 插件合规基线、文档规范与变更/升级门禁（DoR / DoD）**。

---

## 1. DSH 插件合规基线

1. **宿主单真源与覆层边界**：仅在 `sidebar.workspaces` 与指定头/尾槽位提供投影与动作转发；不修改 DSH/Harness 源码或 ASAR。
2. **完整生命周期与可逆标记**：所有 DOM/样式/监听注册在 `ctx.effect` 中并携带 `data-dsh-session-manager` 标记，停用时全部清除且保留宿主及用户耐久整理数据。
3. **版本化命名空间存储**：新增插件持久化键必须归属 `dsh-plugin:dsh-session-manager:` 并具备版本字段与高版本只读回退，同步更新测试断言。
4. **单文件生成物一致性**：`client/client.js` 随代码入库以便消费者免构建安装；`src/client/*` 变更后须重新运行 `npm run build`。

---

## 2. 文档分层与质量规范

1. **单一归属原则（One Home Per Fact）**：全局架构与 ADR 归 [DESIGN.md](DESIGN.md)，子系统状态机与约束归 `docs/design/*.md`，宿主契约归 [CONTRACTS.md](CONTRACTS.md)，代理操作红线归 [AGENTS.md](../AGENTS.md)。
2. **反 Slop 与现在时态**：文档仅描述当前已落地系统行为，不保留版本过程态标题（如 `0.1.7 状态取舍`、`开发中`）或验收流水账；变更历史统一沉淀于 [CHANGELOG.md](../CHANGELOG.md)。
3. **防泄漏与相对链接**：严禁出现 `docs/archive/`、本机绝对家目录路径、私网 IP、内部构建哈希或凭据；跨文档链接统一使用相对路径并经 [scripts/check.mjs](../scripts/check.mjs) 校验。

---

## 3. 变更门禁（DoR / DoD）

### 开发前（DoR）
- 变更持久化键集合、宿主兼容范围或 `dsh.client.inject` 前，先核对 [PLUGIN-CONTRACT.md](../PLUGIN-CONTRACT.md) 与 [CONTRACTS.md](CONTRACTS.md)。
- 确认纯规则改动落在 `src/client/core.js` 且不引入 `import` 或 DOM API。

### 交付前（DoD）
- 运行 `npm run lint`（零告警/报错）、`npm run check`（文档、链接、防泄漏 + 完整 `npm run verify` 含 `build`、`node --check`、全部单测与 `check-plugin-contract.mjs`）及 `git diff --check`。
- 同步更新对应文档、[DETAIL.md](DETAIL.md) / [DETAIL.zh.md](DETAIL.zh.md) 与 [CHANGELOG.md](../CHANGELOG.md)。

---

## 4. DSH 升级 SOP

1. 使用 `DSH_SOURCE=<dsh-checkout> npm run verify:align` 核验目标 DSH 版本下的槽位、图标、`Menu` 与服务 API 签名。
2. 同范围兼容调整只需复跑对齐验证与回归测试；跨 minor 线需先更新 [CONTRACTS.md](CONTRACTS.md) 与 `package.json` 中的 `engines.dsh` / `peerDependencies` 范围，并递增版本号发布。
3. **npm 发布频道约定**：正式稳定版仅发布至 `latest`（`npm publish --registry=https://registry.npmjs.org/ --access=public --tag latest`）；仅在发布带 SemVer 预发布后缀的版本（`-rc.*` / `-beta.*` / `-alpha.*`）时按需使用 `--tag next`（或 `--tag alpha`），供 DSH 插件页「显示预发布版本」检验，避免在正式版上常驻易过期的重复 `next` 标签。
