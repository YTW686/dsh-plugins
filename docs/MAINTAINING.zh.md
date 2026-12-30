# 维护与开发习惯

> 适用于本仓库（`YTW686/dsh-plugins`，个人 fork）中的 `packages/opendesign-plus`。
> 目标：让后续每次优化都能安全地开发、测试、发布和回滚。最后更新：`0.6.0`。
>
> **仓库级 AI 强制规则见根目录 [AGENTS.md](../AGENTS.md)**：本地发布包必须按 `artifacts/packages/<包目录名>/<版本号>/` 归档，版本目录只增不改。

## 1. 基本原则

- 这是个人 fork，不是上游官方仓库；README 必须保留上游署名、MIT 许可和“非官方”说明。
- `main` 永远保持可安装、可运行、测试通过；新功能先在 `feat/...` 或 `fix/...` 分支开发。
- 先保证旧单账号用户无感升级，再谈新功能；任何凭据格式、配置字段或默认行为变化都要写迁移方案。
- README 说明“现在是什么、怎么安装、怎么用”；CHANGELOG 记录“每个版本改了什么”；GitHub Release 记录“这个版本发布什么”。
- 文档和代码一起提交：行为变了而文档没变，视为改动未完成。

## 2. 分支与发布模型

| 分支 / 位置 | 用途 |
| --- | --- |
| `main` | 稳定分支，也是 GitHub 默认首页；根 README 显示这里的内容 |
| `feat/opendesign-plus-*` | 新功能；测试通过后合入 `main` |
| `fix/opendesign-plus-*` | 缺陷修复；同样合入 `main` |
| `upstream` remote | 只读同步原作者 `yumusb/dsh-plugins`，不要向上游推送 |

推荐流程：

```powershell
git status -sb
git switch main
git pull --ff-only
git switch -c feat/opendesign-plus-你的改动
# 开发、补测试、更新文档
pnpm -r test
git add <改动文件>
git commit -m "feat(opendesign-plus): 简短说明"
git push -u origin feat/opendesign-plus-你的改动
# 合并回 main（快进或合并提交均可，禁止强推 main）
git switch main
git merge --ff-only feat/opendesign-plus-你的改动
git push origin main
```

## 3. 代码地图与职责

| 文件 | 职责 |
| --- | --- |
| `packages/opendesign-plus/lib/accounts.js` | 按地区账号注册表（`accounts` / `cnAccounts`）、账号 id 与凭据引用生成、每个地区的 `legacy` 迁移、初始化标志语义、登录 upsert、安全的前端视图 |
| `packages/opendesign-plus/lib/pool.js` | 自动/手动选号、会话粘性、失败分类与冷却、额度耗尽判断、`streamWithFailover` 首块前故障转移（每个地区独立 pool 实例） |
| `packages/opendesign-plus/lib/regions.js` | 国际站 / 国内站地区定义、默认网关、控制面地址和凭据引用辅助 |
| `packages/opendesign-plus/lib/config-schema.js` | 配置默认值与校验：`region`、两地区 baseURL、`models`/`cnModels`、`accounts`/`cnAccounts` 及两套路由字段 |
| `packages/opendesign-plus/lib/adapter.js` | 读取当前地区的有效配置；每次尝试解析该账号的运行时密钥；调用当前地区 pool；把配额提示、目录资格和失败转移交给 pool |
| `packages/opendesign-plus/lib/index.js` | 宿主路由：地区切换、按地区/账号的登录与移除、账号管理、目录并集、额度与重置卡、聊天命令；所有缓存按 `region + accountId` 隔离 |
| `packages/opendesign-plus/lib/reset-cards.js` | 重置卡列表/使用/结算，请求按地区走对应控制面；待结算文件按地区 + 账号隔离；兼容旧 global 文件与上游 0.5.0 的国内站待结算记录 |
| `packages/opendesign-plus/lib/client.js` | 手写的设置卡片与侧边栏 bundle；地区选择器 + 当前地区账号池 UI；侧边栏按地区展示账号；字典中英文键保持一致 |
| `packages/opendesign-plus/lib/auth.js` / `catalog.js` / `usage.js` | 上游 0.5.0 的地区感知认证、目录、额度实现；调用时必须传当前 `region`（或对应的 `baseURL`） |
| `packages/opendesign-plus/docs/DETAIL*.md` | 插件详情页本地化文档，随 npm 包发布，用户可见行为变化时同步更新 |
| `packages/opendesign-plus/README*.md` | 包级中英文说明；根 README 是 fork 首页 |

