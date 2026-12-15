// @ts-check
/**
 * dsh-opencode-go-plus — host half.
 *
 * A STANDALONE OpenCode GO adapter: this plugin owns the model-picker route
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
 * - `GET  /dsh-opencode-go-plus/models-info`    — served set + live list as candidates.
 * - `POST /dsh-opencode-go-plus/models-apply`   — write exactly the picked ids.
 * - `GET|POST /dsh-opencode-go-plus/config`     — read / patch the connection settings.
 * - `POST /dsh-opencode-go-plus/test`           — credential probe per wire protocol.
 * - `POST /dsh-opencode-go-plus/models-check`   — per-model availability probe.
 * - `POST /dsh-opencode-go-plus/models-refresh` — full-mirror sync of the live list.
 * - `POST /dsh-opencode-go-plus/remove-route`   — drop a conflicting sibling route.
 * - `GET|POST /dsh-opencode-go-plus/usage`      — plan quota proxy (POST forces a fresh read).
 * - `/opencode-go-plus-refresh` chat command — same full-mirror action, text output.
 * - `/opencode-go-plus-usage` chat command — quota windows as text.
 * - Browser card in Settings → Plugins (self-hosted bundle, boot-graph row).
 * - Sidebar plan-usage widget (`sidebar.footer.action`), opt-out via `showUsage`.
 *
 * Coexistence: while a `llm-pi-ai` section still configures the same route
 * key, adapter registration is refused (`DUPLICATE_ADAPTER`); the plugin logs
 * the remedy and retries, so flipping over is a config edit — and both routes
 * work in parallel meanwhile.
 */

import { randomUUID } from "node:crypto";
import { LlmError, assertUsableApiKey, credentialRef } from "@yumusb/dsh-plugin-kit/compat";
import {
	assertMutationRequest,
	createAdapterRegistrar,
	createConflictReporter,
	createSettingsBinding,
	defaultModelProvider,
	findConflictingRoutes,
	jsonResponse,
	mapLimit,
	mountClientBundle,
	probeWireCredential,
	readJsonBody,
	removeConflictingRoute,
	requireCredential as kitRequireCredential,
	resolveCredential,
	responseText,
	shortHash,
	uiLocale,
	wireBase
} from "@yumusb/dsh-plugin-kit/host-helpers";
import { Config } from "./config-schema.js";
import { catalogEntryFields, catalogIds, resolveEntry, servedEntries } from "./catalog.js";
import { MODELS_DEV_PROVIDER, fetchModelsDevCatalog } from "./modelsdev.js";
import { fetchConsoleGoUsage, fetchPlanUsage } from "./usage.js";
import { OpenCodeGoAdapter } from "./adapter.js";
import { createOAuthSessionStore } from "./oauth-store.js";
import {
	OAuthError,
	fetchWorkspaces,
	isOfficialGateway,
	oauthInferenceBase,
	pollDeviceAuthorization,
	registerOAuthClient,
	revokeOAuthTokens,
	startDeviceAuthorization
} from "./auth.js";

export { Config, WIRE_PROTOCOLS } from "./config-schema.js";

export const name = "dsh-opencode-go-plus";

/**
 * Required services. `settings` is declared because the web routes and the
 * chat command read and write this plugin's namespace through `ctx.settings`;
 * cordis refuses that access unless the service is injected. `credentials`,
 * `attachments`, and `fs` stay optional and are reached through `ctx.get`.
 */
export const inject = ["llm", "settings", "webServer", "commands"];

/** Settings namespace owned by this plugin. */
export const namespace = "dsh-opencode-go-plus";

const NS = namespace;

/**
 * @typedef {Record<string, unknown> & { id: string }} ConfiguredModel
 */

/**
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @param {string} refName
 * @returns {Promise<string>}
 */
function requireCredential(ctx, refName) {
	return kitRequireCredential(ctx, refName, NS);
}

/**
 * The auth headers one wire protocol expects. The two differ, and a gateway can
 * accept one while refusing the other, so a credential check must name which
 * protocol it tested.
 * @param {"openai-completions"|"anthropic-messages"|"openai-responses"} api
 * @param {string} apiKey
 * @param {"apiKey"|"oauth"} [kind]
 * @param {string} [orgId]
 * @returns {Record<string, string>}
 */
