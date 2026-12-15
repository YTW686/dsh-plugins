// dsh-opencode-go-plus — browser half.
//
// Hand-authored client bundle in the DSH module-loader factory format:
// `window.__ModuleLoader__.load({ id, factory })`. The factory receives the
// module-table `require`, so only shell-externalized modules may be imported
// (react / react/jsx-runtime are in the static table).
//
// One card in Settings → Plugins → Plugin configuration owns the whole
// integration:
//   - connection: gateway baseURL plus a live test call;
//   - account: OpenCode Console browser sign-in (OAuth device authorization)
//     owned by the host. Tokens stay in DSH credentials and never reach the
//     browser; the card sees only sign-in state and workspace names. An
//     already-stored legacy API key still works as a compatibility fallback;
//   - models: fetch the gateway list, pick which to enable, apply. Applying an
//     empty pick is legal and disables every model.
// The stored key value never returns to the browser: the card only learns
// whether one is configured.
window.__ModuleLoader__.load({
	id: "dsh-opencode-go-plus",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		let react_jsx_runtime = require("react/jsx-runtime");
		let react = require("react");

		// ── locale dictionaries ──
		// Registered with DSH's own locale service, so the card follows the same
		// language as the rest of the harness. `bind(ns)` returns a live
		// translate function that reads the active locale at call time.
		const NS = "dsh-opencode-go-plus";
		const zh = {
			"cap.context": "{value} 上下文",
			"cap.output": "{value} 输出",
			"cap.image": "图文",
			"cap.reasoning": "推理",
			"cap.protocol.chat": "Chat",
			"cap.protocol.responses": "Responses",
			"cap.protocol.messages": "Messages",
			"save.failed": "保存失败：{msg}",
			"save.ok": "已保存。网关 {url}{key}",
			"save.signedIn": "，已登录 OpenCode 账号",
			"save.keySet": "，密钥已配置",
			"save.keyUnset": "，尚未配置密钥",
			"test.failed": "连接失败：{msg}",
			"test.api.anthropic": "Anthropic 协议",
			"test.api.openai": "OpenAI 协议",
			"test.api.responses": "OpenAI Responses 协议",
			"test.ok": "连接正常：凭据有效 · {summary} · {ms} ms",
			"test.blocked": " · 但 {detail}",
			"test.unsaved": " · 测的是输入框里的值，尚未保存",
			"test.passed": "已通过",
			"fetch.failed": "获取失败：{msg}",
			"apply.failed": "应用失败：{msg}",
			"apply.none": "已停用全部模型，模型选择器中将不再显示。",
			"apply.ok": "已启用 {n} 个模型。",
			"title.loading": "读取中…",
			"title.count": "{n} 个模型已启用",
			"desc": "连接 OpenCode GO 网关、登录 OpenCode 账号，并选择要在此使用的模型。",
			"section.connection": "连接",
			"section.usage": "用量与额度",
			"section.models": "模型",
			"field.baseUrl": "网关地址",
			"key.placeholderSet": "已配置，留空则不修改",
			"key.placeholderNew": "粘贴 API 密钥",
			"key.label": "API 密钥",
			"btn.saving": "保存中…",
			"btn.save": "保存",
			"btn.testing": "测试中…",
			"btn.test": "测试连接",
			"conn.hint": "保存会把网关地址写入配置；账号登录成功后凭据自动保存。测试连接会验证当前登录态（或旧版密钥）和网关地址，不必先保存地址。",
			"login.title": "OpenCode 账号登录",
			"login.desc": "通过浏览器完成 OpenCode Console 设备授权。批准后插件自动保存访问令牌并续期，用于模型调用和套餐用量查询。授权页可能把本插件显示为 Unknown client（自注册客户端），请确认设备码一致后批准。",
			"login.start": "登录 OpenCode 账号",
			"login.restart": "重新登录",
			"login.cancel": "取消登录",
			"login.pending": "请在浏览器打开授权页并批准：",
			"login.code": "设备码",
			"login.expiresIn": "约 {time} 后过期",
			"login.popupBlocked": "浏览器未自动打开？可复制上方链接手动访问，或点击下方「打开授权页面」。",
			"btn.copy": "复制",
			"btn.copied": "已复制",
			"login.waiting": "等待浏览器批准…",
			"login.open": "打开授权页面",
			"login.choose": "该账号有多个工作空间，请选择要在此插件中使用的一个：",
			"login.choosePlaceholder": "选择工作空间",
			"login.chooseConfirm": "使用此工作空间",
			"login.choosing": "保存中…",
			"login.approved": "已登录 OpenCode 账号。",
			"login.workspace": "当前工作空间：{name}",
			"login.expired": "登录已过期：{msg}",
			"login.denied": "登录被拒绝：{msg}",
			"login.failed": "登录失败：{msg}",
			"login.logout": "退出登录",
			"login.loggingOut": "退出中…",
			"login.logoutConfirm": "确定退出当前 OpenCode 账号吗？",
			"login.loggedOut": "已退出登录。",
			"login.signedIn": "已登录",
			"login.signedOut": "未登录",
			"login.legacy": "旧版 API 密钥",
			"login.legacyHint": "检测到旧版 API 密钥，模型调用仍可使用；建议改为账号登录。",
			"login.customBase": "已登录，但当前网关地址不是 https://opencode.ai，账号令牌不会发送到自定义地址。请恢复官方网关，或改用旧版 API 密钥。",
			"login.signedOutHint": "登录后无需手工复制 API 密钥。",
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
			"check.dirty": "当前有未应用的改动，请先点「启用所选」或「放弃改动」，再移除这些模型。",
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
			"conflict.body": "检测到 {provider}（{ns}）也在配置同一网关，所以这些模型会出现两次。",
			"conflict.models": "（{n} 个模型）",
			"conflict.remove": "删掉 {provider}",
			"conflict.removing": "移除中…",
			"conflict.removed": "已移除路由 {provider}。",
			"conflict.failed": "移除失败：{msg}",
			"usage.enable": "在侧边栏显示套餐用量",
			"usage.hint": "开启后在左侧边栏底部显示额度与滚动窗口进度条。拨动即生效并自动保存，无需点「保存」；关闭后侧边栏组件消失，也不再发起后台用量请求。",
			"usage.failed": "用量设置保存失败：{msg}",
			"usage.head": "OpenCode GO",
			"usage.rolling": "滚动窗口 (5h)",
			"usage.weekly": "每周窗口",
			"usage.monthly": "月额度",
			"usage.refresh": "刷新",
			"btn.refreshUsage": "刷新用量",
			"usage.loading": "读取用量…",
			"usage.resetsIn": "{time} 后重置",
			"usage.resetsAt": "{date} 重置",
			"usage.lessThanMin": "<1分钟",
			"usage.pctUsed": "已用 {pct}%",
			"usage.railTitle": "OpenCode GO 月额度 {pct}%",
			"usage.railFallback": "GO",
			"usage.error": "用量获取失败：{msg}",
			"usage.status.rate-limited": "已限流",
		};
		const en = {
			"cap.context": "{value} context",
			"cap.output": "{value} output",
			"cap.image": "Image",
			"cap.reasoning": "Reasoning",
			"cap.protocol.chat": "Chat",
			"cap.protocol.responses": "Responses",
			"cap.protocol.messages": "Messages",
			"save.failed": "Save failed: {msg}",
			"save.ok": "Saved. Gateway {url}{key}",
			"save.signedIn": ", signed in to OpenCode",
			"save.keySet": ", API key configured",
			"save.keyUnset": ", API key not configured",
			"test.failed": "Connection failed: {msg}",
			"test.api.anthropic": "Anthropic protocol",
			"test.api.openai": "OpenAI protocol",
			"test.api.responses": "OpenAI Responses protocol",
			"test.ok": "Connected: credential accepted · {summary} · {ms} ms",
			"test.blocked": " · but {detail}",
			"test.unsaved": " · tested the field values, which are not saved yet",
			"test.passed": "passed",
			"fetch.failed": "Fetch failed: {msg}",
			"apply.failed": "Apply failed: {msg}",
			"apply.none": "All models disabled; the picker no longer lists them.",
			"apply.ok": "Enabled {n} model(s).",
			"title.loading": "Loading…",
			"title.count": "{n} model(s) enabled",
			"desc": "Connect to the OpenCode GO gateway, sign in to your OpenCode account, and choose which models to use here.",
			"section.connection": "Connection",
			"section.usage": "Usage and quota",
			"section.models": "Models",
			"field.baseUrl": "Gateway URL",
			"key.placeholderSet": "Configured — leave blank to keep",
			"key.placeholderNew": "Paste the API key",
			"key.label": "API key",
			"btn.saving": "Saving…",
			"btn.save": "Save",
			"btn.testing": "Testing…",
			"btn.test": "Test connection",
			"conn.hint": "Save stores the gateway URL; a successful account sign-in saves its credentials automatically. Test connection checks the current sign-in (or legacy key) against the gateway URL, saved or not.",
			"login.title": "OpenCode account sign-in",
			"login.desc": "Complete OpenCode Console device authorization in your browser. Once approved, the plugin stores and refreshes the access token for model calls and plan usage. The approval page may label this plugin as an Unknown client (it registers its own OAuth client); verify the device code matches before approving.",
			"login.start": "Sign in to OpenCode",
			"login.restart": "Sign in again",
			"login.cancel": "Cancel sign-in",
			"login.pending": "Open the authorization page in your browser and approve it:",
			"login.code": "Device code",
			"login.expiresIn": "expires in {time}",
			"login.popupBlocked": "Browser did not open? Copy the link above or click Open authorization page.",
			"btn.copy": "Copy",
			"btn.copied": "Copied",
			"login.waiting": "Waiting for browser approval…",
			"login.open": "Open authorization page",
			"login.choose": "This account has multiple workspaces — choose the one this plugin should use:",
			"login.choosePlaceholder": "Choose a workspace",
			"login.chooseConfirm": "Use this workspace",
			"login.choosing": "Saving…",
			"login.approved": "Signed in to OpenCode.",
			"login.workspace": "Current workspace: {name}",
			"login.expired": "Sign-in expired: {msg}",
			"login.denied": "Sign-in denied: {msg}",
			"login.failed": "Sign-in failed: {msg}",
			"login.logout": "Sign out",
			"login.loggingOut": "Signing out…",
			"login.logoutConfirm": "Sign out of your OpenCode account?",
			"login.loggedOut": "Signed out.",
			"login.signedIn": "Signed in",
			"login.signedOut": "Not signed in",
			"login.legacy": "Legacy API key",
			"login.legacyHint": "A legacy API key is configured and model calls still work; switching to account sign-in is recommended.",
			"login.customBase": "Signed in, but the gateway URL is not https://opencode.ai, so the account token is not sent to a custom address. Restore the official gateway or use a legacy API key.",
			"login.signedOutHint": "Sign in instead of copying an API key by hand.",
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
			"check.dirty": "There are unapplied changes; click Enable selected or Discard first, then remove these models.",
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
			"conflict.body": "Also configured on {provider} ({ns}), so shared models appear twice in the picker.",
			"conflict.models": "({n} models)",
			"conflict.remove": "Delete {provider}",
			"conflict.removing": "Removing…",
			"conflict.removed": "Removed route {provider}.",
			"conflict.failed": "Removal failed: {msg}",
			"usage.enable": "Show plan usage in the sidebar",
			"usage.hint": "Shows quota bars in the sidebar footer. The switch applies and saves immediately — no Save needed — and turning it off removes the widget and stops background quota requests.",
			"usage.failed": "Saving the usage setting failed: {msg}",
			"usage.head": "OpenCode GO",
			"usage.rolling": "Rolling (5h)",
			"usage.weekly": "Weekly",
			"usage.monthly": "Monthly",
			"usage.refresh": "Refresh",
			"btn.refreshUsage": "Refresh usage",
			"usage.loading": "Loading usage…",
			"usage.resetsIn": "resets in {time}",
			"usage.resetsAt": "resets {date}",
			"usage.lessThanMin": "<1m",
			"usage.pctUsed": "{pct}% used",
			"usage.railTitle": "OpenCode GO monthly {pct}%",
			"usage.railFallback": "GO",
			"usage.error": "Usage request failed: {msg}",
			"usage.status.rate-limited": "rate-limited",
		};

		const API = {
			info: "/dsh-opencode-go-plus/models-info",
			apply: "/dsh-opencode-go-plus/models-apply",
			config: "/dsh-opencode-go-plus/config",
			test: "/dsh-opencode-go-plus/test",
			check: "/dsh-opencode-go-plus/models-check",
			usage: "/dsh-opencode-go-plus/usage",
			removeRoute: "/dsh-opencode-go-plus/remove-route",
			loginStart: "/dsh-opencode-go-plus/login/start",
			loginStatus: "/dsh-opencode-go-plus/login/status",
			loginCancel: "/dsh-opencode-go-plus/login/cancel",
			loginWorkspace: "/dsh-opencode-go-plus/login/workspace",
			logout: "/dsh-opencode-go-plus/logout"
		};

		// ── usage visibility, shared by the card and the sidebar widget ──
		// The switch is a live setting, not a draft: flipping it saves at once and
		// this module-level signal hides/shows the widget immediately, instead of
		// leaving it on screen until its next 60-second poll. Both components live
		// in the same bundle, so the signal is just a subscriber set.
		/** @type {boolean|null} null = unknown (let the host decide) */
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

		function isOfficialBaseUrl(raw) {
			const trimmed = String(raw || "").trim();
			if (trimmed.length === 0) return true;
			return /^https:\/\/opencode\.ai(?::443)?(?:[/?#]|$)/i.test(trimmed);
		}

		// ── styles (injected once) ──
		const CSS_ID = "dsh-opencode-go-plus/card.css";
		const CSS_TEXT = [
				// @dsh-card-css-start — generated from packages/plugin-kit/lib/client-theme.js by `pnpm sync:ui`; do not edit by hand
				".ocgp-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;list-style:none;background:var(--dsw-alias-bg-layer-3);padding:14px 16px;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;box-sizing:border-box;min-width:0}",
				".ocgp-head{display:flex;flex-direction:column;gap:4px;min-width:0}",
				".ocgp-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}",
				".ocgp-title{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:1.4;overflow-wrap:anywhere}",
				".ocgp-desc{margin:0;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.5}",
				".ocgp-badge{display:inline-flex;align-items:center;box-sizing:border-box;min-height:18px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:500;line-height:16px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);white-space:nowrap}",
				".ocgp-section{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l2);min-width:0}",
				".ocgp-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}",
				".ocgp-section-title{margin:0;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0;color:var(--dsw-alias-label-primary)}",
				".ocgp-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}",
				".ocgp-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}",
				".ocgp-line{margin:0;padding:2px 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}",
				".ocgp-ok{color:var(--dsw-alias-state-success-primary)}",
				".ocgp-err{color:var(--dsw-alias-state-error-primary)}",
				".ocgp-warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".ocgp-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;row-gap:8px;min-width:0}",
				".ocgp-row-top{align-items:flex-start}",
				".ocgp-col{display:flex;flex-direction:column;gap:8px;min-width:0}",
				".ocgp-field-group{flex:1 1 220px;min-width:min(180px,100%);max-width:100%;display:flex;flex-direction:column;gap:4px;box-sizing:border-box}",
				".ocgp-field-group.ocgp-field-grow{flex:2 1 320px}",
				".ocgp-field-group.ocgp-field-compact{flex:1 1 200px;max-width:320px}",
				".ocgp-field{flex:1 1 180px;min-width:min(180px,100%);max-width:100%;box-sizing:border-box;height:32px;padding:0 10px;font:inherit;font-size:13px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}",
				".ocgp-field-group>.ocgp-field{flex:0 0 auto;width:100%;min-width:0}",
				".ocgp-select-wrap{position:relative;display:flex;align-items:center;flex:1 1 180px;min-width:min(180px,100%);max-width:100%}",
				".ocgp-field-group>.ocgp-select-wrap{flex:0 0 auto;width:100%}",
				".ocgp-select-wrap>.ocgp-field{appearance:none;-webkit-appearance:none;width:100%;min-width:0;padding-right:32px;padding-top:0;padding-bottom:0;line-height:30px;cursor:pointer}",
				".ocgp-select-wrap>.ocgp-field:disabled{cursor:default}",
				".ocgp-select-wrap::after{content:\"\";position:absolute;right:12px;top:50%;width:6px;height:6px;border-right:1.5px solid var(--dsw-alias-label-secondary);border-bottom:1.5px solid var(--dsw-alias-label-secondary);transform:translateY(-65%) rotate(45deg);pointer-events:none}",
				".ocgp-field:disabled{opacity:.5}",
				".ocgp-field:focus-visible,.ocgp-btn:focus-visible,.ocgp-link:focus-visible,.ocgp-chip:focus-visible,.ocgp-seg-btn:focus-visible,.ocgp-check input:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}",
				".ocgp-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:32px;font:inherit;cursor:pointer;border-radius:16px;padding:0 14px;font-size:13px;line-height:20px;text-align:center;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);background:none;text-decoration:none}",
				".ocgp-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
				".ocgp-btn:disabled{opacity:.5;cursor:default}",
				".ocgp-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}",
				".ocgp-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}",
				".ocgp-link{cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-decoration:none}",
				".ocgp-link:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".ocgp-link:disabled{opacity:.4;cursor:default}",
				".ocgp-check{display:inline-flex;align-items:center;gap:6px;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:default}",
				".ocgp-check:has(input:not(:disabled)){cursor:pointer}",
				".ocgp-check input{flex:none;margin:0}",
				".ocgp-options{display:flex;flex-direction:column;gap:8px}",
				".ocgp-option{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 10px;cursor:default;background:var(--dsw-alias-bg-layer-2);box-sizing:border-box}",
				".ocgp-option:has(input:not(:disabled)){cursor:pointer}",
				".ocgp-option:hover:has(input:not(:disabled)){background:var(--dsw-alias-interactive-bg-hover)}",
				".ocgp-option[data-selected=\"true\"]{border-color:var(--dsw-alias-button-primary-fill)}",
				".ocgp-option input{margin-top:3px;flex:none}",
				".ocgp-option-body{display:flex;flex-direction:column;gap:2px;min-width:0}",
				".ocgp-option-title{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);font-weight:500;display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
				".ocgp-option-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}",
				".ocgp-pending{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}",
				".ocgp-code-box{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
				".ocgp-code{font-family:var(--ds-font-family-code);font-size:14px;font-weight:600;letter-spacing:.08em;user-select:all;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}",
				".ocgp-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}",
				".ocgp-toolbar-actions{display:inline-flex;align-items:center;gap:10px;margin-left:auto}",
				".ocgp-count{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}",
				".ocgp-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;overflow:hidden}",
				".ocgp-seg-btn{box-sizing:border-box;height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:none;border-radius:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}",
				".ocgp-seg-btn+.ocgp-seg-btn{border-left:1px solid var(--dsw-alias-border-l2)}",
				".ocgp-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".ocgp-seg-btn[aria-pressed=\"true\"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
				".ocgp-seg-btn[aria-pressed=\"true\"]:hover{background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}",
				".ocgp-seg-btn:focus-visible{outline-offset:-2px}",
				".ocgp-chip{box-sizing:border-box;min-height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}",
				".ocgp-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
				".ocgp-chip:disabled{opacity:.5;cursor:default}",
				".ocgp-chip[aria-pressed=\"true\"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
				".ocgp-chip[aria-pressed=\"true\"]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}",
				".ocgp-list{display:flex;flex-direction:column;gap:1px;margin:0;padding:4px;list-style:none;max-height:min(340px,42vh);overflow-y:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;box-sizing:border-box}",
				".ocgp-cand{border-radius:6px;display:flex;align-items:flex-start;gap:8px;padding:5px 8px;cursor:pointer;min-width:0}",
				".ocgp-cand:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".ocgp-cand input{flex:none;margin-top:2px}",
				".ocgp-cand-body{flex:1;min-width:0}",
				".ocgp-cand-name{font-size:13px;line-height:17px;color:var(--dsw-alias-label-primary);font-weight:500;overflow-wrap:anywhere}",
				".ocgp-cand-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}",
				".ocgp-cand-key{font-family:var(--ds-font-family-code)}",
				".ocgp-tag{display:inline-block;margin-left:6px;padding:0 5px;border-radius:4px;font-size:10px;line-height:15px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary);vertical-align:middle}",
				".ocgp-usage{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}",
				".ocgp-window{display:flex;flex-direction:column;gap:3px;margin:2px 0}",
				".ocgp-window-head{display:flex;justify-content:space-between;gap:8px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}",
				".ocgp-bar{height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden;min-width:120px}",
				".ocgp-bar>span{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary)}",
				// @dsh-card-css-end
				// ── sidebar usage widget styles ──
				// @dsh-sidebar-css-start — generated from packages/plugin-kit/lib/client-theme.js by `pnpm sync:ui`; do not edit by hand
				".ocgp-uw{box-sizing:border-box;width:100%;min-width:0;padding:6px 6px 4px;display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-size:11px;line-height:15px;font-variant-numeric:tabular-nums}",
				".ocgp-uw:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".ocgp-uw-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;font-size:12px;font-weight:600;line-height:18px}",
				".ocgp-uw-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-weight:600}",
				".ocgp-uw-refresh{flex:none;cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}",
				".ocgp-uw-refresh:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".ocgp-uw-refresh:disabled{opacity:.45;cursor:default}",
				".ocgp-uw-row{display:flex;flex-direction:column;gap:3px;min-width:0}",
				".ocgp-uw-label{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}",
				".ocgp-uw-label>:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:400}",
				".ocgp-uw-label b{flex:none;font-weight:500;color:var(--dsw-alias-label-primary)}",
				".ocgp-uw-meta{display:flex;align-items:center;gap:6px;min-width:0}",
				".ocgp-uw-track{flex:1 1 auto;min-width:0;box-sizing:border-box;height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden}",
				".ocgp-uw-fill{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary);transition:width .4s ease}",
				".ocgp-uw-fill.warn{background:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".ocgp-uw-fill.crit{background:var(--dsw-alias-state-error-primary)}",
				".ocgp-uw-when{flex:none;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}",
				".ocgp-uw-err{color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
				".ocgp-uw-note{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
				".ocgp-uw-rail{box-sizing:border-box;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:8px;font-size:10px;font-weight:700;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);font-variant-numeric:tabular-nums;cursor:default}",
				".ocgp-uw-rail.warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".ocgp-uw-rail.crit{color:var(--dsw-alias-state-error-primary)}",
				".ocgp-uw-refresh:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}",
				// @dsh-sidebar-css-end
		].join("\n");

		/**
		 * Compact capacity spelling. Vendors mix the two bases — 384000 is
		 * "384K" while 131072 is "128K" — so pick the base that divides evenly:
		 * an exact 1024-multiple is binary, otherwise decimal.
		 * 1000000 -> "1M" · 1048576 -> "1M" · 131072 -> "128K" · 384000 -> "384K"
		 */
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

		/** A candidate's description, built from metadata only (never prose). */
		function candDesc(c, t) {
			const parts = [];
			const ctx = fmtCap(c.contextWindow);
			const max = fmtCap(c.maxTokens);
			if (ctx) parts.push(t("cap.context", { value: ctx }));
			if (max) parts.push(t("cap.output", { value: max }));
			if (c.input && c.input.indexOf("image") !== -1) parts.push(t("cap.image"));
			if (c.reasoning === true) parts.push(t("cap.reasoning"));
			const protocol = protocolTag(c.api, t);
			if (protocol.length > 0) parts.push(protocol);
			return parts.join(" · ");
		}

		/**
		 * Whether a model's gateway id is worth a second line.
		 *
		 * For most models the catalog name is just the id restyled — `hy3` /
		 * `Hy3`, `glm-5.3-flash` / `GLM-5.3-Flash` — and printing both wastes a
		 * line on every row. Only when the two differ beyond case and
		 * punctuation does the id carry information the name does not
		 * (`union-alpha` / `Union Alpha Free`).
		 * @param {Record<string, unknown>} c
		 * @returns {boolean}
		 */
		function showsGatewayId(c) {
			if (typeof c.name !== "string" || c.name.length === 0) return false;
			const strip = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
			return strip(c.name) !== strip(c.id);
		}

		/** JSON request helper that never throws on a non-2xx or unparsable body. */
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
			const [workspaceChoice, setWorkspaceChoice] = react.useState("");
			const [loginLine, setLoginLine] = react.useState(null);
			const [popupBlocked, setPopupBlocked] = react.useState(false);
			const [copiedCode, setCopiedCode] = react.useState(false);
			const [nowMs, setNowMs] = react.useState(() => Date.now());
			const copyTimerRef = react.useRef(null);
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
			const [modelLine, setModelLine] = react.useState(null);
			const [checking, setChecking] = react.useState(false);
			const [checkLine, setCheckLine] = react.useState(null);
			// models the last availability check found retired upstream, so the
			// card can offer to drop them from the selection
			const [unavailable, setUnavailable] = react.useState([]);
			const [conflicts, setConflicts] = react.useState([]);
			const [conflictLine, setConflictLine] = react.useState(null);
			const [removing, setRemoving] = react.useState(null);
			// plan-usage switch (persisted through /config; applies immediately)
			const [showUsage, setShowUsage] = react.useState(true);
			const [usageLine, setUsageLine] = react.useState(null);
			const [usage, setUsage] = react.useState(null);
			const [usageBusy, setUsageBusy] = react.useState(false);
			const [settingUsage, setSettingUsage] = react.useState(false);
			const loadSeqRef = react.useRef(0);
			const configSeqRef = react.useRef(0);
			const usageSeqRef = react.useRef(0);
			const checkSeqRef = react.useRef(0);
			const [, setUsageClock] = react.useState(0);

			react.useEffect(() => () => {
				if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
			}, []);

			// One load populates everything: the served set, the live list as
			// editable candidates, and the conflict scan. The draft resets to the
			// committed selection, which is correct at every call site — mount,
			// save, apply, removal — because each is either the first read or the
			// moment just after a commit.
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
						// the gateway list could not be read; the candidates are
						// then just the served set, which is worth saying
						if (json.liveError) setModelLine({ ok: false, text: t("fetch.failed", { msg: String(json.liveError) }) });
					} else {
						setModelLine({ ok: false, text: t("fetch.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
					}
				});
			}, []);

			/** Remove a duplicate route, then re-scan. */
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

			const loadConfig = async () => {
				const seq = ++configSeqRef.current;
				const { json } = await requestJson(API.config);
				if (seq !== configSeqRef.current) return;
				if (json && json.ok) {
					setConfig(json);
					setBaseURL(json.baseURL || "");
					setShowUsage(json.showUsage !== false);
					announceUsageEnabled(json.showUsage !== false);
				}
			};

			react.useEffect(() => {
				let alive = true;
				const seq = ++loadSeqRef.current;
				// the card opens with the live model list already loaded, so no
				// button press is needed to see or change the selection
				loadInfo();
				void loadConfig();
				requestJson(API.loginStatus).then(({ json: loginJson }) => {
					if (!alive || seq !== loadSeqRef.current) return;
					if (loginJson && loginJson.ok === true) {
						setLoginState(loginJson);
						if (loginJson.state === "choose_workspace" && Array.isArray(loginJson.workspaces) && loginJson.workspaces.length > 0) {
							setWorkspaceChoice(loginJson.workspaces[0].id);
						}
					}
				});
				return () => {
					alive = false;
					loadSeqRef.current += 1;
					configSeqRef.current += 1;
				};
			}, []);

			const saveConnection = async () => {
				setSaving(true);
				setConnLine(null);
				try {
					const body = { baseURL: baseURL.trim(), showUsage };
					if (!draftBaseOfficial && apiKey.length > 0) body.apiKey = apiKey;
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
					setApiKey("");
					if (typeof json.showUsage === "boolean") announceUsageEnabled(json.showUsage);
					setConnLine({
						ok: true,
						text: t("save.ok", {
							url: json.baseURL,
							key: t(json.signedIn === true ? "save.signedIn" : json.keyConfigured ? "save.keySet" : "save.keyUnset")
						})
					});
					loadInfo();
					void refreshUsage(true);
				} finally {
					setSaving(false);
				}
			};

			// ── OpenCode account sign-in (host-owned OAuth device flow) ──
			const copyDeviceCode = async (code) => {
				if (!code) return;
				try {
					if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
						await navigator.clipboard.writeText(code);
						setCopiedCode(true);
						if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
						copyTimerRef.current = setTimeout(() => { setCopiedCode(false); copyTimerRef.current = null; }, 2000);
					}
				} catch {
					// code stays user-select: all
				}
			};

			const startLogin = async () => {
				loadSeqRef.current += 1;
				setLoginBusy("start");
				setLoginLine(null);
				setCopiedCode(false);
				const { res, json } = await requestJson(API.loginStart, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				});
				setLoginBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setPopupBlocked(false);
					setLoginLine({ ok: false, text: t("login.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
					return;
				}
				setNowMs(Date.now());
				setLoginState(json);
				if (json.url) {
					let opened = null;
					try {
						opened = typeof window !== "undefined" && typeof window.open === "function"
							? window.open(json.url, "_blank", "noopener,noreferrer")
							: null;
					} catch {
						opened = null;
					}
					setPopupBlocked(opened === null || opened === undefined);
				} else {
					setPopupBlocked(false);
				}
			};

			const cancelLogin = async () => {
				loadSeqRef.current += 1;
				setLoginBusy("cancel");
				setLoginLine(null);
				setPopupBlocked(false);
				try {
					const { res, json } = await requestJson(API.loginCancel, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: "{}"
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setLoginLine({ ok: false, text: t("login.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
						return;
					}
					setLoginState(json);
				} finally {
					setLoginBusy("");
				}
			};

			const chooseWorkspace = async () => {
				if (!workspaceChoice) return;
				loadSeqRef.current += 1;
				setLoginBusy("workspace");
				setLoginLine(null);
				const { res, json } = await requestJson(API.loginWorkspace, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ workspaceId: workspaceChoice })
				});
				setLoginBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setLoginLine({ ok: false, text: t("login.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
					return;
				}
				setLoginState(json);
				void loadConfig();
				loadInfo();
				announceUsageRefresh();
				void refreshUsage(true);
			};

			const logoutAccount = async () => {
				if (typeof window !== "undefined" && typeof window.confirm === "function" && !window.confirm(t("login.logoutConfirm"))) {
					return;
				}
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
				setLoginLine({ ok: true, text: t("login.loggedOut") });
				void loadConfig();
				loadInfo();
				announceUsageRefresh();
				if (json.keyConfigured === true) {
					void refreshUsage(true);
				} else {
					usageSeqRef.current += 1;
					setUsageBusy(false);
					setUsage(null);
				}
			};

			// While the host is polling OpenCode Console, the card polls the
			// host so it can flip to approved / workspace selection on its own.
			const loginPhase = loginState !== null ? loginState.state : "idle";
			const loginCode = loginState !== null ? loginState.userCode : "";
			react.useEffect(() => {
				if (loginPhase !== "pending") return undefined;
				let alive = true;
				let inFlight = false;
				let statusTimer = null;
				const schedule = (delay) => {
					if (!alive) return;
					if (statusTimer !== null) clearTimeout(statusTimer);
					statusTimer = setTimeout(() => {
						statusTimer = null;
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
					if (json.state === "approved") {
						setPopupBlocked(false);
						void loadConfig();
						loadInfo();
						announceUsageRefresh();
						void refreshUsage(true);
					} else if (json.state === "choose_workspace" && Array.isArray(json.workspaces) && json.workspaces.length > 0) {
						setWorkspaceChoice(json.workspaces[0].id);
						setPopupBlocked(false);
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
				const clockTimer = setInterval(() => {
					if (alive) setNowMs(Date.now());
				}, 1000);
				return () => {
					alive = false;
					if (statusTimer !== null) clearTimeout(statusTimer);
					clearInterval(clockTimer);
					if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
						document.removeEventListener("visibilitychange", wake);
					}
					if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
						window.removeEventListener("focus", wake);
					}
				};
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, [loginPhase, loginCode]);

			const refreshUsage = async (force = false) => {
				const seq = ++usageSeqRef.current;
				setUsageBusy(true);
				try {
					const { res, json } = await requestJson(API.usage, force ? { method: "POST", cache: "no-store" } : { cache: "no-store" });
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

			react.useEffect(() => {
				void refreshUsage(false);
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, []);

			react.useEffect(() => {
				if (!showUsage) return undefined;
				let alive = true;
				const isVisible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
				const refresh = () => {
					if (!alive || !isVisible()) return;
					setUsageClock((value) => value + 1);
					void refreshUsage(false);
				};
				const timerHost = typeof window !== "undefined" && typeof window.setInterval === "function" ? window : globalThis;
				const timer = timerHost.setInterval(refresh, 60000);
				if (timer !== null && typeof timer === "object" && typeof timer.unref === "function") timer.unref();
				const onVisible = () => {
					if (!alive) return;
					setUsageClock((value) => value + 1);
					if (isVisible()) void refreshUsage(false);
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

			// The usage switch applies immediately: hide/show the sidebar widget
			// now, then persist the flag in the background. Pressing Save is not
			// required for this one because the widget has no draft state to lose.
			const applyShowUsage = async (value) => {
				if (settingUsage) return;
				setSettingUsage(true);
				setShowUsage(value);
				setUsageLine(null);
				// Hiding is instant. Showing waits until the host has persisted the
				// flag: announcing first let the widget refetch while the host still
				// answered `{disabled:true}`, so it stayed hidden.
				if (value === false) announceUsageEnabled(false);
				try {
					const { res, json } = await requestJson(API.config, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ showUsage: value })
					});
					if (res.status === 0 || !json || json.ok !== true) {
						// never let the switch claim a state the host refused
						setShowUsage(!value);
						announceUsageEnabled(!value);
						setUsageLine({ ok: false, text: t("usage.failed", { msg: String((json && json.error) || "HTTP " + res.status) }) });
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
					setUsageLine({ ok: false, text: t("usage.failed", { msg: String((error && error.message) || error) }) });
				} finally {
					setSettingUsage(false);
				}
			};

			const testConnection = async () => {
				setTesting(true);
				setConnLine(null);
				try {
					// Test the gateway URL currently in the field against the
					// signed-in account (or legacy key), saved or not.
					const testBody = { baseURL: baseURL.trim() };
					if (!draftBaseOfficial && apiKey.length > 0) testBody.apiKey = apiKey;
					const { res, json } = await requestJson(API.test, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(testBody)
					});
					// Whether the fields hold values that are not saved yet. The
					// result says so, so a passing draft test is not mistaken
					// for a stored configuration.
					const unsaved = baseURL.trim() !== String((config && config.baseURL) ?? "")
						|| (!draftBaseOfficial && apiKey.length > 0);
					if (res.status === 0 || !json || json.ok !== true) {
						setConnLine({
							ok: false,
							text: t("test.failed", { msg: String((json && json.error) || "HTTP " + res.status) })
								+ (unsaved ? t("test.unsaved") : "")
						});
						return;
					}
					// the probe reports one line per wire protocol it checked,
					// because the two carry different credentials. A check can
					// pass on credentials yet have its model refused (a 403
					// policy or region block); that is worth stating, since the
					// test would otherwise read as "everything works" while that
					// model stays unusable.
					const checks = Array.isArray(json.checks) ? json.checks : [];
					const apiLabel = (api) => t(api === "anthropic-messages"
						? "test.api.anthropic"
						: api === "openai-responses" ? "test.api.responses" : "test.api.openai");
					const summary = checks
						.map((check) => apiLabel(check.api) + (check.blocked === true ? " !" : " ✓"))
						.join(" · ");
					const blocked = checks
						.filter((check) => check.blocked === true)
						.map((check) => check.detail)
						.filter((detail) => typeof detail === "string" && detail.length > 0)
						.join(" / ");
					setConnLine({
						ok: true,
						text: t("test.ok", { summary: summary || t("test.passed"), ms: json.ms })
							+ (blocked.length > 0 ? t("test.blocked", { detail: blocked }) : "")
							+ (unsaved ? t("test.unsaved") : "")
					});
				} finally {
					setTesting(false);
				}
			};

			// Ask the gateway about every enabled model, one request each.
			// `/v1/models` cannot answer this: it kept advertising union-alpha
			// after the provider retired it, so only a real request tells.
			const checkAvailability = async () => {
				const seq = ++checkSeqRef.current;
				setChecking(true);
				setCheckLine(null);
				setUnavailable([]);
				try {
					const { res, json } = await requestJson(API.check, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: "{}"
					});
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

			// Remove the models the check found retired, and commit the result.
			//
			// The committed set comes from the served ids the check just iterated,
			// not from the checkbox draft: that draft is a convenience for editing
			// and can legitimately differ — and it also cannot represent a model
			// that is enabled but absent from the gateway's listing, which is
			// exactly the stale case this exists to clean up.
			//
			// The draft may hold unapplied edits, though, and writing would discard
			// them silently, so that case asks the user to commit or discard first.
			const dropUnavailable = async () => {
				const gone = [...unavailable];
				if (gone.length === 0) return;
				if (dirty) {
					setCheckLine({ ok: false, text: t("check.dirty") });
					return;
				}
				if (!info || !Array.isArray(info.models)) return;
				const served = info.models;
				const applied = await commitIds(served.filter((id) => !gone.includes(id)), { quiet: true });
				if (applied === null) return;
				setUnavailable([]);
				setCheckLine({ ok: true, text: t("check.removed", { ids: gone.join(", "), n: applied.size }) });
			};

			// Re-read the live list. Kept separate from `loadInfo` only so the
			// button can show its own busy state; the work is the same request.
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

			/** Bulk edits act on what the user can SEE (search + filter applied). */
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
			/** Discard edits and return to what the gateway currently serves. */
			const resetToEnabled = () => setPicked(new Set(configuredIds));

			/**
			 * Commit an explicit id set. Shared by the selection's apply button
			 * and by the availability check's removal, which has to be able to
			 * write without a candidate list loaded.
			 * @param {Iterable<string>} ids
			 * @param {{ quiet?: boolean }} [options] - suppress the generic
			 *   "enabled N models" line when the caller reports its own result.
			 * @returns {Promise<Set<string>|null>} the committed set, or null.
			 */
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
							text: json.total === 0
								? t("apply.none")
								: t("apply.ok", { n: json.total })
						});
					}
					// The committed set is the new baseline for change detection —
					// and it is also the new "currently enabled" state. Updating
					// only the baseline left every candidate's `enabled` flag at
					// its pre-apply value, so the scope filter, the row tags and
					// "Discard changes" all worked against the OLD selection:
					// discard after apply silently reverted the committed state.
					const applied = new Set(json.models || []);
					// `picked` is synced too: a caller may commit a set the
					// checkbox draft does not equal (removal does exactly that),
					// and the boxes render from `picked`.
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

			const count = info && typeof info.configured === "number" ? info.configured : null;
			const fromCatalog = info && info.fromCatalog === true;
			const stale = info && Array.isArray(info.stale) ? info.stale : [];
			const undocumented = info && Array.isArray(info.undocumented) ? info.undocumented : [];
			const signedIn = loginState !== null && (loginState.signedIn === true || loginState.state === "approved");
			const legacyKeyConfigured = config !== null && config.keyConfigured === true;
			const workspaceName = (loginState !== null && (loginState.workspaceName || loginState.workspaceId))
				|| (config !== null && (config.workspaceName || config.workspaceId))
				|| "";
			const gatewayOfficial = config !== null && typeof config.gatewayOfficial === "boolean"
				? config.gatewayOfficial
				: !(loginState !== null && loginState.gatewayOfficial === false);
			const draftBaseOfficial = baseURL.trim().length > 0
				? isOfficialBaseUrl(baseURL)
				: gatewayOfficial;
			// The card renders one list: the gateway's live models, with the
			// served ones checked. It arrives with the models-info payload, so
			// there is no separate "load the list" step to take first, and no
			// read-only mode that could drift from the editable one.
			const configuredIds = candidates === null
				? []
				: candidates.filter((c) => c.enabled).map((c) => c.id);
			const needle = query.trim().toLowerCase();
			const visible = candidates === null ? [] : candidates.filter((c) => {
				if (scope === "on" && !c.enabled) return false;
				if (scope === "off" && c.enabled) return false;
				if (multimodalOnly && !(Array.isArray(c.input) && c.input.includes("image"))) return false;
				if (needle.length === 0) return true;
				return (c.id + " " + (c.name || "")).toLowerCase().includes(needle);
			});
			const visiblePicked = visible.filter((c) => picked.has(c.id)).length;
			// unsaved-edit detection against the baseline (the last committed set)
			const dirty = candidates !== null
				&& (picked.size !== baseline.size || [...picked].some((id) => !baseline.has(id)));
			const allVisiblePicked = visible.length > 0 && visiblePicked === visible.length;

			const renderUsagePanel = () => {
				if (!showUsage || usage === null || usage.disabled === true) return null;
				if (typeof usage.error === "string" && usage.error.length > 0) {
					return react_jsx_runtime.jsx("div", {
						className: "ocgp-usage",
						children: react_jsx_runtime.jsx("div", { className: "ocgp-line ocgp-err", role: "alert", children: t("usage.error", { msg: usage.error }) })
					});
				}
				const rawWindows = Array.isArray(usage.windows) ? usage.windows : [];
				const rows = rawWindows.filter((window) => window !== null && typeof window === "object" && typeof window.percent === "number").map((window) => {
					const safe = Math.max(0, Math.min(100, window.percent));
					const pct = Math.round(safe);
					const labelKey = USAGE_WINDOW_LABELS[window.id];
					const label = labelKey !== undefined
						? t(labelKey)
						: (typeof window.label === "string" && window.label.length > 0 ? window.label : window.id);
					const resetAt = typeof window.resetsAt === "string" && window.resetsAt.length > 0 ? new Date(window.resetsAt).getTime() : Number.NaN;
					const countdown = Number.isFinite(resetAt) ? t("usage.resetsIn", { time: fmtDuration(resetAt - Date.now(), t) }) : "";
					const statusKey = "usage.status." + window.status;
					const detail = window.status !== null && window.status !== "ok"
						? (t(statusKey) !== statusKey ? t(statusKey) : String(window.status))
						: countdown;
					return react_jsx_runtime.jsx("div", {
						className: "ocgp-window",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ocgp-window-head",
								children: [
									react_jsx_runtime.jsx("span", { children: label }),
									react_jsx_runtime.jsx("span", { children: t("usage.pctUsed", { pct }) })
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ocgp-bar",
								role: "progressbar",
								"aria-label": label,
								"aria-valuemin": 0,
								"aria-valuemax": 100,
								"aria-valuenow": pct,
								children: react_jsx_runtime.jsx("span", { style: { width: safe + "%" } })
							}),
							detail.length > 0 ? react_jsx_runtime.jsx("div", {
								className: "ocgp-hint",
								title: Number.isFinite(resetAt) ? t("usage.resetsAt", { date: fmtDate(resetAt) }) : undefined,
								children: detail
							}) : null
						]
					}, window.id);
				});
				if (rows.length === 0) return null;
				return react_jsx_runtime.jsx("div", { className: "ocgp-usage", children: rows });
			};

			if (props && props.view === "summary") return t("desc");

			return react_jsx_runtime.jsx("li", {
				className: "ocgp-card",
				children: [
					react_jsx_runtime.jsx("div", {
						className: "ocgp-head",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ocgp-title-row",
								children: [
									react_jsx_runtime.jsx("div", { className: "ocgp-title", children: "OpenCode GO Plus" }),
									react_jsx_runtime.jsx("span", {
										className: "ocgp-badge",
										children: count === null ? t("title.loading") : t("title.count", { n: count })
									})
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ocgp-desc",
								children: t("desc")
							})
						]
					}),

					// ── OpenCode account sign-in ──
					react_jsx_runtime.jsx("div", {
						className: "ocgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ocgp-section-head",
								children: [
									react_jsx_runtime.jsx("h3", {
										className: "ocgp-section-title",
										children: t("login.title")
									}),
									react_jsx_runtime.jsx("span", {
										className: "ocgp-badge",
										children: t(signedIn ? "login.signedIn" : legacyKeyConfigured ? "login.legacy" : "login.signedOut")
									})
								]
							}),
							react_jsx_runtime.jsx("div", { className: "ocgp-hint", children: t("login.desc") }),
							loginPhase === "pending" ? react_jsx_runtime.jsx("div", {
								className: "ocgp-pending",
								children: [
									react_jsx_runtime.jsx("div", {
										className: "ocgp-line",
										children: t("login.pending")
									}),
									react_jsx_runtime.jsx("div", {
										className: "ocgp-code-box",
										children: [
											react_jsx_runtime.jsx("span", { className: "ocgp-label", children: t("login.code") }),
											react_jsx_runtime.jsx("code", {
												className: "ocgp-code",
												children: (loginState && loginState.userCode) || "—"
											}),
											loginState && loginState.userCode ? react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ocgp-btn",
												onClick: () => copyDeviceCode(loginState.userCode),
												children: copiedCode ? t("btn.copied") : t("btn.copy")
											}) : null,
											loginState && typeof loginState.expiresAt === "number" && loginState.expiresAt > nowMs ? react_jsx_runtime.jsx("span", {
												className: "ocgp-hint",
												children: t("login.expiresIn", { time: fmtDuration(loginState.expiresAt - nowMs, t) })
											}) : null
										]
									}),
									loginState && loginState.url ? react_jsx_runtime.jsx("div", {
										className: "ocgp-line",
										style: { wordBreak: "break-all" },
										children: react_jsx_runtime.jsx("a", {
											href: loginState.url,
											target: "_blank",
											rel: "noopener noreferrer",
											children: loginState.url
										})
									}) : null,
									popupBlocked ? react_jsx_runtime.jsx("div", {
										className: "ocgp-hint",
										children: t("login.popupBlocked")
									}) : null,
									react_jsx_runtime.jsx("div", { className: "ocgp-hint", children: t("login.waiting") }),
									react_jsx_runtime.jsx("div", {
										className: "ocgp-row",
										children: [
											loginState && loginState.url ? react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ocgp-btn",
												onClick: () => {
													try {
														const opened = window.open(loginState.url, "_blank", "noopener,noreferrer");
														if (opened !== null && opened !== undefined) setPopupBlocked(false);
													} catch {
														setPopupBlocked(true);
													}
												},
												children: t("login.open")
											}) : null,
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ocgp-btn",
												disabled: loginBusy !== "",
												onClick: cancelLogin,
												children: t("login.cancel")
											})
										]
									})
								]
							}) : null,
							loginPhase === "choose_workspace" ? react_jsx_runtime.jsx("div", {
								className: "ocgp-row",
								children: [
									react_jsx_runtime.jsx("div", { className: "ocgp-line", children: t("login.choose") }),
									react_jsx_runtime.jsx("div", {
										className: "ocgp-select-wrap",
										children: react_jsx_runtime.jsx("select", {
											className: "ocgp-field",
											value: workspaceChoice,
											"aria-label": t("login.choosePlaceholder"),
											disabled: loginBusy !== "",
											onChange: (event) => setWorkspaceChoice(event.target.value),
											children: (loginState && Array.isArray(loginState.workspaces) ? loginState.workspaces : []).map((workspace) =>
												react_jsx_runtime.jsx("option", { value: workspace.id, children: workspace.name && workspace.name !== workspace.id ? workspace.name + " (" + workspace.id + ")" : workspace.id }, workspace.id))
										})
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-btn ocgp-primary",
										disabled: loginBusy !== "" || !workspaceChoice,
										onClick: chooseWorkspace,
										children: loginBusy === "workspace" ? t("login.choosing") : t("login.chooseConfirm")
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-btn",
										disabled: loginBusy !== "",
										onClick: cancelLogin,
										children: t("login.cancel")
									})
								]
							}) : null,
							loginPhase === "error" ? react_jsx_runtime.jsx("div", {
								className: "ocgp-line ocgp-err",
								children: t("login.failed", { msg: String((loginState && loginState.error) || "unknown error") })
							}) : null,
							(loginPhase === "expired" || loginPhase === "denied") ? react_jsx_runtime.jsx("div", {
								className: "ocgp-line ocgp-err",
								children: t(loginPhase === "denied" ? "login.denied" : "login.expired", { msg: String((loginState && loginState.error) || loginPhase) })
							}) : null,
							loginLine !== null ? react_jsx_runtime.jsx("div", {
								className: loginLine.ok ? "ocgp-line ocgp-ok" : "ocgp-line ocgp-err",
								"aria-live": "polite",
								children: loginLine.text
							}) : null,
							loginPhase !== "pending" && loginPhase !== "choose_workspace" ? react_jsx_runtime.jsx("div", {
								className: "ocgp-row",
								children: [
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: signedIn ? "ocgp-btn" : "ocgp-btn ocgp-primary",
										disabled: loginBusy !== "",
										onClick: startLogin,
										children: loginBusy === "start" ? t("login.waiting") : signedIn ? t("login.restart") : t("login.start")
									}),
									signedIn ? react_jsx_runtime.jsx("span", {
										className: "ocgp-line ocgp-ok",
										children: workspaceName.length > 0 ? t("login.workspace", { name: workspaceName }) : t("login.approved")
									}) : null,
									signedIn ? react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-btn",
										disabled: loginBusy !== "",
										onClick: logoutAccount,
										children: loginBusy === "logout" ? t("login.loggingOut") : t("login.logout")
									}) : null
								]
							}) : null,
							!signedIn && legacyKeyConfigured ? react_jsx_runtime.jsx("div", {
								className: "ocgp-hint",
								children: t("login.legacyHint")
							}) : null,
							!signedIn && !legacyKeyConfigured ? react_jsx_runtime.jsx("div", {
								className: "ocgp-hint",
								children: t("login.signedOutHint")
							}) : null,
							signedIn && !gatewayOfficial ? react_jsx_runtime.jsx("div", {
								className: "ocgp-line ocgp-warn",
								children: t("login.customBase")
							}) : null
						]
					}),

					// ── connection ──
					react_jsx_runtime.jsx("div", {
						className: "ocgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ocgp-section-head",
								children: react_jsx_runtime.jsx("h3", {
									className: "ocgp-section-title",
									children: t("section.connection")
								})
							}),
							react_jsx_runtime.jsx("div", {
								className: "ocgp-row",
								children: react_jsx_runtime.jsx("label", {
									className: "ocgp-field-group",
									children: [
										react_jsx_runtime.jsx("span", { className: "ocgp-label", children: t("field.baseUrl") }),
										react_jsx_runtime.jsx("input", {
											className: "ocgp-field",
											type: "text",
											value: baseURL,
											placeholder: "https://opencode.ai/zen/go",
											"aria-label": t("field.baseUrl"),
											disabled: saving,
											onChange: (event) => setBaseURL(event.target.value)
										})
									]
								})
							}),
							!draftBaseOfficial && react_jsx_runtime.jsx("div", {
								className: "ocgp-row",
								children: react_jsx_runtime.jsx("label", {
									className: "ocgp-field-group",
									children: [
										react_jsx_runtime.jsx("span", { className: "ocgp-label", children: t("key.label") }),
										react_jsx_runtime.jsx("input", {
											className: "ocgp-field",
											type: "password",
											value: apiKey,
											autoComplete: "off",
											spellCheck: false,
											placeholder: legacyKeyConfigured ? t("key.placeholderSet") : t("key.placeholderNew"),
											"aria-label": t("key.label"),
											disabled: saving,
											onChange: (event) => setApiKey(event.target.value)
										})
									]
								})
							}),
							react_jsx_runtime.jsx("div", {
								className: "ocgp-row",
								children: [
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-btn ocgp-primary",
										onClick: saveConnection,
										disabled: saving || baseURL.trim().length === 0,
										children: saving ? t("btn.saving") : t("btn.save")
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-btn",
										onClick: testConnection,
										// an empty URL has nothing to test; the field is
										// seeded from the saved config, so empty means
										// the user cleared it
										disabled: testing || baseURL.trim().length === 0,
										children: testing ? t("btn.testing") : t("btn.test")
									})
								]
							}),
							react_jsx_runtime.jsx("div", {
								className: "ocgp-hint",
								children: t("conn.hint")
							}),
							connLine ? react_jsx_runtime.jsx("div", {
								className: connLine.ok ? "ocgp-line ocgp-ok" : "ocgp-line ocgp-err",
								"aria-live": "polite",
								children: connLine.text
							}) : null
						]
					}),

					// ── plan usage (sidebar widget) ──
					// A live switch, not a draft: flipping it hides/shows the sidebar
					// widget at once and saves in the background. `false` is a hard
					// off host-side — the quota endpoint is not called at all.
					react_jsx_runtime.jsx("div", {
						className: "ocgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ocgp-section-head",
								children: react_jsx_runtime.jsx("h3", {
									className: "ocgp-section-title",
									children: t("section.usage")
								})
							}),
							react_jsx_runtime.jsx("label", {
								className: "ocgp-check",
								children: [
									react_jsx_runtime.jsx("input", {
										type: "checkbox",
										checked: showUsage,
										disabled: settingUsage,
										"aria-label": t("usage.enable"),
										onChange: (event) => applyShowUsage(event.target.checked)
									}),
									t("usage.enable")
								]
							}),
							react_jsx_runtime.jsx("div", { className: "ocgp-hint", children: t("usage.hint") }),
							usageLine ? react_jsx_runtime.jsx("div", {
								className: usageLine.ok ? "ocgp-line ocgp-ok" : "ocgp-line ocgp-err",
								"aria-live": "polite",
								children: usageLine.text
							}) : null,
							react_jsx_runtime.jsx("div", {
								className: "ocgp-row",
								children: react_jsx_runtime.jsx("button", {
									type: "button",
									className: "ocgp-btn",
									disabled: usageBusy || saving || settingUsage || !showUsage,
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
					// Shown only when the scan found another route on the same
					// gateway: those models appear twice in the picker, and the
					// fix belongs next to the list it corrupts.
					conflicts.length > 0 || conflictLine !== null ? react_jsx_runtime.jsx("div", {
						className: "ocgp-section",
						children: [
							conflicts.length > 0 ? react_jsx_runtime.jsx("div", {
								className: "ocgp-line ocgp-warn",
								children: t("conflict.title")
							}) : null,
							...conflicts.map((entry) => {
								const key = entry.settingsNs + "/" + entry.settingsPath.join(".");
								return react_jsx_runtime.jsx("div", {
									className: "ocgp-row",
									children: [
										react_jsx_runtime.jsx("div", {
											className: "ocgp-label",
											children: [
												t("conflict.body", { provider: entry.provider, ns: entry.settingsNs }),
												entry.modelCount === null ? null : react_jsx_runtime.jsx("div", {
													className: "ocgp-cand-desc",
													children: t("conflict.models", { n: entry.modelCount })
												})
											]
										}),
										entry.removable ? react_jsx_runtime.jsx("button", {
											type: "button",
											className: "ocgp-btn",
											disabled: removing !== null,
											onClick: () => removeConflict(entry),
											children: removing === key ? t("conflict.removing") : t("conflict.remove", { provider: entry.provider })
										}) : null
									]
								}, key);
							}),
							conflictLine ? react_jsx_runtime.jsx("div", {
								className: conflictLine.ok ? "ocgp-line ocgp-ok" : "ocgp-line ocgp-err",
								"aria-live": "polite",
								children: conflictLine.text
							}) : null
						]
					}) : null,

					// ── models ──
					react_jsx_runtime.jsx("div", {
						className: "ocgp-section",
						children: [
							react_jsx_runtime.jsx("div", {
								className: "ocgp-section-head",
								children: react_jsx_runtime.jsx("h3", {
									className: "ocgp-section-title",
									children: t("section.models")
								})
							}),
							react_jsx_runtime.jsx("div", {
								className: "ocgp-label",
								children: info === null
									? t("models.loading")
									: fromCatalog ? t("models.all") : t("models.selected")
							}),
							via ? react_jsx_runtime.jsx("div", { className: "ocgp-line", children: t("models.via", { url: via }) }) : null,
							stale.length > 0 ? react_jsx_runtime.jsx("div", {
								className: "ocgp-line ocgp-warn",
								children: t("models.stale", { ids: stale.join(", ") })
							}) : null,
							// The catalog dropping a model is the earliest free
							// hint that it is on the way out; the button below is
							// what confirms it with a real request.
							undocumented.length > 0 ? react_jsx_runtime.jsx("div", {
								className: "ocgp-line ocgp-warn",
								children: t("models.undocumented", { ids: undocumented.join(", ") })
							}) : null,
							react_jsx_runtime.jsx("div", {
								className: "ocgp-row",
								children: [
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-btn",
										onClick: reload,
										disabled: fetching || applying || checking,
										children: fetching ? t("btn.fetching") : t("btn.refetch")
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-btn",
										onClick: checkAvailability,
										disabled: checking || applying || count === null || count === 0,
										children: checking ? t("btn.checking") : t("btn.check")
									}),
									candidates !== null ? react_jsx_runtime.jsx("input", {
										className: "ocgp-field",
										type: "search",
										value: query,
										placeholder: t("search.placeholder"),
										"aria-label": t("search.placeholder"),
										onChange: (event) => setQuery(event.target.value)
									}) : null
								]
							}),
							checkLine ? react_jsx_runtime.jsx("div", {
								className: checkLine.ok ? "ocgp-line ocgp-ok" : checkLine.warn ? "ocgp-line ocgp-warn" : "ocgp-line ocgp-err",
								"aria-live": "polite",
								role: checkLine.ok || checkLine.warn ? "status" : "alert",
								children: [
									checkLine.text,
									unavailable.length > 0 ? react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-link",
										style: { marginLeft: "8px" },
										disabled: applying,
										onClick: dropUnavailable,
										children: t("check.drop")
									}) : null
								]
							}) : null,

							// ── selection toolbar (only once candidates exist) ──
							candidates !== null ? react_jsx_runtime.jsx("div", {
								className: "ocgp-toolbar",
								children: [
									react_jsx_runtime.jsx("span", {
										className: "ocgp-count",
										children: visible.length === candidates.length
											? t("count", { picked: picked.size, total: candidates.length })
											: t("count.visible", { picked: picked.size, total: candidates.length, visible: visible.length })
									}),
									react_jsx_runtime.jsx("div", {
										className: "ocgp-seg",
										role: "group",
										"aria-label": t("filter.label"),
										children: [["all", "filter.all"], ["on", "filter.on"], ["off", "filter.off"]].map(([value, label]) =>
											react_jsx_runtime.jsx("button", {
												type: "button",
												key: value,
												className: "ocgp-seg-btn",
												"aria-pressed": scope === value,
												onClick: () => setScope(value),
												children: t(label)
											}, value))
									}),
									react_jsx_runtime.jsx("button", {
										type: "button",
										className: "ocgp-chip",
										"aria-pressed": multimodalOnly,
										onClick: () => setMultimodalOnly((value) => !value),
										children: t("filter.multimodal")
									}),
									react_jsx_runtime.jsx("div", {
										className: "ocgp-toolbar-actions",
										children: [
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ocgp-link",
												onClick: selectVisible,
												disabled: visible.length === 0 || allVisiblePicked,
												children: t(query.trim().length > 0 || scope !== "all" || multimodalOnly ? "sel.allVisible" : "sel.all")
											}),
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ocgp-link",
												onClick: invertVisible,
												disabled: visible.length === 0,
												children: t("sel.invert")
											}),
											react_jsx_runtime.jsx("button", {
												type: "button",
												className: "ocgp-link",
												onClick: deselectVisible,
												disabled: visiblePicked === 0,
												children: t(query.trim().length > 0 || scope !== "all" || multimodalOnly ? "sel.clearVisible" : "sel.clear")
											})
										]
									})
								]
							}) : null,

							modelLine ? react_jsx_runtime.jsx("div", {
								className: modelLine.ok ? "ocgp-line ocgp-ok" : "ocgp-line ocgp-err",
								"aria-live": "polite",
								children: modelLine.text
							}) : null,
							visible.length > 0
								? react_jsx_runtime.jsx("ul", {
									className: "ocgp-list",
									children: visible.map((c, index) => {
										const boxId = "ocgp-cand-" + index;
										const facts = candDesc(c, t);
										const showKey = showsGatewayId(c);
										return react_jsx_runtime.jsx("li", {
											children: react_jsx_runtime.jsx("label", {
												className: "ocgp-cand",
												htmlFor: boxId,
												// the row's stable identity, independent of
												// how its name happens to be rendered
												"data-model": c.id,
												children: [
													react_jsx_runtime.jsx("input", {
														id: boxId,
														type: "checkbox",
														checked: picked.has(c.id),
														onChange: () => toggle(c.id)
													}),
													react_jsx_runtime.jsx("div", {
														className: "ocgp-cand-body",
														children: [
															react_jsx_runtime.jsx("div", {
																className: "ocgp-cand-name",
																children: [
																	c.name || c.id,
																	c.undocumented === true ? react_jsx_runtime.jsx("span", {
																		className: "ocgp-tag",
																		children: t("row.undocumented")
																	}) : null
																]
															}),
															react_jsx_runtime.jsx("div", {
																className: "ocgp-cand-desc",
																children: [
																	showKey ? react_jsx_runtime.jsx("span", {
																		className: "ocgp-cand-key",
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
									className: "ocgp-line",
									children: t(candidates.length === 0 ? "list.empty" : "list.noMatch")
								})
								: null,

							// ── commit ──
							candidates !== null
								? react_jsx_runtime.jsx("div", {
									className: "ocgp-row",
									children: [
										react_jsx_runtime.jsx("button", {
											type: "button",
											className: "ocgp-btn ocgp-primary",
											onClick: apply,
											disabled: applying || !dirty || checking,
											children: applying
												? t("btn.applying")
												: picked.size === 0 ? t("btn.disableAll") : t("btn.enable", { n: picked.size })
										}),
										dirty ? react_jsx_runtime.jsx("button", {
											type: "button",
											className: "ocgp-link",
											onClick: resetToEnabled,
											disabled: applying,
											children: t("btn.discard")
										}) : null,
										dirty ? react_jsx_runtime.jsx("span", {
											className: "ocgp-line ocgp-warn",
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

		// ── sidebar plan-usage widget ─────────────────────────────────────────
		// Bound to the sidebar's `sidebar.footer.action` list slot: a compact
		// percentage badge when the rail is collapsed and one progress row per
		// quota window when it is wide. Data comes from the host's same-origin
		// proxy (`API.usage`), so the API key never reaches the browser; one poll
		// a minute, and nothing at all while the settings switch is off (the host
		// then answers `{ disabled: true }`).

		/** Compact countdown: "12h 5m", "3d 2h", "8m", or localized "<1m". */
		function fmtDuration(ms, t) {
			if (ms <= 60000) return typeof t === "function" ? t("usage.lessThanMin") : "<1m";
			const minutes = Math.ceil(ms / 60000);
			const days = Math.floor(minutes / 1440);
			const hours = Math.floor((minutes % 1440) / 60);
			const mins = minutes % 60;
			if (days > 0) return hours > 0 ? days + "d " + hours + "h" : days + "d";
			if (hours > 0) return mins > 0 ? hours + "h " + mins + "m" : hours + "h";
			return mins + "m";
		}

		/** Compact local calendar label: "12/07 01:27" (client time zone). */
		function fmtDate(ms) {
			const date = new Date(ms);
			const pad = (value) => String(value).padStart(2, "0");
			return (date.getMonth() + 1) + "/" + pad(date.getDate()) + " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
		}

		const USAGE_WINDOW_LABELS = { rolling: "usage.rolling", weekly: "usage.weekly", monthly: "usage.monthly" };

		function UsageWidget(props) {
			// The sidebar passes `{ wide, t }`, but the bundle's components are
			// also exercised without props — guard like ModelsCard does.
			const t = (props && props.t) || ((key) => key);
			const [data, setData] = react.useState(null);
			const [error, setError] = react.useState(null);
			const [loading, setLoading] = react.useState(false);
			const [stamp, setStamp] = react.useState(0);
			// Starts from the shared signal so a card toggle already in effect is
			// honoured before this component's first poll resolves.
			const [enabled, setEnabled] = react.useState(usageEnabledSignal);
			const disabledRetries = react.useRef(0);
			const seqRef = react.useRef(0);
			// True when the NEXT poll must bypass the host cache: a pressed
			// Refresh, or the re-read after the switch flipped on. The background
			// poll stays a plain GET so N tabs cost the gateway one call a minute.
			const forceNext = react.useRef(false);

			react.useEffect(() => {
				const listener = (value) => {
					setEnabled(value);
					// Re-enabled: fetch right away instead of waiting for the poll.
					if (value === true) {
						forceNext.current = true;
						setStamp((current) => current + 1);
					}
				};
				const refreshListener = () => {
					forceNext.current = true;
					setStamp((current) => current + 1);
				};
				usageEnabledListeners.add(listener);
				usageRefreshListeners.add(refreshListener);
				return () => {
					usageEnabledListeners.delete(listener);
					usageRefreshListeners.delete(refreshListener);
				};
			}, []);

			// Local "on" while the host still answers `disabled` (a brief race
			// right after the switch flips): retry shortly instead of waiting for
			// the minute-long poll. Bounded, so a truly disabled host settles.
			react.useEffect(() => {
				if (enabled !== true || data === null || data.disabled !== true) {
					disabledRetries.current = 0;
					return undefined;
				}
				if (disabledRetries.current >= 5) return undefined;
				disabledRetries.current += 1;
				const timer = window.setTimeout(() => setStamp((current) => current + 1), 1200);
				return () => window.clearTimeout(timer);
			}, [enabled, data]);

			react.useEffect(() => {
				if (enabled === false) return undefined;
				let alive = true;
				const isVisible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
				// Only the first read of this run honours a force request (a pressed
				// Refresh, or the retry after the switch flipped on); the minute-long
				// poll that follows is a plain GET, which the host answers from cache
				// — that cache is exactly what keeps N open tabs to one gateway call.
				let force = forceNext.current === true;
				forceNext.current = false;
				const load = async () => {
					if (!alive) return;
					const seq = ++seqRef.current;
					setLoading(true);
					try {
						const res = await fetch(API.usage, force ? { method: "POST", cache: "no-store" } : { cache: "no-store" });
						force = false;
						const json = await res.json().catch(() => null);
						if (!alive || seq !== seqRef.current) return;
						if (json !== null && json.disabled === true) {
							setData({ disabled: true });
							setError(null);
							if (usageEnabledSignal === null) setEnabled(false);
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
				load();
				const timer = window.setInterval(() => {
					if (isVisible()) load();
				}, 60000);
				const onVisible = () => {
					if (isVisible()) load();
				};
				if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
					document.addEventListener("visibilitychange", onVisible);
				}
				return () => {
					alive = false;
					window.clearInterval(timer);
					if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
						document.removeEventListener("visibilitychange", onVisible);
					}
				};
			}, [stamp, enabled]);

			const windows = data !== null && Array.isArray(data.windows) ? data.windows : [];
			const monthly = windows.filter((window) => window.id === "monthly")[0] || null;
			const monthlyPercent = monthly !== null && typeof monthly.percent === "number" ? monthly.percent : null;

			// Off (the live signal, or the host's persisted flag before the signal
			// is known): render an inert placeholder rather than null. A component
			// that renders null can be treated as absent by list slots, so the
			// subscription would be dropped and switching back on could never bring
			// the widget back.
			if (enabled === false) return react_jsx_runtime.jsx("span", { style: { display: "none" } });
			if (enabled !== true && data !== null && data.disabled === true) return react_jsx_runtime.jsx("span", { style: { display: "none" } });

			// Collapsed (or rendered without the sidebar's `wide` share): a
			// compact badge rather than rows that would have no room.
			if (props?.wide !== true) {
				const railTitle = error !== null
					? t("usage.error", { msg: error })
					: monthlyPercent === null ? t("usage.railFallback") : t("usage.railTitle", { pct: Math.round(monthlyPercent) });
				const railClass = error !== null || monthlyPercent === null
					? "ocgp-uw-rail"
					: monthlyPercent >= 90 ? "ocgp-uw-rail crit" : monthlyPercent >= 70 ? "ocgp-uw-rail warn" : "ocgp-uw-rail";
				return react_jsx_runtime.jsx("div", {
					className: railClass,
					title: railTitle,
					"aria-label": railTitle,
					children: error !== null || monthlyPercent === null ? t("usage.railFallback") : Math.round(monthlyPercent) + "%"
				});
			}

			const rows = windows.filter((window) => typeof window.percent === "number").map((window) => {
				const percent = Math.max(0, Math.min(100, window.percent));
				const pctRounded = Math.round(percent);
				const hasReset = typeof window.resetsAt === "string" && window.resetsAt.length > 0;
				const resetAt = hasReset ? new Date(window.resetsAt).getTime() : Number.NaN;
				const countdown = Number.isFinite(resetAt) ? fmtDuration(resetAt - Date.now(), t) : null;
				const labelKey = USAGE_WINDOW_LABELS[window.id];
				const label = labelKey !== undefined
					? t(labelKey)
					: (typeof window.label === "string" && window.label.length > 0 ? window.label : window.id);
				const statusKey = "usage.status." + window.status;
				const statusText = window.status !== null && window.status !== "ok"
					? (t(statusKey) !== statusKey ? t(statusKey) : String(window.status))
					: countdown === null ? "" : t("usage.resetsIn", { time: countdown });
				return react_jsx_runtime.jsx("div", {
					className: "ocgp-uw-row",
					children: [
						react_jsx_runtime.jsx("div", {
							className: "ocgp-uw-label",
							children: [
								react_jsx_runtime.jsx("span", { children: label }),
								react_jsx_runtime.jsx("b", { children: t("usage.pctUsed", { pct: pctRounded }) })
							]
						}),
						react_jsx_runtime.jsx("div", {
							className: "ocgp-uw-meta",
							children: [
								react_jsx_runtime.jsx("div", {
									className: "ocgp-uw-track",
									role: "progressbar",
									"aria-label": label,
									"aria-valuemin": 0,
									"aria-valuemax": 100,
									"aria-valuenow": pctRounded,
									children: react_jsx_runtime.jsx("div", {
										className: percent >= 90 ? "ocgp-uw-fill crit" : percent >= 70 ? "ocgp-uw-fill warn" : "ocgp-uw-fill",
										style: { width: percent.toFixed(1) + "%" }
									})
								}),
								react_jsx_runtime.jsx("span", {
									// the exact local reset instant stays one hover away; the
									// visible line is a timezone-independent countdown
									className: "ocgp-uw-when",
									title: Number.isFinite(resetAt) ? t("usage.resetsAt", { date: fmtDate(resetAt) }) : undefined,
									children: statusText
								})
							]
						})
					]
				}, window.id);
			});

			const children = [
				react_jsx_runtime.jsx("div", {
					className: "ocgp-uw-head",
					children: [
						react_jsx_runtime.jsx("b", { className: "ocgp-uw-title", children: t("usage.head") }),
						react_jsx_runtime.jsx("button", {
							type: "button",
							className: "ocgp-uw-refresh",
							title: t("usage.refresh"),
							"aria-label": t("usage.refresh"),
							"aria-busy": loading,
							disabled: loading,
							onClick: () => {
								// Refresh means "ask the gateway again", and the host
								// cache is the only thing between the button and a
								// minute of the same numbers — force past it.
								forceNext.current = true;
								setStamp((value) => value + 1);
							},
							children: t("usage.refresh")
						})
					]
				})
			];
			if (error !== null) {
				const errText = t("usage.error", { msg: error });
				children.push(react_jsx_runtime.jsx("div", {
					className: "ocgp-uw-err",
					title: errText,
					"aria-live": "polite",
					role: "alert",
					children: errText
				}));
			} else if (data === null) {
				children.push(react_jsx_runtime.jsx("div", {
					className: "ocgp-uw-note",
					children: t("usage.loading")
				}));
			}
			for (const row of rows) children.push(row);
			return react_jsx_runtime.jsx("div", { className: "ocgp-uw", children });
		}

		// ── cordis plugin entry ──
		// `locale` is injected so the card follows the harness language.
		//
		// DSH <= 0.1.6 renders plugin-owned configuration through
		// `settings.plugin.item`. DSH >= 0.1.7 moved bundle configuration to
		// `plugins.bundle.config`: the old slot remains harmlessly pending on a
		// current client, while the new slot is absent on an older client. Keep
		// both registrations so upgrading DSH never turns the model picker into
		// a read-only provider list again.
		const inject = ["slots", "locale"];

		function apply(ctx) {
			ctx.effect(() => {
				if (typeof document === "undefined" || document.head === undefined) return undefined;
				const tag = document.createElement("style");
				tag.dataset.plugin = "dsh-opencode-go-plus";
				tag.dataset.pluginCss = CSS_ID;
				tag.textContent = CSS_TEXT;
				document.head.appendChild(tag);
				return () => { if (typeof tag.remove === "function") tag.remove(); };
			}, "dsh-opencode-go-plus: client styles");
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-opencode-go-plus: dictionaries");
			const t = ctx.locale.bind(NS);
			const renderCard = (props) => {
				const translate = typeof props?.t === "function" ? props.t : t;
				return ModelsCard({ ...(props || {}), t: translate });
			};
			ctx.effect(() => {
				ctx.slots.inject("settings.plugin.item", () => ctx.slots.register({
					name: "settings.plugin.item",
					key: "dsh-opencode-go-plus"
				}, renderCard));
			}, "dsh-opencode-go-plus: legacy plugin card registration");
			ctx.effect(() => {
				ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
					name: "plugins.bundle.config",
					key: "dsh-opencode-go-plus",
					locale: NS
				}, renderCard));
			}, "dsh-opencode-go-plus: bundle configuration registration");
			// Plan-usage widget in the sidebar footer (shared with the card's
			// switch through the module-level signal above).
			ctx.effect(() => {
				ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
					name: "sidebar.footer.action",
					id: "dsh-opencode-go-plus",
					order: 0,
					label: "OpenCode GO Plus",
					locale: NS
				}, UsageWidget));
			}, "dsh-opencode-go-plus: sidebar usage widget");
		}

		exports.apply = apply;
		exports.inject = inject;
		// exposed so tests can resolve the same strings the card renders
		exports.dictionaries = { zh, en };
		return module.exports;
	}
});
