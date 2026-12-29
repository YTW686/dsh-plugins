import assert from "node:assert/strict";
import test from "node:test";

import { apply } from "../lib/index.js";

const realFetch = globalThis.fetch;

function response() {
	return { statusCode: 200, text: "", setHeader() {}, end(body = "") { this.text = body; } };
}

function post(handler, body = {}) {
	const payload = Buffer.from(JSON.stringify(body));
	const req = {
		method: "POST",
		url: "/",
		headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
		on(event, fn) {
			if (event === "data") fn(payload);
			if (event === "end") fn();
		}
	};
	const res = response();
	return handler(req, res).then(() => ({ status: res.statusCode, body: JSON.parse(res.text) }));
}

function get(handler, url = "/") {
	const res = response();
	return Promise.resolve(handler({ method: "GET", url, headers: {} }, res)).then(() => ({ status: res.statusCode, body: JSON.parse(res.text) }));
}

function mount(routes, credentials, settings) {
	let adapter = null;
	const ctx = {
		settings: {
			describe: () => [
				{ ns: "locale", value: { preference: "en" } },
				{ ns: "dsh-opendesign-plus", value: settings }
			],
			configure: () => () => {},
			register: () => ({ get: () => ({ ...settings }) }),
			get: (ns) => ns === "locale" ? { preference: "en" } : settings,
			update: async (_ns, patch) => { Object.assign(settings, patch); }
		},
		effect: (fn) => { fn(); },
		get: (name) => name === "credentials" ? {
			resolve: async (ref) => credentials.has(ref) ? { value: credentials.get(ref) } : undefined,
			set: async (ref, value) => { credentials.set(ref, value); },
			unset: async (ref) => { credentials.delete(ref); }
		} : undefined,
		logger: { warn: () => {}, error: () => {}, info: () => {} },
		webServer: { register: (route) => { routes.set(route.path, route.handler); }, tapIndex: () => {} },
		llm: { listConfigurableProviders: () => [], registerAdapter: (_list, value) => { adapter = value; return { replace: () => {} }; } }
	};
	apply(ctx, settings);
	return adapter;
}

