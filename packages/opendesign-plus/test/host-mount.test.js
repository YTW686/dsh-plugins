import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
			listConfigurableProviders: () => [],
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
			"/dsh-opendesign-plus/models-check",
			"/dsh-opendesign-plus/remove-route",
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

		// `showUsage: false` is a hard off: no quota or reset-card read is made.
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
		assert.equal(usage.disabled, true);
		assert.equal(usage.showUsage, false);
		assert.equal(usage.quota, null);
		const cardsRes = { text: "", statusCode: 200, setHeader: () => {}, end(t) { this.text = t; } };
		await routes.get("/dsh-opendesign-plus/reset-cards")({ method: "GET", url: "/dsh-opendesign-plus/reset-cards", headers: {} }, cardsRes);
		const cards = JSON.parse(cardsRes.text);
		assert.equal(cards.ok, true);
		assert.equal(cards.disabled, true);
		assert.equal(cards.count, 0);
		const useRes = stubResponse();
		await routes.get("/dsh-opendesign-plus/reset-cards/use")({
			method: "POST",
			headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
			on(ev, fn) { if (ev === "data") fn(Buffer.from("{}")); if (ev === "end") fn(); }
		}, useRes);
		assert.equal(useRes.statusCode, 400);
		assert.match(JSON.parse(useRes.text).error, /usage is disabled/);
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
			listConfigurableProviders: () => [],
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
		assert.match(usageResult.text, /10% used/);

		// With the switch on, the card's usage route reads the account quota.
		const onlineUsage = stubResponse();
		await routes.get("/dsh-opendesign-plus/usage")({ method: "GET", url: "/dsh-opendesign-plus/usage?force=1", headers: {} }, onlineUsage);
		const onlineBody = JSON.parse(onlineUsage.text);
		assert.equal(onlineBody.ok, true);
		assert.equal(onlineBody.disabled, undefined);
		assert.equal(onlineBody.quota.ok, true);
		assert.equal(onlineBody.quota.windows.length, 1);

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

function stubResponse() {
	return { text: "", statusCode: 200, setHeader: () => {}, end(t) { this.text = t; } };
}

