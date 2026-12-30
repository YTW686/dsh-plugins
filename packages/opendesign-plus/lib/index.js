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
import {
	accountDisplayName,
	accountFields,
	accountStateKey,
	effectiveAccounts,
	findAccount,
	LEGACY_CONTROL_REF,
	LEGACY_CN_RUNTIME_REF,
	mergeSignedInAccount,
	primaryAccount,
	publicAccount
} from "./accounts.js";
import { createAccountPool, quotaExhausted } from "./pool.js";
import { REGION_IDS, controlKeyRef, defaultBaseURL, normalizeRegion } from "./regions.js";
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
	const pools = { global: createAccountPool(), cn: createAccountPool() };
	const regionOf = (config) => normalizeRegion(config.region);
	const poolOf = (config) => pools[regionOf(config)];
	const accountsOf = (config) => effectiveAccounts(config, regionOf(config));
	const modelsOf = (config) => {
		const value = regionOf(config) === "cn" ? config.cnModels : config.models;
		return Array.isArray(value) ? value : [];
	};
	const modelSourceOf = (config) => {
		const value = regionOf(config) === "cn" ? config.cnModelSource : config.modelSource;
		return typeof value === "string" ? value : "catalog";
	};
	const routingModeOf = (config) => regionOf(config) === "cn"
		? (config.cnRoutingMode === "manual" ? "manual" : "auto")
		: (config.routingMode === "manual" ? "manual" : "auto");
	const activeAccountIdOf = (config) => regionOf(config) === "cn" ? (config.cnActiveAccountId ?? "") : (config.activeAccountId ?? "");
	const accountEmailOf = (config) => regionOf(config) === "cn" ? (config.cnAccountEmail ?? "") : (config.accountEmail ?? "");
	const workspaceIdOf = (config) => regionOf(config) === "cn" ? (config.cnWorkspaceId ?? "") : (config.workspaceId ?? "");
	const runtimeRefOf = (config) => regionOf(config) === "cn" ? LEGACY_CN_RUNTIME_REF : (config.apiKeyEnv || "OPENDESIGN_RUNTIME_KEY");
	const effectiveConfigOf = (config) => {
		const accounts = accountsOf(config);
		const primary = accounts[0] ?? null;
		return {
			...config,
			models: modelsOf(config),
			modelSource: modelSourceOf(config),
			apiKeyEnv: primary?.apiKeyEnv ?? runtimeRefOf(config),
			accountEmail: primary?.email ?? accountEmailOf(config),
			workspaceId: primary?.workspaceId ?? workspaceIdOf(config),
			accounts,
			routingMode: routingModeOf(config),
			activeAccountId: activeAccountIdOf(config)
		};
	};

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
	let catalogInflightKey = null;
	let catalogEpoch = 0;
	let catalogSignature = null;
	/**
	 * Per-account gateway catalogs. A plan may expose a different subset of
	 * models; the picker serves the union while dispatch filters by eligibility.
	 * @type {Map<string, { liveIds: string[], mediaIds: string[], catalog: Map<string, Record<string, any>>, at: number, baseURL: string, error: string|null }>}
	 */
	const accountCatalogs = new Map();

	const applyCatalogUnion = (config, region, accounts) => {
		const unionCatalog = new Map();
		const unionLive = [];
		const unionMedia = [];
		const errors = [];
		let newest = 0;
		for (const account of accounts) {
			const entry = accountCatalogs.get(accountStateKey(region, account.id));
			if (entry === undefined) continue;
			if (entry.error !== null) errors.push(`${accountDisplayName(account)}: ${entry.error}`);
			if (entry.at > newest) newest = entry.at;
			for (const id of entry.liveIds) if (!unionLive.includes(id)) unionLive.push(id);
			for (const id of entry.mediaIds) if (!unionMedia.includes(id)) unionMedia.push(id);
			for (const [id, row] of entry.catalog) if (!unionCatalog.has(id)) unionCatalog.set(id, row);
		}
		catalog = unionCatalog;
		liveIds = unionLive;
		mediaIds = unionMedia;
		catalogBase = config.baseURL;
		catalogRegion = region;
		liveAt = newest;
		liveError = errors.length > 0 && unionLive.length === 0 && unionMedia.length === 0 ? errors.join("; ") : null;
		return errors;
	};

	const refreshCatalog = ({ force = false } = {}) => {
		const config = resolved();
		const region = regionOf(config);
		const key = `${region}|${config.baseURL}`;
		if (catalogInflight !== null && catalogInflightKey === key) return catalogInflight;
		const accounts = accountsOf(config).filter((account) => account.enabled !== false);
		const stale = accounts.filter((account) => {
			const entry = accountCatalogs.get(accountStateKey(region, account.id));
			return force || entry === undefined || entry.baseURL !== config.baseURL || Date.now() - entry.at >= CATALOG_TTL_MS;
		});
		if (stale.length === 0 && catalogBase === config.baseURL && catalogRegion === region) {
			applyCatalogUnion(config, region, accounts);
			return Promise.resolve();
		}
		const epoch = ++catalogEpoch;
		const task = (async () => {
			try {
				const wantPlans = plansRegion !== region || plans.size === 0 || Date.now() - plansAt > 86400000;
				const [planResult, ...results] = await Promise.all([
					wantPlans
						? fetchPlans({ region, timeoutMs: Math.max(config.timeoutMs, 20000) })
						: Promise.resolve({ models: plans, plans: [], error: plansError }),
					...stale.map(async (account) => {
						const key = await resolveCredential(ctx, account.apiKeyEnv);
						if (key === undefined) {
							return { account, rows: null, error: `no credential ${account.apiKeyEnv} is stored yet — sign in with an OpenDesign account on this card` };
						}
						try {
							const rows = await fetchLiveModels(config.baseURL, key, { timeoutMs: config.timeoutMs, retries: config.retries });
							return { account, rows, error: null };
						} catch (error) {
							return { account, rows: null, error: error instanceof Error ? error.message : String(error) };
						}
					})
				]);
				if (epoch !== catalogEpoch) return;
				if (wantPlans) {
					plans = planResult.models;
					plansError = planResult.error;
					plansAt = Date.now();
					plansRegion = region;
				}
				for (const result of results) {
					const { account, rows, error } = /** @type {any} */ (result);
					const cacheKey = accountStateKey(region, account.id);
					const previous = accountCatalogs.get(cacheKey);
					if (rows === null) {
						if (previous !== undefined) {
							previous.error = error ?? "gateway /models failed";
						} else {
							accountCatalogs.set(cacheKey, { liveIds: [], mediaIds: [], catalog: new Map(), at: 0, baseURL: config.baseURL, error: error ?? "gateway /models failed" });
						}
						continue;
					}
					const merged = mergeCatalog(rows, plans);
					accountCatalogs.set(cacheKey, { liveIds: merged.liveIds, mediaIds: merged.mediaIds, catalog: merged.catalog, at: Date.now(), baseURL: config.baseURL, error: null });
				}
				const prefix = `${region}:`;
				for (const cacheKey of [...accountCatalogs.keys()]) {
					if (!cacheKey.startsWith(prefix)) continue;
					const accountId = cacheKey.slice(prefix.length);
					if (!accounts.some((account) => account.id === accountId)) accountCatalogs.delete(cacheKey);
				}
				const errors = applyCatalogUnion(config, region, accounts);
				if (errors.length > 0) ctx.logger.warn(`dsh-opendesign-plus: some account catalogs failed (${errors.join("; ")})`);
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
		locale: () => uiLocale(ctx),
		pool: () => poolOf(resolved()),
		loadPoolQuotas: (accounts) => readQuotasForRouting(accounts),
		supportsModel: (accountId, modelId) => {
			const config = resolved();
			const entry = accountCatalogs.get(accountStateKey(regionOf(config), accountId));
			if (entry === undefined || entry.error !== null || entry.at === 0) return true;
			return entry.liveIds.includes(modelId);
		},
		logger: ctx.logger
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
		const next = resolved();
		const region = regionOf(next);
		const signature = JSON.stringify({
			region,
			baseURL: next.baseURL,
			accounts: accountsOf(next).filter((account) => account.enabled !== false).map((account) => [account.id, account.apiKeyEnv])
		});
		if (signature !== catalogSignature || next.baseURL !== catalogBase || region !== catalogRegion) {
			catalogSignature = signature;
			void refreshCatalog({ force: true });
		}
		}
	});
	attach(onConfigChange);
	reportConflicts();

	// ── account registry helpers ───────────────────────────────────────────
	/**
	 * Persist one region's authoritative account list and keep its legacy
	 * top-level email/workspace projection pointing at the first account.
	 * @param {unknown} region
	 * @param {Array<Record<string, any>>} accounts
	 * @param {Record<string, unknown>} [extra]
	 */
	const persistAccounts = (region, accounts, extra = {}) => {
		const fields = accountFields(region);
		const primary = accounts[0] ?? null;
		return updateOwnConfig({
			[fields.list]: accounts,
			[fields.initialized]: true,
			[fields.email]: primary?.email ?? "",
			[fields.workspaceId]: primary?.workspaceId ?? "",
			...extra
		});
	};

	/** @param {Record<string, any>} account */
	const accountStatus = async (account) => ({
		runtimeConfigured: (await resolveCredential(ctx, account.apiKeyEnv)) !== undefined,
		controlConfigured: (await resolveCredential(ctx, account.controlKeyEnv)) !== undefined
	});

	/** Safe accounts payload for the card: current region, refs and flags only. */
	const describeAccounts = async (config = resolved()) => {
		const accounts = accountsOf(config);
		return Promise.all(accounts.map(async (account) => publicAccount(account, await accountStatus(account))));
	};

	/** @param {string} refName */
	const clearCredentialRef = async (refName) => {
		const credentials = ctx.get("credentials");
		if (credentials === undefined || typeof refName !== "string" || refName.length === 0) return;
		const ref = credentialRef(refName);
		if (typeof credentials.unset === "function") await credentials.unset(ref);
		else if (typeof credentials.remove === "function") await credentials.remove(ref);
		else if (typeof credentials.set === "function") await credentials.set(ref, "");
	};

	/**
	 * Store both keys for one account, restoring the previous pair if the
	 * second write fails so a profile never keeps half of a new sign-in.
	 * @param {Record<string, any>} account
	 * @param {{ runtimeKey: string, controlKey: string }} keys
	 */
	const storeAccountKeys = async (account, { runtimeKey, controlKey }) => {
		const credentials = ctx.get("credentials");
		if (credentials === undefined) throw new Error("the credentials service is not mounted, so the sign-in cannot be stored");
		const oldRuntime = await resolveCredential(ctx, account.apiKeyEnv);
		const oldControl = await resolveCredential(ctx, account.controlKeyEnv);
		const restore = async (refName, previous) => {
			if (previous !== undefined) await credentials.set(credentialRef(refName), previous);
			else await clearCredentialRef(refName);
		};
		await credentials.set(credentialRef(account.controlKeyEnv), controlKey);
		try {
			await credentials.set(credentialRef(account.apiKeyEnv), runtimeKey);
		} catch (error) {
			try {
				await restore(account.controlKeyEnv, oldControl);
				await restore(account.apiKeyEnv, oldRuntime);
			} catch {
				// The original write error is the useful diagnosis.
			}
			throw error;
		}
	};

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
				const region = regionOf(config);
				const models = modelsOf(config);
				const url = new URL(String(req.url ?? "/"), "http://127.0.0.1");
				await refreshCatalog({ force: url.searchParams.get("force") === "1" });
				const locale = uiLocale(ctx);
				const served = servedEntries(models, modelSourceOf(config), liveIds);
				const configuredById = new Map(models.map((entry) => [entry.id, /** @type {Record<string, unknown>} */ (entry)]));
				const accounts = (await describeAccounts(config)).map((account) => {
					const entry = accountCatalogs.get(accountStateKey(region, account.id));
					return {
						...account,
						catalogError: entry?.error ?? null,
						modelCount: Array.isArray(entry?.liveIds) ? entry.liveIds.length : 0
					};
				});
				res.end(JSON.stringify({
					ok: true,
					providerRoute: config.providerRoute,
					region,
					baseURL: config.baseURL,
					defaultApi: config.defaultApi,
					modelSource: modelSourceOf(config),
					apiKeyEnv: accounts[0]?.apiKeyEnv ?? runtimeRefOf(config),
					keyConfigured: accounts.some((account) => account.runtimeConfigured),
					accounts,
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
				const region = regionOf(config);
				const requested = typeof body.accountId === "string" && body.accountId.length > 0 ? findAccount(config, body.accountId, region) : null;
				if (typeof body.accountId === "string" && body.accountId.length > 0 && requested === null) throw new Error("account not found");
				const account = requested ?? effectiveAccounts(config, region).find((candidate) => candidate.enabled !== false) ?? primaryAccount(config, region);
				if (account === null) throw new Error("no OpenDesign account is configured — add an account first");
				// the runtime key stored by the account sign-in; there is no manual key input
				const key = await requireCredential(ctx, account.apiKeyEnv);
				const started = Date.now();
				const rows = await fetchLiveModels(baseURL, key, { timeoutMs: Math.max(config.timeoutMs, 15000), retries: 0 });
				const activePlans = plansRegion === region ? plans : new Map();
				const merged = mergeCatalog(rows, activePlans);
				res.end(JSON.stringify({
					ok: true,
					region,
					baseURL,
					accountId: account.id,
					apiKeyEnv: account.apiKeyEnv,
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
				const body = await readJsonBody(req);
				const region = regionOf(config);
				const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string" && id.length > 0) : null;
				if (ids === null) throw new Error("ids must be an array of model ids");
				const existing = modelsOf(config);
				const existingIds = new Set(existing.map((entry) => entry.id));
				// Existing configured entries may be offline or delisted; they must
				// still be committable alongside live selections. Brand-new ids must
				// come from the gateway list.
				const unknown = ids.filter((id) => !liveIds.includes(id) && !existingIds.has(id));
				if (unknown.length > 0) throw new Error(`the gateway does not list: ${unknown.join(", ")} — press "refresh" first`);
				const models = buildModelEntries(ids, existing);
				await updateOwnConfig(region === "cn" ? { cnModels: models, cnModelSource: "selected" } : { models, modelSource: "selected" });
				res.end(JSON.stringify({ ok: true, provider: config.providerRoute, region, total: models.length, models: ids }));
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
				const region = regionOf(config);
				const existing = modelsOf(config);
				await refreshCatalog({ force: true });
				if (liveError !== null) throw new Error(liveError);
				const previous = new Set(existing.map((model) => model.id));
				const models = buildModelEntries(liveIds, existing);
				await updateOwnConfig(region === "cn" ? { cnModels: models, cnModelSource: "selected" } : { models, modelSource: "selected" });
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
				const region = regionOf(config);
				const accounts = accountsOf(config).filter((account) => account.enabled !== false);
				if (accounts.length === 0) throw new Error("no enabled OpenDesign account — add or enable an account first");
				const keyForModel = async (modelId) => {
					const preferred = accounts.filter((account) => accountCatalogs.get(accountStateKey(region, account.id))?.liveIds.includes(modelId));
					const ordered = [...preferred, ...accounts.filter((account) => !preferred.includes(account))];
					for (const account of ordered) {
						const key = await resolveCredential(ctx, account.apiKeyEnv);
						if (key !== undefined) return { account, key };
					}
					throw new Error(`no runtime credential is stored for ${ordered.map((account) => account.apiKeyEnv).join(", ")}`);
				};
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
						const { account, key } = await keyForModel(entry.id);
						return {
							...await probeCredential({
							baseURL: config.baseURL,
							apiKey: key,
							api,
							model: entry.id,
							timeoutMs: config.timeoutMs
							}),
							accountId: account.id
						};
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
					region,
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
				const payload = async (cfg) => {
					const region = regionOf(cfg);
					const accounts = await describeAccounts(cfg);
					const primary = accounts[0] ?? null;
					return {
						ok: true,
						providerRoute: cfg.providerRoute,
						region,
						baseURL: cfg.baseURL,
						apiKeyEnv: primary?.apiKeyEnv ?? runtimeRefOf(cfg),
						keyConfigured: primary?.runtimeConfigured === true,
						defaultApi: cfg.defaultApi,
						showUsage: cfg.showUsage,
						accountConfigured: primary?.controlConfigured === true,
						accountEmail: primary?.email ?? "",
						workspaceId: primary?.workspaceId ?? "",
						routingMode: routingModeOf(cfg),
						activeAccountId: activeAccountIdOf(cfg),
						accounts,
						modelSource: modelSourceOf(cfg),
						retries: cfg.retries,
						timeoutMs: cfg.timeoutMs,
						streamTimeoutMs: cfg.streamTimeoutMs,
						defaultContextWindow: cfg.defaultContextWindow,
						defaultMaxTokens: cfg.defaultMaxTokens,
						models: modelsOf(cfg)
					};
				};
				if (req.method !== "POST") {
					res.end(JSON.stringify(await payload(config)));
					return;
				}
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				/** @type {Record<string, unknown>} */
				const patch = {};
				const oldRegion = regionOf(config);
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
				const fields = accountFields(targetRegion);
				const accounts = effectiveAccounts(config, targetRegion).map((account) => ({ ...account }));
				if (typeof body.baseURL === "string") {
					const next = body.baseURL.trim();
					if (!/^https?:\/\/[^/]/.test(next)) throw new Error("baseURL must start with http:// or https://");
					patch.baseURL = next;
					patch[targetRegion === "cn" ? "cnBaseURL" : "globalBaseURL"] = next;
				}
				if (typeof body.defaultApi === "string") patch.defaultApi = body.defaultApi;
				if (typeof body.showUsage === "boolean") patch.showUsage = body.showUsage;
				if (body.routingMode !== undefined) {
					if (!["auto", "manual"].includes(body.routingMode)) throw new Error(`${fields.routingMode} must be auto or manual`);
					patch[fields.routingMode] = body.routingMode;
				}
				if (body.activeAccountId !== undefined) {
					if (typeof body.activeAccountId !== "string") throw new Error("activeAccountId must be a string");
					const id = body.activeAccountId.trim();
					if (id.length > 0) {
						const chosen = accounts.find((account) => account.id === id);
						if (chosen === undefined) throw new Error("account not found");
						if (chosen.enabled === false) throw new Error("the selected account is disabled");
					}
					patch[fields.activeAccountId] = id;
				}
				let workspaceChangedFor = null;
				if (typeof body.workspaceId === "string") {
					const workspaceId = body.workspaceId.trim();
					if (accounts.length > 0) {
						accounts[0] = { ...accounts[0], workspaceId };
						patch[fields.list] = accounts;
						patch[fields.initialized] = true;
						patch[fields.email] = accounts[0].email ?? "";
						patch[fields.workspaceId] = workspaceId;
						workspaceChangedFor = accounts[0].id;
					} else {
						patch[fields.workspaceId] = workspaceId;
					}
				}
				const currentMode = targetRegion === "cn" ? config.cnRoutingMode : config.routingMode;
				const currentActive = targetRegion === "cn" ? config.cnActiveAccountId : config.activeAccountId;
				const nextMode = patch[fields.routingMode] ?? currentMode;
				const nextActive = typeof patch[fields.activeAccountId] === "string" ? patch[fields.activeAccountId] : currentActive;
				if (nextMode === "manual" && (!nextActive || !accounts.some((account) => account.id === nextActive && account.enabled !== false))) {
					const firstEnabled = accounts.find((account) => account.enabled !== false);
					patch[fields.activeAccountId] = firstEnabled?.id ?? "";
				}
				const next = Object.keys(patch).length > 0 ? await updateOwnConfig(patch) : config;
				if (workspaceChangedFor !== null) {
					invalidateQuotaCache(workspaceChangedFor, targetRegion);
					pools[targetRegion].reset(workspaceChangedFor);
				}
				if (regionChanged) {
					cancelLogin();
					invalidateQuotaCache();
					catalog = new Map();
					liveIds = [];
					mediaIds = [];
					liveAt = 0;
					liveError = null;
					catalogBase = null;
					void refreshCatalog({ force: true });
				}
				res.end(JSON.stringify(await payload(next)));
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
	/** @type {Map<string, number>} */
	const quotaEpochs = new Map();
	/** @param {string} [accountId] @param {unknown} [region] */
	const invalidateQuotaCache = (accountId, region = regionOf(resolved())) => {
		if (typeof accountId !== "string" || accountId.length === 0) {
			quotaCache.clear();
			quotaInflight.clear();
			const keys = new Set(quotaEpochs.keys());
			for (const id of REGION_IDS) {
				for (const account of effectiveAccounts(resolved(), id)) keys.add(accountStateKey(id, account.id));
			}
			for (const key of keys) quotaEpochs.set(key, (quotaEpochs.get(key) ?? 0) + 1);
			return;
		}
		const key = accountStateKey(region, accountId);
		quotaEpochs.set(key, (quotaEpochs.get(key) ?? 0) + 1);
		quotaCache.delete(key);
		quotaInflight.delete(key);
	};
	const QUOTA_CACHE_MS = 60000;
	/**
	 * Read one account's quota through the shared cache. Both the card and the
	 * automatic router use this, so an open sidebar and a request never double
	 * the control-plane traffic.
	 * @param {Record<string, any>} account
	 * @param {{ force?: boolean, timeoutMs?: number, locale?: "zh"|"en", region?: unknown }} [options]
	 */
	async function readQuotaForAccount(account, { force = false, timeoutMs = 20000, locale = uiLocale(ctx), region = regionOf(resolved()) } = {}) {
		const normalizedRegion = normalizeRegion(region);
		const cacheKey = accountStateKey(normalizedRegion, account.id);
		const cached = quotaCache.get(cacheKey);
		if (!force && cached !== undefined && Date.now() - cached.at < QUOTA_CACHE_MS) return cached.value;
		let pending = quotaInflight.get(cacheKey);
		if (pending === undefined) {
			const epoch = quotaEpochs.get(cacheKey) ?? 0;
			pending = (async () => {
				const controlKey = await resolveCredential(ctx, account.controlKeyEnv);
				const quota = controlKey === undefined
					? { ok: false, source: "account", windows: [], error: "not signed in to an OpenDesign account — use the OpenDesign account sign-in on this card" }
					: await readAccountQuota({ controlKey, workspaceId: account.workspaceId ?? "", locale, timeoutMs, region: normalizedRegion });
				// a successful read is cached; a failure is not, so the next open retries
				if (quota.ok === true && (quotaEpochs.get(cacheKey) ?? 0) === epoch) quotaCache.set(cacheKey, { at: Date.now(), value: quota });
				return quota;
			})();
			quotaInflight.set(cacheKey, pending);
			const cleanup = () => {
				if (quotaInflight.get(cacheKey) === pending) quotaInflight.delete(cacheKey);
			};
			pending.then(cleanup, cleanup);
		}
		return pending;
	}
	/**
	 * Quota hints for automatic routing. Bounded so a slow control plane delays
	 * one request by at most a few seconds, then inference proceeds with unknown
	 * quota and relies on runtime errors instead.
	 * @param {Array<Record<string, any>>} accounts
	 */
	async function readQuotasForRouting(accounts) {
		const map = new Map();
		const region = regionOf(resolved());
		const timeoutMs = Math.max(1000, Math.min(resolved().timeoutMs || 15000, 4000));
		await Promise.all(accounts.map(async (account) => {
			try {
				map.set(account.id, await readQuotaForAccount(account, { force: false, timeoutMs, region }));
			} catch {
				// Unknown quota stays eligible.
			}
		}));
		return map;
	}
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
					res.end(JSON.stringify({ ok: true, source: "account", region, disabled: true, showUsage: false, quota: null, accounts: [] }));
					return;
				}
				const url = new URL(String(req.url ?? "/"), "http://127.0.0.1");
				const force = url.searchParams.get("force") === "1";
				const locale = uiLocale(ctx);
				const accounts = accountsOf(config);
				const routingMode = routingModeOf(config);
				const activeAccountId = activeAccountIdOf(config);
				const entries = await Promise.all(accounts.map(async (account) => {
					const quota = await readQuotaForAccount(account, { force, locale, region });
					return {
						accountId: account.id,
						id: account.id,
						label: account.label ?? "",
						email: account.email ?? "",
						enabled: account.enabled !== false,
						active: routingMode === "manual" && activeAccountId === account.id,
						exhausted: quotaExhausted(quota),
						unavailable: poolOf(config).healthOf(account.id).unavailable,
						quota
					};
				}));
				const primary = accounts[0] ? entries.find((entry) => entry.accountId === accounts[0].id)?.quota ?? null : null;
				res.end(JSON.stringify({ ok: true, source: "account", region, showUsage: config.showUsage !== false, quota: primary, accounts: entries }));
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
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				const region = regionOf(config);
				if (config.showUsage !== true) {
					res.end(JSON.stringify({ ok: true, region, disabled: true, cards: [], count: 0, firstExpiring: null, accounts: [] }));
					return;
				}
				const accounts = accountsOf(config);
				const requestedId = new URL(String(req.url ?? "/"), "http://127.0.0.1").searchParams.get("accountId") ?? "";
				const selected = requestedId.length > 0 ? accounts.filter((account) => account.id === requestedId) : accounts;
				if (requestedId.length > 0 && selected.length === 0) throw new Error("account not found");
				const results = await Promise.all(selected.map(async (account) => {
					const controlKey = await resolveCredential(ctx, account.controlKeyEnv);
					const result = controlKey === undefined
						? { ok: false, cards: [], count: 0, firstExpiring: null, error: "not signed in to an OpenDesign account — use the OpenDesign account sign-in on this card" }
						: await fetchResetCards(controlKey, { region });
					return { accountId: account.id, label: account.label ?? "", email: account.email ?? "", enabled: account.enabled !== false, ...result };
				}));
				const primary = accounts[0] ? results.find((entry) => entry.accountId === accounts[0].id) : undefined;
				const top = primary ?? { ok: false, cards: [], count: 0, firstExpiring: null, error: "not signed in to an OpenDesign account — use the OpenDesign account sign-in on this card" };
				res.end(JSON.stringify({ ...top, region, accounts: results }));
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
				const body = await readJsonBody(req).catch(() => ({}));
				const accounts = accountsOf(config);
				const requestedId = typeof body.accountId === "string" ? body.accountId.trim() : "";
				const account = requestedId.length > 0 ? accounts.find((candidate) => candidate.id === requestedId) : accounts[0];
				if (account === undefined) throw new Error(requestedId.length > 0 ? "account not found" : "no OpenDesign account is configured");
				const accountId = account.id;
				const who = accountDisplayName(account);
				const controlKey = await resolveCredential(ctx, account.controlKeyEnv);
				if (controlKey === undefined) throw new Error(`not signed in to OpenDesign account ${who} — use the OpenDesign account sign-in on this card`);
				let workspaceId = account.workspaceId ?? "";
				if (workspaceId.length === 0) workspaceId = (await fetchCurrentWorkspace({ controlKey, region })).id;
				const pending = await readPendingReset({ region, accountId });
				/** @type {Awaited<ReturnType<typeof postResetCard>>|undefined} */
				let posted;
				/** @type {{ cardId: string, workspaceId: string, operationId: string, startedAt?: number, accountId?: string }} */
				let spend;
				if (pending !== null) {
					if (pending.workspaceId !== workspaceId) throw new Error(`a pending reset for ${who} belongs to another workspace; finish or clear it before switching workspaces`);
					const op = await readResetOperation(controlKey, pending, { region });
					if (op.kind === "landed") {
						await clearPendingReset({ region, accountId });
						invalidateQuotaCache(accountId, region);
						poolOf(config).reset(accountId);
						res.end(JSON.stringify({ ok: true, settled: true, used: true, accountId, cardId: pending.cardId, cleared: Array.isArray(op.body?.windows) ? op.body.windows.map((w) => /** @type {any} */ (w)?.name || windowLabel(/** @type {any} */ (w)?.durationSeconds)) : [] }));
						return;
					}
					if (op.kind === "failed") {
						await clearPendingReset({ region, accountId });
						res.end(JSON.stringify({ ok: false, error: `the reset ${op.state ?? "failed"}: nothing was cleared, and that card is gone` }));
						return;
					}
					if (op.kind === "unknown") {
						res.end(JSON.stringify({ ok: false, unknown: true, error: "the previous reset's outcome is not confirmed — its card may already be spent. Click again to check that same operation (no new card is spent)." }));
						return;
					}
					// no-record: only now is it safe to re-ask the SAME operation, card and workspace
					spend = { ...pending, accountId };
					if (resolved().showUsage !== true) throw new Error("usage was disabled before the reset was submitted");
					posted = await postResetCard(controlKey, pending, { region });
				} else {
					const cards = await fetchResetCards(controlKey, { region });
					if (cards.ok !== true) throw new Error(cards.error ?? "could not read the reset cards");
					if (cards.count === 0) {
						res.end(JSON.stringify({ ok: false, error: `there are no reset cards available for ${who}` }));
						return;
					}
					const first = cards.firstExpiring;
					spend = { cardId: first.id, workspaceId, operationId: newOperationId(), startedAt: Date.now(), region, accountId };
					if (resolved().showUsage !== true) throw new Error("usage was disabled before the reset was submitted");
					await savePendingReset(spend, { region, accountId });
					// Persisting the pending id is asynchronous; a switch flipped off
					// while that write was in flight must not submit the spend. The
					// pending record is still unsent, so clearing it is safe.
					if (resolved().showUsage !== true) {
						await clearPendingReset({ region, accountId });
						throw new Error("usage was disabled before the reset was submitted");
					}
					posted = await postResetCard(controlKey, spend, { region });
				}
				if (posted.ok) {
					const outcome = operationOutcome(posted.body, spend);
					if (outcome === "landed") {
						await clearPendingReset({ region, accountId });
						invalidateQuotaCache(accountId, region);
						poolOf(config).reset(accountId);
						const cleared = Array.isArray(posted.body?.windows) ? posted.body.windows.map((w) => /** @type {any} */ (w)?.name || windowLabel(/** @type {any} */ (w)?.durationSeconds)) : [];
						res.end(JSON.stringify({ ok: true, used: true, accountId, cardId: spend.cardId, cleared }));
						return;
					}
					if (outcome === "failed") {
						await clearPendingReset({ region, accountId });
						res.end(JSON.stringify({ ok: false, error: `the reset ${posted.body?.state ?? "failed"}: nothing was cleared, and that card is gone` }));
						return;
					}
					// 2xx but not a confirmed outcome: keep the pending record for a later settle
					res.end(JSON.stringify({ ok: false, unknown: true, error: "the reset answer did not confirm the spend — click again to check the same operation, not a new card" }));
					return;
				}
				if (FINAL_STATUSES.includes(posted.status)) {
					await clearPendingReset({ region, accountId });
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
	/** Credential holding the control key (`vela_ctrl_…`) the sign-in returns. */
	const CONTROL_KEY_REF = LEGACY_CONTROL_REF;
	/** @type {{ state: string, deviceId: string, deviceSecret: string, userCode: string, url: string, interval: number, expiresAt: number, error: string|null, account: { email: string, uid: string }|null, workspaceId: string|null, targetAccountId: string|null } } */
	let login = { state: "idle", region: regionOf(resolved()), deviceId: "", deviceSecret: "", userCode: "", url: "", interval: 2, expiresAt: 0, error: null, account: null, workspaceId: null, targetAccountId: null };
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
	const idleLoginFor = (region) => ({
		state: "idle", region, deviceId: "", deviceSecret: "", userCode: "", url: "",
		interval: 2, expiresAt: 0, error: null, account: null, workspaceId: null, targetAccountId: null
	});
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
		workspaceId: login.workspaceId,
		targetAccountId: login.targetAccountId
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
				const config = resolved();
				let workspaceId = "";
				try {
					workspaceId = (await fetchCurrentWorkspace({ controlKey: result.controlKey, region })).id;
				} catch {
					workspaceId = ""; // the account reader discovers it on the first usage read
				}
				const merged = mergeSignedInAccount(config, {
					email: result.email,
					uid: result.uid,
					workspaceId,
					targetAccountId: login.targetAccountId,
					now: Date.now()
				}, region);
				const target = merged.account;
				// Store both keys before publishing the account, and never expose
				// either key through login state or the config route.
				await storeAccountKeys(target, { runtimeKey: result.runtimeKey, controlKey: result.controlKey });
				await persistAccounts(region, merged.accounts);
				invalidateQuotaCache(target.id, region);
				pools[region].reset(target.id);
				void refreshCatalog({ force: true });
				login = {
					...login,
					state: "approved",
					region,
					error: null,
					account: { email: target.email || result.email, uid: target.uid || result.uid },
					workspaceId: target.workspaceId ? target.workspaceId : null,
					targetAccountId: target.id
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
        const body = await readJsonBody(req).catch(() => ({}));
        const config = resolved();
        const region = regionOf(config);
        const targetAccountId = typeof body.accountId === "string" ? body.accountId.trim() : "";
        if (targetAccountId.length > 0 && findAccount(config, targetAccountId, region) === null) throw new Error("the account to sign in again no longer exists");
        cancelLogin();
				const generation = loginGeneration;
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
          workspaceId: null,
          targetAccountId: targetAccountId.length > 0 ? targetAccountId : null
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
      const accounts = await describeAccounts(config);
      const primary = accounts[0] ?? null;
      const snapshot = login.region === region
        ? loginSnapshot()
        : { state: "idle", region, error: null, account: null, workspaceId: null, targetAccountId: null };
      res.end(JSON.stringify({
        ok: true,
        ...snapshot,
        controlKeyRef: controlKeyRef(region),
        accountConfigured: accounts.some((account) => account.controlConfigured),
        accountEmail: primary?.email ?? "",
        accounts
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
        const body = await readJsonBody(req).catch(() => ({}));
        cancelLogin();
        const config = resolved();
        const region = regionOf(config);
        const fields = accountFields(region);
        const accounts = effectiveAccounts(config, region);
        const requestedId = typeof body.accountId === "string" ? body.accountId.trim() : "";
        const target = requestedId.length > 0 ? accounts.find((account) => account.id === requestedId) : accounts[0];
        if (requestedId.length > 0 && target === undefined) throw new Error("account not found");
        if (target !== undefined) {
          const pending = await readPendingReset({ region, accountId: target.id });
          if (pending !== null) throw new Error(`OpenDesign account ${accountDisplayName(target)} has an unconfirmed reset-card operation; resolve it before removing the account`);
          await Promise.all([clearCredentialRef(target.apiKeyEnv), clearCredentialRef(target.controlKeyEnv)]);
        }
        const remaining = accounts.filter((account) => account !== target);
        const currentActive = region === "cn" ? config.cnActiveAccountId : config.activeAccountId;
        const keepActive = remaining.some((account) => account.id === currentActive);
        const nextActive = keepActive ? currentActive : (remaining.find((account) => account.enabled !== false)?.id ?? remaining[0]?.id ?? "");
        await persistAccounts(region, remaining, nextActive !== currentActive ? { [fields.activeAccountId]: nextActive } : {});
        if (target !== undefined) {
          invalidateQuotaCache(target.id, region);
          pools[region].forget(target.id);
          accountCatalogs.delete(accountStateKey(region, target.id));
        }
        if (remaining.length > 0) {
          void refreshCatalog({ force: true });
        } else {
          invalidateQuotaCache();
          catalog = new Map();
          liveIds = [];
          mediaIds = [];
          liveAt = 0;
          liveError = null;
          catalogBase = null;
          const prefix = `${region}:`;
          for (const key of [...accountCatalogs.keys()]) if (key.startsWith(prefix)) accountCatalogs.delete(key);
        }
        login = idleLoginFor(region);
        const rows = await describeAccounts(resolved());
        res.end(JSON.stringify({
          ok: true,
          ...loginSnapshot(),
          region,
          controlKeyRef: controlKeyRef(region),
          removedId: target?.id ?? null,
          accountConfigured: rows.some((account) => account.controlConfigured),
          accountEmail: rows[0]?.email ?? "",
          accounts: rows
        }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
  }), "dsh-opendesign-plus: sign-out route");

  // ── account management ─────────────────────────────────────────────────
  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: "/dsh-opendesign-plus/accounts/update",
    handler: async (req, res) => {
      jsonResponse(res);
      try {
        assertMutationRequest(req);
        const body = await readJsonBody(req);
        const config = resolved();
        const region = regionOf(config);
        const fields = accountFields(region);
        const accounts = effectiveAccounts(config, region).map((account) => ({ ...account }));
        const target = accounts.find((account) => account.id === body.accountId);
        if (target === undefined) throw new Error("account not found");
        let enabledChanged = false;
        let workspaceChanged = false;
        if (body.label !== undefined) {
          if (typeof body.label !== "string") throw new Error("label must be a string");
          const label = body.label.trim();
          if (label.length > 80) throw new Error("label must be at most 80 characters");
          target.label = label;
        }
        if (body.enabled !== undefined) {
          if (typeof body.enabled !== "boolean") throw new Error("enabled must be a boolean");
          enabledChanged = target.enabled !== body.enabled;
          target.enabled = body.enabled;
        }
        if (body.workspaceId !== undefined) {
          if (typeof body.workspaceId !== "string") throw new Error("workspaceId must be a string");
          const next = body.workspaceId.trim();
          workspaceChanged = next !== target.workspaceId;
          target.workspaceId = next;
        }
        const extra = {};
        const currentActive = region === "cn" ? config.cnActiveAccountId : config.activeAccountId;
        if (target.enabled === false && currentActive === target.id) {
          extra[fields.activeAccountId] = accounts.find((account) => account.id !== target.id && account.enabled !== false)?.id ?? "";
        }
        await persistAccounts(region, accounts, extra);
        if (workspaceChanged) invalidateQuotaCache(target.id, region);
        if (enabledChanged || workspaceChanged) {
          if (target.enabled === false) poolOf(config).forget(target.id);
          else poolOf(config).reset(target.id);
        }
        if (enabledChanged) void refreshCatalog({ force: true });
        res.end(JSON.stringify({ ok: true, region, accounts: await describeAccounts(resolved()) }));
      } catch (error) {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      }
    }
  }), "dsh-opendesign-plus: account update route");

  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: "/dsh-opendesign-plus/accounts/move",
    handler: async (req, res) => {
      jsonResponse(res);
      try {
        assertMutationRequest(req);
        const body = await readJsonBody(req);
        const config = resolved();
        const region = regionOf(config);
        const accounts = effectiveAccounts(config, region).map((account) => ({ ...account }));
        const index = accounts.findIndex((account) => account.id === body.accountId);
        if (index < 0) throw new Error("account not found");
        if (body.direction !== "up" && body.direction !== "down") throw new Error("direction must be up or down");
        const to = index + (body.direction === "up" ? -1 : 1);
        if (to >= 0 && to < accounts.length) {
          [accounts[index], accounts[to]] = [accounts[to], accounts[index]];
          await persistAccounts(region, accounts);
        }
        res.end(JSON.stringify({ ok: true, region, accounts: await describeAccounts(resolved()) }));
      } catch (error) {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      }
    }
  }), "dsh-opendesign-plus: account move route");

  // ── chat commands ──────────────────────────────────────────────────────
	if (typeof ctx.commands?.register === "function") {
		ctx.commands.register({
			name: "opendesign-plus-refresh",
			description: "fetch the live OpenDesign model list into this adapter's own route (model picker updates immediately)",
			handler: async () => {
				try {
					const config = resolved();
					const region = regionOf(config);
					const existing = modelsOf(config);
					await refreshCatalog({ force: true });
					if (liveError !== null) throw new Error(liveError);
					const previous = new Set(existing.map((model) => model.id));
					const models = buildModelEntries(liveIds, existing);
					await updateOwnConfig(region === "cn" ? { cnModels: models, cnModelSource: "selected" } : { models, modelSource: "selected" });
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
          const accounts = accountsOf(config);
          if (accounts.length === 0) throw new Error("not signed in to an OpenDesign account — sign in from Settings → Plugins → OpenDesign Plus");
          const zh = uiLocale(ctx) === "zh";
          const locale = zh ? "zh" : "en";
          const regionLabel = region === "cn" ? (zh ? "国内站" : "China") : (zh ? "国际站" : "International");
          const lines = [zh ? `OpenDesign 订阅用量（${regionLabel}）:` : `OpenDesign plan usage (${regionLabel}):`];
          let reported = 0;
          let lastError = null;
          for (const account of accounts) {
            const label = accountDisplayName(account);
            if (accounts.length > 1) lines.push(`  ${label}${account.enabled === false ? (zh ? "（已停用）" : " (disabled)") : ""}:`);
            const controlKey = await resolveCredential(ctx, account.controlKeyEnv);
            if (controlKey === undefined) {
              lastError = new Error("not signed in to an OpenDesign account — sign in from Settings → Plugins → OpenDesign Plus");
              if (accounts.length === 1) throw lastError;
              lines.push(`    ${lastError.message}`);
              continue;
            }
            const [quota, cards] = await Promise.all([
              readQuotaForAccount(account, { force: true, locale, region }),
              fetchResetCards(controlKey, { region }).catch(() => null)
            ]);
            if (quota.ok !== true) {
              lastError = new Error(quota.error ?? "quota request failed");
              if (accounts.length === 1) throw lastError;
              lines.push(`    ${lastError.message}`);
              continue;
            }
            reported += 1;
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
          }
          if (reported === 0 && lastError !== null) throw lastError;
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
