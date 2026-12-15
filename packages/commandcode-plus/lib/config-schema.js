// @ts-check

import { MODEL_SOURCES, WIRE_PROTOCOLS, createConfigSchema } from "@yumusb/dsh-plugin-kit/config-schema";

export const DEFAULTS = Object.freeze({
	providerRoute: "commandcode-plus",
	baseURL: "https://api.commandcode.ai/provider/v1",
	apiKeyEnv: "CMD_API_KEY",
	channel: "provider",
	alphaVersion: "1.53.1",
	showUsage: true,
	hideUnavailableModels: true,
	modelSource: "catalog",
	retries: 3,
	timeoutMs: 15000,
	streamTimeoutMs: 300000,
	defaultContextWindow: 262144,
	defaultMaxTokens: 32768,
	models: Object.freeze([])
});

export { MODEL_SOURCES, WIRE_PROTOCOLS };
export const CHANNELS = Object.freeze(["provider", "alpha"]);

const SCALARS = Object.freeze({
	providerRoute: "string",
	baseURL: "string",
	apiKeyEnv: "string",
	channel: "string",
	alphaVersion: "string",
	showUsage: "boolean",
	hideUnavailableModels: "boolean",
	modelSource: "string",
	retries: "number",
	timeoutMs: "number",
	streamTimeoutMs: "number",
	defaultContextWindow: "number",
	defaultMaxTokens: "number"
});

export const Config = createConfigSchema({
	vendor: "dsh-commandcode-plus",
	defaults: DEFAULTS,
	scalars: SCALARS,
	extraValidate(value, issues) {
		if (!CHANNELS.includes(/** @type {string} */ (value.channel))) {
			issues.push({ message: `channel must be one of ${CHANNELS.join(", ")}`, path: ["channel"] });
		}
		if (typeof value.alphaVersion !== "string" || !/^\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?$/.test(value.alphaVersion)) {
			issues.push({ message: "alphaVersion must be a version string like 1.53.1", path: ["alphaVersion"] });
		}
	}
});
