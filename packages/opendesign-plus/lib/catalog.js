// @ts-check
/**
 * Model facts: OpenDesign's own live gateway list, its public pricing catalog,
 * and whatever the user overrides.
 *
 * There is deliberately NO built-in model table. A hand-maintained snapshot of
 * a gateway's models goes stale silently — it mislabels modalities and
 * predates models the gateway now serves — so instead:
 *
 *   1. `GET /v1/models` (AUTHENTICATED, unlike Command Code's) is authoritative
 *      for which models exist, their context length, output cap, input
 *      modalities and whether they reason;
 *   2. `https://open-design.ai/pricing/plans.json` (public) contributes the
 *      human names, the model kind (text/image/video/audio) and the plan tier
 *      each one needs;
 *   3. a configured entry overrides both field by field;
 *   4. what the card writes back to settings is a COMPLETE entry, so a
 *      deployment that is offline still serves exactly what it enabled.
 *
 * The gateway's list is authenticated, so it doubles as the credential check:
 * a bad key is refused there before any token is generated.
 *
 * @module dsh-opendesign-plus/catalog
 */

import {
	capabilityTags,
	catalogEntryFields,
	displayName,
	normalizeLocale,
	resolveEntry as kitResolveEntry
} from "@yumusb/dsh-plugin-kit/catalog";
import { normalizeRegion } from "./regions.js";

/** The public pricing document (no auth, ~40 KB). */
export const PLANS_URL = "https://open-design.ai/pricing/plans.json";
/** The domestic public plan/model catalog (no auth). */
export const CN_PLANS_URL = "https://api.opendesign.cn/api/v1/public/cn/go-plans";

export { capabilityTags, catalogEntryFields, displayName, normalizeLocale };

/** Vendor spellings a naive title-case would mangle. */
const VENDOR_WORDS = Object.freeze({
	deepseek: "DeepSeek",
	glm: "GLM",
	gpt: "GPT",
	kimi: "Kimi",
	mimo: "MiMo",
	minimax: "MiniMax",
	hunyuan: "Hunyuan",
	qwen: "Qwen",
	gemini: "Gemini",
	grok: "Grok",
	claude: "Claude",
	muse: "Muse",
	seedream: "Seedream",
	nano: "Nano",
	banana: "Banana",
	wan: "Wan",
	image: "Image",
	speech: "Speech",
	music: "Music",
	sfx: "SFX",
	atlas: "Atlas",
	tripo: "Tripo",
	happywan: "HappyWan",
	preview: "Preview",
	flash: "Flash",
	vision: "Vision",
	code: "Code",
	pro: "Pro",
	eco: "Eco",
	exp: "Exp",
	hy4: "Hy4"
});

/**
 * A readable name for a model id when the public catalog does not name it.
 *
 * `deepseek-v4.1-flash` → `DeepSeek V4.1 Flash`, `glm-5.3-flash` →
 * `GLM-5.3 Flash`, `claude-haiku-5.5` → `Claude Haiku 5.5`.
 * @param {string} id
 * @returns {string}
 */
export function prettifyId(id) {
	const pieces = String(id)
		.split(/[-_/]+/)
		.filter((part) => part.length > 0)
		.map((part) => {
			const lower = part.toLowerCase();
			if (VENDOR_WORDS[lower] !== undefined) return VENDOR_WORDS[lower];
			// a version token keeps its digits verbatim (`v4.1` → `V4.1`)
			if (/^v\d/.test(lower)) return "V" + part.slice(1);
			if (/^\d/.test(part)) return part;
			return part.charAt(0).toUpperCase() + part.slice(1);
		});
	// Vendor acronyms bind to their version with a hyphen (`GLM-5.3`, `GPT-6`),
	// while mixed-case names keep a space (`MiniMax M3.1`, `DeepSeek V4.1`) —
	// the vendor's own spelling in both cases.
	let out = "";
	pieces.forEach((piece, index) => {
		if (index === 0) {
			out = piece;
			return;
		}
		const previous = pieces[index - 1];
		const previousIsAcronym = /^[A-Z]{2,}$/.test(previous);
		const pieceIsVersion = /^\d/.test(piece);
		out += (previousIsAcronym && pieceIsVersion ? "-" : " ") + piece;
	});
	return out;
}

