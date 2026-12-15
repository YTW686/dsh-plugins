import assert from "node:assert/strict";
import test from "node:test";

import {
	assertMutationRequest,
	injectGraphRow,
	settingsValue,
	shortHash,
	wireBase
} from "../lib/host-helpers.js";

test("settingsValue supports both legacy get() and modern describe()", () => {
	assert.deepEqual(
		settingsValue({ settings: { get: (ns) => (ns === "locale" ? { preference: "en" } : undefined) } }, "locale"),
		{ preference: "en" }
	);
	assert.deepEqual(
		settingsValue({ settings: { describe: () => [{ ns: "locale", value: { preference: "zh" } }] } }, "locale"),
		{ preference: "zh" }
	);
});

test("wireBase, shortHash, and assertMutationRequest behave consistently", () => {
	assert.equal(wireBase("https://api.example.com/"), "https://api.example.com/v1");
	assert.equal(wireBase("https://api.example.com/v1/"), "https://api.example.com/v1");
	assert.equal(shortHash("abc").length, 12);

	assert.doesNotThrow(() => assertMutationRequest({ method: "POST", headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" } }));
	assert.throws(() => assertMutationRequest({ method: "GET", headers: {} }), /use POST/);
	assert.throws(() => assertMutationRequest({ method: "POST", headers: { "sec-fetch-site": "cross-site" } }), /cross-site/);
	assert.throws(() => assertMutationRequest({ method: "POST", headers: { "content-type": "text/plain" } }), /application\/json/);
});

test("injectGraphRow inserts once and escapes <", () => {
	const html = '<html><script>window.__DSH_BOOT__ = [{"id":"core"}]</script></html>';
	const once = injectGraphRow(html, { id: "my-plugin", url: "/my-plugin/client.js?rev=1", rev: "<tag>" });
	assert.match(once, /"id":"my-plugin"/);
	assert.doesNotMatch(once, /<tag>/);
	const twice = injectGraphRow(once, { id: "my-plugin", url: "/my-plugin/client.js?rev=1", rev: "<tag>" });
	assert.equal(twice, once);
});

import {
	availabilityOf,
	completionPath,
	createConflictReporter,
	findConflictingRoutes,
	jsonResponse,
	mapLimit,
	probeBody,
	removeConflictingRoute,
	uiLocale
} from "../lib/host-helpers.js";

test("uiLocale, jsonResponse, mapLimit, and probe helpers work consistently", async () => {
	assert.equal(uiLocale({ settings: { get: () => ({ preference: "en" }) } }), "en");
	assert.equal(uiLocale({ settings: { get: () => undefined } }), "zh");
	const headers = {};
	jsonResponse({ setHeader(k, v) { headers[k] = v; } });
	assert.equal(headers["content-type"], "application/json; charset=utf-8");
	assert.equal(headers["cache-control"], "no-store");

	const out = await mapLimit([1, 2, 3, 4], 2, async (n) => n * 10);
	assert.deepEqual(out, [10, 20, 30, 40]);

	assert.equal(completionPath("anthropic-messages"), "messages");
	assert.equal(completionPath("openai-responses"), "responses");
	assert.equal(completionPath("openai-completions"), "chat/completions");
	assert.deepEqual(probeBody("openai-responses", "gpt"), { model: "gpt", max_output_tokens: 1, input: [] });
	assert.equal(availabilityOf(400, "Model not found", false), "unavailable");
	assert.equal(availabilityOf(403, "Policy block", false), "blocked");
	assert.equal(availabilityOf(400, "messages must not be empty", false), "available");
	assert.equal(availabilityOf(401, "unauthorized", true), "unknown");
});

test("findConflictingRoutes, reportConflicts, and removeConflictingRoute coordinate cleanly", async () => {
	const userSections = {
		"llm-pi-ai": { providers: { "opencode-go": { apiKeyEnv: "K" } } }
	};
	const warnings = [];
	const ctx = {
		llm: {
			listConfigurableProviders: () => [
				{ provider: "opencode-go", settingsNs: "llm-pi-ai", settingsPath: ["providers", "opencode-go"] },
				{ provider: "unrelated", settingsNs: "llm-pi-ai", settingsPath: ["providers", "unrelated"] }
			]
		},
		settings: {
			describe: () => [
				{ ns: "llm-pi-ai", revision: 1, user: userSections["llm-pi-ai"], value: userSections["llm-pi-ai"] },
				{ ns: "agent-default-model", revision: 1, value: { provider: "opencode-go-plus" } }
			],
			async replace(ns, next) { userSections[ns] = next; }
		},
		logger: { warn: (msg) => warnings.push(msg) }
	};
	const found = findConflictingRoutes(ctx, { ns: "dsh-opencode-go-plus", servicePrefix: "opencode-go" });
	assert.equal(found.length, 1);
	const report = createConflictReporter(ctx, { ns: "dsh-opencode-go-plus", servicePrefix: "opencode-go", serviceLabel: "OpenCode GO" });
	report();
	report();
	assert.equal(warnings.length, 1);

	const res = await removeConflictingRoute(ctx, {
		ns: "dsh-opencode-go-plus",
		servicePrefix: "opencode-go",
		serviceLabel: "OpenCode GO",
		ownRoute: "opencode-go-plus",
		settingsNs: "llm-pi-ai",
		settingsPath: ["providers", "opencode-go"]
	});
	assert.equal(res.remaining.length, 0);
});

test("findConflictingRoutes accepts provider aliases", () => {
	const ctx = {
		llm: {
			listConfigurableProviders: () => [
				{ provider: "opendesign", settingsNs: "llm-pi-ai", settingsPath: ["providers", "opendesign"] },
				{ provider: "open-design-anthropic", settingsNs: "llm-pi-ai", settingsPath: ["providers", "open-design-anthropic"] },
				{ provider: "opendesign-plus", settingsNs: "llm-pi-ai", settingsPath: ["providers", "opendesign-plus"] },
				{ provider: "unrelated", settingsNs: "llm-pi-ai", settingsPath: ["providers", "unrelated"] }
			]
		},
		settings: {
			get: (ns) => ns === "llm-pi-ai"
				? { providers: { opendesign: {}, "open-design-anthropic": {}, "opendesign-plus": {}, unrelated: {} } }
				: undefined
		}
	};
	const found = findConflictingRoutes(ctx, { ns: "dsh-opendesign-plus", servicePrefixes: ["opendesign", "open-design"] });
	assert.deepEqual(found.map((entry) => entry.provider), ["opendesign", "open-design-anthropic", "opendesign-plus"]);
});
