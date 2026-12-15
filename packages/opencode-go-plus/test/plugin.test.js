import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { apply, Config, WIRE_PROTOCOLS, inject, namespace } from "../lib/index.js";
import { OpenCodeGoAdapter } from "../lib/adapter.js";
import { catalogEntryFields, catalogIds, displayName, resolveEntry, servedEntries } from "../lib/catalog.js";
import { SUPPORTED_PROTOCOLS, endpointFor, toPiContext, toPiModel } from "../lib/pi-wire.js";
import { OAUTH_RECORD_KEY, OAUTH_SESSION_REF } from "../lib/auth.js";

function response() {
	return {
		statusCode: 200,
		headers: {},
		setHeader(name, value) { this.headers[name] = value; },
		end(body = "") { this.body = body; }
	};
}

/**
 * A stub host: enough of `ctx` for `apply()` to mount its settings section,
 * web routes, commands, and LLM registrations without a live harness.
 */
/** Credential writes the host performed during a test (`[ref, value]`). */
let storedCredentials = [];

/**
 * A stand-in for the live `models.dev` document, in its real shape: the
 * provider names its default protocol via `npm`, and a model overrides it with
 * its own `provider.npm`. The host fetches this at mount, so tests need it for
 * any model whose protocol is not written into its stored entry.
 */
const MODELS_DEV_FIXTURE = {
	"opencode-go": {
		npm: "@ai-sdk/openai-compatible",
		models: {
			"deepseek-v4-flash": { name: "DeepSeek V4 Flash", reasoning: true, modalities: { input: ["text"] }, limit: { context: 1000000, output: 384000 } },
			"deepseek-v4.1-flash": { name: "DeepSeek V4.1 Flash", reasoning: true, modalities: { input: ["text", "image"] }, limit: { context: 1000000, output: 384000 }, reasoning_options: [{ type: "effort", values: ["low", "high", "max"] }] },
			"glm-5.3-flash": { name: "GLM-5.3-Flash", reasoning: true, modalities: { input: ["text", "image"] }, limit: { context: 1000000, output: 131072 }, reasoning_options: [{ type: "effort", values: ["low", "high", "max"] }] },
			"omen-alpha": { name: "Omen Alpha", reasoning: true, modalities: { input: ["text", "image"] }, limit: { context: 500000, output: 128000 }, reasoning_options: [{ type: "effort", values: ["none", "low", "high"] }] },
			// only this one answers the Anthropic wire
			"union-alpha": { name: "Union Alpha Free", reasoning: true, provider: { npm: "@ai-sdk/anthropic" }, modalities: { input: ["text", "image"] }, limit: { context: 262144, output: 131072 } },
			// and this one only the Responses API
			"grok-4.6": { name: "Grok 4.6", reasoning: true, provider: { npm: "@ai-sdk/openai" }, modalities: { input: ["text", "image"] }, limit: { context: 500000, output: 500000 } }
		}
	}
};

function host({ credential = "secret", oauthSession = null, oauthRecordMode = false, baseURL = "https://gateway.example.test/v1", registered = [], models = [{ id: "deepseek-v4-flash" }], configurable = [], userSections = {}, settingsApi = "legacy" } = {}) {
	storedCredentials = [];
	let oauthRaw = oauthSession === null ? null : JSON.stringify(oauthSession);
	let oauthRecord = oauthSession === null ? undefined : { kind: "grant", payload: structuredClone(oauthSession) };
	let recordLock = Promise.resolve();
	// The mount fetches metadata in the background. Answer models.dev locally so
	// tests are hermetic and stored entries pick up their wire protocol, while
	// forwarding every gateway call to whatever fetch the test installed (or the
	// real one), so per-test mocks still see the requests they assert on.
	const previousFetch = globalThis.fetch;
	globalThis.fetch = async (url, init) => {
		if (String(url).includes("models.dev")) {
			return { ok: true, status: 200, json: async () => MODELS_DEV_FIXTURE };
		}
		return previousFetch(url, init);
	};
	const routes = new Map();
	const commands = new Map();
	const updates = [];
	/** Writes this plugin performed on OTHER namespaces (`settings.replace`). */
	const replaced = [];
	/** Everything the plugin logged, so a warning can be asserted. */
	const warnings = [];
	/** What `settings.describe()` reports — the raw user layers. */
	const describeResult = Object.entries(userSections).map(([ns, user]) => ({ ns, user, revision: 1, value: user }),
	);
	const adapters = [];
	const directory = [];
	const discoveries = [];
	const configEdits = [];
	const presentations = [];
	/** Hooks the plugin installed; the stub seam fires them like the real one. */
	let sectionHooks = null;
	const userSection = {
		providerRoute: "opencode-go",
		baseURL,
		models
	};
	let editorConfig = structuredClone(userSection);
	let source = () => userSection;
	let legacyScopeSchema;
	let legacyScopeBase;
	let legacyScopeValue;
	const legacyScopeWatchers = new Set();
	const resolveLegacyScope = () => legacyScopeSchema({
		...(legacyScopeBase ?? {}),
		...userSection
	});
	const replace = async (ns, section, revision) => {
		replaced.push({ ns, section, revision });
		// a real commit is visible to the next read, so mirror that here —
		// otherwise a re-scan after removal would still see the old route
		userSections[ns] = section;
	};
	const legacySettings = {
		register() {},
		describe() { return describeResult; },
		replace,
		get(ns) {
			if (ns === "locale") return { preference: "en" };
			return userSections[ns];
		},
		async update(ns, patch) {
			updates.push({ ns, patch });
			Object.assign(userSection, patch);
			// the real seam emits onChange after every committed change
			sectionHooks?.onChange?.();
		},
		installSection(owner, ns, schema, entry, hooks) {
			sectionHooks = hooks;
			hooks.setSource(source);
			hooks.onChange?.();
		}
	};
	const legacyRegisterOnlySettings = {
		register(ns, schema, options) {
			assert.equal(ns, namespace);
			legacyScopeSchema = schema;
			legacyScopeBase = options?.base;
			legacyScopeValue = resolveLegacyScope();
			return {
				get() { return legacyScopeValue; },
				watch(callback) {
					legacyScopeWatchers.add(callback);
					return () => legacyScopeWatchers.delete(callback);
				}
			};
		},
		describe() { return describeResult; },
		replace,
		get(ns) {
			if (ns === "locale") return { preference: "en" };
			return ns === namespace ? legacyScopeValue : userSections[ns];
		},
		async update(ns, patch) {
			updates.push({ ns, patch });
			if (ns !== namespace) return;
			const previous = legacyScopeValue;
			Object.assign(userSection, patch);
			legacyScopeValue = resolveLegacyScope();
			for (const watcher of legacyScopeWatchers) watcher(legacyScopeValue, previous);
		}
	};
	const modernSettings = {
		configure(presentation) {
			presentations.push(presentation);
			return () => {};
		},
		describe() {
			return [{ ns: "locale", value: { preference: "en" }, user: {}, revision: 1 }, ...describeResult];
		},
		replace,
		async update() {
			throw new Error("ordinary Loader Config must use configEditor on modern DSH");
		}
	};
	const entry = { id: namespace, options: { id: namespace } };
	const ctx = {
		effect(run) { return run(); },
		get(service) { return services.get(service); },
		inject(names, run) {
			for (const name of names) run(services.get(name));
		},
		credentials: {
			async resolve(ref) {
				if (ref === OAUTH_SESSION_REF) return oauthRaw === null ? undefined : { value: oauthRaw };
				return credential === null ? undefined : { value: credential };
			},
			async set(ref, value) {
				storedCredentials.push([ref, value]);
				if (ref === OAUTH_SESSION_REF) oauthRaw = value;
			},
			async unset(ref) {
				storedCredentials.push(["unset", ref]);
				if (ref === OAUTH_SESSION_REF) oauthRaw = null;
			},
			...(oauthRecordMode ? {
				async readRecord(key) { return key === OAUTH_RECORD_KEY ? oauthRecord : undefined; },
				async deleteRecord(key) {
					storedCredentials.push(["deleteRecord", key]);
					if (key === OAUTH_RECORD_KEY) oauthRecord = undefined;
				},
				async modifyRecord(key, mutate) {
					const previous = recordLock;
					let release;
					recordLock = new Promise((resolve) => { release = resolve; });
					await previous;
					try {
						if (key !== OAUTH_RECORD_KEY) return undefined;
						const next = await mutate(oauthRecord);
						if (next !== undefined) oauthRecord = next;
						return oauthRecord;
					} finally { release(); }
				}
			} : {})
		},
		logger: { warn(...args) { warnings.push(args.join(" ")); }, error(...args) { warnings.push("ERROR " + args.map((a) => (a && a.message) || a).join(" ")); } },
		llm: {
			registerAdapter(routes2, adapter) {
				for (const route of routes2) {
					if (registered.includes(route)) {
						throw Object.assign(new Error(`an adapter for provider "${route}" is already registered`), { code: "DUPLICATE_ADAPTER" });
					}
				}
				// one live record whose `routes` a replace() swaps in place,
				// mirroring the real handle's ownership of the route set
				const record = { routes: [...routes2], adapter };
				registered.push(...routes2);
				const handle = {
					replace(nextRoutes) {
						for (const route of nextRoutes) {
							if (!record.routes.includes(route) && registered.includes(route)) {
								throw Object.assign(new Error(`an adapter for provider "${route}" is already registered`), { code: "DUPLICATE_ADAPTER" });
							}
						}
						for (const route of record.routes) registered.splice(registered.indexOf(route), 1);
						record.routes = [...nextRoutes];
						registered.push(...nextRoutes);
					}
				};
				adapters.push(record);
				return handle;
			},
			registerConfigurableProviders(entries) {
				directory.push(...entries);
				return {
					replace(next) {
						directory.length = 0;
						directory.push(...next);
					}
				};
			},
			registerModelDiscovery(ns, discover) { discoveries.push({ ns, discover }); return () => {}; },
			// the directory the conflict scan walks
			listConfigurableProviders() { return configurable; }
		},
		settings: settingsApi === "modern"
			? modernSettings
			: settingsApi === "legacy-register-only"
				? legacyRegisterOnlySettings
				: legacySettings,
		webServer: {
			register(route) { routes.set(route.path, route); return () => routes.delete(route.path); },
			tapIndex() { return () => {}; }
		},
		commands: {
			register(command) { commands.set(command.name, command); return () => commands.delete(command.name); }
		}
	};
	if (settingsApi === "modern") ctx.fiber = { entry };
	const configEditor = {
		async edit(target, change) {
			assert.equal(target, entry);
			const next = change(structuredClone(editorConfig), {});
			editorConfig = structuredClone(next);
			configEdits.push(structuredClone(next));
		}
	};
	const services = new Map([
		// the host reaches optional services through ctx.get(name)
		["credentials", ctx.credentials],
		...(settingsApi === "modern" ? [["configEditor", configEditor]] : [])
	]);
	apply(ctx, settingsApi === "modern" ? editorConfig : undefined);
	return {
		routes, commands, updates, adapters, directory, discoveries, replaced, warnings, configEdits, presentations,
		settings: ctx.settings,
		get oauthRecord() { return oauthRecord; },
		get oauthRaw() { return oauthRaw; },
		/** Restore `globalThis.fetch`, so a later test never inherits this mock. */
		dispose() { globalThis.fetch = previousFetch; }
	};
}

test("config schema is self-contained and reports invalid fields", () => {
	// DSH 0.1.7's Settings scanner reads these Schemastery-facing properties
	// even for a dependency-free Standard Schema before it decides there is no
	// volatile form to expose.
	assert.deepEqual(Config.meta, {});
	assert.equal(Config.type, "custom");
	const value = Config({});
	assert.equal(value.providerRoute, "opencode-go-plus");
	assert.equal(value.apiKeyEnv, "OPENCODE_GO_API_KEY");
	assert.equal(value.timeoutMs, 15000);
	assert.deepEqual(value.models, []);
	assert.deepEqual(Config["~standard"].validate({ retries: "three" }).issues[0].path, ["retries"]);
	assert.equal(Config({ models: [{ id: "omen-alpha" }] }).models.length, 1);
	assert.throws(() => Config({ models: [{ id: "" }] }), /id must be a non-empty string/);
	assert.throws(() => Config({ providerRoute: "Bad_Route" }), /lowercase hyphenated/);
});










test("the picker label is distinct from the official OpenCode GO route", () => {
	const { adapters, directory } = host();
	// both labels a user sees must not read as the plain official name
	const pickerName = adapters[0]?.adapter.providerInfo("opencode-go-plus").name;
	assert.equal(pickerName, "OpenCode GO Plus");
	assert.notEqual(pickerName, "OpenCode GO");
	// the official Models page is deliberately not used, so the label lives
	// only on the picker
	assert.deepEqual(directory, []);
	// the route itself may keep its own key; only the label must differ
	assert.equal(adapters[0]?.adapter.providerInfo("opencode-go-plus").id, "opencode-go-plus");
});

test("the plugin registers its adapter and command, and stays out of the official directory", () => {
	const { adapters, directory, discoveries, commands } = host();
	assert.deepEqual(adapters[0]?.routes, ["opencode-go"]);
	assert.ok(commands.get("opencode-go-plus-refresh"));
	// Deliberate: DSH's Models page renders only the llm-deepseek / llm-pi-ai
	// layouts and substitutes a fixed "edit settings.yaml" note for any other
	// namespace, so listing this route there would show a dead entry. The chat
	// picker reads the adapter registry instead, so nothing is lost.
	assert.deepEqual(directory, []);
	assert.deepEqual(discoveries, []);
});

test("DSH 0.1.0 legacy Settings without installSection stays synchronized", async () => {
	const mounted = host({ settingsApi: "legacy-register-only" });
	assert.deepEqual(mounted.adapters[0]?.routes, ["opencode-go"]);

	await mounted.settings.update(namespace, { providerRoute: "legacy-go" });
	assert.deepEqual(mounted.adapters[0]?.routes, ["legacy-go"]);
	assert.deepEqual(mounted.updates.at(-1), {
		ns: namespace,
		patch: { providerRoute: "legacy-go" }
	});
	mounted.dispose();
});

test("a configured route owned by another adapter never crashes the plugin", () => {
	// the mock's user section configures "opencode-go", which is already taken
	const { adapters, routes } = host({ registered: ["opencode-go"] });
	// the default route registered before settings attached is kept, so the
	// plugin stays serviceable instead of failing to mount
	assert.deepEqual(adapters[0]?.routes, ["opencode-go-plus"]);
	assert.ok(routes.get("/dsh-opencode-go-plus/models-info")); // surfaces stay up
});

test("info route reads the plugin's own model list", async (t) => {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "deepseek-v4-flash" }] }; }
	}));
	const { routes } = host();
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	assert.equal(res.statusCode, 200);
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(body.provider, "opencode-go");
	assert.equal(body.configured, 1);
	assert.deepEqual(body.models, ["deepseek-v4-flash"]);
});

test("refresh route writes the live list into the plugin's namespace", async (t) => {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "deepseek-v4-flash" }, { id: "glm-5.3" }, { id: "union-alpha" }] }; }
	}));
	const { routes, updates } = host();
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/models-refresh", {});
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(body.total, 3);
	assert.deepEqual(body.added, ["glm-5.3", "union-alpha"]);
	assert.deepEqual(body.removed, []);
	assert.equal(updates.length, 1);
	assert.equal(updates[0].ns, namespace);
	assert.deepEqual(updates[0].patch.models.map((model) => model.id), ["deepseek-v4-flash", "glm-5.3", "union-alpha"]);
});

test("apply route writes exactly the picked ids into the plugin's namespace", async () => {
	const { routes, updates } = host();
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/models-apply", { ids: ["deepseek-v4-flash", "union-alpha"] });
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.deepEqual(body.models, ["deepseek-v4-flash", "union-alpha"]);
	assert.equal(updates.length, 1);
	assert.equal(updates[0].ns, namespace);
	assert.deepEqual(updates[0].patch.models.map((model) => model.id), ["deepseek-v4-flash", "union-alpha"]);
});

test("apply route accepts an empty selection and disables every model", async () => {
	const { routes, updates } = host();
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/models-apply", { ids: [] });
	assert.equal(res.statusCode, 200);
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(body.total, 0);
	// `selected` + empty is the state that means "nothing enabled"; under the
	// default `catalog` an empty list would read as "serve everything"
	assert.equal(updates[0].patch.modelSource, "selected");
	assert.deepEqual(updates[0].patch.models, []);
});

test("apply route rejects a malformed ids field", async () => {
	const { routes } = host();
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/models-apply", { ids: "omen-alpha" });
	assert.equal(res.statusCode, 400);
	assert.match(JSON.parse(res.body).error, /ids must be an array/);
});

test("every directly used service is declared in inject", async (t) => {
	// Regression guard: accessing `ctx.settings` (routes, chat command) without
	// declaring it in `inject` fails at runtime with
	// "cannot get property \"settings\" without inject".
	const declared = new Set(inject);
	for (const service of ["llm", "settings", "webServer", "commands"]) {
		assert.ok(declared.has(service), `ctx.${service} is used directly but not declared in inject`);
	}
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "omen-alpha" }] }; }
	}));
	const { routes, commands, updates } = host();
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/models-apply", { ids: ["omen-alpha"] });
	assert.equal(updates.length, 1); // ctx.settings.update reached via the declared service
	const result = await commands.get("opencode-go-plus-refresh").handler();
	assert.equal(result.kind, "success"); // ctx.settings.get("locale") reached the same way
});

