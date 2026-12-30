import assert from "node:assert/strict";
import test from "node:test";

import { apply } from "../lib/index.js";
import { LEGACY_CONTROL_REF, LEGACY_CN_CONTROL_REF, LEGACY_CN_RUNTIME_REF, LEGACY_RUNTIME_REF, refsForAccount } from "../lib/accounts.js";

const NS = "dsh-opendesign-plus";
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
	return Promise.resolve(handler(req, res)).then(() => ({ status: res.statusCode, body: JSON.parse(res.text) }));
}

function get(handler, url = "/") {
	const res = response();
	return Promise.resolve(handler({ method: "GET", url, headers: {} }, res)).then(() => ({ status: res.statusCode, body: JSON.parse(res.text) }));
}

function mount(routes, credentials, settings, extra = {}) {
	let adapter = null;
	const settingsData = { locale: { preference: "en" }, [NS]: settings };
	const ctx = {
		settings: {
			describe: () => Object.entries(settingsData).map(([ns, value]) => ({ ns, value })),
			get: (ns) => settingsData[ns],
			configure: () => () => {},
			register: (ns, Config) => ({ get: () => Config(settingsData[ns]) }),
			update: async (ns, patch) => { Object.assign(settingsData[ns], patch); }
		},
		effect: (fn) => { fn(); },
		get: (name) => name === "credentials" ? {
			resolve: async (ref) => credentials.has(ref) ? { value: credentials.get(ref) } : undefined,
			set: async (ref, value) => { credentials.set(ref, value); },
			unset: async (ref) => { credentials.delete(ref); }
		} : undefined,
		logger: { warn: () => {}, error: () => {}, info: () => {} },
		webServer: { register: (route) => { routes.set(route.path, route.handler); }, tapIndex: () => {} },
		llm: { listConfigurableProviders: () => [], registerAdapter: (_list, value) => { adapter = value; return { replace: () => {} }; } },
		...(extra.commands === undefined ? {} : { commands: extra.commands })
	};
	apply(ctx, settings);
	return { adapter, settingsData };
}

function poolSettings() {
	const gA = refsForAccount("acc_g_a");
	const gB = refsForAccount("acc_g_b");
	const cA = refsForAccount("acc_cn_a", "cn");
	const cB = refsForAccount("acc_cn_b", "cn");
	return {
		region: "global",
		showUsage: true,
		accountsInitialized: true,
		routingMode: "manual",
		activeAccountId: "acc_g_b",
		accountEmail: "global-a@example.com",
		workspaceId: "ws-ga",
		accounts: [
			{ id: "acc_g_a", label: "Global A", email: "global-a@example.com", uid: "uid-ga", workspaceId: "ws-ga", enabled: true, ...gA, addedAt: 1 },
			{ id: "acc_g_b", label: "Global B", email: "global-b@example.com", uid: "uid-gb", workspaceId: "ws-gb", enabled: true, ...gB, addedAt: 2 }
		],
		cnAccountsInitialized: true,
		cnRoutingMode: "manual",
		cnActiveAccountId: "acc_cn_b",
		cnAccountEmail: "cn-a@example.com",
		cnWorkspaceId: "ws-cn-a",
		cnAccounts: [
			{ id: "acc_cn_a", label: "CN A", email: "cn-a@example.com", uid: "uid-cn-a", workspaceId: "ws-cn-a", enabled: true, ...cA, addedAt: 3 },
			{ id: "acc_cn_b", label: "CN B", email: "cn-b@example.com", uid: "uid-cn-b", workspaceId: "ws-cn-b", enabled: true, ...cB, addedAt: 4 }
		],
		references: { gA, gB, cA, cB }
	};
}

function poolCredentials(settings) {
	return new Map([
		[settings.references.gA.apiKeyEnv, "rt-ga"], [settings.references.gA.controlKeyEnv, "ctrl-ga"],
		[settings.references.gB.apiKeyEnv, "rt-gb"], [settings.references.gB.controlKeyEnv, "ctrl-gb"],
		[settings.references.cA.apiKeyEnv, "rt-cn-a"], [settings.references.cA.controlKeyEnv, "ctrl-cn-a"],
		[settings.references.cB.apiKeyEnv, "rt-cn-b"], [settings.references.cB.controlKeyEnv, "ctrl-cn-b"]
	]);
}

function mountEmptyCatalog(settings) {
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.includes("plans.json") || href.includes("/public/cn/go-plans")) return { ok: true, status: 200, json: async () => ({ models: [], plans: [] }) };
		if (href.endsWith("/models")) return { ok: true, status: 200, json: async () => ({ data: [] }) };
		return { ok: false, status: 404, json: async () => ({ error: "not stubbed: " + href }) };
	};
}

