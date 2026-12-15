import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const source = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");

function loadBundle() {
	let descriptor = null;
	const tags = [];
	const sandbox = {
		window: {
			__ModuleLoader__: { load(value) { descriptor = value; } },
			setInterval,
			clearInterval,
			setTimeout,
			clearTimeout,
			open: () => ({})
		},
		document: {
			visibilityState: "visible",
			querySelector: () => null,
			createElement: () => ({ dataset: {}, textContent: "" }),
			head: { appendChild: (el) => tags.push(el) }
		},
		console,
		setInterval,
		clearInterval,
		setTimeout,
		clearTimeout
	};
	runInContext(source, createContext(sandbox));
	assert.ok(descriptor, "bundle must call window.__ModuleLoader__.load");
	return { descriptor, tags };
}

function makeReact(initialStates = {}) {
	const hooks = [];
	let cursor = 0;
	const api = {
		hooks,
		createElement(type, props, ...children) {
			return { type, props: { ...(props ?? {}), ...(children.length > 0 ? { children } : {}) } };
		},
		useState(initial) {
			const idx = cursor++;
			if (!(idx in hooks)) hooks[idx] = Object.prototype.hasOwnProperty.call(initialStates, idx) ? initialStates[idx] : initial;
			const set = (v) => { hooks[idx] = typeof v === "function" ? v(hooks[idx]) : v; };
			return [hooks[idx], set];
		},
		useEffect() { cursor += 1; },
		useRef(initial) {
			const idx = cursor++;
			if (!(idx in hooks)) hooks[idx] = { current: initial };
			return hooks[idx];
		},
		useCallback(fn) { return fn; },
		render(Component, props) {
			cursor = 0;
			return Component(props);
		}
	};
	return api;
}

function mount(reactImpl) {
	const { descriptor, tags } = loadBundle();
	const client = descriptor.factory((name) => {
		if (name === "react") return reactImpl;
		if (name === "react/jsx-runtime") return {
			jsx: (type, props) => ({ type, props: props ?? {} }),
			jsxs: (type, props) => ({ type, props: props ?? {} })
		};
		throw new Error(`unexpected module ${name}`);
	});
	const registrations = [];
	const dictionaries = {};
	client.apply({
		locale: {
			register(ns, dict) { dictionaries[ns] = dict; return () => {}; },
			bind: (ns) => (key, params) => {
				let str = dictionaries[ns].en[key] ?? key;
				if (params) {
					for (const [k, v] of Object.entries(params)) str = str.replaceAll(`{${k}}`, String(v));
				}
				return str;
			}
		},
		effect: (fn) => fn(),
		slots: {
			inject: (_name, register) => register(),
			register: (options, component) => { registrations.push({ options, component }); return () => {}; }
		}
	});
	return { client, registrations, dictionaries, tags };
}

test("commandcode-plus client bundle uses ccgp-/ccgw- CSS classes (zero ocgp- collision) and aligned non-dead dictionaries", () => {
	assert.doesNotMatch(source, /ocgp-/, "must not share .ocgp- CSS or DOM IDs with opencode-go-plus");
	assert.doesNotMatch(source, /ocgw-/, "must not share .ocgw- CSS classes with opencode-go-plus");
	assert.doesNotMatch(source, /t\("test\.api\.alpha"\)/, "double t() bug on alpha label must stay fixed");

	const { dictionaries, registrations, tags } = mount(makeReact());
	assert.equal(tags.length, 1);
	assert.equal(tags[0].dataset.pluginCss, "dsh-commandcode-plus/card.css");

	const { zh, en } = dictionaries["dsh-commandcode-plus"];
	assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());

	// Verify every dictionary key is actually referenced in client.js.
	for (const key of Object.keys(zh)) {
		const referenced = source.includes(`"${key}"`) || key.startsWith("widget.");
		assert.equal(referenced, true, `unused dictionary key: ${key}`);
	}

	const sidebar = registrations.find((r) => r.options.name === "sidebar.footer.action");
	assert.equal(sidebar.options.order, 1);
});

