> 非官方社区插件，与 Command Code 官方无关联或背书关系。

## 核心特性

- **独立路由 `commandcode-plus`**：在模型选择器中显示为 **Command Code Plus**，不修改内置 `llm-pi-ai`；支持检测并一键删除重复路由。
- **浏览器登录与 API 密钥回退**：通过 Command Code Studio 的浏览器回调自动保存密钥，也支持在卡片中手动填写 `CMD_API_KEY`。
- **按模型区分协议**：在同一网关基址下，依据实时目录自动使用 `openai-completions`、`anthropic-messages` 或 `openai-responses`。
- **Provider 与 Alpha 双通道**：GOAT、Pro、Max、Provider、Team 套餐使用标准 `provider` API；没有 Provider API 权限的 Go 套餐可尝试实验性 `alpha` CLI 通道。
- **实时目录与套餐过滤**：合并网关实时目录与 `models.dev`，标注套餐门槛，并默认隐藏当前账号不可用的模型。
- **侧边栏用量与命令**：按已用百分比展示滚动、每周与月额度进度条，提供重置倒计时、配置卡片预览，以及 `/commandcode-plus-usage` 与 `/commandcode-plus-refresh` 命令。

## 快速开始

1. 打开 **设置 → 插件 → Command Code Plus**。
2. 点击 **登录 Command Code 账号** 并在浏览器完成授权，或直接粘贴 API 密钥后保存。
3. 根据套餐选择通道，点击 **保存** 与 **测试连接**。
4. 在模型列表中搜索或筛选需要的模型并勾选，点击 **启用所选**。

## 侧边栏用量

- 由 **在侧边栏显示套餐用量** 控制；关闭后卡片预览和侧边栏同时隐藏，并停止后台轮询。
- 展开态展示各额度周期进度条、重置倒计时、悬停本地重置时间和刷新按钮；折叠徽标显示当月已用百分比，暂无数据时显示 `CC`。
- 用量结果在宿主侧缓存 60 秒：后台轮询复用缓存，手动刷新或用量命令绕过缓存。凭据仅保存在 DSH `credentials` 服务中，不会出现在卡片内。

## 配置项

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `providerRoute` | `commandcode-plus` | DSH 模型选择器中的路由键 |
| `baseURL` | `https://api.commandcode.ai/provider/v1` | Command Code 网关地址 |
| `apiKeyEnv` | `CMD_API_KEY` | DSH 凭据存储的引用名 |
| `channel` | `provider` | `provider`（官方 API）或 `alpha`（实验性 CLI 通道） |
| `alphaVersion` | `1.53.1` | `alpha` 通道发送的 `x-command-code-version` 请求头 |
| `modelSource` | `catalog` | `catalog` 在 `models` 为空时提供全部可用模型；`selected` 仅提供已勾选模型 |
| `hideUnavailableModels` | `true` | 默认隐藏高于当前套餐等级的模型 |
| `showUsage` | `true` | 控制侧边栏用量显示与后台轮询 |

## 注意事项

- 该提供商在插件卡片中配置，而不是在 **设置 → 模型** 页面；对话模型选择器会直接读取适配器路由。
- Provider 通道返回 `403 upgrade_required` 通常表示当前套餐需要使用 `alpha` 或升级套餐。`alpha` 属于未公开接口，上游可能随时变更。
- 如果所有模型都未显示，请检查 `modelSource` 是否为 `selected` 且未勾选任何模型，或执行 `/commandcode-plus-refresh`。
- 要求 DSH `>=0.1.0-rc.8 <0.5.0-0`（已验证至 `0.4.0-rc.1`）及 Node.js `>=22.19.0`。
