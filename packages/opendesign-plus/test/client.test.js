import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

/**
 * Load the hand-authored browser bundle in a minimal module-loader sandbox and
 * register it against stub Cordis slots. No DOM and no real React: the tests
 * only need the factory contract, the slot registrations, and a pure render of
 * the sidebar widget through a tiny hook harness.
 */
const source = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");

function loadDescriptor() {
	let descriptor = null;
	const sandbox = {
		window: { __ModuleLoader__: { load(value) { descriptor = value; } } },
		console,
		setInterval,
		clearInterval,
		setTimeout,
		clearTimeout
	};
	runInContext(source, createContext(sandbox));
	assert.ok(descriptor, "client bundle never called window.__ModuleLoader__.load");
	return descriptor;
}

const descriptor = loadDescriptor();

/** Create a fresh client module with a supplied React stand-in. */
function createClient(reactImpl) {
	return descriptor.factory((name) => {
		if (name === "react") return reactImpl;
		if (name === "react/jsx-runtime") return {};
		throw new Error(`unexpected host module ${name}`);
	});
}

/** Minimal hook harness: enough for a pure render, effects are not run. */
function makeReact(initialStates = []) {
	const hooks = [];
	let cursor = 0;
	return {
		hooks,
		createElement(type, props, ...children) {
			return { type, props: props ?? {}, children };
		},
		useState(initial) {
			const index = cursor++;
			if (!(index in hooks)) hooks[index] = Object.prototype.hasOwnProperty.call(initialStates, index) ? initialStates[index] : initial;
			const set = (value) => {
				hooks[index] = typeof value === "function" ? value(hooks[index]) : value;
			};
			return [hooks[index], set];
		},
		useEffect() {
			cursor += 1;
		},
		useRef(initial) {
			const index = cursor++;
			if (!(index in hooks)) hooks[index] = { current: initial };
			return hooks[index];
		},
		useCallback(fn) {
			return fn;
		},
		render(component, props) {
			cursor = 0;
			return component(props);
		}
	};
}

