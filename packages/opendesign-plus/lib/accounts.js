// @ts-check
/**
 * Multi-account registry helpers.
 *
 * Accounts are grouped into independent pools per OpenDesign region. A profile
 * that predates multi-account support has one implicit account per region: the
 * legacy global runtime/control key pair plus `accountEmail`/`workspaceId`, and
 * the legacy China runtime/control key pair plus `cnAccountEmail`/`cnWorkspaceId`.
 * Each region materialises its own implicit `legacy` account lazily, keeping
 * the original credential names so upgrading never asks the user to sign in
 * again and sibling tools that still read `OPENDESIGN_CONTROL_KEY` keep working.
 *
 * @module dsh-opendesign-plus/accounts
 */

import { randomBytes } from "node:crypto";
import { normalizeRegion } from "./regions.js";

export const LEGACY_ACCOUNT_ID = "legacy";
export const LEGACY_RUNTIME_REF = "OPENDESIGN_RUNTIME_KEY";
export const LEGACY_CONTROL_REF = "OPENDESIGN_CONTROL_KEY";
export const LEGACY_CN_RUNTIME_REF = "OPENDESIGN_CN_RUNTIME_KEY";
export const LEGACY_CN_CONTROL_REF = "OPENDESIGN_CN_CONTROL_KEY";
export const ACCOUNT_ID_RE = /^[A-Za-z0-9_]{1,48}$/;
export const ENV_REF_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Settings fields that hold one region's account pool and routing state. */
export const REGION_ACCOUNT_FIELDS = Object.freeze({
	global: Object.freeze({
		list: "accounts",
		initialized: "accountsInitialized",
		routingMode: "routingMode",
		activeAccountId: "activeAccountId",
		email: "accountEmail",
		workspaceId: "workspaceId"
	}),
	cn: Object.freeze({
		list: "cnAccounts",
		initialized: "cnAccountsInitialized",
		routingMode: "cnRoutingMode",
		activeAccountId: "cnActiveAccountId",
		email: "cnAccountEmail",
		workspaceId: "cnWorkspaceId"
	})
});

/** @param {unknown} region */
export function accountFields(region) {
	return REGION_ACCOUNT_FIELDS[/** @type {"global"|"cn"} */ (normalizeRegion(region))];
}

/** A stable key for state that must never mix two regions or two accounts. */
export function accountStateKey(region, accountId) {
	return `${normalizeRegion(region)}:${accountId}`;
}

/** A fresh opaque account id; safe to embed in an environment-style ref name. */
export function newAccountId() {
	return `acc_${randomBytes(8).toString("hex")}`;
}

/**
 * Credential reference names owned by one account in one region. Only the names
 * are stored in settings; the secret values live in DSH's credentials service.
 * @param {string} id
 * @param {unknown} [region]
 * @param {string} [legacyRuntimeRef]
 * @returns {{ apiKeyEnv: string, controlKeyEnv: string }}
 */
export function refsForAccount(id, region = "global", legacyRuntimeRef = LEGACY_RUNTIME_REF) {
	const normalized = normalizeRegion(region);
	if (id === LEGACY_ACCOUNT_ID) {
		if (normalized === "cn") return { apiKeyEnv: LEGACY_CN_RUNTIME_REF, controlKeyEnv: LEGACY_CN_CONTROL_REF };
		return { apiKeyEnv: legacyRuntimeRef || LEGACY_RUNTIME_REF, controlKeyEnv: LEGACY_CONTROL_REF };
	}
	const key = String(id).toUpperCase().replace(/[^A-Z0-9_]/g, "_");
	const prefix = normalized === "cn" ? "OPENDESIGN_PLUS_CN_" : "OPENDESIGN_PLUS_";
	return {
		apiKeyEnv: `${prefix}${key}_RUNTIME`,
		controlKeyEnv: `${prefix}${key}_CONTROL`
	};
}

/** The implicit single account every pre-multi-account profile starts with in one region. */
export function legacyAccount(config, region = "global") {
	const normalized = normalizeRegion(region);
	const refs = refsForAccount(LEGACY_ACCOUNT_ID, normalized, config?.apiKeyEnv);
	return {
		id: LEGACY_ACCOUNT_ID,
		label: "",
		email: typeof (normalized === "cn" ? config?.cnAccountEmail : config?.accountEmail) === "string"
			? (normalized === "cn" ? config.cnAccountEmail : config.accountEmail)
			: "",
		uid: "",
		workspaceId: typeof (normalized === "cn" ? config?.cnWorkspaceId : config?.workspaceId) === "string"
			? (normalized === "cn" ? config.cnWorkspaceId : config.workspaceId)
			: "",
		enabled: true,
		apiKeyEnv: refs.apiKeyEnv,
		controlKeyEnv: refs.controlKeyEnv,
		addedAt: 0
	};
}

