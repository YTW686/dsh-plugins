// @ts-check

import { MODEL_SOURCES, WIRE_PROTOCOLS, createConfigSchema } from "@yumusb/dsh-plugin-kit/config-schema";

// A checkout-installed plugin may have no resolvable node_modules beyond
// @yumusb/dsh-plugin-kit, so keep the settings schema delegating to the
// dependency-free kit validator + DSH descriptor.

export const DEFAULTS = Object.freeze({
	providerRoute: "opencode-go-plus",
	baseURL: "https://opencode.ai/zen/go",
	apiKeyEnv: "OPENCODE_GO_API_KEY",
	/**
	 * Where the served model list comes from: `catalog` serves everything the
	 * live catalog lists while `models` is empty, `selected` serves EXACTLY
	 * `models` (so an empty list means "nothing enabled" rather than
	 * "everything"). The apply route writes `selected` whenever a user commits a
	 * pick, which is what makes "disable every model" expressible.
	 */
	modelSource: "catalog",
	retries: 3,
	timeoutMs: 15000,
	/**
	 * Per-request timeout for a CHAT call, distinct from `timeoutMs` (metadata
	 * and listing calls).
	 */
	streamTimeoutMs: 300000,
	defaultContextWindow: 262144,
	defaultMaxTokens: 32768,
	/**
	 * Show the plan-usage widget in the sidebar (`sidebar.footer.action`).
	 * `false` switches the feature off completely.
	 */
	showUsage: true,
	models: Object.freeze([])
});

/** The allowed `modelSource` values. */
export { MODEL_SOURCES, WIRE_PROTOCOLS };

const SCALARS = Object.freeze({
	providerRoute: "string",
	baseURL: "string",
	apiKeyEnv: "string",
	modelSource: "string",
	retries: "number",
	timeoutMs: "number",
	streamTimeoutMs: "number",
	defaultContextWindow: "number",
	defaultMaxTokens: "number",
	showUsage: "boolean"
});

export const Config = createConfigSchema({
	vendor: "dsh-opencode-go-plus",
	defaults: DEFAULTS,
	scalars: SCALARS
});
