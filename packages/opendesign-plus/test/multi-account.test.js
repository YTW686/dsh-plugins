import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { apply } from "../lib/index.js";
import { LEGACY_CONTROL_REF, LEGACY_RUNTIME_REF, refsForAccount } from "../lib/accounts.js";
import { clearPendingReset, readPendingReset, savePendingReset } from "../lib/reset-cards.js";

const NS = "dsh-opendesign-plus";
const realFetch = globalThis.fetch;
const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const B_REFS = refsForAccount("acc_b");

const PLANS_PAYLOAD = {
	models: [
		{ id: "model-a", name: "Model A", kind: "text" },
		{ id: "model-b", name: "Model B", kind: "text" },
		{ id: "model-c", name: "Model C", kind: "text" }
	]
};

function makeCredentials(initial) {
	const values = new Map(Object.entries(initial));
	return {
		values,
		svc: {
			resolve: async (ref) => {
				const value = values.get(String(ref));
				return value === undefined ? undefined : { value };
			},
			set: async (ref, value) => {
				values.set(String(ref), value);
			},
			unset: async (ref) => {
				values.delete(String(ref));
			}
		}
	};
}

function makeHarness(settings, credentials) {
	const settingsData = { locale: { preference: "en" }, [NS]: structuredClone(settings) };
	const routes = new Map();
	const registrations = [];
	const commands = new Map();
	const warnings = [];
	const ctx = {
		settings: {
			describe: () => Object.entries(settingsData).map(([ns, value]) => ({ ns, value })),
			get: (ns) => settingsData[ns],
			configure: () => () => {},
			register: (ns, Config) => ({ get: () => Config(settingsData[ns]) }),
			update: async (ns, patch) => {
				settingsData[ns] = { ...settingsData[ns], ...patch };
			}
		},
		effect: (fn) => {
			fn();
		},
		get: (name) => name === "credentials" ? credentials.svc : undefined,
		logger: { warn: (line) => warnings.push(String(line)), error: () => {}, info: () => {} },
		webServer: { register: (route) => { routes.set(route.path, route.handler); }, tapIndex: () => {} },
		commands: { register: (command) => { commands.set(command.name, command); } },
		llm: {
			listConfigurableProviders: () => [],
			registerAdapter: (list, adapter) => {
				registrations.push({ list, adapter });
				return { replace: () => {} };
			}
		}
	};
	const call = async (path, { method = "GET", body, url } = {}) => {
		const res = { text: "", statusCode: 200, setHeader: () => {}, end(text) { this.text = text; } };
		const raw = body === undefined ? null : Buffer.from(JSON.stringify(body));
		await routes.get(path)({
			method,
			url: url ?? path,
			headers: method === "POST" ? { "content-type": "application/json", "sec-fetch-site": "same-origin" } : {},
			on(event, fn) {
				if (event === "data" && raw !== null) fn(raw);
				if (event === "end") fn();
			}
		}, res);
		return { status: res.statusCode, json: res.text ? JSON.parse(res.text) : null };
	};
	return { ctx, settingsData, routes, registrations, commands, warnings, call };
}

function twoAccountSettings() {
	return {
		showUsage: true,
		routingMode: "auto",
		accounts: [
			{ id: "legacy", label: "主账号", email: "a@example.com", uid: "uid-a", workspaceId: "ws-A", enabled: true, apiKeyEnv: LEGACY_RUNTIME_REF, controlKeyEnv: LEGACY_CONTROL_REF },
			{ id: "acc_b", label: "备用", email: "b@example.com", uid: "uid-b", workspaceId: "ws-B", enabled: true, apiKeyEnv: B_REFS.apiKeyEnv, controlKeyEnv: B_REFS.controlKeyEnv }
		],
		accountsInitialized: true
	};
}

function twoAccountCredentials() {
	return makeCredentials({
		[LEGACY_RUNTIME_REF]: "rt-secret-A",
		[LEGACY_CONTROL_REF]: "ctrl-secret-A",
		[B_REFS.apiKeyEnv]: "rt-secret-B",
		[B_REFS.controlKeyEnv]: "ctrl-secret-B"
	});
}