/** Every visible string in a rendered node tree, depth-first. */
function textOf(node) {
	if (node === null || node === undefined || node === false) return "";
	if (typeof node === "string" || typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(textOf).join(" ");
	if (typeof node === "object" && Array.isArray(node.children)) return node.children.map(textOf).join(" ");
	return "";
}

/** All elements of one type in a rendered tree. */
function findAll(node, type, found = []) {
	if (node === null || node === undefined || typeof node !== "object") return found;
	if (Array.isArray(node)) {
		for (const child of node) findAll(child, type, found);
		return found;
	}
	if (node.type === type) found.push(node);
	for (const child of node.children ?? []) findAll(child, type, found);
	return found;
}

function mount(reactImpl) {
	const client = createClient(reactImpl);
	const registrations = [];
	const dictionaries = {};
	const ctx = {
		locale: {
			register(ns, dict) {
				dictionaries[ns] = dict;
				return () => {};
			},
			bind() {
				return (key) => dictionaries["dsh-opendesign-plus"][key];
			}
		},
		effect(fn) {
			fn();
		},
		slots: {
			inject(_name, register) {
				return register();
			},
			register(options, component) {
				registrations.push({ options, component });
				return () => {};
			}
		}
	};
	client.apply(ctx);
	return { client, registrations, dictionaries };
}

const SAMPLE_USAGE = {
	ok: true,
	source: "account",
	quota: {
		ok: true,
		source: "account",
		windows: [
			{ id: "604800", label: "7 天", used: 15000, limit: 150000, remaining: 135000, percent: 90, resetAt: null, durationSeconds: 604800 },
			{ id: "18000", label: "5 小时", used: 20000, limit: 50000, remaining: 30000, percent: 60, resetAt: Date.now() + 3600000, durationSeconds: 18000 }
		],
		plan: { id: "go", name: "Go", status: "active", currentPeriodEnd: null, daysLeft: null },
		asOf: Date.now(),
		error: null
	}
};

test("the client registers the card slots and the bottom-left sidebar widget", () => {
	const { registrations, dictionaries } = mount(makeReact());
	const names = registrations.map((entry) => entry.options.name);
	assert.deepEqual(names, ["settings.plugin.item", "plugins.bundle.config", "sidebar.footer.action"]);
	const sidebar = registrations.find((entry) => entry.options.name === "sidebar.footer.action");
	assert.equal(sidebar.options.id, "dsh-opendesign-plus");
	assert.equal(sidebar.options.order, 2);
	assert.equal(sidebar.options.label, "OpenDesign");
	assert.equal(sidebar.options.locale, "dsh-opendesign-plus");
	assert.equal(typeof sidebar.component, "function");
	// The dictionaries are complete in both languages.
	const { zh, en } = dictionaries["dsh-opendesign-plus"];
	assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
	for (const key of ["sw.title", "sw.refresh", "sw.loading", "sw.usedPct", "usage.usedPct", "usage.left", "sw.resetLabel"]) {
		assert.equal(typeof zh[key], "string", `zh is missing ${key}`);
		assert.equal(typeof en[key], "string", `en is missing ${key}`);
	}
});

/** The translate function the slot would hand a component (zh dictionary). */
function translator(dictionaries) {
	const zh = dictionaries["dsh-opendesign-plus"].zh;
	return (key) => zh[key];
}

test("the sidebar widget renders a loading line before the first response", () => {
	const { registrations, dictionaries } = mount(makeReact());
	const SidebarUsage = registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	const tree = makeReact().render(SidebarUsage, { wide: true, t: translator(dictionaries) });
	const text = textOf(tree);
	assert.match(text, /OpenDesign/);
	assert.match(text, /读取中…/);
	assert.doesNotMatch(text, /近 30 天/);
});

test("wide mode shows one row per quota window", () => {
	const react = makeReact({ 0: SAMPLE_USAGE });
	const { registrations, dictionaries } = mount(react);
	const SidebarUsage = registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	const tree = react.render(SidebarUsage, { wide: true, t: translator(dictionaries) });
	const text = textOf(tree);
	// shortest window first: the 5-hour row comes before the 7-day row
	assert.ok(text.indexOf("5 小时") !== -1);
	assert.ok(text.indexOf("5 小时") < text.indexOf("7 天"));
	assert.match(text, /已用 40%/);
	assert.match(text, /已用 10%/);
	assert.doesNotMatch(text, /剩余 \d+%/);
	// the local ledger headings/path/“no calls yet” lines are gone
	assert.doesNotMatch(text, /近 30 天|账本|调用记录|tokens/);
	// the 5-hour row carries a reset countdown, the 7-day row has none
	const when = findAll(tree, "span").filter((node) => node.props && node.props.className === "odsw-when");
	assert.equal(when.length, 1);
	assert.match(textOf(when[0]), /后重置/);
});

test("no quota data shows no ledger noise", () => {
	const noQuota = { ok: true, source: "account", quota: null };
	const react = makeReact({ 0: noQuota });
	const { registrations, dictionaries } = mount(react);
	const SidebarUsage = registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	const tree = react.render(SidebarUsage, { wide: true, t: translator(dictionaries) });
	const text = textOf(tree);
	assert.doesNotMatch(text, /近 30 天|账本|调用记录|暂无用量/);
	assert.equal(findAll(tree, "div").filter((node) => node.props && node.props.className === "odsw-row").length, 0);
});

test("a failed quota read is surfaced without a ledger line", () => {
	const failedQuota = {
		ok: true,
		source: "account",
		quota: { ok: false, source: "account", windows: [], error: "OpenDesign refused the account sign-in — sign in again" }
	};
	const react = makeReact({ 0: failedQuota });
	const { registrations, dictionaries } = mount(react);
	const SidebarUsage = registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	const tree = react.render(SidebarUsage, { wide: true, t: translator(dictionaries) });
	const text = textOf(tree);
	assert.match(text, /额度：OpenDesign refused the account sign-in/);
	assert.doesNotMatch(text, /近 30 天|账本/);
});

test("the collapsed rail renders a single badge: highest used percent, or OD", () => {
	// quota available: the 5-hour window is 40% used (60% remaining), the 7-day 10% used
	let react = makeReact({ 0: SAMPLE_USAGE });
	let mounted = mount(react);
	let SidebarUsage = mounted.registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	let tree = react.render(SidebarUsage, { wide: false, t: translator(mounted.dictionaries) });
	assert.equal(tree.props.className, "odsw-rail");
	assert.equal(textOf(tree), "40%");
	assert.match(String(tree.props.title), /5 小时/);
	// no quota: a neutral placeholder, not token counts or "0%"
	react = makeReact({ 0: { ok: true, source: "account", quota: null } });
	mounted = mount(react);
	SidebarUsage = mounted.registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	tree = react.render(SidebarUsage, { wide: false, t: translator(mounted.dictionaries) });
	assert.equal(textOf(tree), "OD");
});

test("OpenDesign quota bars use the shared used-percent convention and warn thresholds", () => {
	const usage = {
		ok: true,
		source: "account",
		quota: {
			ok: true,
			source: "account",
			windows: [
				{ id: "18000", label: "5 小时", used: 950, limit: 1000, remaining: 50, percent: 5, resetAt: null, durationSeconds: 18000, usedPercent: 95 },
				{ id: "604800", label: "7 天", used: 800, limit: 1000, remaining: 200, percent: 20, resetAt: null, durationSeconds: 604800, usedPercent: 80 }
			],
			plan: { id: "go", name: "Go", status: "active", currentPeriodEnd: null, daysLeft: null },
			asOf: Date.now(),
			error: null
		}
	};
	const react = makeReact({ 0: usage });
	const { registrations, dictionaries } = mount(react);
	const SidebarUsage = registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	const wide = react.render(SidebarUsage, { wide: true, t: translator(dictionaries) });
	const text = textOf(wide);
	assert.match(text, /已用 95%/);
	assert.match(text, /已用 80%/);
	const fills = findAll(wide, "span").filter((node) => typeof node.props?.className === "string" && node.props.className.startsWith("odsw-fill"));
	assert.deepEqual(fills.map((node) => node.props.className), ["odsw-fill crit", "odsw-fill warn"]);
	assert.deepEqual(fills.map((node) => node.props.style.width), ["95%", "80%"]);
	const rail = react.render(SidebarUsage, { wide: false, t: translator(dictionaries) });
	assert.equal(textOf(rail), "95%");
	assert.equal(rail.props.className, "odsw-rail crit");
});

test("the sidebar shows reset cards: count, nearest expiry, and a Use button", () => {
	const cards = { ok: true, count: 2, firstExpiring: { id: "c1", expiresAt: Date.parse("2026-12-20T12:00:00Z") }, cards: [] };
	// hook order: data, error, loading, stamp, forceRef, seqRef, cards, confirmReset, resetting, resetNote
	const react = makeReact({ 0: SAMPLE_USAGE, 6: cards });
	const { registrations, dictionaries } = mount(react);
	const SidebarUsage = registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	const tree = react.render(SidebarUsage, { wide: true, t: translator(dictionaries) });
	const text = textOf(tree);
	assert.match(text, /重置卡/);
	assert.match(text, /2 张/);
	assert.match(text, /最近一张 12\/20 到期/);
	const use = findAll(tree, "button").find((node) => textOf(node) === "使用");
	assert.ok(use, "Use button is missing");
	// zero cards: count is shown, no Use button
	const emptyReact = makeReact({ 0: SAMPLE_USAGE, 6: { ok: true, count: 0, firstExpiring: null, cards: [] } });
	const emptyMounted = mount(emptyReact);
	const Empty = emptyMounted.registrations.find((entry) => entry.options.name === "sidebar.footer.action").component;
	const emptyTree = emptyReact.render(Empty, { wide: true, t: translator(emptyMounted.dictionaries) });
	assert.match(textOf(emptyTree), /没有可用的重置卡/);
	assert.equal(findAll(emptyTree, "button").some((node) => textOf(node) === "使用"), false);
});

test("dictionaries have zero unused keys", () => {
	const { dictionaries } = mount(makeReact());
	const { en } = dictionaries["dsh-opendesign-plus"];
	for (const key of Object.keys(en)) {
		const referenced = source.includes(`"${key}"`);
		const interpolated = key === "filter.all" || key === "filter.on" || key === "filter.off";
		assert.ok(referenced || interpolated, `unused dictionary key "${key}" in opendesign-plus/lib/client.js`);
	}
});

test("bundle injects scoped CSS through the apply lifecycle and survives an in-place reload", () => {
	const tags = [];
	let descriptorWithDoc = null;
	const doc = {
		querySelector(sel) {
			return tags.find((tag) => sel.includes(tag.dataset.pluginCss)) ?? null;
		},
		createElement() {
			return {
				dataset: {},
				textContent: "",
				remove() {
					const index = tags.indexOf(this);
					if (index >= 0) tags.splice(index, 1);
				}
			};
		},
		head: {
			appendChild(tag) {
				tags.push(tag);
			}
		}
	};
	runInContext(source, createContext({
		window: { __ModuleLoader__: { load(value) { descriptorWithDoc = value; } } },
		document: doc,
		console,
		setInterval,
		clearInterval,
		setTimeout,
		clearTimeout
	}));
	const react = makeReact({ 0: SAMPLE_USAGE });
	const cleanups = [];
	const makeCtx = () => ({
		locale: { register: () => () => {}, bind: () => (k) => k },
		effect: (fn) => { const cleanup = fn(); if (typeof cleanup === "function") cleanups.push(cleanup); return cleanup; },
		slots: { inject: (_n, r) => r(), register: (o, c) => { regs.push({ o, c }); return () => {}; } }
	});
	const regs = [];
	const client = descriptorWithDoc.factory((name) => (name === "react" ? react : {}));
	assert.equal(tags.length, 0, "evaluating the factory must not mutate document.head");
	client.apply(makeCtx());
	assert.equal(tags.length, 1, "apply injects the stylesheet into document.head");
	assert.equal(tags[0].dataset.pluginCss, "dsh-opendesign-plus/card.css");
	assert.match(tags[0].textContent, /\.odsw-rail/);
	assert.doesNotMatch(tags[0].textContent, /input\[type=password\]/);

	// Simulate an in-place plugin update: a fresh module instance applies while
	// the previous module's <style> is still present, then the old instance is
	// disposed. The new module's own tag must remain in place.
	const firstStyleCleanup = cleanups[0];
	const reloaded = descriptorWithDoc.factory((name) => (name === "react" ? react : {}));
	reloaded.apply(makeCtx());
	assert.equal(tags.length, 2, "the new module owns and injects a fresh style tag");
	assert.match(tags[1].textContent, /\.odp-card/);
	firstStyleCleanup();
	assert.equal(tags.length, 1, "disposing the old module removes only its own style tag");
	assert.equal(tags[0].dataset.pluginCss, "dsh-opendesign-plus/card.css");
	assert.match(tags[0].textContent, /\.odsw-rail/);
	// Cleanup functions are idempotent; unloading the active module removes its
	// own stylesheet and leaves no orphaned style tag behind.
	for (const cleanup of cleanups) cleanup();
	assert.equal(tags.length, 0);

	const SidebarUsage = regs.find((r) => r.o.name === "sidebar.footer.action").c;
	const railTree = react.render(SidebarUsage, { wide: false, t: (k) => k });
	assert.equal(railTree.props.className, "odsw-rail");
	const wideTree = react.render(SidebarUsage, { wide: true, t: translator({ "dsh-opendesign-plus": client.dictionaries }) });
	assert.equal(findAll(wideTree, "style").length, 0, "styles live in document.head once, not per render");
	assert.ok(findAll(wideTree, "div").some((node) => node.props?.role === "progressbar"));
});

test("card supports summary view, empty baseURL disabled state, filters, Copy code, and Sign out", () => {
	const react = makeReact({
		0: { ok: true, baseURL: "", defaultApi: "openai-completions", showUsage: true, keyConfigured: true, accountConfigured: true, accountEmail: "a@b.c" },
		1: { ok: true, served: [{ id: "m1" }], candidates: [{ id: "m1", name: "Model 1", input: ["text", "image"], api: "openai-completions" }] },
		2: null,
		3: "",
		4: "openai-completions",
		5: true,
		6: new Set(["m1"]),
		7: new Set(["m1"]),
		8: "",
		9: "all",
		10: false,
		11: "",
		12: null,
		13: null,
		14: null,
		15: { state: "pending", userCode: "XYZ-123", url: "https://open-design.ai/activate", expiresAt: Date.now() + 300000 }
	});
	const { registrations, dictionaries } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const summary = react.render(Card, { view: "summary", t: translator(dictionaries) });
	assert.equal(typeof summary, "string");
	const full = react.render(Card, { t: translator(dictionaries) });
	const buttons = findAll(full, "button");
	const saveBtn = buttons.find((b) => textOf(b) === "保存");
	assert.equal(saveBtn.props.disabled, true, "Save disabled when baseURL is empty");
	assert.ok(buttons.some((b) => textOf(b) === "复制"), "Copy button rendered in pending login");
	assert.ok(findAll(full, "code").some((c) => textOf(c) === "XYZ-123"), "Selectable device code rendered");
});

test("the card follows the shared Account → Connection → Usage → Models layout", () => {
	const react = makeReact();
	const { registrations, dictionaries } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, { t: translator(dictionaries) });
	const titles = findAll(tree, "h3")
		.filter((node) => node.props?.className === "odp-section-title")
		.map((node) => textOf(node));
	assert.deepEqual(titles, ["OpenDesign 账号登录", "连接", "用量与额度", "模型"]);
	assert.match(textOf(tree), /正在读取模型配置…/);
	// Refresh stays available in the empty state so a failed/empty catalog can be retried.
	assert.ok(findAll(tree, "button").some((node) => textOf(node) === "刷新列表"));
});

