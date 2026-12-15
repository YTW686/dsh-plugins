// @ts-check
/**
 * Live model metadata from OpenCode's published `models.dev` catalog,
 * delegated to `@yumusb/dsh-plugin-kit/modelsdev`.
 *
 * @module dsh-opencode-go-plus/modelsdev
 */

import {
	MODELS_DEV_URL,
	effortLevels,
	extractCatalog as kitExtractCatalog,
	fetchModelsDevBundle,
	normalizeModel,
	protocolForNpm,
	supportedModalities
} from "@yumusb/dsh-plugin-kit/modelsdev";

/** OpenCode GO's provider key in `models.dev/api.json`. */
export const MODELS_DEV_PROVIDER = "opencode-go";
export { MODELS_DEV_URL, effortLevels, normalizeModel, protocolForNpm, supportedModalities };

/** @typedef {Record<string, any>} ExternalEntry */

/**
 * Extract the `opencode-go` catalog from a `models.dev/api.json` payload.
 * @param {unknown} payload
 * @returns {Map<string, ExternalEntry>}
 */
export function extractCatalog(payload) {
	return kitExtractCatalog(payload, MODELS_DEV_PROVIDER);
}

/**
 * Fetch and parse `models.dev`'s `opencode-go` catalog.
 * @param {number} timeoutMs
 * @returns {Promise<Map<string, ExternalEntry>>}
 */
export async function fetchModelsDevCatalog(timeoutMs) {
	const { catalog } = await fetchModelsDevBundle(timeoutMs, MODELS_DEV_PROVIDER);
	return catalog;
}
