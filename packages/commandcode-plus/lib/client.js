// dsh-commandcode-plus — browser half.
//
// Hand-authored client bundle in the DSH module-loader factory format:
// `window.__ModuleLoader__.load({ id, factory })`. The factory receives the
// module-table `require`, so only shell-externalized modules may be imported
// (react / react/jsx-runtime are in the static table).
window.__ModuleLoader__.load({
	id: "dsh-commandcode-plus",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		let react_jsx_runtime = require("react/jsx-runtime");
		let react = require("react");

		// ── locale dictionaries ──
		const NS = "dsh-commandcode-plus";
		const zh = {
			"cap.context": "{value} 上下文",
			"cap.output": "{value} 输出",
			"cap.image": "图文",
			"cap.reasoning": "推理",
			"cap.protocol.chat": "Chat",
			"cap.protocol.responses": "Responses",
			"cap.protocol.messages": "Messages",
			"cap.protocol.alpha": "Alpha CLI",
			"cap.unknown": "能力未标注",
			"cap.planNeeds": "需 {plan} 套餐",
			"cap.clientOnly": "CLI 目录独有",
			"widget.credits": "月额度",
			"widget.fiveHour": "5 小时窗口",
			"widget.weekly": "每周窗口",
			"widget.usedPct": "已用 {pct}%",
			"widget.resetsIn": "{time} 后重置",
			"widget.resetsAt": "{date} 重置",
			"widget.refresh": "刷新",
			"btn.refreshUsage": "刷新用量",
			"widget.planDays": "{plan} · {days} 天后续费",
			"widget.railFallback": "CC",
			"config.loadFailed": "读取配置失败：{msg}",
			"save.failed": "保存失败：{msg}",
			"save.ok": "已保存。网关 {url}{key}",
			"save.keySet": "，密钥已配置",
			"save.keyUnset": "，尚未配置密钥",
			"test.failed": "连接失败：{msg}",
			"test.api.anthropic": "Anthropic 协议",
			"test.api.openai": "OpenAI 协议",
			"test.api.responses": "OpenAI Responses 协议",
			"test.api.alpha": "Alpha CLI 协议",
			"test.ok": "连接正常：凭据有效 · {summary} · {ms} ms",
			"test.blocked": " · 但 {detail}",
			"test.unsaved": " · 测的是输入框里的值，尚未保存",
			"hint.upgrade": "该密钥没有 Provider API 权限（upgrade_required）：$1 Go 套餐请把接入通道切换为 alpha（实验性）后重试。",
			"hint.upgradeAlpha": "alpha 通道同样被拒绝（upgrade_required）：请确认套餐、密钥与 CLI 版本（alphaVersion）是否匹配。",
			"test.passed": "已通过",
			"fetch.failed": "获取失败：{msg}",
			"apply.failed": "应用失败：{msg}",
			"apply.none": "已停用全部模型，模型选择器中将不再显示。",
			"apply.ok": "已启用 {n} 个模型。",
			"title.loading": "读取中…",
			"title.count": "{n} 个模型已启用",
			"desc": "连接 Command Code 网关，并选择要在此启用的模型。",
			"section.connection": "连接",
			"section.usage": "用量与额度",
			"section.models": "模型",
			"login.title": "账号登录（Command Code Studio）",
			"login.start": "用 Command Code 账号登录",
			"login.starting": "正在启动…",
			"login.openLink": "在浏览器中打开 Command Code",
			"login.popupBlocked": "若浏览器未自动打开窗口，请点击下方链接完成授权。",
			"login.waiting": "请在浏览器确认登录，本卡片会自动完成配置…",
			"login.expiresIn": "剩余有效期 {time}",
			"login.cancel": "取消",
			"login.cancelling": "取消中…",
			"login.logout": "退出登录",
			"login.loggingOut": "退出中…",
			"login.logoutOk": "已退出登录并清除本地密钥。",
			"login.failed": "登录操作失败：{msg}",
			"login.signedIn": "已通过浏览器登录",
			"login.signedInUser": "已登录 @{user}",
			"login.orManual": "或手动粘贴 Studio API 密钥（如 SSH/无界面环境）：",
			"field.baseUrl": "网关地址",
			"field.channel": "接入通道",
			"channel.providerTitle": "Provider API · 官方接口",
			"channel.providerDesc": "文档化的 OpenAI / Anthropic 兼容接口。GOAT、Pro、Max、Provider、Team 套餐可用；$1 Go 套餐没有此接口权限。",
			"channel.alphaTitle": "Alpha · CLI 通道（实验性）",
			"channel.alphaDesc": "$1 Go 套餐唯一可用的通道，复用 CLI 的未公开 /alpha/generate 接口；上游可能随时改动，并可能违反服务条款。",
			"channel.recommended": "推荐",
			"channel.detectedPlan": "检测到套餐：{plan}",
			"channel.alphaWarn": "Alpha 通道是实验性、未公开的接口，存在 ToS 风险；出现异常时可切回 Provider API。",
			"channel.switchAlpha": "切换到 alpha",
			"field.alphaVersion": "CLI 版本（高级）",
			"alphaVersion.hint": "作为 x-command-code-version 发送，用于匹配网关的 CLI 事件格式；除非上游要求，不要主动升级。",
			"field.showUsage": "在侧边栏显示套餐用量",
			"filter.onlyAvailable": "只看套餐可用",
			"filter.failed": "切换筛选失败：{msg}",
			"models.plan": "当前套餐：{plan}",
			"models.hiddenByPlan": "已隐藏 {n} 个需更高档位的模型",
			"showUsage.hint": "开启后在左侧边栏底部显示额度与滚动窗口进度条；拨动即生效并自动保存，关闭后不再请求任何账单接口。",
			"usage.loading": "正在读取用量…",
			"usage.none": "该账号暂无可用用量数据（账单接口未返回额度）。",
			"usage.failed": "用量读取失败：{msg}",
			"key.configured": "密钥已配置",
			"key.unconfigured": "未配置密钥",
			"key.placeholderSet": "已配置，留空则不修改",
			"key.placeholderNew": "粘贴 API 密钥",
			"key.label": "API 密钥",
			"btn.saving": "保存中…",
			"btn.save": "保存",
			"btn.testing": "测试中…",
			"btn.test": "测试连接",
			"conn.hint": "保存会把上面的地址、密钥与通道写入配置；测试连接直接测当前表单值，不必先保存。",
			"models.loading": "正在读取模型配置…",
			"models.all": "尚未固定模型清单，当前提供全部可用模型。",
			"models.selected": "当前仅提供所选模型；取消全部勾选即可停用。",
			"models.via": "候选来源：{url}",
			"models.stale": "以下模型已下线：{ids}",
			"models.undocumented": "以下模型目录已不再收录，可能已下线：{ids}",
			"btn.checking": "检查中…",
			"btn.check": "检查模型可用性",
			"check.ok": "已检查 {n} 个模型，全部可用 · {ms} ms",
			"check.blocked": " · 另有被政策或地区限制的：{ids}",
			"check.unavailable": "以下模型网关仍在列出，但提供方已不再提供：{ids}（已检查 {n} 个 · {ms} ms）",
			"check.unknown": "以下模型未能确认状态（凭据、网络或协议问题）：{ids}（已检查 {n} 个 · {ms} ms）",
			"check.restricted": "已检查 {n} 个模型，其中以下被政策或地区限制：{ids}（{ms} ms）",
			"check.failed": "检查失败：{msg}",
			"check.removed": "已移除并保存：{ids}（现在启用 {n} 个）",
			"check.dirty": "当前有未应用的改动，请先点「启用所选」或「放弃更改」，再移除这些模型。",
			"check.loadFirst": "模型列表还没加载好；请点「刷新列表」后再运行可用性检查。",
			"check.drop": "移除这些模型并保存",
			"row.undocumented": "目录未收录",
			"btn.fetching": "刷新中…",
			"btn.refetch": "刷新列表",
			"search.placeholder": "搜索模型",
			"count": "已选 {picked} / {total}",
			"count.visible": "已选 {picked} / {total} · 显示 {visible}",
			"filter.label": "筛选模型",
			"filter.multimodal": "多模态",
			"filter.all": "全部",
			"filter.on": "已启用",
			"filter.off": "未启用",
			"sel.allVisible": "全选显示项",
			"sel.all": "全选",
			"sel.invert": "反选",
			"sel.clearVisible": "取消显示项",
			"sel.clear": "清空",
			"list.empty": "没有可用模型。",
			"list.noMatch": "没有匹配的模型。",
			"btn.applying": "应用中…",
			"btn.disableAll": "停用全部模型",
			"btn.enable": "启用所选 ({n})",
			"btn.discard": "放弃更改",
			"dirty": "有未保存的更改",
			"conflict.title": "模型重复了",
			"conflict.body": "你在其他配置（{ns} / {provider}）里也启用了 Command Code，所以这些模型会出现两次。",
			"conflict.models": "（{n} 个模型）",
			"conflict.remove": "删掉 {provider}",
			"conflict.removing": "移除中…",
			"conflict.removed": "已移除路由 {provider}。",
			"conflict.failed": "移除失败：{msg}"
		};
		const en = {
			"cap.context": "{value} context",
			"cap.output": "{value} output",
			"cap.image": "Image",
			"cap.reasoning": "Reasoning",
			"cap.protocol.chat": "Chat",
			"cap.protocol.responses": "Responses",
			"cap.protocol.messages": "Messages",
			"cap.protocol.alpha": "Alpha CLI",
			"cap.unknown": "Capabilities unknown",
			"cap.planNeeds": "Needs {plan}",
			"cap.clientOnly": "Catalog-only",
			"widget.credits": "Monthly",
			"widget.fiveHour": "5-hour window",
			"widget.weekly": "Weekly window",
			"widget.usedPct": "{pct}% used",
			"widget.resetsIn": "Resets in {time}",
			"widget.resetsAt": "Resets {date}",
			"widget.refresh": "Refresh",
			"btn.refreshUsage": "Refresh usage",
			"widget.planDays": "{plan} · {days}d left",
			"widget.railFallback": "CC",
			"config.loadFailed": "Could not load configuration: {msg}",
			"save.failed": "Save failed: {msg}",
			"save.ok": "Saved. Gateway {url}{key}",
			"save.keySet": ", API key configured",
			"save.keyUnset": ", API key not configured",
			"test.failed": "Connection failed: {msg}",
			"test.api.anthropic": "Anthropic protocol",
			"test.api.openai": "OpenAI protocol",
			"test.api.responses": "OpenAI Responses protocol",
			"test.api.alpha": "Alpha CLI protocol",
			"test.ok": "Connected: credential accepted · {summary} · {ms} ms",
			"test.blocked": " · but {detail}",
			"test.unsaved": " · tested the field values, which are not saved yet",
			"hint.upgrade": "This key has no Provider API access (upgrade_required). On the $1 Go plan, switch the channel to alpha (experimental) and retry.",
			"hint.upgradeAlpha": "The alpha channel was refused too (upgrade_required). Check the plan, the key, and the CLI version (alphaVersion).",
			"test.passed": "passed",
			"fetch.failed": "Fetch failed: {msg}",
			"apply.failed": "Apply failed: {msg}",
			"apply.none": "All models disabled; the picker no longer lists them.",
			"apply.ok": "Enabled {n} model(s).",
			"title.loading": "Loading…",
			"title.count": "{n} model(s) enabled",
			"desc": "Connect your Command Code gateway and pick the models to use here.",
			"section.connection": "Connection",
			"section.usage": "Usage and quota",
			"section.models": "Models",
			"login.title": "Account sign-in (Command Code Studio)",
			"login.start": "Sign in with Command Code",
			"login.starting": "Starting…",
			"login.openLink": "Open Command Code in browser",
			"login.popupBlocked": "If no browser tab opened automatically, click the link below to finish signing in.",
			"login.waiting": "Complete sign-in in your browser; this card updates automatically…",
			"login.expiresIn": "Expires in {time}",
			"login.cancel": "Cancel",
			"login.cancelling": "Cancelling…",
			"login.logout": "Sign out",
			"login.loggingOut": "Signing out…",
			"login.logoutOk": "Signed out and cleared stored credentials.",
			"login.failed": "Sign-in failed: {msg}",
			"login.signedIn": "Signed in via browser",
			"login.signedInUser": "Signed in as @{user}",
			"login.orManual": "Or paste a Studio API key manually (e.g. headless / SSH environments):",
			"field.baseUrl": "Gateway URL",
			"field.channel": "Channel",
			"channel.providerTitle": "Provider API · documented",
			"channel.providerDesc": "The documented OpenAI/Anthropic-compatible API. Works on GOAT, Pro, Max, Provider and Team plans; the $1 Go plan has no access.",
			"channel.alphaTitle": "Alpha · CLI transport (experimental)",
			"channel.alphaDesc": "The only transport the $1 Go plan has; reuses the CLI's undocumented /alpha/generate endpoint. Upstream may change it, and it may violate the terms of service.",
			"channel.recommended": "Recommended",
			"channel.detectedPlan": "Detected plan: {plan}",
			"channel.alphaWarn": "The alpha channel is an experimental, undocumented transport and carries ToS risk. Switch back to Provider API if anything misbehaves.",
			"channel.switchAlpha": "Switch to alpha",
			"field.alphaVersion": "CLI version (advanced)",
			"alphaVersion.hint": "Sent as x-command-code-version to match the gateway's CLI event format. Do not bump it unless upstream requires it.",
			"field.showUsage": "Show plan usage in the sidebar",
			"filter.onlyAvailable": "Only usable models",
			"filter.failed": "Could not update filter: {msg}",
			"models.plan": "Plan: {plan}",
			"models.hiddenByPlan": "{n} model(s) need a higher plan",
			"showUsage.hint": "Shows credits and rolling-window bars at the bottom of the sidebar. Applies and saves immediately; off makes no billing request.",
			"usage.loading": "Loading usage…",
			"usage.none": "No usage data for this account (the billing routes returned no limits).",
			"usage.failed": "Could not read usage: {msg}",
			"key.configured": "API key configured",
			"key.unconfigured": "API key not configured",
			"key.placeholderSet": "Configured — leave blank to keep",
			"key.placeholderNew": "Paste the API key",
			"key.label": "API key",
			"btn.saving": "Saving…",
			"btn.save": "Save",
			"btn.testing": "Testing…",
			"btn.test": "Test connection",
			"conn.hint": "Save stores the URL, key, and channel below; Test connection probes the current field values without saving first.",
			"models.loading": "Loading model configuration…",
			"models.all": "No fixed list yet; every available model is served.",
			"models.selected": "Only the selected models are served; clear the selection to disable all.",
			"models.via": "Candidates from {url}",
			"models.stale": "No longer offered: {ids}",
			"models.undocumented": "No longer in the catalog, possibly retired: {ids}",
			"btn.checking": "Checking…",
			"btn.check": "Check model availability",
			"check.ok": "Checked {n} model(s), all available · {ms} ms",
			"check.blocked": " · also restricted by policy or region: {ids}",
			"check.unavailable": "The gateway still lists these, but the provider no longer serves them: {ids} (checked {n} · {ms} ms)",
			"check.unknown": "Could not verify these models (credential, network, or protocol problem): {ids} (checked {n} · {ms} ms)",
			"check.restricted": "Checked {n} model(s); restricted by policy or region: {ids} ({ms} ms)",
			"check.failed": "Check failed: {msg}",
			"check.removed": "Removed and saved: {ids} ({n} now enabled)",
			"check.dirty": "There are unapplied changes; click Enable selected or Discard changes first, then remove these models.",
			"check.loadFirst": "The model list has not loaded yet; press Refresh list and run the availability check afterwards.",
			"check.drop": "Remove these models and save",
			"row.undocumented": "Not in catalog",
			"btn.fetching": "Refreshing…",
			"btn.refetch": "Refresh list",
			"search.placeholder": "Search models",
			"count": "{picked} / {total} selected",
			"count.visible": "{picked} / {total} selected · {visible} shown",
			"filter.label": "Filter models",
			"filter.multimodal": "Multimodal",
			"filter.all": "All",
			"filter.on": "Enabled",
			"filter.off": "Disabled",
			"sel.allVisible": "Select shown",
			"sel.all": "Select all",
			"sel.invert": "Invert",
			"sel.clearVisible": "Clear shown",
			"sel.clear": "Clear",
			"list.empty": "No models available.",
			"list.noMatch": "No matching models.",
			"btn.applying": "Applying…",
			"btn.disableAll": "Disable all models",
			"btn.enable": "Enable selected ({n})",
			"btn.discard": "Discard changes",
			"dirty": "Unsaved changes",
			"conflict.title": "These models are listed twice",
			"conflict.body": "You also enabled Command Code in {ns} ({provider}), so these models appear twice.",
			"conflict.models": "({n} models)",
			"conflict.remove": "Delete {provider}",
			"conflict.removing": "Removing…",
			"conflict.removed": "Removed route {provider}.",
			"conflict.failed": "Removal failed: {msg}"
		};

		const API = {
			info: "/dsh-commandcode-plus/models-info",
			apply: "/dsh-commandcode-plus/models-apply",
			config: "/dsh-commandcode-plus/config",
			test: "/dsh-commandcode-plus/test",
			check: "/dsh-commandcode-plus/models-check",
			usage: "/dsh-commandcode-plus/usage",
			removeRoute: "/dsh-commandcode-plus/remove-route",
			loginStart: "/dsh-commandcode-plus/login/start",
			loginStatus: "/dsh-commandcode-plus/login/status",
			loginCancel: "/dsh-commandcode-plus/login/cancel",
			logout: "/dsh-commandcode-plus/logout"
		};

		// ── usage visibility & refresh signals, shared with sidebar widget ──
		let usageEnabledSignal = null;
		const usageEnabledListeners = new Set();
		function announceUsageEnabled(value) {
			usageEnabledSignal = value === true;
			for (const listener of usageEnabledListeners) listener(usageEnabledSignal);
		}
		const usageRefreshListeners = new Set();
		function announceUsageRefresh() {
			for (const listener of usageRefreshListeners) listener();
		}

		// ── styles (injected once; scoped to ccgp-/ccgw- to avoid collisions) ──
		const CSS_ID = "dsh-commandcode-plus/card.css";
		const CSS_TEXT = [
				// @dsh-card-css-start — generated from packages/plugin-kit/lib/client-theme.js by `pnpm sync:ui`; do not edit by hand
				".ccgp-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;list-style:none;background:var(--dsw-alias-bg-layer-3);padding:14px 16px;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;box-sizing:border-box;min-width:0}",
				".ccgp-head{display:flex;flex-direction:column;gap:4px;min-width:0}",
				".ccgp-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}",
				".ccgp-title{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:1.4;overflow-wrap:anywhere}",
				".ccgp-desc{margin:0;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.5}",
				".ccgp-badge{display:inline-flex;align-items:center;box-sizing:border-box;min-height:18px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:500;line-height:16px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);white-space:nowrap}",
				".ccgp-section{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l2);min-width:0}",
				".ccgp-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}",
				".ccgp-section-title{margin:0;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0;color:var(--dsw-alias-label-primary)}",
				".ccgp-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}",
				".ccgp-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}",
				".ccgp-line{margin:0;padding:2px 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}",
				".ccgp-ok{color:var(--dsw-alias-state-success-primary)}",
				".ccgp-err{color:var(--dsw-alias-state-error-primary)}",
				".ccgp-warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".ccgp-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;row-gap:8px;min-width:0}",
				".ccgp-row-top{align-items:flex-start}",
				".ccgp-col{display:flex;flex-direction:column;gap:8px;min-width:0}",
				".ccgp-field-group{flex:1 1 220px;min-width:min(180px,100%);max-width:100%;display:flex;flex-direction:column;gap:4px;box-sizing:border-box}",
				".ccgp-field-group.ccgp-field-grow{flex:2 1 320px}",
				".ccgp-field-group.ccgp-field-compact{flex:1 1 200px;max-width:320px}",
				".ccgp-field{flex:1 1 180px;min-width:min(180px,100%);max-width:100%;box-sizing:border-box;height:32px;padding:0 10px;font:inherit;font-size:13px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}",
				".ccgp-field-group>.ccgp-field{flex:0 0 auto;width:100%;min-width:0}",
				".ccgp-select-wrap{position:relative;display:flex;align-items:center;flex:1 1 180px;min-width:min(180px,100%);max-width:100%}",
				".ccgp-field-group>.ccgp-select-wrap{flex:0 0 auto;width:100%}",
				".ccgp-select-wrap>.ccgp-field{appearance:none;-webkit-appearance:none;width:100%;min-width:0;padding-right:32px;padding-top:0;padding-bottom:0;line-height:30px;cursor:pointer}",
				".ccgp-select-wrap>.ccgp-field:disabled{cursor:default}",
				".ccgp-select-wrap::after{content:\"\";position:absolute;right:12px;top:50%;width:6px;height:6px;border-right:1.5px solid var(--dsw-alias-label-secondary);border-bottom:1.5px solid var(--dsw-alias-label-secondary);transform:translateY(-65%) rotate(45deg);pointer-events:none}",
				".ccgp-field:disabled{opacity:.5}",
				".ccgp-field:focus-visible,.ccgp-btn:focus-visible,.ccgp-link:focus-visible,.ccgp-chip:focus-visible,.ccgp-seg-btn:focus-visible,.ccgp-check input:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}",
				".ccgp-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:32px;font:inherit;cursor:pointer;border-radius:16px;padding:0 14px;font-size:13px;line-height:20px;text-align:center;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);background:none;text-decoration:none}",
				".ccgp-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
				".ccgp-btn:disabled{opacity:.5;cursor:default}",
				".ccgp-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}",
				".ccgp-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}",
				".ccgp-link{cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-decoration:none}",
				".ccgp-link:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".ccgp-link:disabled{opacity:.4;cursor:default}",
				".ccgp-check{display:inline-flex;align-items:center;gap:6px;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:default}",
				".ccgp-check:has(input:not(:disabled)){cursor:pointer}",
				".ccgp-check input{flex:none;margin:0}",
				".ccgp-options{display:flex;flex-direction:column;gap:8px}",
				".ccgp-option{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 10px;cursor:default;background:var(--dsw-alias-bg-layer-2);box-sizing:border-box}",
				".ccgp-option:has(input:not(:disabled)){cursor:pointer}",
				".ccgp-option:hover:has(input:not(:disabled)){background:var(--dsw-alias-interactive-bg-hover)}",
				".ccgp-option[data-selected=\"true\"]{border-color:var(--dsw-alias-button-primary-fill)}",
				".ccgp-option input{margin-top:3px;flex:none}",
				".ccgp-option-body{display:flex;flex-direction:column;gap:2px;min-width:0}",
				".ccgp-option-title{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);font-weight:500;display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
				".ccgp-option-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}",
				".ccgp-pending{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}",
				".ccgp-code-box{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
				".ccgp-code{font-family:var(--ds-font-family-code);font-size:14px;font-weight:600;letter-spacing:.08em;user-select:all;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}",
				".ccgp-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}",
				".ccgp-toolbar-actions{display:inline-flex;align-items:center;gap:10px;margin-left:auto}",
				".ccgp-count{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}",
				".ccgp-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;overflow:hidden}",
				".ccgp-seg-btn{box-sizing:border-box;height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:none;border-radius:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}",
				".ccgp-seg-btn+.ccgp-seg-btn{border-left:1px solid var(--dsw-alias-border-l2)}",
				".ccgp-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".ccgp-seg-btn[aria-pressed=\"true\"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
				".ccgp-seg-btn[aria-pressed=\"true\"]:hover{background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}",
				".ccgp-seg-btn:focus-visible{outline-offset:-2px}",
				".ccgp-chip{box-sizing:border-box;min-height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}",
				".ccgp-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
				".ccgp-chip:disabled{opacity:.5;cursor:default}",
				".ccgp-chip[aria-pressed=\"true\"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
				".ccgp-chip[aria-pressed=\"true\"]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}",
				".ccgp-list{display:flex;flex-direction:column;gap:1px;margin:0;padding:4px;list-style:none;max-height:min(340px,42vh);overflow-y:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;box-sizing:border-box}",
				".ccgp-cand{border-radius:6px;display:flex;align-items:flex-start;gap:8px;padding:5px 8px;cursor:pointer;min-width:0}",
				".ccgp-cand:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".ccgp-cand input{flex:none;margin-top:2px}",
				".ccgp-cand-body{flex:1;min-width:0}",
				".ccgp-cand-name{font-size:13px;line-height:17px;color:var(--dsw-alias-label-primary);font-weight:500;overflow-wrap:anywhere}",
				".ccgp-cand-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}",
				".ccgp-cand-key{font-family:var(--ds-font-family-code)}",
				".ccgp-tag{display:inline-block;margin-left:6px;padding:0 5px;border-radius:4px;font-size:10px;line-height:15px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary);vertical-align:middle}",
				".ccgp-usage{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}",
				".ccgp-window{display:flex;flex-direction:column;gap:3px;margin:2px 0}",
				".ccgp-window-head{display:flex;justify-content:space-between;gap:8px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}",
				".ccgp-bar{height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden;min-width:120px}",
				".ccgp-bar>span{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary)}",
				// @dsh-card-css-end
				// ── sidebar usage widget styles ──
				// @dsh-sidebar-css-start — generated from packages/plugin-kit/lib/client-theme.js by `pnpm sync:ui`; do not edit by hand
				".ccgw-widget{box-sizing:border-box;width:100%;min-width:0;padding:6px 6px 4px;display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-size:11px;line-height:15px;font-variant-numeric:tabular-nums}",
				".ccgw-widget:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".ccgw-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;font-size:12px;font-weight:600;line-height:18px}",
				".ccgw-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-weight:600}",
				".ccgw-refresh{flex:none;cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}",
				".ccgw-refresh:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".ccgw-refresh:disabled{opacity:.45;cursor:default}",
				".ccgw-row{display:flex;flex-direction:column;gap:3px;min-width:0}",
				".ccgw-row-label{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}",
				".ccgw-row-label>:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:400}",
				".ccgw-row-label b{flex:none;font-weight:500;color:var(--dsw-alias-label-primary)}",
				".ccgw-barline{display:flex;align-items:center;gap:6px;min-width:0}",
				".ccgw-track{flex:1 1 auto;min-width:0;box-sizing:border-box;height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden}",
				".ccgw-fill{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary);transition:width .4s ease}",
				".ccgw-fill.warn{background:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".ccgw-fill.crit{background:var(--dsw-alias-state-error-primary)}",
				".ccgw-when{flex:none;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}",
				".ccgw-err{color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
				".ccgw-note{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
				".ccgw-rail{box-sizing:border-box;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:8px;font-size:10px;font-weight:700;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);font-variant-numeric:tabular-nums;cursor:default}",
				".ccgw-rail.warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".ccgw-rail.crit{color:var(--dsw-alias-state-error-primary)}",
				".ccgw-refresh:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}",
				".ccgw-rows{display:flex;flex-direction:column;gap:4px;min-width:0}",
				".ccgw-plan{display:block;min-width:0;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px;font-weight:400}",
				// @dsh-sidebar-css-end
		].join("\n");

		function fmtCap(n) {
			if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
			if (n >= 1048576 && n % 1048576 === 0) return (n / 1048576) + "M";
			if (n >= 1000000) return (Math.round((n / 1000000) * 100) / 100) + "M";
			if (n % 1000 === 0) return (n / 1000) + "K";
			if (n % 1024 === 0) return (n / 1024) + "K";
			if (n >= 1000) return Math.round(n / 1000) + "K";
			return String(n);
		}

		function protocolTag(api, t) {
			if (api === "openai-completions") return t("cap.protocol.chat");
			if (api === "openai-responses") return t("cap.protocol.responses");
			if (api === "anthropic-messages") return t("cap.protocol.messages");
			return "";
		}

		const PLAN_LABELS = {
			"individual-go": "Go",
			"individual-go-v1": "Go",
			"individual-goat": "GOAT",
			"individual-pro": "Pro",
			"individual-pro-v1": "Pro",
			"individual-provider": "Provider",
			"individual-max": "Max",
			"individual-ultra": "Ultra",
			"teams-pro": "Teams Pro"
		};

		function candDesc(c, t, channel = "provider") {
			const parts = [];
			const ctx = fmtCap(c.contextWindow);
			const max = fmtCap(c.maxTokens);
			if (ctx) parts.push(t("cap.context", { value: ctx }));
			if (max) parts.push(t("cap.output", { value: max }));
			if (c.input && c.input.indexOf("image") !== -1) parts.push(t("cap.image"));
			if (c.reasoning === true) parts.push(t("cap.reasoning"));
			const protocol = channel === "alpha" ? t("cap.protocol.alpha") : protocolTag(c.api, t);
			if (protocol.length > 0) parts.push(protocol);
			if (typeof c.minimumPlan === "string" && c.minimumPlan.length > 0 && c.minimumPlan !== "individual-go" && c.minimumPlan !== "individual-go-v1") {
				parts.push(t("cap.planNeeds", { plan: PLAN_LABELS[c.minimumPlan] || c.minimumPlan }));
			}
			if (c.clientOnly === true) parts.push(t("cap.clientOnly"));
			if (c.capabilitiesUnknown === true) parts.push(t("cap.unknown"));
			return parts.join(" · ");
		}

		function showsGatewayId(c) {
			if (typeof c.name !== "string" || c.name.length === 0) return false;
			const strip = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
			return strip(c.name) !== strip(c.id);
		}

		function requestJson(url, init) {
			return fetch(url, { cache: "no-store", ...init })
				.then((res) => res.json().catch(() => null).then((json) => ({ res, json })))
				.catch((error) => ({ res: { ok: false, status: 0 }, json: { ok: false, error: String((error && error.message) || error) } }));
		}

		function ModelsCard(props) {
			const t = (props && props.t) || ((key) => key);
			const [info, setInfo] = react.useState(null);
			const [config, setConfig] = react.useState(null);
			const [baseURL, setBaseURL] = react.useState("");
			const [apiKey, setApiKey] = react.useState("");
			const [loginState, setLoginState] = react.useState(null);
			const [loginBusy, setLoginBusy] = react.useState("");
			const [loginLine, setLoginLine] = react.useState(null);
			const [popupBlocked, setPopupBlocked] = react.useState(false);
			const [loginTick, setLoginTick] = react.useState(0);
			const [candidates, setCandidates] = react.useState(null);
			const [picked, setPicked] = react.useState(new Set());
			const [baseline, setBaseline] = react.useState(new Set());
			const [query, setQuery] = react.useState("");
			const [scope, setScope] = react.useState("all");
			const [multimodalOnly, setMultimodalOnly] = react.useState(false);
			const [fetching, setFetching] = react.useState(false);
			const [applying, setApplying] = react.useState(false);
			const [saving, setSaving] = react.useState(false);
			const [testing, setTesting] = react.useState(false);
			const [via, setVia] = react.useState(null);
			const [connLine, setConnLine] = react.useState(null);
			const [conflictLine, setConflictLine] = react.useState(null);
			const [modelLine, setModelLine] = react.useState(null);
			const [checking, setChecking] = react.useState(false);
			const [checkLine, setCheckLine] = react.useState(null);
			const [unavailable, setUnavailable] = react.useState([]);
			const [conflicts, setConflicts] = react.useState([]);
			const [removing, setRemoving] = react.useState(null);
			const [channel, setChannel] = react.useState("provider");
			const [alphaVersion, setAlphaVersion] = react.useState("1.53.1");
			const [showUsage, setShowUsage] = react.useState(true);
			const [hideUnavailable, setHideUnavailable] = react.useState(true);
			const [showSwitchAlpha, setShowSwitchAlpha] = react.useState(false);
			const [usage, setUsage] = react.useState(null);
			const [usageBusy, setUsageBusy] = react.useState(false);
			const loadSeqRef = react.useRef(0);
			const configSeqRef = react.useRef(0);
			const usageSeqRef = react.useRef(0);
			const checkSeqRef = react.useRef(0);
			const [, setUsageClock] = react.useState(0);

			const loadInfo = react.useCallback(() => {
				return requestJson(API.info).then(({ res, json }) => {
					if (json && json.ok) {
						setInfo(json);
						setConflicts(Array.isArray(json.conflicts) ? json.conflicts : []);
						if (Array.isArray(json.candidates)) {
							setCandidates(json.candidates);
							const enabledIds = new Set(json.candidates.filter((c) => c.enabled).map((c) => c.id));
							setPicked(enabledIds);
							setBaseline(enabledIds);
						}
						if (json.via) setVia(String(json.via));
						if (json.liveError) setModelLine({ ok: false, text: t("fetch.failed", { msg: String(json.liveError) }) });
					} else if (json !== null && typeof json.error === "string" && json.error.length > 0) {
						setModelLine({ ok: false, text: t("fetch.failed", { msg: json.error }) });
					} else if (res.status === 0 || !json) {
						setModelLine({ ok: false, text: t("fetch.failed", { msg: "HTTP " + res.status }) });
					}
				});
			}, []);

			const removeConflict = async (entry) => {
				const key = entry.settingsNs + "/" + entry.settingsPath.join(".");
				setRemoving(key);
				setConflictLine(null);
				try {
					const { res, json } = await requestJson(API.removeRoute, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ settingsNs: entry.settingsNs, settingsPath: entry.settingsPath })
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setConflictLine({ ok: false, text: t("conflict.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
						return;
					}
					setConflicts(Array.isArray(json.remaining) ? json.remaining : []);
					setConflictLine({ ok: true, text: t("conflict.removed", { provider: entry.provider }) });
				} finally {
					setRemoving(null);
				}
			};

			const refreshUsage = async (force = false) => {
				const seq = ++usageSeqRef.current;
				setUsageBusy(true);
				try {
					const res = await fetch(API.usage + (force ? "?force=1" : ""), { cache: "no-store" });
					const json = await res.json().catch(() => null);
					if (seq !== usageSeqRef.current) return;
					if (json !== null && json.disabled === true) {
						setUsage({ disabled: true });
						return;
					}
					if (!res.ok || json === null || json.ok !== true) {
						setUsage({ error: String((json && json.error) || "HTTP " + res.status) });
						return;
					}
					setUsage(json);
				} catch (error) {
					if (seq !== usageSeqRef.current) return;
					setUsage({ error: String((error && error.message) || error) });
				} finally {
					if (seq === usageSeqRef.current) setUsageBusy(false);
				}
			};

			const loadConfig = async () => {
				const seq = ++configSeqRef.current;
				const { res, json } = await requestJson(API.config);
				if (seq !== configSeqRef.current) return;
				if (json && json.ok !== true) {
					setConnLine({ ok: false, text: t("config.loadFailed", { msg: String(json.error || "HTTP " + res.status) }) });
				}
				if (json && json.ok) {
					setConfig(json);
					setBaseURL(json.baseURL || "");
					if (typeof json.channel === "string") setChannel(json.channel);
					if (typeof json.alphaVersion === "string") setAlphaVersion(json.alphaVersion);
					setShowUsage(json.showUsage !== false);
					announceUsageEnabled(json.showUsage !== false);
					setHideUnavailable(json.hideUnavailableModels !== false);
				}
			};

			react.useEffect(() => {
				let alive = true;
				const seq = ++loadSeqRef.current;
				loadInfo();
				void refreshUsage(false);
				void loadConfig();
				requestJson(API.loginStatus).then(({ json }) => {
					if (!alive || seq !== loadSeqRef.current) return;
					if (json && json.ok === true) setLoginState(json);
				});
				return () => {
					alive = false;
					loadSeqRef.current += 1;
					configSeqRef.current += 1;
				};
			}, []);

			react.useEffect(() => {
				if (!showUsage) return undefined;
				let alive = true;
				const refresh = () => {
					if (!alive || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
					setUsageClock((value) => value + 1);
					void refreshUsage(false);
				};
				const timerHost = typeof window !== "undefined" && typeof window.setInterval === "function" ? window : globalThis;
				const timer = timerHost.setInterval(refresh, 60000);
				if (timer !== null && typeof timer === "object" && typeof timer.unref === "function") timer.unref();
				const onVisible = () => {
					if (!alive) return;
					setUsageClock((value) => value + 1);
					if (typeof document === "undefined" || document.visibilityState !== "hidden") void refreshUsage(false);
				};
				if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
					document.addEventListener("visibilitychange", onVisible);
				}
				return () => {
					alive = false;
					timerHost.clearInterval(timer);
					if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
						document.removeEventListener("visibilitychange", onVisible);
					}
				};
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, [showUsage]);

			const saveConnection = async () => {
				setSaving(true);
				setConnLine(null);
				setUsageLine(null);
				setShowSwitchAlpha(false);
				try {
					const body = {
						baseURL: baseURL.trim(),
						channel,
						alphaVersion: alphaVersion.trim(),
						showUsage,
						hideUnavailableModels: hideUnavailable
					};
					if (apiKey.length > 0) body.apiKey = apiKey;
					const { res, json } = await requestJson(API.config, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(body)
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setConnLine({ ok: false, text: t("save.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
						return;
					}
					setConfig(json);
					setBaseURL(json.baseURL || "");
					if (typeof json.showUsage === "boolean") announceUsageEnabled(json.showUsage);
					setApiKey("");
					setConnLine({
						ok: true,
						text: t("save.ok", { url: json.baseURL, key: t(json.keyConfigured ? "save.keySet" : "save.keyUnset") })
					});
					announceUsageRefresh();
					loadInfo();
					void refreshUsage(true);
				} finally {
					setSaving(false);
				}
			};

			// ── Command Code Studio browser sign-in ──
			const startLogin = async () => {
				loadSeqRef.current += 1;
				setLoginBusy("start");
				setLoginLine(null);
				setPopupBlocked(false);
				const { res, json } = await requestJson(API.loginStart, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				});
				setLoginBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setLoginLine({ ok: false, text: t("login.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
					return;
				}
				setLoginState(json);
				if (json.url && typeof window !== "undefined" && typeof window.open === "function") {
					try {
						const opened = window.open(json.url, "_blank", "noopener,noreferrer");
						if (!opened) setPopupBlocked(true);
					} catch {
						setPopupBlocked(true);
					}
				}
			};

			const cancelLogin = async () => {
				loadSeqRef.current += 1;
				setLoginBusy("cancel");
				setLoginLine(null);
				setPopupBlocked(false);
				const { res, json } = await requestJson(API.loginCancel, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				});
				setLoginBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setLoginLine({ ok: false, text: t("login.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
					return;
				}
				setLoginState(json);
			};

			const logoutAccount = async () => {
				loadSeqRef.current += 1;
				setLoginBusy("logout");
				setLoginLine(null);
				const { res, json } = await requestJson(API.logout, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				});
				setLoginBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setLoginLine({ ok: false, text: t("login.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
					return;
				}
				setLoginState(json);
				setConfig((cur) => (cur ? { ...cur, keyConfigured: false } : cur));
				void loadConfig();
				setLoginLine({ ok: true, text: t("login.logoutOk") });
				loadInfo();
				announceUsageRefresh();
				usageSeqRef.current += 1;
				setUsageBusy(false);
				setUsage(null);
			};

			const loginPhase = loginState !== null ? loginState.state : "idle";
			react.useEffect(() => {
				if (loginPhase !== "pending") return undefined;
				let alive = true;
				let inFlight = false;
				let pollTimer = null;
				const schedule = (delay) => {
					if (!alive) return;
					if (pollTimer !== null) clearTimeout(pollTimer);
					pollTimer = setTimeout(() => {
						pollTimer = null;
						void poll();
					}, delay);
				};
				const poll = async () => {
					if (!alive || inFlight) return;
					inFlight = true;
					const { json } = await requestJson(API.loginStatus);
					inFlight = false;
					if (!alive) return;
					if (!json || json.ok !== true) {
						schedule(1500);
						return;
					}
					setLoginState(json);
					if (json.state === "approved" || json.signedIn === true) {
						setPopupBlocked(false);
						setConfig((cur) => (cur ? { ...cur, keyConfigured: true } : cur));
						void loadConfig();
						loadInfo();
						announceUsageRefresh();
						void refreshUsage(true);
					} else if (json.state !== "pending") {
						setPopupBlocked(false);
					} else {
						schedule(1500);
					}
				};
				const wake = () => {
					if (!alive || inFlight) return;
					if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
					schedule(0);
				};
				if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
					document.addEventListener("visibilitychange", wake);
				}
				if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
					window.addEventListener("focus", wake);
				}
				schedule(1500);
				const tickTimer = setInterval(() => {
					if (alive) setLoginTick((v) => v + 1);
				}, 15000);
				return () => {
					alive = false;
					if (pollTimer !== null) clearTimeout(pollTimer);
					clearInterval(tickTimer);
					if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
						document.removeEventListener("visibilitychange", wake);
					}
					if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
						window.removeEventListener("focus", wake);
					}
				};
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, [loginPhase]);

			const [settingUsage, setSettingUsage] = react.useState(false);
			const [usageLine, setUsageLine] = react.useState(null);
			const [settingFilter, setSettingFilter] = react.useState(false);
			const applyShowUsage = async (value) => {
				if (settingUsage) return;
				setSettingUsage(true);
				setShowUsage(value);
				setUsageLine(null);
				if (value === false) announceUsageEnabled(false);
				try {
					const { res, json } = await requestJson(API.config, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ showUsage: value })
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setShowUsage(!value);
						announceUsageEnabled(!value);
						setUsageLine({ ok: false, text: t("save.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
						return;
					}
					if (value === true) {
						announceUsageEnabled(true);
						void refreshUsage(true);
					} else {
						usageSeqRef.current += 1;
						setUsageBusy(false);
						setUsage({ disabled: true });
					}
				} catch (error) {
					setShowUsage(!value);
					announceUsageEnabled(!value);
					setUsageLine({ ok: false, text: t("save.failed", { msg: String((error && error.message) || error) }) });
				} finally {
					setSettingUsage(false);
				}
			};

			const applyHideUnavailable = async (value) => {
				if (settingFilter) return;
				setSettingFilter(true);
				setHideUnavailable(value);
				try {
					const { res, json } = await requestJson(API.config, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ hideUnavailableModels: value })
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setHideUnavailable(!value);
						setModelLine({ ok: false, text: t("filter.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
					}
				} catch (error) {
					setHideUnavailable(!value);
					setModelLine({ ok: false, text: t("filter.failed", { msg: String((error && error.message) || error) }) });
				} finally {
					setSettingFilter(false);
				}
			};

			const testConnection = async () => {
				setTesting(true);
				setConnLine(null);
				setShowSwitchAlpha(false);
				try {
					const { res, json } = await requestJson(API.test, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ baseURL: baseURL.trim(), apiKey, channel, alphaVersion: alphaVersion.trim() })
					});
					const savedAlpha = String((config && config.alphaVersion) ?? "");
					const unsaved = baseURL.trim() !== String((config && config.baseURL) ?? "")
						|| apiKey.length > 0
						|| channel !== String((config && config.channel) ?? "provider")
						|| alphaVersion.trim() !== savedAlpha;
					if (res.status === 0 || !json || json.ok !== true) {
						const errMsg = String((json && json.error) || "HTTP " + res.status);
						const isUpgradeErr = /upgrade_required|api access/i.test(errMsg);
						setShowSwitchAlpha(isUpgradeErr && channel === "provider");
						setConnLine({
							ok: false,
							text: t("test.failed", { msg: errMsg })
								+ (isUpgradeErr ? " " + t(channel === "alpha" ? "hint.upgradeAlpha" : "hint.upgrade") : "")
								+ (unsaved ? t("test.unsaved") : "")
						});
						return;
					}
					const checks = Array.isArray(json.checks) ? json.checks : [];
					const apiLabel = (api) => t(api === "anthropic-messages"
						? "test.api.anthropic"
						: api === "openai-responses" ? "test.api.responses"
						: api === "alpha" ? "test.api.alpha" : "test.api.openai");
					const summary = checks
						.map((check) => apiLabel(check.api) + (check.blocked === true ? " !" : " ✓"))
						.join(" · ");
					const blocked = checks
						.filter((check) => check.blocked === true)
						.map((check) => check.detail)
						.filter((detail) => typeof detail === "string" && detail.length > 0)
						.join(" / ");
					const planBlocked = checks.some((check) => check.blocked === true
						&& typeof check.detail === "string"
						&& /upgrade_required|MODEL_NOT_IN_PLAN|plan/i.test(check.detail));
					setShowSwitchAlpha(planBlocked && channel === "provider");
					setConnLine({
						ok: !planBlocked,
						text: t("test.ok", { summary: summary || t("test.passed"), ms: json.ms })
							+ (planBlocked ? " " + t(channel === "alpha" ? "hint.upgradeAlpha" : "hint.upgrade") : (blocked.length > 0 ? t("test.blocked", { detail: blocked }) : ""))
							+ (unsaved ? t("test.unsaved") : "")
					});
				} finally {
					setTesting(false);
				}
			};

			const checkAvailability = async () => {
				const seq = ++checkSeqRef.current;
				setChecking(true);
				setCheckLine(null);
				setUnavailable([]);
				try {
					const { res, json } = await requestJson(API.check, { method: "POST" });
					if (seq !== checkSeqRef.current) return;
					if (res.status === 0 || !json || json.ok !== true) {
						setCheckLine({ ok: false, text: t("check.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
						return;
					}
					const gone = Array.isArray(json.unavailable) ? json.unavailable : [];
					const blocked = Array.isArray(json.blocked) ? json.blocked : [];
					const unknown = Array.isArray(json.unknown) ? json.unknown : [];
					setUnavailable(gone);
					const parts = [];
					if (gone.length > 0) parts.push(t("check.unavailable", { ids: gone.join(", "), n: json.checked, ms: json.ms }));
					if (unknown.length > 0) parts.push(t("check.unknown", { ids: unknown.join(", "), n: json.checked, ms: json.ms }));
					const verified = gone.length === 0 && unknown.length === 0;
					if (parts.length === 0) {
						parts.push(blocked.length > 0
							? t("check.restricted", { ids: blocked.join(", "), n: json.checked, ms: json.ms })
							: t("check.ok", { n: json.checked, ms: json.ms }));
					}
					setCheckLine({
						ok: verified && blocked.length === 0,
						warn: verified && blocked.length > 0,
						text: parts.join(" ") + (blocked.length > 0 && !verified ? t("check.blocked", { ids: blocked.join(", ") }) : "")
					});
				} finally {
					if (seq === checkSeqRef.current) setChecking(false);
				}
			};

			const dropUnavailable = async () => {
				const gone = [...unavailable];
				if (gone.length === 0) return;
				if (dirty) {
					setCheckLine({ ok: false, text: t("check.dirty") });
					return;
				}
				if (info === null || !Array.isArray(info.models) || info.models.length === 0) {
					setCheckLine({ ok: false, text: t("check.loadFirst") });
					return;
				}
				const served = info.models;
				const applied = await commitIds(served.filter((id) => !gone.includes(id)), { quiet: true });
				if (applied === null) return;
				setUnavailable([]);
				setCheckLine({ ok: true, text: t("check.removed", { ids: gone.join(", "), n: applied.size }) });
			};

			const reload = async () => {
				checkSeqRef.current += 1;
				setChecking(false);
				setUnavailable([]);
				setCheckLine(null);
				setFetching(true);
				setModelLine(null);
				try {
					await loadInfo();
				} finally {
					setFetching(false);
				}
			};

			const toggle = (id) => {
				setPicked((s) => {
					const next = new Set(s);
					if (!next.delete(id)) next.add(id);
					return next;
				});
			};

			const selectVisible = () => {
				setPicked((s) => {
					const next = new Set(s);
					for (const c of visible) next.add(c.id);
					return next;
				});
			};
			const deselectVisible = () => {
				setPicked((s) => {
					const next = new Set(s);
					for (const c of visible) next.delete(c.id);
					return next;
				});
			};
			const invertVisible = () => {
				setPicked((s) => {
					const next = new Set(s);
					for (const c of visible) {
						if (next.has(c.id)) next.delete(c.id);
						else next.add(c.id);
					}
					return next;
				});
			};
			const resetToEnabled = () => setPicked(new Set(configuredIds));

			if (props?.view === "summary") return t("desc");

			const commitIds = async (ids, { quiet = false } = {}) => {
				setApplying(true);
				setModelLine(null);
				try {
					const { res, json } = await requestJson(API.apply, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ ids: [...ids] })
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setModelLine({ ok: false, text: t("apply.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
						return null;
					}
					if (!quiet) {
						setModelLine({
							ok: true,
							text: json.total === 0 ? t("apply.none") : t("apply.ok", { n: json.total })
						});
					}
					const applied = new Set(json.models || []);
					setPicked(applied);
					setBaseline(applied);
					checkSeqRef.current += 1;
					setChecking(false);
					setUnavailable([]);
					setCheckLine(null);
					setCandidates((current) => current === null
						? null
						: current.map((c) => applied.has(c.id) === c.enabled ? c : { ...c, enabled: applied.has(c.id) }));
					loadInfo();
					return applied;
				} finally {
					setApplying(false);
				}
			};

			const apply = () => commitIds(picked);

			const infoPlanId = info !== null && info.plan !== null && info.plan !== undefined && typeof info.plan.id === "string"
				? info.plan.id
				: null;
			const infoPlanLabel = infoPlanId === null
				? null
				: (PLAN_LABELS[infoPlanId] || infoPlanId.replace(/^individual-/, "").replace(/^teams-/, "Teams "));
			const recommendedChannel = infoPlanId === "individual-go" || infoPlanId === "individual-go-v1" ? "alpha" : "provider";
			const count = info && typeof info.configured === "number" ? info.configured : null;
			const fromCatalog = info && info.fromCatalog === true;
			const stale = info && Array.isArray(info.stale) ? info.stale : [];
			const undocumented = info && Array.isArray(info.undocumented) ? info.undocumented : [];
			const keyConfigured = (config && config.keyConfigured === true) || (loginState !== null && loginState.keyConfigured === true);
			const userName = loginState && typeof loginState.userName === "string" ? loginState.userName : "";
			const expiresRemaining = loginPhase === "pending" && loginState && typeof loginState.expiresAt === "number" && loginState.expiresAt > 0
				? fmtDuration(Math.max(1, loginState.expiresAt - Date.now()))
				: null;
			void loginTick;
			const configuredIds = candidates === null
				? []
				: candidates.filter((c) => c.enabled).map((c) => c.id);
			const needle = query.trim().toLowerCase();
			const hiddenByPlan = candidates === null
				? 0
				: candidates.filter((c) => c.locked === true && !c.enabled).length;
			const planKnown = info !== null && info.plan !== null && info.plan !== undefined;
			const visible = candidates === null ? [] : candidates.filter((c) => {
				if (hideUnavailable && planKnown && c.locked === true && !c.enabled) return false;
				if (scope === "on" && !c.enabled) return false;
				if (scope === "off" && c.enabled) return false;
				if (multimodalOnly && !(Array.isArray(c.input) && c.input.includes("image"))) return false;
				if (needle.length === 0) return true;
				return (c.id + " " + (c.name || "")).toLowerCase().includes(needle);
			});
			const visiblePicked = visible.filter((c) => picked.has(c.id)).length;
			const dirty = candidates !== null
				&& (picked.size !== baseline.size || [...picked].some((id) => !baseline.has(id)));
			const allVisiblePicked = visible.length > 0 && visiblePicked === visible.length;

			const renderUsagePanel = () => {
				if (!showUsage || usage === null || usage.disabled === true) return null;
				if (typeof usage.error === "string" && usage.error.length > 0) {
					return react_jsx_runtime.jsx("div", {
						className: "ccgp-usage",
						children: react_jsx_runtime.jsx("div", { className: "ccgp-line ccgp-err", role: "alert", children: t("usage.failed", { msg: usage.error }) })
					});
				}
				const credits = usage.credits !== null && typeof usage.credits === "object" ? usage.credits : null;
				const plan = usage.plan !== null && typeof usage.plan === "object" ? usage.plan : null;
				const row = (key, label, percent, resetAt) => {
					const safe = Math.max(0, Math.min(100, Number(percent) || 0));
					const pct = Math.round(safe);
					const hasReset = typeof resetAt === "number" && Number.isFinite(resetAt) && resetAt > 0;
					return react_jsx_runtime.jsx("div", {
						className: "ccgp-window",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ccgp-window-head",
								children: [
									react_jsx_runtime.jsx("span", { children: label }),
									react_jsx_runtime.jsx("span", { children: t("widget.usedPct", { pct }) })
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-bar",
								role: "progressbar",
								"aria-label": label,
								"aria-valuemin": 0,
								"aria-valuemax": 100,
								"aria-valuenow": pct,
								children: react_jsx_runtime.jsx("span", { style: { width: safe + "%" } })
							}),
							hasReset ? react_jsx_runtime.jsx("div", {
								className: "ccgp-hint",
								title: t("widget.resetsAt", { date: fmtDate(resetAt) }),
								children: t("widget.resetsIn", { time: fmtDuration(resetAt - Date.now()) })
							}) : null
						]
					}, key);
				};
				const rows = [];
				if (credits !== null && credits.hasCredits === true && typeof credits.usagePercent === "number") {
					rows.push(row("credits", t("widget.credits"), credits.usagePercent, plan !== null ? plan.currentPeriodEnd : null));
				}
				const rawWindows = Array.isArray(usage.windows) ? [...usage.windows] : [];
				rawWindows.sort((left, right) => {
					const rank = (id) => {
						const index = WINDOW_ORDER.indexOf(id);
						return index === -1 ? WINDOW_ORDER.length : index;
					};
					return rank(left.id) - rank(right.id);
				});
				for (const window of rawWindows) {
					if (window === null || typeof window !== "object" || typeof window.percent !== "number") continue;
					const label = WINDOW_ORDER.includes(window.id) ? t("widget." + window.id) : (window.label || window.id);
					rows.push(row(window.id, label, window.percent, window.resetAt));
				}
				return react_jsx_runtime.jsx("div", {
					className: "ccgp-usage",
					children: [
						plan !== null && typeof plan.name === "string" && plan.name.length > 0
							? react_jsx_runtime.jsx("div", {
								className: "ccgp-hint",
								children: typeof plan.daysLeft === "number" && plan.daysLeft !== null
									? t("widget.planDays", { plan: plan.name, days: plan.daysLeft })
									: plan.name
							}, "plan")
							: null,
						...rows,
						rows.length === 0
							? react_jsx_runtime.jsx("div", { className: "ccgp-hint", children: t("usage.none") }, "none")
							: null
					]
				});
			};

			return react_jsx_runtime.jsx("li", {
				className: "ccgp-card",
				children: [
					react_jsx_runtime.jsx("div", {
						className: "ccgp-head",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ccgp-title-row",
								children: [
									react_jsx_runtime.jsx("div", { className: "ccgp-title", children: "Command Code Plus" }),
									react_jsx_runtime.jsx("span", {
										className: "ccgp-badge",
										children: count === null ? t("title.loading") : t("title.count", { n: count })
									})
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-desc",
								children: t("desc")
							})
						]
					}),

					// ── Command Code Studio browser sign-in ──
					react_jsx_runtime.jsx("div", {
						className: "ccgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ccgp-section-head",
								children: [
									react_jsx_runtime.jsx("h3", {
										className: "ccgp-section-title",
										children: t("login.title")
									}),
									react_jsx_runtime.jsx("span", {
										className: "ccgp-badge",
										children: userName
											? t("login.signedInUser", { user: userName })
											: loginState && loginState.state === "approved" && keyConfigured
												? t("login.signedIn")
												: t(keyConfigured ? "key.configured" : "key.unconfigured")
									})
								]
							}),
							loginPhase === "pending" ? react_jsx_runtime.jsx("div", {
								className: "ccgp-pending",
								children: [
									react_jsx_runtime.jsx("div", {
										className: "ccgp-hint",
										children: t("login.waiting")
									}),
									popupBlocked ? react_jsx_runtime.jsx("div", {
										className: "ccgp-hint ccgp-warn",
										children: t("login.popupBlocked")
									}) : null,
									react_jsx_runtime.jsx("div", {
										className: "ccgp-row",
										children: [
											loginState && loginState.url ? react_jsx_runtime.jsx("a", {
												className: "ccgp-btn ccgp-primary",
												style: { display: "inline-flex", alignItems: "center", textDecoration: "none" },
												href: loginState.url,
												target: "_blank",
												rel: "noopener noreferrer",
												children: t("login.openLink")
											}) : null,
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ccgp-btn",
												disabled: loginBusy === "cancel",
												onClick: cancelLogin,
												children: loginBusy === "cancel" ? t("login.cancelling") : t("login.cancel")
											}),
											expiresRemaining ? react_jsx_runtime.jsx("span", {
												className: "ccgp-count",
												children: t("login.expiresIn", { time: expiresRemaining })
											}) : null
										]
									})
								]
							}) : react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: [
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-btn ccgp-primary",
										disabled: loginBusy === "start",
										onClick: startLogin,
										children: loginBusy === "start" ? t("login.starting") : t("login.start")
									}),
									keyConfigured ? react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-btn",
										disabled: loginBusy === "logout",
										onClick: logoutAccount,
										children: loginBusy === "logout" ? t("login.loggingOut") : t("login.logout")
									}) : null
								]
							}),
							loginLine ? react_jsx_runtime.jsx("div", {
								className: loginLine.ok ? "ccgp-line ccgp-ok" : "ccgp-line ccgp-err",
								"aria-live": "polite",
								role: loginLine.ok ? "status" : "alert",
								children: loginLine.text
							}) : null
						]
					}),

					// ── connection ──
					react_jsx_runtime.jsx("div", {
						className: "ccgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ccgp-section-head",
								children: react_jsx_runtime.jsx("h3", {
									className: "ccgp-section-title",
									children: t("section.connection")
								})
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: react_jsx_runtime.jsx("label", {
									className: "ccgp-field-group",
									children: [
										react_jsx_runtime.jsx("span", { className: "ccgp-label", children: t("field.baseUrl") }),
										react_jsx_runtime.jsx("input", {
											className: "ccgp-field",
											type: "text",
											value: baseURL,
											placeholder: "https://api.commandcode.ai/provider/v1",
											"aria-label": t("field.baseUrl"),
											disabled: saving,
											onChange: (event) => setBaseURL(event.target.value),
											onKeyDown: (event) => {
												if (event.key === "Enter" && !saving && baseURL.trim().length > 0) saveConnection();
											}
										})
									]
								})
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-hint",
								children: t("login.orManual")
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: react_jsx_runtime.jsx("label", {
									className: "ccgp-field-group",
									children: [
										react_jsx_runtime.jsx("span", { className: "ccgp-label", children: t("key.label") }),
										react_jsx_runtime.jsx("input", {
											className: "ccgp-field",
											type: "password",
											autoComplete: "off",
											spellCheck: false,
											value: apiKey,
											placeholder: t(keyConfigured ? "key.placeholderSet" : "key.placeholderNew"),
											"aria-label": t("key.label"),
											disabled: saving,
											onChange: (event) => setApiKey(event.target.value),
											onKeyDown: (event) => {
												if (event.key === "Enter" && !saving && baseURL.trim().length > 0) saveConnection();
											}
										})
									]
								})
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: [
									react_jsx_runtime.jsx("span", { className: "ccgp-label", children: t("field.channel") }),
									infoPlanLabel !== null ? react_jsx_runtime.jsx("span", {
										className: "ccgp-count",
										children: t("channel.detectedPlan", { plan: infoPlanLabel })
									}) : null
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-options",
								children: [
									["provider", "channel.providerTitle", "channel.providerDesc"],
									["alpha", "channel.alphaTitle", "channel.alphaDesc"]
								].map(([value, titleKey, descKey]) =>
									react_jsx_runtime.jsx("label", {
										className: "ccgp-option",
										"data-selected": channel === value,
										children: [
											react_jsx_runtime.jsx("input", {
												type: "radio",
												name: "dsh-commandcode-plus-channel",
												checked: channel === value,
												disabled: saving,
												onChange: () => setChannel(value)
											}),
											react_jsx_runtime.jsx("span", {
												className: "ccgp-option-body",
												children: [
													react_jsx_runtime.jsx("span", {
														className: "ccgp-option-title",
														children: [
															t(titleKey),
															recommendedChannel === value ? react_jsx_runtime.jsx("span", {
																className: "ccgp-badge",
																children: t("channel.recommended")
															}) : null
														]
													}),
													react_jsx_runtime.jsx("span", {
														className: "ccgp-option-desc",
														children: t(descKey)
													})
												]
											})
										]
									}, value))
							}),
							channel === "alpha" ? react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: react_jsx_runtime.jsx("label", {
									className: "ccgp-field-group",
									children: [
										react_jsx_runtime.jsx("span", { className: "ccgp-label", children: t("field.alphaVersion") }),
										react_jsx_runtime.jsx("input", {
											className: "ccgp-field",
											type: "text",
											value: alphaVersion,
											"aria-label": t("field.alphaVersion"),
											disabled: saving,
											onChange: (event) => setAlphaVersion(event.target.value)
										})
									]
								})
							}) : null,
							channel === "alpha" ? react_jsx_runtime.jsx("div", {
								className: "ccgp-hint",
								children: t("alphaVersion.hint")
							}) : null,
							channel === "alpha" ? react_jsx_runtime.jsx("div", {
								className: "ccgp-hint ccgp-warn",
								children: t("channel.alphaWarn")
							}) : null,
							react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: [
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-btn ccgp-primary",
										onClick: saveConnection,
										disabled: saving || baseURL.trim().length === 0,
										children: saving ? t("btn.saving") : t("btn.save")
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-btn",
										onClick: testConnection,
										disabled: testing || baseURL.trim().length === 0,
										children: testing ? t("btn.testing") : t("btn.test")
									})
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-hint",
								children: t("conn.hint")
							}),
							connLine ? react_jsx_runtime.jsx("div", {
								className: connLine.ok ? "ccgp-line ccgp-ok" : "ccgp-line ccgp-err",
								"aria-live": "polite",
								role: connLine.ok ? "status" : "alert",
								children: [
									connLine.text,
									showSwitchAlpha ? react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-link",
										style: { marginLeft: "8px", textDecoration: "underline" },
										onClick: () => { setChannel("alpha"); setShowSwitchAlpha(false); },
										children: t("channel.switchAlpha")
									}) : null
								]
							}) : null
						]
					}),

					// ── sidebar usage ──
					react_jsx_runtime.jsx("div", {
						className: "ccgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ccgp-section-head",
								children: react_jsx_runtime.jsx("h3", {
									className: "ccgp-section-title",
									children: t("section.usage")
								})
							}),
							react_jsx_runtime.jsx("label", {
								className: "ccgp-check",
								children: [
									react_jsx_runtime.jsx("input", {
										type: "checkbox",
										checked: showUsage,
										disabled: settingUsage,
										onChange: (event) => applyShowUsage(event.target.checked)
									}),
									t("field.showUsage")
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-hint",
								children: t("showUsage.hint")
							}),
							usageLine ? react_jsx_runtime.jsx("div", {
								className: usageLine.ok ? "ccgp-line ccgp-ok" : "ccgp-line ccgp-err",
								"aria-live": "polite",
								role: usageLine.ok ? "status" : "alert",
								children: usageLine.text
							}) : null,
							react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: react_jsx_runtime.jsx("button", {
									type: "button",
									className: "ccgp-btn",
									disabled: usageBusy || settingUsage || !showUsage,
									onClick: () => {
										announceUsageRefresh();
										void refreshUsage(true);
									},
									children: t("btn.refreshUsage")
								})
							}),
							renderUsagePanel()
						]
					}),

					// ── duplicate routes ──
					conflicts.length > 0 || conflictLine ? react_jsx_runtime.jsx("div", {
						className: "ccgp-section",
						children: [
							conflicts.length > 0 ? react_jsx_runtime.jsx("div", {
								className: "ccgp-line ccgp-warn",
								children: t("conflict.title")
							}) : null,
							...conflicts.map((entry) => {
								const key = entry.settingsNs + "/" + entry.settingsPath.join(".");
								return react_jsx_runtime.jsx("div", {
									className: "ccgp-row",
									children: [
										react_jsx_runtime.jsx("div", {
											className: "ccgp-label",
											children: [
												t("conflict.body", { provider: entry.provider, ns: entry.settingsNs }),
												entry.modelCount === null ? null : react_jsx_runtime.jsx("div", {
													className: "ccgp-cand-desc",
													children: t("conflict.models", { n: entry.modelCount })
												})
											]
										}),
										entry.removable ? react_jsx_runtime.jsx("button", {
											type: "button",
											className: "ccgp-btn",
											disabled: removing !== null,
											onClick: () => removeConflict(entry),
											children: removing === key ? t("conflict.removing") : t("conflict.remove", { provider: entry.provider })
										}) : null
									]
								}, key);
							}),
							conflictLine ? react_jsx_runtime.jsx("div", {
								className: conflictLine.ok ? "ccgp-line ccgp-ok" : "ccgp-line ccgp-err",
								"aria-live": "polite",
								role: conflictLine.ok ? "status" : "alert",
								children: conflictLine.text
							}) : null
						]
					}) : null,

					// ── models ──
					react_jsx_runtime.jsx("div", {
						className: "ccgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ccgp-section-head",
								children: react_jsx_runtime.jsx("h3", {
									className: "ccgp-section-title",
									children: t("section.models")
								})
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-label",
								children: info === null
									? t("models.loading")
									: fromCatalog ? t("models.all") : t("models.selected")
							}),
							react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: [
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-chip",
										"aria-pressed": hideUnavailable,
										disabled: settingFilter,
										onClick: () => applyHideUnavailable(!hideUnavailable),
										children: t("filter.onlyAvailable")
									}),
									planKnown ? react_jsx_runtime.jsx("span", {
										className: "ccgp-count",
										children: t("models.plan", { plan: infoPlanLabel || String(info.plan.id || "") })
									}) : null,
									hiddenByPlan > 0 && hideUnavailable ? react_jsx_runtime.jsx("span", {
										className: "ccgp-count",
										children: t("models.hiddenByPlan", { n: hiddenByPlan })
									}) : null
								]
							}),
							via ? react_jsx_runtime.jsx("div", { className: "ccgp-line", children: t("models.via", { url: via }) }) : null,
							stale.length > 0 ? react_jsx_runtime.jsx("div", {
								className: "ccgp-line ccgp-warn",
								children: t("models.stale", { ids: stale.join(", ") })
							}) : null,
							undocumented.length > 0 ? react_jsx_runtime.jsx("div", {
								className: "ccgp-line ccgp-warn",
								children: t("models.undocumented", { ids: undocumented.join(", ") })
							}) : null,
							react_jsx_runtime.jsx("div", {
								className: "ccgp-row",
								children: [
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-btn",
										onClick: reload,
										disabled: fetching || applying || checking,
										children: fetching ? t("btn.fetching") : t("btn.refetch")
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-btn",
										onClick: checkAvailability,
										disabled: checking || applying || count === null || count === 0,
										children: checking ? t("btn.checking") : t("btn.check")
									}),
									candidates !== null ? react_jsx_runtime.jsx("input", {
										className: "ccgp-field",
										type: "search",
										value: query,
										placeholder: t("search.placeholder"),
										"aria-label": t("search.placeholder"),
										onChange: (event) => setQuery(event.target.value)
									}) : null
								]
							}),
							checkLine ? react_jsx_runtime.jsx("div", {
								className: checkLine.ok ? "ccgp-line ccgp-ok" : checkLine.warn ? "ccgp-line ccgp-warn" : "ccgp-line ccgp-err",
								"aria-live": "polite",
								role: checkLine.ok || checkLine.warn ? "status" : "alert",
								children: [
									checkLine.text,
									unavailable.length > 0 ? react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-link",
										style: { marginLeft: "8px" },
										disabled: applying,
										onClick: dropUnavailable,
										children: t("check.drop")
									}) : null
								]
							}) : null,

							candidates !== null ? react_jsx_runtime.jsx("div", {
								className: "ccgp-toolbar",
								children: [
									react_jsx_runtime.jsx("span", {
										className: "ccgp-count",
										children: visible.length === candidates.length
											? t("count", { picked: picked.size, total: candidates.length })
											: t("count.visible", { picked: picked.size, total: candidates.length, visible: visible.length })
									}),
									react_jsx_runtime.jsx("div", {
										className: "ccgp-seg",
										role: "group",
										"aria-label": t("filter.label"),
										children: [["all", "filter.all"], ["on", "filter.on"], ["off", "filter.off"]].map(([value, label]) =>
											react_jsx_runtime.jsx("button", {
												type: "button",
												key: value,
												className: "ccgp-seg-btn",
												"aria-pressed": scope === value,
												onClick: () => setScope(value),
												children: t(label)
											}, value))
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ccgp-chip",
										"aria-pressed": multimodalOnly,
										onClick: () => setMultimodalOnly((value) => !value),
										children: t("filter.multimodal")
									}),
									react_jsx_runtime.jsx("div", {
										className: "ccgp-toolbar-actions",
										children: [
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ccgp-link",
												onClick: selectVisible,
												disabled: visible.length === 0 || allVisiblePicked,
												children: t(query.trim().length > 0 || scope !== "all" || multimodalOnly ? "sel.allVisible" : "sel.all")
											}),
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ccgp-link",
												onClick: invertVisible,
												disabled: visible.length === 0,
												children: t("sel.invert")
											}),
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ccgp-link",
												onClick: deselectVisible,
												disabled: visiblePicked === 0,
												children: t(query.trim().length > 0 || scope !== "all" || multimodalOnly ? "sel.clearVisible" : "sel.clear")
											})
										]
									})
								]
							}) : null,

							modelLine ? react_jsx_runtime.jsx("div", {
								className: modelLine.ok ? "ccgp-line ccgp-ok" : "ccgp-line ccgp-err",
								"aria-live": "polite",
								role: modelLine.ok ? "status" : "alert",
								children: modelLine.text
							}) : null,
							visible.length > 0
								? react_jsx_runtime.jsx("ul", {
									className: "ccgp-list",
									children: visible.map((c, index) => {
										const boxId = "ccgp-cand-" + index;
										const facts = candDesc(c, t, channel);
										const showKey = showsGatewayId(c);
										return react_jsx_runtime.jsx("li", {
											children: react_jsx_runtime.jsx("label", {
												className: "ccgp-cand",
												htmlFor: boxId,
												"data-model": c.id,
												children: [
													react_jsx_runtime.jsx("input", {
														id: boxId,
														type: "checkbox",
														checked: picked.has(c.id),
														onChange: () => toggle(c.id)
													}),
													react_jsx_runtime.jsx("div", {
														className: "ccgp-cand-body",
														children: [
															react_jsx_runtime.jsx("div", {
																className: "ccgp-cand-name",
																children: [
																	c.name || c.id,
																	c.undocumented === true ? react_jsx_runtime.jsx("span", {
																		className: "ccgp-tag",
																		children: t("row.undocumented")
																	}) : null
																]
															}),
															react_jsx_runtime.jsx("div", {
																className: "ccgp-cand-desc",
																children: [
																	showKey ? react_jsx_runtime.jsx("span", {
																		className: "ccgp-cand-key",
																		children: c.id
																	}) : null,
																	showKey && facts.length > 0 ? " · " : null,
																	facts
																]
															})
														]
													})
												]
											})
										}, c.id);
									})
								})
								: null,
							candidates !== null && visible.length === 0
								? react_jsx_runtime.jsx("div", {
									className: "ccgp-line",
									children: t(candidates.length === 0 ? "list.empty" : "list.noMatch")
								})
								: null,

							candidates !== null
								? react_jsx_runtime.jsx("div", {
									className: "ccgp-row",
									children: [
										react_jsx_runtime.jsx("button", {
											type: "button",
											className: "ccgp-btn ccgp-primary",
											onClick: apply,
											disabled: applying || !dirty || checking,
											children: applying
												? t("btn.applying")
												: picked.size === 0 ? t("btn.disableAll") : t("btn.enable", { n: picked.size })
										}),
										dirty ? react_jsx_runtime.jsx("button", {
											type: "button",
											className: "ccgp-link",
											onClick: resetToEnabled,
											disabled: applying,
											children: t("btn.discard")
										}) : null,
										dirty ? react_jsx_runtime.jsx("span", {
											className: "ccgp-line ccgp-warn",
											children: t("dirty")
										}) : null
									]
								})
								: null
						]
					})
				]
			});
		}

		// ── sidebar usage widget ──
		const WINDOW_ORDER = ["fiveHour", "weekly"];

		function fmtDuration(ms) {
			if (ms <= 60000) return "<1m";
			const minutes = Math.ceil(ms / 60000);
			const days = Math.floor(minutes / 1440);
			const hours = Math.floor((minutes % 1440) / 60);
			const mins = minutes % 60;
			if (days > 0) return hours > 0 ? days + "d " + hours + "h" : days + "d";
			if (hours > 0) return mins > 0 ? hours + "h " + mins + "m" : hours + "h";
			return mins + "m";
		}

		function fmtDate(ms) {
			const date = new Date(ms);
			const pad = (value) => String(value).padStart(2, "0");
			return (date.getMonth() + 1) + "/" + pad(date.getDate()) + " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
		}

		function widgetFill(percent) {
			return percent >= 90 ? "ccgw-fill crit" : percent >= 70 ? "ccgw-fill warn" : "ccgw-fill";
		}

		function UsageWidget(props) {
			const t = (props && props.t) || ((key) => key);
			const [data, setData] = react.useState(null);
			const [error, setError] = react.useState(null);
			const [stamp, setStamp] = react.useState(0);
			const [enabled, setEnabled] = react.useState(usageEnabledSignal);
			const disabledRetries = react.useRef(0);
			const [loading, setLoading] = react.useState(false);
			const forceRef = react.useRef(false);
			const seqRef = react.useRef(0);

			react.useEffect(() => {
				const listener = (value) => {
					setEnabled(value);
					if (value === true) {
						forceRef.current = true;
						setStamp((current) => current + 1);
					}
				};
				const refreshListener = () => {
					forceRef.current = true;
					setStamp((current) => current + 1);
				};
				usageEnabledListeners.add(listener);
				usageRefreshListeners.add(refreshListener);
				return () => {
					usageEnabledListeners.delete(listener);
					usageRefreshListeners.delete(refreshListener);
				};
			}, []);

			react.useEffect(() => {
				if (enabled !== true || data === null || data.disabled !== true) {
					disabledRetries.current = 0;
					return undefined;
				}
				if (disabledRetries.current >= 5) return undefined;
				disabledRetries.current += 1;
				const timer = setTimeout(() => setStamp((current) => current + 1), 1200);
				return () => clearTimeout(timer);
			}, [enabled, data]);

			react.useEffect(() => {
				let alive = true;
				const load = async (force) => {
					const seq = ++seqRef.current;
					setLoading(true);
					try {
						const res = await fetch(API.usage + (force ? "?force=1" : ""), { cache: "no-store" });
						const json = await res.json().catch(() => null);
						if (!alive || seq !== seqRef.current) return;
						if (json !== null && json.disabled === true) {
							setData({ disabled: true });
							setError(null);
						} else if (!res.ok || json === null || json.ok !== true) {
							setError(String((json && json.error) || "HTTP " + res.status));
						} else {
							setData(json);
							setError(null);
						}
					} catch (e) {
						if (!alive || seq !== seqRef.current) return;
						setError(String((e && e.message) || e));
					} finally {
						if (alive && seq === seqRef.current) setLoading(false);
					}
				};
				if (enabled === false) return undefined;
				const force = forceRef.current;
				forceRef.current = false;
				load(force);
				const timer = window.setInterval(() => {
					if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
					load(false);
				}, 60000);
				return () => { alive = false; window.clearInterval(timer); };
			}, [stamp, enabled]);

			const credits = data && data.credits ? data.credits : null;
			const percent = credits && typeof credits.usagePercent === "number" ? credits.usagePercent : null;
			const plan = data && data.plan ? data.plan : null;
			const planLabel = plan && typeof plan.name === "string" && plan.name.length > 0 ? plan.name : null;

			const hidden = react_jsx_runtime.jsx("span", { style: { display: "none" } });
			if (enabled === false) return hidden;
			if (enabled !== true && data !== null && data.disabled === true) return hidden;

			if (!props?.wide) {
				const title = error !== null
					? "Command Code: " + error
					: percent === null
						? (planLabel || "Command Code")
						: (planLabel || "Command Code") + " · " + t("widget.usedPct", { pct: Math.round(percent) });
				const railClass = error !== null || percent === null
					? "ccgw-rail"
					: percent >= 90 ? "ccgw-rail crit" : percent >= 70 ? "ccgw-rail warn" : "ccgw-rail";
				return react_jsx_runtime.jsx("div", {
					className: railClass,
					title,
					"aria-label": title,
					children: error !== null || percent === null ? t("widget.railFallback") : Math.round(percent) + "%"
				});
			}

			const row = (key, label, pct, resetAt) => {
				const safe = Math.max(0, Math.min(100, pct));
				const hasReset = typeof resetAt === "number" && Number.isFinite(resetAt) && resetAt > 0;
				const when = hasReset ? fmtDuration(resetAt - Date.now()) : null;
				const exact = hasReset ? t("widget.resetsAt", { date: fmtDate(resetAt) }) : undefined;
				return react_jsx_runtime.jsx("div", {
					className: "ccgw-row",
					children: [
						react_jsx_runtime.jsx("div", {
							className: "ccgw-row-label",
							children: [
								react_jsx_runtime.jsx("span", { children: label }),
								react_jsx_runtime.jsx("b", { children: t("widget.usedPct", { pct: Math.round(safe) }) })
							]
						}),
						react_jsx_runtime.jsx("div", {
							className: "ccgw-barline",
							children: [
								react_jsx_runtime.jsx("div", {
									className: "ccgw-track",
									role: "progressbar",
									"aria-label": label,
									"aria-valuemin": 0,
									"aria-valuemax": 100,
									"aria-valuenow": Math.round(safe),
									children: react_jsx_runtime.jsx("div", {
										className: widgetFill(safe),
										style: { width: safe > 0 ? "max(2px, " + safe.toFixed(1) + "%)" : "0" }
									})
								}),
								when === null ? null : react_jsx_runtime.jsx("span", {
									className: "ccgw-when",
									title: exact,
									children: t("widget.resetsIn", { time: when })
								})
							]
						})
					]
				}, key);
			};

			const windows = data !== null && Array.isArray(data.windows) ? [...data.windows] : [];
			windows.sort((left, right) => {
				const rank = (id) => {
					const index = WINDOW_ORDER.indexOf(id);
					return index === -1 ? WINDOW_ORDER.length : index;
				};
				return rank(left.id) - rank(right.id);
			});
			const rows = [];
			for (const window of windows) {
				if (typeof window.percent !== "number") continue;
				const label = WINDOW_ORDER.includes(window.id) ? t("widget." + window.id) : (window.label || window.id);
				rows.push(row(window.id, label, window.percent, window.resetAt));
			}
			if (credits !== null && credits.hasCredits === true) {
				rows.push(row("credits", t("widget.credits"), credits.usagePercent, plan !== null ? plan.currentPeriodEnd : null));
			}

			const planText = plan !== null && planLabel !== null
				? (plan.daysLeft === null || plan.daysLeft === undefined
					? planLabel
					: t("widget.planDays", { plan: planLabel, days: plan.daysLeft }))
				: null;
			const planTitle = planText === null
				? undefined
				: typeof plan.currentPeriodEnd === "number" && plan.currentPeriodEnd > 0
					? planText + " · " + fmtDate(plan.currentPeriodEnd)
					: planText;
			const errorText = error === null ? null : t("usage.failed", { msg: error });

			return react_jsx_runtime.jsx("div", {
				className: "ccgw-widget",
				children: [
					react_jsx_runtime.jsx("div", {
						className: "ccgw-head",
						children: [
							react_jsx_runtime.jsx("b", { className: "ccgw-title", children: "Command Code" }),
							react_jsx_runtime.jsx("button", {
								type: "button",
								className: "ccgw-refresh",
								title: t("widget.refresh"),
								"aria-label": t("widget.refresh"),
								"aria-busy": loading,
								disabled: loading,
								onClick: () => {
									forceRef.current = true;
									setStamp((value) => value + 1);
								},
								children: t("widget.refresh")
							})
						]
					}),
					errorText === null ? null : react_jsx_runtime.jsx("div", {
						className: "ccgw-err",
						"aria-live": "polite",
						role: "alert",
						title: errorText,
						children: errorText
					}),
					data === null && error === null ? react_jsx_runtime.jsx("div", { className: "ccgw-note", children: t("usage.loading") }) : null,
					rows.length > 0 ? react_jsx_runtime.jsx("div", { className: "ccgw-rows", children: rows })
						: error === null && data !== null ? react_jsx_runtime.jsx("div", { className: "ccgw-note", children: t("usage.none") }) : null,
					planText === null ? null : react_jsx_runtime.jsx("span", {
						className: "ccgw-plan",
						title: planTitle,
						children: planText
					})
				]
			});
		}

		// ── cordis plugin entry ──
		const inject = ["slots", "locale"];

		function apply(ctx) {
			ctx.effect(() => {
				if (typeof document === "undefined" || document.head === undefined) return undefined;
				const tag = document.createElement("style");
				tag.dataset.plugin = "dsh-commandcode-plus";
				tag.dataset.pluginCss = CSS_ID;
				tag.textContent = CSS_TEXT;
				document.head.appendChild(tag);
				return () => { if (typeof tag.remove === "function") tag.remove(); };
			}, "dsh-commandcode-plus: client styles");
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-commandcode-plus: dictionaries");
			const t = ctx.locale.bind(NS);
			const renderCard = (props) => {
				const translate = typeof props?.t === "function" ? props.t : t;
				return ModelsCard({ ...(props || {}), t: translate });
			};
			const renderUsage = (props) => {
				const translate = typeof props?.t === "function" ? props.t : t;
				return UsageWidget({ ...(props || {}), t: translate });
			};
			ctx.effect(() => {
				ctx.slots.inject("settings.plugin.item", () => ctx.slots.register({
					name: "settings.plugin.item",
					key: "dsh-commandcode-plus"
				}, renderCard));
			}, "dsh-commandcode-plus: legacy plugin card registration");
			ctx.effect(() => {
				ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
					name: "sidebar.footer.action",
					id: "dsh-commandcode-plus",
					order: 1,
					label: "Command Code",
					locale: NS
				}, renderUsage));
			}, "dsh-commandcode-plus: sidebar usage widget");
			ctx.effect(() => {
				ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
					name: "plugins.bundle.config",
					key: "dsh-commandcode-plus",
					locale: NS
				}, renderCard));
			}, "dsh-commandcode-plus: bundle configuration registration");
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.dictionaries = { zh, en };
		return module.exports;
	}
});
