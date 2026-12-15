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
 * - `GET  /dsh-opencode-go-plus/models-refresh` — full-mirror sync of the live list.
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

import { createHash, randomUUID } from "node:crypto";
import { LlmError, assertUsableApiKey, credentialRef, resolveImageAttachmentAccess } from "./dsh-compat.js";
import {
	assertMutationRequest,
	mountClientBundle,
	readJsonBody,
	requireCredential as kitRequireCredential,
	resolveCredential,
	settingsValue,
	wireBase
} from "@yumusb/dsh-plugin-kit/host-helpers";
import { Config } from "./config-schema.js";
import { catalogEntryFields, catalogIds, normalizeLocale, resolveEntry, servedEntries } from "./catalog.js";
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

/** Checked route-key spelling (also enforced by the config schema). */
const ROUTE_KEY_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * The active UI language, read from DSH's own `locale` settings namespace.
 * Absent or unknown falls back to `zh`, matching the rest of the harness.
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @returns {"zh"|"en"}
 */
function uiLocale(ctx) {
	return normalizeLocale(settingsValue(ctx, "locale")?.preference);
}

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
 * Route keys in OTHER adapters that name this same service.
 *
 * The identity of the upstream is the provider key, not its URL: `opencode-go`
 * is OpenCode GO whether it is reached through the official domain or a relay,
 * and a route that leaves `baseURL` unset still serves the full catalog. So the
 * check is "is OpenCode GO configured somewhere else", which is also the thing a
 * user can see and reason about.
 *
 * Variants count too: a route like `opencode-go-anthropic` (a second route some
 * setups add for the Anthropic-wire models) duplicates the same models, so the
 * match is by prefix rather than equality.
 * @param {string} provider
 * @returns {boolean}
 */
function namesThisService(provider) {
	return provider === MODELS_DEV_PROVIDER || provider.startsWith(`${MODELS_DEV_PROVIDER}-`);
}

/**
 * Other CONFIGURED routes that serve this same gateway.
 *
 * DSH's built-in `llm-pi-ai` adapter can serve OpenCode GO on its own route, and
 * then the model picker lists every shared model twice — once per provider.
 * Nothing detects that automatically, and a duplicate is easy to miss because
 * the two entries carry different provider labels.
 *
 * "Configured" is the key test, and it is deliberately NOT the provider
 * directory: that directory lists every provider pi-ai ships (39 of them) as
 * addable, so its presence proves nothing. What matters is whether a route key
 * exists in the section's own `providers` dict — which is also why an empty
 * profile (`opencode-go: {}`) still counts: it serves the full catalog.
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @returns {Array<{ provider: string, displayName: string, settingsNs: string, settingsPath: string[], apiKeyEnv: string|undefined, modelCount: number|null, removable: boolean }>}
 */
function findConflictingRoutes(ctx) {
	const conflicts = [];
	for (const entry of ctx.llm.listConfigurableProviders()) {
		if (entry.settingsNs === NS) continue; // this plugin's own route
		if (!namesThisService(entry.provider)) continue; // a different service
		const section = settingsValue(ctx, entry.settingsNs);
		if (section === undefined || section === null) continue;
		// walk to the profile; `undefined` means the route is not configured at
		// all (the directory also lists providers nobody has added)
		/** @type {any} */
		let profile = section;
		for (const key of entry.settingsPath) {
			profile = profile?.[key];
			if (profile === undefined || profile === null) break;
		}
		if (profile === undefined || profile === null) continue;
		conflicts.push({
			provider: entry.provider,
			displayName: entry.displayName ?? entry.provider,
			settingsNs: entry.settingsNs,
			settingsPath: [...entry.settingsPath],
			apiKeyEnv: typeof profile.apiKeyEnv === "string" ? profile.apiKeyEnv : undefined,
			// absent means the route serves the whole catalog, which the card
			// reports as "catalog-driven" rather than inventing a count
			modelCount: Array.isArray(profile.models) ? profile.models.length : null,
			// a whole-section profile has no single key to delete
			removable: entry.settingsPath.length > 0
		});
	}
	return conflicts;
}

