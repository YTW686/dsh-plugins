# dsh-opencode-go-plus

[English](README.md) | 中文

DSH 的 OpenCode GO 插件。模型清单和能力都是实时读的，不依赖 DSH 包里那份快照，所以一条路由就能用上网关的全部模型，不管它讲哪种协议。

它有自己的路由，可以和已有的 OpenCode GO 路由并存，方便对比。迁移见[下文](#怎么从自带的那条迁移过来)。

## DSH 兼容性

同一个包同时支持两代 DSH 设置接口；它会在运行时检测宿主 API，所以不用另装“旧版
DSH 专用包”。**最低支持的 DSH 宿主版本是 `0.1.0-rc.8`**；更早版本不在支持范围内。
当前 0.2 与 0.3 预发布线同样支持，并已在 `0.2.1-rc.2` 和 `0.3.0-rc.1` 上验证。

DSH 0.2 及以后读取插件的 `engines.dsh` 范围——只看这一个字段，忽略
`peerDependencies`——所以本包声明 `"engines": { "dsh": ">=0.1.0-rc.8 <0.4.0-0" }`。
DSH 0.1.x 还没有 `engines.dsh`，仍读取 `@deepseek-ai/dsh-*` 的
`peerDependencies`；那些范围保持只覆盖它们对应的 0.1 线。

| DSH 宿主 | 配置行为 |
|---|---|
| 旧 Settings 接口（`0.1.0-rc.8` 至 `0.1.6-alpha.2`） | 使用 `settings.register()` / `get()` / `update()`。`0.1.2` 起使用 `installSection()`；`0.1.0` / `0.1.1` 则通过 Settings scope watcher 保持同步。宿主提供该槽位时，显示旧版 `settings.plugin.item` 配置卡。 |
| Loader Config 接口（`0.1.7-alpha.1`、`0.1.7-alpha.2` 及 `0.2.x` / `0.3.x`） | 读取 Loader entry，通过 `configEditor` 保存，并渲染当前的 `plugins.bundle.config` 配置卡。 |

Schema 刻意不使用只有新版才有的 `.volatile()` 字段，因此最早旧版宿主随附的
Schemastery 也能加载。DSH 0.1.0 / 0.1.1 没有导出两个可选的图像/工具调用 helper；
插件会使用它们原生的普通字符串 / 附件映射行为，因此文本和工具调用仍可使用。后续
DSH 预发布版只有在仍保留上述两类接口之一时才承诺支持；预发布 API 不视为稳定。
包内也提供了中英文 Plugin Manager 元数据；不读取这些资源的旧宿主会安全回退到
`package.json` 的英文说明。

## 为什么不直接用 DSH 自带的？

DSH 自带一个 LLM 适配器 `llm-pi-ai`（包名 `@deepseek-ai/dsh-llm-pi-ai`）。它默认什么都不做：设置里没有 `llm-pi-ai.providers.<route>` 之前，一条路由都不注册。刚装好的 DSH 里没有 OpenCode GO。

但它加一条很方便。pi-ai 自带一份模型目录，**设置 → 模型**会把这些 provider 全列出来让你点，`opencode-go` 就在里面。点一下就往 `llm-pi-ai.providers.opencode-go` 写一条，路由随即生效。

如果你用的就是这条，那它接这个网关有两个问题。

### 1. 模型清单是写死的

`llm-pi-ai` 的「获取可用模型」读的是 pi-ai 的**内置目录**，那是跟着 npm 包发出去的一个 JSON 文件。`opencode-go` 在里面，所以那个按钮连网都不上，直接把文件里的列表给你。

网关在两次 DSH 发版之间新增、改名、下架的模型，都要等 DSH 下次发版才看得见。而且没东西可刷新，因为它根本不联网。

本插件是运行时去读 OpenCode 发布的目录（`models.dev`，OpenCode 自己也用这份），挂载时读一次，每次获取再读一次，看到的就是网关现在的样子。已启用的模型会完整存在你的设置里，断网也能用。

### 2. 协议只能写在路由上

网关同一个地址后面有好几种协议，用错了直接失败：`union-alpha` 走 chat completions 报 **HTTP 500**，`grok-4.6` 报 **`not supported for format oa-compat`**。

协议本该从目录里读。但过期的目录不认识新模型，这种模型就没有协议。而 `llm-pi-ai` 只能在**路由**上指定协议，一指定就会盖掉这条路由下所有模型从目录读到的值。

所以不同协议的模型没法放在一条 `llm-pi-ai` 路由里，你得每种协议开一条，还得记住哪个模型归哪条。本插件是按**模型**定协议的，一条路由就够。能做到这点，前提正是元数据是实时的——所以这两个问题其实是一个。

## 有什么好处

- **模型和能力实时读**，想刷新就刷新，不用等 DSH 发版。
- **一条路由吃下所有协议**，不用开第二条，也不用记哪个模型归哪条。
- **不动 DSH 的文件。** 网关不认没有 `x-opencode-session` 的请求（HTTP 400）。会话 ID 由适配器自己发，不用装 fetch 包装，升级也不会被覆盖。
- **浏览器登录，不再手工管 key。** 在卡片上通过 OpenCode Console 设备授权登录账号，访问令牌自动续期；仍然兼容已存的旧版 API key。网关地址、真能验证当前凭据的连接测试、模型启用清单也都在这张卡片上。
- **能发现重复路由。** 要是在别处也配了 OpenCode GO，模型在选择器里会出现两次，卡片认得出并可以一键删掉多的那条。
- **中英双语。** Plugin Manager 说明、卡片文字和选择器里的能力标记都跟着 DSH 的语言走。

## 工作原理

```text
settings: dsh-opencode-go-plus          本插件自己的命名空间
  ├── providerRoute / baseURL / apiKeyEnv / modelSource
  ├── retries / timeoutMs / defaultContextWindow / defaultMaxTokens
  └── models: [{ id, name?, contextWindow?, maxTokens?, input?, reasoning?, efforts?, api? }]

credentials: OpenCode 账号 OAuth 会话（访问令牌/刷新令牌/工作空间，自动续期）
            或旧版 apiKeyEnv 引用（兼容回退）；两者都不进浏览器

ctx.llm.registerAdapter([providerRoute], OpenCodeGoAdapter)
```

本插件只注册适配器，**不往 DSH 的可配置 provider 目录里注册**。原因见[疑难](#疑难)。

### 协议编码

协议本身全部交给 [`@earendil-works/pi-ai`](https://www.npmjs.com/package/@earendil-works/pi-ai)（MIT）编码，也就是 DSH 官方 `llm-pi-ai` 用的同一个库，本插件一个都不自己实现。

`lib/pi-wire.js` 只做三件事：按模型挑协议、把 DSH 的对话转成 pi-ai 的 `Context`、把 pi-ai 的事件流转回 DSH 的 `StreamChunk`。这层转换跟协议无关，所以只写一份，不用写三份。

### 模型元数据

网关的 `GET /v1/models` 只返回 `id` / `object` / `created` / `owned_by`，没有任何能力信息，`/v1/models/{id}` 也是 404。

所以模型的信息来自 OpenCode 发布的目录（`https://models.dev/api.json` 里的 `opencode-go`），每个模型的协议就用它的 AI SDK 包名表示。优先级从高到低：

1. 你在 settings 里明确写的那条
2. 实时的公开目录
3. 都没有——协议不知道就直接报错，不猜

没有内置的模型表。卡片写回 settings 的是**完整条目**（含协议），所以目录连不上时，已启用的模型照样能用。

## 环境要求

- 装好 DSH，`web` profile 至少启动过一次
- Node.js ≥ 22.19.0（`@earendil-works/pi-ai` 的要求）
- OpenCode GO 订阅和 OpenCode 账号（在插件卡片上浏览器授权登录）

## 安装

```bash
# 发布后从 npm 安装
dsh plugin --profile web add dsh-opencode-go-plus

# 或者从本地 checkout 安装
dsh plugin --profile web add "$PWD"
```

然后重启 `dsh web`，浏览器硬刷新。

## 使用

打开 **设置 → 插件 → 插件配置 → "OpenCode GO Plus"**：

| 控件 | 作用 |
|---|---|
| 登录 OpenCode 账号 | 打开 OpenCode Console 授权页，在浏览器批准后自动保存登录凭据；可随时重新登录或退出登录。 |
| 网关地址 | 直接填了保存，地址进 settings。账号登录只用于官方 `https://opencode.ai` 网关。 |
| 测试连接 | 用当前登录态（或旧版密钥）测试**输入框里当前的网关地址**，不必先保存地址。对当前用到的每种协议各发一次请求，告诉你凭据到底能不能用。测的是未保存的地址时，结果里会写明。 |
| 模型列表 | 打开卡片就加载好网关的实时模型，直接可编辑，不用先点按钮。已启用的自动勾上，每行带上下文、输出上限和模态。 |
| 重新获取 | 重新读一次网关列表，比如上游新增了模型之后。 |
| 检查模型可用性 | 对**每一个已启用的模型**各发一次请求，报出提供方已经不再提供的那些，另外把被政策或地区限制的单独列出来。探测请求会在生成前被拒，不消耗 token。 |
| 搜索 / 筛选 | 按 id 或名字找；按 全部 / 已启用 / 未启用 和“多模态”组合筛选。列表可编辑后才出现。 |
| 全选 / 反选 / 清空 | **只对当前看得见的那些生效**。搜索完再点全选，不会把整张表都勾上。 |
| 启用所选 / 停用全部 | 只写入勾上的 id。全都不勾也是正常状态，等于全部停用。 |
| 在侧边栏显示套餐用量 | 即时开关（不用点保存）：侧边栏底部的用量组件立刻出现或消失，设置自己会存。 |

模型选择器里这个 provider 叫 **OpenCode GO Plus**，和官方的 `OpenCode GO` 区分开。

保存和登录互不影响：保存写网关地址，登录成功后凭据自动保存。账号登录的流程如下：

1. 点「登录 OpenCode 账号」，浏览器会打开授权页（卡片上也显示设备码和链接，弹窗被拦也能点）。
2. 在浏览器确认设备码并批准。授权页可能把本插件显示为 **Unknown client**——这是插件通过 OpenCode 的动态客户端注册生成的独立公开客户端，不是复用了别的应用身份。
3. 如果账号只有一个工作空间，卡片自动完成；如果有多个，卡片会让你选择要在本插件中使用哪一个，不会替你猜计费工作空间。
4. 登录后模型调用、连接测试、模型可用性检查和套餐用量都使用同一份账号会话；令牌过期前自动用单次有效的刷新令牌续期。授权或刷新令牌不会被发送到浏览器，刷新也不会被并发请求重复消费。账号会话的推理请求走 `https://opencode.ai/inference/go/...` 下的规范协议路径（Anthropic Messages 与 OpenAI 协议各自的路由），并带上工作空间请求头；套餐用量读取 Console 的 Go 状态接口。旧版 API key 仍走配置的网关地址和 `/v1/usage`。

卡片提供「退出登录」：会尽力向 OpenCode 撤销令牌并清除本地会话。若账号令牌失效或被撤销，重新登录即可。使用自定义反代地址时，插件**不会**把 OpenCode 账号令牌发到该地址——有旧版 API key 就回退到它，否则会明确报错；官方网关不填任何 key。

### 已经下线的模型

`/v1/models` 只是个广告位，不是事实来源 —— 提供方早就撤掉的模型，它照样列着。`union-alpha` 在被撤之后还一直挂在列表里，直到每次调用都开始报 `Model is unavailable.`。所以本插件会分两件事告诉你：

- **目录已不再收录，可能已下线** —— 打开卡片就能看到，不花任何请求。目录是元数据的来源，它撤掉的模型，协议和能力都再也刷新不了了。但这只是线索，不是证据：新模型总是先在网关上出现，目录过一阵才跟上。
- **提供方已不再提供** —— 点「检查模型可用性」之后才给，这是实打实的结论。它还会把「已下线」和「被政策或地区限制」分开，因为这两种要采取的办法完全不同。

两种情况卡片都会给一个「移除这些模型并保存」，点下去立刻提交。唯一的例外是列表里还有未应用的改动：这时它会让你先应用或放弃，而不是默默覆盖掉。

在对话里输入 `/opencode-go-plus-refresh` 可以全量同步一次。

### 套餐用量

卡片上的**「在侧边栏显示套餐用量」**开关控制一个侧边栏底部组件（`sidebar.footer.action` 槽位——原来独立用法插件 `dsh-opencode-go-usage` 画的位置，现已并进来）：

- 侧边栏展开：每个额度窗口一条进度条——滚动（5h）、每周、月额度——各自带重置倒计时（悬停看精确本地时间），用量过 70% 变黄、过 90% 变红；
- 侧边栏收起：一个月额度百分比的小徽标；
- `/opencode-go-plus-usage` 在对话里打印同样的数字；
- 如果还装着独立的 `dsh-opencode-go-usage` 插件，**会看到两个用量条**——移除它（`dsh plugin --profile web remove dsh-opencode-go-usage`）。本插件完整覆盖它的功能，只有两处没有搬：npm 更新徽标，以及给 `llm-pi-ai` 路由补 `x-opencode-session` 的 fetch 包装——Plus 的适配器自己带这个头，本来就不需要。
- 数字来自上游本身：账号登录读取 Console 的 Go 状态接口（`/console/api/go/status`），旧版 API key 读取网关的 `GET {base}/v1/usage`。两者都由 host 端同源代理 + 60 秒缓存，登录凭据不进浏览器；组件上的**刷新**会强制重读（POST 跳过缓存），后台轮询则走缓存——开多少个标签页，上游每分钟也只被调用一次；
- 关掉这个框**同时**停掉后台请求——host 端点会直接回 `{ disabled: true }`，一次网关调用都不发。`/opencode-go-plus-usage` 命令照常用：开关管的是组件，不是数据。

## 配置参考

`~/.dsh/settings.yaml` 里的 `dsh-opencode-go-plus` 分节（用卡片改也行）：

| key | 默认 | 说明 |
|---|---|---|
| `providerRoute` | `opencode-go-plus` | 本适配器占用的路由键 |
| `baseURL` | `https://opencode.ai/zen/go` | 网关地址（版本段按协议自动补） |
| `apiKeyEnv` | `OPENCODE_GO_API_KEY` | 旧版 API key 的凭据引用（兼容回退）；卡片已不再要求手工填写，账号登录优先使用自己的 OAuth 会话 |
| `modelSource` | `catalog` | `catalog` 提供目录里的全部模型，`selected` 只提供 `models` 里的 |
| `retries` | `3` | 瞬时失败重试几次（聊天请求也用这个） |
| `timeoutMs` | `15000` | 读目录和拉网关列表的单次超时 |
| `streamTimeoutMs` | `300000` | **聊天**请求的单次超时。必须显式设置：否则 Anthropic SDK 会用自己 10 分钟的默认值，连接卡住时整轮就一直挂着，而不是及时失败进入重试 |
| `defaultContextWindow` | `262144` | 目录没写容量时用这个上下文窗口 |
| `defaultMaxTokens` | `32768` | 每次**请求**要多少输出，不是模型能力 |
| `showUsage` | `true` | 在侧边栏底部显示套餐用量组件；设为 `false` 后连后台用量请求都不发 |
| `models` | `[]` | 启用清单，含义看 `modelSource` |

`modelSource` 是为了区分空数组的两种意思，免得「全都不勾」被当成「还没选」：

| `modelSource` | `models` | 实际提供 |
|---|---|---|
| `catalog`（默认） | `[]` | 实时目录里的全部模型 |
| `catalog` | 非空 | 只有这些 |
| `selected` | `[]` | **一个都不提供** |
| `selected` | 非空 | 只有这些 |

条目字段：`id`（必填）、`name`、`contextWindow`、`maxTokens`、`input`（`["text","image"]`）、`reasoning`、`efforts`（思考档位，档位 id 就是要发出去的值）、`offWire`（关闭档位实际发什么，比如 `hy3` 要发 `"none"`）、`api`（`openai-completions` / `anthropic-messages` / `openai-responses`）。

## 怎么从自带的那条迁移过来

**什么都不用先删。** 本插件占用的路由键是 `opencode-go-plus`，自带那条一般叫 `opencode-go`。键不一样就能共存，模型选择器里两条都会列出来，你可以并排试，再决定留哪个。

自带那条用 `OPENCODE_GO_API_KEY` 的 API key；本插件优先使用账号登录，但检测到已存的旧版 `OPENCODE_GO_API_KEY` 且未登录时仍会回退使用它，所以不必先删旧配置。

最省事的做法是完全不搬模型字段：在卡片上登录 OpenCode 账号（或继续用旧版 key），在它加载出来的列表里勾上要的就行。名字、容量、模态、协议都会从目录补全。

真要整段复制的话，这些字段原样能用：`baseURL`、`apiKeyEnv`、`models[].id`、`models[].name`、`models[].contextWindow`、`models[].maxTokens`、`models[].input`。

三处不一样：

| `llm-pi-ai` | 本插件 | 为什么 |
|---|---|---|
| `api`（路由级） | `api`（**每个模型一个**） | 本插件的核心：一条路由跑多种协议。目录里已经写好了，基本不用自己填。 |
| `models[].reasoningEfforts`（`{high: "high"}`） | `models[].efforts`（`["high"]`）加 `offWire` | 档位 id 就是要发出去的值，只有「关闭」需要单独说明。 |
| `models[].compat` | 不支持 | pi-ai 适配层的东西，这里没有对应概念。 |

还有两处行为不一样：

- **`input: []` 是「听目录的」**，和 pi-ai 一样（它的 `declaredInput` 遇到空数组返回 `undefined`）。照抄 `input: []` **不会**把图文能力弄丢。
- **`maxTokens` 是模型上限，不是请求上限。** pi-ai 会把显式写的 `maxTokens` 当成每次请求要的输出；本插件的请求上限是 `defaultMaxTokens`（默认 32768），再按模型上限裁一下。直接填模型上限，等于每发一次请求就找网关要那么多输出。

### 怎么把旧的那条删掉

**默认没什么要关的。** `llm-pi-ai` 本来就不注册路由，`opencode-go` 是因为你加过才存在。跑通本插件后你也可以留着，只是同一个网关上挂了两个 provider，共用的模型在选择器里会列两次。

卡片会自己发现：OpenCode GO 要是配在别处，卡片会写出来，并给一个**删掉 xxx** 的按钮。它只删那一条，同一份配置里别的东西（包括别的 provider）都留着。插件启动时也会往日志里写一条，因为重复是出现在模型选择器里的，你不一定会去开那张卡片。

判断依据是**这条路由配没配**，不是看地址：`opencode-go` 就是 OpenCode GO，指官方域名还是反代都算；完全没填内容的路由（`opencode-go: {}`，也就是在设置→模型 里点一下加出来的样子）也算，因为它照样服务整个目录。只是 pi-ai **能加但你没加**的 provider 不算。

**唯一要先确认的：** 如果默认模型还指着要删的那条路由，下一次请求会直接报 `NO_ADAPTER`（`no adapter registered for provider "opencode-go"`）。先把默认模型改到本插件的路由（`opencode-go-plus`）或别的 provider，再删。默认模型还指着它的时候，卡片会**拒绝删除**，不会给你留个坏掉的默认值。

想自己动手也行：**设置 → 模型**里有删除按钮，或者从 `~/.dsh/settings.yaml` 里删掉 `llm-pi-ai.providers.opencode-go` 整段。

删掉旧路由不会动凭据：本插件的账号会话独立保存；若仍在使用旧版 key，两条路由读的都是同一个 `OPENCODE_GO_API_KEY`，删了旧路由也不影响本插件。

## 疑难

- **「设置 → 模型」里为什么没有它？** 那个页面只认它自己写死的两种布局（`llm-deepseek`、`llm-pi-ai`），别的插件一律只显示一句「请编辑 settings.yaml」，一个可编辑的字段都不给。硬塞进去只会多一条点不动的死条目，所以本插件不去注册。配置都用插件卡片——聊天里的模型选择器读的是适配器注册表，跟那个页面没关系，什么都不缺。
- **模型报 "has no known wire protocol"。** 它存下来的条目里没有 `api`，当时目录又连不上。联网时在卡片里启用一次（会记下协议），或者直接给这条加上 `api`。
- **`Invalid API key` / 401，或提示重新登录。** 账号登录已过期/被撤销，或旧版 key 不对、订阅过期。重新登录，或用卡片上的测试连接确认。
- **登录页显示 Unknown client。** 正常：本插件不冒充官方客户端，而是注册自己的独立 OAuth 客户端。核对卡片上的设备码与浏览器一致后再批准；不要在其他网址输入这个设备码。
- **当前网关是自定义地址。** 账号令牌只发给 `https://opencode.ai`，不会发到反代。把网关地址改回官方地址登录，或继续使用旧版 API key。
- **模型被 403 拒绝（政策或地区）。** 网关把政策拦截报成 `DataPolicyError`，把地区封锁报成 `RegionError`，状态码都是 403。这两种都不是凭据问题，所以插件不把它们归到 `AUTH`——而 `AUTH` 恰好是 DSH 聊天和轨迹界面唯一会替换成固定文案「API 密钥无效」的码，原文会被丢掉。这样一来真实报文就能到界面上，包括 `DataPolicyError` 里那条同意链接。403 是永久拒绝，不会重试。遇到 `DataPolicyError`，去报文里那个链接同意该模型的数据使用条款；遇到 `RegionError`，说明这个模型不在你所在地区提供服务。
- **某一轮报 "Connection error." / `PI_AI_ERROR`。** 提供方根本没回话——连接被断开，或反代卡住。这类会被判为 `TRANSPORT` 并按 `retries` 重试；`streamTimeoutMs` 限制单次尝试最多挂多久。
- **已启用的模型突然不能用了（报 `Model is unavailable.`）。** 见「已经下线的模型」那一节。网关会一直挂着已经撤掉的模型，所以启用着的模型可能悄悄烂掉；点「检查模型可用性」会把它们列出来，卡片上可以一键移除。
- **偶尔 503。** 网关上游池子时不时满，会按 `retries` 重试。
- **改了没反应。** 重启 `dsh web`，浏览器硬刷新。

## 许可

MIT
