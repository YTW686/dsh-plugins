import assert from "node:assert/strict";
import test from "node:test";

import { OAUTH_RECORD_KEY, OAUTH_SESSION_REF } from "../lib/auth.js";
import { createOAuthSessionStore } from "../lib/oauth-store.js";

const NOW = 10_000_000;

function session(overrides = {}) {
	return {
		version: 1,
		clientId: "oac_plugin",
		accessToken: "old-access",
		refreshToken: "old-refresh",
		expiresAt: NOW + 3_600_000,
		refreshAt: NOW - 1,
		orgId: "wrk_personal",
		orgName: "Personal",
		refreshedAt: NOW - 3_600_000,
		...overrides
	};
}

function jsonResponse(body, status = 200) {
	return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function memoryCredentials({ recordBacked = false, withUnset = true } = {}) {
	const refs = new Map();
	const records = new Map();
	const calls = [];
	let lock = Promise.resolve();
	const service = {
		calls,
		refs,
		records,
		async resolve(ref) {
			const value = refs.get(ref);
			return value === undefined ? undefined : { value };
		},
		async set(ref, value) {
			calls.push(["set", ref, value]);
			refs.set(ref, value);
		}
	};
	if (withUnset) {
		service.unset = async (ref) => {
			calls.push(["unset", ref]);
			refs.delete(ref);
		};
	}
	if (recordBacked) {
		service.readRecord = async (key) => records.get(key);
		service.deleteRecord = async (key) => {
			calls.push(["deleteRecord", key]);
			records.delete(key);
		};
		service.modifyRecord = async (key, mutate) => {
			const previous = lock;
			let release;
			lock = new Promise((resolve) => { release = resolve; });
			await previous;
			try {
				calls.push(["modifyRecord", key]);
				const next = await mutate(records.get(key));
				if (next !== undefined) records.set(key, next);
				return records.get(key);
			} finally {
				release();
			}
		};
	}
	return service;
}

test("legacy hosts store the session as one credential reference and clear it on remove", async () => {
	const credentials = memoryCredentials();
	const ctx = { get: (name) => name === "credentials" ? credentials : undefined };
	const store = createOAuthSessionStore({ ctx, now: () => NOW });
	assert.equal(store.recordBacked(), false);
	assert.equal(await store.read(), null);
	const value = session();
	await store.write(value);
	assert.deepEqual([...credentials.refs.keys()], [OAUTH_SESSION_REF]);
	assert.deepEqual(JSON.parse(credentials.refs.get(OAUTH_SESSION_REF)), value);
	assert.deepEqual(await store.read(), value);
	await store.remove();
	assert.equal(credentials.refs.has(OAUTH_SESSION_REF), false);
	assert.equal(await store.read(), null);
	// a corrupt value is signed out, not a crash
	await credentials.set(OAUTH_SESSION_REF, "corrupt");
	assert.equal(await store.read(), null);
});

test("old hosts without unset overwrite the session ref with an inert signed-out value", async () => {
	const credentials = memoryCredentials({ withUnset: false });
	const ctx = { get: (name) => name === "credentials" ? credentials : undefined };
	const store = createOAuthSessionStore({ ctx, now: () => NOW });
	await store.write(session());
	await store.remove();
	assert.equal(credentials.refs.get(OAUTH_SESSION_REF), "{}");
	assert.equal(await store.read(), null);
});

test("DSH 0.3 credential grant records hold the whole session and refresh in place", async () => {
	const credentials = memoryCredentials({ recordBacked: true });
	const ctx = { get: (name) => name === "credentials" ? credentials : undefined };
	let refreshed = 0;
	const store = createOAuthSessionStore({
		ctx,
		now: () => NOW,
		fetchImpl: async (url, init) => {
			refreshed += 1;
			assert.equal(String(url), "https://opencode.ai/console/auth/device/token");
			assert.deepEqual(JSON.parse(init.body), {
				client_id: "oac_plugin",
				grant_type: "refresh_token",
				refresh_token: "old-refresh"
			});
			// Let a second concurrent caller reach the host lock before answering.
			await new Promise((resolve) => setTimeout(resolve, 10));
			return jsonResponse({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 });
		}
	});
	assert.equal(store.recordBacked(), true);
	await store.write(session());
	assert.equal(credentials.refs.size, 0, "the grant record must not also write a legacy credential ref");
	assert.deepEqual(credentials.records.get(OAUTH_RECORD_KEY), { kind: "grant", payload: session() });

	const [first, second] = await Promise.all([store.ensureFresh(), store.ensureFresh()]);
	// The first caller got the lock and refreshed; the second saw the already
	// rotated record and reused it without spending the single-use token again.
	assert.equal(refreshed, 1);
	assert.equal(first.accessToken, "new-access");
	assert.equal(second.accessToken, "new-access");
	assert.equal(first.refreshToken, "new-refresh");
	assert.equal(first.orgId, "wrk_personal");
	assert.equal(first.orgName, "Personal");
	assert.equal(credentials.records.get(OAUTH_RECORD_KEY).kind, "grant");
	assert.equal(credentials.records.get(OAUTH_RECORD_KEY).payload.refreshToken, "new-refresh");
	assert.equal(credentials.refs.size, 0);

	await store.remove();
	assert.equal(credentials.records.has(OAUTH_RECORD_KEY), false);
	assert.equal(await store.read(), null);
});

test("a fresh token is returned from the record without any token-endpoint call", async () => {
	const credentials = memoryCredentials({ recordBacked: true });
	const ctx = { get: (name) => name === "credentials" ? credentials : undefined };
	let calls = 0;
	const store = createOAuthSessionStore({
		ctx,
		now: () => NOW,
		fetchImpl: async () => { calls += 1; throw new Error("must not refresh"); }
	});
	const fresh = session({ refreshAt: NOW + 1000 });
	await store.write(fresh);
	const recordPassesBefore = credentials.calls.filter((call) => call[0] === "modifyRecord").length;
	assert.deepEqual(await store.ensureFresh(), fresh);
	assert.equal(calls, 0);
	assert.equal(credentials.calls.filter((call) => call[0] === "modifyRecord").length - recordPassesBefore, 0, "fresh token skips cross-process write lock");
});

test("legacy fallback refreshes once for concurrent callers and does not resurrect a signed-out session", async () => {
	const credentials = memoryCredentials();
	const ctx = { get: (name) => name === "credentials" ? credentials : undefined };
	let refreshes = 0;
	let release;
	const gate = new Promise((resolve) => { release = resolve; });
	const store = createOAuthSessionStore({
		ctx,
		now: () => NOW,
		fetchImpl: async () => {
			refreshes += 1;
			if (refreshes === 1) await gate;
			return jsonResponse({ access_token: `access-${refreshes}`, refresh_token: `refresh-${refreshes}`, expires_in: 3600 });
		}
	});
	await store.write(session());
	const pending = Promise.all([store.ensureFresh(), store.ensureFresh()]);
	await new Promise((resolve) => setTimeout(resolve, 0));
	release();
	const [first, second] = await pending;
	assert.equal(refreshes, 1);
	assert.equal(first.accessToken, "access-1");
	assert.equal(second.accessToken, "access-1");
	assert.equal(JSON.parse(credentials.refs.get(OAUTH_SESSION_REF)).refreshToken, "refresh-1");

	// Slow refresh racing a logout: the logout wins and nothing is written back.
	let releaseLogoutRace;
	const logoutGate = new Promise((resolve) => { releaseLogoutRace = resolve; });
	await store.write(session({ refreshAt: NOW - 1, refreshToken: "old-2" }));
	const racing = createOAuthSessionStore({
		ctx,
		now: () => NOW,
		fetchImpl: async () => {
			await logoutGate;
			return jsonResponse({ access_token: "late-access", refresh_token: "late-refresh", expires_in: 3600 });
		}
	});
	const refreshPromise = racing.ensureFresh();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await racing.remove();
	releaseLogoutRace();
	assert.equal(await refreshPromise, null);
	assert.equal(credentials.refs.has(OAUTH_SESSION_REF), false);
});
