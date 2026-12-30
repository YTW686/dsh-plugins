// dsh-opendesign-plus — browser half.
//
// Hand-authored client bundle in the DSH module-loader factory format:
// `window.__ModuleLoader__.load({ id, factory })`. The factory receives the
// module-table `require`, so only shell-externalized modules may be imported
// (react / react/jsx-runtime are in the static table).
//
// One card in Settings → Plugins → Plugin configuration owns the integration:
//   - connection: gateway baseURL, the route-wide default wire protocol, and
//     OpenDesign account sign-in (with a live connectivity test);
//   - models: read the gateway list, pick which to enable, apply. Applying an
//     empty pick is legal and disables every model;
//   - usage: subscription rolling credit windows and reset cards read with the
//     signed-in account's control key.
window.__ModuleLoader__.load({
	id: "dsh-opendesign-plus",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		var react = require("react");
		var h = react.createElement;

		// ── locale dictionaries ──
		const NS = "dsh-opendesign-plus";
		const zh = {
			"title": "OpenDesign Plus",
			"title.count": "{n} 个模型已启用",
			"desc": "把 OpenDesign 网关接成独立 LLM 路由：实时读取模型目录、选择启用的模型、查看订阅额度与重置卡。",
			"loading": "读取中…",
			"section.connection": "连接",
			"section.models": "模型",
			"section.usage": "用量与额度",
			"field.baseUrl": "网关地址",
			"field.defaultApi": "默认接口协议",
			"api.chat": "Chat Completions",
			"api.responses": "Responses",
			"api.messages": "Anthropic Messages",
			"api.chatHint": "默认。流里带模型自己的完整思维链（reasoning_content）。",
			"api.responsesHint": "只有被改写的思考摘要，不是原始思维链。",
			"api.messagesHint": "Anthropic 兼容面，thinking_delta 是完整思维链；max_tokens 必填。",
			"key.configured": "已登录可用",
			"key.missing": "尚未登录",
			"btn.saving": "保存中…",
			"btn.save": "保存",
			"btn.test": "测试连接",
			"btn.fetching": "刷新中…",
			"btn.refreshModels": "刷新列表",
			"btn.applying": "应用中…",
			"btn.applyCount": "启用所选 ({n})",
			"btn.disableAll": "停用全部模型",
			"btn.discard": "放弃更改",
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
			"check.drop": "移除这些模型并保存",
			"btn.refreshUsage": "刷新用量",
			"btn.clear": "清空",
			"btn.clearVisible": "取消显示项",
			"btn.all": "全选",
			"btn.allVisible": "全选显示项",
			"btn.invert": "反选",
			"btn.copy": "复制",
			"btn.copied": "已复制",
			"dirty": "有未保存的更改",
			"conflict.title": "模型重复了",
			"conflict.body": "检测到 {provider}（{ns}）也在配置 OpenDesign，所以这些模型会出现两次。",
			"conflict.models": "（{n} 个模型）",
			"conflict.remove": "删掉 {provider}",
			"conflict.removing": "移除中…",
			"conflict.removed": "已移除路由 {provider}。",
			"conflict.failed": "移除失败：{msg}",
			"status.saved": "已保存。",
			"status.saveFailed": "保存失败：{msg}",
			"status.testing": "测试中…",
			"status.testOk": "连接正常：{n} 个对话模型 · {media} 个媒体模型 · {ms} ms",
			"status.testFailed": "连接失败：{msg}",
			"status.fetchFailed": "读取失败：{msg}",
			"status.applied": "已启用 {n} 个模型。",
			"status.applyNone": "已停用全部模型，模型选择器中将不再显示。",
			"status.applyFailed": "应用失败：{msg}",
			"models.loading": "正在读取模型配置…",
			"models.all": "尚未固定模型清单，当前提供全部可用模型。",
			"models.selected": "当前仅提供所选模型；取消全部勾选即可停用。",
			"models.none": "还没有可用模型：完成上方「OpenDesign 账号登录」后点「刷新列表」。",
			"models.noMatch": "没有匹配的模型。",
			"models.count": "已选 {picked} / {total}",
			"models.countVisible": "已选 {picked} / {total} · 显示 {visible}",
			"models.search": "搜索模型",
			"models.media": "媒体模型（不在对话选择器中）：{n}",
			"filter.label": "筛选模型",
			"filter.all": "全部",
			"filter.on": "已启用",
			"filter.off": "未启用",
			"filter.multimodal": "多模态",
			"cap.context": "{value} 上下文",
			"cap.output": "{value} 输出",
			"cap.image": "图文",
			"cap.reasoning": "推理",
			"cap.dateSnapshot": "日期快照",
			"cap.protocol.chat": "Chat",
			"cap.protocol.responses": "Responses",
			"cap.protocol.messages": "Messages",
			"cap.multiplier": "{x}× 额度倍率",
			"cap.tiers": "可用套餐：{tiers}",
			"usage.show": "在侧边栏显示用量与重置卡",
			"usage.hint": "开启后在左侧边栏底部显示额度与重置卡，并在下方展示详情。拨动即生效并自动保存；关闭后侧边栏组件隐藏，也不再发起后台请求。",
			"usage.saveFailed": "用量设置保存失败：{msg}",
			"usage.accountSignInFirst": "尚未登录：请在上方「OpenDesign 账号登录」里完成登录。",
			"login.title": "OpenDesign 账号登录",
			"region.label": "服务地区",
			"region.global": "国际站",
			"region.cn": "国内站",
			"region.hint": "当前地区：{region}。切换地区会取消进行中的登录，并加载该地区独立的账号池、模型与用量；另一地区已保存的登录会保留。",
			"region.switchFailed": "切换地区失败：{msg}",
			"login.desc": "用浏览器完成 OpenDesign 设备授权。批准后插件自动保存控制密钥与推理密钥，用于模型调用与套餐额度查询。",
			"login.start": "登录 OpenDesign 账号",
			"login.restart": "重新登录",
			"login.cancel": "取消登录",
			"login.logout": "退出登录",
			"login.loggingOut": "退出中…",
			"login.logoutConfirm": "确定退出当前 OpenDesign 账号吗？",
			"login.loggedOut": "已退出登录。",
			"login.pending": "请在浏览器打开授权页并批准：",
			"login.code": "设备代码",
			"login.expiresIn": "约 {time} 后过期",
			"login.popupBlocked": "浏览器未自动打开？可复制上方链接手动访问，或点击下方「打开授权页面」。",
			"login.waiting": "等待浏览器批准…",
			"login.open": "打开授权页面",
			"login.approved": "已登录 OpenDesign 账号{email}。",
			"login.configured": "已登录 OpenDesign 账号{email}。",
			"login.expired": "登录已过期：{msg}",
			"login.denied": "登录被拒绝：{msg}",
			"login.failed": "登录失败：{msg}",
			"login.email": "（{email}）",
			"usage.quotaFailed": "额度读取失败：{msg}",
			"usage.usedPct": "已用 {pct}%",
			"usage.left": "剩余 {remaining} / {limit} 积分",
			"usage.resetAt": "{date} 重置",
			"usage.plan": "套餐：{name}",
			"usage.planDays": "套餐：{name} · {days} 天后续费",
			"usage.asOf": "读取于 {date}",
			"sw.title": "OpenDesign",
			"sw.refresh": "刷新",
			"sw.loading": "读取中…",
			"sw.failed": "读取失败：{msg}",
			"sw.quotaFailed": "额度：{msg}",
			"sw.resets": "{time} 后重置",
			"sw.lessThanMin": "<1分钟",
			"sw.usedPct": "已用 {pct}%",
			"sw.rail": "OpenDesign 用量",
			"sw.resetLabel": "重置卡",
			"sw.resetCount": "{count} 张",
			"sw.resetExpiry": "最近一张 {date} 到期",
			"sw.resetNone": "没有可用的重置卡",
			"sw.resetUse": "使用",
			"sw.resetConfirm": "用 1 张重置卡清空当前用量窗口？还剩 {count} 张，最近一张 {date} 到期。不可撤销。",
			"sw.resetConfirmUse": "确认使用",
			"sw.resetCancel": "取消",
			"sw.resetWorking": "使用中…",
			"sw.resetUsed": "重置卡已使用{cleared}。",
			"sw.resetCleared": "：{names} 已清空",
			"sw.resetFailed": "重置卡使用失败：{msg}",
			"sw.resetCardsFailed": "重置卡读取失败：{msg}",
			"sw.resetConfirmAccount": "用 {account} 的 1 张重置卡清空该账号当前用量窗口？它还剩 {count} 张，最近一张 {date} 到期。不可撤销。",
			"accounts.title": "OpenDesign 账号池",
			"accounts.badge": "{n} 个可用账号",
			"accounts.empty": "还没有账号。点击「添加账号」登录第一个 OpenDesign 账号。",
			"accounts.add": "添加账号",
			"accounts.signedIn": "已登录",
			"accounts.notSignedIn": "未登录",
			"accounts.disabled": "已停用",
			"accounts.active": "当前使用",
			"accounts.enable": "启用",
			"accounts.disable": "停用",
			"accounts.moveUp": "上移",
			"accounts.moveDown": "下移",
			"accounts.reauth": "重新登录",
			"accounts.remove": "移除",
			"accounts.useThis": "设为当前",
			"accounts.removeConfirm": "确定移除 OpenDesign 账号 {account} 吗？这会清除该账号保存在本机的密钥，其他账号不受影响。",
			"accounts.removed": "已移除账号 {account}。",
			"accounts.actionFailed": "账号操作失败：{msg}",
			"accounts.routing": "选号方式",
			"accounts.modeAuto": "自动接力",
			"accounts.modeManual": "手动指定",
			"accounts.modeHintAuto": "会话优先粘在同一个账号；额度不足或账号失效时，在输出任何内容之前换下一个可用账号。",
			"accounts.modeHintManual": "新请求只使用当前选中的账号，不自动换号。",
			"accounts.exhausted": "额度已用尽"
		};
		const en = {
			"title": "OpenDesign Plus",
			"title.count": "{n} model(s) enabled",
			"desc": "Wire the OpenDesign gateway as a standalone LLM route: live model catalog, model selection, and subscription quota & reset cards.",
			"loading": "Loading…",
			"section.connection": "Connection",
			"section.models": "Models",
			"section.usage": "Usage and quota",
			"field.baseUrl": "Gateway base URL",
			"field.defaultApi": "Default wire protocol",
			"api.chat": "Chat Completions",
			"api.responses": "Responses",
			"api.messages": "Anthropic Messages",
			"api.chatHint": "Default. Streams the model's own complete chain of thought (reasoning_content).",
			"api.responsesHint": "Only a rewritten reasoning summary, not the original chain of thought.",
			"api.messagesHint": "Anthropic-compatible surface; thinking_delta is the whole chain of thought, max_tokens is required.",
			"key.configured": "Signed in",
			"key.missing": "Not signed in",
			"btn.saving": "Saving…",
			"btn.save": "Save",
			"btn.test": "Test connection",
			"btn.fetching": "Refreshing…",
			"btn.refreshModels": "Refresh list",
			"btn.applying": "Applying…",
			"btn.applyCount": "Enable selected ({n})",
			"btn.disableAll": "Disable all models",
			"btn.discard": "Discard changes",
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
			"btn.refreshUsage": "Refresh usage",
			"btn.clear": "Clear",
			"btn.clearVisible": "Clear shown",
			"btn.all": "Select all",
			"btn.allVisible": "Select shown",
			"btn.invert": "Invert",
			"btn.copy": "Copy",
			"btn.copied": "Copied",
			"dirty": "Unsaved changes",
			"conflict.title": "These models are listed twice",
			"conflict.body": "Also configured on {provider} ({ns}), so shared OpenDesign models appear twice in the picker.",
			"conflict.models": "({n} models)",
			"conflict.remove": "Delete {provider}",
			"conflict.removing": "Removing…",
			"conflict.removed": "Removed route {provider}.",
			"conflict.failed": "Removal failed: {msg}",
			"status.saved": "Saved.",
			"status.saveFailed": "Save failed: {msg}",
			"status.testing": "Testing…",
			"status.testOk": "Connected: {n} chat models · {media} media models · {ms} ms",
			"status.testFailed": "Connection failed: {msg}",
			"status.fetchFailed": "Fetch failed: {msg}",
			"status.applied": "Enabled {n} model(s).",
			"status.applyNone": "Every model is disabled; none will appear in the picker.",
			"status.applyFailed": "Apply failed: {msg}",
			"models.loading": "Loading model configuration…",
			"models.all": "No fixed list yet; every available model is served.",
			"models.selected": "Only the selected models are served; clear the selection to disable all.",
			"models.none": "No models yet — sign in to your OpenDesign account above, then press “Refresh list”.",
			"models.noMatch": "No matching models.",
			"models.count": "{picked} / {total} selected",
			"models.countVisible": "{picked} / {total} selected · {visible} shown",
			"models.search": "Search models",
			"models.media": "Media models (not chat-selectable): {n}",
			"filter.label": "Filter models",
			"filter.all": "All",
			"filter.on": "Enabled",
			"filter.off": "Disabled",
			"filter.multimodal": "Multimodal",
			"cap.context": "{value} context",
			"cap.output": "{value} output",
			"cap.image": "Image",
			"cap.reasoning": "Reasoning",
			"cap.dateSnapshot": "Date snapshot",
			"cap.protocol.chat": "Chat",
			"cap.protocol.responses": "Responses",
			"cap.protocol.messages": "Messages",
			"cap.multiplier": "{x}× credit multiplier",
			"cap.tiers": "Plans: {tiers}",
			"usage.show": "Show plan usage in the sidebar",
			"usage.hint": "Shows quota bars and reset cards in the sidebar footer and details below. Saves immediately; turning it off hides the widget and pauses background requests.",
			"usage.saveFailed": "Saving the usage setting failed: {msg}",
			"usage.accountSignInFirst": "Not signed in yet — complete the OpenDesign account sign-in above.",
			"login.title": "OpenDesign account sign-in",
			"region.label": "Region",
			"region.global": "International",
			"region.cn": "China",
			"region.hint": "Current region: {region}. Switching cancels any pending sign-in and loads that region's own account pool, models, and usage; saved sign-in for the other region is kept.",
			"region.switchFailed": "Could not switch region: {msg}",
			"login.desc": "Complete OpenDesign device authorization in your browser. Once approved, the plugin stores the control and runtime keys for model calls and quota checks.",
			"login.start": "Sign in to OpenDesign",
			"login.restart": "Sign in again",
			"login.cancel": "Cancel sign-in",
			"login.logout": "Sign out",
			"login.loggingOut": "Signing out…",
			"login.logoutConfirm": "Sign out of your OpenDesign account?",
			"login.loggedOut": "Signed out.",
			"login.pending": "Open the authorization page in your browser and approve it:",
			"login.code": "Device code",
			"login.expiresIn": "expires in {time}",
			"login.popupBlocked": "Browser did not open? Copy the link above or click Open authorization page.",
			"login.waiting": "Waiting for approval in the browser…",
			"login.open": "Open authorization page",
			"login.approved": "Signed in to OpenDesign{email}.",
			"login.configured": "Signed in to OpenDesign{email}.",
			"login.expired": "Sign-in expired: {msg}",
			"login.denied": "Sign-in denied: {msg}",
			"login.failed": "Sign-in failed: {msg}",
			"login.email": " ({email})",
			"usage.quotaFailed": "Quota read failed: {msg}",
			"usage.usedPct": "{pct}% used",
			"usage.left": "{remaining} / {limit} credits left",
			"usage.resetAt": "resets {date}",
			"usage.plan": "Plan: {name}",
			"usage.planDays": "Plan: {name} · renews in {days} days",
			"usage.asOf": "read at {date}",
			"sw.title": "OpenDesign",
			"sw.refresh": "Refresh",
			"sw.loading": "Loading…",
			"sw.failed": "Read failed: {msg}",
			"sw.quotaFailed": "Quota: {msg}",
			"sw.resets": "resets in {time}",
			"sw.lessThanMin": "<1m",
			"sw.usedPct": "{pct}% used",
			"sw.rail": "OpenDesign usage",
			"sw.resetLabel": "Reset cards",
			"sw.resetCount": "{count}",
			"sw.resetExpiry": "nearest expires {date}",
			"sw.resetNone": "No reset cards available",
			"sw.resetUse": "Use",
			"sw.resetConfirm": "Use 1 reset card to clear the current usage windows? {count} card(s) remain, the nearest expires {date}. This cannot be undone.",
			"sw.resetConfirmUse": "Use it",
			"sw.resetCancel": "Cancel",
			"sw.resetWorking": "Using…",
			"sw.resetUsed": "Reset card used{cleared}.",
			"sw.resetCleared": ": {names} cleared",
			"sw.resetFailed": "Reset card failed: {msg}",
			"sw.resetCardsFailed": "Reset cards read failed: {msg}",
			"sw.resetConfirmAccount": "Use 1 reset card from {account} to clear that account's current usage windows? It has {count} card(s) left, the nearest expires {date}. This cannot be undone.",
			"accounts.title": "OpenDesign account pool",
			"accounts.badge": "{n} usable account(s)",
			"accounts.empty": "No accounts yet. Click Add account to sign in your first OpenDesign account.",
			"accounts.add": "Add account",
			"accounts.signedIn": "Signed in",
			"accounts.notSignedIn": "Not signed in",
			"accounts.disabled": "Disabled",
			"accounts.active": "Active",
			"accounts.enable": "Enable",
			"accounts.disable": "Disable",
			"accounts.moveUp": "Move up",
			"accounts.moveDown": "Move down",
			"accounts.reauth": "Sign in again",
			"accounts.remove": "Remove",
			"accounts.useThis": "Use this",
			"accounts.removeConfirm": "Remove OpenDesign account {account}? This clears the keys stored on this computer for that account only.",
			"accounts.removed": "Removed account {account}.",
			"accounts.actionFailed": "Account action failed: {msg}",
			"accounts.routing": "Account routing",
			"accounts.modeAuto": "Automatic pool",
			"accounts.modeManual": "Manual account",
			"accounts.modeHintAuto": "Sessions stick to one account; when it runs out of quota or fails, the next available account takes over only before any output has been streamed.",
			"accounts.modeHintManual": "New requests use only the selected account. No automatic failover.",
			"accounts.exhausted": "Quota exhausted"
		};

		const API = {
			info: "/dsh-opendesign-plus/models-info",
			apply: "/dsh-opendesign-plus/models-apply",
			config: "/dsh-opendesign-plus/config",
			test: "/dsh-opendesign-plus/test",
			check: "/dsh-opendesign-plus/models-check",
			usage: "/dsh-opendesign-plus/usage",
			removeRoute: "/dsh-opendesign-plus/remove-route",
			loginStart: "/dsh-opendesign-plus/login/start",
			loginStatus: "/dsh-opendesign-plus/login/status",
			loginCancel: "/dsh-opendesign-plus/login/cancel",
			logout: "/dsh-opendesign-plus/logout",
			accountUpdate: "/dsh-opendesign-plus/accounts/update",
			accountMove: "/dsh-opendesign-plus/accounts/move",
			resetCards: "/dsh-opendesign-plus/reset-cards",
			resetUse: "/dsh-opendesign-plus/reset-cards/use"
		};

		// ── shared live signals between card and sidebar widget ──
		/** @type {boolean|null} */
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

		// ── styles (injected once so collapsed sidebar rail also gets styles) ──
		const CSS_ID = "dsh-opendesign-plus/card.css";
		const CSS_TEXT = [
				// @dsh-card-css-start — generated from packages/plugin-kit/lib/client-theme.js by `pnpm sync:ui`; do not edit by hand
				".odp-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;list-style:none;background:var(--dsw-alias-bg-layer-3);padding:14px 16px;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;box-sizing:border-box;min-width:0}",
				".odp-head{display:flex;flex-direction:column;gap:4px;min-width:0}",
				".odp-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}",
				".odp-title{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:1.4;overflow-wrap:anywhere}",
				".odp-desc{margin:0;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.5}",
				".odp-badge{display:inline-flex;align-items:center;box-sizing:border-box;min-height:18px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:500;line-height:16px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);white-space:nowrap}",
				".odp-section{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l2);min-width:0}",
				".odp-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}",
				".odp-section-title{margin:0;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0;color:var(--dsw-alias-label-primary)}",
				".odp-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}",
				".odp-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}",
				".odp-line{margin:0;padding:2px 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}",
				".odp-ok{color:var(--dsw-alias-state-success-primary)}",
				".odp-err{color:var(--dsw-alias-state-error-primary)}",
				".odp-warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".odp-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;row-gap:8px;min-width:0}",
				".odp-row-top{align-items:flex-start}",
				".odp-col{display:flex;flex-direction:column;gap:8px;min-width:0}",
				".odp-field-group{flex:1 1 220px;min-width:min(180px,100%);max-width:100%;display:flex;flex-direction:column;gap:4px;box-sizing:border-box}",
				".odp-field-group.odp-field-grow{flex:2 1 320px}",
				".odp-field-group.odp-field-compact{flex:1 1 200px;max-width:320px}",
				".odp-field{flex:1 1 180px;min-width:min(180px,100%);max-width:100%;box-sizing:border-box;height:32px;padding:0 10px;font:inherit;font-size:13px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}",
				".odp-field-group>.odp-field{flex:0 0 auto;width:100%;min-width:0}",
				".odp-select-wrap{position:relative;display:flex;align-items:center;flex:1 1 180px;min-width:min(180px,100%);max-width:100%}",
				".odp-field-group>.odp-select-wrap{flex:0 0 auto;width:100%}",
				".odp-select-wrap>.odp-field{appearance:none;-webkit-appearance:none;width:100%;min-width:0;padding-right:32px;padding-top:0;padding-bottom:0;line-height:30px;cursor:pointer}",
				".odp-select-wrap>.odp-field:disabled{cursor:default}",
				".odp-select-wrap::after{content:\"\";position:absolute;right:12px;top:50%;width:6px;height:6px;border-right:1.5px solid var(--dsw-alias-label-secondary);border-bottom:1.5px solid var(--dsw-alias-label-secondary);transform:translateY(-65%) rotate(45deg);pointer-events:none}",
				".odp-field:disabled{opacity:.5}",
				".odp-field:focus-visible,.odp-btn:focus-visible,.odp-link:focus-visible,.odp-chip:focus-visible,.odp-seg-btn:focus-visible,.odp-check input:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}",
				".odp-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:32px;font:inherit;cursor:pointer;border-radius:16px;padding:0 14px;font-size:13px;line-height:20px;text-align:center;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);background:none;text-decoration:none}",
				".odp-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
				".odp-btn:disabled{opacity:.5;cursor:default}",
				".odp-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}",
				".odp-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}",
				".odp-link{cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-decoration:none}",
				".odp-link:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".odp-link:disabled{opacity:.4;cursor:default}",
				".odp-check{display:inline-flex;align-items:center;gap:6px;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:default}",
				".odp-check:has(input:not(:disabled)){cursor:pointer}",
				".odp-check input{flex:none;margin:0}",
				".odp-options{display:flex;flex-direction:column;gap:8px}",
				".odp-option{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 10px;cursor:default;background:var(--dsw-alias-bg-layer-2);box-sizing:border-box}",
				".odp-option:has(input:not(:disabled)){cursor:pointer}",
				".odp-option:hover:has(input:not(:disabled)){background:var(--dsw-alias-interactive-bg-hover)}",
				".odp-option[data-selected=\"true\"]{border-color:var(--dsw-alias-button-primary-fill)}",
				".odp-option input{margin-top:3px;flex:none}",
				".odp-option-body{display:flex;flex-direction:column;gap:2px;min-width:0}",
				".odp-option-title{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);font-weight:500;display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
				".odp-option-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}",
				".odp-pending{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}",
				".odp-code-box{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
				".odp-code{font-family:var(--ds-font-family-code);font-size:14px;font-weight:600;letter-spacing:.08em;user-select:all;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}",
				".odp-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}",
				".odp-toolbar-actions{display:inline-flex;align-items:center;gap:10px;margin-left:auto}",
				".odp-count{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}",
				".odp-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;overflow:hidden}",
				".odp-seg-btn{box-sizing:border-box;height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:none;border-radius:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}",
				".odp-seg-btn+.odp-seg-btn{border-left:1px solid var(--dsw-alias-border-l2)}",
				".odp-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".odp-seg-btn[aria-pressed=\"true\"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
				".odp-seg-btn[aria-pressed=\"true\"]:hover{background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}",
				".odp-seg-btn:focus-visible{outline-offset:-2px}",
				".odp-chip{box-sizing:border-box;min-height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}",
				".odp-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
				".odp-chip:disabled{opacity:.5;cursor:default}",
				".odp-chip[aria-pressed=\"true\"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}",
				".odp-chip[aria-pressed=\"true\"]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}",
				".odp-list{display:flex;flex-direction:column;gap:1px;margin:0;padding:4px;list-style:none;max-height:min(340px,42vh);overflow-y:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;box-sizing:border-box}",
				".odp-cand{border-radius:6px;display:flex;align-items:flex-start;gap:8px;padding:5px 8px;cursor:pointer;min-width:0}",
				".odp-cand:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".odp-cand input{flex:none;margin-top:2px}",
				".odp-cand-body{flex:1;min-width:0}",
				".odp-cand-name{font-size:13px;line-height:17px;color:var(--dsw-alias-label-primary);font-weight:500;overflow-wrap:anywhere}",
				".odp-cand-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}",
				".odp-cand-key{font-family:var(--ds-font-family-code)}",
				".odp-tag{display:inline-block;margin-left:6px;padding:0 5px;border-radius:4px;font-size:10px;line-height:15px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary);vertical-align:middle}",
				".odp-usage{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}",
				".odp-window{display:flex;flex-direction:column;gap:3px;margin:2px 0}",
				".odp-window-head{display:flex;justify-content:space-between;gap:8px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}",
				".odp-bar{height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden;min-width:120px}",
				".odp-bar>span{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary)}",
				// @dsh-card-css-end
				// ── sidebar usage widget styles ──
				// @dsh-sidebar-css-start — generated from packages/plugin-kit/lib/client-theme.js by `pnpm sync:ui`; do not edit by hand
				".odsw-widget{box-sizing:border-box;width:100%;min-width:0;padding:6px 6px 4px;display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-size:11px;line-height:15px;font-variant-numeric:tabular-nums}",
				".odsw-widget:hover{background:var(--dsw-alias-interactive-bg-hover)}",
				".odsw-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;font-size:12px;font-weight:600;line-height:18px}",
				".odsw-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-weight:600}",
				".odsw-refresh{flex:none;cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}",
				".odsw-refresh:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".odsw-refresh:disabled{opacity:.45;cursor:default}",
				".odsw-row{display:flex;flex-direction:column;gap:3px;min-width:0}",
				".odsw-row-label{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}",
				".odsw-row-label>:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:400}",
				".odsw-row-label b{flex:none;font-weight:500;color:var(--dsw-alias-label-primary)}",
				".odsw-barline{display:flex;align-items:center;gap:6px;min-width:0}",
				".odsw-track{flex:1 1 auto;min-width:0;box-sizing:border-box;height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden}",
				".odsw-fill{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary);transition:width .4s ease}",
				".odsw-fill.warn{background:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".odsw-fill.crit{background:var(--dsw-alias-state-error-primary)}",
				".odsw-when{flex:none;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}",
				".odsw-err{color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
				".odsw-note{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
				".odsw-rail{box-sizing:border-box;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:8px;font-size:10px;font-weight:700;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);font-variant-numeric:tabular-nums;cursor:default}",
				".odsw-rail.warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}",
				".odsw-rail.crit{color:var(--dsw-alias-state-error-primary)}",
				".odsw-refresh:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}",
				".odsw-ok{color:var(--dsw-alias-state-success-primary);font-size:10px;line-height:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
				".odsw-resets{display:flex;flex-direction:column;gap:4px;margin-top:2px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l2);min-width:0}",
				".odsw-resets-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px;line-height:15px;min-width:0}",
				".odsw-resets-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}",
				".odsw-resets-count{flex:none;font-weight:500;color:var(--dsw-alias-label-primary)}",
				".odsw-resets-meta{display:flex;align-items:center;gap:6px;min-width:0}",
				".odsw-resets-expiry{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}",
				".odsw-resets-use{flex:none;cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}",
				".odsw-resets-use:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".odsw-resets-use:disabled{opacity:.45;cursor:default}",
				".odsw-resets-confirm-btn{flex:none;box-sizing:border-box;height:24px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:none;padding:0 10px;color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:20px}",
				".odsw-resets-confirm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
				".odsw-resets-confirm-btn:disabled{opacity:.45;cursor:default}",
				".odsw-resets-cancel{cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}",
				".odsw-resets-cancel:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
				".odsw-resets-confirm{display:flex;flex-direction:column;gap:4px;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}",
				".odsw-resets-buttons{display:flex;align-items:center;gap:8px}",
				".odsw-resets-use:focus-visible,.odsw-resets-confirm-btn:focus-visible,.odsw-resets-cancel:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}",
				// @dsh-sidebar-css-end
		].join("\n");

		/** JSON request helper that never throws on a non-2xx or unparsable body. */
		function requestJson(url, init) {
			return fetch(url, { cache: "no-store", ...init })
				.then((res) => res.json().catch(() => null).then((json) => ({ res, json })))
				.catch((error) => ({ res: { ok: false, status: 0 }, json: { ok: false, error: String((error && error.message) || error) } }));
		}

		function errorTextOf(res, json) {
			if (json && typeof json.error === "string" && json.error.length > 0) return json.error;
			if (res && typeof res.status === "number" && res.status > 0) return "HTTP " + res.status;
			return "unknown error";
		}

		function fmtNumber(value) {
			if (typeof value !== "number" || !Number.isFinite(value)) return "0";
			return value.toLocaleString();
		}

		function fmtDate(ms) {
			if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "";
			try {
				return new Date(ms).toLocaleString();
			} catch {
				return String(ms);
			}
		}

		/** Compact token counts shared with the other plus cards: 1048576 → "1M", 131072 → "128K". */
		function fmtCap(n) {
			if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
			if (n >= 1048576 && n % 1048576 === 0) return (n / 1048576) + "M";
			if (n >= 1000000) return (Math.round((n / 1000000) * 100) / 100) + "M";
			if (n % 1000 === 0) return (n / 1000) + "K";
			if (n % 1024 === 0) return (n / 1024) + "K";
			if (n >= 1000) return Math.round(n / 1000) + "K";
			return String(n);
		}

		function interpolate(template, values) {
			return String(template).replace(/\{(\w+)\}/g, (_, key) => values[key] === undefined ? "" : String(values[key]));
		}

		function protocolTag(t, api) {
			if (api === "anthropic-messages") return t("cap.protocol.messages");
			if (api === "openai-responses") return t("cap.protocol.responses");
			if (api === "openai-completions") return t("cap.protocol.chat");
			return "";
		}

		function showsGatewayId(row) {
			if (row === null || typeof row !== "object" || typeof row.name !== "string" || row.name.length === 0) return false;
			const strip = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
			return strip(row.name) !== strip(row.id);
		}

		// Some upstream models are offered under both a floating id and one or
		// more dated snapshot ids (for example `deepseek-v4.1-flash` and
		// `deepseek-v4.1-flash-1214`). Keep every version selectable, label
		// dated snapshots neutrally, and show full ids whenever a family or
		// display name appears more than once.
		const DATED_SNAPSHOT_SUFFIX = /[-_](?:(?:20)?\d{2})?(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;
		function datedSnapshotBase(id) {
			if (typeof id !== "string") return null;
			const trimmed = id.trim();
			return DATED_SNAPSHOT_SUFFIX.test(trimmed) ? trimmed.replace(DATED_SNAPSHOT_SUFFIX, "") : null;
		}
		function isDatedSnapshot(row) {
			return row !== null && typeof row === "object" && datedSnapshotBase(row.id) !== null;
		}
		function snapshotFamilyKey(row) {
			if (row === null || typeof row !== "object" || typeof row.id !== "string" || row.id.length === 0) return "";
			const base = datedSnapshotBase(row.id) ?? row.id.trim();
			return base.toLowerCase().replace(/[^a-z0-9]/g, "");
		}

		function protocolHint(t, api) {
			if (api === "anthropic-messages") return t("api.messagesHint");
			if (api === "openai-responses") return t("api.responsesHint");
			return t("api.chatHint");
		}

		/** Compact countdown: "12h 5m", "3d 2h", "8m", or localized "<1m". */
		function fmtDuration(ms, t) {
			if (ms <= 60000) return typeof t === "function" ? t("sw.lessThanMin") : "<1m";
			const minutes = Math.ceil(ms / 60000);
			const days = Math.floor(minutes / 1440);
			const hours = Math.floor((minutes % 1440) / 60);
			const mins = minutes % 60;
			if (days > 0) return hours > 0 ? days + "d " + hours + "h" : days + "d";
			if (hours > 0) return mins > 0 ? hours + "h " + mins + "m" : hours + "h";
			return mins + "m";
		}

		/** Used percentage for quota bars: accepts host `usedPercent` or derives it from legacy remaining `percent`. */
		function usedPercentOf(window) {
			if (window === null || typeof window !== "object") return 0;
			const direct = Number(window.usedPercent);
			const value = Number.isFinite(direct) && window.usedPercent !== undefined && window.usedPercent !== null
				? direct
				: Number.isFinite(Number(window.percent)) && window.percent !== undefined && window.percent !== null
					? 100 - Number(window.percent)
					: 0;
			return Math.max(0, Math.min(100, value));
		}

		function Card(props) {
			const t = (props && props.t) || ((key) => key);
			const [config, setConfig] = react.useState(null);
			const [info, setInfo] = react.useState(null);
			const [usage, setUsage] = react.useState(null);
			const [baseURL, setBaseURL] = react.useState("");
			const [defaultApi, setDefaultApi] = react.useState("openai-completions");
			const [showUsage, setShowUsage] = react.useState(true);
			const [picked, setPicked] = react.useState(null);
			const [baseline, setBaseline] = react.useState(new Set());
			const [query, setQuery] = react.useState("");
			const [scope, setScope] = react.useState("all");
			const [multimodalOnly, setMultimodalOnly] = react.useState(false);
			const [busy, setBusy] = react.useState("");
			const [error, setError] = react.useState(null);
			const [note, setNote] = react.useState(null);
			const [usageLine, setUsageLine] = react.useState(null);
			const [loginState, setLoginState] = react.useState(null);
			const [loginLine, setLoginLine] = react.useState(null);
			const [popupBlocked, setPopupBlocked] = react.useState(false);
			const [copiedCode, setCopiedCode] = react.useState(false);
			const [nowMs, setNowMs] = react.useState(() => Date.now());
			const copyTimerRef = react.useRef(null);
			const [checking, setChecking] = react.useState(false);
			const [checkLine, setCheckLine] = react.useState(null);
			const [unavailable, setUnavailable] = react.useState([]);
			const [conflicts, setConflicts] = react.useState([]);
			const [removing, setRemoving] = react.useState(null);
			const [conflictLine, setConflictLine] = react.useState(null);
			const [settingUsage, setSettingUsage] = react.useState(false);
			const [usageBusy, setUsageBusy] = react.useState(false);
			const loadSeqRef = react.useRef(0);
			const usageSeqRef = react.useRef(0);
			const checkSeqRef = react.useRef(0);
			const loginStateRef = react.useRef(null);
			const [, setUsageClock] = react.useState(0);
			const [region, setRegion] = react.useState("global");
			const [settingRegion, setSettingRegion] = react.useState(false);
			loginStateRef.current = loginState;

			react.useEffect(() => () => {
				if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
			}, []);

			const applyConfig = (value) => {
				if (value === null || typeof value !== "object") return;
				setConfig(value);
				setRegion(value.region === "cn" ? "cn" : "global");
				setBaseURL(value.baseURL ?? "");
				setDefaultApi(value.defaultApi ?? "openai-completions");
				const nextShowUsage = value.showUsage !== false;
				setShowUsage(nextShowUsage);
				announceUsageEnabled(nextShowUsage);
			};

			const applyInfo = (value, resetPicks) => {
				if (value === null || typeof value !== "object") return;
				setInfo(value);
				setConflicts(Array.isArray(value.conflicts) ? value.conflicts : []);
				const servedIds = Array.isArray(value.served) ? value.served.map((row) => row.id) : [];
				const nextBase = new Set(servedIds);
				setBaseline(nextBase);
				if (resetPicks || picked === null) {
					setPicked(new Set(servedIds));
				}
			};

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
						setConflictLine({ ok: false, text: interpolate(t("conflict.failed"), { msg: errorTextOf(res, json) }) });
						return;
					}
					setConflicts(Array.isArray(json.remaining) ? json.remaining : []);
					setConflictLine({ ok: true, text: interpolate(t("conflict.removed"), { provider: entry.provider }) });
				} catch (error) {
					setConflictLine({ ok: false, text: interpolate(t("conflict.failed"), { msg: String((error && error.message) || error) }) });
				} finally {
					setRemoving(null);
				}
			};

			const fail = (message) => setError(message === undefined || message === null ? "unknown error" : String(message));

			const loadAll = react.useCallback(async (options) => {
				const opts = options || {};
				const seq = ++loadSeqRef.current;
				setBusy(opts.busy || "load");
				setError(null);
				const current = () => seq === loadSeqRef.current;
				const infoPath = opts.forceInfo === true ? API.info + "?force=1" : API.info;
				// Each response is applied as soon as it arrives, under the same
				// ownership guard. In particular the fast account/config reads must
				// not wait behind a slow /models-info call before the badge and usage
				// section switch to the signed-in state.
				const configTask = requestJson(API.config).then((configResult) => {
					if (!current()) return;
					if (configResult.json && configResult.json.ok === false) fail(configResult.json.error);
					else applyConfig(configResult.json);
				});
				const loginTask = requestJson(API.loginStatus).then((loginResult) => {
					if (!current()) return;
					if (loginResult.json && loginResult.json.ok === true) setLoginState(loginResult.json);
				});
				const usageTask = opts.withUsage === false
					? Promise.resolve()
					: requestJson(API.usage).then((usageResult) => {
						if (!current() || usageResult.json === null || usageResult.json === undefined) return;
						setUsage(usageResult.json);
					});
				const infoTask = requestJson(infoPath).then((infoResult) => {
					if (!current()) return;
					if (infoResult.json && infoResult.json.ok === false) fail(infoResult.json.error);
					else applyInfo(infoResult.json, opts.resetPicks === true);
				});
				await Promise.allSettled([configTask, loginTask, usageTask, infoTask]);
				// A newer load (for example the post-approval refresh) owns the
				// state now. A slow initial response must never overwrite fresh data.
				if (!current()) return;
				setBusy("");
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, []);

			react.useEffect(() => {
				void loadAll({ resetPicks: true });
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, []);

			const save = async () => {
				setBusy("save");
				setError(null);
				setNote(null);
				const body = {
					baseURL: baseURL.trim(),
					defaultApi,
					showUsage
				};
				const { res, json } = await requestJson(API.config, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body)
				});
				setBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					const msg = errorTextOf(res, json);
					fail(msg);
					setNote({ kind: "err", text: interpolate(t("status.saveFailed"), { msg }) });
					return;
				}
				setNote({ kind: "ok", text: t("status.saved") });
				await loadAll({ resetPicks: false });
			};

			const applyRegion = async (value) => {
				const nextRegion = value === "cn" ? "cn" : "global";
				if (settingRegion || nextRegion === region || busy !== "" || config === null) return;
				setSettingRegion(true);
				setLoginLine(null);
				setNote(null);
				setError(null);
				try {
					const { res, json } = await requestJson(API.config, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ region: nextRegion })
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setNote({ kind: "err", text: interpolate(t("region.switchFailed"), { msg: errorTextOf(res, json) }) });
						return;
					}
					applyConfig(json);
					await loadAll({ resetPicks: true, forceInfo: true });
					announceUsageRefresh();
				} catch (error) {
					setNote({ kind: "err", text: interpolate(t("region.switchFailed"), { msg: String((error && error.message) || error) }) });
				} finally {
					setSettingRegion(false);
				}
			};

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
						setUsageLine({ kind: "err", text: interpolate(t("usage.saveFailed"), { msg: errorTextOf(res, json) }) });
						return;
					}
					if (value === true) {
						announceUsageEnabled(true);
						// The host now hard-disables usage while the switch is off, so
						// turning it back on needs a fresh read for the inline panel.
						setUsage(null);
						void refreshUsage();
					} else {
						usageSeqRef.current += 1;
						setUsageBusy(false);
						setUsage({ disabled: true });
					}
				} catch (error) {
					setShowUsage(!value);
					announceUsageEnabled(!value);
					setUsageLine({ kind: "err", text: interpolate(t("usage.saveFailed"), { msg: String((error && error.message) || error) }) });
				} finally {
					setSettingUsage(false);
				}
			};

			// ── OpenDesign account sign-in (device authorization) ──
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
					// selectable <code> stays usable
				}
			};

			const startLogin = async (accountId) => {
				loadSeqRef.current += 1;
				setBusy("login");
				setError(null);
				setNote(null);
				setLoginLine(null);
				setCopiedCode(false);
				const { res, json } = await requestJson(API.loginStart, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(typeof accountId === "string" && accountId.length > 0 ? { accountId } : {})
				});
				setBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setPopupBlocked(false);
					setLoginLine({ kind: "err", text: interpolate(t("login.failed"), { msg: errorTextOf(res, json) }) });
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
				setBusy("login");
				setLoginLine(null);
				setPopupBlocked(false);
				const { res, json } = await requestJson(API.loginCancel, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				});
				setBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setLoginLine({ kind: "err", text: interpolate(t("login.failed"), { msg: errorTextOf(res, json) }) });
					return;
				}
				setLoginState(json);
			};

			const logoutAccount = async () => {
				if (typeof window !== "undefined" && typeof window.confirm === "function" && !window.confirm(t("login.logoutConfirm"))) {
					return;
				}
				loadSeqRef.current += 1;
				setBusy("logout");
				setLoginLine(null);
				setError(null);
				const { res, json } = await requestJson(API.logout, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				});
				setBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setLoginLine({ kind: "err", text: interpolate(t("login.failed"), { msg: errorTextOf(res, json) }) });
					return;
				}
				setLoginState(json);
				setLoginLine({ kind: "ok", text: t("login.loggedOut") });
				await loadAll({ resetPicks: false, withUsage: false });
				usageSeqRef.current += 1;
				setUsageBusy(false);
				setUsage(null);
				announceUsageRefresh();
			};

			const loginPhase = loginState !== null ? loginState.state : "idle";
			const loginCode = loginState !== null ? loginState.userCode : "";
			react.useEffect(() => {
				if (loginPhase !== "pending") return undefined;
				let alive = true;
				let inFlight = false;
				let timer = null;
				const schedule = (delay) => {
					if (!alive) return;
					if (timer !== null) clearTimeout(timer);
					timer = setTimeout(() => {
						timer = null;
						void check();
					}, delay);
				};
				const check = async () => {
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
						const emailSuffix = json.account && json.account.email ? interpolate(t("login.email"), { email: json.account.email }) : "";
						setLoginLine({ kind: "ok", text: interpolate(t("login.approved"), { email: emailSuffix }) });
						await loadAll({ resetPicks: false, forceInfo: true });
						announceUsageRefresh();
					} else if (json.state !== "pending") {
						setPopupBlocked(false);
					} else {
						schedule(1500);
					}
				};
				// Background/occluded renderers may throttle timers while the user
				// approves in a browser. Re-check immediately on focus/visibility,
				// and reschedule only after each status request settles.
				const wake = () => {
					if (!alive || inFlight) return;
					if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
					if (timer !== null) {
						clearTimeout(timer);
						timer = null;
					}
					// Small yield lets focus and visibilitychange for the same return
					// coalesce into one request through the inFlight guard.
					schedule(0);
				};
				if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
					document.addEventListener("visibilitychange", wake);
				}
				if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
					window.addEventListener("focus", wake);
				}
				schedule(1500);
				const clock = setInterval(() => {
					if (alive) setNowMs(Date.now());
				}, 1000);
				return () => {
					alive = false;
					if (timer !== null) clearTimeout(timer);
					clearInterval(clock);
					if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
						document.removeEventListener("visibilitychange", wake);
					}
					if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
						window.removeEventListener("focus", wake);
					}
				};
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, [loginPhase, loginCode]);

			// Recovery path for a missed approval / renderer state reset: while
			// the card is idle, reconcile with the host on mount and whenever the
			// window regains focus or becomes visible again.
			react.useEffect(() => {
				if (loginPhase === "pending" || loginPhase === "approved") return undefined;
				let alive = true;
				let inFlight = false;
				const reconcile = async () => {
					if (!alive || inFlight) return;
					if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
					inFlight = true;
					const { json } = await requestJson(API.loginStatus);
					inFlight = false;
					if (!alive || !json || json.ok !== true) return;
					const current = loginStateRef.current;
					if (current !== null && (current.state === "pending" || current.state === "approved")) return;
					if (json.state !== "approved" && json.accountConfigured !== true) return;
					setLoginState(json);
					setPopupBlocked(false);
					const email = (json.account && json.account.email) || (typeof json.accountEmail === "string" ? json.accountEmail : "");
					if (email.length > 0) setLoginLine({ kind: "ok", text: interpolate(t("login.approved"), { email: interpolate(t("login.email"), { email }) }) });
					await loadAll({ resetPicks: false, forceInfo: false });
					announceUsageRefresh();
				};
				void reconcile();
				const onVisible = () => { void reconcile(); };
				if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
					document.addEventListener("visibilitychange", onVisible);
				}
				if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
					window.addEventListener("focus", onVisible);
				}
				return () => {
					alive = false;
					if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
						document.removeEventListener("visibilitychange", onVisible);
					}
					if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
						window.removeEventListener("focus", onVisible);
					}
				};
				// eslint-disable-next-line react-hooks/exhaustive-deps
			}, [loginPhase]);

			const test = async () => {
				setBusy("test");
				setError(null);
				const { res, json } = await requestJson(API.test, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ baseURL: baseURL.trim() })
				});
				setBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setNote({ kind: "err", text: interpolate(t("status.testFailed"), { msg: errorTextOf(res, json) }) });
					return;
				}
				setNote({ kind: "ok", text: interpolate(t("status.testOk"), { n: json.models, media: json.media, ms: json.ms }) });
			};

			// Non-destructive refresh: re-fetch live candidates without overwriting saved model selection.
			const readModels = async () => {
				checkSeqRef.current += 1;
				setChecking(false);
				setUnavailable([]);
				setCheckLine(null);
				setBusy("fetch");
				setError(null);
				setNote(null);
				const { res, json } = await requestJson(API.info + "?force=1");
				setBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setNote({ kind: "err", text: interpolate(t("status.fetchFailed"), { msg: errorTextOf(res, json) }) });
					return;
				}
				applyInfo(json, picked === null);
			};

			const commitIds = async (ids, { quiet = false } = {}) => {
				setBusy("apply");
				setError(null);
				const { res, json } = await requestJson(API.apply, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ ids: [...ids] })
				});
				setBusy("");
				if (res.status === 0 || !json || json.ok !== true) {
					setNote({ kind: "err", text: interpolate(t("status.applyFailed"), { msg: errorTextOf(res, json) }) });
					return null;
				}
				const applied = new Set(Array.isArray(json.models) ? json.models : [...ids]);
				setPicked(applied);
				setBaseline(applied);
				checkSeqRef.current += 1;
				setChecking(false);
				setUnavailable([]);
				setCheckLine(null);
				setNote(quiet ? null : {
					kind: "ok",
					text: json.total === 0 ? t("status.applyNone") : interpolate(t("status.applied"), { n: json.total })
				});
				await loadAll({ withUsage: false, resetPicks: false });
				return applied;
			};

			const applyPicked = () => {
				if (picked === null) return undefined;
				return commitIds([...picked]);
			};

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
						setCheckLine({ ok: false, text: interpolate(t("check.failed"), { msg: String((json && json.error) || "HTTP " + res.status) }) });
						return;
					}
					const gone = Array.isArray(json.unavailable) ? json.unavailable : [];
					const blocked = Array.isArray(json.blocked) ? json.blocked : [];
					const unknown = Array.isArray(json.unknown) ? json.unknown : [];
					setUnavailable(gone);
					const parts = [];
					if (gone.length > 0) parts.push(interpolate(t("check.unavailable"), { ids: gone.join(", "), n: json.checked, ms: json.ms }));
					if (unknown.length > 0) parts.push(interpolate(t("check.unknown"), { ids: unknown.join(", "), n: json.checked, ms: json.ms }));
					const verified = gone.length === 0 && unknown.length === 0;
					if (parts.length === 0) {
						parts.push(blocked.length > 0
							? interpolate(t("check.restricted"), { ids: blocked.join(", "), n: json.checked, ms: json.ms })
							: interpolate(t("check.ok"), { n: json.checked, ms: json.ms }));
					}
					setCheckLine({
						ok: verified && blocked.length === 0,
						warn: verified && blocked.length > 0,
						text: parts.join(" ") + (blocked.length > 0 && !verified ? interpolate(t("check.blocked"), { ids: blocked.join(", ") }) : "")
					});
				} catch (error) {
					if (seq !== checkSeqRef.current) return;
					setCheckLine({ ok: false, text: interpolate(t("check.failed"), { msg: String((error && error.message) || error) }) });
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
				if (info === null || !Array.isArray(info.served)) return;
				const remaining = info.served.map((row) => row.id).filter((id) => !gone.includes(id));
				const applied = await commitIds(remaining, { quiet: true });
				if (applied === null) return;
				setUnavailable([]);
				setCheckLine({ ok: true, text: interpolate(t("check.removed"), { ids: gone.join(", "), n: applied.size }) });
			};

			const refreshUsage = async (force = false) => {
				const seq = ++usageSeqRef.current;
				setUsageBusy(true);
				try {
					const { res, json } = await requestJson(API.usage + (force ? "?force=1" : ""));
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

			// ── account-pool management (multi-account config only) ──
			const accountLabelOf = (account) => account.label || account.email || account.uid || account.id;
			const accountRequest = async (url, body, okText) => {
				if (busy !== "") return;
				setBusy("account");
				setLoginLine(null);
				try {
					const { res, json } = await requestJson(url, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(body)
					});
					if (res.status === 0 || !json || json.ok !== true) {
						setLoginLine({ kind: "err", text: interpolate(t("accounts.actionFailed"), { msg: errorTextOf(res, json) }) });
						return;
					}
					setLoginLine({ kind: "ok", text: okText });
					await loadAll({ resetPicks: false, withUsage: showUsage });
					if (showUsage) void refreshUsage(true);
					announceUsageRefresh();
				} catch (error) {
					setLoginLine({ kind: "err", text: interpolate(t("accounts.actionFailed"), { msg: String((error && error.message) || error) }) });
				} finally {
					setBusy("");
				}
			};
			const saveRouting = (patch) => accountRequest(API.config, patch, t("status.saved"));
			const updateAccount = (account, patch, okText) => accountRequest(API.accountUpdate, { accountId: account.id, ...patch }, okText || t("status.saved"));
			const moveAccount = (account, direction) => accountRequest(API.accountMove, { accountId: account.id, direction }, t("status.saved"));
			const removeAccount = async (account) => {
				if (typeof window !== "undefined" && typeof window.confirm === "function" && !window.confirm(interpolate(t("accounts.removeConfirm"), { account: accountLabelOf(account) }))) return;
				await accountRequest(API.logout, { accountId: account.id }, interpolate(t("accounts.removed"), { account: accountLabelOf(account) }));
			};
			const startAccountLogin = (account) => {
				void startLogin(account.id);
			};

			const toggle = (id) => {
				setPicked((previous) => {
					const next = new Set(previous ?? []);
					if (next.has(id)) next.delete(id);
					else next.add(id);
					return next;
				});
			};

			const candidates = info !== null && Array.isArray(info.candidates) ? info.candidates : [];
			const snapshotGroups = new Map();
			const nameGroups = new Map();
			for (const row of candidates) {
				const key = snapshotFamilyKey(row);
				if (key.length > 0) {
					const group = snapshotGroups.get(key);
					if (group === undefined) snapshotGroups.set(key, [row]);
					else group.push(row);
				}
				const nameKey = String(row.name ?? row.id ?? "").trim().toLowerCase();
				if (nameKey.length > 0) {
					const group = nameGroups.get(nameKey);
					if (group === undefined) nameGroups.set(nameKey, [row]);
					else group.push(row);
				}
			}
			const duplicateFamilyIds = new Set();
			for (const group of snapshotGroups.values()) {
				if (group.length > 1) for (const row of group) duplicateFamilyIds.add(row.id);
			}
			for (const group of nameGroups.values()) {
				if (group.length > 1) for (const row of group) duplicateFamilyIds.add(row.id);
			}
			const needle = query.trim().toLowerCase();
			const filtered = candidates.filter((row) => {
				const isEnabled = baseline.has(row.id);
				if (scope === "on" && !isEnabled) return false;
				if (scope === "off" && isEnabled) return false;
				if (multimodalOnly && !(Array.isArray(row.input) && row.input.includes("image"))) return false;
				if (needle.length === 0) return true;
				return String(row.id).toLowerCase().includes(needle) || String(row.name ?? "").toLowerCase().includes(needle);
			});

			const selectVisible = () => {
				setPicked((previous) => {
					const next = new Set(previous ?? []);
					for (const row of filtered) next.add(row.id);
					return next;
				});
			};
			const clearVisible = () => {
				setPicked((previous) => {
					const next = new Set(previous ?? []);
					for (const row of filtered) next.delete(row.id);
					return next;
				});
			};
			const invertVisible = () => {
				setPicked((previous) => {
					const next = new Set(previous ?? []);
					for (const row of filtered) {
						if (next.has(row.id)) next.delete(row.id);
						else next.add(row.id);
					}
					return next;
				});
			};
			const discardPicks = () => setPicked(new Set(baseline));

			const currentPicked = picked ?? new Set();
			const visiblePicked = filtered.filter((row) => currentPicked.has(row.id)).length;
			const allVisiblePicked = filtered.length > 0 && visiblePicked === filtered.length;
			const hasFilter = needle.length > 0 || scope !== "all" || multimodalOnly;
			const dirty = picked !== null
				&& (currentPicked.size !== baseline.size || [...currentPicked].some((id) => !baseline.has(id)));

			const keyConfigured = config !== null && config.keyConfigured === true;
			const tagsOf = (row) => {
				const tags = [];
				const context = fmtCap(row.contextWindow);
				const output = fmtCap(row.maxTokens);
				if (context !== null) tags.push(interpolate(t("cap.context"), { value: context }));
				if (output !== null) tags.push(interpolate(t("cap.output"), { value: output }));
				if (Array.isArray(row.input) && row.input.includes("image")) tags.push(t("cap.image"));
				if (row.reasoning === true) tags.push(t("cap.reasoning"));
				const protocol = protocolTag(t, row.api);
				if (protocol.length > 0) tags.push(protocol);
				if (typeof row.creditMultiplier === "number") tags.push(interpolate(t("cap.multiplier"), { x: row.creditMultiplier }));
				const tiers = row.tierAvailability !== null && typeof row.tierAvailability === "object"
					? Object.keys(row.tierAvailability).filter((tier) => row.tierAvailability[tier] && row.tierAvailability[tier].available === true)
					: [];
				if (tiers.length > 0) tags.push(interpolate(t("cap.tiers"), { tiers: tiers.join(" / ") }));
				return tags;
			};

			const usageBlock = () => {
				if (!showUsage || usage === null) return null;
				if (typeof usage.error === "string" && usage.error.length > 0) {
					return h("div", { className: "odp-usage" }, [
						h("div", { key: "usage-err", className: "odp-line odp-err", "aria-live": "polite", role: "alert" }, interpolate(t("usage.quotaFailed"), { msg: usage.error }))
					]);
				}
				const quota = usage.quota ?? null;
				if (quota === null) return null;
				if (quota.ok !== true) {
					return h("div", { className: "odp-usage" }, [
						h("div", { key: "quota-err", className: "odp-line odp-err", "aria-live": "polite", role: "alert" }, interpolate(t("usage.quotaFailed"), { msg: quota.error ?? "unknown error" }))
					]);
				}
				return h("div", { className: "odp-usage" }, [
					quota.plan !== null && quota.plan !== undefined
						? h("div", { key: "plan", className: "odp-hint" }, quota.plan.daysLeft === null
							? interpolate(t("usage.plan"), { name: quota.plan.name })
							: interpolate(t("usage.planDays"), { name: quota.plan.name, days: quota.plan.daysLeft }))
						: null,
					...quota.windows.map((window) => {
						const used = usedPercentOf(window);
						const usedRounded = Math.round(used);
						return h("div", { key: "w-" + window.id, className: "odp-window" }, [
							h("div", { key: "head", className: "odp-window-head" }, [
								h("span", { key: "label" }, window.label),
								h("span", { key: "pct" }, interpolate(t("usage.usedPct"), { pct: usedRounded }))
							]),
							h("div", { key: "bar", className: "odp-bar", role: "progressbar", "aria-label": window.label, "aria-valuenow": usedRounded, "aria-valuemin": 0, "aria-valuemax": 100 }, h("span", { style: { width: used + "%" } })),
							h("div", { key: "detail", className: "odp-hint" }, [
								interpolate(t("usage.left"), { remaining: fmtNumber(window.remaining), limit: fmtNumber(window.limit) }),
								window.resetAt !== null && window.resetAt !== undefined ? " · " + interpolate(t("usage.resetAt"), { date: fmtDate(window.resetAt) }) : ""
							].join(""))
						]);
					}),
					h("div", { key: "asof", className: "odp-hint" }, interpolate(t("usage.asOf"), { date: fmtDate(quota.asOf) }))
				]);
			};

			const accounts = config !== null && Array.isArray(config.accounts) ? config.accounts : null;
			const accountsBlock = () => {
				const list = accounts || [];
				const mode = config.routingMode === "manual" ? "manual" : "auto";
				const activeId = config.activeAccountId || (list[0] ? list[0].id : "");
				const pending = loginState !== null && loginState.state === "pending";
				const usable = list.filter((account) => account.enabled !== false && account.runtimeConfigured === true).length;
				const rows = list.map((account, index) => {
					const configured = account.runtimeConfigured === true;
					const enabled = account.enabled !== false;
					const label = accountLabelOf(account);
					return h("div", { key: "acct-" + account.id, className: "odp-pending" }, [
						h("div", { key: "main", className: "odp-row" }, [
							h("b", { key: "name" }, label),
							h("span", { key: "state", className: "odp-badge" }, configured ? t("accounts.signedIn") : t("accounts.notSignedIn")),
							enabled ? null : h("span", { key: "off", className: "odp-badge" }, t("accounts.disabled")),
							mode === "manual" && activeId === account.id ? h("span", { key: "active", className: "odp-badge" }, t("accounts.active")) : null
						]),
						account.label && account.email ? h("div", { key: "email", className: "odp-hint" }, account.email) : null,
						h("div", { key: "ops", className: "odp-row" }, [
							mode === "manual" && enabled && configured && activeId !== account.id
								? h("button", { key: "use", type: "button", className: "odp-btn", disabled: busy !== "", onClick: () => { void saveRouting({ activeAccountId: account.id }); } }, t("accounts.useThis"))
								: null,
							configured ? h("button", { key: "toggle", type: "button", className: "odp-btn", disabled: busy !== "", onClick: () => { void updateAccount(account, { enabled: !enabled }, t("status.saved")); } }, enabled ? t("accounts.disable") : t("accounts.enable")) : null,
							h("button", { key: "up", type: "button", className: "odp-btn", disabled: busy !== "" || index === 0, onClick: () => { void moveAccount(account, "up"); } }, t("accounts.moveUp")),
							h("button", { key: "down", type: "button", className: "odp-btn", disabled: busy !== "" || index === list.length - 1, onClick: () => { void moveAccount(account, "down"); } }, t("accounts.moveDown")),
							configured ? h("button", { key: "reauth", type: "button", className: "odp-btn", disabled: busy !== "", onClick: () => startAccountLogin(account) }, t("accounts.reauth")) : null,
							h("button", { key: "remove", type: "button", className: "odp-btn", disabled: busy !== "", onClick: () => { void removeAccount(account); } }, t("accounts.remove"))
						])
					]);
				});
				return h("div", { key: "account", className: "odp-section" }, [
					h("div", { key: "title", className: "odp-section-head" }, [
						h("h3", { key: "text", className: "odp-section-title" }, t("accounts.title")),
						h("span", { key: "status", className: "odp-badge" }, interpolate(t("accounts.badge"), { n: usable }))
					]),
					h("div", { key: "desc", className: "odp-hint" }, t("login.desc")),
					list.length === 0 ? h("div", { key: "empty", className: "odp-hint" }, t("accounts.empty")) : null,
					...rows,
					list.length > 0 ? h("div", { key: "routing", className: "odp-field-group" }, [
						h("span", { key: "l", className: "odp-label" }, t("accounts.routing")),
						h("div", { key: "modes", className: "odp-row" }, [
							h("button", { key: "auto", type: "button", className: mode === "auto" ? "odp-btn odp-primary" : "odp-btn", disabled: busy !== "" || mode === "auto", onClick: () => { void saveRouting({ routingMode: "auto" }); } }, t("accounts.modeAuto")),
							h("button", { key: "manual", type: "button", className: mode === "manual" ? "odp-btn odp-primary" : "odp-btn", disabled: busy !== "" || mode === "manual", onClick: () => { void saveRouting({ routingMode: "manual" }); } }, t("accounts.modeManual"))
						]),
						h("span", { key: "hint", className: "odp-hint" }, mode === "auto" ? t("accounts.modeHintAuto") : t("accounts.modeHintManual"))
					]) : null,
					pending ? h("div", { key: "pending", className: "odp-pending" }, [
						h("div", { key: "text", className: "odp-line" }, t("login.pending")),
						h("div", { key: "codebox", className: "odp-code-box" }, [
							h("span", { key: "lbl", className: "odp-label" }, t("login.code")),
							h("code", { key: "code", className: "odp-code" }, loginState.userCode || "—"),
							loginState.userCode ? h("button", { key: "copy", type: "button", className: "odp-btn", onClick: () => copyDeviceCode(loginState.userCode) }, copiedCode ? t("btn.copied") : t("btn.copy")) : null,
							typeof loginState.expiresAt === "number" && loginState.expiresAt > nowMs
								? h("span", { key: "exp", className: "odp-hint" }, interpolate(t("login.expiresIn"), { time: fmtDuration(loginState.expiresAt - nowMs, t) }))
								: null
						]),
						loginState.url ? h("div", { key: "link", className: "odp-line", style: { wordBreak: "break-all" } }, h("a", { href: loginState.url, target: "_blank", rel: "noopener noreferrer" }, loginState.url)) : null,
						popupBlocked ? h("div", { key: "popup", className: "odp-hint" }, t("login.popupBlocked")) : null,
						h("div", { key: "wait", className: "odp-hint" }, t("login.waiting")),
						h("div", { key: "buttons", className: "odp-row" }, [
							loginState.url ? h("button", {
								key: "open",
								type: "button",
								className: "odp-btn",
								onClick: () => {
									try {
										const opened = window.open(loginState.url, "_blank", "noopener,noreferrer");
										if (opened !== null && opened !== undefined) setPopupBlocked(false);
									} catch {
										setPopupBlocked(true);
									}
								}
							}, t("login.open")) : null,
							h("button", { key: "cancel", type: "button", className: "odp-btn", disabled: busy !== "", onClick: cancelLogin }, t("login.cancel"))
						])
					]) : null,
					loginState !== null && loginState.state === "error"
						? h("div", { key: "error", className: "odp-line odp-err", "aria-live": "polite", role: "alert" }, interpolate(t("login.failed"), { msg: String(loginState.error || "unknown error") }))
						: null,
					loginState !== null && (loginState.state === "expired" || loginState.state === "denied")
						? h("div", { key: "expired", className: "odp-line odp-err", "aria-live": "polite", role: "alert" }, interpolate(t(loginState.state === "denied" ? "login.denied" : "login.expired"), { msg: String(loginState.error || loginState.state) }))
						: null,
					loginLine !== null
						? h("div", { key: "lline", className: loginLine.kind === "ok" ? "odp-line odp-ok" : "odp-line odp-err", "aria-live": "polite", role: loginLine.kind === "ok" ? "status" : "alert" }, loginLine.text)
						: null,
					!pending ? h("div", { key: "buttons2", className: "odp-row" }, [
						h("button", { key: "add", type: "button", className: list.length === 0 ? "odp-btn odp-primary" : "odp-btn", disabled: busy !== "", onClick: () => { void startLogin(); } }, busy === "login" ? t("login.waiting") : t("accounts.add"))
					]) : null
				]);
			};

			const accountEmail = (loginState !== null && loginState.state === "approved" && loginState.account && loginState.account.email)
				|| (config !== null && typeof config.accountEmail === "string" ? config.accountEmail : "")
				|| "";
			const signedIn = (loginState !== null && (loginState.state === "approved" || loginState.accountConfigured === true || loginState.signedIn === true)) || (config !== null && config.accountConfigured === true);
			const loginEmailText = accountEmail.length > 0 ? interpolate(t("login.email"), { email: accountEmail }) : "";
			const enabledCount = info !== null && Array.isArray(info.served) ? info.served.length : null;
			const hasConfiguredModels = info !== null && Array.isArray(info.configured) && info.configured.length > 0;
			const servesSelection = info !== null && (info.modelSource === "selected" || hasConfiguredModels);

			if (props && props.view === "summary") return t("desc");

			return h("li", { className: "odp-card" }, [
				h("div", { key: "head", className: "odp-head" }, [
					h("div", { key: "title-row", className: "odp-title-row" }, [
						h("div", { key: "title", className: "odp-title" }, t("title")),
						h("span", { key: "badge", className: "odp-badge" }, enabledCount === null ? t("loading") : interpolate(t("title.count"), { n: enabledCount }))
					]),
					h("div", { key: "desc", className: "odp-desc" }, t("desc"))
				]),
				error === null ? null : h("div", { key: "error", className: "odp-line odp-err", "aria-live": "polite", role: "alert" }, interpolate(t("status.fetchFailed"), { msg: error })),
				note === null ? null : h("div", { key: "note", className: note.kind === "ok" ? "odp-line odp-ok" : "odp-line odp-err", "aria-live": "polite", role: note.kind === "ok" ? "status" : "alert" }, note.text),
				h("div", { key: "region-section", className: "odp-section" }, [
					h("div", { key: "row", className: "odp-row" }, [
						h("span", { key: "lbl", className: "odp-label" }, t("region.label")),
						h("div", { key: "seg", className: "odp-seg", role: "group", "aria-label": t("region.label") },
							[["global", "region.global"], ["cn", "region.cn"]].map(([value, key]) =>
								h("button", {
									key: value,
									type: "button",
									className: "odp-seg-btn",
									"aria-pressed": region === value,
									disabled: settingRegion || busy !== "" || config === null,
									onClick: () => applyRegion(value)
								}, t(key))))
					])
				]),
				h("div", { key: "region-hint", className: "odp-hint" }, interpolate(t("region.hint"), { region: t(region === "cn" ? "region.cn" : "region.global") })),

				// ── OpenDesign account sign-in (legacy single-account shape) ──
				accounts !== null ? accountsBlock() : h("div", { key: "account", className: "odp-section" }, [
					h("div", { key: "title", className: "odp-section-head" }, [
						h("h3", { key: "text", className: "odp-section-title" }, t("login.title")),
						h("span", { key: "status", className: "odp-badge" }, config === null ? t("loading") : keyConfigured ? t("key.configured") : t("key.missing"))
					]),
					h("div", { key: "desc", className: "odp-hint" }, t("login.desc")),
					loginState !== null && loginState.state === "pending"
						? h("div", { key: "pending", className: "odp-pending" }, [
							h("div", { key: "text", className: "odp-line" }, t("login.pending")),
							h("div", { key: "codebox", className: "odp-code-box" }, [
								h("span", { key: "lbl", className: "odp-label" }, t("login.code")),
								h("code", { key: "code", className: "odp-code" }, loginState.userCode || "—"),
								loginState.userCode ? h("button", {
									key: "copy",
									type: "button",
									className: "odp-btn",
									onClick: () => copyDeviceCode(loginState.userCode)
								}, copiedCode ? t("btn.copied") : t("btn.copy")) : null,
								typeof loginState.expiresAt === "number" && loginState.expiresAt > nowMs
									? h("span", { key: "exp", className: "odp-hint" }, interpolate(t("login.expiresIn"), { time: fmtDuration(loginState.expiresAt - nowMs, t) }))
									: null
							]),
							loginState.url ? h("div", { key: "link", className: "odp-line", style: { wordBreak: "break-all" } }, h("a", { href: loginState.url, target: "_blank", rel: "noopener noreferrer" }, loginState.url)) : null,
							popupBlocked ? h("div", { key: "popup", className: "odp-hint" }, t("login.popupBlocked")) : null,
							h("div", { key: "wait", className: "odp-hint" }, t("login.waiting")),
							h("div", { key: "buttons", className: "odp-row" }, [
								loginState.url ? h("button", {
									key: "open",
									type: "button",
									className: "odp-btn",
									onClick: () => {
										try {
											const opened = window.open(loginState.url, "_blank", "noopener,noreferrer");
											if (opened !== null && opened !== undefined) setPopupBlocked(false);
										} catch {
											setPopupBlocked(true);
										}
									}
								}, t("login.open")) : null,
								h("button", { key: "cancel", type: "button", className: "odp-btn", disabled: busy !== "", onClick: cancelLogin }, t("login.cancel"))
							])
						])
						: null,
					loginState !== null && loginState.state === "error"
						? h("div", { key: "error", className: "odp-line odp-err", "aria-live": "polite", role: "alert" }, interpolate(t("login.failed"), { msg: String(loginState.error || "unknown error") }))
						: null,
					loginState !== null && (loginState.state === "expired" || loginState.state === "denied")
						? h("div", { key: "expired", className: "odp-line odp-err", "aria-live": "polite", role: "alert" }, interpolate(t(loginState.state === "denied" ? "login.denied" : "login.expired"), { msg: String(loginState.error || loginState.state) }))
						: null,
					loginLine !== null
						? h("div", { key: "lline", className: loginLine.kind === "ok" ? "odp-line odp-ok" : "odp-line odp-err", "aria-live": "polite", role: loginLine.kind === "ok" ? "status" : "alert" }, loginLine.text)
						: null,
					loginState === null || loginState.state !== "pending"
						? h("div", { key: "buttons2", className: "odp-row" }, [
							h("button", { key: "start", type: "button", className: signedIn ? "odp-btn" : "odp-btn odp-primary", disabled: busy !== "", onClick: startLogin }, busy === "login" ? t("login.waiting") : signedIn ? t("login.restart") : t("login.start")),
							signedIn ? h("span", { key: "who", className: "odp-line odp-ok" }, interpolate(t("login.configured"), { email: loginEmailText })) : null,
							signedIn ? h("button", { key: "logout", type: "button", className: "odp-btn", disabled: busy !== "", onClick: logoutAccount }, busy === "logout" ? t("login.loggingOut") : t("login.logout")) : null
						])
						: null
				]),

				// ── connection ──
				h("div", { key: "connection", className: "odp-section" }, [
					h("div", { key: "title", className: "odp-section-head" }, [
						h("h3", { key: "text", className: "odp-section-title" }, t("section.connection"))
					]),
					h("div", { key: "row", className: "odp-row odp-row-top" }, [
						h("label", { key: "base", className: "odp-field-group odp-field-grow", htmlFor: "odp-base" }, [
							h("span", { key: "l", className: "odp-label" }, t("field.baseUrl")),
							h("input", {
								key: "i",
								id: "odp-base",
								className: "odp-field",
								type: "text",
								value: baseURL,
								placeholder: region === "cn" ? "https://api.opendesign.cn/v1" : "https://amr-link.open-design.ai/v1",
								onChange: (event) => setBaseURL(event.target.value)
							})
						]),
						h("label", { key: "api", className: "odp-field-group odp-field-compact", htmlFor: "odp-api" }, [
							h("span", { key: "l", className: "odp-label" }, t("field.defaultApi")),
							h("div", { key: "s-wrap", className: "odp-select-wrap" }, h("select", { key: "s", id: "odp-api", className: "odp-field", value: defaultApi, onChange: (event) => setDefaultApi(event.target.value) }, [
									h("option", { key: "chat", value: "openai-completions" }, t("api.chat")),
									h("option", { key: "responses", value: "openai-responses" }, t("api.responses")),
									h("option", { key: "messages", value: "anthropic-messages" }, t("api.messages"))
								])),
							h("span", { key: "h", className: "odp-hint" }, protocolHint(t, defaultApi))
						])
					]),
					h("div", { key: "actions", className: "odp-row" }, [
						h("button", { key: "save", type: "button", className: "odp-btn odp-primary", disabled: busy !== "" || baseURL.trim().length === 0, onClick: save }, busy === "save" ? t("btn.saving") : t("btn.save")),
						h("button", { key: "test", type: "button", className: "odp-btn", disabled: busy !== "" || baseURL.trim().length === 0, onClick: test }, busy === "test" ? t("status.testing") : t("btn.test"))
					])
				]),

				// ── sidebar usage ──
				h("div", { key: "usage", className: "odp-section" }, [
					h("div", { key: "title", className: "odp-section-head" }, [
						h("h3", { key: "text", className: "odp-section-title" }, t("section.usage"))
					]),
					h("label", { key: "show", className: "odp-check" }, [
						h("input", { key: "c", type: "checkbox", checked: showUsage, disabled: settingUsage, "aria-label": t("usage.show"), onChange: (event) => applyShowUsage(event.target.checked) }),
						h("span", { key: "s" }, t("usage.show"))
					]),
					!signedIn ? h("div", { key: "who", className: "odp-hint" }, t("usage.accountSignInFirst")) : null,
					h("div", { key: "uhint", className: "odp-hint" }, t("usage.hint")),
					usageLine !== null ? h("div", { key: "uline", className: usageLine.kind === "ok" ? "odp-line odp-ok" : "odp-line odp-err", "aria-live": "polite", role: usageLine.kind === "ok" ? "status" : "alert" }, usageLine.text) : null,
					h("div", { key: "usage-actions", className: "odp-row" }, [
						h("button", {
							key: "refresh",
							type: "button",
							className: "odp-btn",
							disabled: usageBusy || settingUsage || !showUsage,
							onClick: () => {
								announceUsageRefresh();
								void refreshUsage(true);
							}
						}, t("btn.refreshUsage"))
					]),
					usageBlock()
				]),

				// ── duplicate routes ──
				conflicts.length > 0 || conflictLine !== null
					? h("div", { key: "conflicts", className: "odp-section" }, [
						conflicts.length > 0
							? h("div", { key: "warn", className: "odp-line odp-warn" }, t("conflict.title"))
							: null,
						...conflicts.map((entry) => {
							const key = entry.settingsNs + "/" + entry.settingsPath.join(".");
							return h("div", { key, className: "odp-row" }, [
								h("div", { key: "body", className: "odp-label" }, [
									interpolate(t("conflict.body"), { provider: entry.provider, ns: entry.settingsNs }),
									entry.modelCount === null
										? null
										: h("div", { key: "models", className: "odp-cand-desc" }, interpolate(t("conflict.models"), { n: entry.modelCount }))
								]),
								entry.removable
									? h("button", {
										key: "remove",
										type: "button",
										className: "odp-btn",
										disabled: removing !== null,
										onClick: () => removeConflict(entry)
									}, removing === key ? t("conflict.removing") : interpolate(t("conflict.remove"), { provider: entry.provider }))
									: null
							]);
						}),
						conflictLine !== null
							? h("div", {
								key: "line",
								className: conflictLine.ok ? "odp-line odp-ok" : "odp-line odp-err",
								"aria-live": "polite",
								role: conflictLine.ok ? "status" : "alert"
							}, conflictLine.text)
							: null
					])
					: null,

				// ── models ──
				h("div", { key: "models", className: "odp-section" }, [
					h("div", { key: "title", className: "odp-section-head" }, [
						h("h3", { key: "text", className: "odp-section-title" }, t("section.models"))
					]),
					h("div", { key: "mode", className: "odp-label" }, info === null
						? t("models.loading")
						: servesSelection ? t("models.selected") : t("models.all")),
					h("div", { key: "actions", className: "odp-row" }, [
						h("button", { key: "fetch", type: "button", className: "odp-btn", disabled: busy !== "" || checking, onClick: readModels }, busy === "fetch" ? t("btn.fetching") : t("btn.refreshModels")),
						h("button", {
							key: "check",
							type: "button",
							className: "odp-btn",
							disabled: checking || busy !== "" || info === null || !Array.isArray(info.served) || info.served.length === 0,
							onClick: checkAvailability
						}, checking ? t("btn.checking") : t("btn.check")),
						candidates.length > 0 ? h("input", {
							key: "search",
							className: "odp-field",
							type: "search",
							value: query,
							placeholder: t("models.search"),
							"aria-label": t("models.search"),
							onChange: (event) => setQuery(event.target.value)
						}) : null
					]),
					checkLine !== null
						? h("div", {
							key: "checkline",
							className: checkLine.ok ? "odp-line odp-ok" : checkLine.warn ? "odp-line odp-warn" : "odp-line odp-err",
							"aria-live": "polite",
							role: checkLine.ok || checkLine.warn ? "status" : "alert"
						}, [
							checkLine.text,
							unavailable.length > 0
								? h("button", {
									key: "drop",
									type: "button",
									className: "odp-link",
									style: { marginLeft: "8px" },
									disabled: busy !== "",
									onClick: dropUnavailable
								}, t("check.drop"))
								: null
						])
						: null,
					candidates.length === 0
						? h("div", { key: "none", className: "odp-hint" }, t("models.none"))
						: h("div", { key: "picker", className: "odp-col" }, [
							h("div", { key: "toolbar", className: "odp-toolbar" }, [
								h("span", { key: "count", className: "odp-count" }, filtered.length === candidates.length
									? interpolate(t("models.count"), { picked: picked === null ? "—" : currentPicked.size, total: candidates.length })
									: interpolate(t("models.countVisible"), { picked: picked === null ? "—" : currentPicked.size, total: candidates.length, visible: filtered.length })),
								h("div", { key: "seg", className: "odp-seg", role: "group", "aria-label": t("filter.label") },
									[["all", "filter.all"], ["on", "filter.on"], ["off", "filter.off"]].map(([val, lbl]) =>
										h("button", {
											key: val,
											type: "button",
											className: "odp-seg-btn",
											"aria-pressed": scope === val,
											onClick: () => setScope(val)
										}, t(lbl)))),
								h("button", {
									key: "mm",
									type: "button",
									className: "odp-chip",
									"aria-pressed": multimodalOnly,
									onClick: () => setMultimodalOnly((v) => !v)
								}, t("filter.multimodal")),
								h("div", { key: "acts", className: "odp-toolbar-actions" }, [
									h("button", { key: "all", type: "button", className: "odp-link", disabled: filtered.length === 0 || allVisiblePicked, onClick: selectVisible }, t(hasFilter ? "btn.allVisible" : "btn.all")),
									h("button", { key: "inv", type: "button", className: "odp-link", disabled: filtered.length === 0, onClick: invertVisible }, t("btn.invert")),
									h("button", { key: "clear", type: "button", className: "odp-link", disabled: visiblePicked === 0, onClick: clearVisible }, t(hasFilter ? "btn.clearVisible" : "btn.clear"))
								])
							]),
							filtered.length > 0
								? h("ul", { key: "list", className: "odp-list" }, filtered.map((row, index) => {
									const boxId = "odp-cand-" + index;
									const details = [...(showsGatewayId(row) || duplicateFamilyIds.has(row.id) ? [row.id] : []), ...tagsOf(row)].join(" · ");
									return h("li", { key: row.id }, h("label", { className: "odp-cand", htmlFor: boxId, "data-model": row.id }, [
										h("input", {
											key: "check",
											id: boxId,
											type: "checkbox",
											checked: currentPicked.has(row.id),
											onChange: () => toggle(row.id)
										}),
										h("div", { key: "body", className: "odp-cand-body" }, [
											h("div", { key: "name", className: "odp-cand-name" }, [
												row.name ?? row.id,
												isDatedSnapshot(row)
													? h("span", { key: "snapshot", className: "odp-badge" }, t("cap.dateSnapshot"))
													: null
											]),
											h("div", { key: "desc", className: "odp-cand-desc" }, details)
										])
									]));
								}))
								: h("div", { key: "nomatch", className: "odp-hint" }, t("models.noMatch")),
							h("div", { key: "commit", className: "odp-row" }, [
								h("button", {
									key: "apply",
									type: "button",
									className: "odp-btn odp-primary",
									disabled: busy !== "" || picked === null || !dirty || checking,
									onClick: applyPicked
								}, busy === "apply" ? t("btn.applying") : currentPicked.size === 0 ? t("btn.disableAll") : interpolate(t("btn.applyCount"), { n: currentPicked.size })),
								dirty ? h("button", {
									key: "discard",
									type: "button",
									className: "odp-link",
									disabled: busy !== "",
									onClick: discardPicks
								}, t("btn.discard")) : null,
								dirty ? h("span", { key: "dirty", className: "odp-line odp-warn" }, t("dirty")) : null
							]),
							info !== null && Array.isArray(info.media) && info.media.length > 0
								? h("div", { key: "media", className: "odp-hint" }, interpolate(t("models.media"), { n: info.media.length }))
								: null
						])
				])
			]);
		}

		// ── sidebar footer usage widget ───────────────────────────────────
		/** Compact calendar label for a card expiry: "12/20". */
		function fmtShortDate(ms) {
			if (typeof ms !== "number" || !Number.isFinite(ms)) return "";
			const date = new Date(ms);
			return (date.getMonth() + 1) + "/" + date.getDate();
		}

		function SidebarUsage(props) {
			const t = (props && props.t) || ((key) => key);
			// hook order 0..9 MUST stay intact for test/client.test.js state injection:
			// 0: data, 1: error, 2: loading, 3: stamp, 4: forceRef, 5: seqRef,
			// 6: cards, 7: confirmReset, 8: resetting, 9: resetNote
			const [data, setData] = react.useState(null);
			const [error, setError] = react.useState(null);
			const [loading, setLoading] = react.useState(false);
			const [stamp, setStamp] = react.useState(0);
			const forceRef = react.useRef(false);
			const seqRef = react.useRef(0);
			const [cards, setCards] = react.useState(null);
			const [confirmReset, setConfirmReset] = react.useState(false);
			const [resetting, setResetting] = react.useState(false);
			const [resetNote, setResetNote] = react.useState(null);
			const [enabled, setEnabled] = react.useState(usageEnabledSignal);
			const [confirmResetAccount, setConfirmResetAccount] = react.useState(null);

			react.useEffect(() => {
				const onToggle = (value) => {
					setEnabled(value);
					if (value === true) {
						forceRef.current = true;
						setStamp((current) => current + 1);
					} else {
						setConfirmReset(false);
						setResetNote(null);
					}
				};
				const onRefresh = () => {
					forceRef.current = true;
					setStamp((current) => current + 1);
				};
				usageEnabledListeners.add(onToggle);
				usageRefreshListeners.add(onRefresh);
				return () => {
					usageEnabledListeners.delete(onToggle);
					usageRefreshListeners.delete(onRefresh);
				};
			}, []);

			react.useEffect(() => {
				if (enabled === false) return undefined;
				let alive = true;
				const isVisible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
				const load = async (force) => {
					if (!alive) return;
					const seq = ++seqRef.current;
					setLoading(true);
					try {
						const res = await fetch(API.usage + (force ? "?force=1" : ""), { cache: "no-store" });
						const json = await res.json().catch(() => null);
						if (!alive || seq !== seqRef.current) return;
						if (!res.ok || json === null || json.ok !== true) {
							setError(errorTextOf(res, json));
						} else {
							setData(json);
							setError(null);
							if (json.disabled === true || (usageEnabledSignal === null && json.showUsage === false)) {
								setCards(null);
								setConfirmReset(false);
								setResetNote(null);
								setEnabled(false);
								return;
							}
							// Reset cards are background data for this widget too; when the
							// host says usage is off, do not even ask for them.
							const cardsRes = await fetch(API.resetCards, { cache: "no-store" });
							const cardsJson = await cardsRes.json().catch(() => null);
							if (!alive || seq !== seqRef.current) return;
							if (cardsJson !== null) setCards(cardsJson);
						}
					} catch (e) {
						if (!alive || seq !== seqRef.current) return;
						setError(String((e && e.message) || e));
					} finally {
						if (alive && seq === seqRef.current) setLoading(false);
					}
				};
				const force = forceRef.current;
				forceRef.current = false;
				void load(force);
				const timer = setInterval(() => {
					if (isVisible()) void load(false);
				}, 60000);
				const onVisible = () => {
					if (isVisible()) void load(false);
				};
				if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
					document.addEventListener("visibilitychange", onVisible);
				}
				return () => {
					alive = false;
					clearInterval(timer);
					if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
						document.removeEventListener("visibilitychange", onVisible);
					}
				};
			}, [stamp, enabled]);

			react.useEffect(() => {
				if (resetNote === null || resetNote.kind !== "ok") return undefined;
				const timer = setTimeout(() => {
					setResetNote((current) => (current === resetNote ? null : current));
				}, 6000);
				return () => clearTimeout(timer);
			}, [resetNote]);

			if (enabled === false) return h("span", { style: { display: "none" } });
			if (enabled !== true && data !== null && data.showUsage === false) return h("span", { style: { display: "none" } });

			const useResetCardFor = async (accountId) => {
				setResetting(true);
				setResetNote(null);
				const { res, json } = await requestJson(API.resetUse, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ accountId })
				});
				setResetting(false);
				if (res.status === 0 || !json || json.ok !== true) {
					setResetNote({ kind: "err", text: interpolate(t("sw.resetFailed"), { msg: errorTextOf(res, json) }) });
					return;
				}
				setConfirmResetAccount(null);
				const cleared = Array.isArray(json.cleared) && json.cleared.length > 0
					? interpolate(t("sw.resetCleared"), { names: json.cleared.join(" / ") })
					: "";
				setResetNote({ kind: "ok", text: interpolate(t("sw.resetUsed"), { cleared }) });
				forceRef.current = true;
				setStamp((value) => value + 1);
			};

			// ── multi-account pool view ──
			if (data !== null && data.disabled !== true && Array.isArray(data.accounts)) {
				const entries = data.accounts;
				const poolRegionLabel = data.region === "global" || data.region === "cn"
					? " · " + t(data.region === "cn" ? "region.cn" : "region.global")
					: "";
				const poolErrorText = error === null ? null : interpolate(t("sw.failed"), { msg: error });
				const allWindows = [];
				for (const entry of entries) {
					if (entry.enabled !== false && entry.quota && entry.quota.ok === true && Array.isArray(entry.quota.windows)) allWindows.push(...entry.quota.windows);
				}
				if (!props || props.wide !== true) {
					let badge = "OD";
					let tip = t("sw.rail") + poolRegionLabel;
					let cls = "odsw-rail";
					if (allWindows.length > 0) {
						const highestUsed = allWindows.reduce((max, window) => Math.max(max, usedPercentOf(window)), 0);
						badge = Math.round(highestUsed) + "%";
						tip += " · " + entries.map((entry) => {
							const label = entry.label || entry.email || entry.accountId;
							const quota = entry.quota && entry.quota.ok === true && Array.isArray(entry.quota.windows) ? entry.quota.windows : [];
							return label + " " + quota.map((window) => interpolate(t("sw.usedPct"), { pct: Math.round(usedPercentOf(window)) })).join(" / ");
						}).join(" · ");
						if (highestUsed >= 90) cls += " crit";
						else if (highestUsed >= 70) cls += " warn";
					}
					return h("div", { className: cls, title: tip, "aria-label": tip }, badge);
				}
				const cardsByAccount = new Map();
				if (cards !== null && Array.isArray(cards.accounts)) {
					for (const item of cards.accounts) cardsByAccount.set(item.accountId, item);
				}
				const sections = entries.map((entry) => {
					const label = entry.label || entry.email || entry.accountId;
					const quota = entry.quota !== null && typeof entry.quota === "object" ? entry.quota : null;
					const windows = quota !== null && quota.ok === true && Array.isArray(quota.windows) ? [...quota.windows] : [];
					windows.sort((left, right) => (left.durationSeconds ?? 0) - (right.durationSeconds ?? 0));
					const rows = windows.map((window) => {
						const pct = usedPercentOf(window);
						const pctRounded = Math.round(pct);
						const fill = pct >= 90 ? "odsw-fill crit" : pct >= 70 ? "odsw-fill warn" : "odsw-fill";
						const winLabel = window.label || window.id;
						return h("div", { key: "w-" + window.id, className: "odsw-row" }, [
							h("div", { key: "label", className: "odsw-row-label" }, [
								h("span", { key: "name" }, winLabel),
								h("b", { key: "pct" }, interpolate(t("sw.usedPct"), { pct: pctRounded }))
							]),
							h("div", { key: "barline", className: "odsw-barline" }, [
								h("div", {
									key: "track",
									className: "odsw-track",
									role: "progressbar",
									"aria-label": label + " " + winLabel,
									"aria-valuemin": 0,
									"aria-valuemax": 100,
									"aria-valuenow": pctRounded
								}, h("span", { className: fill, style: { width: pct + "%" } })),
								typeof window.resetAt === "number" && window.resetAt > 0
									? h("span", { key: "when", className: "odsw-when" }, interpolate(t("sw.resets"), { time: fmtDuration(window.resetAt - Date.now(), t) }))
									: null
							])
						]);
					});
					const resetNodes = [];
					if (cards !== null) {
						const card = cardsByAccount.get(entry.accountId) ?? null;
						if (card === null) {
							if (cards.ok !== true) resetNodes.push(h("div", { key: "resets", className: "odsw-resets" }, h("span", { className: "odsw-err", title: String(cards.error || "") }, interpolate(t("sw.resetCardsFailed"), { msg: String(cards.error || "unknown error") }))));
						} else if (card.ok !== true) {
							resetNodes.push(h("div", { key: "resets", className: "odsw-resets" }, [
								h("div", { key: "line", className: "odsw-resets-line" }, [
									h("span", { key: "label", className: "odsw-resets-label" }, t("sw.resetLabel")),
									h("span", { key: "err", className: "odsw-err", title: String(card.error || "") }, interpolate(t("sw.resetCardsFailed"), { msg: String(card.error || "unknown error") }))
								])
							]));
						} else {
							const count = typeof card.count === "number" ? card.count : 0;
							const first = card.firstExpiring;
							const expiry = first && typeof first.expiresAt === "number" ? fmtShortDate(first.expiresAt) : "";
							const resetChildren = [
								h("div", { key: "line", className: "odsw-resets-line" }, [
									h("span", { key: "label", className: "odsw-resets-label" }, t("sw.resetLabel")),
									h("b", { key: "count", className: "odsw-resets-count" }, interpolate(t("sw.resetCount"), { count }))
								]),
								h("div", { key: "meta", className: "odsw-resets-meta" }, [
									h("span", { key: "expiry", className: "odsw-resets-expiry" }, count > 0 ? interpolate(t("sw.resetExpiry"), { date: expiry || "—" }) : t("sw.resetNone")),
									count > 0 ? h("button", {
										key: "use",
										type: "button",
										className: "odsw-resets-use",
										disabled: resetting,
										onClick: () => {
											setResetNote(null);
											setConfirmResetAccount(entry.accountId);
										}
									}, resetting ? t("sw.resetWorking") : t("sw.resetUse")) : null
								])
							];
							if (confirmResetAccount === entry.accountId && count > 0) {
								resetChildren.push(h("div", { key: "confirm", className: "odsw-resets-confirm" }, [
									h("div", { key: "text" }, interpolate(t("sw.resetConfirmAccount"), { account: label, count, date: expiry || "—" })),
									h("div", { key: "buttons", className: "odsw-resets-buttons" }, [
										h("button", { key: "ok", type: "button", className: "odsw-resets-confirm-btn", disabled: resetting, onClick: () => { void useResetCardFor(entry.accountId); } }, resetting ? t("sw.resetWorking") : t("sw.resetConfirmUse")),
										h("button", { key: "cancel", type: "button", className: "odsw-resets-cancel", disabled: resetting, onClick: () => { setConfirmResetAccount(null); setResetNote(null); } }, t("sw.resetCancel"))
									])
								]));
							}
							resetNodes.push(h("div", { key: "resets", className: "odsw-resets" }, resetChildren));
						}
					}
					return h("div", { key: "pool-" + entry.accountId, className: "odsw-account", style: { display: "flex", flexDirection: "column", gap: "6px", paddingTop: "8px", borderTop: "1px solid var(--dsw-alias-border-l2)" } }, [
						h("div", { key: "head", className: "odsw-row-label" }, [
							h("span", { key: "name" }, label),
							entry.enabled === false
								? h("span", { key: "off", className: "odsw-when" }, t("accounts.disabled"))
								: entry.exhausted === true
									? h("span", { key: "out", className: "odsw-err" }, t("accounts.exhausted"))
									: null
						]),
						...rows,
						quota !== null && quota.ok !== true && quota.error
							? h("div", { key: "quota-err", className: "odsw-err", title: String(quota.error), "aria-live": "polite" }, interpolate(t("sw.quotaFailed"), { msg: String(quota.error) }))
							: null,
						...resetNodes
					]);
				});
				return h("div", { className: "odsw-widget" }, [
					h("div", { key: "head", className: "odsw-head" }, [
						h("b", { key: "title", className: "odsw-title" }, t("sw.title") + poolRegionLabel),
						h("button", {
							key: "refresh",
							type: "button",
							className: "odsw-refresh",
							title: t("sw.refresh"),
							"aria-label": t("sw.refresh"),
							"aria-busy": loading,
							disabled: loading,
							onClick: () => {
								setResetNote(null);
								forceRef.current = true;
								setStamp((value) => value + 1);
							}
						}, t("sw.refresh"))
					]),
					poolErrorText === null ? null : h("div", { key: "error", className: "odsw-err", title: poolErrorText, "aria-live": "polite" }, poolErrorText),
					entries.length === 0 ? h("div", { key: "empty", className: "odsw-note" }, t("accounts.empty")) : null,
					...sections,
					resetNote !== null ? h("div", { key: "note", className: resetNote.kind === "ok" ? "odsw-ok" : "odsw-err", title: resetNote.text, "aria-live": "polite" }, resetNote.text) : null
				]);
			}

			const quota = data !== null && data.quota !== null && typeof data.quota === "object" ? data.quota : null;
			const windows = quota !== null && quota.ok === true && Array.isArray(quota.windows) ? [...quota.windows] : [];
			windows.sort((left, right) => (left.durationSeconds ?? 0) - (right.durationSeconds ?? 0));
			const errorText = error === null ? null : interpolate(t("sw.failed"), { msg: error });
			const regionLabel = data !== null && (data.region === "global" || data.region === "cn")
				? " · " + t(data.region === "cn" ? "region.cn" : "region.global")
				: "";

			// Collapsed rail: one badge instead of a block of text.
			if (!props || props.wide !== true) {
				let badge = "OD";
				let tip = t("sw.rail") + regionLabel;
				let cls = "odsw-rail";
				if (windows.length > 0) {
					const highestUsed = windows.reduce((max, window) => Math.max(max, usedPercentOf(window)), 0);
					badge = Math.round(highestUsed) + "%";
					tip += " · " + windows.map((window) => (window.label || window.id) + " " + interpolate(t("sw.usedPct"), { pct: Math.round(usedPercentOf(window)) })).join(" · ");
					if (highestUsed >= 90) cls += " crit";
					else if (highestUsed >= 70) cls += " warn";
				}
				return h("div", { className: cls, title: tip, "aria-label": tip }, badge);
			}

			const rows = [];
			for (const window of windows) {
				const pct = usedPercentOf(window);
				const pctRounded = Math.round(pct);
				const fill = pct >= 90 ? "odsw-fill crit" : pct >= 70 ? "odsw-fill warn" : "odsw-fill";
				const winLabel = window.label || window.id;
				rows.push(h("div", { key: "w-" + window.id, className: "odsw-row" }, [
					h("div", { key: "label", className: "odsw-row-label" }, [
						h("span", { key: "name" }, winLabel),
						h("b", { key: "pct" }, interpolate(t("sw.usedPct"), { pct: pctRounded }))
					]),
					h("div", { key: "barline", className: "odsw-barline" }, [
						h("div", {
							key: "track",
							className: "odsw-track",
							role: "progressbar",
							"aria-label": winLabel,
							"aria-valuemin": 0,
							"aria-valuemax": 100,
							"aria-valuenow": pctRounded
						}, h("span", { className: fill, style: { width: pct + "%" } })),
						typeof window.resetAt === "number" && window.resetAt > 0
							? h("span", { key: "when", className: "odsw-when" }, interpolate(t("sw.resets"), { time: fmtDuration(window.resetAt - Date.now(), t) }))
							: null
					])
				]));
			}

			const useResetCard = async () => {
				setResetting(true);
				setResetNote(null);
				const { res, json } = await requestJson(API.resetUse, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				});
				setResetting(false);
				if (res.status === 0 || !json || json.ok !== true) {
					setResetNote({ kind: "err", text: interpolate(t("sw.resetFailed"), { msg: errorTextOf(res, json) }) });
					return;
				}
				setConfirmReset(false);
				const cleared = Array.isArray(json.cleared) && json.cleared.length > 0
					? interpolate(t("sw.resetCleared"), { names: json.cleared.join(" / ") })
					: "";
				setResetNote({ kind: "ok", text: interpolate(t("sw.resetUsed"), { cleared }) });
				forceRef.current = true;
				setStamp((value) => value + 1);
			};

			return h("div", { className: "odsw-widget" }, [
				h("div", { key: "head", className: "odsw-head" }, [
					h("b", { key: "title", className: "odsw-title" }, t("sw.title") + regionLabel),
					h("button", {
						key: "refresh",
						type: "button",
						className: "odsw-refresh",
						title: t("sw.refresh"),
						"aria-label": t("sw.refresh"),
						"aria-busy": loading,
						disabled: loading,
						onClick: () => {
							setResetNote(null);
							forceRef.current = true;
							setStamp((value) => value + 1);
						}
					}, t("sw.refresh"))
				]),
				errorText === null ? null : h("div", { key: "error", className: "odsw-err", title: errorText, "aria-live": "polite" }, errorText),
				rows,
				quota !== null && quota.ok !== true && quota.error
					? h("div", { key: "quota-err", className: "odsw-err", title: String(quota.error), "aria-live": "polite" }, interpolate(t("sw.quotaFailed"), { msg: String(quota.error) }))
					: null,
				data === null && error === null ? h("div", { key: "loading", className: "odsw-note" }, t("sw.loading")) : null,
				// ── reset cards ──
				(() => {
					if (cards === null) return null;
					if (cards.ok !== true) {
						return h("div", { key: "resets", className: "odsw-resets" }, [
							h("div", { key: "line", className: "odsw-resets-line" }, [
								h("span", { key: "label", className: "odsw-resets-label" }, t("sw.resetLabel")),
								h("span", { key: "err", className: "odsw-err", title: String(cards.error || "") }, interpolate(t("sw.resetCardsFailed"), { msg: String(cards.error || "unknown error") }))
							])
						]);
					}
					const count = typeof cards.count === "number" ? cards.count : 0;
					const first = cards.firstExpiring;
					const expiry = first && typeof first.expiresAt === "number" ? fmtShortDate(first.expiresAt) : "";
					const children = [
						h("div", { key: "line", className: "odsw-resets-line" }, [
							h("span", { key: "label", className: "odsw-resets-label" }, t("sw.resetLabel")),
							h("b", { key: "count", className: "odsw-resets-count" }, interpolate(t("sw.resetCount"), { count }))
						]),
						h("div", { key: "meta", className: "odsw-resets-meta" }, [
							h("span", { key: "expiry", className: "odsw-resets-expiry" }, count > 0
								? interpolate(t("sw.resetExpiry"), { date: expiry || "—" })
								: t("sw.resetNone")),
							count > 0
								? h("button", {
									key: "use",
									type: "button",
									className: "odsw-resets-use",
									disabled: resetting,
									onClick: () => {
										setResetNote(null);
										setConfirmReset(true);
									}
								}, resetting ? t("sw.resetWorking") : t("sw.resetUse"))
								: null
						])
					];
					if (confirmReset && count > 0) {
						children.push(h("div", { key: "confirm", className: "odsw-resets-confirm" }, [
							h("div", { key: "text" }, interpolate(t("sw.resetConfirm"), { count, date: expiry || "—" })),
							h("div", { key: "buttons", className: "odsw-resets-buttons" }, [
								h("button", { key: "ok", type: "button", className: "odsw-resets-confirm-btn", disabled: resetting, onClick: useResetCard }, resetting ? t("sw.resetWorking") : t("sw.resetConfirmUse")),
								h("button", { key: "cancel", type: "button", className: "odsw-resets-cancel", disabled: resetting, onClick: () => { setConfirmReset(false); setResetNote(null); } }, t("sw.resetCancel"))
							])
						]));
					}
					if (resetNote !== null) {
						children.push(h("div", { key: "note", className: resetNote.kind === "ok" ? "odsw-ok" : "odsw-err", title: resetNote.text, "aria-live": "polite" }, resetNote.text));
					}
					return h("div", { key: "resets", className: "odsw-resets" }, children);
				})()
			]);
		}

		const inject = ["slots", "locale"];

		function apply(ctx) {
			ctx.effect(() => {
				if (typeof document === "undefined" || document.head === undefined) return undefined;
				const tag = document.createElement("style");
				tag.dataset.plugin = "dsh-opendesign-plus";
				tag.dataset.pluginCss = CSS_ID;
				tag.textContent = CSS_TEXT;
				document.head.appendChild(tag);
				return () => { if (typeof tag.remove === "function") tag.remove(); };
			}, "dsh-opendesign-plus: client styles");
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-opendesign-plus: dictionaries");
			const t = ctx.locale.bind(NS);
			const render = (props) => Card({ ...(props || {}), t: typeof props?.t === "function" ? props.t : t });
			ctx.effect(() => {
				ctx.slots.inject("settings.plugin.item", () => ctx.slots.register({
					name: "settings.plugin.item",
					key: "dsh-opendesign-plus"
				}, render));
			}, "dsh-opendesign-plus: legacy plugin card registration");
			ctx.effect(() => {
				ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
					name: "plugins.bundle.config",
					key: "dsh-opendesign-plus",
					locale: NS
				}, render));
			}, "dsh-opendesign-plus: bundle configuration registration");
			ctx.effect(() => {
				ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
					name: "sidebar.footer.action",
					id: "dsh-opendesign-plus",
					order: 2,
					label: "OpenDesign",
					locale: NS
				}, SidebarUsage));
			}, "dsh-opendesign-plus: sidebar usage widget");
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.dictionaries = { zh, en };
		return module.exports;
	}
});
