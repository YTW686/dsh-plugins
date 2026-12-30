# dsh-opencode-go-plus

[English](https://github.com/yumusb/dsh-plugins/blob/main/packages/opencode-go-plus/README.md) | 中文 · [![npm](https://img.shields.io/npm/v/dsh-opencode-go-plus)](https://www.npmjs.com/package/dsh-opencode-go-plus)

面向 **DeepSeek Harness (DSH)** 的独立 **OpenCode GO** LLM 插件：实时读取 `models.dev` 目录与模型协议，无需依赖 DSH 内置快照；支持 **OpenCode Console 浏览器 OAuth 登录**（自动续期与多工作空间选择）及自定义中转 API 密钥，并在侧边栏实时显示套餐用量。

> 非官方社区插件，与 OpenCode 官方无关联或背书关系。

## 核心特性

- **独立路由 `opencode-go-plus`**：在模型选择器中显示为 **OpenCode GO Plus**，不修改内置 `llm-pi-ai`；卡片自动检测并可一键删除重复的 OpenCode GO 路由。
- **浏览器账号登录 + 中转密钥回退**：通过 OpenCode Console 设备授权登录并自动刷新令牌（支持一键退出并撤销令牌）；切换到自定义网关地址时自动切换为 API 密钥输入。
- **按模型选择协议**：同一网关基址下按实时元数据分别使用 `openai-completions`、`anthropic-messages` 或 `openai-responses`，并原生发送 `x-opencode-session` 请求头，无需修改 DSH 核心代码。
- **模型可用性检查**：一键向每个已启用模型发送零 token 空请求校验，发现上游下线模型后可直接清理并保存。
- **侧边栏套餐用量 + 对话命令**：在侧边栏底部展示 5 小时滚动、每周与每月用量条，并提供 `/opencode-go-plus-usage` 与 `/opencode-go-plus-refresh` 对话命令。

## 安装

要求 DSH `0.1.0-rc.8` – `0.4.x`（已在 `0.4.0-rc.1` 验证）及 Node.js ≥ 22.19.0。

```bash
# DSH 命令行（桌面端 / Web 端）
dsh plugin --profile desktop add dsh-opencode-go-plus
dsh plugin --profile web add dsh-opencode-go-plus

# 或使用 npm CLI（自定义 DSH 部署）
npm install dsh-opencode-go-plus
```

安装后重启 DSH 即可在插件页和侧边栏看到组件。

## 快速开始

1. 打开 **设置 → 插件 → OpenCode GO Plus**。
2. 点击 **登录 OpenCode 账号**，在浏览器授权页核对设备码并批准（多工作空间账号会提示选择计费工作空间）；若使用第三方中转网关，请填写网关地址与 API 密钥。
3. 点击 **测试连接** 验证当前凭据及各协议连通性。
4. 在下方模型列表按关键词、启用状态或多模态筛选模型，点击 **启用所选**（或直接在对话执行 `/opencode-go-plus-refresh`）。

## 套餐用量与命令

- **侧边栏组件**：开启 **在侧边栏显示套餐用量** 后，展开模式展示滚动 / 每周 / 月额度条与重置倒计时，折叠栏展示当月使用率百分比（未就绪或异常显示 `GO`）；关闭开关即刻隐藏并停止后台轮询。
- **配置卡片**：同步展示滚动 / 每周 / 月额度进度预览和 **刷新用量** 按钮；关闭开关后卡片预览与侧边栏一并隐藏。
- **对话命令**：
  - `/opencode-go-plus-usage`：在对话中查看各周期套餐用量与重置时间。
  - `/opencode-go-plus-refresh`：从网关拉取全部最新模型并写入配置。

## 配置项

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `providerRoute` | `opencode-go-plus` | DSH 模型选择器中的路由键 |
| `baseURL` | `https://opencode.ai/zen/go` | 官方网关地址或自定义中转地址 |
| `apiKeyEnv` | `OPENCODE_GO_API_KEY` | 旧版/自定义中转使用的 API 密钥凭据引用名 |
| `modelSource` | `catalog` | `catalog` 在 `models` 为空时提供全部目录模型；`selected` 仅保留已勾选模型 |
| `showUsage` | `true` | 控制侧边栏用量显示及后台轮询 |

## DSH 兼容性

同一 npm 包自动兼容两代 DSH 宿主（`engines.dsh: ">=0.1.0-rc.8 <0.5.0-0"`，Node.js ≥ 22.19.0）：

| DSH 宿主版本 | 适配行为 |
| --- | --- |
| 旧版 Settings（`0.1.0-rc.8` – `0.1.6-alpha.2`） | 通过 `settings.register()` / `installSection()` / `update()` 同步配置，使用 `settings.plugin.item`。 |
| Loader Config（`0.1.7` – `0.4.x`，已在 `0.2.1-rc.2`、`0.3.x` 及 `0.4.0-rc.1` 验证） | 读取 Loader 配置，通过 `configEditor` 保存，兼容新版凭据存储与 React 19 `plugins.bundle.config`。 |

共享兼容层由 [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit) 提供。

## 常见问题

- **为什么「设置 → 模型」里看不到 OpenCode GO Plus？** 属正常设计，请直接在 **设置 → 插件 → OpenCode GO Plus** 卡片中配置，模型选择器会直接列出所有已启用模型。
- **模型选择器里出现重复模型怎么办？** 在插件卡片的「模型重复了」提示区点击一键删除多余路由即可（若默认模型仍指向旧路由，请先改选默认模型）。
- **已登录账号但改用自定义中转报错？** 账号 OAuth 令牌仅发送到 `https://opencode.ai`，自定义地址不会收到账号令牌，请改用官方网关或填写对应中转 API 密钥。

## 许可

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/opencode-go-plus/LICENSE)