test("the request cap is the route default, not the model capability", async () => {
	// capability is 384000 for this model; a request must NOT ask for that much
	const config = {
		providerRoute: "r", baseURL: "https://example.test/v1", apiKeyEnv: "K", modelSource: "selected",
		retries: 0, timeoutMs: 5000, defaultContextWindow: 262144, defaultMaxTokens: 32768,
		models: [{ id: "deepseek-v4.1-flash" }]
	};
	const live = await fixtureCatalog();
	const adapter = new OpenCodeGoAdapter({
		options: () => config,
		resolveApiKey: async () => "k",
		metadata: () => live
	});
	const realized = await adapter.resolveModel("r", "deepseek-v4.1-flash");
	// the harness materializes `defaultMaxTokens` as the per-request cap
	assert.equal(realized.defaultMaxTokens, 32768);
	// while the model still reports its full output capability
	assert.ok(realized.context?.contextWindow === 1000000);

	// a route that raises its own default raises the request cap, bounded by
	// the model's capability and context window
	const bigger = { ...config, defaultMaxTokens: 999999 };
	const biggerAdapter = new OpenCodeGoAdapter({ options: () => bigger, resolveApiKey: async () => "k", metadata: () => live });
	assert.equal((await biggerAdapter.resolveModel("r", "deepseek-v4.1-flash")).defaultMaxTokens, 384000);
});




test("the three wire protocols are all available to the adapter", () => {
	// the gateway serves models on all three; pi-ai owns the encoding of each
	assert.deepEqual([...SUPPORTED_PROTOCOLS].sort(), ["anthropic-messages", "openai-completions", "openai-responses"]);
});

test("the settings schema accepts every protocol the runtime supports", () => {
	// Regression guard: `openai-responses` was missing from the schema's allowed
	// set, so the card could SELECT a responses model but the settings write was
	// refused — the model was unusable through the UI.
	assert.deepEqual([...WIRE_PROTOCOLS].sort(), [...SUPPORTED_PROTOCOLS].sort());
	for (const api of SUPPORTED_PROTOCOLS) {
		const configured = Config({ models: [{ id: "some-model", api }] });
		assert.equal(configured.models[0].api, api);
	}
	assert.throws(() => Config({ models: [{ id: "some-model", api: "not-a-protocol" }] }), /api must be one of/);
});

test("each protocol gets the endpoint shape its SDK expects", () => {
	// the Anthropic SDK appends /v1/messages itself, so it must NOT be given one
	assert.equal(endpointFor("https://x.test/v1", "anthropic-messages"), "https://x.test");
	assert.equal(endpointFor("https://x.test", "anthropic-messages"), "https://x.test");
	// the OpenAI SDKs append only the path, so the version segment must be there
	assert.equal(endpointFor("https://x.test", "openai-completions"), "https://x.test/v1");
	assert.equal(endpointFor("https://x.test", "openai-responses"), "https://x.test/v1");
	assert.equal(endpointFor("https://x.test/v1/", "openai-completions"), "https://x.test/v1");
});

test("a resolved entry becomes a pi-ai model on its own protocol", () => {
	const model = toPiModel({
		id: "union-alpha",
		resolved: {
			name: "Union Alpha Free",
			api: "anthropic-messages",
			reasoning: true,
			efforts: ["low", "high"],
			offWire: null,
			input: ["text", "image"],
			contextWindow: 262144,
			maxTokens: 131072
		},
		baseURL: "https://x.test/v1",
		provider: "opencode-go-plus"
	});
	// pi-ai dispatches on `api`, which is what lets one route serve mixed wires
	assert.equal(model.api, "anthropic-messages");
	assert.equal(model.baseUrl, "https://x.test");
	assert.equal(model.contextWindow, 262144);
	assert.equal(model.maxTokens, 131072);
	assert.deepEqual(model.input, ["text", "image"]);
	// pi-ai reads thinking levels off this map; `off` is the model's off wire
	assert.deepEqual(model.thinkingLevelMap, { off: null, low: "low", high: "high" });
});

test("a model without a declared protocol is refused loudly", async () => {
	// resolveEntry deliberately supplies no default wire: guessing one would
	// send union-alpha to chat completions, which answers 500
	assert.equal(resolveEntry("union-alpha", { id: "union-alpha" }, undefined).api, undefined);
	const config = {
		providerRoute: "r", baseURL: "https://x.test/v1", apiKeyEnv: "K", modelSource: "selected",
		retries: 0, timeoutMs: 5000, defaultContextWindow: 262144, defaultMaxTokens: 32768,
		models: [{ id: "union-alpha" }]
	};
	const adapter = new OpenCodeGoAdapter({
		options: () => config,
		resolveApiKey: async () => "k",
		metadata: () => new Map(),
		loadMetadata: async () => new Map() // catalog unavailable
	});
	await assert.rejects(
		adapter.resolveModel("r", "union-alpha"),
		/no known wire protocol/
	);
});

test("a stored entry carries everything an offline deployment needs", async () => {
	// the card materializes the protocol, so a stored entry no longer depends
	// on the live catalog being reachable
	const live = new Map([["grok-4.6", {
		name: "Grok 4.6", contextWindow: 500000, maxTokens: 500000,
		input: ["text", "image"], reasoning: true, efforts: ["low"], api: "openai-responses"
	}]]);
	const fields = catalogEntryFields("grok-4.6", live);
	assert.equal(fields.api, "openai-responses");
	assert.deepEqual(fields.input, ["text", "image"]);
	assert.equal(fields.contextWindow, 500000);

	// resolving that stored entry WITHOUT any catalog still yields its protocol
	const offline = resolveEntry("grok-4.6", fields, new Map());
	assert.equal(offline.api, "openai-responses");
	assert.equal(offline.contextWindow, 500000);
	assert.deepEqual(offline.input, ["text", "image"]);
	assert.equal(offline.reasoning, true);
	assert.deepEqual(offline.efforts, ["low"]);
});

test("user overrides win over catalog facts, field by field", () => {
	const live = new Map([["glm-5.3-flash", {
		name: "GLM-5.3-Flash", contextWindow: 1000000, maxTokens: 131072,
		input: ["text", "image"], reasoning: true, efforts: ["low", "high"], api: "openai-completions"
	}]]);
	const resolved = resolveEntry("glm-5.3-flash", { contextWindow: 4096, input: ["text"] }, live);
	assert.equal(resolved.contextWindow, 4096, "the user's value wins");
	assert.deepEqual(resolved.input, ["text"]);
	assert.equal(resolved.maxTokens, 131072, "untouched fields keep the catalog value");
	assert.equal(resolved.api, "openai-completions");
});

test("the live catalog is the only model source; an empty one lists nothing", () => {
	// no built-in snapshot by design: the catalog plus user config is all there is
	assert.deepEqual(catalogIds(new Map()), []);
	assert.deepEqual(servedEntries([], "catalog", new Map()), []);
	assert.deepEqual(catalogIds(new Map([["a", {}], ["b", {}]])), ["a", "b"]);
	// `selected` serves exactly what is configured, catalog or not
	assert.deepEqual(servedEntries([{ id: "x" }], "selected", new Map()), [{ id: "x" }]);
});

/** The fixture catalog in the Map form `resolveEntry` consumes. */
async function fixtureCatalog() {
	const { extractCatalog } = await import("../lib/modelsdev.js");
	return extractCatalog(MODELS_DEV_FIXTURE);
}

test("models.dev normalization extracts modalities, limits, efforts and off-wire", async () => {
	const { normalizeModel, supportedModalities, effortLevels, extractCatalog } = await import("../lib/modelsdev.js");
	// video/pdf are published but not carried by these wires, so they are dropped
	assert.deepEqual(supportedModalities(["text", "image", "video", "pdf"]), ["text", "image"]);
	assert.deepEqual(supportedModalities(undefined), []);
	assert.deepEqual(effortLevels([{ type: "effort", values: ["low", "high"] }]).efforts, ["low", "high"]);
	// "none" is the catalog's spelling of the off wire, not a selectable level
	assert.deepEqual(effortLevels([{ type: "effort", values: ["none", "low", "high"] }]), { efforts: ["low", "high"], offWire: "none" });

	const normalized = normalizeModel({
		name: "DeepSeek V4.1 Flash",
		reasoning: true,
		modalities: { input: ["text", "image"], output: ["text"] },
		limit: { context: 1000000, output: 384000 },
		reasoning_options: [{ type: "effort", values: ["low", "high", "max"] }]
	});
	assert.deepEqual(normalized, {
		name: "DeepSeek V4.1 Flash",
		contextWindow: 1000000,
		maxTokens: 384000,
		input: ["text", "image"],
		reasoning: true,
		efforts: ["low", "high", "max"]
	});

	// an unrelated provider must not leak into the opencode-go catalog
	const catalog = extractCatalog({
		opencode: { models: { "some-model": { name: "Other" } } },
		"opencode-go": { models: { "deepseek-v4.1-flash": { name: "DeepSeek V4.1 Flash" } } }
	});
	assert.deepEqual([...catalog.keys()], ["deepseek-v4.1-flash"]);
});

test("a configuration migrated from llm-pi-ai keeps its capabilities", async () => {
	const live = await fixtureCatalog();
	// pi-ai writes `input: []` on every entry and reads it as "defer to the
	// catalog"; taking it literally would strip image support on migration.
	assert.deepEqual(resolveEntry("deepseek-v4.1-flash", { input: [] }, live).input, ["text", "image"]);
	assert.deepEqual(resolveEntry("deepseek-v4.1-flash", {}, live).input, ["text", "image"]);
	// an explicit non-empty list still wins
	assert.deepEqual(resolveEntry("deepseek-v4.1-flash", { input: ["text"] }, live).input, ["text"]);

	// the same holds for the fields the entry-fields projection materializes
	const fields = catalogEntryFields("deepseek-v4.1-flash", live);
	assert.deepEqual(fields.input, ["text", "image"]);
	assert.equal(fields.contextWindow, 1000000);
	assert.equal(fields.maxTokens, 384000);
	assert.equal(fields.api, "openai-completions");

	// a pi-ai-shaped entry (name/capacities/input:[]) resolves to the same facts
	const migrated = resolveEntry("glm-5.3-flash", {
		name: "GLM-5.3-Flash (2x usage)",
		contextWindow: 1000000,
		maxTokens: 131072,
		input: [],
		compat: { chatTemplateKwargs: {}, chatTemplateArgs: {} }
	}, live);
	assert.equal(migrated.name, "GLM-5.3-Flash (2x usage)");
	assert.equal(migrated.contextWindow, 1000000);
	assert.deepEqual(migrated.input, ["text", "image"], "image support survives the migration");
	assert.equal(migrated.api, "openai-completions");
});


test("cordis inject guard: apply, every route and the command touch only declared services", async (t) => {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "omen-alpha" }] }; }
	}));
	const routes = new Map();
	const commands = new Map();
	const services = {
		// optional services, reachable only through ctx.get(...) — never as
		// ctx.credentials / ctx.attachments properties
		credentials: { resolve: async () => ({ value: "test-key" }) },
		llm: {
			registerAdapter: () => ({ replace() {} }),
			registerConfigurableProviders: () => ({ replace() {} }),
			registerModelDiscovery: () => () => {},
			listConfigurableProviders: () => []
		},
		settings: {
			register() {},
			installSection(owner, ns, schema, entry, hooks) {
				hooks.setSource(() => ({ providerRoute: "opencode-go-plus", baseURL: "https://example.test/v1", models: [] }));
				hooks.onChange?.();
			},
			get() { return undefined; },
			describe() { return []; },
			async update() {},
			async replace() {}
		},
		webServer: {
			register(route) { routes.set(route.path, route); return () => {}; },
			tapIndex() { return () => {}; }
		},
		commands: {
			register(command) { commands.set(command.name, command); return () => {}; }
		}
	};
	// Access to a service the plugin did not declare in `inject` throws exactly
	// like cordis does; `ctx.get(name)` is the sanctioned optional accessor.
	const ctx = new Proxy({
		effect(run) { return run(); },
		get(name) { return services[name]; },
		inject(_names, run) { run(); },
		logger: { warn() {}, error() {} }
	}, {
		get(target, prop) {
			if (typeof prop !== "string" || prop in target) return Reflect.get(target, prop);
			if (!inject.includes(prop)) throw new Error(`cannot get property "${prop}" without inject`);
			return services[prop];
		}
	});
	apply(ctx);
	const req = (body, method = body === undefined ? "GET" : "POST") => ({
		method,
		headers: method === "POST" ? { "content-type": "application/json" } : {},
		on(ev, fn) {
			if (ev === "data" && body !== undefined) fn(Buffer.from(JSON.stringify(body)));
			if (ev === "end") fn();
		}
	});
	for (const [path, body, method] of [
		["/dsh-opencode-go-plus/models-info", undefined, "GET"],
		["/dsh-opencode-go-plus/models-refresh", {}, "POST"],
		["/dsh-opencode-go-plus/models-check", {}, "POST"],
		["/dsh-opencode-go-plus/models-apply", { ids: ["omen-alpha"] }, "POST"],
		["/dsh-opencode-go-plus/config", undefined, "GET"],
		["/dsh-opencode-go-plus/config", { baseURL: "https://example.test/v1" }, "POST"],
		["/dsh-opencode-go-plus/test", {}, "POST"]
	]) {
		const res = response();
		await routes.get(path).handler(req(body, method), res);
		assert.notEqual(res.statusCode, 500, `${path} failed: ${res.body}`);
	}
	const result = await commands.get("opencode-go-plus-refresh").handler();
	assert.equal(result.kind, "success");
});

test("config route reads and writes baseURL plus the key via credentials", async () => {
	const { routes, updates } = host();
	// GET reports the effective connection facts without leaking the key value
	const getRes = response();
	await routes.get("/dsh-opencode-go-plus/config").handler({ method: "GET" }, getRes);
	const read = JSON.parse(getRes.body);
	assert.equal(read.ok, true);
	assert.equal(read.apiKeyEnv, "OPENCODE_GO_API_KEY");
	assert.equal(read.keyConfigured, true);
	assert.equal(read.modelSource, "catalog");

	// POST writes baseURL through settings and the key through credentials
	const setRes = response();
	await routes.get("/dsh-opencode-go-plus/config").handler({
		method: "POST",
		headers: { "content-type": "application/json" },
		on(ev, fn) {
			if (ev === "data") fn(Buffer.from(JSON.stringify({ baseURL: "  https://relay.example.net/v1  ", apiKey: "  sk-test  " })));
			if (ev === "end") fn();
		}
	}, setRes);
	const saved = JSON.parse(setRes.body);
	assert.equal(saved.ok, true);
	// trimmed, and the response reflects the NEW value (not the initial one)
	assert.equal(saved.baseURL, "https://relay.example.net/v1");
	assert.equal(updates.at(-1).patch.baseURL, "https://relay.example.net/v1");
	// the key lands in the credentials seam, trimmed, never in settings
	assert.deepEqual(storedCredentials, [["OPENCODE_GO_API_KEY", "sk-test"]]);
	assert.equal("apiKey" in updates.at(-1).patch, false);
});

test("DSH 0.1.7 starts without installSection/get and persists ordinary Loader Config", async () => {
	const mounted = host({ settingsApi: "modern" });
	const { routes, updates, configEdits, presentations } = mounted;
	assert.deepEqual(presentations, [{ auto: false }]);
	assert.deepEqual(updates, [], "the modern Settings form writer must not receive ordinary Config fields");

	const configRes = response();
	await routes.get("/dsh-opencode-go-plus/config").handler({
		method: "POST",
		headers: { "content-type": "application/json" },
		on(ev, fn) {
			if (ev === "data") fn(Buffer.from(JSON.stringify({ baseURL: "https://modern.example/v1" })));
			if (ev === "end") fn();
		}
	}, configRes);
	assert.equal(configRes.statusCode, 200);
	assert.equal(JSON.parse(configRes.body).baseURL, "https://modern.example/v1");
	assert.equal(configEdits.at(-1).baseURL, "https://modern.example/v1");

	const modelsRes = await mutationRoute(routes, "/dsh-opencode-go-plus/models-apply", { ids: [] });
	assert.equal(modelsRes.statusCode, 200);
	assert.equal(configEdits.at(-1).baseURL, "https://modern.example/v1", "later edits preserve the current profile config");
	assert.equal(configEdits.at(-1).modelSource, "selected");
	assert.deepEqual(configEdits.at(-1).models, []);
	assert.deepEqual(updates, []);
	mounted.dispose();
});

test("config route refuses a malformed baseURL and a bad key ref", async () => {
	const { routes } = host();
	const bad = async (payload) => {
		const res = response();
		await routes.get("/dsh-opencode-go-plus/config").handler({
			method: "POST",
			headers: { "content-type": "application/json" },
			on(ev, fn) {
				if (ev === "data") fn(Buffer.from(JSON.stringify(payload)));
				if (ev === "end") fn();
			}
		}, res);
		return { status: res.statusCode, body: JSON.parse(res.body) };
	};
	assert.match((await bad({ baseURL: "ftp://nope" })).body.error, /http/);
	assert.match((await bad({ apiKeyEnv: "9bad ref" })).body.error, /environment-variable style/);
	assert.equal((await bad({ baseURL: "" })).body.ok, false);
});

