import assert from "node:assert/strict";
import test from "node:test";

import {
	CONSOLE_API_BASE,
	DEVICE_GRANT_TYPE,
	OAuthError,
	fetchWorkspaces,
	isOfficialGateway,
	normalizeDeviceStart,
	normalizeOAuthSession,
	normalizeTokenResponse,
	oauthInferenceBase,
	pollDeviceAuthorization,
	refreshOAuthTokens,
	registerOAuthClient,
	revokeOAuthTokens,
	startDeviceAuthorization
} from "../lib/auth.js";
import { fetchConsoleGoUsage } from "../lib/usage.js";

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
	status,
	headers: { "content-type": "application/json" }
});

test("device start resolves Console's path link on opencode.ai and rejects foreign approval URLs", () => {
	const now = 1_800_000_000_000;
	const device = normalizeDeviceStart({
		device_code: "device-secret",
		user_code: "ABCD-EFGH",
		verification_uri: "/console/device",
		verification_uri_complete: "/console/device?user_code=ABCD-EFGH&client_id=oac_test",
		expires_in: 600,
		interval: 5
	}, now);
	assert.equal(device.deviceCode, "device-secret");
	assert.equal(device.userCode, "ABCD-EFGH");
	assert.equal(device.activationUrl, "https://opencode.ai/console/device?user_code=ABCD-EFGH&client_id=oac_test");
	assert.equal(device.interval, 5);
	assert.equal(device.expiresAt, now + 600_000);
	// missing optional timing values get conservative defaults
	const fallback = normalizeDeviceStart({ device_code: "d", user_code: "u", verification_uri: "/console/device" }, now);
	assert.equal(fallback.interval, 5);
	assert.equal(fallback.expiresAt, now + 600_000);
	assert.equal(fallback.activationUrl, "https://opencode.ai/console/device");
	assert.throws(() => normalizeDeviceStart({ device_code: "d", user_code: "u" }), /no verification URL/);
	// approval links outside the fixed Console origin are refused, not followed
	for (const link of [
		"https://evil.example/console/device?user_code=x",
		"http://opencode.ai/console/device?user_code=x",
		"https://opencode.ai.evil.example/console/device",
		"https://user:pass@opencode.ai/console/device"
	]) {
		assert.throws(() => normalizeDeviceStart({ device_code: "d", user_code: "u", verification_uri_complete: link }), /outside opencode.ai/);
	}
	assert.throws(() => normalizeDeviceStart({ device_code: "d" }), /incomplete/);
});

test("dynamic registration identifies this plugin as its own public client", async () => {
	let seen = null;
	const client = await registerOAuthClient({
		fetchImpl: async (url, init) => {
			seen = { url, init, body: JSON.parse(init.body) };
			return jsonResponse({ client_id: "oac_plugin", client_name: "dsh-opencode-go-plus" }, 201);
		}
	});
	assert.equal(client.clientId, "oac_plugin");
	assert.equal(client.clientName, "dsh-opencode-go-plus");
	assert.equal(seen.url, `${CONSOLE_API_BASE}/auth/oauth/register`);
	assert.equal(seen.init.method, "POST");
	assert.deepEqual(seen.body, {
		client_name: "dsh-opencode-go-plus",
		redirect_uris: ["http://127.0.0.1:0/callback"],
		grant_types: ["authorization_code", "refresh_token"],
		response_types: ["code"],
		token_endpoint_auth_method: "none"
	});
	await assert.rejects(() => registerOAuthClient({ fetchImpl: async () => jsonResponse({}, 201) }), /no client_id/);
});

