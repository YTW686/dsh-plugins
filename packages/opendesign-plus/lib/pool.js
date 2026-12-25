// @ts-check
/**
 * Account-pool routing policy and the first-output-block failover loop.
 *
 * Selection is deliberately deterministic: array order is priority, sessions
 * stick to one account, and an account is skipped when its cached quota says a
 * window is exhausted or when a recent failure put it in cooldown. Manual mode
 * never fails over: the user chose which plan to spend.
 *
 * Failover is allowed only until the first non-usage/non-finish chunk is
 * yielded. Once text, reasoning or a tool-call delta has left the adapter, a
 * second account could only splice two completions together, so the failure is
 * surfaced instead.
 *
 * @module dsh-opendesign-plus/pool
 */

export const ROUTING_MODES = Object.freeze(["auto", "manual"]);

const AUTH_CODES = new Set(["AUTH", "MISSING_CREDENTIAL", "INVALID_CREDENTIAL", "ACCOUNT_SIGN_IN_REQUIRED", "ACCOUNT_TOKEN_INVALID"]);
const QUOTA_CODES = new Set(["QUOTA", "ACCOUNT_QUOTA", "QUOTA_EXCEEDED", "INSUFFICIENT_QUOTA", "INSUFFICIENT_CREDITS", "INSUFFICIENT_BALANCE"]);
const RATE_CODES = new Set(["RATE_LIMIT", "RATE_LIMITED", "TOO_MANY_REQUESTS"]);
const MODEL_CODES = new Set(["FORBIDDEN", "MODEL_UNSUPPORTED", "UNKNOWN_MODEL", "MODEL_NOT_IN_PLAN", "NOT_IN_PLAN", "MODEL_UNAVAILABLE"]);
const TERMINAL_CODES = new Set([
	"INVALID_REQUEST",
	"CONTEXT_WINDOW_EXCEEDED",
	"ABORTED",
	"DATA_POLICY",
	"CLIENT_UPGRADE_REQUIRED",
	"UNSUPPORTED_CONTENT",
	"UNSUPPORTED_OPTION",
	"UNSUPPORTED_REASONING_EFFORT",
	"IMAGE_OFFLOAD_REQUIRED",
	"REQUEST_HEADERS",
	"REQUEST_EXTENSION"
]);

const MINUTE = 60_000;

/** @param {unknown} error */
export function failureCodeOf(error) {
	const value = /** @type {any} */ (error);
	const code = value?.failure?.code ?? value?.code ?? value?.cause?.code;
	return typeof code === "string" && code.length > 0 ? code : "UNKNOWN";
}

/** @param {unknown} error */
export function failureMessageOf(error) {
	if (error instanceof Error) return error.message;
	if (typeof error === "string") return error;
	try {
		return String(error);
	} catch {
		return "unknown error";
	}
}

/**
 * Turn a provider failure into a pool decision. `scope: "request"` failures
 * would repeat identically on every account (bad request, context overflow,
 * user abort) and must never trigger failover.
 * @param {{ code?: unknown, message?: unknown }} failure
 * @returns {{ code: string, message: string, kind: "auth"|"quota"|"rate"|"model"|"transient"|"terminal", scope: "account"|"model"|"request", cooldownMs: number, terminal: boolean }}
 */