test("connection fields give the URL room and keep protocol help under its compact select", () => {
	const react = makeReact();
	const { registrations, dictionaries } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, { t: translator(dictionaries) });
	const row = findAll(tree, "div").find((node) => node.props?.className === "odp-row odp-row-top");
	assert.ok(row, "connection row aligns multi-line field groups to the top");
	const groups = findAll(row, "label").filter((node) => typeof node.props?.className === "string" && node.props.className.includes("odp-field-group"));
	assert.equal(groups.length, 2);
	assert.match(groups[0].props.className, /odp-field-grow/);
	assert.match(groups[1].props.className, /odp-field-compact/);
	const apiLabel = groups[1];
	const hint = findAll(apiLabel, "span").find((node) => node.props?.className === "odp-hint");
	assert.ok(hint, "protocol helper text lives inside the protocol field group");
	assert.match(textOf(hint), /完整思维链/);
	assert.equal(findAll(apiLabel, "select").length, 1);
	const selectWrap = findAll(apiLabel, "div").find((node) => node.props?.className === "odp-select-wrap");
	assert.ok(selectWrap, "protocol select uses the shared centering wrapper");
	assert.equal(findAll(selectWrap, "select").length, 1);
	const rowText = textOf(row);
	assert.match(rowText, /网关地址/);
	assert.match(rowText, /默认接口协议/);
});