test("the connection test rejects a bad key instead of trusting the model listing", async (t) => {
	// `/v1/models` answers 200 for ANY key, so a probe that used it would call a
	// bogus credential healthy. The real probe must POST to a completion
	// endpoint and read the auth verdict.
	/** Gateway probe requests only (the mount's models.dev fetch is unrelated). */
	const probes = [];
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (init?.method === "POST") probes.push({ url: String(url), body: JSON.parse(init?.body ?? "{}") });
		return {
			ok: false,
			status: 401,
			headers: new Map(),
			async text() { return JSON.stringify({ error: { message: "Invalid API key.", type: "AuthError" } }); }
		};
	});
	const rejected = host();
	const rejectedRes = await mutationRoute(rejected.routes, "/dsh-opencode-go-plus/test", {});
	assert.equal(rejectedRes.statusCode, 502);
	const rejectedBody = JSON.parse(rejectedRes.body);
	assert.equal(rejectedBody.ok, false);
	assert.match(rejectedBody.error, /Invalid API key/);
	// it must have hit a completion endpoint, never the unauthenticated listing
	assert.ok(probes.length > 0, "expected at least one gateway probe");
	for (const call of probes) {
		assert.doesNotMatch(call.url, /\/models$/);
		// the probe body is refused before generation, so it costs no tokens
		assert.deepEqual(call.body.messages, []);
	}

	// a key the gateway accepts, with the body refused for being invalid
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (init?.method === "POST") probes.push({ url: String(url), body: JSON.parse(init?.body ?? "{}") });
		return {
			ok: false,
			status: 400,
			headers: new Map(),
			async text() { return JSON.stringify({ error: { type: "invalid_request_error", message: "messages must not be empty" } }); }
		};
	});
	const accepted = host();
	const acceptedRes = await mutationRoute(accepted.routes, "/dsh-opencode-go-plus/test", {});
	const acceptedBody = JSON.parse(acceptedRes.body);
	assert.equal(acceptedBody.ok, true, "a 400 that is not an auth failure means the key passed");
	assert.equal(Array.isArray(acceptedBody.checks), true);
});

test("a 403 model block is not reported as a rejected credential", async (t) => {
	// This gateway refuses a policy or region block with 403 (DataPolicyError
	// for opt-in models, RegionError for geo-blocked ones) while the credential
	// itself is fine. Folding that into an auth failure made the card blame the
	// key and hid the real reason behind "invalid API key".
	t.mock.method(globalThis, "fetch", async (url, init) => {
		// leave the mount's background catalog fetch alone
		if (init?.method !== "POST") {
			return { ok: true, status: 200, headers: new Map(), async text() { return "{}"; } };
		}
		return {
			ok: false,
			status: 403,
			headers: new Map(),
			async text() {
				return JSON.stringify({ type: "error", error: { type: "RegionError", message: "This model is not available in your country." } });
			}
		};
	});
	const { routes } = host();
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/test", {});
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true, "a 403 is a model block, not a credential failure");
	assert.ok(body.checks.length > 0, "expected at least one probe");
	for (const check of body.checks) {
		assert.equal(check.verdict, "accepted", "the key was read and accepted");
		// flagged so the card can say the model is blocked rather than implying
		// that everything about that protocol works
		assert.equal(check.blocked, true);
		assert.match(check.detail, /not available in your country/);
	}
});

test("the connection test probes the field values, not the saved ones", async (t) => {
	// The Test button must answer "do these values work?" before anything is
	// saved. It used to ignore the request body and probe the stored config, so
	// a freshly pasted URL or key reported the health of the OLD connection and
	// the result looked unrelated to what was on screen.
	const probes = [];
	t.mock.method(globalThis, "fetch", async (url, init) => {
		// leave the mount's background catalog fetch alone
		if (init?.method !== "POST") {
			return { ok: true, status: 200, headers: new Map(), async text() { return "{}"; } };
		}
		const headers = init?.headers ?? {};
		const raw = headers.authorization ?? headers["x-api-key"];
		probes.push({ url: String(url), auth: String(raw).replace(/^Bearer\s+/i, "") });
		return { ok: false, status: 400, headers: new Map(), async text() { return '{"error":{"type":"invalid_request_error","message":"messages must not be empty"}}'; } };
	});
	const { routes } = host({ credential: "sk-stored" });
	const res = response();
	await routes.get("/dsh-opencode-go-plus/test").handler({
		method: "POST",
		headers: { "content-type": "application/json" },
		on(ev, fn) {
			if (ev === "data") fn(Buffer.from(JSON.stringify({ baseURL: "https://draft.example.net/v1", apiKey: "sk-typed" })));
			if (ev === "end") fn();
		}
	}, res);
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.ok(probes.length > 0, "expected at least one probe");
	for (const probe of probes) {
		// the draft URL was probed, never the saved one
		assert.match(probe.url, /draft\.example\.net/);
		assert.doesNotMatch(probe.url, /gateway\.example\.test/);
		assert.equal(probe.auth, "sk-typed", "the typed key must be the one tested");
	}
	// the reported target is what was tested, so a draft test is unambiguous
	assert.equal(body.baseURL, "https://draft.example.net/v1");
	// testing is a read-only operation: it must never persist the draft
	assert.deepEqual(storedCredentials, [], "testing must not save the credential");
});

test("an empty key field reuses the stored credential when testing", async (t) => {
	// Matches the Save rule: blank means "keep what is stored", so testing with
	// the key field untouched must still authenticate.
	const auths = [];
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (init?.method !== "POST") {
			return { ok: true, status: 200, headers: new Map(), async text() { return "{}"; } };
		}
		const headers = init?.headers ?? {};
		const raw = headers.authorization ?? headers["x-api-key"];
		auths.push(String(raw).replace(/^Bearer\s+/i, ""));
		return { ok: false, status: 400, headers: new Map(), async text() { return '{"error":{"type":"invalid_request_error"}}'; } };
	});
	const { routes } = host({ credential: "sk-stored" });
	const res = response();
	await routes.get("/dsh-opencode-go-plus/test").handler({
		method: "POST",
		headers: { "content-type": "application/json" },
		on(ev, fn) {
			if (ev === "data") fn(Buffer.from(JSON.stringify({ baseURL: "https://draft.example.net/v1", apiKey: "" })));
			if (ev === "end") fn();
		}
	}, res);
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.ok(auths.length > 0);
	for (const auth of auths) assert.equal(auth, "sk-stored");
	assert.deepEqual(storedCredentials, []);

	// whitespace-only is blank too, and must not be probed as a literal key
	auths.length = 0;
	const wsRes = response();
	await routes.get("/dsh-opencode-go-plus/test").handler({
		method: "POST",
		headers: { "content-type": "application/json" },
		on(ev, fn) {
			if (ev === "data") fn(Buffer.from(JSON.stringify({ baseURL: "https://draft.example.net/v1", apiKey: "   " })));
			if (ev === "end") fn();
		}
	}, wsRes);
	assert.equal(JSON.parse(wsRes.body).ok, true);
	assert.ok(auths.length > 0);
	for (const auth of auths) assert.equal(auth, "sk-stored");
});

test("the connection test probes every protocol the configuration uses", async (t) => {
	const seen = [];
	t.mock.method(globalThis, "fetch", async (url, init) => {
		// ignore the mount's background models.dev fetch
		if (init?.method === "POST") seen.push({ url: String(url), headers: init?.headers ?? {} });
		return { ok: false, status: 400, headers: new Map(), async text() { return '{"error":{"type":"invalid_request_error"}}'; } };
	});
	// union-alpha is the anthropic-wire model; the rest are openai-compatible
	const { routes } = host({ models: [{ id: "glm-5.3-flash" }, { id: "union-alpha" }] });
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/test", {});
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(body.checks.length, 2, "one probe per wire protocol in use");
	const paths = seen.map((call) => call.url.replace(/^https?:\/\/[^/]+/, ""));
	assert.ok(paths.some((path) => path.endsWith("/chat/completions")));
	assert.ok(paths.some((path) => path.endsWith("/messages")));
	// the two paths carry DIFFERENT credentials headers, which is why both matter
	const anthropic = seen.find((call) => call.url.endsWith("/messages"));
	assert.ok(anthropic.headers["x-api-key"] !== undefined);
	assert.equal(anthropic.headers["anthropic-version"], "2023-06-01");
	const openai = seen.find((call) => call.url.endsWith("/chat/completions"));
	assert.match(String(openai.headers.authorization), /^Bearer /);
});

test("models-info reports key status, source and stale enabled models", async (t) => {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "omen-alpha" }] }; }
	}));
	const { routes } = host();
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(body.keyConfigured, true);
	assert.equal(body.modelSource, "catalog");
	// the configured model deepseek-v4-flash is no longer offered by the gateway
	assert.deepEqual(body.stale, ["deepseek-v4-flash"]);
});

test("models-info flags a model the catalog has dropped", async (t) => {
	// The gateway still advertises `ghost-model`, so it is not stale, but the
	// catalog has stopped describing it — which is what happened to union-alpha
	// before the provider retired it. Free to compute (no request), so the card
	// can say it on every load.
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "ghost-model" }, { id: "glm-5.3-flash" }] }; }
	}));
	const { routes } = host({ models: [{ id: "ghost-model" }, { id: "glm-5.3-flash" }] });
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	const body = JSON.parse(res.body);
	assert.deepEqual(body.stale, [], "the gateway still lists both");
	assert.deepEqual(body.undocumented, ["ghost-model"], "glm-5.3-flash is documented, ghost-model is not");
});

test("models-info returns the live list as candidates, described and flagged", async (t) => {
	// One payload now carries what used to need two routes. It has to describe a
	// model the same way the old candidate route did, because the card renders
	// this list directly.
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "ghost-model" }, { id: "glm-5.3-flash" }, { id: "omen-alpha" }] }; }
	}));
	const { routes } = host({
		models: [
			// documented: the catalog supplies the facts
			{ id: "glm-5.3-flash", name: "ignored, catalog wins" },
			// undocumented: only the stored entry describes it
			{ id: "ghost-model", api: "anthropic-messages", name: "Ghost", contextWindow: 111111, maxTokens: 2222, input: ["text"], reasoning: true }
		]
	});
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	const body = JSON.parse(res.body);
	assert.equal(Array.isArray(body.candidates), true, "candidates must be sent");
	// the gateway's live order, every model, so nothing needs a second request
	assert.deepEqual(body.candidates.map((c) => c.id), ["ghost-model", "glm-5.3-flash", "omen-alpha"]);
	// omen-alpha is live but not enabled
	assert.deepEqual(body.candidates.filter((c) => c.enabled).map((c) => c.id), ["ghost-model", "glm-5.3-flash"]);

	const documented = body.candidates.find((c) => c.id === "glm-5.3-flash");
	assert.equal(documented.name, "GLM-5.3-Flash");
	assert.equal(documented.contextWindow, 1000000);
	assert.deepEqual(documented.input, ["text", "image"]);
	assert.equal(documented.undocumented, undefined);

	const ghost = body.candidates.find((c) => c.id === "ghost-model");
	// the stored fallback, plus the mark, so the card can say it is undocumented
	assert.equal(ghost.api, "anthropic-messages");
	assert.equal(ghost.contextWindow, 111111);
	assert.equal(ghost.name, "Ghost");
	assert.equal(ghost.undocumented, true);
	// neither the catalog nor the stored entry lists effort levels, so there is
	// nothing for the picker to offer beyond the model's default
	assert.equal(ghost.efforts, null);

	// the gateway still advertises ghost-model, so it is not stale
	assert.deepEqual(body.stale, []);
	assert.deepEqual(body.undocumented, ["ghost-model"]);
	// and the card needs the URL the list came from
	assert.match(String(body.via), /\/models$/);
});

test("models-info still lists the served set when the live list is unavailable", async (t) => {
	// Degraded, not broken: the gateway listing failed, so there are no
	// candidates to offer, but what is served is still real and worth showing.
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (init?.method === "POST") {
			return { ok: false, status: 400, headers: new Map(), async text() { return "{}"; } };
		}
		throw new Error("gateway unreachable");
	});
	const { routes } = host({ models: [{ id: "glm-5.3-flash" }] });
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true, "the payload still succeeds");
	assert.match(String(body.liveError), /unreachable/);
	// the served set is listed, so the card is not blank
	assert.deepEqual(body.candidates.map((c) => c.id), ["glm-5.3-flash"]);
	assert.equal(body.candidates[0].enabled, true);
	// staleness cannot be judged against a list that never arrived
	assert.equal(body.stale, undefined);
});

test("models-check probes every enabled model and separates retired from blocked", async (t) => {
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (init?.method !== "POST") {
			return { ok: true, status: 200, headers: new Map(), async json() { return { data: [] }; }, async text() { return '{"data":[]}'; } };
		}
		const model = JSON.parse(init.body).model;
		// Each response is what the gateway really answers an empty probe with.
		const byModel = {
			// live: refused during validation, so the model itself answered
			"glm-5.3-flash": { status: 400, body: { error: { type: "invalid_request_error", message: "messages must not be empty" } } },
			// advertised, but the provider has retired it
			"union-alpha": { status: 400, body: { error: { message: "Error from provider (Console Go): Upstream request failed: Model is unavailable." } } },
			// alive but this account may not use it
			"muse-spark-1.3-contributor": { status: 403, body: { type: "error", error: { type: "DataPolicyError", message: "requires explicit opt in: https://x/go" } } },
			// transient upstream failure: availability cannot be decided
			"broken-model": { status: 503, body: { error: { message: "upstream unavailable" } } }
		};
		const hit = byModel[model] ?? { status: 400, body: { error: { message: "messages must not be empty" } } };
		return { ok: false, status: hit.status, headers: new Map(), async text() { return JSON.stringify(hit.body); } };
	});
	const { routes } = host({
		// the three wire protocols, so a per-protocol check would collapse them
		models: [
			{ id: "glm-5.3-flash", api: "openai-completions" },
			{ id: "union-alpha", api: "anthropic-messages" },
			{ id: "muse-spark-1.3-contributor", api: "openai-responses" },
			{ id: "broken-model", api: "openai-completions" }
		]
	});
	const res = await mutationRoute(routes, "/dsh-opencode-go-plus/models-check", {});
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(body.checked, 4, "every enabled model is probed, not one per wire");
	assert.deepEqual(body.unavailable, ["union-alpha"]);
	assert.deepEqual(body.blocked, ["muse-spark-1.3-contributor"]);
	assert.deepEqual(body.unknown, ["broken-model"]);
	const byId = new Map(body.checks.map((check) => [check.model, check.availability]));
	assert.equal(byId.get("glm-5.3-flash"), "available", "a validation refusal means the model answered");
	assert.equal(byId.get("union-alpha"), "unavailable");
	assert.equal(byId.get("muse-spark-1.3-contributor"), "blocked");
	assert.equal(byId.get("broken-model"), "unknown");
	// a retired model must never be reported as merely blocked, or the card
	// would invite the user to fix a policy that is not the problem
	assert.equal(body.blocked.includes("union-alpha"), false);
});

/**
 * A minimal hook runtime for the hand-written card: synchronous re-render, so
 * a dispatched event's effect on the rendered tree can be asserted directly.
 */
function createCardRuntime() {
	/** One hook-state entry per mounted component, like React's per-fiber slots. */
	const entries = [];
	const byComponent = new Map();
	/** The entry currently rendering, so hooks bind to the right component. */
	let current = null;
	const sameDeps = (left, right) => left === undefined || right === undefined
		? left === right
		: left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
	/** Run newly scheduled effects; re-run ones whose deps changed, like React. */
	const runEffects = (entry) => {
		for (let slot = 0; slot < entry.pending.length; slot++) {
			const next = entry.pending[slot];
			if (next === undefined) continue;
			const previous = entry.effectSlots[slot];
			if (previous !== undefined && sameDeps(previous.deps, next.deps)) continue;
			if (typeof previous?.cleanup === "function") previous.cleanup();
			const record = { deps: next.deps, cleanup: undefined };
			entry.effectSlots[slot] = record;
			record.cleanup = next.fn();
		}
		entry.pending = [];
	};
	const render = (entry) => {
		const previous = current;
		current = entry;
		entry.cursor = 0;
		entry.pending = [];
		entry.tree = entry.component(entry.props);
		current = previous;
		runEffects(entry);
		return entry.tree;
	};
	const react = {
		useState: (init) => {
			const entry = current;
			const index = entry.cursor++;
			if (index >= entry.states.length) entry.states[index] = typeof init === "function" ? init() : init;
			return [entry.states[index], (next) => {
				entry.states[index] = typeof next === "function" ? next(entry.states[index]) : next;
				// Re-render only this component: the card flipping its usage switch
				// must not look like a state change of the sidebar widget, and vice
				// versa — that is what makes the two-component signal test honest.
				if (entry.mounted) render(entry);
			}];
		},
		// The usage widget keeps a bounded-retry counter here; identity across
		// renders is what makes it a counter rather than a per-render reset.
		useRef: (init) => {
			const entry = current;
			const index = entry.cursor++;
			if (index >= entry.states.length) entry.states[index] = { current: typeof init === "function" ? init() : init };
			return entry.states[index];
		},
		// Slot-indexed effect state with dependency checks, so the widget's
		// `[stamp]` poll effect re-runs on a toggle exactly like React would.
		useEffect: (fn, deps) => {
			const entry = current;
			const slot = entry.cursor++;
			entry.pending[slot] = { fn, deps };
		},
		useCallback: (fn) => fn
	};
	const jsx = (type, props) => ({ type, props: props || {} });
	return {
		react,
		jsx,
		/**
		 * Render a component (running its effects) and return its entry — so one
		 * runtime can host the settings card AND the sidebar widget and a test can
		 * inspect each tree separately. Mounting the same component again
		 * re-renders the SAME entry, as React does when props change.
		 */
		mount(component, props) {
			let entry = byComponent.get(component);
			if (entry === undefined) {
				entry = { states: [], cursor: 0, pending: [], effectSlots: [], mounted: false, tree: null, component, props };
				byComponent.set(component, entry);
				entries.push(entry);
			}
			entry.props = props;
			render(entry);
			entry.mounted = true;
			return entry;
		},
		/** Run every cleanup (what unmounting means for this runtime). */
		unmount() {
			for (const entry of entries) {
				for (const slot of entry.effectSlots) {
					if (typeof slot?.cleanup === "function") slot.cleanup();
				}
				entry.mounted = false;
			}
		},
		/** The tree existing tests drive: the first mounted component. */
		get tree() { return entries.length > 0 ? entries[0].tree : null; }
	};
}