test("switching regions swaps gateway, catalog, usage and metadata while keeping credential slots isolated", async () => {
	const routes = new Map();
	const credentials = new Map([
		["OPENDESIGN_CONTROL_KEY", "ctrl-global"],
		["OPENDESIGN_RUNTIME_KEY", "rt-global"],
		["OPENDESIGN_CN_CONTROL_KEY", "ctrl-cn"],
		["OPENDESIGN_CN_RUNTIME_KEY", "rt-cn"]
	]);
	const settings = {
		showUsage: true,
		accountEmail: "global@example.com",
		workspaceId: "ws-global",
		cnAccountEmail: "cn@example.com",
		cnWorkspaceId: "ws-cn"
	};
	const calls = [];
	globalThis.fetch = async (url) => {
		const href = String(url);
		calls.push(href);
		if (href === "https://amr-link.open-design.ai/v1/models") {
			return { ok: true, status: 200, json: async () => ({ data: [{ id: "global-model", name: "Global Model" }] }) };
		}
		if (href === "https://api.opendesign.cn/v1/models") {
			return { ok: true, status: 200, json: async () => ({ data: [{ id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash 1214" }] }) };
		}
		if (href === "https://open-design.ai/pricing/plans.json") {
			return { ok: true, status: 200, json: async () => ({ models: [{ id: "global-model", name: "Global Model", kind: "text" }], plans: [] }) };
		}
		if (href === "https://api.opendesign.cn/api/v1/public/cn/go-plans") {
			return { ok: true, status: 200, json: async () => ({ plans: [{ tier: "go", models: [{ slug: "deepseek-v4-1-flash", name: "DeepSeek V4.1 Flash 1214", type: "llm" }] }] }) };
		}
		if (href.includes("amr-api.open-design.ai") && href.includes("/workspaces/ws-global/billing/preflight")) {
			return { ok: true, status: 200, json: async () => ({ codingPlan: { tier: "go", windows: [{ durationSeconds: 18000, usedCredits: "10", limitCredits: "100", remainingCredits: "90" }] } }) };
		}
		if (href.includes("api.opendesign.cn/api/v1/workspaces/ws-cn/billing/preflight")) {
			return { ok: true, status: 200, json: async () => ({ codingPlan: { tier: "go", windows: [{ durationSeconds: 18000, usedCredits: "80", limitCredits: "100", remainingCredits: "20" }] } }) };
		}
		if (href.endsWith("/billing/summary")) return { ok: true, status: 200, json: async () => ({ membershipTier: "go" }) };
		return { ok: false, status: 404, json: async () => ({ error: "not stubbed: " + href }) };
	};
	try {
		const adapter = mount(routes, credentials, settings);
		await new Promise((resolve) => setTimeout(resolve, 40));
		let cfg = await get(routes.get("/dsh-opendesign-plus/config"));
		assert.equal(cfg.body.region, "global");
		assert.equal(cfg.body.baseURL, "https://amr-link.open-design.ai/v1");
		assert.equal(cfg.body.apiKeyEnv, "OPENDESIGN_RUNTIME_KEY");
		assert.equal(cfg.body.accountEmail, "global@example.com");
		assert.equal(cfg.body.workspaceId, "ws-global");
		assert.equal(cfg.body.keyConfigured, true);
		assert.equal(cfg.body.accountConfigured, true);
		let info = await get(routes.get("/dsh-opendesign-plus/models-info"));
		assert.equal(info.body.region, "global");
		assert.deepEqual(info.body.candidates.map((row) => row.id), ["global-model"]);
		assert.deepEqual((await adapter.listModels("opendesign-plus")).map((row) => row.id), ["global-model"]);
		let usage = await get(routes.get("/dsh-opendesign-plus/usage"), "/dsh-opendesign-plus/usage?force=1");
		assert.equal(usage.body.region, "global");
		assert.equal(usage.body.quota.windows[0].used, 10);

		// Switch to the domestic region: default gateway, CN runtime ref, CN metadata/catalog/usage.
		let switched = await post(routes.get("/dsh-opendesign-plus/config"), { region: "cn" });
		assert.equal(switched.status, 200);
		assert.equal(switched.body.region, "cn");
		assert.equal(switched.body.baseURL, "https://api.opendesign.cn/v1");
		assert.equal(switched.body.apiKeyEnv, "OPENDESIGN_CN_RUNTIME_KEY");
		assert.equal(switched.body.accountEmail, "cn@example.com");
		assert.equal(switched.body.workspaceId, "ws-cn");
		assert.equal(switched.body.keyConfigured, true);
		assert.equal(switched.body.accountConfigured, true);
		assert.equal(settings.region, "cn");
		assert.equal(settings.globalBaseURL, "https://amr-link.open-design.ai/v1");
		assert.equal(settings.accountEmail, "global@example.com");
		await new Promise((resolve) => setTimeout(resolve, 40));
		info = await get(routes.get("/dsh-opendesign-plus/models-info"));
		assert.equal(info.body.region, "cn");
		assert.deepEqual(info.body.candidates.map((row) => row.id), ["deepseek-v4.1-flash"]);
		assert.equal(info.body.candidates[0].name, "DeepSeek V4.1 Flash 1214");
		assert.equal(info.body.candidates[0].tierAvailability.go.available, true);
		assert.deepEqual((await adapter.listModels("opendesign-plus")).map((row) => row.id), ["deepseek-v4.1-flash"]);
		const applied = await post(routes.get("/dsh-opendesign-plus/models-apply"), { ids: ["deepseek-v4.1-flash"] });
		assert.equal(applied.status, 200);
		assert.equal(applied.body.region, "cn");
		assert.deepEqual(settings.cnModels.map((row) => row.id), ["deepseek-v4.1-flash"]);
		assert.equal(settings.cnModelSource, "selected");
		assert.deepEqual(settings.models, undefined);
		usage = await get(routes.get("/dsh-opendesign-plus/usage"), "/dsh-opendesign-plus/usage?force=1");
		assert.equal(usage.body.region, "cn");
		assert.equal(usage.body.quota.windows[0].used, 80);
		assert.ok(calls.some((url) => url.includes("api.opendesign.cn/api/v1/workspaces/ws-cn/billing/preflight")));
		assert.equal(calls.some((url) => url.includes("amr-api.open-design.ai") && url.includes("ws-cn")), false);

		// Switching back restores the global slot; logging out global leaves CN intact.
		switched = await post(routes.get("/dsh-opendesign-plus/config"), { region: "global" });
		assert.equal(switched.body.region, "global");
		assert.equal(switched.body.baseURL, "https://amr-link.open-design.ai/v1");
		assert.equal(switched.body.accountEmail, "global@example.com");
		const out = await post(routes.get("/dsh-opendesign-plus/logout"), {});
		assert.equal(out.status, 200);
		assert.equal(out.body.region, "global");
		assert.equal(credentials.has("OPENDESIGN_CONTROL_KEY"), false);
		assert.equal(credentials.has("OPENDESIGN_RUNTIME_KEY"), false);
		assert.equal(credentials.get("OPENDESIGN_CN_CONTROL_KEY"), "ctrl-cn");
		assert.equal(credentials.get("OPENDESIGN_CN_RUNTIME_KEY"), "rt-cn");
		assert.equal(settings.accountEmail, "");
		assert.equal(settings.cnAccountEmail, "cn@example.com");
		switched = await post(routes.get("/dsh-opendesign-plus/config"), { region: "cn" });
		assert.equal(switched.body.region, "cn");
		assert.equal(switched.body.accountEmail, "cn@example.com");
		assert.equal(switched.body.accountConfigured, true);
		assert.equal(switched.body.keyConfigured, true);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("domestic device sign-in stores only the CN credential slot and metadata", async () => {
	const routes = new Map();
	const credentials = new Map();
	const settings = { region: "cn", baseURL: "https://api.opendesign.cn/v1", accountEmail: "global@example.com", workspaceId: "ws-global", showUsage: true };
	const calls = [];
	globalThis.fetch = async (url, init) => {
		const href = String(url);
		calls.push({ href, method: init?.method ?? "GET" });
		if (href === "https://api.opendesign.cn/api/v1/cli/device-authorizations") {
			return { ok: true, status: 201, json: async () => ({ deviceId: "dev_cn", deviceSecret: "sec_cn", userCode: "CN1234", activationUrl: "https://go.opendesign.cn/cloud/cli/activate?deviceId=dev_cn&userCode=CN1234", expiresAt: new Date(Date.now() + 60000).toISOString(), pollIntervalSeconds: 1 }) };
		}
		if (href === "https://api.opendesign.cn/api/v1/cli/device-authorizations/dev_cn/token") {
			return { ok: true, status: 200, json: async () => ({ status: "approved", controlKey: "ctrl-cn-new", runtimeKey: "rt-cn-new", user: { id: "u-cn", email: "cn-user@example.com" } }) };
		}
		if (href === "https://api.opendesign.cn/api/v1/workspaces/current") {
			return { ok: true, status: 200, json: async () => ({ activeWorkspaceId: "ws-cn-new" }) };
		}
		if (href === "https://api.opendesign.cn/v1/models") return { ok: true, status: 200, json: async () => ({ data: [] }) };
		if (href === "https://api.opendesign.cn/api/v1/public/cn/go-plans") return { ok: true, status: 200, json: async () => ({ plans: [] }) };
		return { ok: false, status: 404, json: async () => ({ error: "not stubbed: " + href }) };
	};
	try {
		mount(routes, credentials, settings);
		await new Promise((resolve) => setTimeout(resolve, 30));
		const started = await post(routes.get("/dsh-opendesign-plus/login/start"), {});
		assert.equal(started.status, 200);
		assert.equal(started.body.state, "pending");
		assert.equal(started.body.region, "cn");
		assert.match(started.body.url, /^https:\/\/go\.opendesign\.cn\//);
		await new Promise((resolve) => setTimeout(resolve, 1150));
		const status = await get(routes.get("/dsh-opendesign-plus/login/status"));
		assert.equal(status.body.state, "approved", JSON.stringify({ calls, status: status.body, settings }));
		assert.equal(status.body.region, "cn");
		assert.equal(status.body.accountEmail, "cn-user@example.com");
		assert.equal(status.body.controlKeyRef, "OPENDESIGN_CN_CONTROL_KEY");
		assert.equal(credentials.get("OPENDESIGN_CN_CONTROL_KEY"), "ctrl-cn-new");
		assert.equal(credentials.get("OPENDESIGN_CN_RUNTIME_KEY"), "rt-cn-new");
		assert.equal(credentials.has("OPENDESIGN_CONTROL_KEY"), false);
		assert.equal(credentials.has("OPENDESIGN_RUNTIME_KEY"), false);
		assert.equal(settings.cnAccountEmail, "cn-user@example.com");
		assert.equal(settings.cnWorkspaceId, "ws-cn-new");
		assert.equal(settings.accountEmail, "global@example.com");
		assert.equal(settings.workspaceId, "ws-global");
		assert.ok(calls.some((call) => call.href === "https://api.opendesign.cn/api/v1/cli/device-authorizations" && call.method === "POST"));
		assert.equal(calls.some((call) => call.href.includes("open-design.ai")), false);
	} finally {
		globalThis.fetch = realFetch;
	}
});