const DATED_SNAPSHOT_SUFFIX = /[-_](?:(?:20)?\d{2})?(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;
const TRAILING_NAME_DATE = /\s+(?:(?:20)?\d{2})?(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;

/**
 * Strip a trailing date snapshot suffix (`-1214`, `-20261214`, `_261214`) to
 * recover the floating base model id, or `null` when the id has none.
 * @param {unknown} id
 * @returns {string|null}
 */
export function datedSnapshotBase(id) {
	if (typeof id !== "string") return null;
	const trimmed = id.trim();
	return DATED_SNAPSHOT_SUFFIX.test(trimmed) ? trimmed.replace(DATED_SNAPSHOT_SUFFIX, "") : null;
}

/**
 * A model id with punctuation removed, so the gateway's `deepseek-v4.1-flash`
 * and the pricing catalog's `deepseek-v4-1-flash` compare equal.
 * @param {unknown} id
 * @returns {string}
 */
export function squashId(id) {
	return typeof id === "string" ? id.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
}

/**
 * Normalize one gateway `/v1/models` row into the plugin's catalog shape.
 * Only facts the row actually carries become fields, so the merge never
 * overwrites a catalog value with `undefined`.
 * @param {Record<string, unknown>} row
 * @returns {{ id: string, entry: Record<string, any> } | undefined}
 */
export function normalizeLiveModel(row) {
	if (row === null || typeof row !== "object") return undefined;
	const id = typeof row.id === "string" && row.id.length > 0 ? row.id : undefined;
	if (id === undefined) return undefined;
	/** @type {Record<string, unknown>} */
	const entry = {};
	const name = typeof row.name === "string" && row.name.length > 0 ? row.name : undefined;
	if (name !== undefined) entry.name = name;
	// `context_length` is the real window; `metadata.context_limit` repeats it
	const context = row.context_length ?? /** @type {any} */ (row.metadata)?.context_limit;
	if (typeof context === "number" && Number.isInteger(context) && context > 0) entry.contextWindow = context;
	const output = row.max_completion_tokens ?? /** @type {any} */ (row.metadata)?.output_budget;
	if (typeof output === "number" && Number.isInteger(output) && output > 0) entry.maxTokens = output;
	// THE multimodal fact: the gateway's own accepted input/output modalities
	const architecture = row.architecture !== null && typeof row.architecture === "object" ? /** @type {any} */ (row.architecture) : {};
	if (Array.isArray(architecture.input_modalities)) {
		const input = architecture.input_modalities.filter((modality) => modality === "text" || modality === "image");
		if (input.length > 0) entry.input = input;
	}
	if (Array.isArray(architecture.output_modalities)) {
		const outputs = architecture.output_modalities.filter((modality) => typeof modality === "string" && modality.length > 0);
		if (outputs.length > 0 && !outputs.includes("text")) entry.kind = outputs[0];
	}
	if (row.supports_reasoning === true) entry.reasoning = true;
	// A model's own default effort, when the gateway states one
	const defaultEffort = /** @type {any} */ (row.metadata)?.reasoning_effort;
	if (typeof defaultEffort === "string" && defaultEffort.length > 0) entry.defaultEffort = defaultEffort;
	for (const key of ["default", "enabled"]) {
		if (row[key] === false) entry[key] = false;
	}
	return { id, entry };
}

/**
 * The gateway's rows out of its `/v1/models` envelope.
 * @param {unknown} payload
 * @returns {Array<Record<string, unknown>>}
 */
export function extractRows(payload) {
	const data = /** @type {any} */ (payload)?.data;
	return Array.isArray(data) ? data.filter((row) => row !== null && typeof row === "object") : [];
}

/**
 * Fetch the gateway's live model list.
 *
 * Authenticated: a blank or wrong key answers `401 missing_api_key`, which is
 * exactly what makes this a credential check as well as a listing.
 * @param {string} baseURL
 * @param {string} apiKey
 * @param {{ timeoutMs?: number, retries?: number, fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function fetchLiveModels(baseURL, apiKey, { timeoutMs = 15000, retries = 2, fetchImpl = fetch } = {}) {
	const url = `${String(baseURL).replace(/\/+$/, "")}/models`;
	/** @type {unknown} */
	let lastError;
	for (let attempt = 0; attempt <= retries; attempt += 1) {
		try {
			const res = await fetchImpl(url, {
				headers: { accept: "application/json", authorization: `Bearer ${apiKey}` },
				signal: AbortSignal.timeout(timeoutMs)
			});
			if (res.status === 401 || res.status === 403) {
				throw new Error(`gateway /models rejected the credential (HTTP ${res.status})`);
			}
			if (!res.ok) throw new Error(`gateway /models ${res.status}`);
			const payload = await res.json();
			const rows = extractRows(payload);
			if (rows.length === 0) throw new Error("gateway /models returned no models");
			return rows;
		} catch (error) {
			lastError = error;
			// a refused credential will not become valid on a retry
			if (/\b40[13]\b/.test(error instanceof Error ? error.message : String(error))) break;
			if (attempt < retries) await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
		}
	}
	throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * Fetch the public pricing catalog. Optional: a failure only costs the pretty
 * names and tier metadata, never the model list itself.
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch, region?: unknown }} [options]
 * @returns {Promise<{ models: Map<string, Record<string, any>>, plans: Array<Record<string, any>>, error: string|null }>}
 */
