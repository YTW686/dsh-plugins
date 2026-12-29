// @ts-check
/**
 * dsh-opendesign-plus — host half.
 *
 * A STANDALONE OpenDesign adapter: this plugin owns the model-picker route
 * outright (`ctx.llm.registerAdapter`) instead of writing into `llm-pi-ai`'s
 * configuration. Its settings namespace IS the provider profile — endpoint,
 * credential, model list, per-model wire protocol, context, modalities,
 * thinking levels and the usage channels all resolve here; nothing in
 * `llm-pi-ai`'s section is read or written.
 *
 * What this buys over a pi-ai route:
 * - the model list is the gateway's own live `/v1/models` (authenticated), so
 *   context windows, output caps, modalities and reasoning flags are current
 *   instead of a snapshot shipped inside a DSH package;
 * - three wire protocols (Chat Completions / Responses / Anthropic Messages)
 *   are selectable per model on one base URL;
 * - the plugin card and sidebar widget report the subscription's 5-hour / 7-day
 *   quota and reset cards using the signed-in account's control key — the
 *   gateway itself publishes no usage route.
 *
 * Surfaces:
 * - `GET  /dsh-opendesign-plus/config`       — redacted configuration.
 * - `POST /dsh-opendesign-plus/config`       — save fields (key via credentials).
 * - `GET  /dsh-opendesign-plus/models-info`  — served set + live candidates.
 * - `POST /dsh-opendesign-plus/models-apply` — write exactly the picked ids.
 * - `POST /dsh-opendesign-plus/models-refresh` — full-mirror of the live list.
 * - `POST /dsh-opendesign-plus/test`         — credential/connectivity probe.
 * - `GET  /dsh-opendesign-plus/usage`        — account quota snapshot.
 * - `GET  /dsh-opendesign-plus/reset-cards`   — available reset cards (count, nearest expiry).
 * - `POST /dsh-opendesign-plus/reset-cards/use` — spend the earliest-expiring card safely.
 * - `POST /dsh-opendesign-plus/login/start`   — begin OpenDesign account device sign-in.
 * - `GET  /dsh-opendesign-plus/login/status`  — sign-in state (code, URL, account).
 * - `POST /dsh-opendesign-plus/login/cancel`  — abandon a pending sign-in.
 * - `POST /dsh-opendesign-plus/logout`        — clear signed-in credentials.
 * - Chat commands: `/opendesign-plus-refresh`, `/opendesign-plus-usage`.
 * - Browser card in Settings → Plugins (self-hosted bundle, boot-graph row).
 *
 * Coexistence: while another adapter still owns the same route key, adapter
 * registration is refused (`DUPLICATE_ADAPTER`); the plugin logs the remedy and
 * retries, so flipping over is a config edit.
 */