test("starting a sign-in uses the registered client and does not request org scope", async () => {
	let seen = null;
	const device = await startDeviceAuthorization({
		clientId: "oac_plugin",
		now: 1000,
		fetchImpl: async (url, init) => {
			seen = { url, body: JSON.parse(init.body) };
			return jsonResponse({
				device_code: "dev",
				user_code: "WXYZ-1234",
				verification_uri_complete: "/console/device?user_code=WXYZ-1234&client_id=oac_plugin",
				expires_in: 600,
				interval: 5
			});
		}
	});
	assert.equal(seen.url, `${CONSOLE_API_BASE}/auth/device/code`);
	assert.deepEqual(seen.body, { client_id: "oac_plugin", supports_org_scope: false });
	assert.equal(device.activationUrl.startsWith("https://opencode.ai/console/device?"), true);
	assert.equal(device.expiresAt, 601_000);
	await assert.rejects(() => startDeviceAuthorization({ clientId: "" }), /client_id/);
});

test("token normalization rotates both tokens and schedules refresh before expiry", () => {
	const now = 2_000_000;
	const short = normalizeTokenResponse({ access_token: "at", refresh_token: "rt", expires_in: 120, org_id: "wrk_1" }, now);
	assert.deepEqual(short, {
		accessToken: "at",
		refreshToken: "rt",
		expiresIn: 120,
		expiresAt: now + 120_000,
		refreshAt: now + 60_000,
		orgId: "wrk_1"
	});
	const long = normalizeTokenResponse({ access_token: "at", refresh_token: "rt", expires_in: 3600 }, now);
	assert.equal(long.expiresAt, now + 3_600_000);
	assert.equal(long.refreshAt, now + 3_300_000);
	for (const body of [
		{ refresh_token: "rt", expires_in: 3600 },
		{ access_token: "at", expires_in: 3600 },
		{ access_token: "at", refresh_token: "rt" },
		{ access_token: "at", refresh_token: "rt", expires_in: 0 }
	]) {
		assert.throws(() => normalizeTokenResponse(body), /invalid sign-in tokens/);
	}
});

test("device polling handles pending, slow_down, approval and terminal OAuth errors", async () => {
	const seen = [];
	const reply = (body, status = 200) => async (url, init) => {
		seen.push({ url, body: JSON.parse(init.body) });
		return jsonResponse(body, status);
	};
	assert.deepEqual(await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		fetchImpl: reply({ error: "authorization_pending" }, 400)
	}), { state: "pending" });
	assert.deepEqual(await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		fetchImpl: reply({ error: "slow_down" }, 400)
	}), { state: "pending", slowDown: true });
	assert.deepEqual(await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		fetchImpl: reply({}, 400)
	}), { state: "pending" });
	assert.deepEqual(await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		fetchImpl: reply({}, 429)
	}), { state: "pending", slowDown: true });

	const now = 9_000_000;
	const approved = await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		now,
		fetchImpl: reply({ access_token: "access-1", refresh_token: "refresh-1", expires_in: 3600, token_type: "Bearer" })
	});
	assert.equal(approved.state, "approved");
	assert.equal(approved.tokens.accessToken, "access-1");
	assert.equal(approved.tokens.refreshToken, "refresh-1");
	assert.equal(approved.tokens.expiresAt, now + 3_600_000);
	assert.equal(seen.at(-1).url, `${CONSOLE_API_BASE}/auth/device/token`);
	assert.deepEqual(seen.at(-1).body, {
		client_id: "oac",
		grant_type: DEVICE_GRANT_TYPE,
		device_code: "dev"
	});

	assert.deepEqual(await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		fetchImpl: reply({ error: "access_denied" }, 400)
	}), { state: "denied", error: "the OpenCode account sign-in was denied in the browser" });
	const expired = await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		fetchImpl: reply({ error: "expired_token" }, 400)
	});
	assert.equal(expired.state, "expired");
	const unknown = await pollDeviceAuthorization({ clientId: "oac", deviceCode: "dev" }, {
		fetchImpl: reply({ error: "invalid_client", error_description: "bad client" }, 401)
	});
	assert.equal(unknown.state, "error");
	assert.match(unknown.error, /bad client/);
});