export async function fetchPlans({ timeoutMs = 15000, fetchImpl = fetch, region = "global" } = {}) {
	const regionId = normalizeRegion(region);
	try {
		const res = await fetchImpl(regionId === "cn" ? CN_PLANS_URL : PLANS_URL, {
			headers: { accept: "application/json" },
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (!res.ok) throw new Error(`pricing catalog HTTP ${res.status}`);
		const payload = /** @type {any} */ (await res.json());
		/** @type {Map<string, Record<string, any>>} */
		const models = new Map();
		if (regionId === "cn") {
			for (const plan of Array.isArray(payload?.plans) ? payload.plans : []) {
				if (plan === null || typeof plan !== "object" || typeof plan.tier !== "string" || plan.tier.length === 0) continue;
				for (const row of Array.isArray(plan.models) ? plan.models : []) {
					if (row === null || typeof row !== "object") continue;
					const key = squashId(typeof row.slug === "string" && row.slug.length > 0 ? row.slug : row.publicModelId);
					if (key.length === 0) continue;
					let entry = models.get(key);
					if (entry === undefined) {
						entry = {
							id: typeof row.slug === "string" && row.slug.length > 0 ? row.slug : key,
							name: typeof row.name === "string" && row.name.length > 0 ? row.name : prettifyId(String(row.slug ?? key)),
							kind: row.type === "llm" || typeof row.type !== "string" ? "text" : row.type,
							apiOnly: false,
							tierAvailability: {}
						};
						models.set(key, entry);
					}
					entry.tierAvailability[plan.tier] = { available: true };
				}
			}
		} else if (Array.isArray(payload?.models)) {
			for (const row of payload.models) {
				if (row === null || typeof row !== "object") continue;
				const key = squashId(row.id);
				if (key.length === 0) continue;
				models.set(key, /** @type {Record<string, any>} */ (row));
			}
		}
		return { models, plans: Array.isArray(payload?.plans) ? payload.plans : [], error: null };
	} catch (error) {
		return { models: new Map(), plans: [], error: error instanceof Error ? error.message : String(error) };
	}
}

/**
 * The default selectable thinking levels for a reasoning model.
 *
 * The gateway accepted every value in this set on `deepseek-v4.1-flash` (one
 * request per value, reasoning tokens present in each answer). Per-model
 * overrides exist because a different model may accept a narrower set.
 */
export const DEFAULT_EFFORTS = Object.freeze(["minimal", "low", "medium", "high", "max"]);

/** The wire value that turns thinking off (verified: accepted, no reasoning). */
export const OFF_WIRE = "none";

/**
 * Merge the gateway's live list with the public pricing catalog.
 *
 * The gateway decides WHO exists and what the model can take; the pricing
 * catalog contributes names, the model KIND (text/image/video/audio) and the
 * tier each needs. Media models are catalogued but never served as chat models:
 * the gateway answers them on `/images/generations`-style routes, not on the
 * three chat wires, so listing them in the picker would only produce a call
 * that cannot stream.
 *
 * @param {ReadonlyArray<Record<string, unknown>>} liveRows
 * @param {Map<string, Record<string, any>>} [plans]
 * @returns {{ catalog: Map<string, Record<string, any>>, liveIds: string[], mediaIds: string[], unpriced: string[] }}
 */
export function mergeCatalog(liveRows, plans) {
	/** @type {Map<string, Record<string, any>>} */
	const catalog = new Map();
	/** @type {string[]} */
	const liveIds = [];
	/** @type {string[]} */
	const mediaIds = [];
	/** @type {string[]} */
	const unpriced = [];
	/** @type {Array<{ id: string, entry: Record<string, any> }>} */
	const normalizedRows = [];
	/** @type {Set<string>} */
	const seenIds = new Set();
	for (const row of liveRows) {
		const normalized = normalizeLiveModel(row);
		if (normalized === undefined || seenIds.has(normalized.id)) continue;
		seenIds.add(normalized.id);
		normalizedRows.push(normalized);
	}
	const squashedLiveIds = new Set(normalizedRows.map(({ id }) => squashId(id)));
	for (const { id, entry } of normalizedRows) {
		const directPriced = plans?.get(squashId(id));
		const snapshotBase = datedSnapshotBase(id);
		const basePriced = directPriced === undefined && snapshotBase !== null
			? plans?.get(squashId(snapshotBase))
			: undefined;
		const priced = directPriced ?? basePriced;
		const kind = typeof entry.kind === "string"
			? entry.kind
			: typeof priced?.kind === "string"
				? priced.kind
				: "text";
		let fallbackName = prettifyId(id);
		if (typeof directPriced?.name === "string" && directPriced.name.length > 0) {
			const pricedNameKey = squashId(directPriced.name);
			if (snapshotBase === null
				&& pricedNameKey !== squashId(id)
				&& squashedLiveIds.has(pricedNameKey)
				&& TRAILING_NAME_DATE.test(directPriced.name)) {
				const stripped = directPriced.name.replace(TRAILING_NAME_DATE, "").trim();
				fallbackName = stripped.length > 0 ? stripped : prettifyId(id);
			} else {
				fallbackName = directPriced.name;
			}
		}
		const merged = {
			...entry,
			name: entry.name ?? fallbackName,
			kind,
			...(typeof priced?.creditMultiplier === "number" ? { creditMultiplier: priced.creditMultiplier } : {}),
			...(priced?.tierAvailability !== undefined ? { tierAvailability: priced.tierAvailability } : {}),
			...(priced?.apiOnly === true ? { apiOnly: true } : {}),
			...(entry.reasoning === true
				? { efforts: [...DEFAULT_EFFORTS], offWire: OFF_WIRE, defaultEffort: entry.defaultEffort ?? "high" }
				: {})
		};
		catalog.set(id, merged);
		if (kind !== "text") {
			mediaIds.push(id);
			continue;
		}
		liveIds.push(id);
		if (priced === undefined) unpriced.push(id);
	}
	return { catalog, liveIds, mediaIds, unpriced };
}

export function resolveEntry(id, entry, catalog, locale = "zh") {
	return /** @type {any} */ (kitResolveEntry(id, entry, catalog, locale, {
		extraCatalogFields: ["defaultEffort", "kind", "creditMultiplier", "tierAvailability"]
	}));
}

/**
 * The model entries a route actually serves.
 *
 * `modelSource` disambiguates an empty list, which would otherwise be
 * overloaded: under `catalog` it means "I have not chosen, serve everything the
 * gateway lists", while under `selected` it means "I chose nothing". Without the
 * distinction, disabling the last model would silently re-enable everything.
 * @param {ReadonlyArray<Record<string, unknown> & { id: string }>} configured
 * @param {string} [modelSource] - "catalog" (default) or "selected".
 * @param {ReadonlyArray<string>} [liveIds] - ids the gateway lists, in its order.
 * @returns {Array<Record<string, unknown> & { id: string }>}
 */
export function servedEntries(configured, modelSource, liveIds) {
	if (modelSource === "selected") return [...configured];
	if (configured.length > 0) return [...configured];
	return catalogIds(liveIds).map((id) => ({ id }));
}

/**
 * Every model id the gateway lists, in gateway order. Empty when the list has
 * not loaded — there is no offline model list by design, only the entries the
 * user has configured.
 * @param {ReadonlyArray<string>} [liveIds]
 * @returns {string[]}
 */
export function catalogIds(liveIds) {
	return liveIds === undefined ? [] : [...liveIds];
}