export function classifyFailure({ code, message } = {}) {
	const normalized = String(code ?? "UNKNOWN").trim().toUpperCase() || "UNKNOWN";
	const text = String(message ?? "");
	const result = (kind, scope, cooldownMs) => ({
		code: normalized,
		message: text,
		kind,
		scope,
		cooldownMs,
		terminal: scope === "request"
	});
	if (TERMINAL_CODES.has(normalized)) return result("terminal", "request", 0);
	if (AUTH_CODES.has(normalized)) return result("auth", "account", 5 * MINUTE);
	if (QUOTA_CODES.has(normalized)) return result("quota", "account", 5 * MINUTE);
	if (RATE_CODES.has(normalized)) return result("rate", "account", MINUTE);
	if (MODEL_CODES.has(normalized)) return result("model", "model", 5 * MINUTE);
	if (!["UNKNOWN", "PI_AI_ERROR"].includes(normalized)) return result("transient", "account", 15_000);
	// Thrown errors from a transport or the SDK may arrive without a harness
	// code; use conservative wording checks only for that uncoded case.
	if (/insufficient[\s_-]+(?:quota|balance|credits?)|quota[\s_-]+(?:exceeded|exhausted|reached)|out of (?:credits?|balance)|credit(?:s)? (?:exhausted|depleted)/i.test(text)) return result("quota", "account", 5 * MINUTE);
	if (/missing_api_key|missing or invalid authorization|invalid api key|authentication_error|\b401\b/i.test(text)) return result("auth", "account", 5 * MINUTE);
	if (/rate.?limit|\b429\b/i.test(text)) return result("rate", "account", MINUTE);
	if (/model (?:is unavailable|not found|does not exist|not in (?:your|the) plan)|not available on (?:your|the) plan|unknown model|unsupported model|permission_error|\b403\b/i.test(text)) return result("model", "model", 5 * MINUTE);
	if (/context (?:length|window)|maximum context|too many tokens|\b400\b|invalid.?request|invalid.?parameter/i.test(text)) return result("terminal", "request", 0);
	return result("transient", "account", 15_000);
}

/** A normalised quota snapshot is exhausted when any reported window has no credits left. */
export function quotaExhausted(quota) {
	if (quota === null || typeof quota !== "object" || quota.ok !== true || !Array.isArray(quota.windows)) return false;
	return quota.windows.some((window) => {
		const remaining = Number(window?.remaining);
		return Number.isFinite(remaining) && remaining <= 0;
	});
}

/**
 * @param {{ now?: () => number, maxSessions?: number }} [options]
 */
