// @ts-check
/**
 * OpenDesign deployment regions. Each region has its own control plane,
 * gateway default, credential slots and public model catalog.
 *
 * @module dsh-opendesign-plus/regions
 */

/** @typedef {"global"|"cn"} RegionId */

/** @type {readonly RegionId[]} */
export const REGION_IDS = Object.freeze(["global", "cn"]);

/** @type {RegionId} */
export const DEFAULT_REGION = "global";

export const REGIONS = Object.freeze({
	global: Object.freeze({
		id: "global",
		controlApiOrigin: "https://amr-api.open-design.ai",
		defaultBaseURL: "https://amr-link.open-design.ai/v1"
	}),
	cn: Object.freeze({
		id: "cn",
		controlApiOrigin: "https://api.opendesign.cn",
		defaultBaseURL: "https://api.opendesign.cn/v1"
	})
});

/** @param {unknown} value @returns {RegionId} */
export function normalizeRegion(value) {
	return value === "cn" ? "cn" : DEFAULT_REGION;
}

/** @param {unknown} value */
export function regionSettings(value) {
	return REGIONS[normalizeRegion(value)];
}

/** @param {unknown} value */
export function controlApiOrigin(value) {
	return regionSettings(value).controlApiOrigin;
}

/** @param {unknown} value */
export function defaultBaseURL(value) {
	return regionSettings(value).defaultBaseURL;
}

/** @param {unknown} value */
export function controlKeyRef(value) {
	return normalizeRegion(value) === "cn" ? "OPENDESIGN_CN_CONTROL_KEY" : "OPENDESIGN_CONTROL_KEY";
}

/**
 * The runtime key ref is distinct per region so a CN login never overwrites a
 * global token. The global ref stays configurable for existing installations.
 * @param {unknown} region
 * @param {string} [globalRef]
 */
export function runtimeKeyRef(region, globalRef = "OPENDESIGN_RUNTIME_KEY") {
	return normalizeRegion(region) === "cn" ? "OPENDESIGN_CN_RUNTIME_KEY" : globalRef;
}
