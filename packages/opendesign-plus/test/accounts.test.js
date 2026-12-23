import assert from "node:assert/strict";
import test from "node:test";

import { Config } from "../lib/config-schema.js";
import {
	ENV_REF_RE,
	LEGACY_ACCOUNT_ID,
	LEGACY_CONTROL_REF,
	LEGACY_RUNTIME_REF,
	effectiveAccounts,
	mergeSignedInAccount,
	newAccountId,
	normalizeAccountList,
	publicAccount,
	refsForAccount
} from "../lib/accounts.js";

test("a legacy profile is the implicit legacy account until its first account write", () => {
	const legacy = effectiveAccounts({ accountEmail: "old@example.com", workspaceId: "ws-old", apiKeyEnv: LEGACY_RUNTIME_REF });
	assert.equal(legacy.length, 1);
	assert.equal(legacy[0].id, LEGACY_ACCOUNT_ID);
	assert.equal(legacy[0].apiKeyEnv, LEGACY_RUNTIME_REF);
	assert.equal(legacy[0].controlKeyEnv, LEGACY_CONTROL_REF);
	assert.equal(legacy[0].email, "old@example.com");
	// A custom legacy runtime ref is preserved.
	assert.equal(effectiveAccounts({ apiKeyEnv: "MY_OLD_RUNTIME" })[0].apiKeyEnv, "MY_OLD_RUNTIME");
	// Once initialized, an empty list is intentional (the last account was removed).
	assert.deepEqual(effectiveAccounts({ accounts: [], accountsInitialized: true, accountEmail: "stale@example.com" }), []);
});

test("new account ids produce distinct environment-style credential references", () => {
	const ids = new Set(Array.from({ length: 20 }, () => newAccountId()));
	assert.equal(ids.size, 20);
	for (const id of ids) {
		assert.match(id, /^acc_[0-9a-f]{16}$/);
		const refs = refsForAccount(id);
		assert.match(refs.apiKeyEnv, ENV_REF_RE);
		assert.match(refs.controlKeyEnv, ENV_REF_RE);
		assert.notEqual(refs.apiKeyEnv, refs.controlKeyEnv);
		assert.notEqual(refs.apiKeyEnv, LEGACY_RUNTIME_REF);
		assert.notEqual(refs.controlKeyEnv, LEGACY_CONTROL_REF);
	}
});

test("config normalises the account registry and drops any raw secret-shaped field", () => {
	const config = Config({
		accounts: [
			{ id: "legacy", email: "a@example.com", workspaceId: "ws-a", apiKeyEnv: LEGACY_RUNTIME_REF, controlKeyEnv: LEGACY_CONTROL_REF, runtimeKey: "sk-must-not-persist" },
			{ id: "acc_second", label: "备用", email: "b@example.com", enabled: false, runtimeKey: "sk-also-dropped" }
		],
		routingMode: "manual",
		activeAccountId: "legacy"
	});
	assert.equal(config.routingMode, "manual");
	assert.equal(config.activeAccountId, "legacy");
	assert.equal(config.accounts.length, 2);
	assert.equal(config.accounts[1].apiKeyEnv, refsForAccount("acc_second").apiKeyEnv);
	assert.equal(config.accounts[1].enabled, false);
	assert.equal(JSON.stringify(config).includes("sk-must-not-persist"), false);
	assert.equal(JSON.stringify(config).includes("runtimeKey"), false);
	assert.equal(config.accountsInitialized, false);
});

