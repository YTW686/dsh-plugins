import assert from "node:assert/strict";
import test from "node:test";

import {
	classifyFailure,
	createAccountPool,
	quotaExhausted,
	streamWithFailover
} from "../lib/pool.js";

const accounts = [
	{ id: "a", label: "A", enabled: true },
	{ id: "b", label: "B", enabled: true },
	{ id: "c", label: "C", enabled: false }
];

const quota = (remaining) => ({ ok: true, windows: [{ id: "18000", remaining, limit: 100 }] });
const finish = (reason) => ({ type: "finish", reason });
const errorFinish = (code, message = "provider said no") => finish({ kind: "error", failure: { code, message } });
const text = (value) => ({ type: "text-delta", index: 0, text: value });
const blockStart = { type: "block-start", index: 0, blockType: "text" };

async function* chunksOf(list) {
	for (const item of list) {
		if (item instanceof Error) throw item;
		yield item;
	}
}

async function collect(iterable) {
	const out = [];
	for await (const item of iterable) out.push(item);
	return out;
}

function provider(script, calls) {
	return async function* attempt(account) {
		calls.push(account.id);
		yield* chunksOf(script[account.id]);
	};
}

test("auto routing follows array priority, skips disabled accounts, and sticks each session to one account", () => {
	const pool = createAccountPool();
	const first = pool.candidates({ accounts, mode: "auto", sessionId: "s1", model: "m" });
	assert.deepEqual(first.map((account) => account.id), ["a", "b"]);
	// Session s1 is bound to A. Session s2 also starts on A (highest priority).
	assert.equal(pool.candidates({ accounts, mode: "auto", sessionId: "s2", model: "m" })[0].id, "a");
	// Once A is skipped, existing sessions move to B and stay there.
	const quotas = new Map([["a", quota(0)]]);
	assert.equal(pool.candidates({ accounts, mode: "auto", sessionId: "s1", model: "m", quotas })[0].id, "b");
	assert.equal(pool.boundAccount("s1"), "b");
	// A recovered: new sessions prefer A again, but s1 remains sticky on B.
	assert.equal(pool.candidates({ accounts, mode: "auto", sessionId: "s3", model: "m" })[0].id, "a");
	assert.equal(pool.candidates({ accounts, mode: "auto", sessionId: "s1", model: "m" })[0].id, "b");
});

test("manual mode returns exactly the selected account and never fails over to another", async () => {
	const pool = createAccountPool();
	assert.deepEqual(pool.candidates({ accounts, mode: "manual", activeAccountId: "b" }).map((a) => a.id), ["b"]);
	assert.deepEqual(pool.candidates({ accounts, mode: "manual", activeAccountId: "c" }), []);
	assert.deepEqual(pool.candidates({ accounts, mode: "manual", activeAccountId: "" }).map((a) => a.id), ["a"]);
	const calls = [];
	const events = await collect(streamWithFailover({
		candidates: pool.candidates({ accounts, mode: "manual", activeAccountId: "b" }),
		mode: "manual",
		attempt: provider({ b: [errorFinish("QUOTA")], a: [text("wrong account"), finish({ kind: "stop" })] }, calls),
		pool
	}));
	assert.deepEqual(calls, ["b"]);
	assert.equal(events.at(-1).reason.failure.code, "QUOTA");
});

test("auto routing only considers accounts whose plan catalog lists the requested model", () => {
	const pool = createAccountPool();
	assert.deepEqual(pool.candidates({ accounts, mode: "auto", model: "pro-only", eligibleIds: new Set(["b"]) }).map((a) => a.id), ["b"]);
	assert.deepEqual(pool.candidates({ accounts, mode: "auto", model: "pro-only", eligibleIds: [] }), []);
	// Manual mode keeps the explicit choice; the provider gives the real plan error.
	assert.deepEqual(pool.candidates({ accounts, mode: "manual", activeAccountId: "a", eligibleIds: new Set(["b"]) }).map((a) => a.id), ["a"]);
});

