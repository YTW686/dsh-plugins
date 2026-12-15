import assert from "node:assert/strict";
import test from "node:test";

import { buildCommandAuthUrl, createCommandAuthServer, generateAuthState } from "../lib/auth.js";

test("buildCommandAuthUrl encodes loopback callback and CSRF state", () => {
	const state = generateAuthState();
	assert.ok(state.length >= 32);
	const url = new URL(buildCommandAuthUrl({ port: 43210, state }));
	assert.equal(url.origin, "https://commandcode.ai");
	assert.equal(url.pathname, "/studio/auth/cli");
	assert.equal(url.searchParams.get("callback"), "http://127.0.0.1:43210/callback");
	assert.equal(url.searchParams.get("state"), state);
	assert.equal(url.searchParams.get("mode"), "redirect");
});

test("createCommandAuthServer validates state, redirects GET callback to /done, and settles credentials", async () => {
	let received = null;
	let err = null;
	const state = "test-state-123";
	const srv = await createCommandAuthServer({
		state,
		timeoutMs: 10_000,
		onComplete: (creds) => { received = creds; },
		onError: (msg) => { err = msg; }
	});
	try {
		// Mismatched state is refused with 403.
		const bad = await fetch(`http://127.0.0.1:${srv.port}/callback?apiKey=secret&state=wrong&userId=u1&userName=bob&keyName=cli`, {
			redirect: "manual"
		});
		assert.equal(bad.status, 403);
		assert.equal(received, null);

		// Valid callback 303-redirects to /done so apiKey is stripped from URL history.
		const good = await fetch(`http://127.0.0.1:${srv.port}/callback?apiKey=cmd_live_key&state=${state}&userId=u1&userName=alice&keyName=dsh`, {
			redirect: "manual"
		});
		assert.equal(good.status, 303);
		assert.equal(good.headers.get("location"), "/done?status=ok");
		await new Promise((r) => setTimeout(r, 20));
		assert.deepEqual(received, { apiKey: "cmd_live_key", userId: "u1", userName: "alice", keyName: "dsh" });
		assert.equal(err, null);
	} finally {
		srv.close();
	}
});

test("createCommandAuthServer handles CORS preflight and access_denied errors", async () => {
	let err = null;
	let wasDenied = false;
	const state = "deny-state";
	const srv = await createCommandAuthServer({
		state,
		timeoutMs: 10_000,
		onComplete: () => {},
		onError: (msg, denied) => { err = msg; wasDenied = denied; }
	});
	try {
		const preflight = await fetch(`http://127.0.0.1:${srv.port}/callback`, {
			method: "OPTIONS",
			headers: { origin: "https://commandcode.ai", "access-control-request-private-network": "true" }
		});
		assert.equal(preflight.status, 204);
		assert.equal(preflight.headers.get("access-control-allow-origin"), "https://commandcode.ai");
		assert.equal(preflight.headers.get("access-control-allow-private-network"), "true");

		const deniedRes = await fetch(`http://127.0.0.1:${srv.port}/callback`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ state, error: "access_denied" })
		});
		assert.equal(deniedRes.status, 200);
		await new Promise((r) => setTimeout(r, 20));
		assert.equal(wasDenied, true);
		assert.match(err, /cancelled/);
	} finally {
		srv.close();
	}
});