function controlStub(extra) {
	return async (url, init) => {
		const href = String(url);
		if (href.includes("plans.json")) return json(PLANS_PAYLOAD);
		if (href.endsWith("/models")) {
			const auth = init?.headers?.authorization;
			if (auth === "Bearer rt-secret-A") return json({ data: [{ id: "model-a", context_length: 1000, max_completion_tokens: 100 }] });
			if (auth === "Bearer rt-secret-B") return json({ data: [
				{ id: "model-a", context_length: 1000, max_completion_tokens: 100 },
				{ id: "model-b", context_length: 1000, max_completion_tokens: 100 }
			] });
			return json({ error: "bad key" }, 401);
		}
		if (href.includes("/billing/preflight")) {
			const auth = init?.headers?.authorization;
			if (href.includes("/ws-A/") && auth === "Bearer ctrl-secret-A") {
				return json({ codingPlan: { eligible: true, tier: "go", windows: [{ durationSeconds: 18000, usedCredits: "1000", limitCredits: "10000", remainingCredits: "9000" }] } });
			}
			if (href.includes("/ws-B/") && auth === "Bearer ctrl-secret-B") {
				return json({ codingPlan: { eligible: true, tier: "pro", windows: [{ durationSeconds: 18000, usedCredits: "8000", limitCredits: "10000", remainingCredits: "2000" }] } });
			}
			return json({ error: "forbidden" }, 403);
		}
		if (href.includes("/billing/summary")) {
			const auth = init?.headers?.authorization;
			return json({ membershipTier: auth === "Bearer ctrl-secret-B" ? "pro" : "go", subscriptionStatus: "active" });
		}
		if (href.includes("/api/v1/reset-cards?") && (!init?.method || init.method === "GET")) {
			const auth = init?.headers?.authorization;
			if (auth === "Bearer ctrl-secret-A") return json({ items: [{ id: "card-a", state: "available", expiresAt: Date.now() + 3600000 }] });
			if (auth === "Bearer ctrl-secret-B") return json({ items: [
				{ id: "card-b2", state: "available", expiresAt: Date.now() + 7200000 },
				{ id: "card-b1", state: "available", expiresAt: Date.now() + 1800000 }
			] });
			return json({ error: "unauthorized" }, 401);
		}
		const useMatch = href.match(/\/api\/v1\/reset-cards\/([^/]+)\/use$/);
		if (useMatch && init?.method === "POST") {
			const cardId = decodeURIComponent(useMatch[1]);
			const auth = init?.headers?.authorization;
			const expected = cardId === "card-a" ? ["Bearer ctrl-secret-A", "ws-A"] : cardId === "card-b1" ? ["Bearer ctrl-secret-B", "ws-B"] : [null, null];
			if (auth !== expected[0]) return json({ error: "unauthorized" }, 401);
			const sent = JSON.parse(String(init.body));
			return json({ state: "used", cardId, workspaceId: sent.workspaceId, operationId: sent.operationId, windows: [{ durationSeconds: 18000 }] });
		}
		if (extra) {
			const hit = await extra(url, init);
			if (hit !== undefined) return hit;
		}
		throw new Error(`unexpected fetch ${init?.method ?? "GET"} ${href}`);
	};
}