export function createAccountPool({ now = Date.now, maxSessions = 2000 } = {}) {
	/** @type {Map<string, Map<string, { code: string, message: string, kind: string, until: number }>>} */
	const health = new Map();
	/** @type {Map<string, string>} */
	const bindings = new Map();

	const accountHealth = (accountId) => {
		let map = health.get(accountId);
		if (map === undefined) {
			map = new Map();
			health.set(accountId, map);
		}
		return map;
	};

	/**
	 * Record one failed attempt and return the classification that drove it.
	 * @param {string} accountId
	 * @param {{ code?: unknown, message?: unknown }} failure
	 * @param {{ model?: string }} [context]
	 */
	const reportFailure = (accountId, failure, { model = "" } = {}) => {
		const classified = classifyFailure(failure);
		if (classified.terminal) return { ...classified, recorded: false };
		const modelScoped = classified.scope === "model" && typeof model === "string" && model.length > 0;
		const key = modelScoped ? `model:${model}` : "*";
		accountHealth(accountId).set(key, {
			code: classified.code,
			message: classified.message,
			kind: classified.kind,
			until: now() + classified.cooldownMs
		});
		return { ...classified, recorded: true, key };
	};

	/**
	 * A success clears the account-wide cooldown and the same model's cooldown;
	 * other models' plan restrictions stay recorded.
	 * @param {string} accountId
	 * @param {string} [model]
	 */
	const reportSuccess = (accountId, model = "") => {
		const map = health.get(accountId);
		if (map === undefined) return;
		map.delete("*");
		if (typeof model === "string" && model.length > 0) map.delete(`model:${model}`);
		if (map.size === 0) health.delete(accountId);
	};

	/**
	 * @param {string} accountId
	 * @param {{ model?: string }} [context]
	 * @returns {{ unavailable: boolean, code?: string, kind?: string, message?: string, until?: number, scope?: "account"|"model" }}
	 */
	const healthOf = (accountId, { model = "" } = {}) => {
		const map = health.get(accountId);
		if (map === undefined) return { unavailable: false };
		const at = now();
		for (const key of ["*", typeof model === "string" && model.length > 0 ? `model:${model}` : null]) {
			if (key === null) continue;
			const entry = map.get(key);
			if (entry === undefined) continue;
			if (entry.until > at) {
				return { unavailable: true, ...entry, scope: key === "*" ? "account" : "model" };
			}
			map.delete(key);
		}
		if (map.size === 0) health.delete(accountId);
		return { unavailable: false };
	};

	/** Clear cooldowns after re-auth, re-enable, reset-card use or a manual retry. */
	const reset = (accountId) => {
		health.delete(accountId);
	};

	/** Forget an account entirely, including every session bound to it. */
	const forget = (accountId) => {
		health.delete(accountId);
		for (const [sessionId, bound] of bindings) {
			if (bound === accountId) bindings.delete(sessionId);
		}
	};

	/** @param {string} sessionId */
	const boundAccount = (sessionId) => bindings.get(String(sessionId));

	/** @param {string} sessionId @param {string} accountId */
	const bind = (sessionId, accountId) => {
		if (sessionId === undefined || sessionId === null || String(sessionId).length === 0) return;
		const key = String(sessionId);
		if (bindings.has(key)) bindings.delete(key);
		bindings.set(key, accountId);
		while (bindings.size > maxSessions) {
			const oldest = bindings.keys().next().value;
			if (oldest === undefined) break;
			bindings.delete(oldest);
		}
	};

	/**
	 * Ordered accounts to try for one request. The first entry is the chosen
	 * account; the rest are failover candidates in priority order.
	 * @param {{ accounts: ReadonlyArray<Record<string, any>>, mode?: string, activeAccountId?: string, sessionId?: unknown, model?: string, quotas?: Map<string, any>, eligibleIds?: Set<string>|ReadonlyArray<string>|null }} input
	 * @returns {Array<Record<string, any>>}
	 */
	const candidates = ({ accounts, mode = "auto", activeAccountId = "", sessionId, model = "", quotas = new Map(), eligibleIds = null }) => {
		const enabled = (Array.isArray(accounts) ? accounts : []).filter((account) => account !== null && typeof account === "object" && account.enabled !== false);
		if (mode === "manual") {
			const chosen = activeAccountId
				? enabled.find((account) => account.id === activeAccountId)
				: enabled[0];
			return chosen === undefined ? [] : [chosen];
		}
		const allowed = eligibleIds instanceof Set ? eligibleIds : Array.isArray(eligibleIds) ? new Set(eligibleIds) : null;
		const eligible = enabled.filter((account) => {
			if (allowed !== null && !allowed.has(account.id)) return false;
			if (healthOf(account.id, { model }).unavailable) return false;
			if (quotaExhausted(quotas.get(account.id))) return false;
			return true;
		});
		if (eligible.length === 0) return [];
		const stickyId = sessionId !== undefined && sessionId !== null ? boundAccount(sessionId) : undefined;
		const chosen = eligible.find((account) => account.id === stickyId) ?? eligible[0];
		bind(sessionId, chosen.id);
		return [chosen, ...eligible.filter((account) => account.id !== chosen.id)];
	};

	return {
		candidates,
		reportFailure,
		reportSuccess,
		healthOf,
		reset,
		forget,
		boundAccount,
		bind,
		/** Test/diagnostics view; never contains credentials. */
		snapshot: () => ({ health: new Map([...health].map(([id, map]) => [id, new Map(map)])), bindings: new Map(bindings) })
	};
}

/**
 * Drive one request across the ordered candidates with failover confined to the
 * pre-output phase.
 * @param {object} input
 * @param {Array<Record<string, any>>} input.candidates
 * @param {"auto"|"manual"|string} [input.mode]
 * @param {(account: Record<string, any>) => AsyncIterable<any>} input.attempt
 * @param {ReturnType<typeof createAccountPool>} [input.pool]
 * @param {string} [input.model]
 * @param {AbortSignal} [input.signal]
 * @param {{ warn?: (message: string) => void }} [input.logger]
 */