## 4. 必须守住的不变量

修改相关代码前先读这一节；违反任意一条都需要重新设计并先讨论。

1. **密钥只存 DSH 凭据服务**：配置、日志、错误、HTTP 响应只允许出现引用名和 `*Configured` 布尔值，绝不出现密钥值。
2. **旧账号兼容**：每个地区的 `legacy` 账号都沿用原引用。国际站使用 `OPENDESIGN_RUNTIME_KEY`（或自定义旧 `apiKeyEnv`）与 `OPENDESIGN_CONTROL_KEY`，继续拥有旧 `reset-pending.json`；国内站使用 `OPENDESIGN_CN_RUNTIME_KEY` 与 `OPENDESIGN_CN_CONTROL_KEY`。上游 0.5.0 的单账号迁移时不得要求重新登录。
3. **地区 + 账号隔离**：额度缓存、目录缓存、健康冷却、会话粘性、登录目标、重置卡待结算记录都必须按 `region + accountId` 隔离；移除账号只清该账号的凭据与状态。国际站与国内站不共享账号池、不跨地区选号或故障转移。
4. **重置卡不可逆**：永不自动消耗；必须显式传 `accountId` 并在确认框写明账号；有待结算操作时拒绝移除该账号。待结算记录按地区和账号分别保存，同时兼容旧 global 文件与上游 0.5.0 写入旧文件的国内站记录。
5. **故障转移边界**：只在尚未向 DSH 输出任何 `text`、`reasoning`、`tool-call` 增量前换号。`usage` 和 `finish` 可以缓冲；一旦 `committed`，失败直接抛出或原样透传，不能拼接两个账号的输出。
6. **请求级错误不换号**：`INVALID_REQUEST`、`CONTEXT_WINDOW_EXCEEDED`、`ABORTED`、数据策略等请求级错误在所有账号上结果相同，不重试其他账号，也不给账号记冷却。
7. **手动模式严格固定**：只返回当前地区的 `activeAccountId` / `cnActiveAccountId` 对应的启用账号，不自动换号，也不为选号读取额度；为空时才回退到当前地区第一个启用账号。
8. **自动模式优先级**：当前地区的 `accounts` / `cnAccounts` 数组顺序就是优先级；会话通过 `sessionId` 在当前地区内粘住；额度窗口剩余为 0、处于冷却或套餐目录不含当前模型时跳过。未知额度保持可用，由运行时错误兜底。
9. **`showUsage: false` 的边界**：仍关闭卡片和侧边栏的 UI 额度读取及后台轮询，但自动选号允许按需读取额度提示（60 秒缓存、超时上限 4 秒）；这一点必须保持文档同步。
10. **初始化标志语义**：`accountsInitialized` / `cnAccountsInitialized` 为 `false` 且对应列表为空表示尚未迁移的旧单账号；为 `true` 且为空表示用户主动移除了该地区最后一个账号，不能凭空复活 `legacy`。
11. **数组第一项是旧字段投影**：国际站的 `accountEmail` / `workspaceId`、国内站的 `cnAccountEmail` / `cnWorkspaceId`、旧接口顶层 `quota`、默认重置卡目标都跟随当前地区第一项；重排或移除后要同步更新。
12. **地区切换语义**：切换 `region` 时要保存旧地区 `baseURL`（`globalBaseURL` / `cnBaseURL`）、恢复新地区 baseURL、取消进行中的登录、清空并刷新当前地区的模型目录与额度缓存；不得改动另一地区的账号列表、凭据或待结算记录。所有认证/目录/额度/重置卡请求必须携带当前地区，并使用该地区控制面与网关。
13. **手写客户端约束**：`lib/client.js` 没有单独构建步骤。字典中英文键必须一致且无未使用键；测试会按 hook 顺序注入状态，新 hook 只能追加，不能插到已有 hook 前面；带生成标记的 CSS 不要手改，主题变化用 `pnpm sync:ui`。

## 5. 常规开发流程

