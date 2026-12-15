# 发布与发版指南

本仓库使用 **pnpm workspace + Changesets + npm Trusted Publishing (OIDC)** 管理多个包的协同测试与批量发布，无需在多个仓库中手动发布。

---

## 一、日常发版流程

1. 修改代码（例如在 `packages/plugin-kit` 统一修复 DSH 兼容问题，或更新插件逻辑与文档）。
2. 本地全量验证：

   ```bash
   CI=true pnpm test
   CI=true pnpm pack:check
   ```

3. 生成变更记录（选择涉及的包和 bump 类型 `patch` / `minor` / `major`）：

   ```bash
   pnpm changeset
   ```

4. 提交并推送到 `main`：
   - `.github/workflows/release.yml` 会自动创建或更新一个 **Version Packages** PR（统一升级版本号并更新各包 `CHANGELOG.md`）。
   - 合并该 PR 后，GitHub Actions 自动通过 OIDC Trusted Publishing（`--provenance`）发布全部待发包并打上 git tag，同时自动触发 `npmmirror` 同步。

---

## 二、npm Trusted Publisher 配置说明

4 个包均在 npmjs.com 配置了 GitHub Actions OIDC Trusted Publisher（无需长期 npm token）：

- `@yumusb/dsh-plugin-kit`
- `dsh-commandcode-plus`
- `dsh-opencode-go-plus`
- `dsh-opendesign-plus`

对应配置：

| 字段 | 值 |
| --- | --- |
| Organization or user | `yumusb` |
| Repository | `dsh-plugins` |
| Workflow filename | `release.yml` |
| Environment name | *(留空)* |

GitHub 仓库 **Settings → Actions → General → Workflow permissions** 需保持：
- **Read and write permissions**
- **Allow GitHub Actions to create and approve pull requests**

---

## 三、DSH 兼容性巡检

`.github/workflows/compat-matrix.yml` 每天定时（也可通过 `workflow_dispatch` 手动触发）将根 `devDependencies` 中的 `@deepseek-ai/dsh-*` 切换至目标预发布版本及 `latest` 后执行全量 `pnpm test`，第一时间发现宿主破坏性变更。
