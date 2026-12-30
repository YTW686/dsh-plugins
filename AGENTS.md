# 仓库协作规则（AI 必读）

> 适用仓库：`YTW686/dsh-plugins`（上游 `yumusb/dsh-plugins` 的个人 fork，非官方）。
> 无论换用哪个 AI、哪个会话，在本仓库做任何优化、修复或发版前，必须先完整阅读本文件，并遵守 `docs/MAINTAINING.zh.md` 里的不变量。

## 0. 工作方式与署名

- **先讨论、后执行**：先只读排查，给出不超过 10 行的方案卡（目标 / 做法 / 会改哪些文件 / 怎么验证 / 风险），等用户明确确认后才写文件、装包、提交或推送；方案扩大或变化要重新确认。
- **保留上游署名**：根 README 的“基于 yumusb/dsh-plugins 的个人 fork、非官方版本、MIT 许可”说明、GitHub 仓库 About 的 fork 来源描述与 Homepage（指向上游仓库）都不得删除或弱化。
- **只推 `origin`**（`YTW686/dsh-plugins` 的 `main` 或功能分支）；`upstream`（`yumusb/dsh-plugins`）只读，绝不推送。
- **不要用上游 npm 版覆盖本 fork**（会丢掉多账号账号池等 fork 增强）；本 fork 默认不向 npm 发布。
- 本 fork 目前只增强了 `dsh-opendesign-plus`；不要顺手改其他插件的版本声明或发布配置，除非用户明确要求。

## 1. 本地发布包：按「包名 / 版本号」归档（强制）

所有本地打包产物必须放在仓库根 `artifacts/`（已被 `.gitignore` 忽略，不入库），结构固定为：

~~~
artifacts/
  packages/<包目录名>/<版本号>/
    <包名>-<版本号>.tgz
    SHA256.txt
    metadata.json
  backups/<备份说明>/
~~~

- `<包目录名>`：npm 包名去掉 scope。`@yumusb/dsh-plugin-kit` → `dsh-plugin-kit`；无 scope 的包名不变，例如 `dsh-opendesign-plus`、`dsh-commandcode-plus`、`dsh-opencode-go-plus`。
- `<版本号>`：与 `package.json` 的 `version` 完全一致，不带 `v` 前缀。
- **禁止**把 `.tgz` 直接放在 `artifacts/` 根目录、`artifacts/packages/` 根目录或任何其他位置；禁止用别的名字或大小写建目录。
- 每个版本目录必须有三个文件：
  1. `<包名>-<版本号>.tgz`：`pnpm pack` 原生产物；
  2. `SHA256.txt`：一行 `<64 位小写 sha256><两个空格><tgz 文件名>`（与 `sha256sum -c` 格式一致）；
  3. `metadata.json`（UTF-8，2 空格缩进），示例：

     ~~~json
     {
       "schemaVersion": 1,
       "name": "dsh-opendesign-plus",
       "version": "0.5.1",
       "tarball": "dsh-opendesign-plus-0.5.1.tgz",
       "sha256": "1206ecab309dc3d74cfb5b5e6e07326298de28916c7ff2994ff5bfc252d4d819",
       "sizeBytes": 80139,
       "engines": { "node": ">=22.19.0", "dsh": ">=0.1.0-rc.8 <0.5.0-0" },
       "sourceCommit": "a980903aed01f57ce0615fc9b7edeebfbf557acf",
       "packedAt": "2026-12-24T16:59:34+08:00",
       "archivedAt": "2026-12-24T17:21:41+08:00"
     }
     ~~~

     - `engines` 取自 tgz 内 `package/package.json` 的 `engines` 原值；历史包的旧范围照实记录，不得改成新范围。
     - `sourceCommit` 是打包内容对应的 git commit 全哈希；确实无法确认的历史包写 `null`，不要猜测。
     - `packedAt` / `archivedAt` 用 ISO 8601 带 `+08:00` 时区。