import { credentialRef } from "@yumusb/dsh-plugin-kit/compat";
import {
	assertMutationRequest,
	createConflictReporter,
	createAdapterRegistrar,
	createSettingsBinding,
	findConflictingRoutes,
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
import { Config } from "./config-schema.js";
import { REGION_IDS, controlKeyRef, defaultBaseURL, normalizeRegion, runtimeKeyRef } from "./regions.js";
import {
	catalogEntryFields,
	fetchLiveModels,
	fetchPlans,
	mergeCatalog,
	resolveEntry,
	servedEntries
} from "./catalog.js";
import { OpenDesignAdapter } from "./adapter.js";
import { fetchCurrentWorkspace, pollDeviceAuthorization, startDeviceAuthorization } from "./auth.js";
import { readAccountQuota, windowLabel } from "./usage.js";
import {
	FINAL_STATUSES,
	clearPendingReset,
	fetchResetCards,
	newOperationId,
	operationOutcome,
	postResetCard,
	readPendingReset,
	readResetOperation,
	savePendingReset
} from "./reset-cards.js";

export { Config, WIRE_PROTOCOLS } from "./config-schema.js";

export const name = "dsh-opendesign-plus";

/**
 * Required services. `settings` is declared because the web routes and the
 * card read and write this plugin's namespace through `ctx.settings`; cordis
 * refuses that access unless the service is injected. `credentials`,
 * `attachments`, `configEditor` and `fs` stay optional and are reached through
 * `ctx.get`.
 */
export const inject = ["llm", "settings", "webServer", "commands"];

/** Settings namespace owned by this plugin. */
export const namespace = "dsh-opendesign-plus";

const NS = namespace;
const SERVICE_LABEL = "OpenDesign";
// OpenDesign is not in models.dev, so sibling llm-pi-ai routes may use either
// spelling for the same provider family.
const CONFLICT_PREFIXES = Object.freeze(["opendesign", "open-design"]);

/** How long a fetched live catalog is served before a card open refetches it. */
const CATALOG_TTL_MS = 5 * 60 * 1000;

/**
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @param {string} refName
 * @returns {Promise<string>}
 */
function requireCredential(ctx, refName) {
	return kitRequireCredential(ctx, refName, NS);
}

/** @param {string} api @param {string} apiKey */
function authHeadersFor(api, apiKey) {
	return api === "anthropic-messages"
		? { authorization: `Bearer ${apiKey}`, "anthropic-version": "2023-06-01" }
		: { authorization: `Bearer ${apiKey}` };
}

function probeCredential({ baseURL, apiKey, api, model, timeoutMs }) {
	return probeWireCredential({
		baseURL,
		api,
		model,
		timeoutMs,
		headers: authHeadersFor(api, apiKey)
	});
}

/**
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @param {Record<string, unknown>} rawConfig - loader entry config.
 */
export function apply(ctx, rawConfig = {}) {
	const { resolved, attach, updateOwnConfig } = createSettingsBinding(ctx, { ns: NS, Config, rawConfig });
	const regionOf = (config) => normalizeRegion(config.region);
	const controlRefOf = (config) => controlKeyRef(regionOf(config));
	const runtimeRefOf = (config) => runtimeKeyRef(regionOf(config), config.apiKeyEnv);
	const modelsOf = (config) => {
		const value = regionOf(config) === "cn" ? config.cnModels : config.models;
		return Array.isArray(value) ? value : [];
	};
	const modelSourceOf = (config) => {
		const value = regionOf(config) === "cn" ? config.cnModelSource : config.modelSource;
		return typeof value === "string" ? value : "catalog";
	};
	const accountEmailOf = (config) => regionOf(config) === "cn" ? config.cnAccountEmail : config.accountEmail;
	const workspaceIdOf = (config) => regionOf(config) === "cn" ? config.cnWorkspaceId : config.workspaceId;
	const accountPatch = (region, email, workspaceId) => region === "cn"
		? { cnAccountEmail: email, cnWorkspaceId: workspaceId }
		: { accountEmail: email, workspaceId };
	const effectiveConfigOf = (config) => ({
		...config,
		models: modelsOf(config),
		modelSource: modelSourceOf(config),
		apiKeyEnv: runtimeRefOf(config),
		accountEmail: accountEmailOf(config),
		workspaceId: workspaceIdOf(config)
	});

	// ── live metadata (authenticated gateway list + public pricing catalog) ──
	/** @type {Map<string, Record<string, any>>} */
	let plans = new Map();
	/** @type {string|null} */
	let plansError = null;
	let plansAt = 0;
	/** @type {"global"|"cn"} */
	let plansRegion = "global";
	/** @type {Map<string, Record<string, any>>} */
	let catalog = new Map();
	/** @type {string[]} */
	let liveIds = [];
	/** @type {string[]} */
	let mediaIds = [];
	/** @type {string|null} */
	let liveError = null;
	let liveAt = 0;
	/** @type {string|null} */
	let catalogBase = null;
	/** @type {"global"|"cn"} */
	let catalogRegion = "global";
	/** @type {Promise<void>|null} */
	let catalogInflight = null;
	/** @type {string|null} */
	let catalogInflightKey = null;
	let catalogEpoch = 0;

	const refreshCatalog = ({ force = false } = {}) => {
		const config = resolved();
		const region = regionOf(config);
		const key = `${region}|${config.baseURL}`;
		if (catalogInflight !== null && catalogInflightKey === key) return catalogInflight;
		const fresh = liveIds.length > 0 && catalogBase === config.baseURL && catalogRegion === region && Date.now() - liveAt < CATALOG_TTL_MS;
		if (!force && fresh) return Promise.resolve();
		const epoch = ++catalogEpoch;
		const task = (async () => {
			try {
				const key = await resolveCredential(ctx, runtimeRefOf(config));
				if (epoch !== catalogEpoch) return;
				if (key === undefined) {
					liveError = `no credential ${runtimeRefOf(config)} is stored yet — sign in with an OpenDesign account on this card`;
					liveIds = [];
					mediaIds = [];
					catalogBase = config.baseURL;
					catalogRegion = region;
					return;
				}
				const wantPlans = plansRegion !== region || plans.size === 0 || Date.now() - plansAt > 86400000;
				const [rowsResult, planResult] = await Promise.all([
					fetchLiveModels(config.baseURL, key, { timeoutMs: config.timeoutMs, retries: config.retries })
						.then((rows) => ({ rows, error: null }))
						.catch((error) => ({ rows: null, error: error instanceof Error ? error.message : String(error) })),
					wantPlans
						? fetchPlans({ region, timeoutMs: Math.max(config.timeoutMs, 20000) })
						: Promise.resolve({ models: plans, plans: [], error: plansError })
				]);
				if (epoch !== catalogEpoch) return;
				if (rowsResult.rows === null) {
					liveError = rowsResult.error ?? "gateway /models failed";
					return;
				}
				if (wantPlans) {
					plans = planResult.models;
					plansError = planResult.error;
					plansAt = Date.now();
					plansRegion = region;
				}
				const merged = mergeCatalog(rowsResult.rows, plans);
				catalog = merged.catalog;
				liveIds = merged.liveIds;
				mediaIds = merged.mediaIds;
				catalogBase = config.baseURL;
				catalogRegion = region;
				liveAt = Date.now();
				liveError = null;
			} catch (error) {
				// A credential service that throws, or any unexpected failure of the
				// metadata path, must leave the route serving the stored entries
				// instead of rejecting an unawaited promise.
				if (epoch === catalogEpoch) {
					liveError = error instanceof Error ? error.message : String(error);
					ctx.logger.warn(`dsh-opendesign-plus: live catalog refresh failed (${liveError})`);
				}
			}
		})().finally(() => {
			if (catalogInflight === task) {
				catalogInflight = null;
				catalogInflightKey = null;
			}
		});
		catalogInflight = task;
		catalogInflightKey = key;
		return task;
	};
	void refreshCatalog();

	// ── the adapter ────────────────────────────────────────────────────────
	const adapter = new OpenDesignAdapter({
		options: () => effectiveConfigOf(resolved()),
		// The key ref can be renamed in settings; resolve by the passed name.
		resolveApiKey: (ref) => requireCredential(ctx, typeof ref === "string" && ref.length > 0 ? ref : runtimeRefOf(resolved())),
		resolveAttachments: () => ctx.get("attachments"),
		metadata: () => catalog,
		liveIds: () => liveIds,
		// lets the adapter await the catalog when a stored entry lacks a protocol
		loadMetadata: () => refreshCatalog(),
		// read per call, so a language change reaches the picker without a restart
		locale: () => uiLocale(ctx)
	});

	const reportConflicts = createConflictReporter(ctx, {
		ns: NS,
		servicePrefixes: CONFLICT_PREFIXES,
		serviceLabel: SERVICE_LABEL
	});
	const { onConfigChange } = createAdapterRegistrar(ctx, {
		ns: NS,
		resolved,
		adapter,
		onAfterChange() {
			reportConflicts();
			const config = resolved();
			if (config.baseURL !== catalogBase || regionOf(config) !== catalogRegion) {
				void refreshCatalog({ force: true });
			}
		}
	});
	attach(onConfigChange);
	reportConflicts();

	// ── web routes ─────────────────────────────────────────────────────────

	/**
	 * The card's display fields for one model, from the catalog where possible.
	 * @param {string} id
	 * @param {Record<string, unknown>|undefined} stored - the configured entry.
	 * @param {"zh"|"en"} [locale]
	 * @returns {Record<string, unknown>}
	 */
	const modelRow = (id, stored, locale) => {
		const fields = catalogEntryFields(id, catalog, stored?.api ?? resolved().defaultApi);
		const resolvedEntry = resolveEntry(id, stored, catalog, locale);
		return {
			...fields,
			...(resolvedEntry.api !== undefined ? { api: resolvedEntry.api } : {}),
			...(resolvedEntry.kind !== undefined ? { kind: resolvedEntry.kind } : {}),
			...(resolvedEntry.creditMultiplier !== undefined ? { creditMultiplier: resolvedEntry.creditMultiplier } : {}),
			...(resolvedEntry.tierAvailability !== undefined ? { tierAvailability: resolvedEntry.tierAvailability } : {}),
			...(stored !== undefined ? { configured: true } : { configured: false })
		};
	};

	/**
	 * Compose model entries for a picked or refreshed id list. New entries get
	 * fresh catalog facts and the route default protocol; existing entries keep
	 * their stored overrides (per-model wire, capacities, custom fields) so a
	 * selection change or sync never silently rewrites a mixed-protocol setup.
	 */
	const buildModelEntries = (ids, existing) => {
		const previous = new Map(existing.map((entry) => [entry.id, entry]));
		return ids.map((id) => {
			const stored = previous.get(id);
			const fresh = catalogEntryFields(id, catalog, stored?.api ?? resolved().defaultApi);
			return stored === undefined ? fresh : { ...fresh, ...stored, id };
		});
	};

	// Everything the card needs in one payload: the served set and the gateway's
	// full live list as editable candidates, plus staleness and the errors.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/models-info",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				const models = modelsOf(config);
				const url = new URL(String(req.url ?? "/"), "http://127.0.0.1");
				await refreshCatalog({ force: url.searchParams.get("force") === "1" });
				const locale = uiLocale(ctx);
				const served = servedEntries(models, modelSourceOf(config), liveIds);
				const configuredById = new Map(models.map((entry) => [entry.id, /** @type {Record<string, unknown>} */ (entry)]));
				res.end(JSON.stringify({
					ok: true,
					providerRoute: config.providerRoute,
					region: regionOf(config),
					baseURL: config.baseURL,
					defaultApi: config.defaultApi,
					modelSource: modelSourceOf(config),
					apiKeyEnv: runtimeRefOf(config),
					keyConfigured: (await resolveCredential(ctx, runtimeRefOf(config))) !== undefined,
					served: served.map((entry) => modelRow(entry.id, entry, locale)),
					candidates: liveIds.map((id) => modelRow(id, configuredById.get(id), locale)),
					media: mediaIds.map((id) => {
						const entry = catalog.get(id) ?? {};
						return { id, name: entry.name ?? id, kind: entry.kind ?? "media" };
					}),
					configured: models.map((entry) => modelRow(entry.id, entry, locale)),
					stale: liveIds.length > 0 && Date.now() - liveAt > CATALOG_TTL_MS,
					catalogAt: liveAt === 0 ? null : liveAt,
					error: liveError,
					plansError,
					conflicts: findConflictingRoutes(ctx, { ns: NS, servicePrefixes: CONFLICT_PREFIXES })
				}));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: models info route");

	// Remove a duplicate OpenDesign route that another settings namespace owns.
	// Only the exact conflicting provider key is deleted; every sibling setting
	// in that namespace is preserved, and a route still backing the default
	// model is refused by the shared helper.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/remove-route",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				const settingsNs = typeof body.settingsNs === "string" ? body.settingsNs : "";
				const settingsPath = Array.isArray(body.settingsPath) ? body.settingsPath.filter((key) => typeof key === "string") : [];
				const config = resolved();
				const result = await removeConflictingRoute(ctx, {
					ns: NS,
					servicePrefixes: CONFLICT_PREFIXES,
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
	}), "dsh-opendesign-plus: remove conflicting route");

	// Credential/connectivity probe. The gateway's `/v1/models` is
	// AUTHENTICATED (`401 missing_api_key` without a key), so this is an honest
	// credential check that costs no tokens — unlike an inference probe.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/test",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				const body = await readJsonBody(req).catch(() => ({}));
				const draftBase = typeof body.baseURL === "string" ? body.baseURL.trim() : "";
				const baseURL = draftBase.length > 0 ? draftBase : config.baseURL;
				// the runtime key stored by the account sign-in; there is no manual key input
				const key = await requireCredential(ctx, runtimeRefOf(config));
				const started = Date.now();
				const rows = await fetchLiveModels(baseURL, key, { timeoutMs: Math.max(config.timeoutMs, 15000), retries: 0 });
				const region = regionOf(config);
				const activePlans = plansRegion === region ? plans : (await fetchPlans({ region, timeoutMs: Math.max(config.timeoutMs, 20000) })).models;
				const merged = mergeCatalog(rows, activePlans);
				res.end(JSON.stringify({
					ok: true,
					baseURL,
					region,
					apiKeyEnv: runtimeRefOf(config),
					models: merged.liveIds.length,
					media: merged.mediaIds.length,
					ms: Date.now() - started,
					via: `${wireBase(baseURL)}/models`
				}));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: connection test route");

	// Write exactly the picked ids. An empty pick is legal: it disables every
	// model, which the `selected` source makes expressible.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/models-apply",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				const models = modelsOf(config);
				const body = await readJsonBody(req);
				const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string" && id.length > 0) : null;
				if (ids === null) throw new Error("ids must be an array of model ids");
				const existingIds = new Set(models.map((entry) => entry.id));
				// Existing configured entries may be offline or delisted; they must
				// still be committable alongside live selections. Brand-new ids must
				// come from the gateway list.
				const unknown = ids.filter((id) => !liveIds.includes(id) && !existingIds.has(id));
				if (unknown.length > 0) throw new Error(`the gateway does not list: ${unknown.join(", ")} — press "refresh" first`);
				const entries = buildModelEntries(ids, models);
				const region = regionOf(config);
				await updateOwnConfig(region === "cn"
					? { cnModels: entries, cnModelSource: "selected" }
					: { models: entries, modelSource: "selected" });
				res.end(JSON.stringify({ ok: true, provider: config.providerRoute, region, total: entries.length, models: ids }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: models apply route");

	// Full-mirror sync of the live list into the plugin's own model list.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/models-refresh",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				await refreshCatalog({ force: true });
				if (liveError !== null) throw new Error(liveError);
				const existing = modelsOf(config);
				const previous = new Set(existing.map((model) => model.id));
				const models = buildModelEntries(liveIds, existing);
				const region = regionOf(config);
				await updateOwnConfig(region === "cn"
					? { cnModels: models, cnModelSource: "selected" }
					: { models, modelSource: "selected" });
				res.end(JSON.stringify({
					ok: true,
					region,
					total: liveIds.length,
					added: liveIds.filter((id) => !previous.has(id)),
					removed: [...previous].filter((id) => !liveIds.includes(id)),
					media: mediaIds.length,
					at: new Date().toISOString(),
					via: `${wireBase(config.baseURL)}/models`
				}));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: models refresh route");

	// Per-model availability check: probe every served model on its own wire.
	// The gateway listing says what should exist, but only an actual request
	// tells whether the provider still serves it. The empty-body validation
	// probe costs no tokens; retired models answer with an unavailable message,
	// and policy/region refusals are reported separately from retired models.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/models-check",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				const key = await requireCredential(ctx, runtimeRefOf(config));
				const served = servedEntries(modelsOf(config), modelSourceOf(config), liveIds);
				const started = Date.now();
				const checks = await mapLimit(served, 4, async (entry) => {
					try {
						const api = resolveEntry(entry.id, entry, catalog).api ?? entry.api ?? config.defaultApi;
						if (typeof api !== "string" || api.length === 0) {
							return {
								ok: false,
								status: 0,
								api: "unknown",
								model: entry.id,
								detail: "no wire protocol recorded for this model",
								availability: "unknown"
							};
						}
						return await probeCredential({
							baseURL: config.baseURL,
							apiKey: key,
							api,
							model: entry.id,
							timeoutMs: config.timeoutMs
						});
					} catch (error) {
						return {
							ok: false,
							status: 0,
							api: /** @type {any} */ (entry).api ?? "unknown",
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
	}), "dsh-opendesign-plus: model availability route");

	// ── configuration route ────────────────────────────────────────────────
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/config",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				const region = regionOf(config);
				if (req.method !== "POST") {
					res.end(JSON.stringify({
						ok: true,
						providerRoute: config.providerRoute,
						region,
						baseURL: config.baseURL,
						apiKeyEnv: runtimeRefOf(config),
						keyConfigured: (await resolveCredential(ctx, runtimeRefOf(config))) !== undefined,
						defaultApi: config.defaultApi,
						showUsage: config.showUsage,
						accountConfigured: (await resolveCredential(ctx, controlRefOf(config))) !== undefined,
						accountEmail: accountEmailOf(config),
						workspaceId: workspaceIdOf(config),
						modelSource: modelSourceOf(config),
						retries: config.retries,
						timeoutMs: config.timeoutMs,
						streamTimeoutMs: config.streamTimeoutMs,
						defaultContextWindow: config.defaultContextWindow,
						defaultMaxTokens: config.defaultMaxTokens,
						models: modelsOf(config)
					}));
					return;
				}
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				/** @type {Record<string, unknown>} */
				const patch = {};
				const oldRegion = region;
				let targetRegion = oldRegion;
				let regionChanged = false;
				if (typeof body.region === "string") {
					if (!REGION_IDS.includes(/** @type {any} */ (body.region))) throw new Error(`region must be one of ${REGION_IDS.join(", ")}`);
					targetRegion = normalizeRegion(body.region);
					if (targetRegion !== oldRegion) {
						regionChanged = true;
						patch.region = targetRegion;
						patch[oldRegion === "cn" ? "cnBaseURL" : "globalBaseURL"] = config.baseURL;
						const saved = targetRegion === "cn" ? config.cnBaseURL : config.globalBaseURL;
						patch.baseURL = typeof saved === "string" && saved.length > 0 ? saved : defaultBaseURL(targetRegion);
					}
				}
				if (typeof body.baseURL === "string") {
					const next = body.baseURL.trim();
					if (!/^https?:\/\/[^/]/.test(next)) throw new Error("baseURL must start with http:// or https://");
					patch.baseURL = next;
					patch[targetRegion === "cn" ? "cnBaseURL" : "globalBaseURL"] = next;
				}
				if (typeof body.defaultApi === "string") patch.defaultApi = body.defaultApi;
				if (typeof body.showUsage === "boolean") patch.showUsage = body.showUsage;
				if (typeof body.workspaceId === "string") {
					patch[targetRegion === "cn" ? "cnWorkspaceId" : "workspaceId"] = body.workspaceId.trim();
				}
				const next = Object.keys(patch).length > 0 ? await updateOwnConfig(patch) : config;
				if (typeof body.workspaceId === "string" || regionChanged) invalidateQuotaCache();
				if (regionChanged) {
					resetLoginState();
					liveIds = [];
					mediaIds = [];
					liveAt = 0;
					liveError = null;
					catalogBase = null;
					void refreshCatalog({ force: true });
				}
				res.end(JSON.stringify({
					ok: true,
					region: regionOf(next),
					baseURL: next.baseURL,
					apiKeyEnv: runtimeRefOf(next),
					keyConfigured: (await resolveCredential(ctx, runtimeRefOf(next))) !== undefined,
					defaultApi: next.defaultApi,
					showUsage: next.showUsage,
					accountConfigured: (await resolveCredential(ctx, controlRefOf(next))) !== undefined,
					accountEmail: accountEmailOf(next),
					workspaceId: workspaceIdOf(next),
					modelSource: modelSourceOf(next)
				}));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: config route");

	// ── usage route ────────────────────────────────────────────────────────
	// Subscription rolling credit windows read from the control plane with the
	// control key the account sign-in stored. The account sign-in is the only
	// credential mechanism: no console cookie, no vela CLI.
	/** @type {Map<string, { at: number, value: any }>} */
	const quotaCache = new Map();
	/** @type {Map<string, Promise<any>>} */
	const quotaInflight = new Map();
	let quotaEpoch = 0;
	const invalidateQuotaCache = () => {
		quotaEpoch += 1;
		quotaCache.clear();
		quotaInflight.clear();
	};
	const QUOTA_CACHE_MS = 60000;
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/usage",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				const region = regionOf(config);
				// `showUsage: false` is a hard off, matching the other plus
				// plugins: answer without touching the control plane.
				if (config.showUsage !== true) {
					res.end(JSON.stringify({ ok: true, source: "account", region, disabled: true, showUsage: false, quota: null }));
					return;
				}
				const url = new URL(String(req.url ?? "/"), "http://127.0.0.1");
				const force = url.searchParams.get("force") === "1";
				const locale = uiLocale(ctx);
				const workspaceId = workspaceIdOf(config);
				const cacheKey = `${region}:${workspaceId}`;
				const cached = quotaCache.get(cacheKey);
				if (!force && cached !== undefined && Date.now() - cached.at < QUOTA_CACHE_MS) {
					res.end(JSON.stringify({ ok: true, source: "account", region, showUsage: config.showUsage !== false, quota: cached.value }));
					return;
				}
				let pending = quotaInflight.get(cacheKey);
				if (pending === undefined) {
					const epoch = quotaEpoch;
					pending = (async () => {
						const controlKey = await resolveCredential(ctx, controlRefOf(config));
						const quota = controlKey === undefined
							? { ok: false, source: "account", windows: [], error: "not signed in to an OpenDesign account — use the OpenDesign account sign-in on this card" }
							: await readAccountQuota({ controlKey, workspaceId, locale, region });
						// a successful read is cached; a failure is not, so the next open retries
						if (quota.ok === true && epoch === quotaEpoch) quotaCache.set(cacheKey, { at: Date.now(), value: quota });
						return quota;
					})();
					quotaInflight.set(cacheKey, pending);
					const cleanup = () => {
						if (quotaInflight.get(cacheKey) === pending) quotaInflight.delete(cacheKey);
					};
					pending.then(cleanup, cleanup);
				}
				const quota = await pending;
				res.end(JSON.stringify({ ok: true, source: "account", region, showUsage: config.showUsage !== false, quota }));
			} catch (error) {
				res.statusCode = 500;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: usage route");

	// ── reset cards ───────────────────────────────────────────────────────
	// List the account's spendable reset cards and spend the one expiring
	// first. A spend is irreversible, so it is guarded: one pending operation
	// id is persisted before the request; a lost answer is settled by reading
	// that operation and re-asking the SAME id/card when (and only when) the
	// control plane says it never heard of it. A retry never picks a new card.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/reset-cards",
		handler: async (_req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				const region = regionOf(config);
				if (config.showUsage !== true) {
					res.end(JSON.stringify({ ok: true, disabled: true, cards: [], count: 0, firstExpiring: null }));
					return;
				}
				const controlKey = await resolveCredential(ctx, controlRefOf(config));
				const result = controlKey === undefined
					? { ok: false, cards: [], count: 0, firstExpiring: null, error: "not signed in to an OpenDesign account — use the OpenDesign account sign-in on this card" }
					: await fetchResetCards(controlKey, { region });
				res.end(JSON.stringify(result));
			} catch (error) {
				res.statusCode = 500;
				res.end(JSON.stringify({ ok: false, cards: [], count: 0, firstExpiring: null, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: reset-cards list route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/reset-cards/use",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				const region = regionOf(config);
				if (config.showUsage !== true) throw new Error("usage is disabled in settings; turn it on before using a reset card");
				const controlKey = await resolveCredential(ctx, controlRefOf(config));
				if (controlKey === undefined) throw new Error("not signed in to an OpenDesign account — use the OpenDesign account sign-in on this card");
				let workspaceId = workspaceIdOf(config);
				if (workspaceId.length === 0) workspaceId = (await fetchCurrentWorkspace({ controlKey, region })).id;
				const pending = await readPendingReset();
				/** @type {Awaited<ReturnType<typeof postResetCard>>|undefined} */
				let posted;
				/** @type {{ cardId: string, workspaceId: string, operationId: string, startedAt?: number, region: "global"|"cn" }} */
				let spend;
				if (pending !== null) {
					if (pending.region !== region) throw new Error("a pending reset belongs to another region; finish or clear it before switching regions");
					if (pending.workspaceId !== workspaceId) throw new Error("a pending reset belongs to another workspace; finish or clear it before switching workspaces");
					const op = await readResetOperation(controlKey, pending, { region });
					if (op.kind === "landed") {
						await clearPendingReset();
						invalidateQuotaCache();
						res.end(JSON.stringify({ ok: true, settled: true, used: true, cardId: pending.cardId, cleared: Array.isArray(op.body?.windows) ? op.body.windows.map((w) => /** @type {any} */ (w)?.name || windowLabel(/** @type {any} */ (w)?.durationSeconds)) : [] }));
						return;
					}
					if (op.kind === "failed") {
						await clearPendingReset();
						res.end(JSON.stringify({ ok: false, error: `the reset ${op.state ?? "failed"}: nothing was cleared, and that card is gone` }));
						return;
					}
					if (op.kind === "unknown") {
						res.end(JSON.stringify({ ok: false, unknown: true, error: "the previous reset's outcome is not confirmed — its card may already be spent. Click again to check that same operation (no new card is spent)." }));
						return;
					}
					// no-record: only now is it safe to re-ask the SAME operation, card and workspace
					spend = pending;
					if (resolved().showUsage !== true) throw new Error("usage was disabled before the reset was submitted");
					posted = await postResetCard(controlKey, pending, { region });
				} else {
					const cards = await fetchResetCards(controlKey, { region });
					if (cards.ok !== true) throw new Error(cards.error ?? "could not read the reset cards");
					if (cards.count === 0) {
						res.end(JSON.stringify({ ok: false, error: "there are no reset cards available" }));
						return;
					}
					const first = cards.firstExpiring;
					spend = { cardId: first.id, workspaceId, operationId: newOperationId(), startedAt: Date.now(), region };
					if (resolved().showUsage !== true) throw new Error("usage was disabled before the reset was submitted");
					await savePendingReset(spend);
					// Persisting the pending id is asynchronous; a switch flipped off
					// while that write was in flight must not submit the spend. The
					// pending record is still unsent, so clearing it is safe.
					if (resolved().showUsage !== true) {
						await clearPendingReset();
						throw new Error("usage was disabled before the reset was submitted");
					}
					posted = await postResetCard(controlKey, spend, { region });
				}
				if (posted.ok) {
					const outcome = operationOutcome(posted.body, spend);
					if (outcome === "landed") {
						await clearPendingReset();
						invalidateQuotaCache();
						const cleared = Array.isArray(posted.body?.windows) ? posted.body.windows.map((w) => /** @type {any} */ (w)?.name || windowLabel(/** @type {any} */ (w)?.durationSeconds)) : [];
						res.end(JSON.stringify({ ok: true, used: true, cardId: spend.cardId, cleared }));
						return;
					}
					if (outcome === "failed") {
						await clearPendingReset();
						res.end(JSON.stringify({ ok: false, error: `the reset ${posted.body?.state ?? "failed"}: nothing was cleared, and that card is gone` }));
						return;
					}
					// 2xx but not a confirmed outcome: keep the pending record for a later settle
					res.end(JSON.stringify({ ok: false, unknown: true, error: "the reset answer did not confirm the spend — click again to check the same operation, not a new card" }));
					return;
				}
				if (FINAL_STATUSES.includes(posted.status)) {
					await clearPendingReset();
					const why = posted.body?.error?.message ?? posted.body?.message ?? posted.error ?? `HTTP ${posted.status}`;
					res.end(JSON.stringify({ ok: false, error: `the reset was refused: ${String(why).slice(0, 160)}` }));
					return;
				}
				// transport failure or non-final HTTP status: keep pending, say the result is unknown
				res.end(JSON.stringify({ ok: false, unknown: true, error: "the reset was not confirmed — the card may already be spent. Clicking again checks that same operation, not a new card." }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: reset-cards use route");

	// ── account sign-in (device authorization) ────────────────────────────
	// Same flow as `vela login` and magpie's opencode-opendesign-auth plugin:
	// POST /api/v1/cli/device-authorizations, the user approves the activation
	// page, then the token endpoint hands back the account's control key
	// (`vela_ctrl_…`, reads the plan) and runtime key (model gateway). The host
	// owns the polling loop and stores both keys in DSH credentials; neither key
	// is ever returned to the browser. On approval the usage source switches to
	// `account`, which reads the plan with the control key and needs no cookie.
	/** @type {{ state: string, region: "global"|"cn", deviceId: string, deviceSecret: string, userCode: string, url: string, interval: number, expiresAt: number, error: string|null, account: { email: string, uid: string }|null, workspaceId: string|null } } */
	let login = { state: "idle", region: regionOf(resolved()), deviceId: "", deviceSecret: "", userCode: "", url: "", interval: 2, expiresAt: 0, error: null, account: null, workspaceId: null };
	/** @type {ReturnType<typeof setTimeout>|undefined} */
	let loginTimer;
	let loginGeneration = 0;
	const stopLoginTimer = () => {
		if (loginTimer !== undefined) {
			clearTimeout(loginTimer);
			loginTimer = undefined;
		}
	};
	const cancelLogin = () => {
		loginGeneration += 1;
		stopLoginTimer();
		if (login.state === "pending") login = { ...login, state: "idle", error: null };
	};
	function resetLoginState() {
		loginGeneration += 1;
		stopLoginTimer();
		login = {
			state: "idle", region: regionOf(resolved()), deviceId: "", deviceSecret: "", userCode: "", url: "",
			interval: 2, expiresAt: 0, error: null, account: null, workspaceId: null
		};
	}
	// clear any pending timer when the plugin is disposed
	ctx.effect(() => () => {
		loginGeneration += 1;
		stopLoginTimer();
	}, "dsh-opendesign-plus: sign-in timer cleanup");

	/** Everything the card may see about the sign-in: never a key or deviceSecret. */
	const loginSnapshot = () => ({
		state: login.state,
		region: login.region,
		...(login.state === "pending" || login.state === "expired" || login.state === "error" || login.state === "denied"
			? { userCode: login.userCode, url: login.url, expiresAt: login.expiresAt }
			: {}),
		error: login.error,
		account: login.account,
		workspaceId: login.workspaceId
	});

	/**
	 * One poll tick of a pending sign-in. Approved → persist credentials and
	 * switch the quota source; expired/denied/error → terminal; network hiccup
	 * or pending → schedule the next tick.
	 */
	async function pollLogin(generation) {
		if (generation !== loginGeneration || login.state !== "pending") return;
		const region = normalizeRegion(login.region);
		if (Date.now() > login.expiresAt) {
			login = { ...login, state: "expired", error: "the code ran out before it was approved — start again" };
			return;
		}
		/** @type {Awaited<ReturnType<typeof pollDeviceAuthorization>>|null} */
		let result = null;
		try {
			result = await pollDeviceAuthorization({ deviceId: login.deviceId, deviceSecret: login.deviceSecret }, { region });
		} catch {
			result = null; // a hiccup on the way to the approval is not the sign-in failing
		}
		if (generation !== loginGeneration) return;
		if (result !== null && result.state === "approved") {
			try {
				const credentials = ctx.get("credentials");
				if (credentials === undefined) throw new Error("the credentials service is not mounted, so the sign-in cannot be stored");
				const config = resolved();
				await credentials.set(credentialRef(controlKeyRef(region)), result.controlKey);
				// the runtime key is the inference credential; the sign-in is the only way it is written
				await credentials.set(credentialRef(runtimeKeyRef(region, config.apiKeyEnv)), result.runtimeKey);
				let workspaceId = "";
				try {
					workspaceId = (await fetchCurrentWorkspace({ controlKey: result.controlKey, region })).id;
				} catch {
					workspaceId = ""; // the account reader discovers it on the first usage read
				}
				await updateOwnConfig(accountPatch(region, result.email, workspaceId));
				login = {
					...login,
					state: "approved",
					region,
					error: null,
					account: { email: result.email, uid: result.uid },
					workspaceId: workspaceId.length > 0 ? workspaceId : null
				};
			} catch (error) {
				login = { ...login, state: "error", error: error instanceof Error ? error.message : String(error) };
			}
			return;
		}
		if (result !== null && (result.state === "expired" || result.state === "denied" || result.state === "error")) {
			login = { ...login, state: result.state, error: result.error };
			return;
		}
		loginTimer = setTimeout(() => {
			void pollLogin(generation);
		}, Math.max(1, login.interval) * 1000);
		loginTimer.unref?.();
	}

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/login/start",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				cancelLogin();
				const generation = loginGeneration;
				const region = regionOf(resolved());
				const device = await startDeviceAuthorization({ region });
				login = {
					state: "pending",
					region,
					deviceId: device.deviceId,
					deviceSecret: device.deviceSecret,
					userCode: device.userCode,
					url: device.activationUrl,
					interval: device.interval,
					expiresAt: device.expiresAt,
					error: null,
					account: null,
					workspaceId: null
				};
				loginTimer = setTimeout(() => {
					void pollLogin(generation);
				}, Math.max(1, device.interval) * 1000);
				loginTimer.unref?.();
				res.end(JSON.stringify({ ok: true, ...loginSnapshot() }));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: sign-in start route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/login/status",
		handler: async (_req, res) => {
			jsonResponse(res);
			const config = resolved();
			const region = regionOf(config);
			const snapshot = login.region === region
				? loginSnapshot()
				: { state: "idle", region, error: null, account: null, workspaceId: null };
			res.end(JSON.stringify({
				ok: true,
				...snapshot,
				controlKeyRef: controlKeyRef(region),
				accountConfigured: (await resolveCredential(ctx, controlRefOf(config))) !== undefined,
				accountEmail: accountEmailOf(config)
			}));
		}
	}), "dsh-opendesign-plus: sign-in status route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/login/cancel",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				cancelLogin();
				res.end(JSON.stringify({ ok: true, ...loginSnapshot() }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: sign-in cancel route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opendesign-plus/logout",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				cancelLogin();
				const config = resolved();
				const region = regionOf(config);
				const credentials = ctx.get("credentials");
				const clearRef = async (refName) => {
					if (credentials === undefined || typeof refName !== "string" || refName.length === 0) return;
					const ref = credentialRef(refName);
					if (typeof credentials.unset === "function") await credentials.unset(ref);
					else if (typeof credentials.remove === "function") await credentials.remove(ref);
					else if (typeof credentials.set === "function") await credentials.set(ref, "");
				};
				await Promise.all([clearRef(controlKeyRef(region)), clearRef(runtimeRefOf(config))]);
				await updateOwnConfig(accountPatch(region, "", ""));
				invalidateQuotaCache();
				liveIds = [];
				mediaIds = [];
				liveAt = 0;
				liveError = null;
				catalogBase = null;
				resetLoginState();
				res.end(JSON.stringify({
					ok: true,
					...loginSnapshot(),
					controlKeyRef: controlKeyRef(region),
					accountConfigured: false,
					accountEmail: ""
				}));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opendesign-plus: sign-out route");

	// ── chat commands ──────────────────────────────────────────────────────
	if (typeof ctx.commands?.register === "function") {
		ctx.commands.register({
			name: "opendesign-plus-refresh",
			description: "fetch the live OpenDesign model list into this adapter's own route (model picker updates immediately)",
			handler: async () => {
				try {
					const config = resolved();
					await refreshCatalog({ force: true });
					if (liveError !== null) throw new Error(liveError);
					const existing = modelsOf(config);
					const previous = new Set(existing.map((model) => model.id));
					const models = buildModelEntries(liveIds, existing);
					const region = regionOf(config);
					await updateOwnConfig(region === "cn"
						? { cnModels: models, cnModelSource: "selected" }
						: { models, modelSource: "selected" });
					const added = liveIds.filter((id) => !previous.has(id)).length;
					const removed = [...previous].filter((id) => !liveIds.includes(id)).length;
					const zh = uiLocale(ctx) === "zh";
					return {
						kind: "success",
						text: zh
							? `OpenDesign 模型已同步：共 ${liveIds.length} 个，新增 ${added} 个${removed > 0 ? `，移除 ${removed} 个` : ""}。模型选择器现在即可使用全部模型。`
							: `OpenDesign models synced: ${liveIds.length} total, ${added} added${removed > 0 ? `, ${removed} removed` : ""}. The model picker now offers all of them.`
					};
				} catch (error) {
					return { kind: "error", text: error instanceof Error ? error.message : String(error) };
				}
			}
		});

		ctx.commands.register({
			name: "opendesign-plus-usage",
			description: "show OpenDesign subscription quota windows and remaining reset cards",
			handler: async () => {
				try {
					const config = resolved();
					const region = regionOf(config);
					const controlKey = await resolveCredential(ctx, controlRefOf(config));
					if (controlKey === undefined) {
						throw new Error("not signed in to an OpenDesign account — sign in from Settings → Plugins → OpenDesign Plus");
					}
					const zh = uiLocale(ctx) === "zh";
					const locale = zh ? "zh" : "en";
					const [quota, cards] = await Promise.all([
						readAccountQuota({ controlKey, workspaceId: workspaceIdOf(config), locale, region }),
						fetchResetCards(controlKey, { region }).catch(() => null)
					]);
					if (quota.ok !== true) throw new Error(quota.error ?? "quota request failed");
					const lines = [zh ? "OpenDesign 订阅用量:" : "OpenDesign plan usage:"];
					for (const window of quota.windows) {
						const usedPct = Math.round(Number(window.usedPercent ?? (100 - (Number(window.percent) || 0))) || 0);
						const reset = typeof window.resetAt === "number" && window.resetAt > 0
							? (zh
								? `, ${new Date(window.resetAt).toLocaleString("zh-CN")} 重置`
								: `, resets ${new Date(window.resetAt).toLocaleString("en-US")}`)
							: "";
						lines.push(zh
							? `  ${window.label || window.id}: 已用 ${usedPct}% (${window.remaining}/${window.limit} 剩余)${reset}`
							: `  ${window.label || window.id}: ${usedPct}% used (${window.remaining}/${window.limit} left)${reset}`);
					}
					if (cards && cards.ok === true) {
						lines.push(zh ? `  重置卡: ${cards.count} 张` : `  Reset cards: ${cards.count}`);
					}
					return { kind: "success", text: lines.join("\n") };
				} catch (error) {
					return { kind: "error", text: error instanceof Error ? error.message : String(error) };
				}
			}
		});
	}

	// ── self-host the browser bundle ───────────────────────────────────────
	mountClientBundle(ctx, {
		id: "dsh-opendesign-plus",
		routePath: "/dsh-opendesign-plus/client.js",
		bundleUrl: new URL("./client.js", import.meta.url)
	});
}