/**
 * Tell the log about conflicting routes, once per distinct set.
 *
 * The card is the actionable surface, but a user comparing two provider entries
 * in the model picker may never open it. Logging the same finding at mount and
 * on settings changes puts it where a confused user already looks.
 * @param {import("@deepseek-ai/cordis").Context} ctx
 */
let lastReportedConflicts = "";
function reportConflicts(ctx) {
	try {
		const conflicts = findConflictingRoutes(ctx);
		const summary = conflicts.map((entry) => entry.provider).sort().join(",");
		if (summary === lastReportedConflicts) return;
		lastReportedConflicts = summary;
		if (conflicts.length === 0) return;
		ctx.logger.warn(
			`dsh-opencode-go-plus: OpenCode GO is also configured on ${conflicts.map((entry) => `"${entry.provider}" (${entry.settingsNs})`).join(", ")} — `
			+ "every shared model will appear twice in the model picker; remove that route on the plugin card under Settings → Plugins"
		);
	} catch (error) {
		// diagnostics must never break settings handling
		ctx.logger.warn(`dsh-opencode-go-plus: conflict check failed (${error instanceof Error ? error.message : String(error)})`);
	}
}

/**
 * The provider route the harness default model points at, when one is set.
 * Removing that route would make the next request fail with `NO_ADAPTER`, so the
 * removal path refuses while it still names the route being removed.
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @returns {string|undefined}
 */
function defaultModelProvider(ctx) {
	const selection = settingsValue(ctx, "agent-default-model");
	const provider = selection?.provider;
	return typeof provider === "string" && provider.length > 0 ? provider : undefined;
}

/**
 * Read a response body as text, tolerating a body that cannot be read.
 * @param {Response} res
 * @returns {Promise<string>}
 */
