import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
	clearPendingReset,
	fetchResetCards,
	normalizeCard,
	operationOutcome,
	readPendingReset,
	readResetOperation,
	savePendingReset
} from "../lib/reset-cards.js";

const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test("a card without an id, one already over, or one expired is not offered", () => {
	const now = Date.parse("2026-12-14T00:00:00Z");
	assert.equal(normalizeCard({ id: "", expiresAt: "2027-01-01" }, now), undefined);
	assert.equal(normalizeCard({ id: "a", state: "used" }, now), undefined);
	assert.equal(normalizeCard({ id: "a", state: "REVOKED" }, now), undefined);
	assert.equal(normalizeCard({ id: "a", expiresAt: "2026-12-01T00:00:00Z" }, now), undefined);
	const kept = normalizeCard({ id: "a", state: "something_new", sourceLabel: "Invite reward", issuedAt: "2026-12-01T00:00:00Z", expiresAt: "2027-01-01T00:00:00Z" }, now);
	assert.equal(kept.id, "a");
	assert.equal(kept.state, "something_new");
	assert.equal(kept.label, "Invite reward");
	assert.equal(typeof kept.expiresAt, "number");
});

test("fetchResetCards lists available cards sorted by expiry; the earliest is the one to spend", async () => {
	const res = await fetchResetCards("vela_ctrl_x", {
		now: Date.parse("2026-12-14T00:00:00Z"),
		fetchImpl: async (url, init) => {
			assert.match(url, /\/api\/v1\/reset-cards\?limit=100&tab=available$/);
			assert.equal(init.headers.authorization, "Bearer vela_ctrl_x");
			return json({ items: [
				{ id: "nodate", state: "available", expiresAt: null },
				{ id: "later", state: "available", expiresAt: "2027-01-10T00:00:00Z" },
				{ id: "sooner", state: "available", expiresAt: "2026-12-20T00:00:00Z" },
				{ id: "used", state: "used", expiresAt: "2026-12-18T00:00:00Z" }
			] });
		}
	});
	assert.equal(res.ok, true);
	assert.equal(res.count, 3);
	// a card whose expiry cannot be read goes last, never first
	assert.deepEqual(res.cards.map((card) => card.id), ["sooner", "later", "nodate"]);
	assert.equal(res.firstExpiring.id, "sooner");
});

test("a failed reset-card read is an error, not an empty account", async () => {
	const refused = await fetchResetCards("vela_ctrl_bad", { fetchImpl: async () => json({ error: "unauthorized" }, 401) });
	assert.equal(refused.ok, false);
	assert.match(refused.error, /refused the account sign-in/);
	const odd = await fetchResetCards("vela_ctrl_x", { fetchImpl: async () => json({ nope: true }) });
	assert.equal(odd.ok, false);
	assert.match(odd.error, /shape/);
	const missing = await fetchResetCards("");
	assert.equal(missing.ok, false);
	assert.match(missing.error, /not signed in/);
});

test("a landed spend must name this operation, card and workspace", () => {
	const pending = { cardId: "card1", operationId: "op1", workspaceId: "wrk1" };
	const used = { state: "used", cardId: "card1", operationId: "op1", workspaceId: "wrk1", windows: [{ name: "5 hours" }] };
	assert.equal(operationOutcome(used, pending), "landed");
	assert.equal(operationOutcome({ ...used, cardId: "other" }, pending), "unknown");
	assert.equal(operationOutcome({ ...used, workspaceId: "other" }, pending), "unknown");
	assert.equal(operationOutcome({ ...used, operationId: "other" }, pending), "unknown");
	assert.equal(operationOutcome({ state: "failed", operationId: "op1" }, pending), "failed");
	assert.equal(operationOutcome({ state: "failed", operationId: "other" }, pending), "unknown");
	assert.equal(operationOutcome({}, pending), "unknown");
});

