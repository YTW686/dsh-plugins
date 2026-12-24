# dsh-opendesign-plus

[English](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/README.md) | 中文 · [![npm](https://img.shields.io/npm/v/dsh-opendesign-plus)](https://www.npmjs.com/package/dsh-opendesign-plus)

面向 **DeepSeek Harness (DSH)** 的独立 **OpenDesign**（Go 订阅）LLM 插件：支持账号浏览器一键授权登录、实时读取网关模型目录、按模型选择调用协议，并在侧边栏查看订阅额度与一键使用重置卡。

> 非官方社区插件，与 OpenDesign 官方无关联或背书关系。

<a href="https://404.do/opendesign">
  <img src="https://raw.githubusercontent.com/yumusb/dsh-plugins/main/packages/opendesign-plus/assets/banner-zh.svg" alt="OpenDesign 每月 $10 最高可用 $220 额度，通过我的链接订阅还额外送一张重置卡" width="100%" />
</a>

## 核心特性

- **独立路由 `opendesign-plus`**：注册为 **OpenDesign Plus**，不修改内置 `llm-pi-ai`。
- **浏览器授权登录 + 一键退出**：通过设备授权完成登录，宿主自动保管控制密钥与推理密钥；支持随时退出登录并清理凭据缓存。
- **多账号账号池（本 fork 新增）**：同一个 `opendesign-plus` 路由可登录多个 OpenDesign 账号，按账号隔离凭据、模型目录、额度与重置卡；自动模式下会话粘性选号，额度不足或账号失效时在输出任何内容之前换下一个可用账号。
- **实时模型目录与多协议支持**：自动拉取网关模型列表与上下文/输出/模态/套餐信息；同一基址支持 Chat Completions（默认）、Responses 与 Anthropic Messages。
- **侧边栏用量与重置卡**：在左下角侧边栏（含折叠徽标）和插件卡片实时展示 5 小时 / 7 天额度窗口，统一按**已用百分比**展示进度条（与 Command Code、OpenCode GO 口径一致），同时保留剩余积分明细；支持二次确认一键使用重置卡清空当前限额，并与卡片开关即时联动。
- **模型可用性检查**：一键探测所有已启用模型；对网关仍列出但提供方已下线的模型，可直接移除并保存。
- **重复路由清理**：自动检测其他配置中重复的 OpenDesign 路由（`opendesign*` / `open-design*`），支持卡片内一键删除并保护仍被默认模型使用的路由。
- **对话命令**：内置 `/opendesign-plus-usage`（查看当前用量与重置卡数量）和 `/opendesign-plus-refresh`（全量同步模型目录）。

## 安装方式

要求 DSH `>=0.1.0-rc.8 <0.5.0-0` 及 Node.js ≥ 22.19.0。

```bash
# DSH 命令行（桌面端 / Web 端）
dsh plugin --profile desktop add dsh-opendesign-plus
dsh plugin --profile web add dsh-opendesign-plus

# 或使用 npm CLI（自定义 DSH 部署）
npm install dsh-opendesign-plus
```

安装完成后重启 DSH，插件配置卡片和侧边栏组件即可生效。

## 快速使用

1. 打开 **设置 → 插件 → OpenDesign Plus**，点击 **登录 OpenDesign 账号**，核对/复制设备代码并在浏览器授权页批准。
2. 登录后插件会自动读取可用模型（随时可点击无损 **刷新列表** 重新拉取候选清单）。
3. 通过搜索、已启用/未启用及多模态筛选勾选需要启用的模型，点击 **启用所选**。
4. 在模型选择器中选择 **OpenDesign Plus** 下的模型即可开始对话；可在左下角侧边栏查看额度和重置卡，或在对话中使用 `/opendesign-plus-usage`。

## 多账号账号池

- **旧账号自动迁移**：升级后原有单账号会作为 1 号成员继续使用原来的凭据引用名，不需要重新登录。
- **添加更多账号**：在 **设置 → 插件 → OpenDesign Plus → OpenDesign 账号池** 点击 **添加账号**，再次完成设备授权即可。同一 uid/邮箱重新登录只刷新凭据，不产生重复账号。
- **账号管理**：每个账号可单独启停、上移/下移、重新登录或移除；列表顺序就是自动选号的优先级。移除账号只清理该账号自己的凭据，存在未结算的重置卡操作时会拒绝移除。
- **自动接力（`routingMode: "auto"`，默认）**：会话通过 `sessionId` 粘在同一个账号；按列表顺序优先选择，额度窗口耗尽或账号处于失败冷却时跳过。仅当还没有向 DSH 输出文字、思考或工具调用增量时才会无感换号；一旦开始输出，失败会直接上报，绝不拼接两个账号的回答。不同套餐的模型目录按账号读取，模型选择器展示并集，自动选号只考虑目录中包含该模型的账号。
- **手动指定（`routingMode: "manual"`）**：新请求只使用 `activeAccountId` 指定的账号，不自动换号，适合明确想把某次工作花在指定套餐上的场景。
- **按账号隔离的用量与重置卡**：侧边栏、卡片和 `/opendesign-plus-usage` 逐账号展示额度；使用重置卡必须明确指定 `accountId` 并在确认框中写明账号名。重置卡永远不会被自动消耗，待结算记录也按账号分文件保存。
- **凭据不落配置**：配置文件只保存每个账号的运行时/控制密钥引用名，密钥值仍由 DSH 凭据服务保管，接口只返回是否已配置，不返回值。

## 常用配置

可在 **设置 → 插件 → OpenDesign Plus** 或 `~/.dsh/settings.yaml` 的 `dsh-opendesign-plus` 命名空间下调整：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | 模型选择器中的路由键 |
| `baseURL` | `https://amr-link.open-design.ai/v1` | OpenDesign 网关基址 |
| `defaultApi` | `openai-completions` | 默认接口协议（`openai-completions`、`openai-responses`、`anthropic-messages`） |
| `modelSource` | `catalog` | `catalog` 提供全部候选对话模型；`selected` 仅保留已勾选模型 |
| `showUsage` | `true` | 控制侧边栏用量显示、卡片用量详情及后台轮询（关闭即停止后台请求） |
| `routingMode` | `auto` | 多账号选号方式：`auto` 自动接力；`manual` 只用手动指定的账号 |
| `activeAccountId` | `""` | 手动模式当前账号的 id；空表示第一个启用的账号 |

> 说明：自动接力开启时，选号器可能按需读取各账号额度（带 60 秒缓存）；`showUsage: false` 仍会关闭侧边栏与卡片的后台轮询，但不会禁止自动选号所需的按需额度提示。手动模式不读取额度做选号。

## DSH 兼容性

兼容 DSH `>=0.1.0-rc.8 <0.5.0-0` 与 Node.js ≥ 22.19.0（同时覆盖旧版 Settings 与 Loader Config / React 19），底层兼容性与协议桥接由 [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit) 提供。

## 注意事项

- 仅作为对话模型路由使用；目录中的生图、视频、音频模型不会出现在对话模型选择器中。
- 图片输入仅转发给声明支持 `image` 模态的模型，单张自动缩放至长边 2048px / 2 MiB，单次请求编码后上限 20 MiB。

## 许可

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/LICENSE)
