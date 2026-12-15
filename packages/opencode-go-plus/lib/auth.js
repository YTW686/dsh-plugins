// @ts-check
/**
 * OpenCode Console account sign-in (OAuth device authorization).
 *
 * OpenCode publishes its Console authorization server and supports browser
 * device login for third-party clients. This plugin registers its own public
 * OAuth client through dynamic client registration, asks Console for a device
 * code, and lets the host poll until the user approves it in the browser.
 *
 *   1. POST {CONSOLE}/auth/oauth/register  -> { client_id }
 *   2. POST {CONSOLE}/auth/device/code     -> device_code, user_code, verification URI
 *   3. POST {CONSOLE}/auth/device/token    -> tokens once approved
 *   4. GET  {CONSOLE}/api/user/workspaces  -> workspaces the bearer may bill
 *
 * Access tokens must be accompanied by `x-org-id: <workspace id>` on the
 * inference gateway. Refresh tokens are single-use: every refresh rotates
 * them, and reusing an old one revokes the whole sign-in.
 *
 * The Console origin is deliberately fixed. Credentials returned by this
 * module are only ever sent to opencode.ai.
 *
 * @module dsh-opencode-go-plus/auth
 */

/** The only origin this module talks to. */
export const CONSOLE_ORIGIN = "https://opencode.ai";

/** Console API base (OAuth endpoints and the workspace listing). */
export const CONSOLE_API_BASE = `${CONSOLE_ORIGIN}/console`;

/** Display name registered for this plugin's dynamic OAuth client. */
export const OAUTH_CLIENT_NAME = "dsh-opencode-go-plus";

/** RFC 8628 device-code grant type. */
export const DEVICE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";

/** Credential reference/grant id used by older and newer DSH credentials seams. */
export const OAUTH_SESSION_REF = "OPENCODE_GO_OAUTH_SESSION";
export const OAUTH_RECORD_KEY = "dsh-opencode-go-plus/oauth";

const USER_AGENT = "dsh-opencode-go-plus";
const REQUEST_TIMEOUT_MS = 20000;
const DEFAULT_DEVICE_TTL_SECONDS = 600;
const DEFAULT_POLL_INTERVAL_SECONDS = 5;

/** @param {unknown} value */
const text = (value) => (typeof value === "string" && value.trim().length > 0 ? value.trim() : "");

/** @param {unknown} value */
function finitePositive(value) {
	const number = typeof value === "number" ? value : typeof value === "string" && value.trim().length > 0 ? Number(value) : Number.NaN;
	return Number.isFinite(number) && number > 0 ? number : undefined;
}

/**
 * Read a JSON object from a response, tolerating empty or non-JSON bodies.
 * @param {Response | {json: () => Promise<any>, text?: () => Promise<string>, ok?: boolean, status?: number}} response
 * @returns {Promise<any>}
 */
async function readJson(response) {
	if (typeof response?.text === "function") {
		const raw = await response.text().catch(() => "");
		if (raw.trim().length === 0) return {};
		try {
			const parsed = JSON.parse(raw);
			return parsed !== null && typeof parsed === "object" ? parsed : {};
		} catch {
			return {};
		}
	}
	try {
		const body = await response.json();
		return body !== null && typeof body === "object" ? body : {};
	} catch {
		return {};
	}
}

/**
 * OAuth error carrying the upstream code/status so callers can distinguish
 * "sign in again" from a transient network failure.
 */
export class OAuthError extends Error {
	/**
	 * @param {string} message
	 * @param {{ status?: number, code?: string, description?: string }} [details]
	 */
	constructor(message, { status = 0, code = "", description = "" } = {}) {
		super(message);
		this.name = "OAuthError";
		this.status = status;
		this.code = code;
		this.description = description;
	}
}

/**
 * @param {Record<string, any>} body
 * @param {number} status
 */
function oauthErrorFromBody(body, status) {
	const code = text(body?.error?.code) || text(body?.error) || text(body?._tag);
	const description = text(body?.error_description) || text(body?.error?.message) || text(body?.message) || text(body?._tag);
	const suffix = description.length > 0 ? `${status} (${description})` : String(status);
	return new OAuthError(`OpenCode Console sign-in request failed: HTTP ${suffix}`, { status, code, description });
}