test("reading an operation distinguishes no-record from landed and unknown", async () => {
	const pending = { cardId: "card1", operationId: "op1", workspaceId: "wrk1" };
	const noRecord = await readResetOperation("k", pending, { fetchImpl: async () => json({}, 404) });
	assert.equal(noRecord.kind, "no-record");
	const landed = await readResetOperation("k", pending, { fetchImpl: async () => json({ state: "used", cardId: "card1", operationId: "op1", workspaceId: "wrk1", windows: [] }) });
	assert.equal(landed.kind, "landed");
	const unknown = await readResetOperation("k", pending, { fetchImpl: async () => json({ state: "pending" }) });
	assert.equal(unknown.kind, "unknown");
	const failed = await readResetOperation("k", pending, { fetchImpl: async () => json({ state: "expired", operationId: "op1" }) });
	assert.equal(failed.kind, "failed");
	assert.equal(failed.state, "expired");
});

test("pending reset records round-trip under DSH_HOME isolated by region and account", async () => {
	const home = await mkdtemp(join(tmpdir(), "odp-reset-"));
	const env = { ...process.env, DSH_HOME: home };
	assert.equal(await readPendingReset({ env }), null);
	const pending = { cardId: "c1", workspaceId: "w1", operationId: "op-1" };
	await savePendingReset(pending, { env });
	const read = await readPendingReset({ env });
	assert.equal(read.cardId, "c1");
	assert.equal(read.workspaceId, "w1");
	assert.equal(read.operationId, "op-1");
	assert.equal(typeof read.startedAt, "number");
	assert.equal(read.region, "global");
	assert.equal(read.accountId, "legacy");
	// A China record is stored separately and never overwrites the global one.
	const cn = { cardId: "c2", workspaceId: "w2", operationId: "op-2", region: "cn" };
	await savePendingReset(cn, { env });
	assert.equal((await readPendingReset({ env, region: "cn" })).region, "cn");
	assert.equal((await readPendingReset({ env })).cardId, "c1");
	// Each additional account has its own pending record as well.
	await savePendingReset({ cardId: "c3", workspaceId: "w3", operationId: "op-3", region: "global", accountId: "acc_b" }, { env });
	assert.equal((await readPendingReset({ env, accountId: "acc_b" })).cardId, "c3");
	assert.equal((await readPendingReset({ env, region: "cn", accountId: "acc_b" })), null);
	// Upstream 0.5.0 wrote a China pending record into the single legacy file;
	// keep recognising it as the CN legacy account without treating it as global.
	await clearPendingReset({ env, region: "cn" });
	await clearPendingReset({ env });
	await clearPendingReset({ env, accountId: "acc_b" });
	assert.equal(await readPendingReset({ env }), null);
	const { writeFile } = await import("node:fs/promises");
	await writeFile(join(home, "dsh-opendesign-plus", "reset-pending.json"), JSON.stringify({ cardId: "c4", workspaceId: "w4", operationId: "op-4", region: "cn" }));
	assert.equal((await readPendingReset({ env })), null);
	assert.equal((await readPendingReset({ env, region: "cn" })).cardId, "c4");
});

test("domestic reset-card reads and operations use api.opendesign.cn", async () => {
	const calls = [];
	const fetchImpl = async (url, init) => {
		const href = String(url);
		calls.push(href);
		if (href.includes("/api/v1/reset-cards?")) return json({ items: [] });
		if (href.includes("/api/v1/reset-cards/c1/use")) return json({ state: "used" });
		if (href.includes("/api/v1/reset-operations/op-1")) return json({ state: "used", operationId: "op-1", cardId: "c1", workspaceId: "w1" });
		return json({ error: "not stubbed" }, 404);
	};
	const listed = await fetchResetCards("vela_ctrl_cn", { region: "cn", fetchImpl });
	assert.equal(listed.ok, true);
	const pending = { cardId: "c1", workspaceId: "w1", operationId: "op-1" };
	const op = await readResetOperation("vela_ctrl_cn", pending, { region: "cn", fetchImpl });
	assert.equal(op.kind, "landed");
	const { postResetCard } = await import("../lib/reset-cards.js");
	const posted = await postResetCard("vela_ctrl_cn", pending, { region: "cn", fetchImpl });
	assert.equal(posted.ok, true);
	assert.ok(calls.every((url) => url.startsWith("https://api.opendesign.cn/api/v1/")));
});