test("each region selects its own account pool, routing fields and legacy projection", async () => {
	const routes = new Map();
	const settings = poolSettings();
	const credentials = poolCredentials(settings);
	mountEmptyCatalog(settings);
	try {
		mount(routes, credentials, settings);
		await new Promise((resolve) => setTimeout(resolve, 30));
		let cfg = await get(routes.get("/dsh-opendesign-plus/config"));
		assert.equal(cfg.body.ok, true);
		assert.equal(cfg.body.region, "global");
		assert.equal(cfg.body.baseURL, "https://amr-link.open-design.ai/v1");
		assert.equal(cfg.body.apiKeyEnv, settings.references.gA.apiKeyEnv);
		assert.deepEqual(cfg.body.accounts.map((account) => account.id), ["acc_g_a", "acc_g_b"]);
		assert.equal(cfg.body.routingMode, "manual");
		assert.equal(cfg.body.activeAccountId, "acc_g_b");
		assert.equal(cfg.body.accountEmail, "global-a@example.com");
		assert.equal(cfg.body.keyConfigured, true);
		assert.equal(cfg.body.accountConfigured, true);

		// Switching to China loads the CN pool, CN routing and the CN gateway.
		let switched = await post(routes.get("/dsh-opendesign-plus/config"), { region: "cn" });
		assert.equal(switched.status, 200);
		assert.equal(switched.body.region, "cn");
		assert.equal(switched.body.baseURL, "https://api.opendesign.cn/v1");
		assert.equal(switched.body.apiKeyEnv, settings.references.cA.apiKeyEnv);
		assert.deepEqual(switched.body.accounts.map((account) => account.id), ["acc_cn_a", "acc_cn_b"]);
		assert.equal(switched.body.routingMode, "manual");
		assert.equal(switched.body.activeAccountId, "acc_cn_b");
		assert.equal(switched.body.accountEmail, "cn-a@example.com");
		assert.equal(settings.region, "cn");
		assert.equal(settings.globalBaseURL, "https://amr-link.open-design.ai/v1");
		assert.equal(settings.activeAccountId, "acc_g_b");
		assert.equal(settings.cnActiveAccountId, "acc_cn_b");

		// Routing edits while in China only touch the CN routing fields.
		const auto = await post(routes.get("/dsh-opendesign-plus/config"), { routingMode: "auto" });
		assert.equal(auto.status, 200);
		assert.equal(auto.body.routingMode, "auto");
		assert.equal(settings.cnRoutingMode, "auto");
		assert.equal(settings.routingMode, "manual");

		// Disabling an account in China does not change the global list.
		const disabled = await post(routes.get("/dsh-opendesign-plus/accounts/update"), { accountId: "acc_cn_b", enabled: false });
		assert.equal(disabled.status, 200);
		assert.equal(disabled.body.accounts.find((account) => account.id === "acc_cn_b").enabled, false);
		assert.equal(settings.cnAccounts.find((account) => account.id === "acc_cn_b").enabled, false);
		assert.equal(settings.accounts.find((account) => account.id === "acc_g_b").enabled, true);

		// Reorder only the current region pool.
		const moved = await post(routes.get("/dsh-opendesign-plus/accounts/move"), { accountId: "acc_cn_b", direction: "up" });
		assert.equal(moved.status, 200);
		assert.deepEqual(moved.body.accounts.map((account) => account.id), ["acc_cn_b", "acc_cn_a"]);
		assert.deepEqual(settings.accounts.map((account) => account.id), ["acc_g_a", "acc_g_b"]);

		// Switching back restores the global pool untouched.
		const back = await post(routes.get("/dsh-opendesign-plus/config"), { region: "global" });
		assert.equal(back.status, 200);
		assert.equal(back.body.region, "global");
		assert.deepEqual(back.body.accounts.map((account) => account.id), ["acc_g_a", "acc_g_b"]);
		assert.equal(back.body.routingMode, "manual");
		assert.equal(back.body.activeAccountId, "acc_g_b");
		assert.equal(back.body.accountEmail, "global-a@example.com");
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("an upstream 0.5.0 single-account profile becomes one implicit legacy account per region without re-login", async () => {
	const routes = new Map();
	const settings = {
		region: "global",
		showUsage: true,
		accountEmail: "global@example.com", workspaceId: "ws-global",
		cnAccountEmail: "cn@example.com", cnWorkspaceId: "ws-cn"
	};
	const credentials = new Map([
		[LEGACY_RUNTIME_REF, "rt-global"], [LEGACY_CONTROL_REF, "ctrl-global"],
		[LEGACY_CN_RUNTIME_REF, "rt-cn"], [LEGACY_CN_CONTROL_REF, "ctrl-cn"]
	]);
	mountEmptyCatalog(settings);
	try {
		mount(routes, credentials, settings);
		await new Promise((resolve) => setTimeout(resolve, 30));
		let cfg = await get(routes.get("/dsh-opendesign-plus/config"));
		assert.deepEqual(cfg.body.accounts.map((account) => account.id), ["legacy"]);
		assert.equal(cfg.body.accounts[0].apiKeyEnv, LEGACY_RUNTIME_REF);
		assert.equal(cfg.body.accounts[0].email, "global@example.com");
		assert.equal(cfg.body.keyConfigured, true);
		assert.equal(cfg.body.accountConfigured, true);
		cfg = await post(routes.get("/dsh-opendesign-plus/config"), { region: "cn" });
		assert.deepEqual(cfg.body.accounts.map((account) => account.id), ["legacy"]);
		assert.equal(cfg.body.accounts[0].apiKeyEnv, LEGACY_CN_RUNTIME_REF);
		assert.equal(cfg.body.accounts[0].controlKeyEnv, LEGACY_CN_CONTROL_REF);
		assert.equal(cfg.body.accounts[0].email, "cn@example.com");
		assert.equal(cfg.body.accounts[0].workspaceId, "ws-cn");
		assert.equal(cfg.body.keyConfigured, true);
		assert.equal(cfg.body.accountConfigured, true);
		assert.equal(credentials.get(LEGACY_RUNTIME_REF), "rt-global");
		assert.equal(credentials.get(LEGACY_CN_RUNTIME_REF), "rt-cn");
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("a China device sign-in fills the CN pool with CN refs and leaves global accounts and keys untouched", async () => {
	const routes = new Map();
	const globalRefs = refsForAccount("acc_global");
	const settings = {
		region: "cn",
		baseURL: "https://api.opendesign.cn/v1",
		showUsage: true,
		accountsInitialized: true,
		accounts: [{ id: "acc_global", label: "Global", email: "global@example.com", uid: "uid-global", workspaceId: "ws-global", enabled: true, ...globalRefs, addedAt: 1 }],
		accountEmail: "global@example.com",
		workspaceId: "ws-global",
		cnAccounts: [],
		cnAccountsInitialized: false,
		cnAccountEmail: "",
		cnWorkspaceId: ""
	};
	const credentials = new Map([[globalRefs.apiKeyEnv, "rt-global"], [globalRefs.controlKeyEnv, "ctrl-global"]]);
	const calls = [];
	globalThis.fetch = async (url, init) => {
		const href = String(url);
		calls.push({ href, method: init?.method ?? "GET" });
		if (href === "https://api.opendesign.cn/api/v1/cli/device-authorizations") {
			return { ok: true, status: 201, json: async () => ({ deviceId: "dev_cn_multi", deviceSecret: "sec_cn_multi", userCode: "CN5678", activationUrl: "https://go.opendesign.cn/cloud/cli/activate?deviceId=dev_cn_multi&userCode=CN5678", expiresAt: new Date(Date.now() + 60000).toISOString(), pollIntervalSeconds: 1 }) };
		}
		if (href === "https://api.opendesign.cn/api/v1/cli/device-authorizations/dev_cn_multi/token") {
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
		await new Promise((resolve) => setTimeout(resolve, 1150));
		const status = await get(routes.get("/dsh-opendesign-plus/login/status"));
		assert.equal(status.body.state, "approved", JSON.stringify({ calls, status: status.body, settings }));
		assert.equal(status.body.region, "cn");
		assert.equal(status.body.accountEmail, "cn-user@example.com");
		assert.equal(status.body.controlKeyRef, LEGACY_CN_CONTROL_REF);
		assert.equal(status.body.accounts.length, 1);
		assert.equal(status.body.accounts[0].id, "legacy");
		assert.equal(status.body.accounts[0].apiKeyEnv, LEGACY_CN_RUNTIME_REF);
		assert.equal(credentials.get(LEGACY_CN_CONTROL_REF), "ctrl-cn-new");
		assert.equal(credentials.get(LEGACY_CN_RUNTIME_REF), "rt-cn-new");
		assert.equal(credentials.get(globalRefs.apiKeyEnv), "rt-global");
		assert.equal(credentials.get(globalRefs.controlKeyEnv), "ctrl-global");
		assert.equal(settings.cnAccounts.length, 1);
		assert.equal(settings.cnAccounts[0].apiKeyEnv, LEGACY_CN_RUNTIME_REF);
		assert.equal(settings.accounts.length, 1);
		assert.equal(settings.accounts[0].id, "acc_global");
		assert.equal(settings.accountEmail, "global@example.com");
		assert.equal(settings.cnAccountEmail, "cn-user@example.com");
		assert.equal(settings.cnWorkspaceId, "ws-cn-new");
		assert.ok(calls.some((call) => call.href === "https://api.opendesign.cn/api/v1/cli/device-authorizations" && call.method === "POST"));
		assert.equal(calls.some((call) => call.href.includes("open-design.ai")), false);
	} finally {
		globalThis.fetch = realFetch;
	}
});