test("the unified card renders quota details and two-line model rows", () => {
	const now = Date.now();
	const react = makeReact({
		0: { ok: true, baseURL: "https://amr-link.open-design.ai/v1", defaultApi: "openai-completions", showUsage: true, keyConfigured: true, accountConfigured: true, accountEmail: "a@b.c" },
		1: {
			ok: true,
			modelSource: "catalog",
			served: [{ id: "m1" }],
			configured: [{ id: "m1" }],
			candidates: [
				{ id: "m1", name: "Model 1", api: "openai-completions", contextWindow: 128000, maxTokens: 8192, input: ["text", "image"], reasoning: true, creditMultiplier: 2, tierAvailability: { go: { available: true } } },
				{ id: "m2", name: "Model 2", api: "anthropic-messages", input: ["text"] }
			],
			media: [{ id: "img" }]
		},
		2: {
			ok: true,
			showUsage: true,
			quota: {
				ok: true,
				windows: [{ id: "5h", label: "5 小时", percent: 40, remaining: 60, limit: 100, resetAt: now + 3600000 }],
				plan: { name: "Go", daysLeft: 3 },
				asOf: now
			}
		},
		6: new Set(["m1"]),
		7: new Set(["m1"])
	});
	const { registrations, dictionaries } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, { t: translator(dictionaries) });
	const text = textOf(tree);
	assert.match(text, /1 个模型已启用/);
	assert.match(text, /当前仅提供所选模型/);
	assert.match(text, /已用 60%/);
	assert.match(text, /剩余 60 \/ 100 积分/);
	const rows = findAll(tree, "label").filter((node) => node.props?.className === "odp-cand");
	assert.equal(rows.length, 2);
	const firstRow = textOf(rows[0]);
	assert.match(firstRow, /Model 1/);
	assert.match(firstRow, /m1 · 128K 上下文 · 8K 输出 · 图文 · 推理 · Chat · 2× 额度倍率 · 可用套餐：go/);
});

