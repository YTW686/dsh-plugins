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