/**
 * The accounts this profile really has in one region. Before the first
 * multi-account write in that region, an empty list means "legacy single
 * account"; after removing the last account the region's initialized flag is
 * true and the empty list is honoured.
 * @param {Record<string, any>} config
 * @param {unknown} [region]
 * @returns {Array<Record<string, any>>}
 */
export function effectiveAccounts(config, region = "global") {
	const fields = accountFields(region);
	const configured = Array.isArray(config?.[fields.list]) ? config[fields.list] : [];
	if (configured.length > 0) return configured;
	if (config?.[fields.initialized] === true) return [];
	return [legacyAccount(config, region)];
}

/** @param {Record<string, any>} account */
export function isLegacyAccount(account) {
	return account?.id === LEGACY_ACCOUNT_ID;
}

/**
 * The first account is the legacy projection (`accountEmail`/`workspaceId` or
 * the CN fields), the default reset-card target for old callers, and the
 * fallback top-level quota entry. Routing priority follows array order too.
 * @param {Record<string, any>} config
 * @param {unknown} [region]
 */
export function primaryAccount(config, region = "global") {
	return effectiveAccounts(config, region)[0] ?? null;
}

/**
 * @param {Record<string, any>} config
 * @param {string} id
 * @param {unknown} [region]
 */
export function findAccount(config, id, region = "global") {
	if (typeof id !== "string" || id.length === 0) return null;
	return effectiveAccounts(config, region).find((account) => account.id === id) ?? null;
}

/**
 * Validate and normalise one region's account array. Unknown fields are dropped
 * so a raw settings edit can never persist a key value in config.
 * @param {unknown} raw
 * @param {Array<{ message: string, path: string[] }>} issues
 * @param {unknown} [region]
 * @returns {Array<Record<string, any>>}
 */
export function normalizeAccountList(raw, issues, region = "global") {
	if (raw === undefined || raw === null) return [];
	if (!Array.isArray(raw)) {
		issues.push({ message: "expected array", path: ["accounts"] });
		return [];
	}
	const accounts = [];
	const ids = new Set();
	const refs = new Set();
	raw.forEach((entry, index) => {
		const at = `accounts.${index}`;
		if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
			issues.push({ message: "expected object", path: [at] });
			return;
		}
		const source = /** @type {Record<string, any>} */ (entry);
		const id = typeof source.id === "string" ? source.id.trim() : "";
		if (!ACCOUNT_ID_RE.test(id)) {
			issues.push({ message: "id must match [A-Za-z0-9_]{1,48}", path: [`${at}.id`] });
			return;
		}
		if (ids.has(id)) issues.push({ message: `duplicate account id "${id}"`, path: [`${at}.id`] });
		ids.add(id);
		const text = (key, fallback = "") => {
			const value = source[key];
			if (value === undefined || value === null) return fallback;
			if (typeof value !== "string") {
				issues.push({ message: "expected string", path: [`${at}.${key}`] });
				return fallback;
			}
			return value.trim();
		};
		const defaults = refsForAccount(id, region);
		const label = text("label");
		if (label.length > 80) issues.push({ message: "label must be at most 80 characters", path: [`${at}.label`] });
		const email = text("email");
		const uid = text("uid");
		const workspaceId = text("workspaceId");
		let apiKeyEnv = text("apiKeyEnv", defaults.apiKeyEnv) || defaults.apiKeyEnv;
		let controlKeyEnv = text("controlKeyEnv", defaults.controlKeyEnv) || defaults.controlKeyEnv;
		if (!ENV_REF_RE.test(apiKeyEnv)) issues.push({ message: "apiKeyEnv must be an environment-variable style name", path: [`${at}.apiKeyEnv`] });
		if (!ENV_REF_RE.test(controlKeyEnv)) issues.push({ message: "controlKeyEnv must be an environment-variable style name", path: [`${at}.controlKeyEnv`] });
		if (apiKeyEnv === controlKeyEnv) issues.push({ message: "apiKeyEnv and controlKeyEnv must differ", path: [`${at}.controlKeyEnv`] });
		for (const ref of [apiKeyEnv, controlKeyEnv]) {
			if (refs.has(ref)) issues.push({ message: `credential reference "${ref}" is used by another account`, path: [`${at}.apiKeyEnv`] });
			refs.add(ref);
		}
		let enabled = true;
		if (source.enabled !== undefined && source.enabled !== null) {
			if (typeof source.enabled !== "boolean") issues.push({ message: "expected boolean", path: [`${at}.enabled`] });
			else enabled = source.enabled;
		}
		let addedAt = 0;
		if (source.addedAt !== undefined && source.addedAt !== null) {
			if (typeof source.addedAt !== "number" || !Number.isFinite(source.addedAt) || source.addedAt < 0) {
				issues.push({ message: "expected non-negative number", path: [`${at}.addedAt`] });
			} else addedAt = source.addedAt;
		}
		accounts.push({ id, label, email, uid, workspaceId, enabled, apiKeyEnv, controlKeyEnv, addedAt });
	});
	return accounts;
}

