// @ts-check
/**
 * Durable storage and single-flight refresh for the OpenCode OAuth session.
 *
 * DSH 0.3 exposes opaque credential grant records with a cross-process
 * read-modify-write lock. When that seam is available the whole session lives
 * in one `GrantRecord`, and a refresh happens inside `modifyRecord` so two
 * processes can never rotate the same single-use refresh token twice.
 *
 * Older DSH hosts only expose credential references (`resolve`/`set`/`unset`),
 * so the same session is stored as JSON in `OPENCODE_GO_OAUTH_SESSION` and
 * refreshes are single-flight within this host process.
 *
 * @module dsh-opencode-go-plus/oauth-store
 */

import { credentialRef } from "@yumusb/dsh-plugin-kit/compat";
import { OAUTH_RECORD_KEY, OAUTH_SESSION_REF, normalizeOAuthSession, refreshOAuthTokens } from "./auth.js";

/**
 * @typedef {NonNullable<ReturnType<typeof normalizeOAuthSession>>} OAuthSession
 */

/**
 * @param {object} dependencies
 * @param {any} dependencies.ctx - Cordis context; `credentials` is looked up lazily.
 * @param {() => number} [dependencies.timeoutMs]
 * @param {typeof fetch} [dependencies.fetchImpl]
 * @param {() => number} [dependencies.now]
 */
export function createOAuthSessionStore({ ctx, timeoutMs = () => 15000, fetchImpl = fetch, now = () => Date.now() }) {
	const credentials = () => ctx.get("credentials");
	const recordBacked = () => {
		const service = credentials();
		return service !== undefined
			&& typeof service.readRecord === "function"
			&& typeof service.modifyRecord === "function"
			&& typeof service.deleteRecord === "function";
	};

	/** In-process revision, used to stop a slow fallback refresh from resurrecting a signed-out session. */
	let revision = 0;
	/** @type {Promise<OAuthSession|null>|null} */
	let refreshInflight = null;

	/**
	 * Refresh one session snapshot, preserving identity and workspace binding.
	 * @param {OAuthSession} current
	 * @returns {Promise<OAuthSession>}
	 */
	async function refresh(current) {
		const tokens = await refreshOAuthTokens({
			clientId: current.clientId,
			refreshToken: current.refreshToken,
			timeoutMs: timeoutMs(),
			fetchImpl,
			now: now()
		});
		return {
			...current,
			accessToken: tokens.accessToken,
			refreshToken: tokens.refreshToken,
			expiresAt: tokens.expiresAt,
			refreshAt: tokens.refreshAt,
			refreshedAt: now()
		};
	}

	/**
	 * Read the persisted session without refreshing it.
	 * @returns {Promise<OAuthSession|null>}
	 */
	async function read() {
		const service = credentials();
		if (service === undefined) return null;
		if (recordBacked()) {
			const record = await service.readRecord(OAUTH_RECORD_KEY);
			return record?.kind === "grant" ? normalizeOAuthSession(record.payload) : null;
		}
		if (typeof service.resolve !== "function") return null;
		const hit = await service.resolve(credentialRef(OAUTH_SESSION_REF));
		const raw = /** @type {any} */ (hit)?.value;
		return typeof raw === "string" && raw.length > 0 ? normalizeOAuthSession(raw) : null;
	}

	/**
	 * Persist a complete session, replacing any previous sign-in.
	 * @param {OAuthSession} session
	 */
	async function write(session) {
		const service = credentials();
		if (service === undefined) throw new Error("the credentials service is not mounted, so the sign-in cannot be stored");
		revision += 1;
		if (recordBacked()) {
			await service.modifyRecord(OAUTH_RECORD_KEY, async () => ({ kind: "grant", payload: session }));
			return;
		}
		if (typeof service.set !== "function") throw new Error("the DSH credentials service cannot store sign-in credentials");
		await service.set(credentialRef(OAUTH_SESSION_REF), JSON.stringify(session));
	}

	/** Remove the local session. Best-effort callers handle revocation separately. */
	async function remove() {
		const service = credentials();
		if (service === undefined) return;
		revision += 1;
		if (recordBacked()) {
			await service.deleteRecord(OAUTH_RECORD_KEY);
			return;
		}
		if (typeof service.unset === "function") {
			await service.unset(credentialRef(OAUTH_SESSION_REF));
			return;
		}
		// Old hosts without unset: overwrite with an inert value our parser
		// treats as signed out. No token remains in the store.
		if (typeof service.set === "function") await service.set(credentialRef(OAUTH_SESSION_REF), "{}");
	}

	/**
	 * Return a usable session, refreshing it first when near expiry. Returns
	 * null when nobody is signed in.
	 * @returns {Promise<OAuthSession|null>}
	 */
	async function ensureFresh() {
		const service = credentials();
		if (service === undefined) return null;
		if (recordBacked()) {
			if (typeof service.readRecord === "function") {
				const current = await service.readRecord(OAUTH_RECORD_KEY);
				if (current?.kind === "grant") {
					const session = normalizeOAuthSession(current.payload);
					if (session !== null && now() < session.refreshAt) return session;
				}
			}
			const record = await service.modifyRecord(OAUTH_RECORD_KEY, async (current) => {
				if (current?.kind !== "grant") return undefined;
				const session = normalizeOAuthSession(current.payload);
				if (session === null) return undefined;
				if (now() < session.refreshAt) return undefined;
				const next = await refresh(session);
				return { kind: "grant", payload: next };
			});
			return record?.kind === "grant" ? normalizeOAuthSession(record.payload) : null;
		}

		const current = await read();
		if (current === null || now() < current.refreshAt) return current;
		if (refreshInflight === null) {
			const startedAtRevision = revision;
			refreshInflight = (async () => {
				// Re-read inside the single-flight: another caller may have refreshed
				// between our first read and this promise starting.
				const latest = await read();
				if (latest === null) return null;
				if (now() < latest.refreshAt) return latest;
				const next = await refresh(latest);
				if (revision !== startedAtRevision) return read();
				await write(next);
				return next;
			})().finally(() => {
				refreshInflight = null;
			});
		}
		return refreshInflight;
	}

	return { read, write, remove, ensureFresh, recordBacked };
}
