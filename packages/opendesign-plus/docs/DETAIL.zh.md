> 非官方社区插件，与 OpenDesign 官方无关联或背书关系。

## 核心特性

- **独立路由 `opendesign-plus`**：在模型选择器中显示为 **OpenDesign Plus**，不修改内置 `llm-pi-ai`。
- **浏览器设备授权登录**：在浏览器完成一次授权，插件自动把控制密钥与推理密钥保存到 DSH 凭据存储；退出登录会清理凭据和缓存账号数据。
- **实时模型目录与多协议支持**：从网关读取模型、上下文/输出上限、模态与套餐信息，并按模型使用 Chat Completions、Responses 或 Anthropic Messages 协议。
- **侧边栏用量与重置卡**：以**已用百分比**展示 5 小时 / 7 天额度窗口（同时保留剩余积分明细），展示重置卡数量、最近到期时间，并支持二次确认后直接使用。折叠徽标、侧边栏和配置卡片保持同步。
- **模型可用性检查**：向已启用模型发送零 token 探测请求，发现提供方已下线的模型时可一键移除并保存。
- **重复路由清理**：检测其他 `opendesign*` / `open-design*` 路由，在保护默认模型所用路由的前提下支持卡片内一键删除。

## 快速使用

1. 打开 **设置 → 插件 → OpenDesign Plus**，点击 **登录 OpenDesign 账号**。
2. 核对设备授权码，并在浏览器授权页批准登录。
3. 刷新并在卡片中勾选需要的模型，点击 **启用所选**。
4. 在对话模型选择器中选择 **OpenDesign Plus** 下的模型；可在侧边栏查看额度与重置卡，或使用 `/opendesign-plus-usage`。

## 侧边栏用量

- 由 **在侧边栏显示用量与重置卡** 控制；关闭后卡片预览和侧边栏组件同时隐藏，并停止后台轮询。
- 展开态展示各额度窗口、重置倒计时和重置卡操作；折叠徽标显示已用比例最高的窗口，暂无数据时显示 `OD`。
- 宿主侧会短暂缓存额度读取，卡片与侧边栏共享请求结果；`/opendesign-plus-refresh` 可按需重新同步模型目录。

## 常用配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | 模型选择器中的路由键 |
| `baseURL` | `https://amr-link.open-design.ai/v1` | OpenDesign 网关基址 |
| `defaultApi` | `openai-completions` | 默认接口协议：`openai-completions`、`openai-responses` 或 `anthropic-messages` |
| `modelSource` | `catalog` | `catalog` 提供可用对话模型；`selected` 仅提供已启用模型 |
| `showUsage` | `true` | 控制侧边栏用量组件及额度/重置卡读取；设为 `false` 会在宿主侧彻底关闭 |

## 注意事项

- 仅作为对话模型路由使用；目录中的生图、视频、音频模型不会出现在对话模型选择器中。
- 仅向声明支持 `image` 输入的模型转发图片，并按单张尺寸与请求总大小限制缩放。
- 要求 DSH `>=0.1.0-rc.8 <0.4.0-0` 及 Node.js `>=22.19.0`。