test("two accounts: one route, union catalog, isolated quota/reset cards and secret-free config", async () => {
	const credentials = twoAccountCredentials();
	const h = makeHarness(twoAccountSettings(), credentials);
	const calls = [];
	const stub = controlStub(async (url, init) => {
		const href = String(url);
		if (href.endsWith("/api/v1/reset-cards/card-b1/use") && init?.method === "POST") {
			const sent = JSON.parse(String(init.body));
			return json({ state: "used", cardId: "card-b1", workspaceId: sent.workspaceId, operationId: sent.operationId, windows: [{ durationSeconds: 18000 }] });
		}
		if (href.endsWith("/api/v1/reset-cards/card-a/use") && init?.method === "POST") {
			const sent = JSON.parse(String(init.body));
			return json({ state: "used", cardId: "card-a", workspaceId: sent.workspaceId, operationId: sent.operationId, windows: [{ durationSeconds: 18000 }] });
		}
		return undefined;
	});
	globalThis.fetch = async (url, init) => {
		calls.push({ href: String(url), method: init?.method ?? "GET", auth: init?.headers?.authorization, body: init?.body });
		return stub(url, init);
	};
	try {
		apply(h.ctx, h.settingsData[NS]);
		await new Promise((resolve) => setTimeout(resolve, 60));
		assert.equal(h.registrations.length, 1);
		assert.deepEqual(h.registrations[0].list, ["opendesign-plus"]);
		const adapter = h.registrations[0].adapter;
		assert.equal(adapter.providerInfo("opendesign-plus").name, "OpenDesign Plus");
		// Each account's authenticated /models call used its own runtime key.
		const modelCalls = calls.filter((call) => call.href.endsWith("/models"));
		assert.deepEqual(modelCalls.map((call) => call.auth).sort(), ["Bearer rt-secret-A", "Bearer rt-secret-B"]);
		// The picker offers the union of both plans' models.
		assert.deepEqual((await adapter.listModels("opendesign-plus")).map((model) => model.id), ["model-a", "model-b"]);

		const config = await h.call("/dsh-opendesign-plus/config");
		assert.equal(config.status, 200);
		assert.equal(config.json.ok, true);
		assert.equal(config.json.accounts.length, 2);
		assert.equal(config.json.accounts[0].legacy, true);
		assert.equal(config.json.accounts[1].legacy, false);
		assert.equal(config.json.accounts[0].runtimeConfigured, true);
		assert.equal(config.json.accounts[1].controlConfigured, true);
		assert.equal(config.json.routingMode, "auto");
		for (const secret of credentials.values.values()) {
			assert.equal(JSON.stringify(config.json).includes(secret), false, "config route leaked a credential");
		}

		const usage = await h.call("/dsh-opendesign-plus/usage", { url: "/dsh-opendesign-plus/usage?force=1" });
		assert.equal(usage.status, 200);
		assert.equal(usage.json.ok, true);
		assert.equal(usage.json.accounts.length, 2);
		const a = usage.json.accounts.find((entry) => entry.accountId === "legacy");
		const b = usage.json.accounts.find((entry) => entry.accountId === "acc_b");
		assert.equal(a.quota.plan.name, "Design Plan Go");
		assert.equal(a.quota.windows[0].used, 1000);
		assert.equal(b.quota.plan.name, "Design Plan Pro");
		assert.equal(b.quota.windows[0].used, 8000);
		assert.equal(b.exhausted, false);
		assert.equal(usage.json.quota.windows[0].used, 1000, "legacy top-level quota stays the first account");

		const cards = await h.call("/dsh-opendesign-plus/reset-cards");
		assert.equal(cards.json.ok, true);
		assert.equal(cards.json.count, 1);
		assert.equal(cards.json.accounts.length, 2);
		const cardsB = cards.json.accounts.find((entry) => entry.accountId === "acc_b");
		assert.equal(cardsB.count, 2);
		assert.equal(cardsB.firstExpiring.id, "card-b1");

		// Spending on B uses B's control key and workspace, never A's.
		const used = await h.call("/dsh-opendesign-plus/reset-cards/use", { method: "POST", body: { accountId: "acc_b" } });
		assert.equal(used.status, 200);
		assert.equal(used.json.ok, true);
		assert.equal(used.json.used, true);
		assert.equal(used.json.accountId, "acc_b");
		assert.equal(used.json.cardId, "card-b1");
		const spendCall = calls.find((call) => call.href.endsWith("/api/v1/reset-cards/card-b1/use"));
		assert.equal(spendCall.auth, "Bearer ctrl-secret-B");
		assert.equal(JSON.parse(String(spendCall.body)).workspaceId, "ws-B");
		assert.equal(await readPendingReset({ accountId: "acc_b" }), null);
		// The command lists both accounts with their own numbers.
		const command = await h.commands.get("opendesign-plus-usage").handler();
		assert.equal(command.kind, "success");
		assert.match(command.text, /主账号/);
		assert.match(command.text, /备用/);
		assert.match(command.text, /10% used/);
		assert.match(command.text, /80% used/);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("account update, reorder and removal touch only the selected account", async () => {
	const credentials = twoAccountCredentials();
	const h = makeHarness(twoAccountSettings(), credentials);
	globalThis.fetch = controlStub();
	try {
		apply(h.ctx, h.settingsData[NS]);
		await new Promise((resolve) => setTimeout(resolve, 50));
		const adapter = h.registrations[0].adapter;

		// Disable B: it leaves routing and its catalog contribution disappears.
		const disabled = await h.call("/dsh-opendesign-plus/accounts/update", { method: "POST", body: { accountId: "acc_b", enabled: false } });
		assert.equal(disabled.json.ok, true);
		assert.equal(h.settingsData[NS].accounts[1].enabled, false);
		await new Promise((resolve) => setTimeout(resolve, 50));
		assert.deepEqual((await adapter.listModels("opendesign-plus")).map((model) => model.id), ["model-a"]);
		assert.deepEqual((await h.call("/dsh-opendesign-plus/config")).json.accounts[1].enabled, false);

		// Rename and re-enable; the id and credential refs never change.
		const updated = await h.call("/dsh-opendesign-plus/accounts/update", { method: "POST", body: { accountId: "acc_b", enabled: true, label: "备用 Plus" } });
		assert.equal(updated.json.ok, true);
		assert.equal(h.settingsData[NS].accounts[1].label, "备用 Plus");
		assert.equal(h.settingsData[NS].accounts[1].apiKeyEnv, B_REFS.apiKeyEnv);
		assert.equal(credentials.values.get(B_REFS.apiKeyEnv), "rt-secret-B");

		// Move B above A: order is priority, and the legacy projection follows the new first account.
		const moved = await h.call("/dsh-opendesign-plus/accounts/move", { method: "POST", body: { accountId: "acc_b", direction: "up" } });
		assert.equal(moved.json.ok, true);
		assert.deepEqual(h.settingsData[NS].accounts.map((account) => account.id), ["acc_b", "legacy"]);
		assert.equal(h.settingsData[NS].accountEmail, "b@example.com");
		assert.equal(h.settingsData[NS].workspaceId, "ws-B");

		// Removing A clears exactly A's two refs and leaves B fully signed in.
		const removed = await h.call("/dsh-opendesign-plus/logout", { method: "POST", body: { accountId: "legacy" } });
		assert.equal(removed.status, 200);
		assert.equal(removed.json.ok, true);
		assert.equal(removed.json.removedId, "legacy");
		assert.deepEqual(h.settingsData[NS].accounts.map((account) => account.id), ["acc_b"]);
		assert.equal(h.settingsData[NS].accountEmail, "b@example.com");
		assert.equal(credentials.values.has(LEGACY_RUNTIME_REF), false);
		assert.equal(credentials.values.has(LEGACY_CONTROL_REF), false);
		assert.equal(credentials.values.get(B_REFS.apiKeyEnv), "rt-secret-B");
		assert.equal(credentials.values.get(B_REFS.controlKeyEnv), "ctrl-secret-B");
		assert.equal(removed.json.accounts.length, 1);
		assert.equal(removed.json.accounts[0].runtimeConfigured, true);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("manual mode and an unconfirmed reset operation guard against silently spending or removing the wrong account", async () => {
	const home = await mkdtemp(join(tmpdir(), "odp-multi-pending-"));
	const prevHome = process.env.DSH_HOME;
	process.env.DSH_HOME = home;
	const credentials = twoAccountCredentials();
	const h = makeHarness(twoAccountSettings(), credentials);
	globalThis.fetch = controlStub();
	try {
		apply(h.ctx, h.settingsData[NS]);
		await new Promise((resolve) => setTimeout(resolve, 50));
		const adapter = h.registrations[0].adapter;
		// Manual mode pins B only, even though A is first in the list.
		const manual = await h.call("/dsh-opendesign-plus/config", { method: "POST", body: { routingMode: "manual", activeAccountId: "acc_b" } });
		assert.equal(manual.json.ok, true);
		assert.equal(manual.json.routingMode, "manual");
		assert.equal(manual.json.activeAccountId, "acc_b");
		const manualCandidates = adapter.dependencies.pool().candidates({
			accounts: h.settingsData[NS].accounts,
			mode: "manual",
			activeAccountId: h.settingsData[NS].activeAccountId
		});
		assert.deepEqual(manualCandidates.map((account) => account.id), ["acc_b"]);
		// Trying to pin a disabled account is refused.
		await h.call("/dsh-opendesign-plus/accounts/update", { method: "POST", body: { accountId: "acc_b", enabled: false } });
		const refused = await h.call("/dsh-opendesign-plus/config", { method: "POST", body: { activeAccountId: "acc_b" } });
		assert.equal(refused.status, 400);
		assert.match(refused.json.error, /disabled/);
		await h.call("/dsh-opendesign-plus/accounts/update", { method: "POST", body: { accountId: "acc_b", enabled: true } });

		// An unresolved spend for B belongs only to B.
		const pendingB = { cardId: "card-b1", workspaceId: "ws-B", operationId: "op-b", startedAt: Date.now() };
		await savePendingReset(pendingB, { accountId: "acc_b" });
		assert.equal(await readPendingReset({ accountId: "legacy" }), null);
		assert.equal((await readPendingReset({ accountId: "acc_b" })).operationId, "op-b");
		const removeBlocked = await h.call("/dsh-opendesign-plus/logout", { method: "POST", body: { accountId: "acc_b" } });
		assert.equal(removeBlocked.status, 400);
		assert.match(removeBlocked.json.error, /unconfirmed reset-card operation/);
		assert.equal(credentials.values.get(B_REFS.apiKeyEnv), "rt-secret-B");
		assert.equal(h.settingsData[NS].accounts.length, 2);
		// A different account's reset is not blocked by B's pending record.
		const useA = await h.call("/dsh-opendesign-plus/reset-cards/use", { method: "POST", body: { accountId: "legacy" } });
		assert.equal(useA.json.ok, true, JSON.stringify(useA.json));
		assert.equal(useA.json.accountId, "legacy");
		assert.equal(useA.json.cardId, "card-a");
		assert.equal((await readPendingReset({ accountId: "acc_b" })).operationId, "op-b");
		await clearPendingReset({ accountId: "acc_b" });
	} finally {
		globalThis.fetch = realFetch;
		if (prevHome === undefined) delete process.env.DSH_HOME;
		else process.env.DSH_HOME = prevHome;
		await rm(home, { recursive: true, force: true });
	}
});

test("adding a second account through device sign-in stores its own keys and refreshes the pool", async () => {
	const credentials = makeCredentials({
		[LEGACY_RUNTIME_REF]: "rt-secret-A",
		[LEGACY_CONTROL_REF]: "ctrl-secret-A"
	});
	const h = makeHarness({
		showUsage: true,
		accountEmail: "a@example.com",
		workspaceId: "ws-A",
		accounts: [{ id: "legacy", email: "a@example.com", uid: "uid-a", workspaceId: "ws-A", enabled: true, apiKeyEnv: LEGACY_RUNTIME_REF, controlKeyEnv: LEGACY_CONTROL_REF }],
		accountsInitialized: true
	}, credentials);
	const stub = controlStub(async (url, init) => {
		const href = String(url);
		if (href.endsWith("/api/v1/cli/device-authorizations") && init?.method === "POST") {
			return json({ deviceId: "dev-1", deviceSecret: "dev-secret", userCode: "CODE-NEW", activationUrl: "https://open-design.ai/activate", expiresAt: new Date(Date.now() + 600000).toISOString(), pollIntervalSeconds: 0.001 });
		}
		if (href.endsWith("/api/v1/cli/device-authorizations/dev-1/token")) {
			return json({ runtimeKey: "rt-secret-C", controlKey: "ctrl-secret-C", user: { id: "uid-c", email: "c@example.com" } });
		}
		if (href.endsWith("/api/v1/workspaces/current") && init?.headers?.authorization === "Bearer ctrl-secret-C") {
			return json({ activeWorkspaceId: "ws-C" });
		}
		return undefined;
	});
	globalThis.fetch = async (url, init) => {
		const href = String(url);
		// The new account's catalog call is expected after approval.
		if (href.endsWith("/models") && init?.headers?.authorization === "Bearer rt-secret-C") return json({ data: [{ id: "model-c", context_length: 1000, max_completion_tokens: 100 }] });
		return stub(url, init);
	};
	try {
		apply(h.ctx, h.settingsData[NS]);
		await new Promise((resolve) => setTimeout(resolve, 50));
		const started = await h.call("/dsh-opendesign-plus/login/start", { method: "POST", body: {} });
		assert.equal(started.json.ok, true);
		assert.equal(started.json.state, "pending");
		assert.equal(started.json.userCode, "CODE-NEW");
		await new Promise((resolve) => setTimeout(resolve, 1250));
		const status = await h.call("/dsh-opendesign-plus/login/status");
		assert.equal(status.json.state, "approved");
		assert.equal(status.json.account.email, "c@example.com");
		const accounts = h.settingsData[NS].accounts;
		assert.equal(accounts.length, 2);
		const added = accounts[1];
		assert.notEqual(added.id, "legacy");
		assert.equal(added.email, "c@example.com");
		assert.equal(added.uid, "uid-c");
		assert.equal(added.workspaceId, "ws-C");
		assert.equal(added.apiKeyEnv, refsForAccount(added.id).apiKeyEnv);
		assert.equal(credentials.values.get(added.apiKeyEnv), "rt-secret-C");
		assert.equal(credentials.values.get(added.controlKeyEnv), "ctrl-secret-C");
		// The existing legacy account was not overwritten.
		assert.equal(accounts[0].email, "a@example.com");
		assert.equal(credentials.values.get(LEGACY_RUNTIME_REF), "rt-secret-A");
		assert.equal(credentials.values.get(LEGACY_CONTROL_REF), "ctrl-secret-A");
		const config = await h.call("/dsh-opendesign-plus/config");
		assert.equal(JSON.stringify(config.json).includes("rt-secret-C"), false);
		assert.equal(config.json.accounts[1].runtimeConfigured, true);
		assert.equal(config.json.accounts[1].controlConfigured, true);
		const adapter = h.registrations[0].adapter;
		assert.deepEqual((await adapter.listModels("opendesign-plus")).map((model) => model.id), ["model-a", "model-c"]);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("adapter inference resolves each account's runtime key and fails over only before output", async () => {
	const credentials = twoAccountCredentials();
	const h = makeHarness(twoAccountSettings(), credentials);
	const attempts = [];
	const stub = controlStub();
	const sse = [
		'data: {"id":"chatcmpl-test","object":"chat.completion.chunk","created":1,"model":"model-b","choices":[{"index":0,"delta":{"role":"assistant","content":"hello from B"},"finish_reason":null}]}',
		"",
		'data: {"id":"chatcmpl-test","object":"chat.completion.chunk","created":1,"model":"model-b","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":2,"total_tokens":5}}',
		"",
		"data: [DONE]",
		""
	].join("\n");
	globalThis.fetch = async (url, init) => {
		const href = String(url);
		if (href.endsWith("/chat/completions") && init?.method === "POST") {
			const auth = new Headers(init.headers).get("authorization");
			attempts.push({ auth, model: JSON.parse(String(init.body)).model });
			if (auth === "Bearer rt-secret-A") {
				return new Response(JSON.stringify({ error: { message: "invalid api key", type: "authentication_error" } }), { status: 401, headers: { "content-type": "application/json" } });
			}
			if (auth === "Bearer rt-secret-B") {
				return new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } });
			}
		}
		return stub(url, init);
	};
	try {
		apply(h.ctx, h.settingsData[NS]);
		await new Promise((resolve) => setTimeout(resolve, 50));
		const adapter = h.registrations[0].adapter;
		const events = [];
		for await (const event of adapter.stream({
			provider: "opendesign-plus",
			model: "model-a",
			sessionId: "session-one",
			messages: [{ role: "user", content: [{ type: "text", text: "say hi" }] }]
		})) events.push(event);
		assert.deepEqual(attempts.map((attempt) => attempt.auth), ["Bearer rt-secret-A", "Bearer rt-secret-B"]);
		assert.equal(events.some((event) => event.type === "text-delta" && event.text.includes("hello from B")), true);
		assert.equal(events.some((event) => event.type === "finish" && event.reason.kind === "error"), false);
		// A is now cooling down after its auth failure, so the next call goes straight to B.
		attempts.length = 0;
		const second = [];
		for await (const event of adapter.stream({
			provider: "opendesign-plus",
			model: "model-a",
			sessionId: "session-one",
			messages: [{ role: "user", content: [{ type: "text", text: "again" }] }]
		})) second.push(event);
		assert.deepEqual(attempts.map((attempt) => attempt.auth), ["Bearer rt-secret-B"]);
		assert.equal(second.some((event) => event.type === "text-delta" && event.text.includes("hello from B")), true);
	} finally {
		globalThis.fetch = realFetch;
	}
});
