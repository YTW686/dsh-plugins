# dsh-commandcode-plus

[English](https://github.com/yumusb/dsh-plugins/blob/main/packages/commandcode-plus/README.md) | 中文 · [![npm](https://img.shields.io/npm/v/dsh-commandcode-plus)](https://www.npmjs.com/package/dsh-commandcode-plus)

面向 **DeepSeek Harness (DSH)** 的独立 [Command Code](https://commandcode.ai) LLM 插件：实时拉取模型目录与每个模型对应的接口协议，支持 Provider API 与实验性 Alpha CLI 通道，支持 **Command Code Studio 浏览器一键登录**（及 API Key 回退），并在侧边栏展示套餐用量。

> 非官方社区插件，与 Command Code 官方无关联或背书关系。

## 核心特性

- **独立路由 `commandcode-plus`**：在模型选择器中显示为 **Command Code Plus**，不修改内置 `llm-pi-ai`；支持并存并在卡片上检测重复路由与一键删除。
- **浏览器登录 + 密钥兼容**：通过 Command Code Studio 浏览器回环回调自动保存密钥，也支持在卡片中手工粘贴 `CMD_API_KEY`。
- **按模型区分协议**：同一基址下按实时目录自动匹配 `openai-completions`、`anthropic-messages` 或 `openai-responses`。
- **双通道 (`provider` / `alpha`)**：Provider / GOAT / Pro / Max / Team 套餐使用默认 `provider` 通道；无 Provider API 权限的 Go 套餐可切换为实验性 `alpha`（`/alpha/generate`）通道。
- **实时目录与套餐过滤**：合并 Command Code 实时目录（`GET /provider/v1/models?view=client`）与 `models.dev`，自动标注套餐门槛并默认隐藏当前账号不可用模型。

## 安装

要求 DSH `0.1.0-rc.8` – `0.4.x`（已在 `0.4.0-rc.1` 验证）及 Node.js ≥ 22.19.0。

```bash
# DSH 命令行（桌面端 / Web 端）
dsh plugin --profile desktop add dsh-commandcode-plus
dsh plugin --profile web add dsh-commandcode-plus

# 或使用 npm CLI（自定义 DSH 部署）
npm install dsh-commandcode-plus
```

安装后重启 DSH，插件配置卡片和侧边栏组件即可生效。

## 快速开始

1. 打开 **设置 → 插件 → Command Code Plus**。
2. 点击 **登录 Command Code 账号** 在浏览器中授权登录（或直接填写 **API 密钥** 后点击 **保存**）。
3. 按套餐类型选择通道（有 Provider API 权限用 `provider`，仅 Go 套餐可试选 `alpha`），点击 **保存** 与 **测试连接**。
4. 在模型列表中筛选或勾选需要启用的模型，点击 **启用所选**。

## 用量组件（侧边栏）

开启 **在侧边栏显示套餐用量** 后：

- **展开侧边栏**：展示额度周期进度条（滚动 / 每周 / 月额度）、重置倒计时、悬停本地时间与 **刷新** 按钮。
- **折叠侧边栏**：显示当月百分比徽标（未就绪或异常时显示 `CC`），鼠标悬停可查看摘要提示。
- **配置卡片**：同样展示月额度与滚动窗口进度预览和 **刷新用量** 按钮；关闭开关后卡片预览与侧边栏同时隐藏。
- **对话命令**：在任意对话中输入 `/commandcode-plus-usage` 查看实时用量，输入 `/commandcode-plus-refresh` 同步全部在线模型。
- **隐私与缓存**：凭据仅留在宿主 `credentials` 服务内；用量接口在宿主侧缓存 60 秒（后台轮询复用缓存，手动刷新绕过缓存）。关闭开关后组件立即隐藏并停止所有后台请求。

## 配置项

所有选项均可在插件卡片中调整，或写入 `~/.dsh/settings.yaml` 的 `dsh-commandcode-plus` 节点：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `providerRoute` | `commandcode-plus` | DSH 模型选择器中的路由键 |
| `baseURL` | `https://api.commandcode.ai/provider/v1` | Command Code 网关地址 |
| `apiKeyEnv` | `CMD_API_KEY` | DSH 凭据存储引用名 |
| `channel` | `provider` | `provider`（官方 API）或 `alpha`（实验性 CLI 通道） |
| `alphaVersion` | `1.53.1` | `alpha` 通道发送的 `x-command-code-version` 请求头 |
| `modelSource` | `catalog` | `catalog` 在 `models` 为空时提供全部模型；`selected` 仅提供已勾选模型 |
| `hideUnavailableModels` | `true` | 默认隐藏高于当前套餐等级的模型 |
| `showUsage` | `true` | 控制侧边栏用量显示及后台轮询 |

## DSH 兼容性

同一 npm 包自动适配两代 DSH 宿主接口（`engines.dsh: ">=0.1.0-rc.8 <0.5.0-0"`，Node.js ≥ 22.19.0）：

| DSH 宿主版本 | 适配行为 |
| --- | --- |
| 旧版 Settings（`0.1.0-rc.8` – `0.1.6-alpha.2`） | 通过 `settings.register()` / `installSection()` / `update()` 读写配置，挂载于 `settings.plugin.item` 槽位。 |
| Loader Config（`0.1.7` – `0.4.x`，已在 `0.2.1-rc.2`、`0.3.x` 及 `0.4.0-rc.1` 验证） | 读取 Loader 配置，经 `configEditor` 持久化，适配新版 `credentials` 与 React 19 `plugins.bundle.config`。 |

通过 [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit) 统一封装凭据校验、图片传输上限与 React 19 兼容逻辑。

## 常见问题

- **在「设置 → 模型」页面看不到该提供商**：属正常设计，DSH 模型页仅内置 `llm-deepseek` 与 `llm-pi-ai` 模板；请直接在插件设置卡片配置，对话模型选择器会直接读取适配器路由。
- **`403 upgrade_required`**：当前账号为不支持 Provider API 的套餐（如 Go 套餐），请在卡片中将通道切为 `alpha`（实验性）或升级套餐。
- **所有模型均未显示**：检查是否启用了 `selected` 且未勾选任何模型；在卡片勾选或执行 `/commandcode-plus-refresh` 即可。

## 免责声明

本插件为社区非官方实现；`alpha` 通道属于未公开接口，上游可能随时变更，请自担风险按需使用。

## 许可

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/commandcode-plus/LICENSE)