/** Every node in a rendered tree matching `predicate`, in document order. */
function findAll(tree, predicate) {
	const found = [];
	const walk = (node) => {
		if (node === null || node === undefined || typeof node !== "object") return;
		if (Array.isArray(node)) { for (const entry of node) walk(entry); return; }
		if (predicate(node)) found.push(node);
		for (const value of Object.values(node.props || {})) walk(value);
	};
	walk(tree);
	return found;
}

/** The first button whose label is exactly `label`. */
function buttonByLabel(tree, label) {
	return findAll(tree, (node) => node.type === "button" && node.props.children === label)[0];
}

/** Let queued promise callbacks settle (the loads resolve a microtask later). */
function settle() {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Load the card bundle, mount the component, and drive it to the fetched
 * state with a mocked gateway.
 * @param {{ candidates: Array<Record<string, unknown>>, configured: string[] }} data
 */
/**
 * Resolve the bundle's English dictionary the way the harness would, so tests
 * assert on the strings a user actually sees. Locale falls back to `en` here
 * only because these tests assert English copy.
 */
function makeTranslator(dictionaries) {
	const dict = dictionaries.en;
	return (key, params) => {
		const template = dict[key] ?? key;
		if (!params) return template;
		return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
	};
}

/** A locale-service stub whose `bind()` returns the given translator. */
function localeStub(t) {
	return { register() {}, bind() { return t; } };
}

async function mountCardWithCandidates(data) {
	const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
	let registration;
	const context = {
		window: { __ModuleLoader__: { load(value) { registration = value; } } },
		document: {
			querySelector() { return {}; },
			createElement() { return { dataset: {}, textContent: "" }; },
			head: { appendChild() {} }
		},
		// the bundle runs inside its own vm context and needs the mocked fetch
		fetch: (...args) => globalThis.fetch(...args),
		setInterval: (...args) => globalThis.setInterval(...args),
		clearInterval: (timer) => globalThis.clearInterval(timer),
		setTimeout: (...args) => globalThis.setTimeout(...args),
		clearTimeout: (timer) => globalThis.clearTimeout(timer)
	};
	vm.runInNewContext(source, context);
	/** The committed selection; mutating it models a real settings write. */
	let served = new Set(data.configured);
	const payloadFor = (url, init) => {
		if (url.endsWith("/models-info")) {
			// The card gets its whole list from this one payload: the gateway's
			// live candidates with the served ones checked. Candidates come only
			// from the LIVE list, so a model that is enabled but no longer on the
			// gateway stays absent — the situation a stale entry describes.
			const candidates = (data.candidates ?? []).map((c) => ({ ...c, enabled: served.has(c.id) }));
			return {
				ok: true, provider: "opencode-go-plus", configured: served.size,
				models: [...served], modelSource: "selected", fromCatalog: false,
				stale: (data.stale ?? []).filter((id) => served.has(id)),
				candidates,
				via: "https://example.test/v1/models",
				undocumented: data.undocumented ?? [],
				conflicts: data.conflicts ?? []
			};
		}
		if (url.endsWith("/remove-route")) return { ok: true, removed: "opencode-go", remaining: [] };
		if (url.endsWith("/login/status")) {
			return data.loginStatus ?? { ok: true, state: "idle", signedIn: false, keyConfigured: false, gatewayOfficial: true };
		}
		if (url.endsWith("/login/start")) {
			return data.loginStart ?? {
				ok: true, state: "pending", userCode: "ABCD-EFGH",
				url: "https://opencode.ai/console/device?user_code=ABCD-EFGH&client_id=oac_plugin",
				expiresAt: Date.now() + 600000
			};
		}
		if (url.endsWith("/login/cancel")) {
			return data.loginCancel ?? { ok: true, state: "idle", signedIn: false, keyConfigured: false, gatewayOfficial: true };
		}
		if (url.endsWith("/login/workspace")) {
			const chosen = init?.body ? JSON.parse(init.body).workspaceId : "";
			return data.loginWorkspace ?? {
				ok: true, state: "approved", signedIn: true, keyConfigured: false, gatewayOfficial: true,
				workspaceId: chosen, workspaceName: chosen
			};
		}
		if (url.endsWith("/logout")) {
			return { ok: true, state: "idle", signedIn: false, keyConfigured: false, gatewayOfficial: true };
		}
		if (url.endsWith("/config")) {
			return {
				ok: true, baseURL: "https://opencode.ai/zen/go",
				apiKeyEnv: "OPENCODE_GO_API_KEY", keyConfigured: true, modelSource: "selected",
				gatewayOfficial: true, showUsage: true,
				...(data.config ?? {})
			};
		}
		// echo the committed ids so a test can assert exactly what was written,
		// and remember them so the follow-up models-info reflects the commit
		if (url.endsWith("/models-apply")) {
			const ids = init?.body ? (JSON.parse(init.body).ids ?? []) : [];
			served = new Set(ids);
			return { ok: true, total: ids.length, models: ids };
		}
		if (url.endsWith("/test")) {
			return {
				ok: true, baseURL: "https://example.test/v1", apiKeyEnv: "OPENCODE_GO_API_KEY",
				ms: 12, models: 1,
				checks: [{ ok: true, status: 400, api: "openai-completions", model: "glm-5.3-flash", verdict: "accepted", detail: "messages must not be empty" }]
			};
		}
		if (url.endsWith("/models-check")) {
			return {
				ok: true, ms: 30, checked: 2,
				unavailable: data.unavailable ?? [],
				blocked: data.blocked ?? [],
				unknown: data.unknown ?? [],
				checks: []
			};
		}
		if (url.endsWith("/usage")) {
			return data.usage ?? {
				ok: true,
				windows: [{ id: "rolling", label: "rolling", percent: 12, status: "ok", resetsAt: new Date(Date.now() + 3600000).toISOString() }]
			};
		}
		return { ok: false, error: `unexpected ${url}` };
	};
	const calls = [];
	const previousFetch = globalThis.fetch;
	globalThis.fetch = async (url, init) => {
		calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body });
		return { status: 200, ok: true, json: async () => payloadFor(String(url), init) };
	};
	try {
		// the runtime must exist before the factory captures its hooks
		const card = createCardRuntime();
		const plugin = registration.factory((name) => name === "react" ? card.react : { jsx: card.jsx, jsxs: card.jsx });
		/** Every slot registration, keyed by slot name. */
		const slots = new Map();
		plugin.apply({
			effect(run) { return run(); },
			locale: localeStub(makeTranslator(plugin.dictionaries)),
			slots: {
				inject(_name, run) { return run(); },
				register(options, component) { slots.set(options.name, { options, component }); return () => {}; }
			}
		});
		// The bundle also registers the sidebar usage widget; the card tests have
		// to mount the configuration card, which the current DSH renders through
		// `plugins.bundle.config`.
		card.mount(slots.get("plugins.bundle.config").component, { t: makeTranslator(plugin.dictionaries) });
		await settle();
		// The mount effect loads the live list, so the card is fully populated
		// without any button press — that is the point of merging the routes.
		card.calls = calls;
		card.slots = slots;
		// the removal POST fires after this helper returns, so the caller
		// restores the mock itself via card.restoreFetch() once done asserting
		card.restoreFetch = () => {
			globalThis.fetch = previousFetch;
			card.unmount();
		};
		return card;
	} catch (error) {
		globalThis.fetch = previousFetch;
		throw error;
	}
}

const CANDIDATES = [
	{ id: "glm-5.3-flash", name: "GLM-5.3-Flash", input: ["text", "image"], contextWindow: 1000000, maxTokens: 131072, enabled: true },
	{ id: "omen-alpha", name: "Omen Alpha", input: ["text", "image"], contextWindow: 500000, maxTokens: 128000, enabled: true },
	{ id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", input: ["text", "image"], contextWindow: 1000000, maxTokens: 384000, enabled: false },
	{ id: "union-alpha", name: "Union Alpha Free", input: ["text", "image"], contextWindow: 262144, maxTokens: 131072, enabled: false }
];
/**
 * The ids of the checked candidate rows CURRENTLY RENDERED — so assert with no
 * search/filter active when the question is about the whole selection.
 */
function checkedIds(tree) {
	const rows = findAll(tree, (node) => node.type === "label" && node.props.className === "ocgp-cand");
	return rows.filter((row) => findAll(row, (n) => n.type === "input" && n.props.checked === true).length > 0)
		.map((row) => row.props["data-model"]);
}
function setSearch(card, text) {
	const box = findAll(card.tree, (node) => node.type === "input" && node.props.type === "search")[0];
	box.props.onChange({ target: { value: text } });
}
function pressScope(card, label) {
	const button = findAll(card.tree, (node) => node.type === "button" && node.props["aria-pressed"] !== undefined
		&& node.props.children === label)[0];
	button.props.onClick();
}

/**
 * A sibling route pointing at the SAME gateway as the host's own route, plus an
 * unrelated one — the pair a conflict scan has to tell apart.
 */
const SIBLING_ROUTES = [
	// configured, and pointing at the same service
	{ provider: "opencode-go", displayName: "opencode-go", settingsNs: "llm-pi-ai", settingsPath: ["providers", "opencode-go"] },
	// configured, but a different service
	{ provider: "xhs", displayName: "xhs", settingsNs: "llm-pi-ai", settingsPath: ["providers", "xhs"] },
	// present in the DIRECTORY only — pi-ai ships it as addable, the user has
	// not added it, so it must never be reported
	{ provider: "anthropic", displayName: "anthropic", settingsNs: "llm-pi-ai", settingsPath: ["providers", "anthropic"] },
	// a variant route for the same service: `llm-pi-ai` lists every CONFIGURED
	// profile in the directory, so a variant appears here as soon as it is added
	{ provider: "opencode-go-anthropic", displayName: "opencode-go-anthropic", settingsNs: "llm-pi-ai", settingsPath: ["providers", "opencode-go-anthropic"] }
];
const SIBLING_SECTIONS = {
	"llm-pi-ai": {
		providers: {
			"opencode-go": { baseURL: "https://gateway.example.test/v1", apiKeyEnv: "OPENCODE_GO_API_KEY", models: [{ id: "a" }, { id: "b" }] },
			xhs: { baseURL: "https://unrelated.example.test/v1", apiKeyEnv: "XHS_API_KEY", models: [{ id: "c" }] }
			// `anthropic` is absent on purpose: it is addable but not added
		}
	}
};

function listingMock(t) {
	t.mock.method(globalThis, "fetch", async () => ({
		ok: true,
		headers: new Map([["content-type", "application/json"]]),
		async json() { return { data: [{ id: "deepseek-v4-flash" }] }; }
	}));
}

function postRoute(routes, path, body) {
	return mutationRoute(routes, path, body);
}

test("a conflicting route is also reported in the log, not only on the card", async (t) => {
	listingMock(t);
	// the card is the actionable surface, but a user staring at duplicated picker
	// entries may never open it — so the same finding is logged at mount
	const { warnings } = host({ configurable: SIBLING_ROUTES, userSections: SIBLING_SECTIONS });
	const conflictWarning = warnings.find((line) => line.includes("also configured on"));
	assert.ok(conflictWarning, `expected a conflict warning, got: ${JSON.stringify(warnings)}`);
	assert.match(conflictWarning, /"opencode-go"/);
	// and it must not fire for a configuration with no conflict
	const clean = host({ configurable: SIBLING_ROUTES, userSections: { "llm-pi-ai": { providers: { xhs: {} } } } });
	assert.equal(clean.warnings.some((line) => line.includes("also configured on")), false);
});

test("a configured OpenCode GO route elsewhere is reported as a conflict", async (t) => {
	listingMock(t);
	const { routes } = host({ configurable: SIBLING_ROUTES, userSections: SIBLING_SECTIONS });
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	const body = JSON.parse(res.body);
	// the identity is the provider key, not the URL: `opencode-go` is OpenCode GO
	// whether it points at a relay or at the official domain. `xhs` is a
	// different service, and `anthropic` is only addable — neither is reported.
	assert.equal(body.conflicts.length, 1);
	const conflict = body.conflicts[0];
	assert.equal(conflict.provider, "opencode-go");
	assert.equal(conflict.settingsNs, "llm-pi-ai");
	assert.deepEqual(conflict.settingsPath, ["providers", "opencode-go"]);
	assert.equal(conflict.modelCount, 2);
	assert.equal(conflict.removable, true);
});

test("an empty profile still counts as configured OpenCode GO", async (t) => {
	listingMock(t);
	// `opencode-go: {}` is what the Models page writes for a one-click add: no
	// baseURL, no model list — and it serves the full catalog, so it duplicates
	// every model. A URL comparison used to miss exactly this case.
	const sections = { "llm-pi-ai": { providers: { "opencode-go": {} } } };
	const { routes } = host({ configurable: SIBLING_ROUTES, userSections: sections });
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	const body = JSON.parse(res.body);
	assert.equal(body.conflicts.length, 1);
	assert.equal(body.conflicts[0].provider, "opencode-go");
	// no model list means catalog-driven, reported as unknown rather than zero
	assert.equal(body.conflicts[0].modelCount, null);
});

test("a route variant for the same service is reported too", async (t) => {
	listingMock(t);
	const sections = { "llm-pi-ai": { providers: { "opencode-go-anthropic": { baseURL: "https://elsewhere.example.test" } } } };
	const { routes } = host({ configurable: SIBLING_ROUTES, userSections: sections });
	const res = response();
	await routes.get("/dsh-opencode-go-plus/models-info").handler({}, res);
	const body = JSON.parse(res.body);
	assert.deepEqual(body.conflicts.map((c) => c.provider), ["opencode-go-anthropic"]);
});

test("removing a conflicting route deletes only that key", async (t) => {
	listingMock(t);
	const { routes, replaced } = host({ configurable: SIBLING_ROUTES, userSections: structuredClone(SIBLING_SECTIONS) });
	const res = await postRoute(routes, "/dsh-opencode-go-plus/remove-route", {
		settingsNs: "llm-pi-ai",
		settingsPath: ["providers", "opencode-go"]
	});
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(replaced.length, 1);
	assert.equal(replaced[0].ns, "llm-pi-ai");
	// the removed route is gone, everything else in that namespace survives
	assert.equal(replaced[0].section.providers["opencode-go"], undefined);
	assert.deepEqual(replaced[0].section.providers.xhs, SIBLING_SECTIONS["llm-pi-ai"].providers.xhs);
	// and the conflict list is now empty
	assert.deepEqual(body.remaining, []);
});

test("removal is refused while the default model still uses that route", async (t) => {
	listingMock(t);
	const sections = structuredClone(SIBLING_SECTIONS);
	sections["agent-default-model"] = { provider: "opencode-go", model: "a" };
	const { routes, replaced } = host({ configurable: SIBLING_ROUTES, userSections: sections });
	const res = await postRoute(routes, "/dsh-opencode-go-plus/remove-route", {
		settingsNs: "llm-pi-ai",
		settingsPath: ["providers", "opencode-go"]
	});
	assert.equal(res.statusCode, 400);
	assert.match(JSON.parse(res.body).error, /default model still uses route "opencode-go"/);
	assert.equal(replaced.length, 0, "nothing may be written");
});

test("removal refuses a route that is not a conflict", async (t) => {
	listingMock(t);
	const { routes, replaced } = host({ configurable: SIBLING_ROUTES, userSections: structuredClone(SIBLING_SECTIONS) });
	// `xhs` is a real route but points elsewhere, so it must not be removable here
	const res = await postRoute(routes, "/dsh-opencode-go-plus/remove-route", {
		settingsNs: "llm-pi-ai",
		settingsPath: ["providers", "xhs"]
	});
	assert.equal(res.statusCode, 400);
	assert.match(JSON.parse(res.body).error, /not a conflicting OpenCode GO route/);
	assert.equal(replaced.length, 0);

	// nor may the plugin touch its own namespace through this path
	const own = await postRoute(routes, "/dsh-opencode-go-plus/remove-route", {
		settingsNs: namespace,
		settingsPath: ["models"]
	});
	assert.equal(own.statusCode, 400);
	assert.match(JSON.parse(own.body).error, /belongs to the plugin itself/);
});

test("the card surfaces a duplicate route and can remove it", async () => {
	const conflict = {
		provider: "opencode-go", displayName: "opencode-go", settingsNs: "llm-pi-ai",
		settingsPath: ["providers", "opencode-go"], apiKeyEnv: "OPENCODE_GO_API_KEY",
		modelCount: 27, removable: true
	};
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash"],
		conflicts: [conflict]
	});
	// the warning names the offending route and offers the fix
	const warning = findAll(card.tree, (n) => typeof n.props?.className === "string" && n.props.className === "ocgp-line ocgp-warn");
	assert.ok(warning.some((node) => String(node.props.children).includes("listed twice")));
	const button = buttonByLabel(card.tree, "Delete opencode-go");
	assert.ok(button, "expected a removal button");

	button.props.onClick();
	await settle();
	const removal = card.calls.find((call) => call.url.endsWith("/remove-route"));
	assert.ok(removal, "expected a POST to the removal route");
	assert.equal(removal.method, "POST");
	assert.deepEqual(JSON.parse(removal.body), {
		settingsNs: "llm-pi-ai",
		settingsPath: ["providers", "opencode-go"]
	});
});