test("models-apply preserves surviving model overrides and offline configured entries", async () => {
	const routes = new Map();
	const settingsData = {
		"dsh-opendesign-plus": {
			showUsage: true,
			defaultApi: "openai-completions",
			modelSource: "selected",
			models: [
				{ id: "keep-anthropic", name: "Custom Name", api: "anthropic-messages", contextWindow: 123456 },
				{ id: "drop-me", api: "openai-responses" },
				{ id: "offline-keep", api: "openai-responses", maxTokens: 4321 }
			]
		}
	};
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.endsWith("/models")) return { ok: true, status: 200, json: async () => GATEWAY_PAYLOAD };
		if (href.includes("plans.json")) return { ok: true, status: 200, json: async () => PLANS_PAYLOAD };
		throw new Error(`unexpected fetch ${href}`);
	};
	const ctx = {
		settings: {
			describe: () => [{ ns: "locale", value: { preference: "en" } }, { ns: "dsh-opendesign-plus", value: settingsData["dsh-opendesign-plus"] }],
			configure: () => () => {},
			register: (ns, Config) => ({ get: () => Config(settingsData[ns]) }),
			get: (ns) => settingsData[ns],
			update: async (ns, patch) => { settingsData[ns] = { ...(settingsData[ns] ?? {}), ...patch }; }
		},
		effect: (fn) => { fn(); },
		get: (name) => name === "credentials" ? { resolve: async () => ({ value: "sk-test" }) } : undefined,
		logger: { warn: () => {}, error: () => {}, info: () => {} },
		webServer: { register: (route) => { routes.set(route.path, route.handler); }, tapIndex: () => {} },
		llm: { listConfigurableProviders: () => [], registerAdapter: () => ({ replace: () => {} }) }
	};
	try {
		apply(ctx, settingsData["dsh-opendesign-plus"]);
		await new Promise((resolve) => setTimeout(resolve, 40));
		const applyIds = async (ids) => {
			const res = stubResponse();
			await routes.get("/dsh-opendesign-plus/models-apply")({
				method: "POST",
				headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
				on(ev, fn) { if (ev === "data") fn(Buffer.from(JSON.stringify({ ids }))); if (ev === "end") fn(); }
			}, res);
			return res;
		};
		const res = await applyIds(["keep-anthropic", "offline-keep"]);
		assert.equal(res.statusCode, 200);
		assert.deepEqual(JSON.parse(res.text).models, ["keep-anthropic", "offline-keep"]);
		const models = settingsData["dsh-opendesign-plus"].models;
		assert.deepEqual(models.map((model) => model.id), ["keep-anthropic", "offline-keep"]);
		assert.equal(models[0].api, "anthropic-messages");
		assert.equal(models[0].name, "Custom Name");
		assert.equal(models[0].contextWindow, 123456);
		assert.equal(models[1].api, "openai-responses");
		assert.equal(models[1].maxTokens, 4321);
		const rejected = await applyIds(["brand-new-not-listed"]);
		assert.equal(rejected.statusCode, 400);
		assert.match(JSON.parse(rejected.text).error, /gateway does not list: brand-new-not-listed/);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("models-check probes each served model on its own OpenDesign wire", async () => {
	const routes = new Map();
	const requests = [];
	const payload = {
		data: [
			{ id: "live-model", context_length: 1000, max_completion_tokens: 100 },
			{ id: "retired-model", context_length: 1000, max_completion_tokens: 100 },
			{ id: "blocked-model", context_length: 1000, max_completion_tokens: 100 },
			{ id: "unknown-model", context_length: 1000, max_completion_tokens: 100 }
		]
	};
	globalThis.fetch = async (url, init) => {
		const href = String(url);
		const method = init?.method ?? "GET";
		requests.push({ href, method, headers: init?.headers ?? {} });
		if (href.endsWith("/models")) return { ok: true, status: 200, json: async () => payload };
		if (href.includes("plans.json")) return { ok: true, status: 200, json: async () => ({ models: [], plans: [] }) };
		if (method === "POST") {
			const model = JSON.parse(init.body).model;
			const replies = {
				"live-model": [400, { error: { message: "messages must not be empty" } }],
				"retired-model": [400, { error: { message: "Model is unavailable." } }],
				"blocked-model": [403, { error: { message: "region blocked" } }],
				"unknown-model": [503, { error: { message: "gateway temporarily unavailable" } }]
			};
			const [status, body] = replies[model];
			return { ok: false, status, text: async () => JSON.stringify(body) };
		}
		throw new Error(`unexpected fetch ${method} ${href}`);
	};
	const ctx = {
		settings: { describe: () => [{ ns: "locale", value: { preference: "en" } }], configure: () => () => {} },
		effect: (fn) => { fn(); },
		get: (name) => name === "credentials" ? { resolve: async () => ({ value: "sk-test" }) } : undefined,
		logger: { warn: () => {}, error: () => {}, info: () => {} },
		webServer: { register: (route) => { routes.set(route.path, route.handler); }, tapIndex: () => {} },
		llm: { listConfigurableProviders: () => [], registerAdapter: () => ({ replace: () => {} }) }
	};
	try {
		apply(ctx, {
			showUsage: true,
			modelSource: "selected",
			models: [
				{ id: "live-model", api: "openai-completions" },
				{ id: "retired-model", api: "anthropic-messages" },
				{ id: "blocked-model", api: "openai-responses" },
				{ id: "unknown-model", api: "openai-responses" }
			]
		});
		await new Promise((resolve) => setTimeout(resolve, 40));
		const res = stubResponse();
		await routes.get("/dsh-opendesign-plus/models-check")({
			method: "POST",
			headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" }
		}, res);
		assert.equal(res.statusCode, 200);
		const body = JSON.parse(res.text);
		assert.equal(body.ok, true);
		assert.equal(body.checked, 4);
		assert.deepEqual(body.unavailable, ["retired-model"]);
		assert.deepEqual(body.blocked, ["blocked-model"]);
		assert.deepEqual(body.unknown, ["unknown-model"]);
		assert.deepEqual(body.checks.map((check) => [check.model, check.api, check.availability]), [
			["live-model", "openai-completions", "available"],
			["retired-model", "anthropic-messages", "unavailable"],
			["blocked-model", "openai-responses", "blocked"],
			["unknown-model", "openai-responses", "unknown"]
		]);
		const probes = requests.filter((request) => request.method === "POST");
		assert.deepEqual([...new Set(probes.map((request) => request.href))].sort(), [
			"https://amr-link.open-design.ai/v1/chat/completions",
			"https://amr-link.open-design.ai/v1/messages",
			"https://amr-link.open-design.ai/v1/responses"
		]);
		const anthropic = probes.find((request) => request.href.endsWith("/v1/messages"));
		assert.equal(anthropic.headers.authorization, "Bearer sk-test");
		assert.equal(anthropic.headers["anthropic-version"], "2023-06-01");
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("duplicate OpenDesign routes are surfaced and removable without touching siblings", async () => {
	const routes = new Map();
	const replaced = [];
	const warnings = [];
	let defaultSelection;
	const userSections = {
		"llm-pi-ai": {
			providers: {
				opendesign: { baseURL: "https://amr-link.open-design.ai/v1", models: [{ id: "a" }, { id: "b" }] },
				"open-design-anthropic": {},
				xhs: { apiKeyEnv: "XHS_KEY" }
			}
		}
	};
	const configurable = [
		{ provider: "opendesign", displayName: "OpenDesign", settingsNs: "llm-pi-ai", settingsPath: ["providers", "opendesign"] },
		{ provider: "open-design-anthropic", displayName: "OpenDesign Anthropic", settingsNs: "llm-pi-ai", settingsPath: ["providers", "open-design-anthropic"] },
		{ provider: "xhs", displayName: "XHS", settingsNs: "llm-pi-ai", settingsPath: ["providers", "xhs"] }
	];
	globalThis.fetch = async (url) => {
		const href = String(url);
		if (href.endsWith("/models")) return { ok: true, status: 200, json: async () => GATEWAY_PAYLOAD };
		if (href.includes("plans.json")) return { ok: true, status: 200, json: async () => PLANS_PAYLOAD };
		throw new Error(`unexpected fetch ${href}`);
	};
	const ctx = {
		settings: {
			describe: () => [
				{ ns: "locale", value: { preference: "en" } },
				{ ns: "llm-pi-ai", value: structuredClone(userSections["llm-pi-ai"]), user: structuredClone(userSections["llm-pi-ai"]), revision: 7 }
			],
			get: (ns) => ns === "llm-pi-ai" ? structuredClone(userSections["llm-pi-ai"]) : ns === "locale" ? { preference: "en" } : ns === "agent-default-model" ? defaultSelection : undefined,
			configure: () => () => {},
			replace: async (ns, section, revision) => {
				replaced.push({ ns, section: structuredClone(section), revision });
				userSections[ns] = structuredClone(section);
			}
		},
		effect: (fn) => { fn(); },
		get: (name) => name === "credentials" ? { resolve: async () => ({ value: "sk-test" }) } : undefined,
		logger: { warn: (line) => { warnings.push(String(line)); }, error: () => {}, info: () => {} },
		webServer: { register: (route) => { routes.set(route.path, route.handler); }, tapIndex: () => {} },
		llm: { listConfigurableProviders: () => configurable, registerAdapter: () => ({ replace: () => {} }) }
	};
	try {
		apply(ctx, { showUsage: true });
		await new Promise((resolve) => setTimeout(resolve, 40));
		assert.ok(warnings.some((line) => line.includes("also configured on") && line.includes('"opendesign"')));
		const infoRes = stubResponse();
		await routes.get("/dsh-opendesign-plus/models-info")({ method: "GET", url: "/dsh-opendesign-plus/models-info", headers: {} }, infoRes);
		const info = JSON.parse(infoRes.text);
		assert.equal(info.ok, true);
		assert.deepEqual(info.conflicts.map((entry) => entry.provider), ["opendesign", "open-design-anthropic"]);
		const first = info.conflicts[0];
		assert.equal(first.settingsNs, "llm-pi-ai");
		assert.deepEqual(first.settingsPath, ["providers", "opendesign"]);
		assert.equal(first.modelCount, 2);
		assert.equal(first.removable, true);
		assert.equal(info.conflicts[1].modelCount, null);

		const remove = async (body) => {
			const res = stubResponse();
			await routes.get("/dsh-opendesign-plus/remove-route")({
				method: "POST",
				headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
				on(ev, fn) { if (ev === "data") fn(Buffer.from(JSON.stringify(body))); if (ev === "end") fn(); }
			}, res);
			return res;
		};
		const removed = await remove({ settingsNs: "llm-pi-ai", settingsPath: ["providers", "opendesign"] });
		assert.equal(removed.statusCode, 200);
		const removedBody = JSON.parse(removed.text);
		assert.equal(removedBody.ok, true);
		assert.deepEqual(removedBody.remaining.map((entry) => entry.provider), ["open-design-anthropic"]);
		assert.equal(replaced.length, 1);
		assert.deepEqual(replaced[0].section.providers.xhs, { apiKeyEnv: "XHS_KEY" });
		assert.equal(replaced[0].section.providers.opendesign, undefined);
		assert.equal(replaced[0].revision, 7);

		defaultSelection = { provider: "open-design-anthropic", model: "a" };
		const refused = await remove({ settingsNs: "llm-pi-ai", settingsPath: ["providers", "open-design-anthropic"] });
		assert.equal(refused.statusCode, 400);
		assert.match(JSON.parse(refused.text).error, /default model still uses route "open-design-anthropic"/);
		assert.equal(replaced.length, 1, "refused removal must not write settings");
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("spending a reset card invalidates the cached usage quota", async () => {
	const tempHome = await mkdtemp(join(tmpdir(), "odp-quota-cache-"));
	const prevDshHome = process.env.DSH_HOME;
	process.env.DSH_HOME = tempHome;
	const routes = new Map();
	const realFetch = globalThis.fetch;
	let preflightCalls = 0;
	let usedCredits = "40000";
	globalThis.fetch = async (url, init) => {
		const href = String(url);
		if (href.endsWith("/models")) return { ok: true, status: 200, json: async () => GATEWAY_PAYLOAD };
		if (href.includes("plans.json")) return { ok: true, status: 200, json: async () => PLANS_PAYLOAD };
		if (href.includes("/workspaces/ws-1/billing/preflight")) {
			preflightCalls += 1;
			return {
				ok: true,
				status: 200,
				json: async () => ({
					codingPlan: {
						eligible: true,
						tier: "go",
						windows: [
							{ policyId: "p5", durationSeconds: 18000, usedCredits, limitCredits: "50000", remainingCredits: String(50000 - Number(usedCredits)) }
						]
					}
				})
			};
		}
		if (href.includes("/billing/summary")) {
			return { ok: true, status: 200, json: async () => ({ membershipTier: "go", subscriptionStatus: "active" }) };
		}
		if (href.includes("/api/v1/reset-cards?") && (!init?.method || init.method === "GET")) {
			return { ok: true, status: 200, json: async () => ({ items: [{ id: "card-1", state: "available", expiresAt: Date.now() + 86400000 }] }) };
		}
		if (href.endsWith("/api/v1/reset-cards/card-1/use") && init?.method === "POST") {
			const sent = JSON.parse(String(init.body));
			usedCredits = "0";
			return {
				ok: true,
				status: 200,
				json: async () => ({
					state: "used",
					cardId: "card-1",
					workspaceId: sent.workspaceId,
					operationId: sent.operationId,
					windows: [{ durationSeconds: 18000 }]
				})
			};
		}
		return { ok: false, status: 404, json: async () => ({ error: "not stubbed: " + href }) };
	};
	const ctx = {
		settings: {
			describe: () => [
				{ ns: "locale", value: { preference: "en" } },
				{ ns: "dsh-opendesign-plus", value: { workspaceId: "ws-1", showUsage: true } }
			],
			configure: () => () => {},
			get: (ns) => ns === "locale" ? { preference: "en" } : { workspaceId: "ws-1", showUsage: true }
		},
		effect: (fn) => { fn(); },
		get: (name) => name === "credentials" ? { resolve: async () => ({ value: "vela_ctrl_test" }) } : undefined,
		logger: { warn: () => {}, error: () => {}, info: () => {} },
		webServer: { register: (route) => { routes.set(route.path, route.handler); }, tapIndex: () => {} },
		llm: { listConfigurableProviders: () => [], registerAdapter: () => ({ replace: () => {} }) }
	};
	const getUsage = async () => {
		const res = stubResponse();
		await routes.get("/dsh-opendesign-plus/usage")({ method: "GET", url: "/dsh-opendesign-plus/usage", headers: {} }, res);
		return JSON.parse(res.text);
	};
	try {
		apply(ctx, { workspaceId: "ws-1", showUsage: true });
		const first = await getUsage();
		assert.equal(first.ok, true);
		assert.equal(first.quota.windows[0].used, 40000);
		assert.equal(preflightCalls, 1);

		// Cached read before spending
		const cached = await getUsage();
		assert.equal(cached.quota.windows[0].used, 40000);
		assert.equal(preflightCalls, 1);

		// Spend a reset card
		const useRes = stubResponse();
		await routes.get("/dsh-opendesign-plus/reset-cards/use")({
			method: "POST",
			headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
			on(ev, fn) { if (ev === "data") fn(Buffer.from("{}")); if (ev === "end") fn(); }
		}, useRes);
		const useBody = JSON.parse(useRes.text);
		assert.equal(useBody.ok, true);
		assert.equal(useBody.used, true);

		// Non-forced usage read right after spend must bypass pre-reset cache
		const after = await getUsage();
		assert.equal(after.ok, true);
		assert.equal(after.quota.windows[0].used, 0);
		assert.equal(preflightCalls, 2);
	} finally {
		globalThis.fetch = realFetch;
		if (prevDshHome === undefined) delete process.env.DSH_HOME;
		else process.env.DSH_HOME = prevDshHome;
		await rm(tempHome, { recursive: true, force: true });
	}
});