test("failures cool down the right scope and expire without a restart", () => {
	let now = 1000;
	const pool = createAccountPool({ now: () => now });
	const quotaFailure = pool.reportFailure("a", { code: "QUOTA", message: "out of credits" }, { model: "m" });
	assert.equal(quotaFailure.scope, "account");
	assert.equal(pool.healthOf("a", { model: "other" }).unavailable, true);
	now += quotaFailure.cooldownMs + 1;
	assert.equal(pool.healthOf("a").unavailable, false);

	const planFailure = pool.reportFailure("a", { code: "FORBIDDEN", message: "model not in plan" }, { model: "pro-only" });
	assert.equal(planFailure.scope, "model");
	assert.equal(pool.healthOf("a", { model: "pro-only" }).unavailable, true);
	assert.equal(pool.healthOf("a", { model: "flash" }).unavailable, false);
	// Success on another model clears the account-wide cooldown, not the other model's plan restriction.
	pool.reportFailure("a", { code: "RATE_LIMIT", message: "429" }, { model: "flash" });
	pool.reportSuccess("a", "flash");
	assert.equal(pool.healthOf("a", { model: "flash" }).unavailable, false);
	assert.equal(pool.healthOf("a", { model: "pro-only" }).unavailable, true);

	const terminal = pool.reportFailure("b", { code: "INVALID_REQUEST", message: "bad request" }, { model: "m" });
	assert.equal(terminal.terminal, true);
	assert.equal(terminal.recorded, false);
	assert.equal(pool.healthOf("b").unavailable, false);
	assert.equal(classifyFailure({ code: "AUTH" }).kind, "auth");
	assert.equal(classifyFailure({ code: "TRANSPORT" }).kind, "transient");
	assert.equal(classifyFailure({ code: "UNKNOWN", message: "429 rate limit exceeded" }).kind, "rate");
	assert.equal(classifyFailure({ code: "UNKNOWN", message: "context length exceeded" }).terminal, true);
});

test("forgetting an account removes its health and every session bound to it", () => {
	const pool = createAccountPool();
	pool.candidates({ accounts, sessionId: "s1" });
	pool.candidates({ accounts, sessionId: "s2" });
	pool.reportFailure("a", { code: "AUTH" });
	pool.forget("a");
	assert.equal(pool.boundAccount("s1"), undefined);
	assert.equal(pool.healthOf("a").unavailable, false);
});

test("quota exhaustion is true only when a real reported window has zero remaining", () => {
	assert.equal(quotaExhausted(quota(0)), true);
	assert.equal(quotaExhausted(quota(1)), false);
	assert.equal(quotaExhausted({ ok: false, windows: [{ remaining: 0 }] }), false);
	assert.equal(quotaExhausted(null), false);
	assert.equal(quotaExhausted({ ok: true, windows: [{ remaining: "0" }] }), true);
});

test("an auth failure before any output transparently fails over to the next account", async () => {
	const pool = createAccountPool();
	const calls = [];
	const candidates = pool.candidates({ accounts, mode: "auto", sessionId: "s1", model: "m" });
	const events = await collect(streamWithFailover({
		candidates,
		mode: "auto",
		pool,
		model: "m",
		attempt: provider({
			a: Object.assign(new Error("401 missing_api_key"), { code: "AUTH" }),
			b: [blockStart, text("hello from B"), { type: "usage", usage: { inputTokens: 1 } }, finish({ kind: "stop" })]
		}, calls)
	}));
	assert.deepEqual(calls, ["a", "b"]);
	assert.equal(events[0].type, "block-start");
	assert.equal(events[1].text, "hello from B");
	assert.equal(events.some((event) => event.text === "hello from A"), false);
	assert.equal(pool.healthOf("a").unavailable, true);
	assert.equal(pool.healthOf("b").unavailable, false);
});

test("an in-band quota finish before content is buffered away and the next account answers", async () => {
	const pool = createAccountPool();
	const calls = [];
	const candidates = pool.candidates({ accounts, mode: "auto", model: "m" });
	const events = await collect(streamWithFailover({
		candidates,
		mode: "auto",
		pool,
		model: "m",
		attempt: provider({
			a: [{ type: "usage", usage: { inputTokens: 0 } }, errorFinish("QUOTA", "insufficient credits")],
			b: [blockStart, text("ok B"), finish({ kind: "stop" })]
		}, calls)
	}));
	assert.deepEqual(calls, ["a", "b"]);
	// A's usage and error finish never reached the harness.
	assert.equal(events.some((event) => event.type === "usage" && event.usage.inputTokens === 0), false);
	assert.equal(events.some((event) => event.type === "finish" && event.reason.kind === "error"), false);
	assert.equal(events.find((event) => event.type === "text-delta").text, "ok B");
	assert.equal(pool.healthOf("a").unavailable, true);
});

