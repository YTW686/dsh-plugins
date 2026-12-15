import assert from "node:assert/strict";
import test from "node:test";

import { apply } from "../lib/index.js";

/**
 * Mount the plugin against a stub Cordis context and a stub gateway, so the
 * registration contract (route key, adapter, web routes, boot-graph row) is
 * exercised without a real DSH profile or network.
 */

const GATEWAY_PAYLOAD = {
	data: [
		{
			id: "deepseek-v4.1-flash",
			object: "model",
			context_length: 1000000,
			max_completion_tokens: 384000,
			architecture: { input_modalities: ["text", "image"] },
			supports_reasoning: true,
			metadata: { reasoning_effort: "high", output_budget: 384000 }
		},
		{
			id: "glm-5.3-flash",
			object: "model",
			context_length: 1000000,
			max_completion_tokens: 128000,
			architecture: { input_modalities: ["text"] },
			supports_reasoning: false
		}
	]
};

const PLANS_PAYLOAD = {
	models: [
		{ id: "deepseek-v4-1-flash", name: "DeepSeek V4.1 Flash", kind: "text", creditMultiplier: 0.5 },
		{ id: "glm-5-3-flash", name: "GLM-5.3 Flash", kind: "text", creditMultiplier: 1 }
	]
};

const realFetch = globalThis.fetch;