export async function* streamWithFailover({ candidates, mode = "auto", attempt, pool, model = "", signal, logger }) {
	if (!Array.isArray(candidates) || candidates.length === 0) {
		throw Object.assign(new Error("no OpenDesign account is available for this request — sign in or enable an account, or check its quota"), { code: "MISSING_CREDENTIAL" });
	}
	/** @type {unknown} */
	let lastError = null;
	/** @type {any[]|null} */
	let lastInBand = null;
	const aborted = () => Object.assign(new Error("OpenDesign request aborted"), { code: "ABORTED" });
	for (let index = 0; index < candidates.length; index += 1) {
		const account = candidates[index];
		if (index > 0 && signal?.aborted) throw aborted();
		let committed = false;
		/** @type {any[]} */
		let buffered = [];
		let failed = false;
		/** @type {{ code: string, message: string }|null} */
		let failure = null;
		/** @type {any[]|null} */
		let inBand = null;
		try {
			for await (const chunk of attempt(account)) {
				if (!committed) {
					if (chunk?.type === "usage") {
						buffered.push(chunk);
						continue;
					}
					if (chunk?.type === "finish") {
						const reason = chunk.reason;
						if (reason?.kind === "error") {
							failure = {
								code: typeof reason.failure?.code === "string" ? reason.failure.code : "UNKNOWN",
								message: typeof reason.failure?.message === "string" ? reason.failure.message : "OpenDesign request failed"
							};
							failed = true;
							inBand = [...buffered, chunk];
							break;
						}
						for (const held of buffered) yield held;
						buffered = [];
						yield chunk;
						pool?.reportSuccess(account.id, model);
						return;
					}
					committed = true;
					for (const held of buffered) yield held;
					buffered = [];
					yield chunk;
					continue;
				}
				if (chunk?.type === "finish" && chunk.reason?.kind === "error") {
					pool?.reportFailure(account.id, {
						code: typeof chunk.reason.failure?.code === "string" ? chunk.reason.failure.code : "UNKNOWN",
						message: typeof chunk.reason.failure?.message === "string" ? chunk.reason.failure.message : "OpenDesign request failed"
					}, { model });
				}
				yield chunk;
				if (chunk?.type === "finish") {
					if (chunk.reason?.kind !== "error") pool?.reportSuccess(account.id, model);
					return;
				}
			}
			if (committed) {
				// The wire generator normally throws STREAM_CLOSED instead of ending
				// silently; if a custom iterator ends after output, never replay it.
				return;
			}
			if (failed && failure !== null) {
				const classified = pool ? pool.reportFailure(account.id, failure, { model }) : classifyFailure(failure);
				lastInBand = inBand;
				if (classified.terminal || mode !== "auto") {
					for (const chunk of inBand ?? []) yield chunk;
					return;
				}
				if (logger?.warn && index < candidates.length - 1) {
					logger.warn(`dsh-opendesign-plus: account ${account.id} failed before output (${classified.code}); trying the next account`);
				}
				continue;
			}
			// Ended without a finish chunk and without any output: treat like a
			// closed stream so the next account may still answer.
			const closed = { code: "STREAM_CLOSED", message: "OpenDesign stream ended without a finish chunk" };
			const classified = pool ? pool.reportFailure(account.id, closed, { model }) : classifyFailure(closed);
			lastError = Object.assign(new Error(closed.message), { code: closed.code });
			lastInBand = null;
			if (classified.terminal || mode !== "auto") throw lastError;
			continue;
		} catch (error) {
			if (committed) {
				pool?.reportFailure(account.id, { code: failureCodeOf(error), message: failureMessageOf(error) }, { model });
				throw error;
			}
			if (signal?.aborted) throw error;
			const detail = { code: failureCodeOf(error), message: failureMessageOf(error) };
			const classified = pool ? pool.reportFailure(account.id, detail, { model }) : classifyFailure(detail);
			lastError = error instanceof Error ? error : Object.assign(new Error(detail.message), { code: detail.code });
			lastInBand = null;
			if (classified.terminal || mode !== "auto") throw lastError;
			if (logger?.warn && index < candidates.length - 1) {
				logger.warn(`dsh-opendesign-plus: account ${account.id} failed before output (${classified.code}); trying the next account`);
			}
			continue;
		}
	}
	if (lastInBand !== null) {
		// Every candidate answered in-band with an error before output. Relay the
		// last provider finish unchanged so the harness sees the real failure.
		for (const chunk of lastInBand) yield chunk;
		return;
	}
	if (lastError !== null) throw lastError;
	throw Object.assign(new Error("no OpenDesign account is available for this request"), { code: "MISSING_CREDENTIAL" });
}
