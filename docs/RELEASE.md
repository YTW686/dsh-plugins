# 发布与迁移指南

本仓库使用 **pnpm workspace + Changesets + npm Trusted Publishing (OIDC)** 管理多个包的协同测试与批量发布，不再需要手工在多个仓库里逐个跑 `./scripts/release.sh`。

---

## 一、一次性迁移清单

从旧的三个单仓迁过来时，只需按顺序做完下面 5 步：

1. **推送本仓库到 GitHub (`yumusb/dsh-plugins`)**

   ```bash
   cd ./dsh-plugins
   git remote add origin git@github.com:yumusb/dsh-plugins.git
   git push -u origin main
   ```

2. **手动首发 `@yumusb/dsh-plugin-kit@0.1.0`**

   npm 只能对**已经存在**的包配置 Trusted Publisher，因此底座包首版需本地手动发一次：

   ```bash
   npm login
   pnpm --filter @yumusb/dsh-plugin-kit publish --access public
   ```

3. **为 4 个包配置 npm Trusted Publisher**

   在 npmjs.com 依次打开以下 4 个包的 **Settings → Trusted Publisher → GitHub Actions**：

   - `@yumusb/dsh-plugin-kit`
   - `dsh-commandcode-plus`
   - `dsh-opencode-go-plus`
   - `dsh-opendesign-plus`

   全部填写同一组配置：

   | 字段 | 值 |
   | --- | --- |
   | Organization or user | `yumusb` |
   | Repository | `dsh-plugins` |
   | Workflow filename | `release.yml` |
   | Environment name | *(留空)* |

4. **开启 GitHub Actions 创建 PR 的权限**

   在 GitHub 仓库页面打开 **Settings → Actions → General → Workflow permissions**：
   - 选中 **Read and write permissions**
   - 勾选 **Allow GitHub Actions to create and approve pull requests**（`changesets/action` 需要用它创建 `Version Packages` PR）

5. **旧仓库收尾**

   确认新仓首轮 CI 和发版跑通后，在旧仓库（`dsh-commandcode-plus`、`dsh-opencode-go-plus`、`dsh-opendesign-plus`）的 `README.md` 顶部补充迁移说明指向 `yumusb/dsh-plugins`，并在 GitHub 设置为 Archive。

---

## 二、日常发版流程

1. 修改代码（例如只在 `packages/plugin-kit` 修一个 DSH 兼容问题，或者同时修改 `engines.dsh`）。
2. 本地全量验证：

   ```bash
   pnpm test
   pnpm pack:check
   ```

3. 生成变更记录（选择涉及的包和 bump 类型 `patch` / `minor` / `major`）：

   ```bash
   pnpm changeset
   ```

4. 提交并推到 `main`：
   - `.github/workflows/release.yml` 会自动创建或更新一个 **Version Packages** PR（统一 bump 版本号并更新各包 `CHANGELOG.md`）。
   - 合并这个 PR 后，GitHub Actions 自动以 OIDC + `--provenance` 一次性发布所有待发包的最新版本并打上对应 git tag。

---

## 三、DSH 兼容性巡检

`.github/workflows/compat-matrix.yml` 每天定时（也可在 GitHub Actions 页面手动触发 `workflow_dispatch`）把根 `devDependencies` 中的 `@deepseek-ai/dsh-*` 分别切换为 `0.2.1-rc.2`、`0.3.0-rc.2`、`latest` 及 npm 上最新发布的 RC 版本，并执行全量 `pnpm test`。
