import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

function fakeTimers() {
	let now = 0;
	let nextId = 1;
	const tasks = new Map();
	const setT = (fn, ms = 0) => { const id = nextId++; tasks.set(id, { fn, time: now + Math.max(0, ms), every: null }); return id; };
	const setI = (fn, ms = 0) => { const every = Math.max(1, ms); const id = nextId++; tasks.set(id, { fn, time: now + every, every }); return id; };
	const clear = (id) => { tasks.delete(id); };
	return {
		setTimeout: setT, clearTimeout: clear, setInterval: setI, clearInterval: clear,
		tick(ms) {
			now += ms;
			for (let guard = 0; guard < 1000; guard++) {
				let next = null;
				for (const [id, task] of tasks) {
					if (task.time <= now && (next === null || task.time < next.task.time)) next = { id, task };
				}
				if (next === null) break;
				if (next.task.every !== null) next.task.time = now + next.task.every;
				else tasks.delete(next.id);
				next.task.fn();
			}
		}
	};
}

function liveReact() {
	const hooks = [];
	let cursor = 0;
	let queued = false;
	let renderCard = null;
	let rendering = false;
	const schedule = () => {
		if (queued || rendering) return;
		queued = true;
		queueMicrotask(() => { queued = false; if (renderCard !== null) renderCard(); });
	};
	const react = {
		hooks,
		createElement(type, props, ...children) { return { type, props: { ...(props ?? {}), ...(children.length > 0 ? { children } : {}) } }; },
		useState(initial) {
			const index = cursor++;
			if (!(index in hooks)) hooks[index] = initial;
			const set = (value) => {
				const next = typeof value === "function" ? value(hooks[index]) : value;
				if (!Object.is(next, hooks[index])) { hooks[index] = next; schedule(); }
			};
			return [hooks[index], set];
		},
		useRef(initial) { const index = cursor++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index]; },
		useCallback(fn) { return fn; },
		useEffect(fn, deps) {
			const index = cursor++;
			const previous = hooks[index];
			let changed = previous === undefined;
			if (previous !== undefined && deps !== undefined && previous.deps !== undefined) {
				changed = deps.length !== previous.deps.length || deps.some((value, i) => !Object.is(value, previous.deps[i]));
			}
			hooks[index] = { fn, deps, cleanup: previous?.cleanup, pending: changed };
		},
		render(Component, props) {
			renderCard = () => this.render(Component, props);
			rendering = true;
			cursor = 0;
			const tree = Component(props);
			rendering = false;
			for (const hook of hooks) {
				if (hook && typeof hook.fn === "function" && hook.pending === true) {
					hook.pending = false;
					if (typeof hook.cleanup === "function") hook.cleanup();
					hook.cleanup = hook.fn();
				}
			}
			return tree;
		}
	};
	return react;
}