- **版本目录只增不改**：已经归档的 `<版本号>/` 及其中的 tgz、`SHA256.txt`、`metadata.json` 一律不得覆盖、改名、删除或重新打包覆盖。要修正已发布版本的问题就升一个新的版本号再归档；发现旧版本目录内容与哈希不符时停下来报告用户，不要自行修复。
- `artifacts/backups/` 只放 profile 备份等非发布包数据，不要和 `packages/` 混放。
- `artifacts/` 永远不提交、不强制 `git add -f`，也不上传到 Git 仓库；需要上传 GitHub Release 附件时再用版本目录里的 tgz，且上传前要经用户确认。

## 2. 每次更新 / 发版的固定顺序（全部做完才算完成）

1. **确认基线**：要运行的 DSH 版本、目标包当前版本、fork 与 `origin/main` 的同步状态。涉及 DSH 兼容升级时，先读安装目录 `@deepseek-ai/dsh/docs/upgrade-guide/README.md` 中从旧版本到目标版本之间的指南，并核对插件实际用到的 API；`engines.dsh` 写法见 `dsh-doc/references/dsh-version.md`（运行版本必须被声明的 semver 范围接受，DSH 用 `includePrerelease: true` 判定）。
2. **改代码与文档**：修改代码/清单，按语义化版本升 `package.json` 的 `version`，同步 `CHANGELOG.md`、README / DETAIL 的兼容范围与版本号；新增行为补回归测试。
3. **全量测试**：`pnpm -r test` 全部通过。
4. **提交并推送**：在功能分支或 `main` 提交（说明变更与验证），推送到 `origin`；不要推 `upstream`。若先打包后提交，`metadata.json` 的 `sourceCommit` 必须记录与打包内容一致的提交哈希。
5. **打包并归档**：按第 1 节放到 `artifacts/packages/<包目录名>/<版本号>/`，生成 `SHA256.txt` 与 `metadata.json`，并核对 tgz 哈希、大小、文件名三者一致。
6. **本地安装验证**：用 DSH 的 `plugin_manager`（`action: "install_bundle"`，`target` 指向**版本目录里的新 tgz 路径**）安装到 desktop profile。不要手改 profile 的 `package.json` / lockfile，也不要运行 `dsh plugin add`（会装上游 npm 单账号版）。旧平铺路径已废弃，不要使用。
7. **确认生效**：用 `plugin_manager` 的 `list_bundles` / `list_plugins` 验证版本正确、无 `error`、`rows` 存在、插件行 `fiberPhase` 为 `active`；安装目录 `lib/*.js` 与源码 SHA-256 一致；再请用户在界面确认插件卡片、侧边栏和命令。
8. **回滚 / 换版本**：直接安装目标版本目录里的 tgz（`artifacts/packages/<包目录名>/<旧版本号>/...`），不要改动任何已归档版本目录的内容。

## 3. 当前已归档的本地包

| 包 | 版本 | 归档路径（相对仓库根） | 说明 |
| --- | --- | --- | --- |
| `dsh-opendesign-plus` | 0.5.0 | `artifacts/packages/dsh-opendesign-plus/0.5.0/` | 多账号账号池版本；历史包，`sourceCommit` 为 `null`；`engines.dsh` 仍是旧范围 `>=0.1.0-rc.8 <0.4.0-0` |
| `dsh-opendesign-plus` | 0.5.1 | `artifacts/packages/dsh-opendesign-plus/0.5.1/` | DSH 0.4 兼容修复；历史安装来源 |
| `dsh-opendesign-plus` | 0.6.0 | `artifacts/packages/dsh-opendesign-plus/0.6.0/` | 同步上游 0.5.0（国际站/国内站区域支持）+ 按区域多账号账号池；当前 desktop profile 安装来源 |

其他包（`dsh-commandcode-plus`、`dsh-opencode-go-plus`、`dsh-plugin-kit`）尚未在本机打包归档；第一次打包时按同一规则建立 `artifacts/packages/<包目录名>/<版本号>/`。

## 4. 参考文档

- `docs/MAINTAINING.zh.md`：不变量、代码地图、测试地图、发布与回滚细节。
- `docs/RELEASE.md`：上游的 npm Trusted Publishing 流程，属于上游 `yumusb`；个人 fork 默认不向 npm 发布。
- `.github/workflows/compat-matrix.yml`：上游的 DSH 兼容性巡检。