test("bulk selection acts on the visible subset, not the whole list", async () => {
	const card = await mountCardWithCandidates({ candidates: CANDIDATES, configured: ["glm-5.3-flash", "omen-alpha"] });
	assert.deepEqual(checkedIds(card.tree).sort(), ["glm-5.3-flash", "omen-alpha"]);

	// filter down to one row, then "全选显示项" must add ONLY that row
	setSearch(card, "deepseek");
	assert.equal(findAll(card.tree, (n) => n.type === "label" && n.props.className === "ocgp-cand").length, 1);
	buttonByLabel(card.tree, "Select shown").props.onClick();
	setSearch(card, ""); // back to the full list to inspect the whole selection
	assert.deepEqual(checkedIds(card.tree).sort(), ["deepseek-v4.1-flash", "glm-5.3-flash", "omen-alpha"]);

	// "反选" flips only the filtered rows
	setSearch(card, "deepseek");
	buttonByLabel(card.tree, "Invert").props.onClick();
	setSearch(card, "");
	assert.deepEqual(checkedIds(card.tree).sort(), ["glm-5.3-flash", "omen-alpha"]);
});

test("scope filter and bulk actions cover enabled/disabled views", async () => {
	const card = await mountCardWithCandidates({ candidates: CANDIDATES, configured: ["glm-5.3-flash", "omen-alpha"] });
	// "未启用" shows exactly the two the gateway is not serving
	pressScope(card, "Disabled");
	assert.equal(findAll(card.tree, (n) => n.type === "label" && n.props.className === "ocgp-cand").length, 2);
	buttonByLabel(card.tree, "Select shown").props.onClick();
	pressScope(card, "All");
	assert.deepEqual(checkedIds(card.tree).sort(), ["deepseek-v4.1-flash", "glm-5.3-flash", "omen-alpha", "union-alpha"]);
	// "已启用" scoped clear removes only those two
	pressScope(card, "Enabled");
	buttonByLabel(card.tree, "Clear shown").props.onClick();
	pressScope(card, "All");
	assert.deepEqual(checkedIds(card.tree).sort(), ["deepseek-v4.1-flash", "union-alpha"]);
});

test("multimodal filter combines with status and bulk selection", async () => {
	const textOnly = { id: "text-only", name: "Text Only", input: ["text"], enabled: true };
	const card = await mountCardWithCandidates({
		candidates: [...CANDIDATES, textOnly],
		configured: ["glm-5.3-flash", "omen-alpha", "text-only"]
	});

	const multimodal = buttonByLabel(card.tree, "Multimodal");
	assert.equal(multimodal.props["aria-pressed"], false);
	multimodal.props.onClick();
	assert.equal(buttonByLabel(card.tree, "Multimodal").props["aria-pressed"], true);
	assert.equal(findAll(card.tree, (n) => n.type === "label" && n.props.className === "ocgp-cand").length, 4);

	// Capability and status filters are independent and compose.
	pressScope(card, "Disabled");
	assert.equal(findAll(card.tree, (n) => n.type === "label" && n.props.className === "ocgp-cand").length, 2);
	buttonByLabel(card.tree, "Select shown").props.onClick();
	pressScope(card, "All");
	// The text-only model remains selected but is hidden while the capability
	// filter is active; turn the filter off to inspect the whole draft.
	buttonByLabel(card.tree, "Multimodal").props.onClick();
	assert.deepEqual(checkedIds(card.tree).sort(), [
		"deepseek-v4.1-flash",
		"glm-5.3-flash",
		"omen-alpha",
		"text-only",
		"union-alpha"
	]);
});

/** Model-row checkboxes only — the card also renders the usage toggle. */
function rowCheckboxes(tree) {
	return findAll(tree, (node) => node.type === "input" && node.props.type === "checkbox"
		&& String(node.props.id ?? "").startsWith("ocgp-cand-"));
}

test("unsaved changes are surfaced and can be discarded", async () => {
	const card = await mountCardWithCandidates({ candidates: CANDIDATES, configured: ["glm-5.3-flash", "omen-alpha"] });
	// nothing changed yet: no commit prompt, no discard affordance
	assert.equal(buttonByLabel(card.tree, "Discard changes"), undefined);
	assert.equal(buttonByLabel(card.tree, "Enable selected (2)").props.disabled, true);

	// toggle one row -> dirty
	const boxes = rowCheckboxes(card.tree);
	boxes[0].props.onChange();
	assert.equal(buttonByLabel(card.tree, "Discard changes") !== undefined, true);
	assert.equal(buttonByLabel(card.tree, "Enable selected (1)").props.disabled, false);

	// discarding restores the fetched baseline
	buttonByLabel(card.tree, "Discard changes").props.onClick();
	assert.deepEqual(checkedIds(card.tree).sort(), ["glm-5.3-flash", "omen-alpha"]);
	assert.equal(buttonByLabel(card.tree, "Discard changes"), undefined);
});

test("the counter tracks selection against the full list", async () => {
	const card = await mountCardWithCandidates({ candidates: CANDIDATES, configured: ["glm-5.3-flash", "omen-alpha"] });
	const counter = () => findAll(card.tree, (n) => typeof n.props?.className === "string" && n.props.className === "ocgp-count")[0].props.children;
	assert.equal(counter(), "2 / 4 selected");
	setSearch(card, "alpha");
	// "alpha" matches omen-alpha (already on) and union-alpha (off)
	assert.match(counter(), /2 \/ 4 selected · 2 shown/);
	buttonByLabel(card.tree, "Select shown").props.onClick();
	assert.match(counter(), /3 \/ 4 selected · 2 shown/);
});

test("the card renders with the connection, account sign-in and model controls", async () => {
	const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
	let registration;
	const context = {
		window: { __ModuleLoader__: { load(value) { registration = value; } } },
		document: {
			querySelector() { return {}; },
			createElement() { return { dataset: {}, textContent: "" }; },
			head: { appendChild() {} }
		}
	};
	vm.runInNewContext(source, context);
	// faithful hooks: useState must return its initial value, or the component
	// would be exercised against `undefined` state that React never produces
	const reactStub = {
		useState: (init) => [typeof init === "function" ? init() : init, () => {}],
		useRef: (init) => ({ current: typeof init === "function" ? init() : init }),
		useEffect: () => {},
		useCallback: (fn) => fn
	};
	const jsx = (type, props) => ({ type, props: props || {} });
	const plugin = registration.factory((name) => name === "react" ? reactStub : { jsx, jsxs: jsx });
	/** Every slot registration, keyed by slot name. */
	const slots = new Map();
	plugin.apply({
		effect(run) { return run(); },
		locale: localeStub(makeTranslator(plugin.dictionaries)),
		slots: {
			inject(_name, run) { return run(); },
			register(options, component) { slots.set(options.name, { options, component }); return () => {}; }
		}
	});
	const tree = slots.get("plugins.bundle.config").component({ t: makeTranslator(plugin.dictionaries) }); // throws if the component body is broken
	const inputs = [];
	const buttons = [];
	const walk = (node) => {
		if (node === null || node === undefined || typeof node !== "object") return;
		if (Array.isArray(node)) { for (const entry of node) walk(entry); return; }
		if (node.type === "input") inputs.push(node.props["aria-label"]);
		if (node.type === "button" && typeof node.props.children === "string") buttons.push(node.props.children);
		for (const value of Object.values(node.props || {})) walk(value);
	};
	walk(tree);
	assert.deepEqual(inputs, ["Gateway URL", "Show plan usage in the sidebar"]);
	assert.equal(inputs.includes("API key"), false, "the card no longer asks for a manually managed API key");
	// the apply button only appears once candidates are fetched
	// The unified card order is Account → Connection → Usage → Models.
	assert.deepEqual(buttons, ["Sign in to OpenCode", "Save", "Test connection", "Refresh usage", "Refresh list", "Check model availability"]);
	// and the line that answers "must I save before testing?"
	const hints = findAll(tree, (node) => typeof node.props?.children === "string"
		&& node.props.children.includes("saved or not"));
	assert.equal(hints.length, 1, "the Save/Test hint must be rendered");
	assert.ok(findAll(tree, (node) => node.props?.children === "OpenCode account sign-in").length > 0, "the sign-in section must be rendered");
	const sectionTitles = findAll(tree, (node) => node.type === "h3" && node.props?.className === "ocgp-section-title")
		.map((node) => node.props.children);
	assert.deepEqual(sectionTitles, ["OpenCode account sign-in", "Connection", "Usage and quota", "Models"]);
});

test("the card renders inline quota rows and refreshes usage", async () => {
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash"],
		usage: {
			ok: true,
			windows: [
				{ id: "rolling", label: "rolling", percent: 12, status: "ok", resetsAt: new Date(Date.now() + 3600000).toISOString() },
				{ id: "weekly", label: "weekly", percent: 4, status: "ok", resetsAt: new Date(Date.now() + 86400000).toISOString() }
			]
		}
	});
	try {
		const progress = findAll(card.tree, (node) => node.props?.role === "progressbar");
		assert.equal(progress.length, 2);
		const labels = findAll(card.tree, (node) => node.type === "span" && typeof node.props?.children === "string")
			.map((node) => node.props.children);
		assert.ok(labels.includes("Rolling (5h)"));
		assert.ok(labels.includes("12% used"));
		assert.ok(labels.includes("Weekly"));
		assert.ok(labels.includes("4% used"));
		card.calls.length = 0;
		const refresh = buttonByLabel(card.tree, "Refresh usage");
		assert.ok(refresh, "Refresh usage button is missing");
		refresh.props.onClick();
		await settle();
		const usageCall = card.calls.find((call) => call.url.endsWith("/usage"));
		assert.ok(usageCall, "Refresh usage must call the usage route");
		assert.equal(usageCall.method, "POST");
	} finally {
		card.restoreFetch();
	}
});

test("the card warns about an enabled model the catalog dropped", async () => {
	// The free, request-less half of the retired-model story: union-alpha sat in
	// the gateway listing long after the catalog stopped documenting it, and
	// saying so costs nothing on every card load.
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash", "union-alpha"],
		undocumented: ["union-alpha"]
	});
	try {
		const warn = findAll(card.tree, (node) => typeof node.props?.children === "string"
			&& node.props.children.includes("possibly retired"));
		assert.equal(warn.length, 1, "the undocumented warning must render");
		assert.match(warn[0].props.children, /union-alpha/);
	} finally {
		card.restoreFetch();
	}
});

test("the card opens with the whole live list already loaded", async () => {
	// Opening the card used to say "N models enabled" and show nothing until the
	// user pressed a button — and that button cost a SECOND request for a list
	// the card had already fetched to compute staleness. The mount load now
	// brings the candidates, so the list is there, editable, straight away.
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash", "union-alpha"],
		undocumented: ["union-alpha"]
	});
	try {
		// exactly one list request, on mount
		const listCalls = card.calls.filter((call) => call.url.endsWith("/models-info"));
		assert.equal(listCalls.length, 1, "one payload carries the list");

		// every live model is listed, not just the enabled ones
		const rows = findAll(card.tree, (node) => node.type === "label" && node.props.className === "ocgp-cand");
		assert.equal(rows.length, CANDIDATES.length, "the full live list is shown");
		const listed = rows.map((row) => row.props["data-model"]);
		for (const c of CANDIDATES) {
			assert.ok(listed.includes(c.id), `${c.id} must be listed`);
		}

		// and it is editable immediately: the served two are checked
		const boxes = rowCheckboxes(card.tree);
		assert.equal(boxes.filter((b) => b.props.checked).length, 2, "only the served models are checked");
		assert.ok(buttonByLabel(card.tree, "Enable selected (2)"), "the commit control is present from the start");
		assert.ok(buttonByLabel(card.tree, "Refresh list"), "reloading is still available");

		// a model whose gateway name says more than its id gets both
		const descs = findAll(card.tree, (node) => node.props?.className === "ocgp-cand-desc");
		assert.ok(descs.length > 0, "rows carry their facts");
	} finally {
		card.restoreFetch();
	}
});

test("the card shows a model's id only when the name does not already say it", async () => {
	// `glm-5.3-flash` / `GLM-5.3-Flash` is the same string twice; printing both
	// spent a line per row on nothing. `union-alpha` / `Union Alpha Free` is not.
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash", "union-alpha"]
	});
	try {
		const keys = findAll(card.tree, (node) => node.props?.className === "ocgp-cand-key")
			.map((node) => String(node.props.children));
		assert.ok(keys.includes("union-alpha"), "a differing id is shown");
		assert.equal(keys.includes("glm-5.3-flash"), false, "a restyled name must not repeat the id");
		assert.equal(keys.includes("omen-alpha"), false, "nor Omen Alpha");
	} finally {
		card.restoreFetch();
	}
});

test("model rows share compact token counts, reasoning and short protocol labels", async () => {
	const card = await mountCardWithCandidates({
		candidates: [{
			id: "reasoner-pro",
			name: "Reasoner Pro",
			api: "anthropic-messages",
			contextWindow: 200000,
			maxTokens: 64000,
			input: ["text", "image"],
			reasoning: true,
			enabled: true
		}],
		configured: ["reasoner-pro"]
	});
	try {
		const desc = findAll(card.tree, (node) => node.props?.className === "ocgp-cand-desc")[0];
		assert.ok(desc);
		const text = [].concat(desc.props.children ?? [])
			.map((child) => child && child.props ? child.props.children : child)
			.join("");
		assert.equal(text, "200K context · 64K output · Image · Reasoning · Messages");
	} finally {
		card.restoreFetch();
	}
});

test("the card removes a retired model and writes exactly the reduced set", async () => {
	// The reported bug: removal edited `picked`, which could be empty, so it
	// deleted nothing while claiming success and pointing at a button that was
	// not rendered. It must commit the served set minus the retired ids.
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash", "union-alpha"],
		unavailable: ["union-alpha"]
	});
	try {
		buttonByLabel(card.tree, "Check model availability").props.onClick();
		await settle();
		const named = findAll(card.tree, (node) => [].concat(node.props?.children ?? [])
			.filter((child) => typeof child === "string").join(" ").includes("no longer serves them"));
		assert.equal(named.length, 1, "the retired model must be named");

		card.calls.length = 0;
		buttonByLabel(card.tree, "Remove these models and save").props.onClick();
		await settle();

		const applyCall = card.calls.find((call) => call.url.endsWith("/models-apply"));
		assert.ok(applyCall, "removal must commit to the apply endpoint");
		assert.deepEqual(JSON.parse(applyCall.body).ids, ["glm-5.3-flash"]);

		const said = findAll(card.tree, (node) => [].concat(node.props?.children ?? [])
			.filter((child) => typeof child === "string").join(" "))
			.map((node) => [].concat(node.props.children).filter((c) => typeof c === "string").join(" ")).join(" | ");
		assert.match(said, /Removed and saved: union-alpha/);
		// the commit control is present whenever the list is, which is precisely
		// why removal no longer has to hand the user off to it
		assert.ok(buttonByLabel(card.tree, "Enable selected (1)"), "the list stays editable");
	} finally {
		card.restoreFetch();
	}
});

test("unknown availability is reported as unverified instead of all available", async () => {
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash"],
		unknown: ["glm-5.3-flash"]
	});
	try {
		buttonByLabel(card.tree, "Check model availability").props.onClick();
		await settle();
		const text = findAll(card.tree, (node) => [].concat(node.props?.children ?? []).some((child) => typeof child === "string"))
			.map((node) => [].concat(node.props.children).filter((child) => typeof child === "string").join(" "))
			.join(" | ");
		assert.match(text, /Could not verify these models/);
		assert.match(text, /glm-5\.3-flash/);
		assert.doesNotMatch(text, /all available/);
		assert.equal(buttonByLabel(card.tree, "Remove these models and save"), undefined);
		const errors = findAll(card.tree, (node) => typeof node.props?.className === "string" && node.props.className === "ocgp-line ocgp-err");
		assert.ok(errors.length > 0);
	} finally {
		card.restoreFetch();
	}
});

test("policy-restricted models are reported as restricted, not all available", async () => {
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash"],
		blocked: ["glm-5.3-flash"]
	});
	try {
		buttonByLabel(card.tree, "Check model availability").props.onClick();
		await settle();
		const text = findAll(card.tree, (node) => [].concat(node.props?.children ?? []).some((child) => typeof child === "string"))
			.map((node) => [].concat(node.props.children).filter((child) => typeof child === "string").join(" "))
			.join(" | ");
		assert.match(text, /restricted by policy or region/);
		assert.match(text, /glm-5\.3-flash/);
		assert.doesNotMatch(text, /all available/);
		assert.equal(buttonByLabel(card.tree, "Remove these models and save"), undefined);
		const warnings = findAll(card.tree, (node) => typeof node.props?.className === "string" && node.props.className === "ocgp-line ocgp-warn");
		assert.ok(warnings.length > 0);
	} finally {
		card.restoreFetch();
	}
});

