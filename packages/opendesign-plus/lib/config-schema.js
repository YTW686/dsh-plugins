// @ts-check

import { MODEL_SOURCES, WIRE_PROTOCOLS, createConfigSchema } from "@yumusb/dsh-plugin-kit/config-schema";
import { normalizeAccountList } from "./accounts.js";

// A checkout-installed plugin may have no resolvable node_modules beyond
// @yumusb/dsh-plugin-kit, so keep the settings schema delegating to the
// dependency-free kit validator + DSH descriptor.

export const DEFAULTS = Object.freeze({
	providerRoute: "opendesign-plus",
	baseURL: "https://amr-link.open-design.ai/v1",
	/**
	 * Credential holding the runtime key the OpenDesign account sign-in returns
	 * (same role as a model-gateway API key). There is no manual API-key input:
	 * the account sign-in is the only credential mechanism.
	 */
	apiKeyEnv: "OPENDESIGN_RUNTIME_KEY",
	/**
	 * The wire protocol used for a model whose stored entry records none.
	 */
	defaultApi: "openai-completions",
	/**
	 * Whether the plugin displays subscription usage & reset cards.
	 */
	showUsage: true,
	/** The signed-in account's e-mail (display only; never a credential). */
	accountEmail: "",
	/** Active workspace of the signed-in account (written on sign-in). */
	workspaceId: "",
	/**
	 * Multi-account registry. Empty on a legacy profile, which is treated as
	 * the implicit `legacy` account until the first account write.
	 */
	accounts: Object.freeze([]),
	/** True once `accounts` is authoritative (including an intentionally empty list). */
	accountsInitialized: false,
	/** `auto` pools accounts behind this route; `manual` pins one selected account. */
	routingMode: "auto",
	/** Account used by manual routing; empty means the first enabled account. */
	activeAccountId: "",
	/**
	 * `catalog` serves everything the live gateway lists while `models` is
	 * empty; `selected` serves EXACTLY `models` (an empty list means nothing
	 * enabled).
	 */
	modelSource: "catalog",
	retries: 3,
	timeoutMs: 15000,
	streamTimeoutMs: 300000,
	defaultContextWindow: 1048576,
	defaultMaxTokens: 32768,
	models: Object.freeze([])
});

export { MODEL_SOURCES, WIRE_PROTOCOLS };

const SCALARS = Object.freeze({
	providerRoute: "string",
	baseURL: "string",
	apiKeyEnv: "string",
	defaultApi: "string",
	showUsage: "boolean",
	accountEmail: "string",
	workspaceId: "string",
	accountsInitialized: "boolean",
	routingMode: "string",
	activeAccountId: "string",
	modelSource: "string",
	retries: "number",
	timeoutMs: "number",
	streamTimeoutMs: "number",
	defaultContextWindow: "number",
	defaultMaxTokens: "number"
});

export const Config = createConfigSchema({
	vendor: "dsh-opendesign-plus",
	defaults: DEFAULTS,
	scalars: SCALARS,
	extraValidate(value, issues, source) {
		if (typeof value.baseURL !== "string" || !/^https?:\/\/[^/]/.test(value.baseURL)) {
			issues.push({ message: "baseURL must start with http:// or https://", path: ["baseURL"] });
		}
		if (typeof value.apiKeyEnv !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value.apiKeyEnv)) {
			issues.push({ message: "apiKeyEnv must be an environment-variable style name", path: ["apiKeyEnv"] });
		}
		if (!WIRE_PROTOCOLS.includes(/** @type {string} */ (value.defaultApi))) {
			issues.push({ message: `defaultApi must be one of ${WIRE_PROTOCOLS.join(", ")}`, path: ["defaultApi"] });
		}
		if (!["auto", "manual"].includes(value.routingMode)) {
			issues.push({ message: "routingMode must be auto or manual", path: ["routingMode"] });
		}
		if (typeof value.activeAccountId !== "string" || (value.activeAccountId.length > 0 && !/^[A-Za-z0-9_]{1,48}$/.test(value.activeAccountId))) {
			issues.push({ message: "activeAccountId must be an account id or empty", path: ["activeAccountId"] });
		}
		value.accounts = normalizeAccountList(source.accounts, issues);
	}
});