function authHeadersFor(api, apiKey, kind = "apiKey", orgId = "") {
	if (kind === "oauth") {
		return {
			...(api === "anthropic-messages"
				? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
				: { authorization: `Bearer ${apiKey}` }),
			...(orgId.length > 0 ? { "x-opencode-org-id": orgId } : {}),
			"x-opencode-client": "dsh-opencode-go-plus",
			"x-opencode-request": randomUUID()
		};
	}
	return api === "anthropic-messages"
		? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
		: { authorization: `Bearer ${apiKey}` };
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
	if (documented.has(id)) return fields;
	return { ...fields, ...(stored ?? {}), id, undocumented: true };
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
 *   - unreachable -> transport error, surfaced as-is
 * @param {object} input
 * @param {string} input.baseURL
 * @param {string} input.apiKey
 * @param {string} input.api
 * @param {string} input.model - a model id to name in the probe.
 * @param {number} input.timeoutMs
 * @param {"apiKey"|"oauth"} [input.kind]
 * @param {string} [input.orgId]
 * @returns {Promise<{ ok: boolean, status: number, api: string, model: string, detail: string, availability: string }>}
 */
async function probeCredential({ baseURL, apiKey, api, model, timeoutMs, kind = "apiKey", orgId = "" }) {
	return probeWireCredential({
		baseURL: kind === "oauth" ? oauthInferenceBase(baseURL, api) : baseURL,
		api,
		model,
		timeoutMs,
		headers: {
			...authHeadersFor(/** @type {any} */ (api), apiKey, kind, orgId),
			"x-opencode-session": "dsh-opencode-go-plus-credential-probe"
		}
	});
}

/**
 * Fetch the live gateway model id list with retries (TLS resets happen).
 * @param {string} url - the full listing URL.
 * @param {string} apiKey
 * @param {number} retries
 * @param {number} timeoutMs
 * @returns {Promise<string[]>}
 */
async function fetchLiveModels(url, apiKey, retries, timeoutMs) {
	/** @type {unknown} */
	let lastError = null;
	for (let attempt = 0; attempt <= retries; attempt++) {
		try {
			const res = await fetch(url, {
				headers: {
					accept: "application/json",
					// Public listing; only add auth when a legacy key exists.
					...(apiKey.length > 0 ? { authorization: `Bearer ${apiKey}` } : {})
				},
				signal: AbortSignal.timeout(timeoutMs)
			});
			if (!res.ok) {
				const body = await responseText(res).catch(() => "");
				throw new LlmError(`gateway ${res.status}: ${body.slice(0, 200)}`, "PROVIDER_ERROR", { status: res.status });
			}
			const json = await res.json();
			const data = Array.isArray(json?.data) ? json.data : null;
			if (data === null) throw new LlmError('gateway response has no "data" array', "INVALID_RESPONSE");
			const ids = data.map((entry) => entry?.id).filter((id) => typeof id === "string" && id.length > 0);
			if (ids.length === 0) throw new LlmError("gateway returned an empty model list", "INVALID_RESPONSE");
			return ids;
		} catch (error) {
			lastError = error;
			if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
		}
	}
	throw lastError instanceof Error ? lastError : new Error("fetch failed");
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
		...catalogEntryFields(id, live),
		...previous.get(id)
	}));
}

/**
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @param {Record<string, unknown>} rawConfig - loader entry config.
 */