/**
 * POST JSON to one Console endpoint. Network failures propagate unchanged;
 * non-2xx responses reject with an OAuthError (the device poller catches it).
 * @param {string} url
 * @param {Record<string, unknown>} payload
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} options
 */
async function postJson(url, payload, { fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
	let response;
	try {
		response = await fetchImpl(url, {
			method: "POST",
			headers: {
				accept: "application/json",
				"content-type": "application/json",
				"user-agent": USER_AGENT
			},
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(timeoutMs)
		});
	} catch (error) {
		throw new OAuthError(`could not reach OpenCode Console: ${error instanceof Error ? error.message : String(error)}`);
	}
	const body = await readJson(response);
	if (!response.ok) throw oauthErrorFromBody(body, response.status);
	return body;
}

/**
 * Register this plugin as its own public OAuth client. The returned client_id
 * is not a secret. Console only accepts authorization_code + refresh_token at
 * registration time, while its device endpoints accept that registered client
 * as well.
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, clientName?: string }} [options]
 * @returns {Promise<{ clientId: string, clientName: string }>}
 */
export async function registerOAuthClient({ fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS, clientName = OAUTH_CLIENT_NAME } = {}) {
	const body = await postJson(`${CONSOLE_API_BASE}/auth/oauth/register`, {
		client_name: clientName,
		redirect_uris: ["http://127.0.0.1:0/callback"],
		grant_types: ["authorization_code", "refresh_token"],
		response_types: ["code"],
		token_endpoint_auth_method: "none"
	}, { fetchImpl, timeoutMs });
	const clientId = text(body?.client_id);
	if (clientId.length === 0) throw new OAuthError("OpenCode Console's client registration returned no client_id");
	return { clientId, clientName: text(body?.client_name) || clientName };
}

/**
 * Validate a device-code answer into the descriptor the host poller needs.
 * The verification link is normally a path on opencode.ai; it is resolved
 * against the Console origin and rejected if it points anywhere else.
 * @param {Record<string, any>} body
 * @param {number} [now]
 * @returns {{ deviceCode: string, userCode: string, activationUrl: string, interval: number, expiresAt: number }}
 */
export function normalizeDeviceStart(body, now = Date.now()) {
	const deviceCode = text(body?.device_code);
	const userCode = text(body?.user_code);
	const link = text(body?.verification_uri_complete) || text(body?.verification_uri);
	if (deviceCode.length === 0 || userCode.length === 0) {
		throw new OAuthError("OpenCode Console returned an incomplete device authorization");
	}
	if (link.length === 0) throw new OAuthError("OpenCode Console returned no verification URL");
	let activationUrl;
	try {
		activationUrl = new URL(link, `${CONSOLE_ORIGIN}/`);
	} catch {
		throw new OAuthError("OpenCode Console returned an invalid verification URL");
	}
	if (activationUrl.protocol !== "https:" || activationUrl.origin !== CONSOLE_ORIGIN || activationUrl.username || activationUrl.password) {
		throw new OAuthError("OpenCode Console returned a verification URL outside opencode.ai");
	}
	const expiresIn = finitePositive(body?.expires_in) ?? DEFAULT_DEVICE_TTL_SECONDS;
	const interval = finitePositive(body?.interval) ?? DEFAULT_POLL_INTERVAL_SECONDS;
	return {
		deviceCode,
		userCode,
		activationUrl: activationUrl.href,
		interval: Math.max(1, interval),
		expiresAt: now + expiresIn * 1000
	};
}

/**
 * Start a device authorization using this plugin's registered client.
 * @param {{ clientId: string, fetchImpl?: typeof fetch, timeoutMs?: number, now?: number }} input
 * @returns {Promise<{ deviceCode: string, userCode: string, activationUrl: string, interval: number, expiresAt: number }>}
 */
export async function startDeviceAuthorization({ clientId, fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS, now = Date.now() }) {
	const id = text(clientId);
	if (id.length === 0) throw new OAuthError("cannot start sign-in without an OAuth client_id");
	const body = await postJson(`${CONSOLE_API_BASE}/auth/device/code`, {
		client_id: id,
		supports_org_scope: false
	}, { fetchImpl, timeoutMs });
	return normalizeDeviceStart(body, now);
}

/**
 * Validate and normalize one token response. Both tokens are required and
 * expire_in must be a positive number of seconds.
 * @param {Record<string, any>} body
 * @param {number} [now]
 * @returns {{ accessToken: string, refreshToken: string, expiresAt: number, refreshAt: number, expiresIn: number, orgId: string }}
 */
export function normalizeTokenResponse(body, now = Date.now()) {
	const accessToken = text(body?.access_token);
	const refreshToken = text(body?.refresh_token);
	const expiresIn = finitePositive(body?.expires_in);
	if (accessToken.length === 0 || refreshToken.length === 0 || expiresIn === undefined) {
		throw new OAuthError("OpenCode Console returned invalid sign-in tokens");
	}
	const lifetimeMs = expiresIn * 1000;
	const expiresAt = now + lifetimeMs;
	// Refresh a little early so a token cannot expire between the check and
	// the request. Short-lived tokens refresh at half their lifetime.
	const skewMs = Math.min(5 * 60_000, Math.floor(lifetimeMs / 2));
	return {
		accessToken,
		refreshToken,
		expiresIn,
		expiresAt,
		refreshAt: expiresAt - skewMs,
		orgId: text(body?.org_id)
	};
}

/**
 * Poll a device authorization once.
 *
 * `authorization_pending` (or an empty 400/429 body, which Console has also
 * been observed to return) stays pending. `slow_down` stays pending and asks
 * the caller to add five seconds. `access_denied` / `expired_token` are
 * terminal. Any other OAuth error is terminal and reported as `error`.
 * Network failures propagate so the host can retry the poll.
 * @param {{ clientId: string, deviceCode: string }} device
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, now?: number }} [options]
 * @returns {Promise<{ state: "pending", slowDown?: boolean } | { state: "approved", tokens: ReturnType<typeof normalizeTokenResponse> } | { state: "expired"|"denied"|"error", error: string }>}
 */
export async function pollDeviceAuthorization(device, { fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS, now = Date.now() } = {}) {
	let response;
	try {
		response = await fetchImpl(`${CONSOLE_API_BASE}/auth/device/token`, {
			method: "POST",
			headers: {
				accept: "application/json",
				"content-type": "application/json",
				"user-agent": USER_AGENT
			},
			body: JSON.stringify({
				client_id: device.clientId,
				grant_type: DEVICE_GRANT_TYPE,
				device_code: device.deviceCode
			}),
			signal: AbortSignal.timeout(timeoutMs)
		});
	} catch (error) {
		throw new OAuthError(`could not reach OpenCode Console: ${error instanceof Error ? error.message : String(error)}`);
	}
	const body = await readJson(response);
	if (response.ok) {
		if (text(body?.access_token).length > 0) {
			try {
				return { state: "approved", tokens: normalizeTokenResponse(body, now) };
			} catch (error) {
				return { state: "error", error: error instanceof Error ? error.message : String(error) };
			}
		}
		return { state: "error", error: "OpenCode Console returned a token response without an access token" };
	}
	const code = (text(body?.error?.code) || text(body?.error) || text(body?._tag)).toLowerCase();
	const detail = text(body?.error_description) || text(body?.error?.message) || text(body?.message) || text(body?._tag);
	if (code === "authorization_pending" || (detail.toLowerCase() === "authorization_pending")) return { state: "pending" };
	if (code === "slow_down") return { state: "pending", slowDown: true };
	if (response.status === 429 || ((response.status === 400 || response.status === 429) && code.length === 0 && detail.length === 0)) {
		return { state: "pending", ...(response.status === 429 ? { slowDown: true } : {}) };
	}
	if (code === "access_denied") {
		return { state: "denied", error: "the OpenCode account sign-in was denied in the browser" };
	}
	if (code === "expired_token" || (response.status === 400 && code === "invalid_grant" && /expired/i.test(detail))) {
		return { state: "expired", error: "the sign-in code expired before it was approved — start again" };
	}
	const why = detail || code || `HTTP ${response.status}`;
	return { state: "error", error: `OpenCode Console rejected the sign-in poll (${response.status}): ${why}` };
}

/**
 * Exchange a single-use refresh token for a fresh token pair.
 * @param {{ clientId: string, refreshToken: string, fetchImpl?: typeof fetch, timeoutMs?: number, now?: number }} input
 * @returns {Promise<ReturnType<typeof normalizeTokenResponse>>}
 */
export async function refreshOAuthTokens({ clientId, refreshToken, fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS, now = Date.now() }) {
	const refresh = text(refreshToken);
	if (refresh.length === 0) {
		throw new OAuthError("OpenCode account sign-in has no refresh token — sign in again from the plugin card", { code: "missing_refresh_token" });
	}
	let body;
	try {
		body = await postJson(`${CONSOLE_API_BASE}/auth/device/token`, {
			client_id: text(clientId),
			grant_type: "refresh_token",
			refresh_token: refresh
		}, { fetchImpl, timeoutMs });
	} catch (error) {
		if (error instanceof OAuthError) {
			const terminal = ["invalid_grant", "invalid_client", "unauthorized_client", "access_denied", "invalid_token"].includes(error.code.toLowerCase());
			if (terminal) {
				throw new OAuthError(
					"OpenCode account sign-in is no longer valid — sign in again from the Settings → Plugins → OpenCode GO Plus card",
					{ status: error.status, code: error.code, description: error.description }
				);
			}
		}
		throw error;
	}
	// Some servers omit refresh_token on a refresh to mean "unchanged". Keep
	// the presented token in that case; when a new one is returned it replaces
	// the old one and is persisted by the caller before the old one is lost.
	return normalizeTokenResponse({ ...body, refresh_token: text(body?.refresh_token) || refresh }, now);
}

/**
 * List the Console workspaces the access token can use. Accepts the raw array
 * the service returns and an object-wrapped list, normalizing both to
 * `{ id, name }`.
 * @param {{ accessToken: string, fetchImpl?: typeof fetch, timeoutMs?: number }} input
 * @returns {Promise<Array<{ id: string, name: string }>>}
 */
export async function fetchWorkspaces({ accessToken, fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS }) {
	let response;
	try {
		response = await fetchImpl(`${CONSOLE_API_BASE}/api/user/workspaces`, {
			headers: {
				accept: "application/json",
				authorization: `Bearer ${text(accessToken)}`,
				"user-agent": USER_AGENT
			},
			signal: AbortSignal.timeout(timeoutMs)
		});
	} catch (error) {
		throw new OAuthError(`could not read OpenCode workspaces: ${error instanceof Error ? error.message : String(error)}`);
	}
	const body = await readJson(response);
	if (!response.ok) {
		throw new OAuthError(
			response.status === 401
				? "OpenCode Console did not accept the new sign-in token"
				: `OpenCode Console workspace lookup failed (HTTP ${response.status})`,
			{ status: response.status }
		);
	}
	const raw = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : Array.isArray(body?.workspaces) ? body.workspaces : null;
	if (raw === null) throw new OAuthError("OpenCode Console returned an invalid workspace list");
	/** @type {Array<{ id: string, name: string }>} */
	const workspaces = [];
	const seen = new Set();
	for (const entry of raw) {
		if (entry === null || typeof entry !== "object") continue;
		const id = text(entry.id);
		if (id.length === 0 || seen.has(id)) continue;
		seen.add(id);
		workspaces.push({ id, name: text(entry.name) || id });
	}
	return workspaces;
}

/**
 * Best-effort revocation of both tokens on logout.
 * @param {{ clientId: string, accessToken?: string, refreshToken?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} input
 */
export async function revokeOAuthTokens({ clientId, accessToken, refreshToken, fetchImpl = fetch, timeoutMs = 10000 }) {
	const tokens = [text(accessToken), text(refreshToken)].filter((token, index, all) => token.length > 0 && all.indexOf(token) === index);
	/** @type {unknown} */
	let firstError = null;
	for (const token of tokens) {
		try {
			await postJson(`${CONSOLE_API_BASE}/auth/oauth/revoke`, { token, client_id: text(clientId) }, { fetchImpl, timeoutMs });
		} catch (error) {
			if (firstError === null) firstError = error;
		}
	}
	if (firstError !== null) throw firstError;
}

/**
 * Validate a persisted OAuth session payload. A corrupt record degrades to
 * "not signed in", never to a startup failure.
 * @param {unknown} value
 * @returns {{ version: 1, clientId: string, accessToken: string, refreshToken: string, expiresAt: number, refreshAt: number, orgId: string, orgName: string, refreshedAt: number|null } | null}
 */
export function normalizeOAuthSession(value) {
	let source = value;
	if (typeof source === "string") {
		try {
			source = JSON.parse(source);
		} catch {
			return null;
		}
	}
	if (source === null || typeof source !== "object" || Array.isArray(source)) return null;
	const record = /** @type {Record<string, any>} */ (source);
	const clientId = text(record.clientId);
	const accessToken = text(record.accessToken);
	const refreshToken = text(record.refreshToken);
	const orgId = text(record.orgId);
	const expiresAt = Number(record.expiresAt);
	const refreshAt = Number(record.refreshAt);
	if (clientId.length === 0 || accessToken.length === 0 || refreshToken.length === 0 || orgId.length === 0) return null;
	if (!Number.isFinite(expiresAt) || expiresAt <= 0) return null;
	return {
		version: 1,
		clientId,
		accessToken,
		refreshToken,
		expiresAt,
		refreshAt: Number.isFinite(refreshAt) && refreshAt > 0 ? refreshAt : Math.max(0, expiresAt - 5 * 60_000),
		orgId,
		orgName: text(record.orgName) || orgId,
		refreshedAt: Number.isFinite(Number(record.refreshedAt)) ? Number(record.refreshedAt) : null
	};
}

/**
 * Whether an inference base URL belongs to the official OpenCode gateway.
 * Account tokens are never attached to any other origin (a custom relay).
 * @param {unknown} baseURL
 */
export function isOfficialGateway(baseURL) {
	if (typeof baseURL !== "string" || baseURL.trim().length === 0) return false;
	try {
		const url = new URL(baseURL.trim());
		return url.protocol === "https:" && url.origin === CONSOLE_ORIGIN && !url.username && !url.password;
	} catch {
		return false;
	}
}

/**
 * Canonical inference base for an OpenCode account session.
 *
 * Console access tokens are accepted on the protocol-specific
 * `/inference/go/*` routes, not on the legacy `/zen/go/v1/messages` route
 * (which answers "OpenCode Go requires an API key" for a Bearer session
 * token). Both the old default base and the new documented base normalize to:
 *
 *   anthropic-messages  -> https://opencode.ai/inference/go/anthropic
 *   OpenAI wire APIs    -> https://opencode.ai/inference/go/openai/v1
 *
 * Legacy API-key calls keep using the configured base unchanged.
 * @param {string} baseURL
 * @param {"openai-completions"|"anthropic-messages"|"openai-responses"} api
 */
export function oauthInferenceBase(baseURL, api) {
	const fallback = String(baseURL ?? "").trim().replace(/\/+$/, "");
	let url;
	try {
		url = new URL(fallback);
	} catch {
		return fallback;
	}
	if (url.protocol !== "https:" || url.origin !== CONSOLE_ORIGIN || url.username || url.password) return fallback;
	const normalized = url.pathname.replace(/\/+$/, "").replace(/\/v\d+$/, "");
	if (normalized !== "/zen/go" && normalized !== "/inference/go") return fallback;
	return api === "anthropic-messages"
		? `${CONSOLE_ORIGIN}/inference/go/anthropic`
		: `${CONSOLE_ORIGIN}/inference/go/openai/v1`;
}