test("invalid account registries are refused with a path", () => {
	const issues = [];
	assert.deepEqual(normalizeAccountList("not-an-array", issues), []);
	assert.match(issues[0].path.join("."), /accounts/);
	assert.throws(() => Config({ accounts: [{ id: "bad-id" }] }), /accounts\.0\.id/);
	assert.throws(() => Config({ accounts: [{ id: "a" }, { id: "a" }] }), /duplicate account id/);
	assert.throws(() => Config({ accounts: [{ id: "a", apiKeyEnv: "SAME", controlKeyEnv: "SAME" }] }), /must differ/);
	assert.throws(() => Config({ accounts: [{ id: "a" }, { id: "b", apiKeyEnv: refsForAccount("a").apiKeyEnv }] }), /used by another account/);
	assert.throws(() => Config({ accounts: [{ id: "a", enabled: "yes" }] }), /enabled/);
	assert.throws(() => Config({ routingMode: "round-robin" }), /routingMode/);
});

test("sign-in fills the legacy placeholder, appends other accounts, and upserts a repeat login", () => {
	const base = { apiKeyEnv: LEGACY_RUNTIME_REF, accountEmail: "", workspaceId: "" };
	const first = mergeSignedInAccount(base, { email: "a@example.com", uid: "uid-a", workspaceId: "ws-a", now: 10 });
	assert.equal(first.created, false);
	assert.equal(first.account.id, "legacy");
	assert.equal(first.account.email, "a@example.com");
	assert.equal(first.accounts.length, 1);

	const config = { ...base, accounts: first.accounts, accountsInitialized: true };
	const second = mergeSignedInAccount(config, { email: "b@example.com", uid: "uid-b", workspaceId: "ws-b", now: 20 });
	assert.equal(second.created, true);
	assert.notEqual(second.account.id, "legacy");
	assert.equal(second.accounts.length, 2);
	assert.equal(second.accounts[1].email, "b@example.com");
	assert.notEqual(second.accounts[1].apiKeyEnv, second.accounts[0].apiKeyEnv);
	assert.notEqual(second.accounts[1].controlKeyEnv, second.accounts[0].controlKeyEnv);

	const again = mergeSignedInAccount({ ...config, accounts: second.accounts }, { email: "B@example.com", uid: "uid-b", workspaceId: "ws-b2", now: 30 });
	assert.equal(again.created, false);
	assert.equal(again.accounts.length, 2);
	assert.equal(again.account.id, second.account.id);
	assert.equal(again.account.workspaceId, "ws-b2");
	assert.equal(again.account.addedAt, 20);

	// Explicit re-auth updates the targeted account and keeps its refs.
	const reauth = mergeSignedInAccount({ ...config, accounts: second.accounts }, { email: "changed@example.com", uid: "uid-b", targetAccountId: second.account.id });
	assert.equal(reauth.account.id, second.account.id);
	assert.equal(reauth.account.apiKeyEnv, second.account.apiKeyEnv);
	assert.equal(reauth.account.email, "changed@example.com");
	assert.throws(() => mergeSignedInAccount({ ...config, accounts: second.accounts }, { targetAccountId: "missing" }), /no longer exists/);
});

test("after the last account is removed a new sign-in gets fresh, non-legacy refs", () => {
	const merged = mergeSignedInAccount({ accounts: [], accountsInitialized: true }, { email: "c@example.com", uid: "uid-c", workspaceId: "ws-c" });
	assert.equal(merged.created, true);
	assert.notEqual(merged.account.id, "legacy");
	assert.notEqual(merged.account.apiKeyEnv, LEGACY_RUNTIME_REF);
	assert.equal(merged.account.controlKeyEnv, refsForAccount(merged.account.id).controlKeyEnv);
});

test("the public account view reports credential presence without values", () => {
	const account = { id: "acc_x", label: "工作", email: "x@example.com", uid: "u", workspaceId: "ws", enabled: true, apiKeyEnv: "R", controlKeyEnv: "C", addedAt: 5 };
	const view = publicAccount(account, { runtimeConfigured: true, controlConfigured: false });
	assert.deepEqual(view, {
		id: "acc_x", label: "工作", email: "x@example.com", uid: "u", workspaceId: "ws", enabled: true,
		apiKeyEnv: "R", controlKeyEnv: "C", addedAt: 5, legacy: false, runtimeConfigured: true, controlConfigured: false
	});
});