test("mount registers one route, the web surfaces and the live catalog", async () => {
	const registrations = [];
	const routes = new Map();
	let tapped = 0;
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.endsWith("/models")) return { ok: true, status: 200, json: async () => GATEWAY_PAYLOAD };
		if (href.includes("plans.json")) return { ok: true, status: 200, json: async () => PLANS_PAYLOAD };
		return { ok: false, status: 404, json: async () => ({ error: "not stubbed" }) };
	};
	const ctx = {
		settings: {
			describe: () => [{ ns: "locale", value: { preference: "zh" } }],
			configure: () => () => {}
		},
		effect: (fn) => {
			fn();
		},
		get: (name) => name === "credentials"
			? { resolve: async (ref) => ref === "OPENDESIGN_RUNTIME_KEY" ? { value: "sk-test" } : undefined }
			: undefined,
		logger: { warn: () => {}, error: () => {}, info: () => {} },
		webServer: {
			register: (route) => {
				routes.set(route.path, route.handler);
			},
			tapIndex: () => {
				tapped += 1;
			}
		},
		llm: {
			registerAdapter: (list, adapter) => {
				registrations.push({ list, adapter });
				return { replace: () => {} };
			}
		}
	};
	try {
		apply(ctx, { showUsage: false });
		// one route key, one adapter instance
		assert.equal(registrations.length, 1);
		assert.deepEqual(registrations[0].list, ["opendesign-plus"]);
		const { adapter } = registrations[0];
		assert.equal(adapter.providerInfo("opendesign-plus").name, "OpenDesign Plus");
		// every web surface the card needs
		for (const path of [
			"/dsh-opendesign-plus/models-info",
			"/dsh-opendesign-plus/models-apply",
			"/dsh-opendesign-plus/models-refresh",
			"/dsh-opendesign-plus/config",
			"/dsh-opendesign-plus/test",
			"/dsh-opendesign-plus/usage",
			"/dsh-opendesign-plus/reset-cards",
			"/dsh-opendesign-plus/reset-cards/use"
		]) {
			assert.equal(typeof routes.get(path), "function", `missing route ${path}`);
		}
		// the boot-graph row is injected so the card loads on a stocked host
		assert.equal(tapped, 1);
		assert.equal(typeof routes.get("/dsh-opendesign-plus/client.js"), "function");

		// the catalog refresh is asynchronous; let the stubbed fetch settle
		await new Promise((resolve) => setTimeout(resolve, 50));
		const models = await adapter.listModels("opendesign-plus");
		assert.deepEqual(models.map((model) => model.id), ["deepseek-v4.1-flash", "glm-5.3-flash"]);
		// the picker gets the gateway's capabilities, tagged in the UI language
		assert.match(models[0].name, /DeepSeek V4\.1 Flash/);
		assert.deepEqual(models[0].inputModalities, ["text", "image"]);
		const resolved = await adapter.resolveModel("opendesign-plus", "deepseek-v4.1-flash");
		// the REQUEST cap is the route default, not the 384k capability
		assert.equal(resolved.defaultMaxTokens, 32768);
		assert.equal(resolved.context.contextWindow, 1000000);
		const effortIds = (resolved.reasoning?.efforts ?? []).map((effort) => effort.id);
		assert.ok(effortIds.includes("off"));
		assert.ok(effortIds.includes("high"));

		// the card's configuration read is redacted: no key value crosses it
		const configHandler = routes.get("/dsh-opendesign-plus/config");
		let body = "";
		await configHandler({ method: "GET", url: "/dsh-opendesign-plus/config", headers: {} }, {
			setHeader: () => {},
			end: (text) => {
				body = text;
			}
		});
		const config = JSON.parse(body);
		assert.equal(config.ok, true);
		assert.equal(config.providerRoute, "opendesign-plus");
		assert.equal(config.keyConfigured, true);
		assert.equal(config.showUsage, false);
		assert.equal(JSON.stringify(config).includes("sk-test"), false);

		// `showUsage` hides only the settings-card usage block: the usage route
		// still returns a quota object (here the not-signed-in error), so the
		// sidebar footer widget keeps working with the switch off.
		const usageHandler = routes.get("/dsh-opendesign-plus/usage");
		let usageBody = "";
		await usageHandler({ method: "GET", url: "/dsh-opendesign-plus/usage", headers: {} }, {
			setHeader: () => {},
			end: (text) => {
				usageBody = text;
			}
		});
		const usage = JSON.parse(usageBody);
		assert.equal(usage.ok, true);
		assert.ok(usage.quota !== null && typeof usage.quota === "object", "quota must still be read for the sidebar widget");
		assert.match(usage.quota.error, /not signed in/);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("logout route, force-refresh models-info, and chat commands", async () => {
	const routes = new Map();
	const commands = new Map();
	const settingsData = {
		"dsh-opendesign-plus": { accountEmail: "user@example.com", workspaceId: "ws-1", showUsage: true, models: [], modelSource: "catalog" },
		locale: { preference: "en" }
	};
	const unsetRefs = [];
	let gatewayCalls = 0;
	globalThis.fetch = async (url, init) => {
		const href = String(url);
		if (href.endsWith("/models")) {
			gatewayCalls += 1;
			return { ok: true, status: 200, json: async () => GATEWAY_PAYLOAD };
		}
		if (href.includes("plans.json")) return { ok: true, status: 200, json: async () => PLANS_PAYLOAD };
		if (href.includes("/billing/preflight")) {
			return {
				ok: true, status: 200,
				json: async () => ({ codingPlan: { tier: "go", windows: [{ id: "18000", label: "5 hours", used: 100, limit: 1000, remaining: 900, durationSeconds: 18000 }] } })
			};
		}
		if (href.includes("/billing/summary")) return { ok: true, status: 200, json: async () => ({ membershipTier: "go", subscriptionStatus: "active" }) };
		if (href.includes("/reset-cards") || href.includes("/credit-reset-cards")) {
			return { ok: true, status: 200, json: async () => ({ cards: [{ id: "c1", expiresAt: Date.now() + 86400000 }] }) };
		}
		return { ok: false, status: 404, json: async () => ({ error: "not stubbed: " + href }) };
	};
	const ctx = {
		settings: {
			describe: () => [
				{ ns: "locale", value: settingsData.locale },
				{ ns: "dsh-opendesign-plus", value: settingsData["dsh-opendesign-plus"] }
			],
			configure: () => () => {},
			register: (ns, Config) => ({ get: () => Config(settingsData[ns]) }),
			get: (ns) => settingsData[ns],
			update: async (ns, patch) => {
				settingsData[ns] = { ...(settingsData[ns] ?? {}), ...patch };
			}
		},
		effect: (fn) => { fn(); },
		get: (name) => name === "credentials"
			? {
				resolve: async () => ({ value: "sk-live" }),
				unset: async (ref) => { unsetRefs.push(ref); }
			}
			: undefined,
		logger: { warn: () => {}, error: () => {}, info: () => {} },
		webServer: {
			register: (route) => { routes.set(route.path, route.handler); },
			tapIndex: () => {}
		},
		commands: {
			register: (cmd) => { commands.set(cmd.name, cmd); }
		},
		llm: {
			registerAdapter: () => ({ replace: () => {} })
		}
	};
	try {
		apply(ctx, settingsData["dsh-opendesign-plus"]);
		await new Promise((resolve) => setTimeout(resolve, 40));
		const callsAfterMount = gatewayCalls;

		// Non-destructive force refresh re-fetches without changing modelSource
		const infoRes = { text: "", statusCode: 200, setHeader: () => {}, end(t) { this.text = t; } };
		await routes.get("/dsh-opendesign-plus/models-info")({ method: "GET", url: "/dsh-opendesign-plus/models-info?force=1", headers: {} }, infoRes);
		const info = JSON.parse(infoRes.text);
		assert.equal(info.ok, true);
		assert.ok(gatewayCalls > callsAfterMount, "?force=1 must bypass catalog TTL");
		assert.equal(settingsData["dsh-opendesign-plus"].modelSource, "catalog");

		// Chat commands are registered and executable
		assert.ok(commands.has("opendesign-plus-refresh"));
		assert.ok(commands.has("opendesign-plus-usage"));
		const refreshResult = await commands.get("opendesign-plus-refresh").handler();
		assert.equal(refreshResult.kind, "success");
		assert.equal(settingsData["dsh-opendesign-plus"].modelSource, "selected");
		assert.equal(settingsData["dsh-opendesign-plus"].models.length, 2);

		const usageResult = await commands.get("opendesign-plus-usage").handler();
		assert.equal(usageResult.kind, "success");
		assert.match(usageResult.text, /90% left/);

		// Logout rejects GET and clears credentials + account identity on POST + JSON
		const badLogout = { text: "", statusCode: 200, setHeader: () => {}, end(t) { this.text = t; } };
		await routes.get("/dsh-opendesign-plus/logout")({ method: "GET", headers: {} }, badLogout);
		assert.equal(badLogout.statusCode, 400);

		const logoutRes = { text: "", statusCode: 200, setHeader: () => {}, end(t) { this.text = t; } };
		await routes.get("/dsh-opendesign-plus/logout")({
			method: "POST",
			headers: { "content-type": "application/json" },
			on(ev, fn) { if (ev === "data") fn(Buffer.from("{}")); if (ev === "end") fn(); }
		}, logoutRes);
		assert.equal(logoutRes.statusCode, 200);
		assert.equal(JSON.parse(logoutRes.text).accountConfigured, false);
		assert.equal(settingsData["dsh-opendesign-plus"].accountEmail, "");
		assert.equal(settingsData["dsh-opendesign-plus"].workspaceId, "");
		assert.equal(unsetRefs.length, 2);
	} finally {
		globalThis.fetch = realFetch;
	}
});
