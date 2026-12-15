// @ts-check
/**
 * Shared `models.dev` catalog parser and fetcher across `dsh-*-plus` plugins.
 *
 * @module @yumusb/dsh-plugin-kit/modelsdev
 */

export const MODELS_DEV_URL = "https://models.dev/api.json";

/** @type {Record<string, "openai-completions"|"anthropic-messages"|"openai-responses">} */
export const PROTOCOL_BY_NPM = Object.freeze({
	"@ai-sdk/openai-compatible": "openai-completions",
	"@ai-sdk/anthropic": "anthropic-messages",
	"@ai-sdk/openai": "openai-responses"
});

/**
 * Map one AI SDK package name to a wire protocol.
 * @param {unknown} npm
 * @returns {"openai-completions"|"anthropic-messages"|"openai-responses"|undefined}
 */
export function protocolForNpm(npm) {
	return typeof npm === "string" ? PROTOCOL_BY_NPM[npm] : undefined;
}

/**
 * Keep only modalities the plugin wires carry (`text` and `image`).
 * @param {unknown} modalities
 * @returns {readonly ("text"|"image")[]}
 */
export function supportedModalities(modalities) {
	if (!Array.isArray(modalities)) return [];
	/** @type {Array<"text"|"image">} */
	const kept = [];
	for (const modality of modalities) {
		if ((modality === "text" || modality === "image") && !kept.includes(modality)) kept.push(modality);
	}
	return kept;
}

/**
 * Flatten `model.reasoning_options` into selectable `efforts` and optional `offWire`.
 * @param {unknown} options
 * @returns {{ efforts: readonly string[], offWire: string|undefined }}
 */
export function effortLevels(options) {
	if (!Array.isArray(options)) return { efforts: [], offWire: undefined };
	/** @type {string[]} */
	const levels = [];
	/** @type {string|undefined} */
	let offWire;
	for (const option of options) {
		if (option === null || typeof option !== "object") continue;
		const values = /** @type {any} */ (option).values;
		if (!Array.isArray(values)) continue;
		for (const value of values) {
			if (typeof value !== "string" || value.length === 0) continue;
			if (value === "none") offWire = "none";
			else if (!levels.includes(value)) levels.push(value);
		}
	}
	return { efforts: levels, offWire };
}

/**
 * Normalize one `models.dev` model entry into internal catalog shape.
 * @param {Record<string, unknown>} model
 * @param {"openai-completions"|"anthropic-messages"|"openai-responses"} [defaultProtocol]
 * @returns {Record<string, any>}
 */
export function normalizeModel(model, defaultProtocol) {
	const limit = /** @type {any} */ (model).limit;
	const name = typeof model.name === "string" && model.name.length > 0 ? model.name : undefined;
	const contextWindow = Number.isInteger(limit?.context) && limit.context > 0 ? limit.context : undefined;
	const maxTokens = Number.isInteger(limit?.output) && limit.output > 0 ? limit.output : undefined;
	const input = supportedModalities(/** @type {any} */ (model).modalities?.input);
	const { efforts, offWire } = effortLevels(/** @type {any} */ (model).reasoning_options);
	const api = protocolForNpm(/** @type {any} */ (model).provider?.npm) ?? defaultProtocol;
	return {
		...(api !== undefined ? { api } : {}),
		...(name !== undefined ? { name } : {}),
		...(contextWindow !== undefined ? { contextWindow } : {}),
		...(maxTokens !== undefined ? { maxTokens } : {}),
		...(input.length > 0 ? { input } : {}),
		...(typeof model.reasoning === "boolean" ? { reasoning: model.reasoning } : {}),
		...(efforts.length > 0 ? { efforts } : {}),
		...(offWire !== undefined ? { offWire } : {})
	};
}

/**
 * Extract one provider's catalog from a `models.dev/api.json` payload.
 * @param {unknown} payload
 * @param {string} providerKey
 * @returns {Map<string, Record<string, any>>}
 */
export function extractCatalog(payload, providerKey) {
	const catalog = new Map();
	if (payload === null || typeof payload !== "object") return catalog;
	const provider = /** @type {any} */ (payload)[providerKey];
	const models = provider?.models;
	if (models === null || typeof models !== "object") return catalog;
	const defaultProtocol = protocolForNpm(provider?.npm);
	for (const [id, model] of Object.entries(models)) {
		if (id.length === 0 || model === null || typeof model !== "object") continue;
		catalog.set(id, normalizeModel(/** @type {Record<string, unknown>} */ (model), defaultProtocol));
	}
	return catalog;
}

/**
 * Cross-provider capability index keyed by `canonical_model_id`.
 * @param {unknown} payload
 * @returns {Map<string, Record<string, any>>}
 */
export function extractCanonicalIndex(payload) {
	const index = new Map();
	if (payload === null || typeof payload !== "object") return index;
	for (const provider of Object.values(/** @type {Record<string, unknown>} */ (payload))) {
		const models = /** @type {any} */ (provider)?.models;
		if (models === null || typeof models !== "object") continue;
		for (const model of Object.values(models)) {
			if (model === null || typeof model !== "object") continue;
			const canonical = /** @type {any} */ (model).canonical_model_id;
			if (typeof canonical !== "string" || canonical.length === 0 || index.has(canonical)) continue;
			index.set(canonical, normalizeModel(/** @type {Record<string, unknown>} */ (model)));
		}
	}
	return index;
}

/**
 * Fetch and normalize both one provider's catalog and the canonical capability
 * index from `models.dev`.
 * @param {number} timeoutMs
 * @param {string} providerKey
 * @returns {Promise<{ catalog: Map<string, Record<string, any>>, canonical: Map<string, Record<string, any>> }>}
 */
export async function fetchModelsDevBundle(timeoutMs, providerKey) {
	const res = await fetch(MODELS_DEV_URL, {
		headers: { accept: "application/json" },
		signal: AbortSignal.timeout(timeoutMs)
	});
	if (!res.ok) throw new Error(`models.dev ${res.status}`);
	const payload = await res.json();
	const catalog = extractCatalog(payload, providerKey);
	if (catalog.size === 0) throw new Error(`models.dev catalog has no ${providerKey} models`);
	return { catalog, canonical: extractCanonicalIndex(payload) };
}