test("the card removes a model that is served but absent from the live list", async () => {
	// A genuinely stale model: enabled in settings, gone from the gateway, so it
	// can never appear among the candidates. Taking the commit set from the
	// served ids rather than the visible rows is what makes this reachable.
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash", "retired-model"],
		stale: ["retired-model"],
		unavailable: ["retired-model"]
	});
	try {
		// it is not among the candidates, so it cannot be unticked
		const rows = findAll(card.tree, (node) => node.type === "label" && node.props.className === "ocgp-cand");
		assert.equal(rows.some((n) => JSON.stringify(n.props.children ?? "").includes("retired-model")), false);

		buttonByLabel(card.tree, "Check model availability").props.onClick();
		await settle();
		card.calls.length = 0;
		buttonByLabel(card.tree, "Remove these models and save").props.onClick();
		await settle();

		const applyCall = card.calls.find((call) => call.url.endsWith("/models-apply"));
		assert.ok(applyCall, "the stale model must still be removable");
		assert.deepEqual(JSON.parse(applyCall.body).ids, ["glm-5.3-flash"]);
	} finally {
		card.restoreFetch();
	}
});

test("the card refuses to remove while the selection has unapplied edits", async () => {
	// With the candidate list loaded the checkboxes may hold unsaved edits, and
	// committing would discard them silently — so that case must ask first.
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash", "union-alpha"],
		unavailable: ["union-alpha"]
	});
	try {
		buttonByLabel(card.tree, "Check model availability").props.onClick();
		await settle();

		// make an unrelated edit so the draft differs from the committed set
		const boxes = findAll(card.tree, (node) => node.type === "input" && node.props.type === "checkbox");
		const omen = boxes.find((box) => String(box.props.id).includes("ocgp-cand-"));
		assert.ok(omen);
		// toggle an unrelated row so the draft no longer matches the commit
		const label = findAll(card.tree, (node) => node.type === "label" && node.props["data-model"] === "omen-alpha")[0];
		assert.ok(label, "expected the omen-alpha row");
		const box = findAll(label, (node) => node.type === "input" && node.props.type === "checkbox")[0];
		box.props.onChange();
		await settle();

		card.calls.length = 0;
		buttonByLabel(card.tree, "Remove these models and save").props.onClick();
		await settle();

		assert.equal(card.calls.some((call) => call.url.endsWith("/models-apply")), false,
			"nothing may be written while the draft has unapplied edits");
		const warned = findAll(card.tree, (node) => [].concat(node.props?.children ?? [])
			.filter((child) => typeof child === "string").join(" ").includes("unapplied changes"));
		assert.equal(warned.length, 1, "the user must be told to commit or discard first");
	} finally {
		card.restoreFetch();
	}
});

test("the card's Test connection tests the draft gateway URL with the stored sign-in", async () => {
	const card = await mountCardWithCandidates({ candidates: CANDIDATES, configured: ["glm-5.3-flash", "omen-alpha"] });
	try {
		const inputs = findAll(card.tree, (node) => node.type === "input");
		const urlInput = inputs.find((node) => node.props["aria-label"] === "Gateway URL");
		assert.ok(urlInput, "the gateway field must be present");
		assert.equal(inputs.some((node) => node.props["aria-label"] === "API key"), false, "no API-key field is rendered");
		// type a new gateway, as a user would before saving
		urlInput.props.onChange({ target: { value: "https://draft.example.net/v1" } });
		await settle();

		card.calls.length = 0;
		buttonByLabel(card.tree, "Test connection").props.onClick();
		await settle();

		const testCall = card.calls.find((call) => call.url.endsWith("/test"));
		assert.ok(testCall, "Test connection must POST to the test route");
		assert.equal(testCall.method, "POST");
		// the draft URL is tested without asking the browser for any key material
		assert.deepEqual(JSON.parse(testCall.body), {
			baseURL: "https://draft.example.net/v1"
		});

		// and the result says so, so a pass on unsaved values is not mistaken
		// for a saved configuration
		const lines = findAll(card.tree, (node) => typeof node.props?.children === "string"
			&& node.props.children.includes("tested the field values"));
		assert.equal(lines.length, 1, "the unsaved marker must be shown");
	} finally {
		card.restoreFetch();
	}
});

test("client bundles register legacy and current DSH plugin configuration cards", async () => {
	const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
	let registration;
	const context = {
		window: { __ModuleLoader__: { load(value) { registration = value; } } },
		document: { querySelector() { return {}; } }
	};
	vm.runInNewContext(source, context);
	assert.ok(registration);
	const plugin = registration.factory(() => ({}));
	const injected = [];
	const registrations = [];
	const namespaces = [];
	plugin.apply({
		effect(run) { return run(); },
		locale: { register(ns) { namespaces.push(ns); }, bind() { return (key) => key; } },
		slots: {
			inject(name, run) { injected.push(name); return run(); },
			register(options, component) { registrations.push({ options, component }); return () => {}; }
		}
	});
	assert.deepEqual(injected, ["settings.plugin.item", "plugins.bundle.config", "sidebar.footer.action"]);
	assert.deepEqual(registrations.map(({ options }) => ({
		name: options.name,
		key: options.key,
		id: options.id,
		locale: options.locale
	})), [
		{ name: "settings.plugin.item", key: "dsh-opencode-go-plus", id: undefined, locale: undefined },
		{ name: "plugins.bundle.config", key: "dsh-opencode-go-plus", id: undefined, locale: "dsh-opencode-go-plus" },
		{ name: "sidebar.footer.action", key: undefined, id: "dsh-opencode-go-plus", locale: "dsh-opencode-go-plus" }
	]);
});

// ── plan usage (merged from dsh-opencode-go-usage) ─────────────────────────

/** One gateway `/v1/usage` body, in the shape the endpoint publishes. */
const USAGE_GATEWAY_BODY = {
	usage: {
		rolling: { status: "ok", percent: 12, resetsAt: "2026-08-14T07:51:13Z" },
		weekly: { status: "ok", percent: 4, resetsAt: "2026-08-17T00:00:00Z" },
		monthly: { status: "ok", percent: 22, resetsAt: "2026-08-21T13:05:13Z" }
	}
};

test("the usage endpoint follows the same version-segment rule as the chat wires", async () => {
	const { usageEndpoint } = await import("../lib/usage.js");
	// stored default (no version) and pasted wire base (`/v1`) both work
	assert.equal(usageEndpoint("https://opencode.ai/zen/go"), "https://opencode.ai/zen/go/v1/usage");
	assert.equal(usageEndpoint("https://relay.example.net/v1/"), "https://relay.example.net/v1/usage");
	assert.equal(usageEndpoint("https://relay.example.net/v2"), "https://relay.example.net/v2/usage");
});

test("usage normalization keeps the gateway percentages and orders the windows", async () => {
	const { normalizeUsagePayload } = await import("../lib/usage.js");
	const view = normalizeUsagePayload(USAGE_GATEWAY_BODY);
	// shortest window first; the monthly pool resets last, so it reads last
	assert.deepEqual(view.windows.map((window) => window.id), ["rolling", "weekly", "monthly"]);
	assert.deepEqual(view.windows[0], {
		id: "rolling", label: "rolling", percent: 12, status: "ok", resetsAt: "2026-08-14T07:51:13.000Z"
	});
	// a bare window map (the earlier response shape) normalizes identically
	assert.deepEqual(normalizeUsagePayload({ weekly: { status: "ok", percent: 4 } }).windows.map((w) => w.id), ["weekly"]);
	// unknown windows are appended, so a gateway-added window shows up without
	// a plugin release; garbage and a missing percent are dropped, not 0%
	const extended = normalizeUsagePayload({
		usage: {
			monthly: { status: "ok", percent: 10 },
			daily: { status: "ok", percent: 50 },
			broken: { status: "ok" },
			empty: null
		}
	});
	assert.deepEqual(extended.windows.map((window) => window.id), ["monthly", "daily"]);
	// clamped and rounded for display: relay floats never render 133% or 33.333333%
	assert.equal(normalizeUsagePayload({ usage: { rolling: { percent: 133.333333 } } }).windows[0].percent, 100);
	assert.equal(normalizeUsagePayload({ usage: { rolling: { percent: "33.333333" } } }).windows[0].percent, 33.33);
	// `resetsAt: 0` is "no reset scheduled", not the Unix epoch
	assert.equal(normalizeUsagePayload({ usage: { rolling: { percent: 1, resetsAt: 0 } } }).windows[0].resetsAt, null);
});

test("showUsage is a schema field with an on-by-default boolean", () => {
	assert.equal(Config({}).showUsage, true);
	assert.equal(Config({ showUsage: false }).showUsage, false);
	assert.deepEqual(Config["~standard"].validate({ showUsage: "yes" }).issues[0].path, ["showUsage"]);
});

test("usage route proxies the gateway and keeps the key out of the browser", async (t) => {
	const seen = [];
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (String(url).includes("/v1/usage")) {
			seen.push({ url: String(url), auth: init?.headers?.authorization });
			return { ok: true, status: 200, headers: new Map(), async json() { return USAGE_GATEWAY_BODY; } };
		}
		return { ok: true, status: 200, headers: new Map(), async json() { return { data: [] }; }, async text() { return ""; } };
	});
	const { routes } = host();
	const res = response();
	await routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, res);
	assert.equal(res.statusCode, 200);
	const body = JSON.parse(res.body);
	assert.equal(body.ok, true);
	assert.equal(body.disabled, undefined);
	assert.deepEqual(body.windows.map((window) => window.id), ["rolling", "weekly", "monthly"]);
	assert.equal(body.windows[2].percent, 22);
	// the host authenticated with the stored credential, and the payload the
	// browser receives must not contain it
	assert.equal(seen[0].auth, "Bearer secret");
	// the quota rides the CONFIGURED gateway (the stub's base already carries
	// its version segment), never a hard-coded host
	assert.equal(seen[0].url, "https://gateway.example.test/v1/usage");
	assert.equal(res.body.includes("secret"), false);
});

test("the usage route caches one read per window, so tabs cannot hammer the gateway", async (t) => {
	let gatewayCalls = 0;
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (String(url).includes("/v1/usage")) {
			gatewayCalls += 1;
			return { ok: true, status: 200, headers: new Map(), async json() { return USAGE_GATEWAY_BODY; } };
		}
		return { ok: true, status: 200, headers: new Map(), async json() { return { data: [] }; }, async text() { return ""; } };
	});
	const { routes } = host();
	const first = response();
	await routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, first);
	const second = response();
	await routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, second);
	assert.equal(gatewayCalls, 1, "the second read within the cache window is served from the first");
	assert.equal(JSON.parse(first.body).cached, false);
	assert.equal(JSON.parse(second.body).cached, true);
});

test("the usage route is a hard off: no gateway call when showUsage is false", async (t) => {
	let gatewayCalls = 0;
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (String(url).includes("/v1/usage")) gatewayCalls += 1;
		return { ok: true, status: 200, headers: new Map(), async json() { return USAGE_GATEWAY_BODY; }, async text() { return ""; } };
	});
	const { routes, updates } = host();
	// switch off through the same route the card uses…
	const patch = response();
	await routes.get("/dsh-opencode-go-plus/config").handler({
		method: "POST",
		headers: { "content-type": "application/json" },
		on(ev, fn) {
			if (ev === "data") fn(Buffer.from(JSON.stringify({ showUsage: false })));
			if (ev === "end") fn();
		}
	}, patch);
	assert.equal(JSON.parse(patch.body).showUsage, false);
	assert.deepEqual(updates.at(-1).patch, { showUsage: false });
	// …and the quota endpoint stops answering with data: it reports disabled
	// and never touches the gateway, which is what makes the switch real.
	const res = response();
	await routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, res);
	assert.deepEqual(JSON.parse(res.body), { ok: true, disabled: true });
	assert.equal(gatewayCalls, 0);
});

test("the usage route words credential, plan and gateway failures apart", async (t) => {
	const fail = async (gateway) => {
		t.mock.method(globalThis, "fetch", async (url) => {
			if (String(url).includes("/v1/usage")) return gateway;
			return { ok: true, status: 200, headers: new Map(), async json() { return { data: [] }; }, async text() { return ""; } };
		});
		const { routes } = host();
		const res = response();
		await routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, res);
		return { status: res.statusCode, body: JSON.parse(res.body) };
	};
	const auth = await fail({
		ok: false, status: 401, headers: new Map(),
		async text() { return JSON.stringify({ error: { type: "AuthError", message: "Invalid API key." } }); }
	});
	assert.equal(auth.status, 401);
	assert.match(auth.body.error, /rejected the credential/);
	const plan = await fail({
		ok: false, status: 403, headers: new Map(),
		async text() { return JSON.stringify({ error: { type: "EntitlementError", message: "no plan" } }); }
	});
	assert.equal(plan.status, 403);
	assert.match(plan.body.error, /no active OpenCode GO plan/);
	const outage = await fail({ ok: false, status: 503, headers: new Map(), async text() { return "unavailable"; } });
	assert.equal(outage.status, 502);
	assert.match(outage.body.error, /HTTP 503/);
	// a 200 that is not the documented shape is a gateway problem, not 0% bars
	const weird = await fail({ ok: true, status: 200, headers: new Map(), async json() { return { unexpected: true }; } });
	assert.equal(weird.status, 502);
	assert.match(weird.body.error, /no usable usage windows/);
});

test("the /opencode-go-plus-usage command prints the windows", async (t) => {
	t.mock.method(globalThis, "fetch", async (url, init) => {
		if (String(url).includes("/v1/usage")) {
			return { ok: true, status: 200, headers: new Map(), async json() { return USAGE_GATEWAY_BODY; } };
		}
		return { ok: true, status: 200, headers: new Map(), async json() { return { data: [] }; }, async text() { return ""; } };
	});
	const { commands } = host();
	const result = await commands.get("opencode-go-plus-usage").handler();
	assert.equal(result.kind, "success");
	assert.match(result.text, /Rolling \(5h\): 12%/);
	assert.match(result.text, /Weekly: 4%/);
	assert.match(result.text, /Monthly: 22%/);
});

/**
 * Mount the settings card AND the sidebar widget from ONE bundle instance:
 * the card's `showUsage` switch and the widget share a module-level signal, so
 * the pair only behaves realistically when they come from the same vm.
 * @param {{ windows?: Array<Record<string, unknown>>, wide?: boolean }} [options]
 */
async function mountUsagePair(options = {}) {
	const windows = options.windows ?? [
		{ id: "rolling", label: "rolling", percent: 12, status: "ok", resetsAt: null },
		{ id: "weekly", label: "weekly", percent: 4, status: "ok", resetsAt: null },
		{ id: "monthly", label: "monthly", percent: 22, status: "ok", resetsAt: "2026-08-21T13:05:13Z" }
	];
	const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
	let registration;
	const context = {
		window: {
			__ModuleLoader__: { load(value) { registration = value; } },
			// the widget schedules a poll and a bounded retry; recording the
			// callbacks is enough — the tests drive updates through setters
			setInterval() { return 1; },
			clearInterval() {},
			setTimeout() { return 2; },
			clearTimeout() {}
		},
		document: {
			querySelector() { return {}; },
			createElement() { return { dataset: {}, textContent: "" }; },
			head: { appendChild() {} }
		},
		fetch: (...args) => globalThis.fetch(...args)
	};
	vm.runInNewContext(source, context);
	/** The host's persisted switch; a config POST writes it like the real route. */
	let serverShowUsage = true;
	const calls = [];
	const previousFetch = globalThis.fetch;
	globalThis.fetch = async (url, init) => {
		const path = String(url);
		calls.push({ url: path, method: init?.method ?? "GET", body: init?.body });
		if (path.endsWith("/config") && init?.method === "POST") {
			const patch = JSON.parse(init.body);
			if (typeof patch.showUsage === "boolean") serverShowUsage = patch.showUsage;
		}
		if (path.endsWith("/config")) {
			return {
				status: 200, ok: true,
				json: async () => ({
					ok: true, baseURL: "https://example.test/v1", apiKeyEnv: "OPENCODE_GO_API_KEY",
					keyConfigured: true, modelSource: "selected", showUsage: serverShowUsage
				})
			};
		}
		if (path.endsWith("/usage")) {
			if (!serverShowUsage) return { status: 200, ok: true, json: async () => ({ ok: true, disabled: true }) };
			return { status: 200, ok: true, json: async () => ({ ok: true, windows }) };
		}
		if (path.endsWith("/models-info")) {
			return {
				status: 200, ok: true,
				json: async () => ({
					ok: true, provider: "opencode-go-plus", configured: 0, models: [],
					modelSource: "selected", candidates: [], via: "https://example.test/v1/models"
				})
			};
		}
		return { status: 200, ok: true, json: async () => ({ ok: true }) };
	};
	const runtime = createCardRuntime();
	const plugin = registration.factory((name) => name === "react" ? runtime.react : { jsx: runtime.jsx, jsxs: runtime.jsx });
	const t = makeTranslator(plugin.dictionaries);
	const slots = new Map();
	plugin.apply({
		effect(run) { return run(); },
		locale: localeStub(t),
		slots: {
			inject(_name, run) { return run(); },
			register(slotOptions, component) { slots.set(slotOptions.name, { options: slotOptions, component }); return () => {}; }
		}
	});
	const card = runtime.mount(slots.get("plugins.bundle.config").component, { t });
	const widget = runtime.mount(slots.get("sidebar.footer.action").component, { t, wide: options.wide !== false });
	await settle();
	return {
		card, widget, calls,
		/** The card's usage switch input, as rendered right now. */
		usageToggle: () => findAll(card.tree, (node) => node.type === "input"
			&& node.props["aria-label"] === "Show plan usage in the sidebar")[0],
		/** The rendered row labels, e.g. "Rolling (5h) 12%". */
		widgetRows: () => findAll(widget.tree, (node) => node.props?.className === "ocgp-uw-label")
			.map((node) => [].concat(node.props.children)
				.map((child) => (child && child.props ? child.props.children : child)).join(" ")),
		dispose() { globalThis.fetch = previousFetch; runtime.unmount(); }
	};
}

