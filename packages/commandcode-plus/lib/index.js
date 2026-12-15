// @ts-check
/**
 * dsh-commandcode-plus — host half.
 *
 * A STANDALONE Command Code adapter: this plugin owns the model-picker route
 * outright (`ctx.llm.registerAdapter`) instead of writing into `llm-pi-ai`'s
 * configuration. Its settings namespace IS the provider profile — endpoint,
 * credential, model list, per-model wire protocol, context, modalities, and
 * thinking levels all resolve here; nothing in `llm-pi-ai`'s section is read
 * or written.
 *
 * What this buys over the pi-ai route:
 * - per-model protocol: `union-alpha` answers ONLY the Anthropic messages
 *   wire while every other gateway model speaks chat completions; one route,
 *   both protocols (llm-pi-ai's `api` is route-wide);
 * - the gateway's required `x-opencode-session` rides the adapter's own
 *   requests, so the fetch-wrapper injection never has to fire for it;
 * - capabilities (contextWindow / modalities / reasoning levels) are declared
 *   natively on `LlmResolvedModelInfo`.
 *
 * Surfaces:
 * - `GET  /dsh-commandcode-plus/models-info`    — served set + live list as candidates.
 * - `POST /dsh-commandcode-plus/models-apply`   — write exactly the picked ids.
 * - `GET  /dsh-commandcode-plus/models-refresh` — full-mirror sync of the live list.
 * - `POST /dsh-commandcode-plus/models-check`   — per-model availability probe.
 * - `POST /dsh-commandcode-plus/test`           — credential probe per transport.
 * - `/commandcode-plus-refresh` chat command — same full-mirror action, text output.
 * - Browser card in Settings → Plugins (self-hosted bundle, boot-graph row).
 *
 * Coexistence: while a `llm-pi-ai` section still configures the same route
 * key, adapter registration is refused (`DUPLICATE_ADAPTER`); the plugin logs
 * the remedy and retries, so flipping over is a config edit — and both routes
 * work in parallel meanwhile.
 */

import { createHash } from "node:crypto";
import { assertUsableApiKey, credentialRef } from "@yumusb/dsh-plugin-kit/compat";
import {
	assertMutationRequest,
	availabilityOf,
	createAdapterRegistrar,
	createConflictReporter,
	createSettingsBinding,
	defaultModelProvider,
	findConflictingRoutes as kitFindConflictingRoutes,
	jsonResponse,
	mapLimit,
	mountClientBundle,
	probeWireCredential,
	readJsonBody,
	removeConflictingRoute,
	requireCredential as kitRequireCredential,
	resolveCredential,
	uiLocale,
	wireBase
} from "@yumusb/dsh-plugin-kit/host-helpers";
import { AUTH_TIMEOUT_MS, createCommandAuthServer, generateAuthState } from "./auth.js";
import { CHANNELS, Config } from "./config-schema.js";
import {
	catalogEntryFields,
	catalogIds,
	fetchClientCatalog,
	fetchLiveModels,
	mergeCatalog,
	isPlanLocked,
	planRank,
	resolveEntry,
	servedEntries
} from "./catalog.js";
import { MODELS_DEV_PROVIDER, fetchModelsDevBundle } from "./modelsdev.js";
import { CommandCodeAdapter } from "./adapter.js";
import { alphaEndpoint, alphaHeaders, alphaThreadId, streamAlpha } from "./alpha-wire.js";
import { fetchSubscription, fetchUsage } from "./usage.js";

export { Config, WIRE_PROTOCOLS } from "./config-schema.js";

export const name = "dsh-commandcode-plus";

/**
 * Required services. `settings` is declared because the web routes and the
 * chat command read and write this plugin's namespace through `ctx.settings`;
 * cordis refuses that access unless the service is injected. `credentials`,
 * `attachments`, and `fs` stay optional and are reached through `ctx.get`.
 */
export const inject = ["llm", "settings", "webServer", "commands"];

/** Settings namespace owned by this plugin. */
export const namespace = "dsh-commandcode-plus";

const NS = namespace;
const SERVICE_LABEL = "Command Code";

/** @typedef {Record<string, unknown> & { id: string }} ConfiguredModel */

function requireCredential(ctx, refName) {
	return kitRequireCredential(ctx, refName, NS);
}

function findConflictingRoutes(ctx) {
	return kitFindConflictingRoutes(ctx, { ns: NS, servicePrefix: MODELS_DEV_PROVIDER });
}

function authHeadersFor(api, apiKey) {
	return api === "anthropic-messages"
		? { authorization: `Bearer ${apiKey}`, "anthropic-version": "2023-06-01" }
		: { authorization: `Bearer ${apiKey}` };
}

function probeCredential({ baseURL, apiKey, api, model, timeoutMs }) {
	return probeWireCredential({ baseURL, api, model, timeoutMs, headers: authHeadersFor(api, apiKey) });
}

/**
 * The card's display fields for one model, from the catalog where possible.
 *
 * Shared by the info and candidate routes so a model is described identically
 * in both — the card renders the enabled list and the candidate list through
 * the same row code, and two descriptions of one model would show up as an
 * inconsistency the moment either route changed.
 *
 * The catalog is authoritative when it documents the model. When it does not
 * (the gateway lists models the catalog has dropped, as it did for union-alpha)
 * the stored entry is the only description available, so it is used and the
 * row is marked, letting the card say the metadata is no longer documented
 * rather than presenting it as current.
 *
 * The rows carry the PLAIN name plus structured facts; the card composes its
 * own localized description from them, so adding tags here would duplicate
 * them and pin the language to the host.
 * @param {string} id
 * @param {Record<string, unknown>|undefined} stored - the configured entry.
 * @param {Map<string, import("./modelsdev.js").ExternalEntry>} [live]
 * @param {ReadonlySet<string>} documented - ids the catalog describes.
 * @returns {Record<string, unknown>}
 */
