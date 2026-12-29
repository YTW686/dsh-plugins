// @ts-check
/**
 * Shared settings-schema factory and Standard Schema + DSH `toJSON()` builder
 * across `dsh-*-plus` plugins.
 *
 * Keeps plugins dependency-free (no `schemastery` runtime import) while emitting
 * the exact inert schema shape DSH 0.1.7+ expects (`meta`, `type`, `toJSON()`)
 * with automatically computed `uid` / `refs`.
 *
 * @module @yumusb/dsh-plugin-kit/config-schema
 */

/** Allowed `modelSource` values. */
export const MODEL_SOURCES = Object.freeze(["catalog", "selected"]);

/** Wire protocols a stored model entry may name. */
export const WIRE_PROTOCOLS = Object.freeze(["openai-completions", "anthropic-messages", "openai-responses"]);

const MODEL_STRINGS = Object.freeze(["name", "offWire"]);
const MODEL_INTS = Object.freeze(["contextWindow", "maxTokens"]);
const MODEL_STRING_ARRAYS = Object.freeze(["input", "efforts"]);

/**
 * Validate one configured model entry. Returns `{ issues }` or `{ entry }`.
 * @param {unknown} entry
 */
export function validateModelEntry(entry) {
	if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
		return { issues: [{ message: "expected object", path: [] }] };
	}
	const source = /** @type {Record<string, unknown>} */ (entry);
	if (typeof source.id !== "string" || source.id.length === 0) {
		return { issues: [{ message: "id must be a non-empty string", path: ["id"] }] };
	}
	/** @type {Record<string, unknown>} */
	const value = { id: source.id };
	/** @type {Array<{ message: string, path: string[] }>} */
	const issues = [];
	for (const key of MODEL_STRINGS) {
		const candidate = source[key];
		if (candidate === undefined || candidate === null) continue;
		if (typeof candidate !== "string" || candidate.length === 0) {
			issues.push({ message: "expected non-empty string", path: [key] });
		} else value[key] = candidate;
	}
	for (const key of MODEL_INTS) {
		const candidate = source[key];
		if (candidate === undefined || candidate === null) continue;
		if (typeof candidate !== "number" || !Number.isInteger(candidate) || candidate <= 0) {
			issues.push({ message: "expected positive integer", path: [key] });
		} else value[key] = candidate;
	}
	if (source.reasoning !== undefined && source.reasoning !== null) {
		if (typeof source.reasoning !== "boolean") issues.push({ message: "expected boolean", path: ["reasoning"] });
		else value.reasoning = source.reasoning;
	}
	for (const key of MODEL_STRING_ARRAYS) {
		const candidate = source[key];
		if (candidate === undefined || candidate === null) continue;
		if (!Array.isArray(candidate) || candidate.some((item) => typeof item !== "string")) {
			issues.push({ message: "expected array of strings", path: [key] });
		} else value[key] = candidate;
	}
	if (source.api !== undefined && source.api !== null) {
		if (!WIRE_PROTOCOLS.includes(/** @type {string} */ (source.api))) {
			issues.push({ message: `api must be one of ${WIRE_PROTOCOLS.join(", ")}`, path: ["api"] });
		} else value.api = source.api;
	}
	return issues.length > 0 ? { issues } : { entry: value };
}

/**
 * Create a dependency-free Standard Schema + DSH-compatible `Config(input)`.
 * @param {object} opts
 * @param {string} opts.vendor - Standard Schema vendor (e.g. plugin package name).
 * @param {Record<string, any>} opts.defaults - Full default config object (must include `models`).
 * @param {Record<string, "string"|"number"|"boolean">} opts.scalars - Scalar field types.
 * @param {(value: Record<string, any>, issues: Array<{ message: string, path: string[] }>, source: Record<string, unknown>) => void} [opts.extraValidate]
 * @param {string[]} [opts.modelFields] - model-array fields; defaults to `["models"]`.
 */
export function createConfigSchema({ vendor, defaults, scalars, extraValidate, modelFields }) {
	const arrayFields = Array.isArray(modelFields) && modelFields.length > 0 ? modelFields : ["models"];
	/** @param {unknown} input */
	function validate(input) {
		if (input !== undefined && input !== null && (typeof input !== "object" || Array.isArray(input))) {
			return { issues: [{ message: "expected object", path: [] }] };
		}
		const source = input == null ? {} : /** @type {Record<string, unknown>} */ (input);
		const value = { ...source };
		/** @type {Array<{ message: string, path: string[] }>} */
		const issues = [];
		for (const [key, type] of Object.entries(scalars)) {
			const candidate = source[key];
			if (candidate === undefined || candidate === null) value[key] = defaults[key];
			else if (typeof candidate !== type || (type === "number" && !Number.isFinite(candidate))) {
				issues.push({ message: `expected ${type}`, path: [key] });
			} else value[key] = candidate;
		}
		if (typeof value.providerRoute !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(value.providerRoute)) {
			issues.push({ message: "providerRoute must be a lowercase hyphenated route key", path: ["providerRoute"] });
		}
		if (!MODEL_SOURCES.includes(/** @type {string} */ (value.modelSource))) {
			issues.push({ message: `modelSource must be one of ${MODEL_SOURCES.join(", ")}`, path: ["modelSource"] });
		}
		if (typeof extraValidate === "function") {
			extraValidate(value, issues, source);
		}
		for (const field of arrayFields) {
			const models = source[field];
			if (models === undefined || models === null) value[field] = [];
			else if (!Array.isArray(models)) issues.push({ message: "expected array", path: [field] });
			else {
				/** @type {Array<Record<string, unknown>>} */
				const entries = [];
				models.forEach((entry, index) => {
					const result = validateModelEntry(entry);
					if (result.issues !== undefined) {
						for (const issue of result.issues) {
							issues.push({
								message: issue.message,
								path: [`${field}.${index}${issue.path.length > 0 ? `.${issue.path.join(".")}` : ""}`]
							});
						}
					} else entries.push(result.entry);
				});
				value[field] = entries;
			}
		}
		return issues.length > 0 ? { issues } : { value };
	}

	/** @param {unknown} input */
	function Config(input) {
		const result = validate(input);
		if (result.issues !== undefined) {
			const issue = result.issues[0];
			throw new TypeError(`${issue.path.length > 0 ? `$.${issue.path.join(".")} ` : ""}${issue.message}`);
		}
		return result.value;
	}

	Object.defineProperty(Config, "~standard", {
		value: { version: 1, vendor, validate }
	});
	Config.meta = Object.freeze({});
	Config.type = "custom";
	Config.toJSON = () => {
		/** @type {Record<number, any>} */
		const refs = {};
		/** @type {Record<string, number>} */
		const dict = {};
		let id = 1;
		for (const [key, type] of Object.entries(scalars)) {
			refs[id] = { type, meta: { default: defaults[key] } };
			dict[key] = id;
			id += 1;
		}
		for (const field of arrayFields) {
			refs[id] = { type: "array" };
			dict[field] = id;
			id += 1;
		}
		const rootId = id;
		refs[rootId] = { type: "object", meta: { default: {} }, dict };
		return { uid: rootId, refs };
	};
	return Config;
}