test("the sidebar widget draws one row per window with a countdown", async () => {
	const pair = await mountUsagePair();
	try {
		const labels = pair.widgetRows();
		// every window is a labelled progress row, shortest reset first
		assert.deepEqual(labels, ["Rolling (5h) 12% used", "Weekly 4% used", "Monthly 22% used"]);
		// a reset instant reads as a countdown; the exact local date is one hover away
		const hovers = findAll(pair.widget.tree, (node) => node.type === "span" && typeof node.props?.title === "string");
		assert.equal(hovers.length, 1, "only the window with a reset schedules a countdown");
		assert.match(hovers[0].props.children, /resets in/);
		assert.match(hovers[0].props.title, /resets 8\/21/);
		// three bars, colored through the shared generated theme classes
		const fills = findAll(pair.widget.tree, (node) => node.props?.className === "ocgp-uw-fill");
		assert.equal(fills.length, 3);
		assert.equal(fills[2].props.style.width, "22.0%");
		assert.equal(fills[2].props.style.background, undefined);
	} finally {
		pair.dispose();
	}
});

test("a collapsed sidebar shows the monthly percentage as a compact badge", async () => {
	const pair = await mountUsagePair({ wide: false });
	try {
		const rail = findAll(pair.widget.tree, (node) => node.props?.className === "ocgp-uw-rail")[0];
		assert.ok(rail, "the collapsed widget renders the percent badge");
		assert.equal(rail.props.children, "22%", "the monthly window is what the badge reports");
		assert.match(rail.props.title, /OpenCode GO monthly 22%/);
	} finally {
		pair.dispose();
	}
});

test("high usage applies the shared warning and critical fill classes", async () => {
	const pair = await mountUsagePair({
		windows: [
			{ id: "rolling", label: "rolling", percent: 72, status: "ok", resetsAt: null },
			{ id: "monthly", label: "monthly", percent: 95, status: "ok", resetsAt: null }
		]
	});
	try {
		const classes = findAll(pair.widget.tree, (node) => typeof node.props?.className === "string" && node.props.className.startsWith("ocgp-uw-fill"))
			.map((node) => node.props.className);
		assert.deepEqual(classes, ["ocgp-uw-fill warn", "ocgp-uw-fill crit"]);
		const fills = findAll(pair.widget.tree, (node) => typeof node.props?.className === "string" && node.props.className.startsWith("ocgp-uw-fill"));
		for (const fill of fills) assert.equal(fill.props.style.background, undefined);
	} finally {
		pair.dispose();
	}
});

test("the card's usage switch shows/hides the sidebar widget without a poll", async () => {
	const pair = await mountUsagePair();
	try {
		// mounted with the saved switch on: the widget renders rows
		assert.ok(findAll(pair.widget.tree, (node) => node.props?.className === "ocgp-uw").length === 1);
		assert.equal(pair.usageToggle().props.checked, true);

		// flip off: hidden at once (no waiting for the 60 s poll), and persisted
		pair.calls.length = 0;
		pair.usageToggle().props.onChange({ target: { checked: false } });
		await settle();
		const hidden = pair.widget.tree;
		assert.equal(hidden.type, "span");
		assert.equal(hidden.props.style.display, "none", "an inert placeholder keeps the subscription alive");
		const configCall = pair.calls.find((call) => call.url.endsWith("/config") && call.method === "POST");
		assert.ok(configCall, "the switch persists itself");
		assert.deepEqual(JSON.parse(configCall.body), { showUsage: false });
		// hidden means no quota traffic at all while it stays off
		assert.equal(pair.calls.filter((call) => call.url.endsWith("/usage")).length, 0);

		// flip on: the host persists first, THEN the widget reappears and fetches.
		// Announcing before the write would make the widget refetch against a
		// still-disabled host and hide itself again — the exact user-visible bug.
		pair.calls.length = 0;
		pair.usageToggle().props.onChange({ target: { checked: true } });
		await settle();
		const order = pair.calls.map((call) => call.url);
		const postId = order.findIndex((url) => url.endsWith("/config"));
		const usageId = order.findIndex((url) => url.endsWith("/usage"));
		assert.ok(postId !== -1 && usageId !== -1 && postId < usageId,
			"the save must land before the widget polls");
		assert.ok(findAll(pair.widget.tree, (node) => node.props?.className === "ocgp-uw").length === 1,
			"the widget comes back without a reload");
		assert.equal(pair.usageToggle().props.checked, true);
	} finally {
		pair.dispose();
	}
});

test("a failed usage-switch save reverts the switch instead of lying about it", async () => {
	const pair = await mountUsagePair();
	try {
		const previousFetch = globalThis.fetch;
		globalThis.fetch = async () => ({ status: 500, ok: false, json: async () => ({ ok: false, error: "disk full" }) });
		try {
			pair.usageToggle().props.onChange({ target: { checked: false } });
			await settle();
		} finally {
			globalThis.fetch = previousFetch;
		}
		// the checkbox never claims a state the host refused
		assert.equal(pair.usageToggle().props.checked, true);
		// and the card says why
		const errors = findAll(pair.card.tree, (node) => typeof node.props?.className === "string"
			&& node.props.className.includes("ocgp-err"));
		assert.ok(errors.some((node) => String(node.props.children).includes("disk full")));
		// the widget was never hidden for the refused switch
		assert.ok(findAll(pair.widget.tree, (node) => node.props?.className === "ocgp-uw").length === 1);
	} finally {
		pair.dispose();
	}
});

test("the usage dictionaries stay aligned across languages", async () => {
	const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
	let registration;
	vm.runInNewContext(source, { window: { __ModuleLoader__: { load(value) { registration = value; } } }, document: { querySelector() { return {}; } } });
	const dictionaries = registration.factory(() => ({})).dictionaries;
	const zhKeys = Object.keys(dictionaries.zh);
	const enKeys = Object.keys(dictionaries.en);
	assert.deepEqual(enKeys.filter((key) => !zhKeys.includes(key)), [], "every English key needs a Chinese entry");
	assert.deepEqual(zhKeys.filter((key) => !enKeys.includes(key)), [], "every Chinese key needs an English entry");
	for (const key of ["usage.enable", "usage.hint", "usage.rolling", "usage.weekly", "usage.monthly", "usage.resetsIn", "usage.railTitle"]) {
		assert.ok(zhKeys.includes(key), `missing ${key}`);
	}
});

test("a forced POST re-reads the gateway; the background GET stays cached", async (t) => {
	let gatewayCalls = 0;
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("/v1/usage")) {
			gatewayCalls += 1;
			return { ok: true, status: 200, headers: new Map(), async json() { return USAGE_GATEWAY_BODY; } };
		}
		return { ok: true, status: 200, headers: new Map(), async json() { return { data: [] }; }, async text() { return ""; } };
	});
	const { routes } = host();
	const call = async (method) => {
		const res = response();
		await routes.get("/dsh-opencode-go-plus/usage").handler({ method }, res);
		return { res, body: JSON.parse(res.body) };
	};
	const first = await call("GET");
	assert.equal(first.body.cached, false);
	// the Refresh button POSTs: same numbers from a cache would make it a lie
	const forced = await call("POST");
	assert.equal(forced.body.cached, false);
	assert.equal(gatewayCalls, 2);
	// the forced read refreshes the cache the polls keep reusing
	const polled = await call("GET");
	assert.equal(polled.body.cached, true);
	assert.equal(gatewayCalls, 2);
});

test("the widget's Refresh button forces a fresh host read", async () => {
	const pair = await mountUsagePair();
	try {
		const refresh = findAll(pair.widget.tree, (node) => node.props?.className === "ocgp-uw-refresh")[0];
		assert.ok(refresh, "the expanded widget offers a manual refresh");
		pair.calls.length = 0;
		refresh.props.onClick();
		await settle();
		const usageCall = pair.calls.find((call) => call.url.endsWith("/usage"));
		assert.equal(usageCall?.method, "POST", "a pressed Refresh must bypass the host cache");
	} finally {
		pair.dispose();
	}
});

function mutationRoute(routes, path, body = {}) {
	const res = response();
	return Promise.resolve(routes.get(path).handler({
		method: "POST",
		headers: { "content-type": "application/json" },
		on(ev, fn) {
			if (ev === "data") fn(Buffer.from(JSON.stringify(body)));
			if (ev === "end") fn();
		}
	}, res)).then(() => res);
}

async function waitFor(check, timeoutMs = 3500) {
	const started = Date.now();
	while (Date.now() - started < timeoutMs) {
		if (await check()) return;
		await new Promise((resolve) => setTimeout(resolve, 40));
	}
	throw new Error("timed out waiting for sign-in state");
}

function consoleAuthMock(t, { workspaces = [{ id: "wrk_personal", name: "Personal" }], interval = 1 } = {}) {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (input, init) => {
		const request = new Request(input, init);
		const pathname = new URL(request.url).pathname;
		const body = request.method === "POST" ? await request.json().catch(() => ({})) : undefined;
		calls.push({ pathname, body });
		const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
		if (pathname === "/console/auth/oauth/register") {
			assert.equal(body.client_name, "dsh-opencode-go-plus");
			return json({ client_id: "oac_plugin", client_name: "dsh-opencode-go-plus" }, 201);
		}
		if (pathname === "/console/auth/device/code") {
			return json({
				device_code: "device-secret",
				user_code: "ABCD-EFGH",
				verification_uri: "/console/device",
				verification_uri_complete: "/console/device?user_code=ABCD-EFGH&client_id=oac_plugin",
				expires_in: 600,
				interval
			});
		}
		if (pathname === "/console/auth/device/token") {
			if (body.grant_type === "refresh_token") {
				return json({ access_token: "refreshed-access", refresh_token: "refreshed-refresh", expires_in: 3600 });
			}
			return json({ access_token: "approved-access", refresh_token: "approved-refresh", expires_in: 3600 });
		}
		if (pathname === "/console/api/user/workspaces") return json(workspaces);
		if (pathname === "/console/auth/oauth/revoke") return json({});
		throw new Error(`unexpected auth test request ${request.method} ${request.url}`);
	});
	return calls;
}

test("account sign-in registers its own OAuth client, approves in the browser and stores a grant record", async (t) => {
	const calls = consoleAuthMock(t);
	const mounted = host({ credential: null, oauthRecordMode: true, baseURL: "https://opencode.ai/zen/go" });
	try {
		const startRes = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/login/start", {});
		assert.equal(startRes.statusCode, 200);
		const started = JSON.parse(startRes.body);
		assert.equal(started.ok, true);
		assert.equal(started.state, "pending");
		assert.equal(started.userCode, "ABCD-EFGH");
		assert.match(started.url, /^https:\/\/opencode\.ai\/console\/device\?/);
		// secrets must stay host-side: the browser receives only public device metadata
		for (const secret of ["device-secret", "device_code", "approved-access", "approved-refresh"]) {
			assert.equal(startRes.body.includes(secret), false, `${secret} must not cross to the browser`);
		}
		assert.equal(calls.some((call) => call.pathname === "/console/auth/oauth/register"), true);
		assert.deepEqual(calls.find((call) => call.pathname === "/console/auth/device/code").body, {
			client_id: "oac_plugin",
			supports_org_scope: false
		});

		await waitFor(async () => {
			const statusRes = response();
			await mounted.routes.get("/dsh-opencode-go-plus/login/status").handler({}, statusRes);
			const status = JSON.parse(statusRes.body);
			return status.state !== "pending";
		});
		const statusRes = response();
		await mounted.routes.get("/dsh-opencode-go-plus/login/status").handler({}, statusRes);
		const status = JSON.parse(statusRes.body);
		assert.equal(status.ok, true);
		assert.equal(status.signedIn, true);
		assert.equal(status.keyConfigured, false);
		assert.equal(status.authMode, "oauth");
		assert.equal(status.workspaceId, "wrk_personal");
		assert.equal(status.workspaceName, "Personal");
		assert.equal(statusRes.body.includes("approved-access"), false);
		assert.equal(mounted.oauthRecord.kind, "grant");
		assert.equal(mounted.oauthRecord.payload.accessToken, "approved-access");
		assert.equal(mounted.oauthRecord.payload.refreshToken, "approved-refresh");
		assert.equal(mounted.oauthRecord.payload.orgId, "wrk_personal");
		assert.equal(mounted.oauthRecord.payload.orgName, "Personal");
		assert.equal(mounted.oauthRecord.payload.clientId, "oac_plugin");
		assert.equal(mounted.oauthRaw, null, "DSH 0.3 uses the grant record, not a legacy credential ref");
	} finally {
		mounted.dispose();
	}
});

test("multiple workspaces require an explicit choice before the sign-in is stored", async (t) => {
	const calls = consoleAuthMock(t, {
		workspaces: [
			{ id: "wrk_personal", name: "Personal" },
			{ id: "wrk_team", name: "Team" }
		]
	});
	const mounted = host({ credential: null, oauthRecordMode: true, baseURL: "https://opencode.ai/zen/go" });
	try {
		const startRes = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/login/start", {});
		assert.equal(JSON.parse(startRes.body).state, "pending");
		await waitFor(async () => {
			const statusRes = response();
			await mounted.routes.get("/dsh-opencode-go-plus/login/status").handler({}, statusRes);
			return JSON.parse(statusRes.body).state !== "pending";
		});
		assert.equal(mounted.oauthRecord, undefined, "tokens must not be stored before a workspace is chosen");
		const chooseRes = response();
		await mounted.routes.get("/dsh-opencode-go-plus/login/status").handler({}, chooseRes);
		const choosing = JSON.parse(chooseRes.body);
		assert.deepEqual(choosing.workspaces, [{ id: "wrk_personal", name: "Personal" }, { id: "wrk_team", name: "Team" }]);
		assert.equal(chooseRes.body.includes("approved-access"), false);

		const invalid = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/login/workspace", { workspaceId: "wrk_other" });
		assert.equal(invalid.statusCode, 400);
		const picked = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/login/workspace", { workspaceId: "wrk_team" });
		assert.equal(picked.statusCode, 200);
		const done = JSON.parse(picked.body);
		assert.equal(done.ok, true);
		assert.equal(done.state, "approved");
		assert.equal(done.signedIn, true);
		assert.equal(done.workspaceId, "wrk_team");
		assert.equal(done.workspaceName, "Team");
		assert.equal(mounted.oauthRecord.payload.orgId, "wrk_team");
		assert.equal(mounted.oauthRecord.payload.orgName, "Team");
		// the chosen workspace is the one billed on the gateway
		assert.equal(calls.some((call) => call.pathname === "/console/api/user/workspaces"), true);
	} finally {
		mounted.dispose();
	}
});

test("logout revokes both tokens and clears the persisted sign-in", async (t) => {
	const revocations = [];
	t.mock.method(globalThis, "fetch", async (input, init) => {
		const request = new Request(input, init);
		if (request.url.endsWith("/auth/oauth/revoke")) {
			revocations.push(await request.json());
			return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
		}
		throw new Error(`unexpected logout request ${request.url}`);
	});
	const live = {
		version: 1, clientId: "oac_plugin", accessToken: "access-1", refreshToken: "refresh-1",
		expiresAt: Date.now() + 3_600_000, refreshAt: Date.now() + 3_000_000,
		orgId: "wrk_personal", orgName: "Personal"
	};
	const mounted = host({ credential: null, oauthRecordMode: true, oauthSession: live });
	try {
		const logoutRes = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/logout", {});
		assert.equal(logoutRes.statusCode, 200);
		const body = JSON.parse(logoutRes.body);
		assert.equal(body.ok, true);
		assert.equal(body.signedIn, false);
		assert.equal(mounted.oauthRecord, undefined);
		assert.deepEqual(revocations, [
			{ token: "access-1", client_id: "oac_plugin" },
			{ token: "refresh-1", client_id: "oac_plugin" }
		]);
	} finally {
		mounted.dispose();
	}
});