function modelRowFields(id, stored, live, documented) {
	const fields = catalogEntryFields(id, live);
	// Plan gating and vendor copy are live-catalog facts, not persisted settings
	const resolved = resolveEntry(id, stored, live);
	const extras = {
		...(resolved.minimumPlan !== undefined ? { minimumPlan: resolved.minimumPlan } : {}),
		...(resolved.category !== undefined ? { category: resolved.category } : {}),
		...(resolved.group !== undefined ? { group: resolved.group } : {}),
		...(resolved.description !== undefined ? { description: resolved.description } : {})
	};
	if (documented.has(id)) return { ...fields, ...extras };
	return { ...fields, ...(stored ?? {}), id, undocumented: true, ...extras };
}

/**
 * Probe the gateway to learn whether a credential is ACTUALLY accepted.
 *
 * Why not `GET /v1/models`: that endpoint does not authenticate at all. A
 * bogus key, an empty key, and a request with no Authorization header all
 * return the same HTTP 200 listing, so it cannot tell a good key from a bad
 * one — using it as a "test connection" would report success for a credential
 * that every real call then rejects.
 *
 * The honest check is a request the gateway must authorize. An empty
 * `messages` array is rejected as invalid BEFORE any generation starts, so
 * this costs no tokens:
 *   - valid key   -> 400 invalid_request_error (auth passed, body refused)
 *   - invalid key -> 401 AuthError "Invalid API key."
 *   - dead model  -> "Model is unavailable." (reached, but the model is gone)
	- unreachable -> transport error, surfaced as-is
 */

/**
 * Probe the alpha transport with one tiny call.
 *
 * The Provider API's empty-body trick has no equivalent here: `/alpha/generate`
 * validates nothing before generation, so the only honest credential test is a
 * real (short) answer. `max_tokens` is kept tiny; the card labels the button as
 * costing a few tokens.
 * @param {object} input
 * @param {string} input.baseURL
 * @param {string} input.apiKey
 * @param {string} input.version - `x-command-code-version`.
 * @param {string} input.model - a model id the account may call.
 * @param {number} input.timeoutMs
 * @returns {Promise<{ ok: boolean, status: number, api: string, model: string, verdict: string, detail: string, availability: string }>}
 */
