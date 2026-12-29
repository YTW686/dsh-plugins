# dsh-opendesign-plus

[English](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/README.md) | 中文 · [![npm](https://img.shields.io/npm/v/dsh-opendesign-plus)](https://www.npmjs.com/package/dsh-opendesign-plus)

面向 **DeepSeek Harness (DSH)** 的独立 **OpenDesign**（Go 订阅）LLM 插件：支持国际站与国内站账号浏览器一键授权登录、实时读取网关模型目录、按模型选择调用协议，并在侧边栏查看订阅额度与一键使用重置卡。

> 非官方社区插件，与 OpenDesign 官方无关联或背书关系。

<a href="https://404.do/opendesign">
  <img src="https://raw.githubusercontent.com/yumusb/dsh-plugins/main/packages/opendesign-plus/assets/banner-zh.svg" alt="OpenDesign 每月 $10 最高可用 $220 额度，通过我的链接订阅还额外送一张重置卡" width="100%" />
</a>

## 核心特性

- **独立路由 `opendesign-plus`**：注册为 **OpenDesign Plus**，不修改内置 `llm-pi-ai`。
- **浏览器授权登录 + 一键退出**：通过设备授权完成登录，宿主自动保管控制密钥与推理密钥；支持随时退出登录并清理凭据缓存。
- **国际站 / 国内站地区选择**：在卡片中先选择 **国际站**（`open-design.ai`）或 **国内站**（`go.opendesign.cn`）再登录。每个地区分别保存凭据槽位、账号信息、网关地址、模型选择、模型目录与额度/重置卡状态；同一时间只有一个活跃地区，切换地区会取消进行中的登录，但保留另一地区已保存的登录。
- **实时模型目录与多协议支持**：自动拉取网关模型列表与上下文/输出/模态/套餐信息；同一基址支持 Chat Completions（默认）、Responses 与 Anthropic Messages。
- **侧边栏用量与重置卡**：在左下角侧边栏（含折叠徽标）和插件卡片实时展示 5 小时 / 7 天额度窗口，统一按**已用百分比**展示进度条（与 Command Code、OpenCode GO 口径一致），同时保留剩余积分明细；支持二次确认一键使用重置卡清空当前限额，并与卡片开关即时联动。
- **模型可用性检查**：一键探测所有已启用模型；对网关仍列出但提供方已下线的模型，可直接移除并保存。
- **重复路由清理**：自动检测其他配置中重复的 OpenDesign 路由（`opendesign*` / `open-design*`），支持卡片内一键删除并保护仍被默认模型使用的路由。
- **对话命令**：内置 `/opendesign-plus-usage`（查看当前用量与重置卡数量）和 `/opendesign-plus-refresh`（全量同步模型目录）。

## 安装方式

要求 DSH `0.1.0-rc.8` – `0.4.x`（已在 `0.4.0-rc.1` 验证）及 Node.js ≥ 22.19.0。

```bash
# DSH 命令行（桌面端 / Web 端）
dsh plugin --profile desktop add dsh-opendesign-plus
dsh plugin --profile web add dsh-opendesign-plus

# 或使用 npm CLI（自定义 DSH 部署）
npm install dsh-opendesign-plus
```

安装完成后重启 DSH，插件配置卡片和侧边栏组件即可生效。

## 快速使用

1. 打开 **设置 → 插件 → OpenDesign Plus**，先选择 **国际站** 或 **国内站**，再点击 **登录 OpenDesign 账号**，核对/复制设备代码并在浏览器授权页批准。
2. 登录后插件会自动读取可用模型（随时可点击无损 **刷新列表** 重新拉取候选清单）。
3. 通过搜索、已启用/未启用及多模态筛选勾选需要启用的模型，点击 **启用所选**。
4. 在模型选择器中选择 **OpenDesign Plus** 下的模型即可开始对话；可在左下角侧边栏查看额度和重置卡，或在对话中使用 `/opendesign-plus-usage`。

## 常用配置

可在 **设置 → 插件 → OpenDesign Plus** 或 `~/.dsh/settings.yaml` 的 `dsh-opendesign-plus` 命名空间下调整：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | 模型选择器中的路由键 |
| `region` | `global` | 当前地区：`global`（国际站）或 `cn`（国内站）；凭据、模型与账号信息按地区隔离 |
| `baseURL` | `https://amr-link.open-design.ai/v1` | 当前网关基址；国内站默认为 `https://api.opendesign.cn/v1` |
| `globalBaseURL` / `cnBaseURL` | 各地区默认值 | 分别保存两地区的网关地址，切回时恢复 |
| `defaultApi` | `openai-completions` | 默认接口协议（`openai-completions`、`openai-responses`、`anthropic-messages`） |
| `modelSource` / `cnModelSource` | `catalog` | `catalog` 提供候选对话模型；`selected` 仅保留已勾选模型（两地区分别保存） |
| `showUsage` | `true` | 控制侧边栏用量显示、卡片用量详情及后台轮询（关闭即停止后台请求） |

## DSH 兼容性

兼容 DSH `>=0.1.0-rc.8 <0.5.0-0` 与 Node.js ≥ 22.19.0（已验证至 `0.4.0-rc.1`，同时覆盖旧版 Settings 与 Loader Config / React 19），底层兼容性与协议桥接由 [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit) 提供。

## 注意事项

- 仅作为对话模型路由使用；目录中的生图、视频、音频模型不会出现在对话模型选择器中。
- 图片输入仅转发给声明支持 `image` 模态的模型，单张自动缩放至长边 2048px / 2 MiB，单次请求编码后上限 20 MiB。

## 许可

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/LICENSE)