/**
 * Fold one successful device sign-in into one region's account list. Pure so
 * the upsert rules (explicit re-auth target, same uid/e-mail, filling the legacy
 * placeholder, or appending) are directly testable without HTTP.
 * @param {Record<string, any>} config
 * @param {{ email?: string, uid?: string, workspaceId?: string, targetAccountId?: string|null, now?: number }} input
 * @param {unknown} [region]
 */
export function mergeSignedInAccount(config, input, region = "global") {
	const accounts = effectiveAccounts(config, region).map((account) => ({ ...account }));
	const email = typeof input.email === "string" ? input.email.trim() : "";
	const uid = typeof input.uid === "string" ? input.uid.trim() : "";
	const workspaceId = typeof input.workspaceId === "string" ? input.workspaceId.trim() : "";
	const now = typeof input.now === "number" ? input.now : Date.now();
	let target = null;
	if (typeof input.targetAccountId === "string" && input.targetAccountId.length > 0) {
		target = accounts.find((account) => account.id === input.targetAccountId) ?? null;
		if (target === null) throw new Error("the account to sign in again no longer exists");
	} else if (uid.length > 0 || email.length > 0) {
		target = accounts.find((account) => (uid.length > 0 && account.uid === uid) || (email.length > 0 && account.email.toLowerCase() === email.toLowerCase())) ?? null;
	}
	if (target === null && accounts.length === 1 && accounts[0].id === LEGACY_ACCOUNT_ID && !accounts[0].email && !accounts[0].uid) {
		// Fresh install or first login after upgrading: fill the implicit legacy
		// account instead of leaving an unused placeholder next to the real one.
		target = accounts[0];
	}
	if (target !== null) {
		if (email.length > 0) target.email = email;
		if (uid.length > 0) target.uid = uid;
		if (workspaceId.length > 0) target.workspaceId = workspaceId;
		target.enabled = true;
		if (!target.addedAt) target.addedAt = now;
		return { accounts, account: target, created: false };
	}
	const id = newAccountId();
	const refs = refsForAccount(id, region);
	target = { id, label: "", email, uid, workspaceId, enabled: true, ...refs, addedAt: now };
	accounts.push(target);
	return { accounts, account: target, created: true };
}

/**
 * The safe view of an account for the settings card. Key values never enter
 * this object; only whether each credential currently resolves.
 * @param {Record<string, any>} account
 * @param {{ runtimeConfigured: boolean, controlConfigured: boolean }} status
 */
export function publicAccount(account, status) {
	return {
		id: account.id,
		label: account.label ?? "",
		email: account.email ?? "",
		uid: account.uid ?? "",
		workspaceId: account.workspaceId ?? "",
		enabled: account.enabled !== false,
		apiKeyEnv: account.apiKeyEnv,
		controlKeyEnv: account.controlKeyEnv,
		addedAt: account.addedAt ?? 0,
		legacy: isLegacyAccount(account),
		runtimeConfigured: status.runtimeConfigured === true,
		controlConfigured: status.controlConfigured === true
	};
}

/** A human label that never leaks a key. */
export function accountDisplayName(account) {
	return String(account?.label || account?.email || account?.uid || account?.id || "OpenDesign");
}