test("model rows hide redundant ids, compact token counts, and use shared wording", () => {
	const react = makeReact({
		0: { ok: true, baseURL: "https://amr-link.open-design.ai/v1", defaultApi: "openai-completions", showUsage: true, keyConfigured: true, accountConfigured: true, accountEmail: "a@b.c" },
		1: {
			ok: true,
			modelSource: "selected",
			served: [{ id: "deepseek-v4-flash" }],
			configured: [{ id: "deepseek-v4-flash" }],
			candidates: [
				{ id: "deepseek-v4-flash", name: "DeepSeek V4 Flash", api: "anthropic-messages", contextWindow: 1048576, maxTokens: 32000, input: ["text"], reasoning: false }
			]
		},
		6: new Set(["deepseek-v4-flash"]),
		7: new Set(["deepseek-v4-flash"])
	});
	const { registrations, dictionaries } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, { t: translator(dictionaries) });
	const desc = findAll(tree, "div").find((node) => node.props?.className === "odp-cand-desc");
	assert.ok(desc);
	assert.equal(textOf(desc), "1M 上下文 · 32K 输出 · Messages");
	assert.doesNotMatch(textOf(desc), /deepseek-v4-flash/);
	const text = textOf(tree);
	assert.match(text, /已选 1 \/ 1/);
	const search = findAll(tree, "input").find((node) => node.props?.type === "search");
	assert.equal(search.props.placeholder, "搜索模型");
});