test("refresh posts the single-use refresh token and surfaces a revoked sign-in", async () => {
	let body = null;
	const tokens = await refreshOAuthTokens({
		clientId: "oac",
		refreshToken: "old-refresh",
		now: 100,
		fetchImpl: async (_url, init) => {
			body = JSON.parse(init.body);
			return jsonResponse({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 });
		}
	});
	assert.deepEqual(body, { client_id: "oac", grant_type: "refresh_token", refresh_token: "old-refresh" });
	assert.equal(tokens.accessToken, "new-access");
	assert.equal(tokens.refreshToken, "new-refresh");
	const kept = await refreshOAuthTokens({
		clientId: "oac",
		refreshToken: "still-valid-refresh",
		now: 100,
		fetchImpl: async () => jsonResponse({ access_token: "access-only", expires_in: 3600 })
	});
	assert.equal(kept.refreshToken, "still-valid-refresh", "an omitted rotated token keeps the presented one");

	await assert.rejects(
		() => refreshOAuthTokens({
			clientId: "oac",
			refreshToken: "revoked",
			fetchImpl: async () => jsonResponse({ error: "invalid_grant", error_description: "refresh token reused" }, 400)
		}),
		(error) => error instanceof OAuthError && error.code === "invalid_grant" && /sign in again/.test(error.message)
	);
	await assert.rejects(() => refreshOAuthTokens({ clientId: "oac", refreshToken: "" }), /no refresh token/);
});

test("workspace discovery uses the Console API and normalizes both response shapes", async () => {
	const seen = [];
	const fetchImpl = async (url, init) => {
		seen.push({ url, auth: init.headers.authorization });
		return jsonResponse([
			{ id: "wrk_personal", name: "Personal" },
			{ id: "wrk_team", name: "Team" },
			{ id: "wrk_personal", name: "Duplicate" },
			{ id: "" }
		]);
	};
	const workspaces = await fetchWorkspaces({ accessToken: "access-1", fetchImpl });
	assert.equal(seen[0].url, `${CONSOLE_API_BASE}/api/user/workspaces`);
	assert.equal(seen[0].auth, "Bearer access-1");
	assert.deepEqual(workspaces, [
		{ id: "wrk_personal", name: "Personal" },
		{ id: "wrk_team", name: "Team" }
	]);
	const wrapped = await fetchWorkspaces({
		accessToken: "access-1",
		fetchImpl: async () => jsonResponse({ workspaces: [{ id: "wrk_1" }] })
	});
	assert.deepEqual(wrapped, [{ id: "wrk_1", name: "wrk_1" }]);
	await assert.rejects(() => fetchWorkspaces({
		accessToken: "bad",
		fetchImpl: async () => jsonResponse({ _tag: "Unauthorized" }, 401)
	}), /did not accept/);
});

test("logout revocation posts each token and a corrupt stored session degrades to signed out", async () => {
	const bodies = [];
	await revokeOAuthTokens({
		clientId: "oac",
		accessToken: "access-1",
		refreshToken: "refresh-1",
		fetchImpl: async (url, init) => {
			assert.equal(url, `${CONSOLE_API_BASE}/auth/oauth/revoke`);
			bodies.push(JSON.parse(init.body));
			return jsonResponse({});
		}
	});
	assert.deepEqual(bodies, [
		{ token: "access-1", client_id: "oac" },
		{ token: "refresh-1", client_id: "oac" }
	]);
	assert.equal(normalizeOAuthSession("{not json"), null);
	assert.equal(normalizeOAuthSession({ accessToken: "x" }), null);
	const session = normalizeOAuthSession({
		version: 1,
		clientId: "oac",
		accessToken: "access-1",
		refreshToken: "refresh-1",
		expiresAt: 2_000_000,
		refreshAt: 1_700_000,
		orgId: "wrk_1",
		orgName: "Personal",
		refreshedAt: 1000
	});
	assert.equal(session.workspace, undefined);
	assert.equal(session.orgId, "wrk_1");
	assert.equal(session.orgName, "Personal");
	assert.equal(session.refreshAt, 1_700_000);
});