1. **先确认基线和分支**：`git status -sb`，必要时 `git fetch upstream` 并同步。
2. **先写会失败的测试**（推荐）：账号/选号是纯函数，优先在 `test/accounts.test.js`、`test/pool.test.js` 覆盖；路由集成写 `test/multi-account.test.js`；客户端写 `test/client.test.js`。
3. **实现最小改动**：不要把与需求无关的重构混进同一提交。
4. **运行相关测试，再运行全量**：
   ```powershell
   cd packages/opendesign-plus
   node --test test/pool.test.js
   pnpm test
   cd ../..
   pnpm -r test
   ```
5. **检查差异**：`git diff --check`、`git diff --stat`，确认没有调试输出、真实密钥、机器专属绝对路径、无关锁文件变化。
6. **更新文档**：按下一节判断改哪些文档。
7. **提交并推送**：提交信息使用 `feat(opendesign-plus): ...`、`fix(opendesign-plus): ...`、`docs: ...`、`chore: ...`。

### 测试地图（0.6.0 基线：OpenDesign Plus 106 项，全仓 308 项）

| 测试文件 | 覆盖 |
| --- | --- |
| `test/accounts.test.js` | 两地区旧账号迁移、地区引用生成、配置清洗、跨地区引用冲突、登录 upsert、移除后重新登录 |
| `test/pool.test.js` | 优先级、粘性、额度跳过、手动模式、冷却范围、模型目录资格、首块前/后故障转移、中止 |
| `test/multi-account.test.js` | 国际站双账号统一路由、目录并集、逐账号额度/重置卡、密钥不出接口、启停/排序/移除、登录新增账号、真实 pi-ai SSE 链路故障转移 |
| `test/region.test.js` | 上游 0.5.0 的单账号地区切换、网关/目录/额度/登录地区隔离 |
| `test/region-multi-account.test.js` | 地区级账号池/路由字段切换、国际站与国内站账号与凭据隔离、上游 0.5.0 单账号迁移、国内站登录写入 CN 凭据与 CN 池 |
| `test/client.test.js` | 单账号 UI 回归、多账号卡片、手动模式标记、侧边栏逐账号额度与确认框、地区选择器切换、字典完整性 |
| 其余原有测试 | 单账号行为、目录、认证、重置卡、usage、wire 分类等回归 |

## 6. README、CHANGELOG、Release 的写法

### README

- 根 `README.md` 是 GitHub 首页，使用中文；开头写清 fork 定位、非官方声明、上游链接。
- 用户能感知的变化才改 README：新功能、配置字段、默认值、安装方式、兼容范围、已知限制。
- 纯内部重构或 bug 修复通常不改 README，只写 CHANGELOG。
- 破坏性变更要在 README 显眼位置写迁移步骤，而不是只藏在 CHANGELOG。
- 使用相对链接引用仓库文件；不要写 `E:\...`、`C:\Users\...` 等本机路径；不粘贴 token、cookie、邮箱密钥或截图中的敏感信息。
- 不虚构徽章、CI 状态、Release 下载地址或“真实账号已验证”。当前 0.6.0 的 GitHub Release 尚未发布，README 必须如实标注。
- 包级 `README.md` 保持英文、`README.zh.md` 保持中文并互相链接；npm 用户看包级文档，GitHub 访客看根文档。
- 新增截图放 `docs/images/`，用相对路径引用；UI 改了再同步截图。

### CHANGELOG

- 每个用户可感知的版本都要在 `packages/opendesign-plus/CHANGELOG.md` 顶部加条目，归类为新增 / 修复 / 文档等。
- 写“用户得到什么”，不写“改了哪些变量”；同时写清迁移或兼容影响。
- 本 fork 目前手工维护版本号和 CHANGELOG；如果以后向上游提 PR，应遵循上游的 Changesets 约定，不要两边混用。

### GitHub Release

- 标签命名建议：`opendesign-plus-vX.Y.Z`（与上游 `dsh-opendesign-plus@X.Y.Z` 区分）。
- Release 资产取自 `artifacts/packages/dsh-opendesign-plus/X.Y.Z/dsh-opendesign-plus-X.Y.Z.tgz`（同目录的 `SHA256.txt`、`metadata.json` 用于校验与版本对照）；`artifacts/` 已被 `.gitignore` 忽略，不要提交 tarball。归档规则见根 [AGENTS.md](../AGENTS.md)。
- Release notes 摘要本版本新增、修复、升级注意和校验信息；细节链接到 CHANGELOG。