test("once any output block is emitted a later failure is thrown and never spliced with another account", async () => {
	const pool = createAccountPool();
	const calls = [];
	const candidates = pool.candidates({ accounts, mode: "auto", sessionId: "s1", model: "m" });
	const seen = [];
	await assert.rejects(async () => {
		for await (const event of streamWithFailover({
			candidates,
			mode: "auto",
			pool,
			model: "m",
			attempt: provider({
				a: [blockStart, text("partial from A"), Object.assign(new Error("socket hang up"), { code: "TRANSPORT" })],
				b: [blockStart, text("should not appear"), finish({ kind: "stop" })]
			}, calls)
		})) seen.push(event);
	}, /socket hang up/);
	assert.deepEqual(calls, ["a"]);
	assert.deepEqual(seen.map((event) => event.type), ["block-start", "text-delta"]);
	assert.equal(seen[1].text, "partial from A");
});

test("an in-band error after output is yielded unchanged and does not fail over", async () => {
	const pool = createAccountPool();
	const calls = [];
	const candidates = pool.candidates({ accounts, mode: "auto", model: "m" });
	const events = await collect(streamWithFailover({
		candidates,
		mode: "auto",
		pool,
		model: "m",
		attempt: provider({
			a: [blockStart, text("partial"), { type: "usage", usage: { inputTokens: 5 } }, errorFinish("SERVER", "502")],
			b: [text("wrong")]
		}, calls)
	}));
	assert.deepEqual(calls, ["a"]);
	assert.equal(events.at(-1).reason.failure.code, "SERVER");
});

test("a request error is returned immediately instead of replayed on every account", async () => {
	const pool = createAccountPool();
	const calls = [];
	const candidates = pool.candidates({ accounts, mode: "auto", model: "m" });
	const events = await collect(streamWithFailover({
		candidates,
		mode: "auto",
		pool,
		model: "m",
		attempt: provider({
			a: [{ type: "usage", usage: { inputTokens: 7 } }, errorFinish("INVALID_REQUEST", "bad schema")],
			b: [text("must not run")]
		}, calls)
	}));
	assert.deepEqual(calls, ["a"]);
	assert.deepEqual(events.map((event) => event.type), ["usage", "finish"]);
	assert.equal(events[1].reason.failure.code, "INVALID_REQUEST");
	assert.equal(pool.healthOf("a").unavailable, false);
});

test("when every account fails before output the last real provider error is relayed", async () => {
	const pool = createAccountPool();
	const calls = [];
	const candidates = pool.candidates({ accounts, mode: "auto", model: "m" });
	const events = await collect(streamWithFailover({
		candidates,
		mode: "auto",
		pool,
		model: "m",
		attempt: provider({
			a: [errorFinish("QUOTA", "A empty")],
			b: [errorFinish("RATE_LIMIT", "B busy")]
		}, calls)
	}));
	assert.deepEqual(calls, ["a", "b"]);
	assert.equal(events.length, 1);
	assert.equal(events[0].reason.failure.code, "RATE_LIMIT");
	// Both failures are remembered, so the next request does not hammer them.
	assert.equal(pool.candidates({ accounts, mode: "auto", model: "m" }).length, 0);
});

test("a thrown failure with no coded provider error still fails over once and respects abort", async () => {
	const pool = createAccountPool();
	const calls = [];
	const controller = new AbortController();
	const candidates = pool.candidates({ accounts, mode: "auto", model: "m" });
	await assert.rejects(async () => collect(streamWithFailover({
		candidates,
		mode: "auto",
		pool,
		signal: controller.signal,
		model: "m",
		attempt: async function* (account) {
			calls.push(account.id);
			if (account.id === "a") {
				controller.abort();
				throw Object.assign(new Error("aborted by caller"), { code: "ABORTED" });
			}
			yield text("must not run");
		}
	})), /aborted by caller/);
	assert.deepEqual(calls, ["a"]);
});