test("collapsed sidebar rail handles null usage percent without showing 0%, and guards missing props", () => {
	const react = makeReact();
	const { registrations } = mount(react);
	const UsageWidget = registrations.find((r) => r.options.name === "sidebar.footer.action").component;

	// Null props + wide: false -> safe, and title has no "0%".
	const rail = react.render(UsageWidget, undefined);
	assert.equal(rail.props.className, "ccgw-rail");
	assert.equal(rail.props.title, "Command Code");
	assert.equal(rail.props["aria-label"], "Command Code");
	assert.equal(rail.props.children, "CC");
});

test("the card follows the shared Account → Connection → Usage → Models layout", () => {
	const react = makeReact();
	const { registrations } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, {});
	const titles = [];
	const walk = (node) => {
		if (node === null || node === undefined || typeof node !== "object") return;
		if (Array.isArray(node)) { for (const child of node) walk(child); return; }
		const className = node.props?.className;
		if (node.type === "h3" && typeof className === "string" && className.split(" ").includes("ccgp-section-title")) {
			titles.push(node.props.children);
		}
		walk(node.props?.children);
	};
	walk(tree);
	assert.deepEqual(titles, [
		"Account sign-in (Command Code Studio)",
		"Connection",
		"Usage and quota",
		"Models"
	]);
});

test("the card renders inline quota rows and the shared usage refresh control", () => {
	const react = makeReact({
		30: true,
		33: {
			ok: true,
			plan: { name: "Go", daysLeft: 5, currentPeriodEnd: Date.now() + 86400000 },
			credits: { hasCredits: true, usagePercent: 42 },
			windows: [{ id: "fiveHour", label: "5h", percent: 30, resetAt: Date.now() + 3600000 }]
		}
	});
	const { registrations } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, {});
	const classes = [];
	const strings = [];
	const progress = [];
	const walk = (node) => {
		if (node === null || node === undefined || typeof node !== "object") return;
		if (Array.isArray(node)) { for (const child of node) walk(child); return; }
		if (typeof node.props?.className === "string") classes.push(node.props.className);
		if (node.props?.role === "progressbar") progress.push(node);
		if (typeof node.props?.children === "string") strings.push(node.props.children);
		walk(node.props?.children);
	};
	walk(tree);
	assert.ok(classes.includes("ccgp-usage"));
	assert.equal(classes.filter((name) => name === "ccgp-window").length, 2);
	assert.equal(progress.length, 2);
	const text = strings.join(" | ");
	assert.match(text, /Go · 5d left/);
	assert.match(text, /Monthly/);
	assert.match(text, /42% used/);
	assert.match(text, /5-hour window/);
	assert.match(text, /30% used/);
	assert.match(text, /Refresh usage/);
});

test("model rows share compact token counts, reasoning and short protocol labels", () => {
	const react = makeReact({
		0: { ok: true, configured: 1, fromCatalog: true, plan: null, models: ["m1"] },
		9: [{
			id: "m1",
			name: "Model 1",
			api: "openai-completions",
			contextWindow: 1000000,
			maxTokens: 128000,
			input: ["text", "image"],
			reasoning: true,
			enabled: true
		}],
		10: new Set(["m1"]),
		11: new Set(["m1"])
	});
	const { registrations } = mount(react);
	const Card = registrations.find((entry) => entry.options.name === "plugins.bundle.config").component;
	const tree = react.render(Card, {});
	let desc = null;
	const collect = (node, out) => {
		if (node === null || node === undefined) return;
		if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return; }
		if (Array.isArray(node)) { for (const child of node) collect(child, out); return; }
		if (typeof node === "object") {
			if (node.props?.className === "ccgp-cand-desc" && desc === null) desc = node;
			collect(node.props?.children, out);
		}
	};
	const findDesc = (node) => {
		if (node === null || typeof node !== "object") return null;
		if (Array.isArray(node)) { for (const child of node) { const hit = findDesc(child); if (hit) return hit; } return null; }
		if (node.props?.className === "ccgp-cand-desc") return node;
		return findDesc(node.props?.children);
	};
	desc = findDesc(tree);
	assert.ok(desc);
	const text = [];
	collect(desc.props.children, text);
	assert.equal(text.join(""), "m1 · 1M context · 128K output · Image · Reasoning · Chat");
});