## 7. 版本发布清单

以发布 `0.6.0` 为例，后续每个版本按同样顺序执行：

1. **确认在功能分支且工作区干净**，全量测试通过。
2. **升版本号**：`packages/opendesign-plus/package.json` 的 `version` 改为新的语义化版本。
3. **写 CHANGELOG**：在包内 `CHANGELOG.md` 顶部新增该版本条目。
4. **更新 README / DETAIL**：检查“当前状态”、上游基线、功能差异、安装命令、配置表、限制说明、文档链接。
5. **重新打包并归档到版本目录**（规则见根 [AGENTS.md](../AGENTS.md)；版本目录只增不改，已存在的版本目录不要覆盖）：
   ```powershell
   cd packages/opendesign-plus
   $ver = (Get-Content package.json -Raw | ConvertFrom-Json).version
   $dir = "../../artifacts/packages/dsh-opendesign-plus/$ver"
   New-Item -ItemType Directory -Force -Path $dir | Out-Null
   pnpm pack --pack-destination $dir
   ```
6. **检查产物并生成校验文件**：确认 `artifacts/packages/dsh-opendesign-plus/X.Y.Z/dsh-opendesign-plus-X.Y.Z.tgz` 包含新增 `lib/*.js`，且打包后的 `@yumusb/dsh-plugin-kit` 依赖已从 `workspace:^` 重写为真实版本范围；在同一版本目录写入 `SHA256.txt` 与 `metadata.json`（字段与格式见根 `AGENTS.md`）。不要再把 tgz 平铺到 `artifacts/` 根目录。
7. **提交、推送、合并**：文档和版本改动与代码同一提交或相邻提交；先推功能分支，再快进合并并推送 `main`。
8. **发布 GitHub Release**（尚未执行，需要确认后再做）：
   ```powershell
   gh release create opendesign-plus-v0.6.0 artifacts/packages/dsh-opendesign-plus/0.6.0/dsh-opendesign-plus-0.6.0.tgz --target main --title "dsh-opendesign-plus 0.6.0（区域支持 + 按区域多账号池）" --notes-file <发布说明文件>
   ```
9. **本地安装新包并重启 DSH**（见下一节）。
10. **发布后验证**：卡片显示版本对应功能、旧账号免登录、国际站/国内站地区切换、每个地区添加第二个账号、额度/重置卡逐账号展示、自动模式实际请求走预期账号、国内站登录只写 CN 凭据。
11. **不要忘记**：真实第二账号实测后，把结果补进 README“当前状态”，必要时调整 `lib/pool.js` 的失败分类并补测试。

## 8. 本地安装、验证与回滚

安装前先备份 desktop profile 的清单：

```powershell
$profile = "$env:USERPROFILE\.dsh\profiles\desktop"
$backup = "<仓库路径>\artifacts\backups\profile-before-<说明>"
New-Item -ItemType Directory -Force -Path $backup | Out-Null
Copy-Item "$profile\package.json","$profile\pnpm-lock.yaml","$profile\pnpm-workspace.yaml" $backup -Force
```

安装本地 tarball：优先用 DSH 的 `plugin_manager`（`action: "install_bundle"`，target 指向版本目录里的 tgz，例如 `artifacts/packages/dsh-opendesign-plus/X.Y.Z/dsh-opendesign-plus-X.Y.Z.tgz`），由它更新 profile 的 `package.json` / lockfile。下面的 CLI 方式仅作兜底，在 profile 目录执行：

```powershell
pnpm add "file:<仓库路径>/artifacts/packages/dsh-opendesign-plus/X.Y.Z/dsh-opendesign-plus-X.Y.Z.tgz"
```

验证：

- 先按版本目录里的 `SHA256.txt` 校验 tgz，并确认 tgz 内 `package/package.json` 的 `version` / `engines.dsh` 与目标一致。
- 读取 `node_modules/dsh-opendesign-plus/package.json` 的 `version` 是否为新版本，新模块文件是否存在。
- 比对安装目录 `lib/*.js` 与仓库源文件 SHA-256 是否一致。
- 检查 profile 的 `package.json` 只改了目标插件依赖；检查 lockfile 差异，注意 pnpm 可能顺带升级无关传递依赖，必要时回退这些无关变化。
- 重启 DSH 后在设置卡片、侧边栏实际确认；安装到磁盘不会替换已运行进程中的旧代码。

