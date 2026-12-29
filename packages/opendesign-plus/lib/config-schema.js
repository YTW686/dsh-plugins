// @ts-check

import { MODEL_SOURCES, WIRE_PROTOCOLS, createConfigSchema } from "@yumusb/dsh-plugin-kit/config-schema";
import { REGION_IDS } from "./regions.js";

// A checkout-installed plugin may have no resolvable node_modules beyond
// @yumusb/dsh-plugin-kit, so keep the settings schema delegating to the
// dependency-free kit validator + DSH descriptor.

export const DEFAULTS = Object.freeze({
	providerRoute: "opendesign-plus",
	region: "global",
	baseURL: "https://amr-link.open-design.ai/v1",
	globalBaseURL: "https://amr-link.open-design.ai/v1",
	cnBaseURL: "https://api.opendesign.cn/v1",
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
	/** Domestic region account metadata, kept separate from the global slot. */
	cnAccountEmail: "",
	cnWorkspaceId: "",
	/**
	 * `catalog` serves everything the live gateway lists while `models` is
	 * empty; `selected` serves EXACTLY `models` (an empty list means nothing
	 * enabled).
	 */
	modelSource: "catalog",
	cnModelSource: "catalog",
	retries: 3,
	timeoutMs: 15000,
	streamTimeoutMs: 300000,
	defaultContextWindow: 1048576,
	defaultMaxTokens: 32768,
	models: Object.freeze([]),
	cnModels: Object.freeze([])
});

export { MODEL_SOURCES, REGION_IDS, WIRE_PROTOCOLS };

const SCALARS = Object.freeze({
	providerRoute: "string",
	region: "string",
	baseURL: "string",
	globalBaseURL: "string",
	cnBaseURL: "string",
	apiKeyEnv: "string",
	defaultApi: "string",
	showUsage: "boolean",
	accountEmail: "string",
	workspaceId: "string",
	cnAccountEmail: "string",
	cnWorkspaceId: "string",
	modelSource: "string",
	cnModelSource: "string",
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
	extraValidate(value, issues) {
		if (!REGION_IDS.includes(/** @type {any} */ (value.region))) {
			issues.push({ message: `region must be one of ${REGION_IDS.join(", ")}`, path: ["region"] });
		}
		if (typeof value.baseURL !== "string" || !/^https?:\/\/[^/]/.test(value.baseURL)) {
			issues.push({ message: "baseURL must start with http:// or https://", path: ["baseURL"] });
		}
		for (const field of ["globalBaseURL", "cnBaseURL"]) {
			if (typeof value[field] !== "string" || !/^https?:\/\/[^/]/.test(value[field])) {
				issues.push({ message: `${field} must start with http:// or https://`, path: [field] });
			}
		}
		if (typeof value.apiKeyEnv !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value.apiKeyEnv)) {
			issues.push({ message: "apiKeyEnv must be an environment-variable style name", path: ["apiKeyEnv"] });
		}
		if (!WIRE_PROTOCOLS.includes(/** @type {string} */ (value.defaultApi))) {
			issues.push({ message: `defaultApi must be one of ${WIRE_PROTOCOLS.join(", ")}`, path: ["defaultApi"] });
		}
		if (!MODEL_SOURCES.includes(/** @type {string} */ (value.cnModelSource))) {
			issues.push({ message: `cnModelSource must be one of ${MODEL_SOURCES.join(", ")}`, path: ["cnModelSource"] });
		}
	},
	modelFields: ["models", "cnModels"]
});