test("only the exact https://opencode.ai origin is considered the official gateway", () => {
	for (const url of [
		"https://opencode.ai/zen/go",
		"https://opencode.ai/zen/go/v1",
		"https://opencode.ai/inference/go/v1",
		"https://opencode.ai"
	]) {
		assert.equal(isOfficialGateway(url), true, url);
	}
	for (const url of [
		"http://opencode.ai/zen/go",
		"https://opencode.ai.evil.example/zen/go",
		"https://user:pass@opencode.ai/zen/go",
		"https://relay.example.test/opencode",
		"https://opencode.ai:8443/zen/go",
		"not a url",
		"",
		null
	]) {
		assert.equal(isOfficialGateway(url), false, String(url));
	}
});

test("account sessions use protocol-specific inference routes while legacy keys keep their base", () => {
	for (const base of [
		"https://opencode.ai/zen/go",
		"https://opencode.ai/zen/go/v1",
		"https://opencode.ai/zen/go/v1/",
		"https://opencode.ai/inference/go",
		"https://opencode.ai/inference/go/v1"
	]) {
		assert.equal(oauthInferenceBase(base, "anthropic-messages"), "https://opencode.ai/inference/go/anthropic", base);
		assert.equal(oauthInferenceBase(base, "openai-completions"), "https://opencode.ai/inference/go/openai/v1", base);
		assert.equal(oauthInferenceBase(base, "openai-responses"), "https://opencode.ai/inference/go/openai/v1", base);
	}
	// Arbitrary relay paths are not rewritten; the host refuses to attach
	// account tokens to them before the adapter is called.
	assert.equal(oauthInferenceBase("https://relay.example.test/opencode/v1", "openai-completions"), "https://relay.example.test/opencode/v1");
	assert.equal(oauthInferenceBase("https://opencode.ai/custom/path", "anthropic-messages"), "https://opencode.ai/custom/path");
});

test("OAuth usage reads Console Go meters with the selected workspace", async () => {
	let seen = null;
	const usage = await fetchConsoleGoUsage({
		accessToken: "session-access",
		orgId: "wrk_team",
		fetchImpl: async (url, init) => {
			seen = { url, headers: init.headers };
			return new Response(JSON.stringify({
				product: "go",
				access: {
					meters: {
						fiveHour: { usedMicroCents: 20_000_000, limitMicroCents: 100_000_000, resetsAt: "2026-12-15T20:00:00Z" },
						week: { usedMicroCents: 50_000_000, limitMicroCents: 100_000_000, resetsAt: "2026-12-21T00:00:00Z" },
						month: { usedMicroCents: 100_000_000, limitMicroCents: 100_000_000, resetsAt: "2027-01-01T00:00:00Z" }
					}
				}
			}), { status: 200, headers: { "content-type": "application/json" } });
		}
	});
	assert.equal(seen.url, "https://opencode.ai/console/api/go/status");
	assert.equal(seen.headers.authorization, "Bearer session-access");
	assert.equal(seen.headers["x-org-id"], "wrk_team");
	assert.equal(seen.headers["x-opencode-org-id"], undefined);
	assert.deepEqual(usage.windows.map((window) => window.id), ["rolling", "weekly", "monthly"]);
	assert.deepEqual(usage.windows.map((window) => window.percent), [20, 50, 100]);
	assert.equal(usage.windows[2].status, "rate-limited");
	assert.equal(usage.windows[0].resetsAt, "2026-12-15T20:00:00.000Z");

	await assert.rejects(
		() => fetchConsoleGoUsage({
			accessToken: "session-access",
			orgId: "wrk_free",
			fetchImpl: async () => new Response(JSON.stringify({ product: "free", access: null }), { status: 200 })
		}),
		(error) => error.status === 403 && /no active OpenCode Go subscription/.test(error.message)
	);
	await assert.rejects(
		() => fetchConsoleGoUsage({
			accessToken: "revoked",
			orgId: "wrk_free",
			fetchImpl: async () => new Response("{}", { status: 401 })
		}),
		(error) => error.status === 401 && /sign in again/.test(error.message)
	);
});
