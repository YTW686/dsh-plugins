# DSH Plus 插件（个人 fork）

> 基于 [yumusb/dsh-plugins](https://github.com/yumusb/dsh-plugins) 的个人 fork，**非官方版本**。
> 本 fork 目前只增强了 `dsh-opendesign-plus`，其他插件保持上游原样。

[OpenDesign Plus 中文说明](packages/opendesign-plus/README.zh.md) · [English](packages/opendesign-plus/README.md) · [更新日志](packages/opendesign-plus/CHANGELOG.md) · [维护与开发习惯](docs/MAINTAINING.zh.md)

## 这个 fork 有什么不同

`dsh-opendesign-plus` 在上游 0.5.0 基础上增加了**按区域隔离的多账号账号池**：

- 保留上游的**国际站 / 国内站**地区选择：地区切换会同时切换网关、模型、用量与账号池，另一地区的账号和登录保留
- 每个地区都有独立的账号池：同一个 `opendesign-plus` 路由可登录多个 OpenDesign 账号
- 每个账号独立保存凭据引用、模型目录、额度和重置卡；待结算记录按「地区 + 账号」隔离
- 旧账号自动迁移：每个地区原有的单账号成为该地区的 `legacy`，沿用原凭据引用，无需重新登录
- 自动模式：会话粘性选号，额度不足、账号失效或套餐不含当前模型时，只在输出前切换到**当前地区**的下一个可用账号
- 手动模式：固定使用当前地区指定账号，不自动换号
- 重置卡必须指定账号并二次确认，永远不会自动消耗

| 能力 | 上游 0.5.0 | 本 fork 0.6.0 |
| --- | --- | --- |
| 服务地区 | 国际站 / 国内站 | 国际站 / 国内站 |
| 账号数量 | 每个地区单账号 | 每个地区多账号账号池 |
| 额度与重置卡 | 按地区单账号 | 按地区 + 账号隔离 |
| 选号 | 无 | 自动接力 / 手动指定（仅当前地区） |
| 凭据 | 固定引用 | 每地区每账号独立引用，旧账号沿用原引用 |

## 当前状态

| 项目 | 状态 |
| --- | --- |
| 插件版本 | `dsh-opendesign-plus 0.6.0` |
| 上游基线 | `dsh-opendesign-plus@0.5.0`（上游 `main` `1dbab41`） |
| 运行环境 | DSH `>=0.1.0-rc.8 <0.5.0-0`，Node.js ≥ 22.19.0 |
| 自动化测试 | 308 项通过（monorepo 全量测试，0.6.0 发布前） |
| 安装包 | 本地已构建并归档，GitHub Release 尚未发布 |
| 真实多账号验证 | 自动化假网关已覆盖多账号、地区池、迁移与重置卡隔离；真实第二账号的额度耗尽返回行为仍需实测确认 |

## 安装

> 请安装本 fork 的安装包。直接执行 `dsh plugin add dsh-opendesign-plus` 会安装上游 npm 版本（当前不含本 fork 的多账号池）。

### 从源码构建（当前可用）

```powershell
git clone https://github.com/YTW686/dsh-plugins.git
cd dsh-plugins
git switch main
pnpm install --frozen-lockfile
pnpm -r test
cd packages/opendesign-plus
$ver = (Get-Content package.json -Raw | ConvertFrom-Json).version
pnpm pack --pack-destination "../../artifacts/packages/dsh-opendesign-plus/$ver"
```

然后把生成的 `artifacts/packages/dsh-opendesign-plus/0.6.0/dsh-opendesign-plus-0.6.0.tgz` 安装到 DSH 的 desktop profile（本地发布包按「包名/版本号」归档，每个版本目录包含 tgz、`SHA256.txt`、`metadata.json`；规则见 [AGENTS.md](AGENTS.md)）：

```powershell
cd $env:USERPROFILE\.dsh\profiles\desktop
pnpm add "file:<仓库路径>/artifacts/packages/dsh-opendesign-plus/0.6.0/dsh-opendesign-plus-0.6.0.tgz"
```

重启 DSH 后生效。更推荐在 DSH 中通过 `plugin_manager` 安装版本目录里的 tgz。

### 从 GitHub Releases 安装（发布后可用）

1. 从 [Releases](https://github.com/YTW686/dsh-plugins/releases) 下载 `dsh-opendesign-plus-0.6.0.tgz`
2. 执行 `pnpm add "file:<下载路径>/dsh-opendesign-plus-0.6.0.tgz"`（或放入本地 `artifacts/packages/dsh-opendesign-plus/0.6.0/` 后用 `plugin_manager` 安装该版本目录里的 tgz）
3. 重启 DSH

> 0.6.0 的 Release 资产尚未上传；发布步骤见[维护与开发习惯](docs/MAINTAINING.zh.md)。

## 快速开始

1. 重启 DSH，打开 **设置 → 插件 → OpenDesign Plus**
2. 先选择 **国际站** 或 **国内站**；每个地区原有的单账号会自动成为该地区的 `legacy` 成员，不需要重新登录
3. 在 **OpenDesign 账号池** 中点击 **添加账号**，完成浏览器设备授权（作用于当前地区）
4. 默认是 **自动接力**；也可以切换为 **手动指定** 并选择当前地区的账号
5. 左下角侧边栏和 `/opendesign-plus-usage` 会分别显示当前地区每个账号的额度和重置卡；切换地区可查看另一地区的账号池

## 配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `region` | `global` | 当前地区：`global` 国际站、`cn` 国内站 |
| `globalBaseURL` / `cnBaseURL` | 地区默认值 | 两地区各自保存的网关地址 |
| `accounts` / `cnAccounts` | `[]` | 国际站 / 国内站账号池 |
| `routingMode` / `cnRoutingMode` | `auto` | 两地区的选号方式：`auto` 自动接力；`manual` 只用手动指定的账号 |
| `activeAccountId` / `cnActiveAccountId` | `""` | 两地区手动模式当前账号的 id |
| `showUsage` | `true` | 是否显示侧边栏与卡片用量；自动接力仍可能按需读取额度提示 |

完整说明见 [packages/opendesign-plus/README.zh.md](packages/opendesign-plus/README.zh.md)。

## 注意事项

- 仅支持作为对话模型路由使用，不处理图片、视频、音频生成模型
- 自动换号只发生在还没有向 DSH 输出任何内容之前，且只在当前地区账号池内换号；不会跨地区选号
- 输出开始后的失败不会拼接另一个账号的回答
- 使用重置卡是不可逆操作，必须确认账号；待结算记录按地区和账号分别保存
- 自动接力开启时，即使关闭侧边栏轮询，选号器仍可能按需读取各账号额度（带缓存）；手动模式不会为选号读取额度
- 多账号仅用于你有权使用的本人或团队账号，并请遵守 OpenDesign 的服务条款
- 本 fork 为个人维护，上游更新不会自动进入这里

## 开发与同步上游

```powershell
# 首次添加上游
git remote add upstream https://github.com/yumusb/dsh-plugins.git

git fetch upstream
git switch main
git merge upstream/main
pnpm install --frozen-lockfile
pnpm -r test
```

解决冲突并测试通过后，更新版本号和更新日志，再重新打包、安装并发布 Release。详细规范见 [docs/MAINTAINING.zh.md](docs/MAINTAINING.zh.md)。

## 许可与致谢

- 本项目基于 [yumusb/dsh-plugins](https://github.com/yumusb/dsh-plugins)，感谢原作者
- 许可证：[MIT](packages/opendesign-plus/LICENSE)