test("the card surfaces duplicate routes and availability-check cleanup", () => {
	const conflict = {
		provider: "opendesign",
		settingsNs: "llm-pi-ai",
		settingsPath: ["providers", "opendesign"],
		modelCount: 2,
		removable: true
	};
	const react = makeReact({
		22: { ok: false, text: "以下模型网关仍在列出，但提供方已不再提供：m1（已检查 1 个 · 10 ms）" },
		23: ["m1"],
		24: [conflict]
	});
	const { registrations, dictionaries } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, { t: translator(dictionaries) });
	const text = textOf(tree);
	assert.match(text, /模型重复了/);
	assert.match(text, /检测到 opendesign（llm-pi-ai）也在配置 OpenDesign/);
	assert.match(text, /（2 个模型）/);
	assert.match(text, /以下模型网关仍在列出/);
	assert.match(text, /移除这些模型并保存/);
	const buttons = findAll(tree, "button");
	assert.ok(buttons.some((node) => textOf(node) === "删掉 opendesign"));
	assert.ok(buttons.some((node) => textOf(node) === "移除这些模型并保存"));
	assert.ok(buttons.some((node) => textOf(node) === "检查模型可用性"));
	const rows = findAll(tree, "div").map((node) => node.props?.className).filter((name) => typeof name === "string");
	assert.ok(rows.includes("odp-line odp-warn"));
	assert.ok(rows.includes("odp-line odp-err"));
});

test("the account badge reports the runtime key, not just the stored account", () => {
	const react = makeReact({
		0: { ok: true, baseURL: "https://amr-link.open-design.ai/v1", defaultApi: "openai-completions", showUsage: true, keyConfigured: false, accountConfigured: true, accountEmail: "a@b.c" }
	});
	const { registrations, dictionaries } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, { t: translator(dictionaries) });
	const text = textOf(tree);
	assert.match(text, /尚未登录/);
	assert.doesNotMatch(text, /已登录可用/);
});