test("an OAuth session refreshes once and uses Console usage plus canonical gateway routes", async (t) => {
	const seen = [];
	const usagePayload = {
		product: "go",
		access: {
			meters: {
				fiveHour: { usedMicroCents: 12_000_000, limitMicroCents: 100_000_000, resetsAt: "2026-12-15T20:00:00Z" },
				week: { usedMicroCents: 4_000_000, limitMicroCents: 100_000_000, resetsAt: "2026-12-21T00:00:00Z" },
				month: { usedMicroCents: 22_000_000, limitMicroCents: 100_000_000, resetsAt: "2027-01-01T00:00:00Z" }
			}
		}
	};
	const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
	t.mock.method(globalThis, "fetch", async (input, init) => {
		const request = new Request(input, init);
		const u = request.url;
		const headers = Object.fromEntries(request.headers.entries());
		if (u.endsWith("/console/auth/device/token")) {
			const body = await request.json();
			seen.push({ kind: "refresh", body });
			return json({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 });
		}
		if (u.endsWith("/console/api/go/status")) {
			seen.push({ kind: "usage", headers });
			return json(usagePayload);
		}
		if (request.method === "GET" && new URL(u).pathname.endsWith("/models")) {
			assert.equal(headers.authorization, undefined, "the public model listing needs no account token");
			return json({ data: [{ id: "glm-5.3-flash" }, { id: "union-alpha" }] });
		}
		if (request.method === "POST") {
			const body = await request.json();
			seen.push({ kind: "probe", url: u, headers, body });
			return json({ error: { type: "invalid_request_error", message: "messages must not be empty" } }, 400);
		}
		throw new Error(`unexpected gateway request ${request.method} ${u}`);
	});
	const expired = {
		version: 1, clientId: "oac_plugin", accessToken: "old-access", refreshToken: "old-refresh",
		expiresAt: Date.now() - 1000, refreshAt: Date.now() - 2000,
		orgId: "wrk_personal", orgName: "Personal"
	};
	const mounted = host({
		credential: null,
		oauthRecordMode: true,
		baseURL: "https://opencode.ai/zen/go",
		oauthSession: expired,
		models: [
			{ id: "glm-5.3-flash", api: "openai-completions" },
			{ id: "union-alpha", api: "anthropic-messages" }
		]
	});
	try {
		const usageRes = response();
		await mounted.routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, usageRes);
		const usage = JSON.parse(usageRes.body);
		assert.equal(usageRes.statusCode, 200);
		assert.equal(usage.ok, true);
		assert.deepEqual(usage.windows.map((window) => window.id), ["rolling", "weekly", "monthly"]);
		assert.deepEqual(usage.windows.map((window) => window.percent), [12, 4, 22]);

		const testRes = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/test", { baseURL: "https://opencode.ai/zen/go" });
		const tested = JSON.parse(testRes.body);
		assert.equal(tested.ok, true);
		assert.equal(tested.checks.length, 2);

		const checkRes = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/models-check", {});
		assert.equal(JSON.parse(checkRes.body).ok, true);

		const infoRes = response();
		await mounted.routes.get("/dsh-opencode-go-plus/models-info").handler({}, infoRes);
		const info = JSON.parse(infoRes.body);
		assert.equal(info.ok, true);
		assert.equal(info.signedIn, true);
		assert.equal(info.authMode, "oauth");
		assert.equal(info.keyConfigured, false);
		assert.deepEqual(info.candidates.map((candidate) => candidate.id), ["glm-5.3-flash", "union-alpha"]);

		const commandResult = await mounted.commands.get("opencode-go-plus-usage").handler();
		assert.equal(commandResult.kind, "success");

		const refreshes = seen.filter((call) => call.kind === "refresh");
		assert.equal(refreshes.length, 1, "all operations share the rotated session");
		assert.deepEqual(refreshes[0].body, {
			client_id: "oac_plugin",
			grant_type: "refresh_token",
			refresh_token: "old-refresh"
		});
		assert.equal(mounted.oauthRecord.payload.accessToken, "new-access");
		assert.equal(mounted.oauthRecord.payload.refreshToken, "new-refresh");

		const usageCalls = seen.filter((call) => call.kind === "usage");
		assert.ok(usageCalls.length >= 2, "the route and the chat command both read quota");
		for (const call of usageCalls) {
			assert.equal(call.headers.authorization, "Bearer new-access");
			assert.equal(call.headers["x-org-id"], "wrk_personal");
			assert.equal(call.headers["x-opencode-org-id"], undefined, "Console API calls use x-org-id");
		}
		const probes = seen.filter((call) => call.kind === "probe");
		const openai = probes.find((call) => new URL(call.url).pathname.endsWith("/inference/go/openai/v1/chat/completions"));
		const anthropic = probes.find((call) => new URL(call.url).pathname.endsWith("/inference/go/anthropic/v1/messages"));
		assert.ok(openai && anthropic, "both wire protocols must be probed");
		assert.equal(openai.headers.authorization, "Bearer new-access");
		assert.equal(openai.headers["x-api-key"], undefined);
		assert.equal(anthropic.headers["x-api-key"], "new-access");
		assert.equal(anthropic.headers.authorization, undefined);
		for (const probe of [openai, anthropic]) {
			assert.equal(probe.headers["x-opencode-org-id"], "wrk_personal");
			assert.equal(probe.headers["x-org-id"], undefined, "inference calls use x-opencode-org-id");
			assert.equal(probe.headers["x-opencode-client"], "dsh-opencode-go-plus");
			assert.match(String(probe.headers["x-opencode-request"]), /^[0-9a-f-]{36}$/);
		}
		assert.equal(anthropic.headers["anthropic-version"], "2023-06-01");
	} finally {
		mounted.dispose();
	}
});

test("account tokens are never sent to a custom relay; it falls back to the legacy key or refuses", async (t) => {
	const seen = [];
	t.mock.method(globalThis, "fetch", async (input, init) => {
		const request = new Request(input, init);
		const headers = Object.fromEntries(request.headers.entries());
		seen.push({ url: request.url, headers });
		if (request.url.endsWith("/v1/usage")) {
			return new Response(JSON.stringify({ usage: { rolling: { status: "ok", percent: 1, resetsAt: "2026-12-15T20:00:00Z" } } }), {
				status: 200,
				headers: { "content-type": "application/json" }
			});
		}
		throw new Error(`unexpected relay request ${request.url}`);
	});
	const live = {
		version: 1, clientId: "oac_plugin", accessToken: "oauth-secret-access", refreshToken: "oauth-secret-refresh",
		expiresAt: Date.now() + 3_600_000, refreshAt: Date.now() + 3_000_000,
		orgId: "wrk_personal", orgName: "Personal"
	};
	// With a legacy key, a custom relay keeps working with that key and never
	// sees the account bearer token or workspace header.
	const withLegacy = host({ credential: "sk-legacy", baseURL: "https://relay.example.test/v1", oauthSession: live });
	try {
		const usageRes = response();
		await withLegacy.routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, usageRes);
		assert.equal(JSON.parse(usageRes.body).ok, true);
		assert.equal(seen.length, 1);
		assert.equal(seen[0].url, "https://relay.example.test/v1/usage");
		assert.equal(seen[0].headers.authorization, "Bearer sk-legacy");
		assert.equal(seen[0].headers["x-org-id"], undefined);
		const configRes = response();
		await withLegacy.routes.get("/dsh-opencode-go-plus/config").handler({ method: "GET" }, configRes);
		const configured = JSON.parse(configRes.body);
		assert.equal(configured.signedIn, true);
		assert.equal(configured.gatewayOfficial, false);
		assert.equal(configured.authMode, "apiKey");
	} finally {
		withLegacy.dispose();
	}

	// Without a legacy key, the plugin explains the restriction instead of
	// leaking the account token to an arbitrary host.
	seen.length = 0;
	const withoutLegacy = host({ credential: null, baseURL: "https://relay.example.test/v1", oauthSession: live });
	try {
		const usageRes = response();
		await withoutLegacy.routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, usageRes);
		assert.equal(usageRes.statusCode, 502);
		assert.match(JSON.parse(usageRes.body).error, /only sent to the official gateway/);
		assert.equal(seen.length, 0, "no request carrying an OAuth token may reach the relay");
	} finally {
		withoutLegacy.dispose();
	}
});

test("the card shows a signed-in account without rendering any API key field", async () => {
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash"],
		loginStatus: {
			ok: true, state: "idle", signedIn: true, keyConfigured: false, gatewayOfficial: true,
			workspaceId: "wrk_personal", workspaceName: "Personal"
		}
	});
	try {
		assert.ok(buttonByLabel(card.tree, "Sign in again"), "a signed-in account offers re-authentication");
		assert.ok(buttonByLabel(card.tree, "Sign out"), "a signed-in account can be signed out");
		assert.equal(buttonByLabel(card.tree, "Sign in to OpenCode"), undefined);
		const texts = findAll(card.tree, (node) => typeof node.props?.children === "string").map((node) => node.props.children);
		assert.ok(texts.some((line) => line.includes("Current workspace: Personal")), "the selected workspace is shown");
		assert.equal(texts.some((line) => /legacy API key/i.test(line) && /configured and model calls still work/.test(line)), false);
		const inputs = findAll(card.tree, (node) => node.type === "input");
		assert.equal(inputs.some((node) => node.props["aria-label"] === "API key" || node.props.type === "password"), false);
	} finally {
		card.restoreFetch();
	}
});

test("the card starts browser sign-in and renders the device code and approval link", async () => {
	const card = await mountCardWithCandidates({ candidates: CANDIDATES, configured: ["glm-5.3-flash"] });
	try {
		card.calls.length = 0;
		buttonByLabel(card.tree, "Sign in to OpenCode").props.onClick();
		await settle();
		const startCall = card.calls.find((call) => call.url.endsWith("/login/start"));
		assert.ok(startCall, "the button must call the host sign-in route");
		assert.equal(startCall.method, "POST");
		const texts = findAll(card.tree, (node) => typeof node.props?.children === "string").map((node) => node.props.children);
		assert.ok(texts.some((line) => line.includes("ABCD-EFGH")), "the device code is shown");
		const link = findAll(card.tree, (node) => node.type === "a" && String(node.props.href).startsWith("https://opencode.ai/console/device"))[0];
		assert.ok(link, "the approval link is shown as a clickable alternative to the popup");
		assert.ok(buttonByLabel(card.tree, "Open authorization page"));
		assert.ok(buttonByLabel(card.tree, "Cancel sign-in"));
	} finally {
		// unmount clears the host-status polling interval started by the pending state
		if (typeof card.unmount === "function") card.unmount();
		card.restoreFetch();
	}
});

test("the card asks which workspace to bill when the account has more than one", async () => {
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash"],
		loginStatus: {
			ok: true, state: "choose_workspace", signedIn: false, keyConfigured: false, gatewayOfficial: true,
			workspaces: [{ id: "wrk_personal", name: "Personal" }, { id: "wrk_team", name: "Team" }]
		}
	});
	try {
		const select = findAll(card.tree, (node) => node.type === "select")[0];
		assert.ok(select, "a workspace picker must be rendered");
		assert.deepEqual(select.props.children.map((option) => option.props.value), ["wrk_personal", "wrk_team"]);
		select.props.onChange({ target: { value: "wrk_team" } });
		await settle();
		card.calls.length = 0;
		buttonByLabel(card.tree, "Use this workspace").props.onClick();
		await settle();
		await settle();
		const picked = card.calls.find((call) => call.url.endsWith("/login/workspace"));
		assert.ok(picked, "confirming must call the workspace route");
		assert.deepEqual(JSON.parse(picked.body), { workspaceId: "wrk_team" });
		const texts = findAll(card.tree, (node) => typeof node.props?.children === "string").map((node) => node.props.children);
		assert.ok(texts.some((line) => line.includes("Current workspace: wrk_team")));
		assert.ok(buttonByLabel(card.tree, "Sign out"));
	} finally {
		card.restoreFetch();
	}
});

test("cancelling while /login/start is in flight does not revert login state to pending", async (t) => {
	let enteredDeviceCode;
	const waitDeviceCode = new Promise((resolve) => { enteredDeviceCode = resolve; });
	let releaseDeviceCode;
	const blockDeviceCode = new Promise((resolve) => { releaseDeviceCode = resolve; });
	t.mock.method(globalThis, "fetch", async (input, init) => {
		const request = new Request(input, init);
		const pathname = new URL(request.url).pathname;
		const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
		if (pathname === "/console/auth/oauth/register") {
			return json({ client_id: "oac_plugin", client_name: "dsh-opencode-go-plus" }, 201);
		}
		if (pathname === "/console/auth/device/code") {
			enteredDeviceCode();
			await blockDeviceCode;
			return json({
				device_code: "device-secret",
				user_code: "ABCD-EFGH",
				verification_uri: "/console/device",
				verification_uri_complete: "/console/device?user_code=ABCD-EFGH&client_id=oac_plugin",
				expires_in: 600,
				interval: 1
			});
		}
		throw new Error(`unexpected auth request ${pathname}`);
	});

	const mounted = host({ credential: null, oauthRecordMode: true, baseURL: "https://opencode.ai/zen/go" });
	try {
		const startPromise = mutationRoute(mounted.routes, "/dsh-opencode-go-plus/login/start", {});
		await waitDeviceCode;
		const cancelRes = await mutationRoute(mounted.routes, "/dsh-opencode-go-plus/login/cancel", {});
		assert.equal(cancelRes.statusCode, 200);
		assert.equal(JSON.parse(cancelRes.body).state, "idle");

		releaseDeviceCode();
		const startRes = await startPromise;
		assert.equal(startRes.statusCode, 200);
		assert.equal(JSON.parse(startRes.body).state, "idle");

		const statusRes = response();
		await mounted.routes.get("/dsh-opencode-go-plus/login/status").handler({ method: "GET" }, statusRes);
		assert.equal(JSON.parse(statusRes.body).state, "idle");
	} finally {
		mounted.dispose();
	}
});

test("uppercase OAuth refresh errors classify as MISSING_CREDENTIAL and HTTP 401 on /usage", async (t) => {
	t.mock.method(globalThis, "fetch", async (input, init) => {
		const request = new Request(input, init);
		const pathname = new URL(request.url).pathname;
		if (pathname === "/console/auth/device/token") {
			return new Response(JSON.stringify({ error: "INVALID_GRANT", error_description: "Refresh token revoked" }), {
				status: 400,
				headers: { "content-type": "application/json" }
			});
		}
		throw new Error(`unexpected request ${pathname}`);
	});

	const stale = {
		clientId: "oac_plugin",
		accessToken: "stale-access",
		refreshToken: "stale-refresh",
		expiresAt: Date.now() - 60_000,
		refreshAt: Date.now() - 60_000,
		orgId: "wrk_personal",
		orgName: "Personal"
	};
	const mounted = host({ credential: null, oauthRecordMode: true, baseURL: "https://opencode.ai/zen/go", oauthSession: stale });
	try {
		await assert.rejects(async () => {
			for await (const _chunk of mounted.adapters[0].adapter.stream({ model: "deepseek-v4-flash" })) {
				// never yields
			}
		}, (error) => error?.code === "MISSING_CREDENTIAL");

		const usageRes = response();
		await mounted.routes.get("/dsh-opencode-go-plus/usage").handler({ method: "GET" }, usageRes);
		assert.equal(usageRes.statusCode, 401);
		assert.equal(JSON.parse(usageRes.body).ok, false);
	} finally {
		mounted.dispose();
	}
});

test("the card renders a password key input only for custom relay URLs", async () => {
	const card = await mountCardWithCandidates({
		candidates: CANDIDATES,
		configured: ["glm-5.3-flash"],
		config: { baseURL: "https://relay.example.test/v1", gatewayOfficial: false, keyConfigured: true },
		loginStatus: { ok: true, state: "idle", signedIn: false, keyConfigured: true, gatewayOfficial: false }
	});
	try {
		let keyInputs = findAll(card.tree, (node) => node.type === "input" && node.props.type === "password" && node.props["aria-label"] === "API key");
		assert.equal(keyInputs.length, 1, "custom relay must expose the legacy API key input");

		const urlInput = findAll(card.tree, (node) => node.type === "input").find((node) => node.props["aria-label"] === "Gateway URL");
		urlInput.props.onChange({ target: { value: "https://opencode.ai/zen/go" } });
		await settle();

		keyInputs = findAll(card.tree, (node) => node.type === "input" && node.props.type === "password" && node.props["aria-label"] === "API key");
		assert.equal(keyInputs.length, 0, "official gateway must hide the legacy API key input");
	} finally {
		card.restoreFetch();
	}
});

test("client dictionaries have zero unused keys", async () => {
	const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
	let registration;
	vm.runInNewContext(source, { window: { __ModuleLoader__: { load(value) { registration = value; } } }, document: { querySelector() { return {}; } } });
	const dictionaries = registration.factory(() => ({})).dictionaries;
	for (const key of Object.keys(dictionaries.en)) {
		if (key.startsWith("usage.status.")) continue;
		const literalRef = source.includes(`"${key}"`);
		const interpolated = key === "login.expired" || key === "login.denied"
			|| key === "usage.rolling" || key === "usage.weekly" || key === "usage.monthly";
		assert.ok(literalRef || interpolated, `unused dictionary key "${key}" in client.js`);
	}
});

test("pending sign-in renders selectable code with a Copy button", async () => {
	const card = await mountCardWithCandidates({ candidates: CANDIDATES, configured: ["glm-5.3-flash"] });
	try {
		buttonByLabel(card.tree, "Sign in to OpenCode").props.onClick();
		await settle();
		const codeEl = findAll(card.tree, (node) => node.type === "code" && node.props?.className === "ocgp-code")[0];
		assert.ok(codeEl, "expected selectable <code> element for the device code");
		assert.equal(codeEl.props.children, "ABCD-EFGH");
		assert.ok(buttonByLabel(card.tree, "Copy"), "expected Copy button next to device code");
	} finally {
		if (typeof card.unmount === "function") card.unmount();
		card.restoreFetch();
	}
});

test("disabling the sidebar usage widget stops polling", async () => {
	const pair = await mountUsagePair();
	try {
		pair.usageToggle().props.onChange({ target: { checked: false } });
		await settle();
		const callsAfterDisable = pair.calls.filter((call) => call.url.endsWith("/usage")).length;
		await settle();
		const callsLater = pair.calls.filter((call) => call.url.endsWith("/usage")).length;
		assert.equal(callsLater, callsAfterDisable, "disabled usage widget must not start new polls");
	} finally {
		pair.dispose();
	}
});

test("mutation routes reject non-POST or non-JSON requests", async () => {
	const { routes } = host();
	for (const path of [
		"/dsh-opencode-go-plus/remove-route",
		"/dsh-opencode-go-plus/test",
		"/dsh-opencode-go-plus/models-refresh",
		"/dsh-opencode-go-plus/models-check",
		"/dsh-opencode-go-plus/models-apply"
	]) {
		const res = response();
		await routes.get(path).handler({ method: "GET", headers: {} }, res);
		assert.notEqual(res.statusCode, 200, `${path} should reject GET`);
		const body = JSON.parse(res.body);
		assert.equal(body.ok, false);
	}
});