async function probeAlpha({ baseURL, apiKey, version, model, timeoutMs }) {
	const started = Date.now();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), Math.max(5000, Math.min(timeoutMs, 60000)));
	try {
		/** @type {any} */
		let finish;
		let text = "";
		for await (const chunk of streamAlpha({
			url: alphaEndpoint(baseURL),
			headers: alphaHeaders({ apiKey, version, sessionId: alphaThreadId("dsh-commandcode-plus-probe") }),
			body: {
				config: {
					workingDir: "",
					date: new Date().toISOString().slice(0, 10),
					environment: "external",
					structure: [],
					isGitRepo: false,
					currentBranch: "",
					mainBranch: "",
					gitStatus: "",
					recentCommits: []
				},
				memory: "",
				taste: "",
				skills: "",
				permissionMode: "standard",
				params: {
					model,
					system: " ",
					messages: [{ role: "user", content: [{ type: "text", text: "Reply with the single word OK." }] }],
					tools: [],
					stream: true,
					max_tokens: 64
				},
				threadId: alphaThreadId("dsh-commandcode-plus-probe")
			},
			signal: controller.signal
		})) {
			if (chunk.type === "text-delta") text += chunk.text;
			if (chunk.type === "finish") finish = chunk.reason;
		}
		const ok = finish !== undefined && finish.kind !== "error" && finish.kind !== "aborted";
		return {
			ok,
			status: ok ? 200 : 502,
			api: "alpha",
			model,
			verdict: ok ? "accepted" : "rejected",
			detail: ok
				? `${text.slice(0, 80) || "ok"} (${Date.now() - started} ms)`
				: `${finish?.failure?.message ?? "alpha transport returned no answer"} [${finish?.failure?.code ?? "UNKNOWN"}]`,
			availability: ok ? "available" : "unknown"
		};
	} catch (error) {
		return {
			ok: false,
			status: 0,
			api: "alpha",
			model,
			verdict: "rejected",
			detail: error instanceof Error ? error.message : String(error),
			availability: "unknown"
		};
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Compose the stored entries for the picked id list. Each entry carries the
 * catalog's display facts — Chinese-tagged name and the capacities the catalog
 * knows — so the Models page (which renders the settings entries themselves)
 * shows a model's name and context size without asking the adapter. An
 * existing entry's own values win, so user edits and unknown-model entries
 * survive a re-sync.
 * @param {string[]} pickedIds
 * @param {ConfiguredModel[]} existing
 * @returns {ConfiguredModel[]}
 */
function buildModelEntries(pickedIds, existing, live) {
	const previous = new Map(existing.map((entry) => [entry.id, entry]));
	return pickedIds.map((id) => /** @type {ConfiguredModel} */ ({
		// the freshly fetched catalog wins for the facts it knows (notably the
		// wire protocol after a gateway switch); a stored field the catalog does
		// not describe (a user-set name, say) survives
		...previous.get(id),
		...catalogEntryFields(id, live)
	}));
}

/**
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @param {Record<string, unknown>} rawConfig - loader entry config.
 */
export function apply(ctx, rawConfig = {}) {
	const binding = createSettingsBinding(ctx, { ns: NS, Config, rawConfig });
	const { resolved, updateOwnConfig } = binding;
	const reportConflicts = createConflictReporter(ctx, {
		ns: NS,
		servicePrefix: MODELS_DEV_PROVIDER,
		serviceLabel: SERVICE_LABEL
	});

	// ── live metadata (gateway list + models.dev) ──────────────────────────
	// Two sources, merged: the gateway's own `GET /provider/v1/models` decides
	// WHICH models exist, their display names, context length and wire protocol
	// (via `supported_endpoints`), while `models.dev` contributes what the
	// gateway does not publish — output caps, modalities, thinking levels.
	//
	// They are fetched on DIFFERENT schedules on purpose: the gateway list is
	// small and drives the card, so a card open waits for it; `models.dev` is a
	// multi-megabyte document that can take tens of seconds, so it loads in the
	// background and is merged in when it lands. A model's protocol never
	// depends on it (the gateway states the wire itself), so a slow or
	// unreachable catalog degrades capabilities, not calls.
	/** @type {Map<string, import("./modelsdev.js").ExternalEntry>} */
	let devCatalog = new Map();
	/** @type {Map<string, import("./modelsdev.js").ExternalEntry>} */
	let devCanonical = new Map();
	/** @type {Map<string, import("./modelsdev.js").ExternalEntry>} */
	let liveCatalog = new Map();
	/** @type {string[]} */
	let liveIds = [];
	/** @type {string|null} */
	let liveError = null;
	/** Gateway models `models.dev` does not document in either section. */
	/** @type {string[]} */
	let capabilitiesUnknown = [];
	/** Client-catalog rows the plain Provider list does not advertise. */
	/** @type {string[]} */
	let clientOnlyVisible = [];
	/** @type {string[]} */
	let clientOnlyHidden = [];
	/** @type {Array<Record<string, unknown>>|null} */
	let lastLiveRows = null;
	/** The gateway's client-view catalog: the capability source the CLI uses. */
	/** @type {Map<string, import("./modelsdev.js").ExternalEntry>} */
	let clientCatalog = new Map();
	/** @type {string|null} */
	let clientCatalogVersion = null;
	/** @type {Promise<Map<string, import("./modelsdev.js").ExternalEntry>>|null} */
	let devInflight = null;
	/** @type {Promise<{ catalog: Map<string, import("./modelsdev.js").ExternalEntry>, liveIds: string[] }>|null} */
	let catalogInflight = null;
	const refreshDevCatalog = () => {
		if (devInflight === null) {
			// the public catalog is a large single document; it gets its own,
			// longer deadline and never blocks a card read
			const timeoutMs = Math.max(resolved().timeoutMs, 30000);
			devInflight = fetchModelsDevBundle(timeoutMs)
				.then((bundle) => {
					devCatalog = bundle.catalog;
					devCanonical = bundle.canonical;
					if (lastLiveRows !== null) {
						const merged = mergeCatalog(lastLiveRows, devCatalog, devCanonical, clientCatalog);
						liveCatalog = merged.catalog;
						capabilitiesUnknown = merged.capabilitiesUnknown;
						clientOnlyVisible = merged.clientOnlyVisible ?? [];
						clientOnlyHidden = merged.clientOnlyHidden ?? [];
					}
					return bundle.catalog;
				})
				.catch((error) => {
					ctx.logger.warn(`dsh-commandcode-plus: models.dev metadata unavailable (${error instanceof Error ? error.message : String(error)}); stored entries and the gateway list still serve`);
					return devCatalog;
				})
				.finally(() => {
					devInflight = null;
				});
		}
		return devInflight;
	};
	const refreshLiveCatalog = () => {
		if (catalogInflight === null) {
			const config = resolved();
			catalogInflight = Promise.all([
				fetchLiveModels(config.baseURL, { timeoutMs: config.timeoutMs, retries: config.retries }),
				// the client-view catalog carries capabilities and plan gating;
				// its ETag (catalogVersion) makes a repeat call a 304
				fetchClientCatalog(config.baseURL, {
					timeoutMs: config.timeoutMs,
					retries: config.retries,
					...(clientCatalogVersion !== null ? { etag: clientCatalogVersion } : {})
				}).catch((error) => {
					ctx.logger.warn(`dsh-commandcode-plus: gateway capability catalog unavailable (${error instanceof Error ? error.message : String(error)}); capabilities fall back to models.dev`);
					return null;
				})
			])
				.then(([rows, client]) => {
					if (client !== null && client.notModified !== true) {
						clientCatalog = client.catalog;
						clientCatalogVersion = client.catalogVersion ?? clientCatalogVersion;
					}
					lastLiveRows = rows;
					const merged = mergeCatalog(rows, devCatalog, devCanonical, clientCatalog);
					liveCatalog = merged.catalog;
					liveIds = merged.liveIds;
					capabilitiesUnknown = merged.capabilitiesUnknown;
					clientOnlyVisible = merged.clientOnlyVisible ?? [];
					clientOnlyHidden = merged.clientOnlyHidden ?? [];
					liveError = null;
					return { catalog: liveCatalog, liveIds };
				})
				.catch((error) => {
					liveError = error instanceof Error ? error.message : String(error);
					ctx.logger.warn(`dsh-commandcode-plus: gateway model list unavailable (${liveError})`);
					return { catalog: liveCatalog, liveIds };
				})
				.finally(() => {
					catalogInflight = null;
				});
		}
		return catalogInflight;
	};
	void refreshDevCatalog();
	void refreshLiveCatalog();

	// ── the account's plan (for plan-aware model filtering) ────────────────
	// One cheap subscription read, cached briefly. A failure or a missing key
	// yields `null`, which makes the filter show everything rather than hide
	// models against a guess.
	/** @type {{ key: string|null, at: number, planId: string|null }} */
	const planState = { key: null, at: 0, planId: null };
	/** The baseURL the live catalog was fetched from; a change re-fetches it. */
	let catalogBaseURL = resolved().baseURL;
	const PLAN_CACHE_MS = 60000;
	async function lookupPlan() {
		const config = resolved();
		const key = await resolveCredential(ctx, config.apiKeyEnv);
		if (key === undefined) return null;
		const cacheKey = `${config.baseURL}\u0000${createHash("sha256").update(key).digest("hex").slice(0, 16)}`;
		const now = Date.now();
		if (planState.key === cacheKey && now - planState.at < PLAN_CACHE_MS) return planState.planId;
		const result = await fetchSubscription({ baseURL: config.baseURL, apiKey: key, timeoutMs: config.timeoutMs });
		planState.key = cacheKey;
		planState.at = Date.now();
		planState.planId = result.planId;
		if (result.error !== null && result.planId === null) {
			ctx.logger.warn(`dsh-commandcode-plus: plan lookup failed (${result.error}); model filtering shows everything`);
		}
		return planState.planId;
	}

	const adapter = new CommandCodeAdapter({
		options: resolved,
		// The key ref can be renamed in settings; resolve by the passed name.
		resolveApiKey: (ref) => requireCredential(ctx, typeof ref === "string" && ref.length > 0 ? ref : resolved().apiKeyEnv),
		resolveAttachments: () => ctx.get("attachments"),
		metadata: () => liveCatalog,
		liveIds: () => liveIds,
		// lets the adapter await the catalog when a stored entry lacks a protocol
		loadMetadata: () => refreshLiveCatalog(),
		// read per call, so a language change reaches the picker without a restart
		locale: () => uiLocale(ctx)
	});

	const registrar = createAdapterRegistrar(ctx, {
		ns: NS,
		resolved,
		adapter,
		onAfterChange: () => reportConflicts()
	});

	binding.attach(() => {
		const nextBaseURL = resolved().baseURL;
		if (nextBaseURL !== catalogBaseURL) {
			catalogBaseURL = nextBaseURL;
			planState.key = null;
			planState.at = 0;
			void refreshLiveCatalog();
		}
		registrar.onConfigChange();
	});

	// Everything the card needs in one payload: the served set, the gateway's
	// full live list as editable candidates, staleness, and conflicts.
	//
	// This route and the old `/models-fetch` both had to ask the gateway for its
	// model list, so splitting them made the card fetch the same endpoint twice
	// — once on open to learn what was served, then again when the user pressed
	// a button to see the list. Merging them means the card opens already
	// populated, and there is one place that decides how a model is described.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/models-info",
		handler: async (_req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				// Fetch fresh metadata, not the mount-time snapshot: this payload
				// now drives the editable list, so it should not describe models
				// using a read that could be hours old. `servedEntries` then uses
				// the refreshed gateway list, not the previous one.
				const metadata = await refreshLiveCatalog();
				const currentLiveIds = metadata.liveIds;
				const served = servedEntries(config.models, config.modelSource, currentLiveIds);
				const url = `${wireBase(config.baseURL)}/models`;
				const servedIds = served.map((entry) => entry.id);
				// The catalog is the documentation of record: it is what supplies
				// a model's protocol and capabilities. A model the gateway still
				// advertises but the catalog has dropped can no longer be
				// refreshed, and in practice is on its way out.
				const documented = new Set(currentLiveIds);
				const stored = new Map(config.models.map((model) => [model.id, model]));
				const enabled = new Set(servedIds);
				// With no live list there are no candidates to offer; the served
				// set becomes the list so the card still shows something real,
				// and `liveError` tells it to say the list could not be refreshed.
				// The provider list is authoritative for callability, but the
				// client catalog can carry a VISIBLE model the list has not caught
				// up with (verified callable). Offer those as opt-in candidates;
				// hidden rows are retired previews and stay out.
				const candidateIds = currentLiveIds.length > 0 ? [...currentLiveIds] : [...servedIds];
				for (const id of clientOnlyVisible) if (!candidateIds.includes(id)) candidateIds.push(id);
				const unknownCapabilities = new Set(capabilitiesUnknown);
				// The account's plan decides which models are locked; a failed
				// lookup leaves `accountPlan` null and locks nothing.
				const accountPlan = await lookupPlan().catch(() => null);
				let lockedCount = 0;
				const candidates = candidateIds.map((id) => {
					const fields = modelRowFields(id, stored.get(id), metadata.catalog, documented);
					return {
						...fields,
						efforts: Array.isArray(fields.efforts) && fields.reasoning === true
							? ["off", ...fields.efforts]
							: null,
						// no source documents this model's input modalities; the
						// card says so instead of implying text-only
						...(unknownCapabilities.has(id) ? { capabilitiesUnknown: true } : {}),
						// listed by the gateway's client catalog but not by the
						// plain Provider list: real, but newer than the list
						...(clientOnlyVisible.includes(id) ? { clientOnly: true } : {}),
						// above the account's plan: the gateway would answer
						// MODEL_NOT_IN_PLAN (or take extra on-demand credit)
						...(() => {
							const locked = isPlanLocked(resolveEntry(id, stored.get(id), metadata.catalog).minimumPlan, accountPlan);
							if (locked) lockedCount += 1;
							return locked ? { locked: true } : {};
						})(),
						enabled: enabled.has(id)
					};
				});
				res.end(JSON.stringify({
					ok: true,
					provider: config.providerRoute,
					baseURL: config.baseURL,
					apiKeyEnv: config.apiKeyEnv,
					keyConfigured: (await resolveCredential(ctx, config.apiKeyEnv)) !== undefined,
					modelSource: config.modelSource,
					configured: served.length,
					channel: config.channel,
					alphaVersion: config.alphaVersion,
					showUsage: config.showUsage,
					hideUnavailableModels: config.hideUnavailableModels,
					plan: accountPlan === null ? null : { id: accountPlan, rank: planRank(accountPlan) },
					lockedCount,
					models: servedIds,
					candidates,
					via: url,
					fromCatalog: config.modelSource !== "selected" && config.models.length === 0,
					// enabled here but no longer offered by the gateway
					...(currentLiveIds.length === 0 ? {} : { stale: servedIds.filter((id) => !currentLiveIds.includes(id)) }),
					// enabled here but no longer described by the catalog
					...(documented.size === 0 ? {} : { undocumented: servedIds.filter((id) => !documented.has(id)) }),
					...(liveError === null ? {} : { liveError }),
					// sibling routes on the same gateway would duplicate every shared
					// model in the picker, so surface them for one-click removal
					// how many catalog rows are retired previews, kept out of the list
					...(clientOnlyHidden.length > 0 ? { retired: clientOnlyHidden.length } : {}),
					conflicts: findConflictingRoutes(ctx),
					defaultModelProvider: defaultModelProvider(ctx)
				}));
			} catch (error) {
				res.statusCode = 500;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: models info route");

	// Remove a conflicting route from ANOTHER settings namespace.
	//
	// This is the only place the plugin writes outside its own section, and it
	// is deliberately narrow: it re-reads the namespace's raw user layer, deletes
	// exactly the one key naming the conflicting route, and writes the rest back
	// with a revision guard. Everything else in that namespace — other providers,
	// other fields — is preserved byte for byte. Nothing is removed implicitly;
	// the caller has to name the route.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/remove-route",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				const settingsNs = typeof body.settingsNs === "string" ? body.settingsNs : "";
				const settingsPath = Array.isArray(body.settingsPath) ? body.settingsPath.filter((k) => typeof k === "string") : [];
				const config = resolved();
				const result = await removeConflictingRoute(ctx, {
					ns: NS,
					servicePrefix: MODELS_DEV_PROVIDER,
					serviceLabel: SERVICE_LABEL,
					ownRoute: config.providerRoute,
					settingsNs,
					settingsPath
				});
				res.end(JSON.stringify({ ok: true, ...result }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: remove conflicting route");

	// ── connection settings (baseURL + API key) ────────────────────────────
	// The official Models page can also edit these, but keeping them on this
	// card means the whole integration is configurable in one place.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/config",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				if (req.method !== "POST") {
				res.end(JSON.stringify({
						ok: true,
						baseURL: config.baseURL,
						apiKeyEnv: config.apiKeyEnv,
						keyConfigured: (await resolveCredential(ctx, config.apiKeyEnv)) !== undefined,
						modelSource: config.modelSource,
						providerRoute: config.providerRoute,
						channel: config.channel,
						alphaVersion: config.alphaVersion,
						showUsage: config.showUsage,
						hideUnavailableModels: config.hideUnavailableModels
					}));
					return;
				}
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				/** @type {Record<string, string>} */
				const patch = {};
				if (typeof body.baseURL === "string") {
					const next = body.baseURL.trim();
					if (next.length === 0) throw new Error("baseURL must not be empty");
					if (!/^https?:\/\//.test(next)) throw new Error("baseURL must start with http:// or https://");
					patch.baseURL = next;
				}
				if (typeof body.apiKeyEnv === "string") {
					const ref = body.apiKeyEnv.trim();
					if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(ref)) throw new Error("apiKeyEnv must be an environment-variable style name");
					patch.apiKeyEnv = ref;
				}
				if (typeof body.channel === "string") {
					const channel = body.channel.trim();
					if (!CHANNELS.includes(/** @type {any} */ (channel))) throw new Error(`channel must be one of ${CHANNELS.join(", ")}`);
					patch.channel = channel;
				}
				if (typeof body.alphaVersion === "string") {
					const version = body.alphaVersion.trim();
					if (!/^\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error("alphaVersion must look like 1.53.1");
					patch.alphaVersion = version;
				}
				if (typeof body.showUsage === "boolean") patch.showUsage = body.showUsage;
				if (typeof body.hideUnavailableModels === "boolean") patch.hideUnavailableModels = body.hideUnavailableModels;
				const next = Object.keys(patch).length > 0 ? await updateOwnConfig(patch) : config;
				// the key is written through the credentials seam, never settings
				if (typeof body.apiKey === "string" && body.apiKey.length > 0) {
					const ref = patch.apiKeyEnv ?? config.apiKeyEnv;
					const credentials = ctx.get("credentials");
					if (credentials === undefined) throw new Error("the credentials service is not mounted, so the key cannot be stored");
					await credentials.set(credentialRef(ref), body.apiKey.trim());
					usageCache.clear();
					planState.key = null;
					planState.at = 0;
				}
					res.end(JSON.stringify({
					ok: true,
					baseURL: next.baseURL,
					apiKeyEnv: next.apiKeyEnv,
					keyConfigured: (await resolveCredential(ctx, next.apiKeyEnv)) !== undefined,
					modelSource: next.modelSource,
					channel: next.channel,
					alphaVersion: next.alphaVersion,
					showUsage: next.showUsage,
					hideUnavailableModels: next.hideUnavailableModels
				}));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: config route");

	// ── plan usage (progress bars on the card) ─────────────────────────────
	// The quota lives on Command Code's undocumented /alpha billing routes (the
	// same ones the CLI polls), not on the Provider API. The key never reaches
	// the browser: the host proxies each read and caches it briefly so a card
	// left open cannot hammer the upstream.
	/** @type {Map<string, { at: number, value: any }>} */
	const usageCache = new Map();
	/** @type {Map<string, Promise<any>>} */
	const usageInflight = new Map();
	const USAGE_CACHE_MS = 60000;

	// ── Command Code Studio browser sign-in (`cmd login` loopback callback) ─
	/** @type {{ close: () => void } | null} */
	let loginServer = null;
	let login = {
		state: /** @type {"idle"|"pending"|"approved"|"denied"|"error"} */ ("idle"),
		url: "",
		expiresAt: 0,
		error: /** @type {string|null} */ (null),
		userName: "",
		keyName: ""
	};
	const stopLoginServer = () => {
		if (loginServer !== null) {
			try { loginServer.close(); } catch { /* ignore */ }
			loginServer = null;
		}
	};
	ctx.effect(() => () => stopLoginServer(), "dsh-commandcode-plus: login server cleanup");

	const loginSummary = async (config = resolved()) => {
		const keyConfigured = (await resolveCredential(ctx, config.apiKeyEnv)) !== undefined;
		return {
			state: login.state,
			url: login.state === "pending" ? login.url : "",
			expiresAt: login.state === "pending" ? login.expiresAt : 0,
			error: login.error,
			signedIn: keyConfigured,
			keyConfigured,
			userName: keyConfigured ? login.userName : "",
			keyName: keyConfigured ? login.keyName : ""
		};
	};

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/login/start",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				stopLoginServer();
				const state = generateAuthState();
				const config = resolved();
				const started = await createCommandAuthServer({
					state,
					timeoutMs: AUTH_TIMEOUT_MS,
					onComplete: async (creds) => {
						loginServer = null;
						const credentials = ctx.get("credentials");
						if (credentials === undefined) {
							login = { ...login, state: "error", url: "", expiresAt: 0, error: "credentials service is not mounted" };
							return;
						}
						await credentials.set(credentialRef(resolved().apiKeyEnv), creds.apiKey);
						usageCache.clear();
						planState.key = null;
						planState.at = 0;
						login = {
							state: "approved",
							url: "",
							expiresAt: 0,
							error: null,
							userName: creds.userName || "",
							keyName: creds.keyName || ""
						};
					},
					onError: (message, denied = false) => {
						loginServer = null;
						login = {
							...login,
							state: denied ? "denied" : "error",
							url: "",
							expiresAt: 0,
							error: message
						};
					}
				});
				loginServer = started;
				login = {
					...login,
					state: "pending",
					url: started.authUrl,
					expiresAt: Date.now() + AUTH_TIMEOUT_MS,
					error: null
				};
				res.end(JSON.stringify({ ok: true, ...(await loginSummary(config)) }));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: login start route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/login/status",
		handler: async (_req, res) => {
			jsonResponse(res);
			try {
				res.end(JSON.stringify({ ok: true, ...(await loginSummary()) }));
			} catch (error) {
				res.statusCode = 500;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: login status route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/login/cancel",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				stopLoginServer();
				login = { ...login, state: "idle", url: "", expiresAt: 0, error: null };
				res.end(JSON.stringify({ ok: true, ...(await loginSummary()) }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: login cancel route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/logout",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				stopLoginServer();
				const config = resolved();
				const credentials = ctx.get("credentials");
				if (credentials !== undefined) {
					const ref = credentialRef(config.apiKeyEnv);
					if (typeof credentials.unset === "function") await credentials.unset(ref);
					else await credentials.set(ref, "");
				}
				usageCache.clear();
				planState.key = null;
				planState.at = 0;
				login = { state: "idle", url: "", expiresAt: 0, error: null, userName: "", keyName: "" };
				res.end(JSON.stringify({ ok: true, ...(await loginSummary(config)) }));
			} catch (error) {
				res.statusCode = 500;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: logout route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/usage",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				if (config.showUsage !== true) {
					res.end(JSON.stringify({ ok: true, disabled: true }));
					return;
				}
				const key = await requireCredential(ctx, config.apiKeyEnv);
				// Cache by base URL + a digest of the key: the map is in-process
				// only, so the raw credential is never held as a map key.
				const cacheKey = `${config.baseURL}\u0000${createHash("sha256").update(key).digest("hex").slice(0, 16)}`;
				const now = Date.now();
				// The widget's refresh button appends `?force=1`: an explicit user
				// action must reach the upstream, not replay the 60-second cache
				// that exists to keep polling cheap.
				const force = typeof req.url === "string" && /[?&]force=1(?:&|$)/.test(req.url);
				const hit = usageCache.get(cacheKey);
				if (!force && req.method !== "POST" && hit !== undefined && now - hit.at < USAGE_CACHE_MS) {
					res.end(JSON.stringify({ ...hit.value, cached: true, fetchedAt: new Date(hit.at).toISOString() }));
					return;
				}
				let pending = usageInflight.get(cacheKey);
				if (pending === undefined) {
					pending = fetchUsage({ baseURL: config.baseURL, apiKey: key, timeoutMs: config.timeoutMs })
						.then((value) => {
							if (value.ok === true) usageCache.set(cacheKey, { at: Date.now(), value });
							return value;
						})
						.finally(() => {
							if (usageInflight.get(cacheKey) === pending) usageInflight.delete(cacheKey);
						});
					usageInflight.set(cacheKey, pending);
				}
				const value = await pending;
				if (value.ok !== true) res.statusCode = 502;
				res.end(JSON.stringify({ ...value, cached: false, fetchedAt: new Date().toISOString() }));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: usage route");

	// Test a connection AND its credential, on the values the card sends.
	//
	// Reachability alone is cheap but meaningless for auth (`/v1/models` never
	// authenticates), so this probes each wire protocol the configuration
	// actually uses — the two paths carry different auth headers, so a key can
	// work on one and not the other. `modelSource` decides the list, falling
	// back to one catalog entry when nothing is configured yet. The card passes
	// its unsaved fields, so Test answers "do these values work?" regardless of
	// whether they have been saved.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/test",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				// The card's Test button must validate what the user has TYPED,
				// not what was last saved. Before this it ignored the body and
				// probed the stored connection, so pasting a new URL or key and
				// pressing Test reported the health of the OLD settings — the
				// result looked unrelated to the fields, which left the user
				// guessing whether to save first.
				const body = await readJsonBody(req).catch(() => ({}));
				const draftBase = typeof body.baseURL === "string" ? body.baseURL.trim() : "";
				const baseURL = draftBase.length > 0 ? draftBase : config.baseURL;
				// An empty key field means "keep the stored credential", the same
				// rule — including the trim — that Save applies; a typed one is
				// used as-is and is never persisted by this route.
				const draftKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
				// The version field is part of the alpha transport's identity, so a
				// typed value must be the one tested (and reported as unsaved).
				const draftVersion = typeof body.alphaVersion === "string" && /^\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?$/.test(body.alphaVersion.trim())
					? body.alphaVersion.trim()
					: "";
				const key = draftKey.length > 0
					? assertUsableApiKey(draftKey, NS, config.apiKeyEnv)
					: await requireCredential(ctx, config.apiKeyEnv);
				const catalog = liveCatalog;
				// one representative model per protocol in use
				const served = servedEntries(config.models, config.modelSource, liveIds);
				const pool = served.length > 0 ? served : catalogIds(liveIds).map((id) => ({ id }));
				/** @type {Map<string, string>} */
				const representatives = new Map();
				for (const entry of pool) {
					const api = resolveEntry(entry.id, entry, catalog).api;
					if (!representatives.has(api)) representatives.set(api, entry.id);
				}
				const started = Date.now();
				const checks = [];
				// A draft channel wins, so switching provider/alpha and pressing
				// Test validates the selected transport before saving it.
				const draftChannel = typeof body.channel === "string" && CHANNELS.includes(/** @type {any} */ (body.channel))
					? body.channel
					: config.channel;
				if (draftChannel === "alpha") {
					const representative = pool.length > 0 ? pool[0].id : undefined;
					if (representative === undefined) {
						checks.push({
							ok: false, status: 0, api: "alpha", model: "-",
							verdict: "rejected",
							detail: "no model is listed yet; wait for the model list to load, then test again",
							availability: "unknown"
						});
					} else {
						// the alpha route generates for real; a short answer is the
						// only honest credential test it offers
						checks.push(await probeAlpha({
							baseURL,
							apiKey: key,
							version: draftVersion.length > 0 ? draftVersion : config.alphaVersion,
							model: representative,
							timeoutMs: Math.max(config.timeoutMs, 30000)
						}));
					}
				} else {
					for (const [api, model] of representatives) {
						checks.push(await probeCredential({
							baseURL,
							apiKey: key,
							api: /** @type {any} */ (api),
							model,
							timeoutMs: config.timeoutMs
						}));
					}
				}
				if (checks.length === 0) {
					// no representative model is a configuration problem, not a
					// credential one: say so instead of reporting a pass
					checks.push({
						ok: false, status: 0, api: "unknown", model: "-",
						verdict: "rejected",
						detail: "no model is enabled or listed; enable a model on this card first",
						availability: "unknown"
					});
				}
				const elapsed = Date.now() - started;
				const failed = checks.filter((check) => !check.ok);
				res.statusCode = failed.length > 0 ? 502 : 200;
				res.end(JSON.stringify({
					ok: failed.length === 0,
					// the URL actually probed, so a draft test reports its own
					// target rather than the saved one
					baseURL,
					apiKeyEnv: config.apiKeyEnv,
					ms: elapsed,
					checks,
					// kept for the card's "how many models does it serve" line
					models: pool.length,
					...(failed.length > 0 ? { error: failed.map((check) => `${check.api}:${check.detail}`).join("; ") } : {})
				}));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: connection test route");

	// Full-mirror sync of the live list into the plugin's own model list.
	async function refreshAll() {
		const config = resolved();
		// the listing endpoint does not authenticate: browse before configuring
		const rows = await fetchLiveModels(config.baseURL, { timeoutMs: config.timeoutMs, retries: config.retries });
		const fetchedIds = rows.map((row) => row?.id).filter((id) => typeof id === "string" && id.length > 0);
		// metadata first, so the written entries carry correct capabilities
		if (devCatalog.size === 0) await refreshDevCatalog();
		const metadata = await refreshLiveCatalog();
		const models = buildModelEntries(fetchedIds, config.models, metadata.catalog);
		// a mirror writes an explicit list, so the source becomes `selected`
		await updateOwnConfig({ models, modelSource: "selected" });
		const oldIds = new Set(config.models.map((model) => model.id));
		return {
			total: fetchedIds.length,
			added: fetchedIds.filter((id) => !oldIds.has(id)),
			removed: [...oldIds].filter((id) => !fetchedIds.includes(id)),
			at: new Date().toISOString(),
			via: `${wireBase(config.baseURL)}/models`
		};
	}

	/** Shared in-flight guard so the widget and the command never double-fetch. */
	/** @type {Promise<unknown>|null} */
	let inflight = null;
	function refreshOnce() {
		if (inflight === null) {
			inflight = refreshAll().finally(() => {
				inflight = null;
			});
		}
		return inflight;
	}

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/models-refresh",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const result = await refreshOnce();
				res.end(JSON.stringify({ ok: true, ...result }));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: models refresh route");

	// There is no separate candidate route: `/models-info` returns the live list
	// as editable candidates, because it already had to ask the gateway for that
	// list to report staleness. Two routes meant the card fetched the same
	// endpoint twice — once on open, once when the user asked to see the models.

	// Per-model availability check: probe EVERY served model, not one per wire.
	//
	// `/v1/models` is an advertising surface, not ground truth. It still listed
	// union-alpha long after the provider retired it, so `stale` — which
	// compares against that same list — reported nothing while every real call
	// to the model failed. The only authority is a request, and the empty-body
	// probe buys one for free: a live model answers with a validation complaint
	// ("messages must not be empty"), a retired one with "Model is
	// unavailable.", and a policy or region block with 403.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/models-check",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				const key = await requireCredential(ctx, config.apiKeyEnv);
				const served = servedEntries(config.models, config.modelSource, liveIds);
				const started = Date.now();
				// one bad entry must not sink the whole check, so a model whose
				// protocol cannot even be resolved is reported, not thrown
				const checks = await mapLimit(served, config.channel === "alpha" ? 2 : 4, async (entry) => {
					try {
						if (config.channel === "alpha") {
							// the alpha route has no validation-only probe: one short
							// answer per model is the only honest check, so concurrency
							// stays low to keep the quota burn predictable
							return await probeAlpha({
								baseURL: config.baseURL,
								apiKey: key,
								version: config.alphaVersion,
								model: entry.id,
								timeoutMs: Math.max(config.timeoutMs, 30000)
							});
						}
						const api = resolveEntry(entry.id, entry, liveCatalog).api;
						// without a protocol there is no endpoint to probe; saying
						// "unknown" is right, and probing the wrong wire would
						// report a failure that is really a missing field
						if (typeof api !== "string" || api.length === 0) {
							return {
								ok: false, status: 0, api: "unknown", model: entry.id,
								detail: "no wire protocol recorded for this model", availability: "unknown"
							};
						}
						return await probeCredential({ baseURL: config.baseURL, apiKey: key, api, model: entry.id, timeoutMs: config.timeoutMs });
					} catch (error) {
						return {
							ok: false,
							status: 0,
							api: entry.api ?? "unknown",
							model: entry.id,
							detail: error instanceof Error ? error.message : String(error),
							availability: "unknown"
						};
					}
				});
				res.end(JSON.stringify({
					ok: true,
					ms: Date.now() - started,
					checked: checks.length,
					// what the caller acts on: advertised by the gateway, refused
					// by the provider
					unavailable: checks.filter((check) => check.availability === "unavailable").map((check) => check.model),
					blocked: checks.filter((check) => check.availability === "blocked").map((check) => check.model),
					unknown: checks.filter((check) => check.availability === "unknown").map((check) => check.model),
					checks
				}));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: model availability route");

	// Apply exactly the user's selection: write only the picked ids. An empty
	// pick is a legal state — it disables every model.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-commandcode-plus/models-apply",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				if (body.ids !== undefined && !Array.isArray(body.ids)) throw new Error("ids must be an array");
				const picked = Array.isArray(body.ids)
					? body.ids.filter((id) => typeof id === "string" && id.length > 0)
					: [];
				const config = resolved();
				const models = buildModelEntries(picked, config.models, liveCatalog);
				// `selected` (not the default `catalog`): committing an empty pick
				// means "enable nothing", which must not read as "serve everything"
				await updateOwnConfig({ models, modelSource: "selected" });
				res.end(JSON.stringify({ ok: true, provider: config.providerRoute, total: models.length, models: models.map((model) => model.id) }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-commandcode-plus: models apply route");

	// ── chat commands ─────────────────────────────────────────────────────
	ctx.commands.register({
		name: "commandcode-plus-refresh",
		description: "fetch the live Command Code model list into this adapter's own route (model picker updates immediately)",
		handler: async () => {
			try {
				const zh = uiLocale(ctx) === "zh";
				const result = await refreshOnce();
				const added = result.added.length;
				const removed = result.removed.length;
				const text = zh
					? `Command Code 模型已同步：共 ${result.total} 个，新增 ${added} 个${removed > 0 ? `，移除 ${removed} 个` : ""}。模型选择器现在即可使用全部模型。`
					: `Command Code models synced: ${result.total} total, ${added} added${removed > 0 ? `, ${removed} removed` : ""}. The model picker now offers all of them.`;
				return { kind: "success", text };
			} catch (error) {
				return { kind: "error", text: error instanceof Error ? error.message : String(error) };
			}
		}
	});

	ctx.commands.register({
		name: "commandcode-plus-usage",
		description: "show your Command Code plan usage and quota windows",
		handler: async () => {
			try {
				const zh = uiLocale(ctx) === "zh";
				const config = resolved();
				const key = await requireCredential(ctx, config.apiKeyEnv);
				const report = await fetchUsage({ baseURL: config.baseURL, apiKey: key, timeoutMs: config.timeoutMs });
				if (report.ok !== true) {
					return { kind: "error", text: report.error ?? (zh ? "未获取到用量信息" : "no usage data available") };
				}
				const lines = [];
				if (report.plan?.name) {
					lines.push(zh ? `套餐：${report.plan.name}` : `Plan: ${report.plan.name}`);
				}
				if (report.credits?.hasCredits) {
					const pct = Math.round(report.credits.usagePercent ?? 0);
					lines.push(zh ? `额度：已用 ${pct}%` : `Credits: ${pct}% used`);
				}
				for (const w of report.windows ?? []) {
					const label = w.id === "fiveHour"
						? (zh ? "5 小时窗口" : "5h window")
						: w.id === "weekly"
							? (zh ? "每周窗口" : "Weekly window")
							: w.id;
					lines.push(`${label}: ${Math.round(w.percent ?? 0)}%`);
				}
				return { kind: "success", text: lines.length > 0 ? lines.join("\n") : (zh ? "已读取账号，当前无窗口限制" : "Account connected; no window usage reported") };
			} catch (error) {
				return { kind: "error", text: error instanceof Error ? error.message : String(error) };
			}
		}
	});

	// ── self-host the browser bundle ───────────────────────────────────────
	mountClientBundle(ctx, {
		id: "dsh-commandcode-plus",
		routePath: "/dsh-commandcode-plus/client.js",
		bundleUrl: new URL("./client.js", import.meta.url)
	});
}
