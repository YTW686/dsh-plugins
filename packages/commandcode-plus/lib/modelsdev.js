// @ts-check
/**
 * Live model metadata from Command Code's section of `models.dev`, delegated to
 * `@yumusb/dsh-plugin-kit/modelsdev`.
 *
 * @module dsh-commandcode-plus/modelsdev
 */

import {
	MODELS_DEV_URL,
	effortLevels,
	extractCanonicalIndex,
	extractCatalog as kitExtractCatalog,
	fetchModelsDevBundle as kitFetchModelsDevBundle,
	normalizeModel,
	protocolForNpm,
	supportedModalities
} from "@yumusb/dsh-plugin-kit/modelsdev";

export const MODELS_DEV_PROVIDER = "commandcode";
export { MODELS_DEV_URL, effortLevels, extractCanonicalIndex, normalizeModel, protocolForNpm, supportedModalities };

/** @typedef {Record<string, any>} ExternalEntry */

/**
 * @param {unknown} payload
 * @returns {Map<string, ExternalEntry>}
 */
export function extractCatalog(payload) {
	return kitExtractCatalog(payload, MODELS_DEV_PROVIDER);
}

/**
 * @param {number} timeoutMs
 * @returns {Promise<{ catalog: Map<string, ExternalEntry>, canonical: Map<string, ExternalEntry> }>}
 */
export function fetchModelsDevBundle(timeoutMs) {
	return kitFetchModelsDevBundle(timeoutMs, MODELS_DEV_PROVIDER);
}
