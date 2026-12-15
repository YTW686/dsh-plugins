// @ts-check
/**
 * Shared model catalog resolution, capability tags, and `modelSource` serving
 * rules across `dsh-*-plus` plugins.
 *
 * @module @yumusb/dsh-plugin-kit/catalog
 */

/**
 * Normalize DSH's `locale` preference (`"zh"` | `"en"`), defaulting to `"zh"`.
 * @param {unknown} preference
 * @returns {"zh"|"en"}
 */
export function normalizeLocale(preference) {
	return preference === "en" ? "en" : "zh";
}

/** Capability tag labels per UI language. */
export const CAPABILITY_TAGS = Object.freeze({
	zh: { reasoning: "推理", image: "图文" },
	en: { reasoning: "Reasoning", image: "Image" }
});

/**
 * Capability tags for one model in the active UI language.
 * @param {{ reasoning?: boolean, input?: readonly string[] } | undefined} cap
 * @param {"zh"|"en"} [locale]
 * @returns {string[]}
 */
export function capabilityTags(cap, locale = "zh") {
	const labels = CAPABILITY_TAGS[locale] ?? CAPABILITY_TAGS.zh;
	const tags = [];
	if (cap?.reasoning === true) tags.push(labels.reasoning);
	if (Array.isArray(cap?.input) && cap.input.includes("image")) tags.push(labels.image);
	return tags;
}

/**
 * User-facing display name for one catalog entry: vendor name plus capability
 * tags in the active language.
 * @param {{ name?: string, reasoning?: boolean, input?: readonly string[] } | undefined} cap
 * @param {"zh"|"en"} [locale]
 * @returns {string|undefined}
 */
export function displayName(cap, locale = "zh") {
	if (cap?.name === undefined) return undefined;
	const tags = capabilityTags(cap, locale);
	return tags.length > 0 ? `${cap.name} · ${tags.join(" · ")}` : cap.name;
}

/**
 * A configured modalities list, or `undefined` when empty/absent so migrated
 * `input: []` entries defer to the live catalog.
 * @param {unknown} value
 * @returns {readonly string[]|undefined}
 */
export function declaredInput(value) {
	return Array.isArray(value) && value.length > 0 ? value : undefined;
}

/**
 * Merge one configured entry over live catalog facts field by field.
 * @param {string} id
 * @param {Record<string, unknown> & { id?: string }} [entry]
 * @param {Map<string, Record<string, any>>} [live]
 * @param {"zh"|"en"} [locale]
 * @param {object} [opts]
 * @param {readonly string[]} [opts.extraCatalogFields] - extra catalog-only keys (e.g. `defaultEffort`, `kind`).
 * @param {readonly string[]} [opts.extraMergedFields] - extra keys where `entry?.[k] ?? cap[k]` applies (e.g. `minimumPlan`).
 * @returns {Record<string, any>}
 */
export function resolveEntry(id, entry, live, locale = "zh", opts = {}) {
	const cap = live?.get(id) ?? {};
	const efforts = entry?.efforts ?? cap.efforts;
	const base = entry?.name ?? cap.name;
	const isCatalogName = cap.name !== undefined && base === cap.name;
	/** @type {Record<string, any>} */
	const resolved = {
		name: base === undefined ? undefined : isCatalogName ? displayName(cap, locale) : base,
		contextWindow: /** @type {any} */ (entry?.contextWindow) ?? cap.contextWindow,
		maxTokens: /** @type {any} */ (entry?.maxTokens) ?? cap.maxTokens,
		input: declaredInput(entry?.input) ?? cap.input,
		reasoning: /** @type {any} */ (entry?.reasoning) ?? cap.reasoning,
		efforts: Array.isArray(efforts) ? efforts : undefined,
		offWire: /** @type {any} */ (entry?.offWire) ?? cap.offWire ?? null,
		api: /** @type {any} */ (entry?.api) ?? cap.api
	};
	if (Array.isArray(opts.extraMergedFields)) {
		for (const key of opts.extraMergedFields) {
			resolved[key] = entry?.[key] ?? cap[key];
		}
	}
	if (Array.isArray(opts.extraCatalogFields)) {
		for (const key of opts.extraCatalogFields) {
			resolved[key] = cap[key];
		}
	}
	return resolved;
}

/**
 * Persisted settings fields for one model entry (locale-neutral name plus
 * capacities, modalities, thinking levels, and wire protocol).
 * @param {string} id
 * @param {Map<string, Record<string, any>>} [live]
 * @param {string} [apiOverride]
 * @returns {Record<string, unknown> & { id: string }}
 */
export function catalogEntryFields(id, live, apiOverride) {
	const cap = live?.get(id) ?? {};
	const api = apiOverride !== undefined ? apiOverride : cap.api;
	return {
		id,
		...(cap.name !== undefined ? { name: cap.name } : {}),
		...(cap.contextWindow !== undefined ? { contextWindow: cap.contextWindow } : {}),
		...(cap.maxTokens !== undefined ? { maxTokens: cap.maxTokens } : {}),
		...(Array.isArray(cap.input) && cap.input.length > 0 ? { input: [...cap.input] } : {}),
		...(cap.reasoning !== undefined ? { reasoning: cap.reasoning } : {}),
		...(Array.isArray(cap.efforts) && cap.efforts.length > 0 ? { efforts: [...cap.efforts] } : {}),
		...(cap.offWire !== undefined ? { offWire: cap.offWire } : {}),
		...(api !== undefined ? { api } : {})
	};
}

/**
 * Every model id the live catalog lists, accepting either a catalog `Map` or an
 * ordered iterable of ids.
 * @param {Map<string, any> | Iterable<string> | undefined | null} [live]
 * @returns {string[]}
 */
export function catalogIds(live) {
	if (live === undefined || live === null) return [];
	return live instanceof Map ? [...live.keys()] : [...live];
}

/**
 * Model entries a route actually serves under `"catalog"` vs `"selected"`.
 * @param {ReadonlyArray<Record<string, unknown> & { id: string }>} configured
 * @param {string} [modelSource]
 * @param {Map<string, any> | Iterable<string> | undefined | null} [live]
 * @returns {Array<Record<string, unknown> & { id: string }>}
 */
export function servedEntries(configured, modelSource, live) {
	if (modelSource === "selected") return [...configured];
	if (configured.length > 0) return [...configured];
	return catalogIds(live).map((id) => ({ id }));
}