回滚：

1. 用备份恢复 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`。
2. 在 profile 目录执行 `pnpm install --frozen-lockfile` 恢复旧依赖；或用 `plugin_manager` 安装上一个已知正常版本目录里的 tgz（`artifacts/packages/dsh-opendesign-plus/<旧版本号>/...`），不要改动归档内容。
3. 重启 DSH。

## 9. 同步上游更新

```powershell
# 仅首次需要
git remote add upstream https://github.com/yumusb/dsh-plugins.git

git fetch upstream
git switch main
git merge upstream/main
pnpm install --frozen-lockfile
pnpm -r test
```

- 冲突高发文件：`lib/index.js`、`lib/adapter.js`、`lib/client.js`、`lib/config-schema.js`、`lib/reset-cards.js`、`lib/auth.js`、`lib/catalog.js`、`lib/usage.js`、`regions.js`、`package.json`、`CHANGELOG.md`。
- 合并后必须确认旧单账号路径、国际站/国内站地区切换、每个地区的多账号池和 UI 双分支都通过测试；不要只跑新增测试。所有按账号的状态必须按 `region + accountId` 隔离，校验跨地区凭据引用冲突，并保留 `legacy` / CN 旧引用与待结算文件兼容。
- 更新根 README 的“上游基线”和差异表；如果上游也实现了多账号，评估是切换回上游还是保留本 fork 的增强。
- 不要直接用 npm 上的上游新版覆盖本地安装，否则多账号功能会消失。
- 如果 GitHub 页面提示 “Sync fork”，它只同步默认分支；同步后仍需在本地把 `upstream/main` 合入你的 `main` 并处理冲突。

## 10. 已知限制与后续优化方向

- **真实网关行为待实测**：额度耗尽、限流、套餐无权限时网关实际返回的状态码和文案尚未用第二个真实账号验证；分类规则集中在 `lib/pool.js` 的 `classifyFailure`。
- **冷却时间目前是常量**：认证/额度约 5 分钟、限流 1 分钟、瞬时错误 15 秒、模型级限制 5 分钟；后续可按真实反馈调整为配置或读取 `resetAt`。
- **会话绑定在内存中**：DSH 重启后粘性映射丢失，会话可能重新按优先级选号；如需跨重启固定可持久化映射。
- **额度缓存 60 秒**：刚消耗完或刚重置时存在短暂窗口，依赖运行时错误和重置后缓存失效兜底。
- **模型目录刷新**：每个启用账号的目录按 5 分钟 TTL 刷新，登录、启停、移除、重排会触发强制刷新；目录失败时自动选号保持宽松，可能把请求发给不含该模型的账号一次，由运行时错误纠正。
- **账号标签**：后端 `POST /dsh-opendesign-plus/accounts/update` 支持 `label`，当前卡片 UI 只展示自动名称，尚未提供改名输入框。
- **fork 发布自动化未建立**：目前手工打包、发布；后续可增加 fork 专用 Release 工作流，但不要影响上游发布配置。
- **真实账号合规**：只用于本人或团队有权使用的账号，遵守 OpenDesign 条款；不要在文档或 issue 中粘贴任何账号密钥。

## 11. 文档地图

| 文档 | 读者 | 内容 |
| --- | --- | --- |
| `README.md`（根） | GitHub 访客 | fork 定位、差异、状态、安装、快速开始 |
| 本文件 `docs/MAINTAINING.zh.md` | 维护者 / 未来的自己 / 协作 Agent | 开发习惯、不变量、发布与回滚、同步上游、优化方向 |
| `packages/opendesign-plus/README.zh.md` / `README.md` | 插件使用者 | 完整功能、配置、注意事项 |
| `packages/opendesign-plus/docs/DETAIL.zh.md` / `DETAIL.md` | DSH 插件详情页 | 精简的用户向说明 |
| `packages/opendesign-plus/CHANGELOG.md` | 使用者 / 发布者 | 版本历史 |
