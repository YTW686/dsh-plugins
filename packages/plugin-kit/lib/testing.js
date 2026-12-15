// @ts-check
/**
 * Shared manifest and metadata assertions for `dsh-*-plus` plugins.
 *
 * @module @yumusb/dsh-plugin-kit/testing
 */

import assert from "node:assert/strict";

/** Supported DSH range enforced across all active `dsh-*-plus` plugins. */
export const DSH_SUPPORTED_RANGE = ">=0.1.0-rc.8 <0.4.0-0";

/** Host packages every `dsh-*-plus` plugin binds via `peerDependencies`. */
export const DSH_HOST_PEERS = Object.freeze([
	"@deepseek-ai/dsh-credentials",
	"@deepseek-ai/dsh-launch-environment",
	"@deepseek-ai/dsh-llm"
]);

/**
 * Assert that a plugin's `package.json` manifest stays aligned on DSH range,
 * peer dependencies, required `files`, `exports`, and metadata invariants.
 * @param {Record<string, any>} manifest
 * @param {object} opts
 * @param {string} opts.name
 * @param {string} opts.icon
 * @param {string} [opts.expectedDshRange]
 * @param {string} [opts.expectedNodeRange]
 * @param {boolean} [opts.checkPeerDeps]
 */
export function assertDshPluginManifest(
	manifest,
	{
		name,
		icon,
		expectedDshRange = DSH_SUPPORTED_RANGE,
		expectedNodeRange = ">=22.19.0",
		checkPeerDeps = true
	}
) {
	assert.equal(manifest.name, name);
	assert.match(manifest.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
	assert.equal(manifest.type, "module");
	assert.equal(manifest.exports?.["./locale/*.json"], "./locale/*.json");
	assert.equal(manifest.icon, icon);
	for (const requiredFile of ["assets/*.svg", "locale/*.json", "lib", "cordis.patch.yml"]) {
		assert.ok(Array.isArray(manifest.files) && manifest.files.includes(requiredFile), `${name} files must include ${requiredFile}`);
	}
	assert.equal(manifest.dsh?.bundle?.patch, "./cordis.patch.yml");
	assert.equal(manifest.engines?.node, expectedNodeRange);
	assert.equal(manifest.engines?.dsh, expectedDshRange);
	if (checkPeerDeps) {
		for (const peer of DSH_HOST_PEERS) {
			assert.equal(
				manifest.peerDependencies?.[peer],
				expectedDshRange,
				`${name} peerDependencies[${peer}] must stay aligned with engines.dsh (${expectedDshRange})`
			);
		}
	}
}