async function responseText(res) {
	try {
		return await res.text();
	} catch {
		return "";
	}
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
 * The endpoint path one wire protocol posts to.
 * @param {string} api
 */
function completionPath(api) {
	if (api === "anthropic-messages") return "messages";
	if (api === "openai-responses") return "responses";
	return "chat/completions";
}

/**
 * The probe body for one protocol: deliberately invalid, so the provider
 * rejects it during validation and no tokens are generated. The shape has to
 * match the protocol, or the rejection says nothing about the model.
 * @param {string} api
 * @param {string} model
 */
function probeBody(api, model) {
	return api === "openai-responses"
		? { model, max_output_tokens: 1, input: [] }
		: { model, max_tokens: 1, messages: [] };
}

/**
 * The gateway's wording when a model is advertised but no longer served.
 *
 * Deliberately narrow: only an explicit unavailability message counts, because
 * a false "this model is retired" is far more damaging than a missed one. A
 * live model answers the empty probe with a *validation* complaint instead
 * ("messages must not be empty", "Empty input messages"), which is what makes
 * the two distinguishable at all.
 */
const MODEL_UNAVAILABLE_RE = /model is unavailable|model not (?:found|available)|no such model|unknown model|model does not exist|not a valid model|unsupported model|model has been (?:removed|retired|deprecated)/i;

/**
 * What one probe says about the MODEL (as opposed to the credential).
 *
 * - `available`: the model was reached and validated the request
 * - `unavailable`: the provider says the model is gone
 * - `blocked`: a policy or region rule refuses this model for this account
 * - `unknown`: nothing could be concluded (transport failure, auth failure)
 * @param {number} status
 * @param {string} message
 * @param {boolean} credentialRejected
 * @returns {"available"|"unavailable"|"blocked"|"unknown"}
 */
function availabilityOf(status, message, credentialRejected) {
	if (MODEL_UNAVAILABLE_RE.test(message)) return "unavailable";
	// a refused credential means the model was never reached, so its state is
	// genuinely unknown rather than healthy
	if (credentialRejected || status === 0 || status === 401) return "unknown";
	if (status === 403) return "blocked";
	// 2xx, and any other 4xx, means the request reached the model's validation
	// and was refused for its SHAPE — the model itself answered
	if (status >= 200 && status < 500) return "available";
	return "unknown";
}

/**
 * Run `worker` over `items` with at most `limit` in flight, preserving order.
 *
 * Checking every enabled model means one request each; done serially that
 * turns a 20-model configuration into a minute-long wait, and firing all 20 at
 * once invites the gateway to rate-limit the check itself.
 * @template T, R
 * @param {ReadonlyArray<T>} items
 * @param {number} limit
 * @param {(item: T, index: number) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
async function mapLimit(items, limit, worker) {
	const results = new Array(items.length);
	let next = 0;
	const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
		for (;;) {
			const index = next++;
			if (index >= items.length) return;
			results[index] = await worker(items[index], index);
		}
	});
	await Promise.all(runners);
	return results;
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
	const effectiveBase = kind === "oauth" ? oauthInferenceBase(baseURL, api) : baseURL;
	const url = `${wireBase(effectiveBase)}/${completionPath(api)}`;
	let res;
	try {
		res = await fetch(url, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json",
				...authHeadersFor(api, apiKey, kind, orgId),
				"x-opencode-session": "dsh-opencode-go-plus-credential-probe"
			},
			// deliberately invalid: rejected before any token is generated
			body: JSON.stringify(probeBody(api, model)),
			signal: AbortSignal.timeout(timeoutMs)
		});
	} catch (error) {
		// no verdict: nothing was answered, so there is nothing to localize yet
		return {
			ok: false,
			status: 0,
			api,
			model,
			detail: error instanceof Error ? error.message : String(error),
			availability: "unknown"
		};
	}
	const text = await responseText(res).catch(() => "");
	/** @type {any} */
	let parsed = null;
	try { parsed = JSON.parse(text); } catch { /* non-JSON error page */ }
	const message = String(parsed?.error?.message ?? parsed?.message ?? text.slice(0, 200));
	// anything the gateway refused for a reason OTHER than auth means the key
	// passed. A 403 is deliberately NOT treated as an auth failure: this
	// gateway uses it for policy and region refusals (DataPolicyError,
	// RegionError) where the credential itself is fine, and calling those
	// "rejected" made the connection test blame a key that works.
	const authFailure = res.status === 401 || /invalid.?api.?key|autherror|unauthor|authentication/i.test(message);
	// what the probe says about the MODEL, independent of the credential: a
	// model can be advertised by /v1/models while the provider has retired it
	const availability = availabilityOf(res.status, message, authFailure);
	if (res.ok) return { ok: true, status: res.status, api, model, verdict: "accepted", detail: message, availability };
	if (authFailure) return { ok: false, status: res.status, api, model, verdict: "rejected", detail: message, availability };
	// the key passed: a 400 is the healthy outcome (the probe body is empty on
	// purpose), and a 403 is a policy or region block on that particular model
	// — a real limitation, but not a credential one, so it is reported as
	// accepted-with-a-block rather than as a rejected key
	if (res.status === 400) return { ok: true, status: res.status, api, model, verdict: "accepted", detail: message, availability };
	if (res.status === 403) return { ok: true, status: res.status, api, model, verdict: "accepted", blocked: true, detail: message, availability };
	return { ok: false, status: res.status, api, model, verdict: "rejected", detail: message, availability };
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
 * The browser-card bundle revision: a short content hash.
 * @param {string} input
 */
function shortHash(input) {
	return createHash("sha1").update(input).digest("hex").slice(0, 12);
}

/**
 * Inject one graph row into the index.html boot manifest
 * (`window.__DSH_BOOT__ = [...]`), skipping when the id is already present.
 * @param {string} html
 * @param {{ id: string, url: string, rev: string, inject?: string[], immediately?: boolean }} row
 */
function injectGraphRow(html, row) {
	const marker = "window.__DSH_BOOT__ = ";
	const start = html.indexOf(marker);
	if (start === -1) return html;
	const bodyStart = start + marker.length;
	const end = html.indexOf("</script>", bodyStart);
	if (end === -1) return html;
	let graph;
	try {
		graph = JSON.parse(html.slice(bodyStart, end).trim());
	} catch {
		return html;
	}
	if (!Array.isArray(graph)) return html;
	if (graph.some((entry) => entry !== null && typeof entry === "object" && entry.id === row.id)) return html;
	graph.push(row);
	return html.slice(0, bodyStart) + JSON.stringify(graph).replaceAll("<", "\\u003c") + html.slice(end);
}

/**
 * @param {import("@deepseek-ai/cordis").Context} ctx
 * @param {Record<string, unknown>} rawConfig - loader entry config.
 */
export function apply(ctx, rawConfig = {}) {
	// ── settings section ──────────────────────────────────────────────────
	// DSH 0.1.0 / 0.1.1 exposes Settings scopes directly. 0.1.2 through
	// 0.1.6 adds installSection(), while 0.1.7 switches to Loader Config.
	const legacySettings = typeof ctx.settings.register === "function"
		&& typeof ctx.settings.get === "function";
	const legacySectionInstaller = legacySettings
		&& typeof ctx.settings.installSection === "function";
	let directConfig = rawConfig;
	let current = () => directConfig;
	let lastRaw = /** @type {unknown} */ (undefined);
	let memoized = /** @type {ReturnType<typeof Config>|undefined} */ (undefined);
	/** Drop the memoized generation (called on every source attach/change). */
	const invalidate = () => {
		lastRaw = undefined;
		memoized = undefined;
	};
	const resolved = () => {
		const raw = current();
		if (raw === lastRaw && memoized !== undefined) return memoized;
		const next = /** @type {ReturnType<typeof Config>} */ (Config(raw));
		lastRaw = raw;
		memoized = next;
		return next;
	};
	resolved();

	// Image handle text: read-only workspace paths for the model's own
	// reference (offloaded placeholders and inline handles both use it).
	const imageAccess = (ref) => {
		const attachments = ctx.get("attachments");
		return attachments === undefined
			? undefined
			: resolveImageAttachmentAccess(attachments, (hostPath) => ctx.get("fs")?.processPathFromHostPath(hostPath), ref);
	};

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
		resolveImageAccess: imageAccess,
		metadata: () => liveCatalog,
		// lets the adapter await the catalog when a stored entry lacks a protocol
		loadMetadata: () => refreshLiveCatalog(),
		// read per call, so a language change reaches the picker without a restart
		locale: () => uiLocale(ctx)
	});

	// ── intentionally NOT registered as a configurable provider ────────────
	// DSH's own Models settings page only renders the two layouts it hardcodes
	// (`llm-deepseek`, `llm-pi-ai`); every other namespace falls to "unknown",
	// where that page substitutes a fixed note telling the user to edit
	// settings.yaml and renders NO fields at all. Listing this route there would
	// therefore show a dead entry with an unchangeable message. Instead this
	// plugin owns its UX in the Plugins settings card, which carries the same
	// controls (base URL, key, connection test, model selection).
	//
	// Nothing is lost by staying out of that directory: the chat model picker
	// reads the ADAPTER registry (`llm.listProviders` / `listModels`), never the
	// configurable-provider directory, so the route and its models stay selectable.

	// ── adapter registration (conflict-tolerant; retry on route collision) ─
	/** @type {import("@deepseek-ai/dsh-llm").AdapterRegistrationHandle|null} */
	let registration = null;
	/** @type {string|null} */
	let registeredRoute = /** @type {string|null} */ (null);
	/** The `retries` value the current registration captured, for change detection. */
	let registeredRetries = resolved().retries;
	/** @type {ReturnType<typeof setInterval>|undefined} */
	let retryTimer;
	const stopRetry = () => {
		if (retryTimer !== undefined) {
			clearInterval(retryTimer);
			retryTimer = undefined;
		}
	};
	function tryRegister() {
		const route = resolved().providerRoute;
		if (!ROUTE_KEY_RE.test(route)) return;
		if (route === registeredRoute) return;
		if (registration === null) {
			try {
				registration = ctx.llm.registerAdapter([route], adapter);
			} catch (error) {
				if (/** @type {any} */ (error)?.code !== "DUPLICATE_ADAPTER") throw error;
				if (retryTimer === undefined) {
					ctx.logger.warn(`dsh-opencode-go-plus: route "${route}" is currently owned by another adapter (llm-pi-ai?) — clear that route's configuration and restart dsh web; both routes work in parallel meanwhile; retrying every 30 s`);
					retryTimer = setInterval(function retry() {
						try {
							tryRegister();
						} catch {
							// keep retrying; the warn above explains the state
						}
					}, 30000);
					retryTimer.unref?.();
				}
				return;
			}
		} else {
			try {
				registration.replace([route]);
			} catch (error) {
				ctx.logger.error(`dsh-opencode-go-plus: keeping routes "${registeredRoute}" after a refused replace (${/** @type {any} */ (error)?.message ?? String(error)})`);
				return;
			}
		}
		registeredRoute = route;
		stopRetry();
	}
	tryRegister();

	// Model discovery is deliberately not registered: the official
	// "fetch available models" action only appears for routes listed in the
	// configurable-provider directory, which this plugin stays out of. The card
	// lists the live models itself, from its own `models-info` payload.

	// ── settings compatibility ─────────────────────────────────────────────
	// Old DSH owns a separate Settings section; new DSH owns Loader Config.
	const onConfigChange = () => {
		// re-judge every memoized resolution, as the old seam requires: a source
		// that mutates in place keeps its identity, so caching by reference alone
		// would serve stale configuration
		invalidate();
		try {
			tryRegister();
			// A duplicate is only visible to someone who opens the settings card,
			// but the symptom appears in the picker, so also log it once.
			reportConflicts(ctx);
			// The runtime captures the retry policy at registration, so a live
			// change to `retries` only takes effect through a replace.
			if (registration !== null && registeredRetries !== resolved().retries) {
				registration.replace([resolved().providerRoute]);
				registeredRetries = resolved().retries;
			}
		} catch (error) {
			ctx.logger.error("dsh-opencode-go-plus: adapter registration failed");
			ctx.logger.error(/** @type {Error} */ (error));
		}
	};
	const hooks = /** @type {any} */ ({
		setSource: (source) => {
			current = source;
			invalidate();
		},
		onChange: onConfigChange
	});
	if (legacySectionInstaller) {
		// DSH <= 0.1.6: Settings owns the user layer and pushes live snapshots
		// through installSection().
		ctx.settings.installSection(ctx, NS, Config, rawConfig, hooks);
	} else if (legacySettings) {
		// DSH 0.1.0 / 0.1.1: the same live settings contract predates the
		// installSection() convenience method. Keep the owner scope as our
		// source and observe it just as the later helper does.
		const scope = ctx.settings.register(NS, Config, { base: rawConfig });
		current = typeof scope?.get === "function"
			? () => scope.get()
			: () => ctx.settings.get(NS) ?? rawConfig;
		invalidate();
		onConfigChange();
		if (typeof scope?.watch === "function") {
			ctx.effect(() => scope.watch(onConfigChange), "dsh-opencode-go-plus: legacy settings watcher");
		}
	} else {
		// DSH >= 0.1.7: Loader Config is authoritative. The plugin ships its own
		// card, so suppress any future schema-generated duplicate page.
		if (typeof ctx.settings.configure === "function") {
			ctx.effect(() => ctx.settings.configure({ auto: false }, ctx.fiber), "dsh-opencode-go-plus: settings presentation");
		}
		onConfigChange();
	}

	/**
	 * Persist a patch to this plugin on either settings generation and return
	 * the configuration that the caller just committed.
	 *
	 * Old Settings applies the patch live. New DSH deliberately keeps these
	 * fields ordinary (so old DSH can still parse them), therefore writes go
	 * through ConfigEditor and the normal Loader/HMR lifecycle.
	 * @param {Record<string, unknown>} patch
	 */
	const updateOwnConfig = async (patch) => {
		if (legacySettings) {
			await ctx.settings.update(NS, patch);
			return resolved();
		}

		const entry = ctx.fiber?.entry;
		const editor = ctx.get("configEditor");
		if (entry !== undefined && typeof editor?.edit === "function") {
			/** @type {Record<string, unknown>|undefined} */
			let written;
			await editor.edit(entry, (raw) => {
				const base = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
				written = { ...base, ...structuredClone(patch) };
				// Match ConfigEditor's eventual validation here so the returned
				// snapshot can never claim a value the Loader would reject.
				Config(written);
				return written;
			});
			return Config(written ?? { ...resolved(), ...patch });
		}

		// Transitional host fallback: a settings implementation may have removed
		// installSection while still accepting direct namespace updates.
		if (typeof ctx.settings.update === "function") {
			const ns = ctx.fiber?.entry?.options?.id ?? NS;
			await ctx.settings.update(ns, patch);
			return Config(settingsValue(ctx, ns) ?? { ...resolved(), ...patch });
		}
		throw new Error("DSH has no writable configuration service for this plugin");
	};

	// ── web routes ─────────────────────────────────────────────────────────
	/** @param {import("http").ServerResponse} res */
	const jsonResponse = (res) => {
		res.setHeader("content-type", "application/json; charset=utf-8");
		res.setHeader("cache-control", "no-store");
	};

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
					conflicts: findConflictingRoutes(ctx),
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
				const body = await readJsonBody(req);
				const settingsNs = typeof body.settingsNs === "string" ? body.settingsNs : "";
				const settingsPath = Array.isArray(body.settingsPath) ? body.settingsPath.filter((k) => typeof k === "string") : [];
				if (settingsNs.length === 0 || settingsPath.length === 0) {
					throw new Error("settingsNs and a non-empty settingsPath are required");
				}
				if (settingsNs === NS) {
					throw new Error("this route belongs to the plugin itself; disable models on the card instead");
				}
				// the configured route must still be a real conflict, so a stale or
				// forged request cannot delete an unrelated provider
				const config = resolved();
				const conflicts = findConflictingRoutes(ctx);
				const target = conflicts.find((entry) => entry.settingsNs === settingsNs
					&& entry.settingsPath.length === settingsPath.length
					&& entry.settingsPath.every((key, index) => key === settingsPath[index]));
				if (target === undefined) {
					throw new Error("that route is not a conflicting OpenCode GO route");
				}
				// a removal that orphans the default model turns into NO_ADAPTER on
				// the next request, so refuse it and say what to do first
				const defaultProvider = defaultModelProvider(ctx);
				if (defaultProvider !== undefined && defaultProvider === target.provider) {
					throw new Error(`the default model still uses route "${target.provider}"; point the default model at "${config.providerRoute}" (or another provider) first, then remove this route`);
				}
				const descriptor = ctx.settings.describe().find((entry) => entry.ns === settingsNs);
				if (descriptor === undefined) throw new Error(`settings namespace "${settingsNs}" is not registered`);
				const user = structuredClone(descriptor.user ?? {});
				/** @type {any} */
				let parent = user;
				for (const key of settingsPath.slice(0, -1)) {
					parent = parent?.[key];
					if (parent === null || typeof parent !== "object") {
						throw new Error(`"${settingsNs}" has no user setting at ${settingsPath.join(".")} — it may come from the composition layer, which cannot be edited here`);
					}
				}
				delete parent[settingsPath[settingsPath.length - 1]];
				await ctx.settings.replace(settingsNs, user, descriptor.revision);
				res.end(JSON.stringify({
					ok: true,
					removed: { settingsNs, settingsPath, provider: target.provider },
					remaining: findConflictingRoutes(ctx)
				}));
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
				const value = await readPlanUsage(auth, config);
				usageCache = { at: Date.now(), cacheKey, value };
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
		handler: async (_req, res) => {
			jsonResponse(res);
			try {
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
		handler: async (_req, res) => {
			jsonResponse(res);
			try {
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