export function apply(ctx, rawConfig = {}) {
	const { resolved, attach, updateOwnConfig } = createSettingsBinding(ctx, { ns: NS, Config, rawConfig });

	// ── live metadata (models.dev) ─────────────────────────────────────────
	// The gateway's own listing carries no capabilities, so the authoritative
	// modalities/capacities come from OpenCode's published catalog. It is
	// loaded in the background at mount and refreshed on every sync. There is
	// no offline model list: a configured entry carries its own facts.
	/** @type {Map<string, import("./modelsdev.js").ExternalEntry>} */
	let liveCatalog = new Map();
	/** @type {Promise<Map<string, import("./modelsdev.js").ExternalEntry>>|null} */
	let catalogInflight = null;
	const refreshLiveCatalog = () => {
		if (catalogInflight === null) {
			catalogInflight = fetchModelsDevCatalog(resolved().timeoutMs)
				.then((catalog) => {
					liveCatalog = catalog;
					return catalog;
				})
				.catch((error) => {
					ctx.logger.warn(`dsh-opencode-go-plus: models.dev metadata unavailable (${error instanceof Error ? error.message : String(error)}); stored entries still serve`);
					return liveCatalog;
				})
				.finally(() => {
					catalogInflight = null;
				});
		}
		return catalogInflight;
	};
	void refreshLiveCatalog();

	// ── OpenCode account sign-in (OAuth device authorization) ──────────────
	// The durable session lives in DSH credentials (grant record on 0.3,
	// credential ref on older hosts). Tokens never cross into settings or the
	// browser: the browser only sees whether an account is signed in and the
	// non-secret workspace label.
	const oauthStore = createOAuthSessionStore({ ctx, timeoutMs: () => resolved().timeoutMs });

	/**
	 * Resolve the credential one outgoing request should use. Account sign-in
	 * wins on the official gateway; a custom relay never receives an OpenCode
	 * account token, and falls back to the legacy API-key reference instead.
	 * @param {ReturnType<typeof Config>} [config]
	 * @param {{ baseURL?: string }} [options]
	 * @returns {Promise<{ kind: "oauth", apiKey: string, orgId: string, workspaceId: string, workspaceName: string } | { kind: "apiKey", apiKey: string }>}
	 */
	async function resolveAuthorization(config = resolved(), { baseURL = config.baseURL } = {}) {
		if (isOfficialGateway(baseURL)) {
			let session;
			try {
				session = await oauthStore.ensureFresh();
			} catch (error) {
				const code = error instanceof OAuthError && typeof error.code === "string"
					? error.code.toLowerCase()
					: "";
				const terminal = ["invalid_grant", "invalid_client", "unauthorized_client", "access_denied", "invalid_token", "missing_refresh_token"].includes(code);
				throw new LlmError(error instanceof Error ? error.message : String(error), terminal ? "MISSING_CREDENTIAL" : "PROVIDER_ERROR", terminal ? { status: 401 } : undefined);
			}
			if (session !== null) {
				return {
					kind: "oauth",
					apiKey: session.accessToken,
					orgId: session.orgId,
					workspaceId: session.orgId,
					workspaceName: session.orgName
				};
			}
		}
		const legacy = await resolveCredential(ctx, config.apiKeyEnv);
		if (legacy !== undefined) return { kind: "apiKey", apiKey: legacy };
		const session = await oauthStore.read();
		if (session !== null) {
			throw new LlmError(
				"OpenCode account sign-in is only sent to the official gateway https://opencode.ai — restore that gateway address or configure a legacy API key for a custom relay",
				"MISSING_CREDENTIAL"
			);
		}
		throw new LlmError(
			"not signed in to an OpenCode account — sign in from Settings → Plugins → OpenCode GO Plus",
			"MISSING_CREDENTIAL"
		);
	}

	/** Non-secret auth facts for the card. */
	async function authSummary(config = resolved()) {
		const [legacy, session] = await Promise.all([
			resolveCredential(ctx, config.apiKeyEnv),
			oauthStore.read()
		]);
		const official = isOfficialGateway(config.baseURL);
		return {
			keyConfigured: legacy !== undefined,
			signedIn: session !== null,
			workspaceId: session?.orgId ?? null,
			workspaceName: session?.orgName ?? null,
			authMode: session !== null && official ? "oauth" : legacy !== undefined ? "apiKey" : null,
			gatewayOfficial: official
		};
	}

	/**
	 * Read plan quota using whichever credential shape the active auth has:
	 * Console account sessions use Console's Go status endpoint, legacy API
	 * keys use the gateway's `/v1/usage`.
	 * @param {Awaited<ReturnType<typeof resolveAuthorization>>} auth
	 * @param {ReturnType<typeof Config>} config
	 */
	function readPlanUsage(auth, config) {
		return auth.kind === "oauth"
			? fetchConsoleGoUsage({ accessToken: auth.apiKey, orgId: auth.orgId, timeoutMs: config.timeoutMs })
			: fetchPlanUsage({ baseURL: config.baseURL, apiKey: auth.apiKey, timeoutMs: config.timeoutMs });
	}

	const adapter = new OpenCodeGoAdapter({
		options: resolved,
		resolveAuth: () => resolveAuthorization(resolved()),
		// The key ref can be renamed in settings; resolve by the passed name.
		resolveApiKey: (ref) => requireCredential(ctx, typeof ref === "string" && ref.length > 0 ? ref : resolved().apiKeyEnv),
		resolveAttachments: () => ctx.get("attachments"),
		metadata: () => liveCatalog,
		// lets the adapter await the catalog when a stored entry lacks a protocol
		loadMetadata: () => refreshLiveCatalog(),
		// read per call, so a language change reaches the picker without a restart
		locale: () => uiLocale(ctx)
	});

	// ── intentionally NOT registered as a configurable provider ────────────
	// This plugin owns its UX in Settings → Plugins instead of DSH's Models page.
	const reportConflicts = createConflictReporter(ctx, {
		ns: NS,
		servicePrefix: MODELS_DEV_PROVIDER,
		serviceLabel: "OpenCode GO"
	});
	const { onConfigChange } = createAdapterRegistrar(ctx, {
		ns: NS,
		resolved,
		adapter,
		onAfterChange: reportConflicts
	});
	reportConflicts();
	attach(onConfigChange);

	// ── web routes ─────────────────────────────────────────────────────────

	// ── account sign-in (OpenCode Console OAuth device authorization) ───────
	// The host owns registration, polling and token persistence. The browser
	// receives only the user code, the opencode.ai approval URL and workspace
	// names; device codes, access tokens and refresh tokens never leave here.
	/** @type {ReturnType<typeof setTimeout>|undefined} */
	let loginTimer;
	let loginGeneration = 0;
	let cachedClientId = "";
	/** @typedef {{ id: string, name: string }} WorkspaceOption */
	/** @typedef {{ clientId: string, accessToken: string, refreshToken: string, expiresAt: number, refreshAt: number }} PendingTokens */
	/** @type {{ state: string, clientId: string, deviceCode: string, userCode: string, url: string, interval: number, expiresAt: number, error: string|null, workspaces: WorkspaceOption[]|null, pendingTokens: PendingTokens|null, workspaceId: string|null, workspaceName: string|null }} */
	let login = {
		state: "idle",
		clientId: "",
		deviceCode: "",
		userCode: "",
		url: "",
		interval: 5,
		expiresAt: 0,
		error: null,
		workspaces: null,
		pendingTokens: null,
		workspaceId: null,
		workspaceName: null
	};
	const stopLoginTimer = () => {
		if (loginTimer !== undefined) {
			clearTimeout(loginTimer);
			loginTimer = undefined;
		}
	};
	const idleLogin = () => ({
		state: "idle",
		clientId: "",
		deviceCode: "",
		userCode: "",
		url: "",
		interval: 5,
		expiresAt: 0,
		error: null,
		workspaces: null,
		pendingTokens: null,
		workspaceId: null,
		workspaceName: null
	});
	const cancelLogin = () => {
		loginGeneration += 1;
		stopLoginTimer();
		if (login.state === "pending" || login.state === "choose_workspace") login = idleLogin();
	};
	ctx.effect(() => () => {
		loginGeneration += 1;
		stopLoginTimer();
		login.pendingTokens = null;
		login.deviceCode = "";
	}, "dsh-opencode-go-plus: sign-in timer cleanup");

	/** Everything the card may see about the sign-in: never a token or device code. */
	const loginSnapshot = () => ({
		state: login.state,
		...(login.state === "pending" || login.state === "expired" || login.state === "denied" || login.state === "error"
			? { userCode: login.userCode, url: login.url, expiresAt: login.expiresAt }
			: {}),
		...(login.state === "choose_workspace" && Array.isArray(login.workspaces) ? { workspaces: login.workspaces } : {}),
		error: login.error,
		workspaceId: login.workspaceId,
		workspaceName: login.workspaceName
	});

	const scheduleLoginPoll = (generation, delayMs) => {
		stopLoginTimer();
		loginTimer = setTimeout(() => {
			void pollLogin(generation);
		}, Math.max(1000, delayMs));
		loginTimer.unref?.();
	};

	/**
	 * Persist an approved session, replacing any previous account session.
	 * @param {{ clientId: string, accessToken: string, refreshToken: string, expiresAt: number, refreshAt: number, orgId: string, orgName: string }} session
	 */
	async function completeLogin(session) {
		const stored = {
			version: /** @type {const} */ (1),
			clientId: session.clientId,
			accessToken: session.accessToken,
			refreshToken: session.refreshToken,
			expiresAt: session.expiresAt,
			refreshAt: session.refreshAt,
			orgId: session.orgId,
			orgName: session.orgName,
			refreshedAt: Date.now()
		};
		await oauthStore.write(stored);
		cachedClientId = stored.clientId;
		loginGeneration += 1;
		stopLoginTimer();
		login = {
			...idleLogin(),
			state: "approved",
			workspaceId: stored.orgId,
			workspaceName: stored.orgName
		};
		usageCache = null;
	}

	/**
	 * One poll tick of a pending sign-in.
	 * @param {number} generation
	 */
	async function pollLogin(generation) {
		if (generation !== loginGeneration || login.state !== "pending") return;
		if (Date.now() > login.expiresAt) {
			login = { ...login, state: "expired", error: "the code ran out before it was approved — start again", deviceCode: "", pendingTokens: null };
			return;
		}
		/** @type {Awaited<ReturnType<typeof pollDeviceAuthorization>>|null} */
		let result = null;
		try {
			result = await pollDeviceAuthorization({ clientId: login.clientId, deviceCode: login.deviceCode });
		} catch {
			result = null; // a network hiccup on the way to approval is not the sign-in failing
		}
		if (generation !== loginGeneration || login.state !== "pending") return;
		if (result !== null && result.state === "approved") {
			try {
				const tokens = result.tokens;
				const pending = {
					clientId: login.clientId,
					accessToken: tokens.accessToken,
					refreshToken: tokens.refreshToken,
					expiresAt: tokens.expiresAt,
					refreshAt: tokens.refreshAt
				};
				const workspaces = tokens.orgId.length > 0
					? [{ id: tokens.orgId, name: tokens.orgId }]
					: await fetchWorkspaces({ accessToken: tokens.accessToken });
				if (generation !== loginGeneration) return;
				if (workspaces.length === 0) {
					throw new Error("this OpenCode account has no workspace — create or join one at https://opencode.ai/console first");
				}
				if (workspaces.length === 1) {
					await completeLogin({ ...pending, orgId: workspaces[0].id, orgName: workspaces[0].name });
				} else {
					// Never guess which workspace pays: the user picks explicitly.
					login = {
						...login,
						state: "choose_workspace",
						deviceCode: "",
						pendingTokens: pending,
						workspaces,
						error: null
					};
				}
			} catch (error) {
				if (generation !== loginGeneration) return;
				login = {
					...login,
					state: "error",
					error: error instanceof Error ? error.message : String(error),
					deviceCode: "",
					pendingTokens: null
				};
			}
			return;
		}
		if (result !== null && (result.state === "expired" || result.state === "denied" || result.state === "error")) {
			login = { ...login, state: result.state, error: result.error, deviceCode: "", pendingTokens: null };
			return;
		}
		if (result !== null && result.state === "pending" && result.slowDown === true) {
			login = { ...login, interval: login.interval + 5 };
		}
		scheduleLoginPoll(generation, Math.max(1, login.interval) * 1000);
	}

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/login/start",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				cancelLogin();
				const generation = loginGeneration;
				const existing = await oauthStore.read().catch(() => null);
				if (generation !== loginGeneration) {
					res.end(JSON.stringify({ ok: true, ...loginSnapshot(), ...await authSummary(resolved()) }));
					return;
				}
				let clientId = existing?.clientId || cachedClientId;
				if (clientId.length === 0) {
					clientId = (await registerOAuthClient()).clientId;
					if (generation !== loginGeneration) {
						res.end(JSON.stringify({ ok: true, ...loginSnapshot(), ...await authSummary(resolved()) }));
						return;
					}
					cachedClientId = clientId;
				}
				const device = await startDeviceAuthorization({ clientId });
				if (generation !== loginGeneration) {
					res.end(JSON.stringify({ ok: true, ...loginSnapshot(), ...await authSummary(resolved()) }));
					return;
				}
				login = {
					...idleLogin(),
					state: "pending",
					clientId,
					deviceCode: device.deviceCode,
					userCode: device.userCode,
					url: device.activationUrl,
					interval: device.interval,
					expiresAt: device.expiresAt
				};
				scheduleLoginPoll(generation, device.interval * 1000);
				res.end(JSON.stringify({ ok: true, ...loginSnapshot(), ...await authSummary(resolved()) }));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: sign-in start route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/login/status",
		handler: async (_req, res) => {
			jsonResponse(res);
			try {
				const auth = await authSummary(resolved());
				res.end(JSON.stringify({ ok: true, ...loginSnapshot(), ...auth }));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: sign-in status route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/login/cancel",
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
	}), "dsh-opencode-go-plus: sign-in cancel route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/login/workspace",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				if (login.state !== "choose_workspace" || login.pendingTokens === null || login.workspaces === null) {
					throw new Error("there is no pending workspace selection — start the sign-in again");
				}
				const body = await readJsonBody(req);
				const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId.trim() : "";
				const workspace = login.workspaces.find((candidate) => candidate.id === workspaceId);
				if (workspace === undefined) throw new Error("choose one of the workspaces returned by OpenCode Console");
				const tokens = login.pendingTokens;
				await completeLogin({
					...tokens,
					orgId: workspace.id,
					orgName: workspace.name
				});
				res.end(JSON.stringify({ ok: true, ...loginSnapshot(), ...await authSummary(resolved()) }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: sign-in workspace route");

	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/logout",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				cancelLogin();
				const session = await oauthStore.read();
				if (session !== null) {
					try {
						await revokeOAuthTokens({
							clientId: session.clientId,
							accessToken: session.accessToken,
							refreshToken: session.refreshToken
						});
					} catch (error) {
						ctx.logger.warn(`dsh-opencode-go-plus: remote sign-out revocation failed (${error instanceof Error ? error.message : String(error)}); clearing the local session anyway`);
					}
				}
				await oauthStore.remove();
				usageCache = null;
				login = idleLogin();
				res.end(JSON.stringify({ ok: true, ...loginSnapshot(), ...await authSummary(resolved()) }));
			} catch (error) {
				res.statusCode = 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: sign-out route");

	/**
	 * Last successful quota read, shared by every tab: one round-trip per
	 * `USAGE_CACHE_MS` at most. `cacheKey` fingerprints the gateway base and a
	 * digest of the resolved key, so changing either bypasses the entry instead
	 * of serving another account's numbers.
	 * @type {{ at: number, cacheKey: string, value: { ok: true, windows: Array<{ id: string, label: string, percent: number, status: string|null, resetsAt: string|null }> } }|null}
	 */
	let usageCache = null;
	/** How long one quota read is reused (the widget itself polls once a minute). */
	const USAGE_CACHE_MS = 60000;
	/** @type {{ cacheKey: string, promise: Promise<any> }|null} */
	let usageInflight = null;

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
		path: "/dsh-opencode-go-plus/models-info",
		handler: async (_req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				const served = servedEntries(config.models, config.modelSource, liveCatalog);
				// Fetch fresh metadata, not the mount-time snapshot: this payload
				// now drives the editable list, so it should not describe models
				// using a catalog read that could be hours old.
				const metadata = await refreshLiveCatalog();
				const url = `${wireBase(config.baseURL)}/models`;
				// the live listing costs one authenticated call; failure is not an
				// error here — the served set is still listed, just read-only
				/** @type {string[]|null} */
				let liveIds = null;
				let liveError = null;
				try {
					// The listing endpoint is public; avoid attaching a stale legacy
					// key (or an account token) that could turn a public read into 401.
					liveIds = await fetchLiveModels(url, "", config.retries, config.timeoutMs);
				} catch (error) {
					liveError = error instanceof Error ? error.message : String(error);
				}
				const servedIds = served.map((entry) => entry.id);
				// The catalog is the documentation of record: it is what supplies
				// a model's protocol and capabilities. A model the gateway still
				// advertises but the catalog has dropped can no longer be
				// refreshed, and in practice is on its way out — union-alpha was
				// listed by /v1/models long after the provider retired it.
				const documented = new Set(catalogIds(metadata));
				const stored = new Map(config.models.map((model) => [model.id, model]));
				const enabled = new Set(servedIds);
				// With no live list there are no candidates to offer; the served
				// set becomes the list so the card still shows something real,
				// and `liveError` tells it to say the list could not be refreshed.
				const candidateIds = liveIds === null ? servedIds : liveIds;
				const candidates = candidateIds.map((id) => {
					const fields = modelRowFields(id, stored.get(id), metadata, documented);
					return {
						...fields,
						efforts: Array.isArray(fields.efforts) && fields.reasoning === true
							? ["off", ...fields.efforts]
							: null,
						enabled: enabled.has(id)
					};
				});
				const auth = await authSummary(config);
				res.end(JSON.stringify({
					ok: true,
					provider: config.providerRoute,
					baseURL: config.baseURL,
					apiKeyEnv: config.apiKeyEnv,
					...auth,
					modelSource: config.modelSource,
					configured: served.length,
					models: servedIds,
					candidates,
					via: url,
					fromCatalog: config.modelSource !== "selected" && config.models.length === 0,
					// enabled here but no longer offered by the gateway
					...(liveIds === null ? {} : { stale: servedIds.filter((id) => !liveIds.includes(id)) }),
					// enabled here but no longer described by the catalog
					...(documented.size === 0 ? {} : { undocumented: servedIds.filter((id) => !documented.has(id)) }),
					...(liveError === null ? {} : { liveError }),
					// sibling routes on the same gateway would duplicate every shared
					// model in the picker, so surface them for one-click removal
					conflicts: findConflictingRoutes(ctx, { ns: NS, servicePrefix: MODELS_DEV_PROVIDER }),
					defaultModelProvider: defaultModelProvider(ctx)
				}));
			} catch (error) {
				res.statusCode = 500;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: models info route");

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
		path: "/dsh-opencode-go-plus/remove-route",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				const settingsNs = typeof body.settingsNs === "string" ? body.settingsNs : "";
				const settingsPath = Array.isArray(body.settingsPath) ? body.settingsPath.filter((k) => typeof k === "string") : [];
				const result = await removeConflictingRoute(ctx, {
					ns: NS,
					servicePrefix: MODELS_DEV_PROVIDER,
					serviceLabel: "OpenCode GO",
					ownRoute: resolved().providerRoute,
					settingsNs,
					settingsPath
				});
				res.end(JSON.stringify({ ok: true, ...result }));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: remove conflicting route");

	// ── connection settings (gateway baseURL + legacy API key) ─────────────
	// The card's primary credential is the account sign-in. The legacy API-key
	// write path remains accepted for scripts and older cards; existing keys
	// continue to work as a fallback when nobody is signed in.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/config",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				if (req.method !== "POST") {
					res.end(JSON.stringify({
						ok: true,
						baseURL: config.baseURL,
						apiKeyEnv: config.apiKeyEnv,
						...await authSummary(config),
						modelSource: config.modelSource,
						providerRoute: config.providerRoute,
						showUsage: config.showUsage !== false
					}));
					return;
				}
				assertMutationRequest(req);
				const body = await readJsonBody(req);
				/** @type {Record<string, unknown>} */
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
				// The sidebar widget's switch is the same setting the card renders;
				// it is saved through this route so the host (not the browser) owns
				// whether the quota endpoint is ever called.
				if (typeof body.showUsage === "boolean") patch.showUsage = body.showUsage;
				const next = Object.keys(patch).length > 0 ? await updateOwnConfig(patch) : config;
				// a changed gateway, key reference, or switch invalidates the cached
				// quota read so the next poll reflects the new configuration
				if (Object.keys(patch).length > 0) usageCache = null;
				// the key is written through the credentials seam, never settings
				if (typeof body.apiKey === "string" && body.apiKey.length > 0) {
					const ref = patch.apiKeyEnv ?? config.apiKeyEnv;
					const credentials = ctx.get("credentials");
					if (credentials === undefined) throw new Error("the credentials service is not mounted, so the key cannot be stored");
					await credentials.set(credentialRef(ref), body.apiKey.trim());
				}
					const auth = await authSummary(next);
					res.end(JSON.stringify({
					ok: true,
					baseURL: next.baseURL,
					apiKeyEnv: next.apiKeyEnv,
					...auth,
					modelSource: next.modelSource,
					showUsage: next.showUsage !== false
				}));
			} catch (error) {
				res.statusCode = 400;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: config route");

	// ── plan usage (sidebar widget) ────────────────────────────────────────
	// The quota lives on the gateway itself (`GET {base}/v1/usage`, same key as
	// inference), not in the model catalog. The key never reaches the browser:
	// this route resolves it locally, reads once per cache window, and returns
	// the normalized windows. `showUsage: false` is a hard off — the endpoint
	// answers `{ disabled: true }` and no quota request is made at all, which is
	// what makes the settings switch mean something beyond hiding pixels.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/usage",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				const config = resolved();
				if (config.showUsage !== true) {
					res.end(JSON.stringify({ ok: true, disabled: true }));
					return;
				}
				const auth = await resolveAuthorization(config);
				// The cache key carries a digest of the resolved key, never the key
				// itself; a changed account or gateway misses the entry immediately.
				const cacheKey = `${config.baseURL}\u0000${auth.kind}\u0000${auth.orgId ?? ""}\u0000${shortHash(auth.apiKey)}`;
				const now = Date.now();
				const hit = usageCache;
				// POST bypasses the cache: it is the widget's Refresh button, whose
				// whole job is a fresh read. A GET (the background poll) never costs
				// more than one gateway call per window, however many tabs are open.
				const forced = req.method === "POST";
				if (!forced && hit !== null && hit.cacheKey === cacheKey && now - hit.at < USAGE_CACHE_MS) {
					res.end(JSON.stringify({ ...hit.value, cached: true, fetchedAt: new Date(hit.at).toISOString() }));
					return;
				}
				let pending = usageInflight !== null && usageInflight.cacheKey === cacheKey ? usageInflight.promise : null;
				if (pending === null) {
					pending = readPlanUsage(auth, config)
						.then((value) => {
							usageCache = { at: Date.now(), cacheKey, value };
							return value;
						})
						.finally(() => {
							if (usageInflight !== null && usageInflight.promise === pending) usageInflight = null;
						});
					usageInflight = { cacheKey, promise: pending };
				}
				const value = await pending;
				res.end(JSON.stringify({ ...value, cached: false, fetchedAt: new Date().toISOString() }));
			} catch (error) {
				// A rejected key or a plan problem keeps its own HTTP status so the
				// widget can word it differently from a gateway outage.
				const status = /** @type {any} */ (error)?.status ?? /** @type {any} */ (error)?.failure?.status;
				res.statusCode = status === 401 || status === 403 ? status : 502;
				res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
			}
		}
	}), "dsh-opencode-go-plus: usage route");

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
		path: "/dsh-opencode-go-plus/test",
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
				// The card no longer renders a key field; an explicitly posted
				// legacy key is still accepted for API callers and tests. With no
				// draft key, use the signed-in account (or stored legacy key) for
				// the saved gateway, while respecting a draft baseURL's origin.
				const draftKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
				const auth = draftKey.length > 0
					? { kind: /** @type {const} */ ("apiKey"), apiKey: assertUsableApiKey(draftKey, NS, config.apiKeyEnv) }
					: await resolveAuthorization(config, { baseURL });
				const key = auth.apiKey;
				const live = liveCatalog;
				// one representative model per protocol in use
				const served = servedEntries(config.models, config.modelSource, live);
				const pool = served.length > 0 ? served : catalogIds(live).map((id) => ({ id }));
				/** @type {Map<string, string>} */
				const representatives = new Map();
				for (const entry of pool) {
					const api = resolveEntry(entry.id, entry, live).api;
					if (!representatives.has(api)) representatives.set(api, entry.id);
				}
				const started = Date.now();
				const checks = [];
				for (const [api, model] of representatives) {
					checks.push(await probeCredential({
						baseURL,
						apiKey: key,
						api: /** @type {any} */ (api),
						model,
						...(auth.kind === "oauth" ? { kind: "oauth", orgId: auth.orgId } : {}),
						timeoutMs: config.timeoutMs
					}));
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
	}), "dsh-opencode-go-plus: connection test route");

	// Full-mirror sync of the live list into the plugin's own model list.
	async function refreshAll() {
		const config = resolved();
		// The listing endpoint is public: no credential is needed or sent.
		const url = `${wireBase(config.baseURL)}/models`;
		const liveIds = await fetchLiveModels(url, "", config.retries, config.timeoutMs);
		// metadata first, so the written entries carry correct modalities
		const metadata = await refreshLiveCatalog();
		const models = buildModelEntries(liveIds, config.models, metadata);
		// a mirror writes an explicit list, so the source becomes `selected`
		await updateOwnConfig({ models, modelSource: "selected" });
		const oldIds = new Set(config.models.map((model) => model.id));
		return {
			total: liveIds.length,
			added: liveIds.filter((id) => !oldIds.has(id)),
			removed: [...oldIds].filter((id) => !liveIds.includes(id)),
			at: new Date().toISOString(),
			via: url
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
		path: "/dsh-opencode-go-plus/models-refresh",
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
	}), "dsh-opencode-go-plus: models refresh route");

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
		path: "/dsh-opencode-go-plus/models-check",
		handler: async (req, res) => {
			jsonResponse(res);
			try {
				assertMutationRequest(req);
				const config = resolved();
				const auth = await resolveAuthorization(config);
				const served = servedEntries(config.models, config.modelSource, liveCatalog);
				const started = Date.now();
				// one bad entry must not sink the whole check, so a model whose
				// protocol cannot even be resolved is reported, not thrown
				const checks = await mapLimit(served, 4, async (entry) => {
					try {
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
						return await probeCredential({
							baseURL: config.baseURL,
							apiKey: auth.apiKey,
							api,
							model: entry.id,
							...(auth.kind === "oauth" ? { kind: "oauth", orgId: auth.orgId } : {}),
							timeoutMs: config.timeoutMs
						});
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
	}), "dsh-opencode-go-plus: model availability route");

	// Apply exactly the user's selection: write only the picked ids. An empty
	// pick is a legal state — it disables every model.
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: "/dsh-opencode-go-plus/models-apply",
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
	}), "dsh-opencode-go-plus: models apply route");

	// ── chat command ──────────────────────────────────────────────────────
	ctx.commands.register({
		name: "opencode-go-plus-refresh",
		description: "fetch the live OpenCode GO model list into this adapter's own route (model picker updates immediately)",
		handler: async () => {
			try {
				const zh = uiLocale(ctx) === "zh";
				const result = await refreshOnce();
				const added = result.added.length;
				const removed = result.removed.length;
				const text = zh
					? `OpenCode GO 模型已同步：共 ${result.total} 个，新增 ${added} 个${removed > 0 ? `，移除 ${removed} 个` : ""}。模型选择器现在即可使用全部模型。`
					: `OpenCode GO models synced: ${result.total} total, ${added} added${removed > 0 ? `, ${removed} removed` : ""}. The model picker now offers all of them.`;
				return { kind: "success", text };
			} catch (error) {
				return { kind: "error", text: error instanceof Error ? error.message : String(error) };
			}
		}
	});

	// Same numbers as the sidebar widget, reachable from a conversation. This is
	// an explicit user action, so it reads the quota even while the widget is
	// switched off; the switch governs the background widget, not this command.
	ctx.commands.register({
		name: "opencode-go-plus-usage",
		description: "show OpenCode GO plan usage (rolling/weekly/monthly quota windows)",
		handler: async () => {
			try {
				const config = resolved();
				const auth = await resolveAuthorization(config);
				const view = await readPlanUsage(auth, config);
				const zh = uiLocale(ctx) === "zh";
				const label = (window) => {
					if (window.id === "rolling") return zh ? "滚动窗口 (5h)" : "Rolling (5h)";
					if (window.id === "weekly") return zh ? "每周窗口" : "Weekly";
					if (window.id === "monthly") return zh ? "月额度" : "Monthly";
					return window.label.length > 0 ? window.label : window.id;
				};
				const lines = [zh ? "OpenCode GO 套餐用量:" : "OpenCode GO plan usage:"];
				for (const window of view.windows) {
					const status = window.status === "ok" ? (zh ? "正常" : "ok") : (window.status ?? "");
					const resets = window.resetsAt === null
						? ""
						: zh
							? `, ${new Date(window.resetsAt).toLocaleString("zh-CN")} 重置`
							: `, resets ${new Date(window.resetsAt).toLocaleString("en-US")}`;
					lines.push(`  ${label(window)}: ${window.percent}% (${status})${resets}`);
				}
				return { kind: "success", text: lines.join("\n") };
			} catch (error) {
				return { kind: "error", text: error instanceof Error ? error.message : String(error) };
			}
		}
	});

	// ── self-host the browser bundle ───────────────────────────────────────
	mountClientBundle(ctx, {
		id: "dsh-opencode-go-plus",
		routePath: "/dsh-opencode-go-plus/client.js",
		bundleUrl: new URL("./client.js", import.meta.url)
	});
}