function textOf(node) {
	if (node === null || node === undefined || node === false) return "";
	if (typeof node === "string" || typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(textOf).join(" ");
	if (typeof node === "object") return textOf(node.children ?? node.props?.children);
	return "";
}

function findAll(node, type, found = []) {
	if (node === null || node === undefined || typeof node !== "object") return found;
	if (Array.isArray(node)) { for (const child of node) findAll(child, type, found); return found; }
	if (node.type === type) found.push(node);
	for (const value of Object.values(node.props ?? {})) findAll(value, type, found);
	for (const child of node.children ?? []) findAll(child, type, found);
	return found;
}

const flush = async () => {
	for (let i = 0; i < 16; i++) await Promise.resolve();
	await new Promise((resolve) => setImmediate(resolve));
	for (let i = 0; i < 16; i++) await Promise.resolve();
};

test("OpenCode GO approval survives a slow initial status request and refreshes immediately", async () => {
	const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
	const timers = fakeTimers();
	const react = liveReact();
	let phase = "idle";
	let releaseInitialStatus = null;
	const initialStatusGate = new Promise((resolve) => { releaseInitialStatus = resolve; });
	const config = () => ({
		ok: true,
		baseURL: "https://opencode.ai/zen/go",
		apiKeyEnv: "OPENCODE_GO_API_KEY",
		signedIn: phase === "approved",
		keyConfigured: false,
		gatewayOfficial: true,
		workspaceId: phase === "approved" ? "w1" : null,
		workspaceName: phase === "approved" ? "Personal" : null,
		modelSource: "selected",
		showUsage: true
	});
	const info = () => ({
		ok: true, provider: "opencode-go-plus", configured: 0, models: [], modelSource: "selected",
		fromCatalog: false, candidates: [], stale: [], undocumented: [], conflicts: [], via: "https://example.test/v1/models"
	});
	const status = () => phase === "approved"
		? { ok: true, state: "approved", signedIn: true, keyConfigured: false, gatewayOfficial: true, workspaceId: "w1", workspaceName: "Personal" }
		: { ok: true, state: phase, signedIn: false, keyConfigured: false, gatewayOfficial: true };
	const reply = (body) => ({ ok: true, status: 200, json: async () => body });
	let statusCalls = 0;
	const fetchImpl = async (url, init) => {
		const path = String(url).split("?")[0];
		const method = init && init.method ? init.method : "GET";
		if (path.endsWith("/config")) return reply(config());
		if (path.endsWith("/models-info")) return reply(info());
		if (path.endsWith("/usage")) return reply({ ok: true, windows: [] });
		if (path.endsWith("/login/status")) {
			statusCalls += 1;
			if (statusCalls === 1) await initialStatusGate;
			return reply(status());
		}
		if (path.endsWith("/login/start")) {
			phase = "pending";
			return reply({
				ok: true, state: "pending", userCode: "ABCD-EFGH", url: "https://opencode.ai/console/device",
				expiresAt: Date.now() + 600000, signedIn: false, keyConfigured: false, gatewayOfficial: true
			});
		}
		throw new Error(`unexpected fetch ${method} ${url}`);
	};
	let registration = null;
	const tags = [];
	vm.runInNewContext(source, {
		window: { __ModuleLoader__: { load(value) { registration = value; } }, open() { return null; }, addEventListener() {}, removeEventListener() {} },
		document: {
			visibilityState: "visible",
			querySelector() { return null; },
			createElement() { return { dataset: {}, textContent: "" }; },
			head: { appendChild(tag) { tags.push(tag); } }
		},
		fetch: fetchImpl,
		console,
		setInterval: timers.setInterval,
		clearInterval: timers.clearInterval,
		setTimeout: timers.setTimeout,
		clearTimeout: timers.clearTimeout
	});
	const makeJsx = (type, props) => ({ type, props: props ?? {} });
	const plugin = registration.factory((name) => name === "react" ? react : { jsx: makeJsx, jsxs: makeJsx });
	const regs = [];
	plugin.apply({
		effect: (fn) => fn(),
		locale: { register: () => () => {}, bind: () => (key) => plugin.dictionaries.en[key] },
		slots: { inject: (_name, register) => register(), register: (options, component) => { regs.push({ options, component }); return () => {}; } }
	});
	const en = plugin.dictionaries.en;
	const t = (key, params) => {
		let text = en[key] ?? key;
		if (params) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, String(value));
		return text;
	};
	const Card = regs.find((entry) => entry.options.name === "plugins.bundle.config").component;
	react.render(Card, { t });
	await flush();
	let tree = react.render(Card, { t });
	const loginButton = findAll(tree, "button").find((node) => textOf(node) === en["login.start"]);
	assert.ok(loginButton, "initial anonymous card offers login");
	await loginButton.props.onClick();
	await flush();
	assert.match(textOf(react.render(Card, { t })), /ABCD-EFGH/);
	releaseInitialStatus();
	await flush();
	assert.match(textOf(react.render(Card, { t })), /ABCD-EFGH/, "stale initial login status cannot erase pending state");
	assert.ok(findAll(react.render(Card, { t }), "button").some((node) => textOf(node) === en["login.cancel"]), "polling remains active while pending");
	phase = "approved";
	timers.tick(1500);
	await flush();
	const signedInText = textOf(react.render(Card, { t }));
	assert.match(signedInText, /Current workspace: Personal/);
	assert.match(signedInText, /Signed in/);
	assert.doesNotMatch(signedInText, /Not signed in|ABCD-EFGH/);
});
