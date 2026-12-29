import assert from "node:assert/strict";
import test from "node:test";

import { Config, DEFAULTS, MODEL_SOURCES, WIRE_PROTOCOLS } from "../lib/config-schema.js";
import { SUPPORTED_PROTOCOLS } from "../lib/pi-wire.js";

test("defaults describe the OpenDesign gateway", () => {
	const config = Config({});
	assert.equal(config.providerRoute, "opendesign-plus");
	assert.equal(config.region, "global");
	assert.equal(config.baseURL, "https://amr-link.open-design.ai/v1");
	assert.equal(config.globalBaseURL, "https://amr-link.open-design.ai/v1");
	assert.equal(config.cnBaseURL, "https://api.opendesign.cn/v1");
	assert.equal(config.apiKeyEnv, "OPENDESIGN_RUNTIME_KEY");
	assert.equal(config.defaultApi, "openai-completions");
	assert.deepEqual(config.models, []);
	assert.deepEqual(config.cnModels, []);
	assert.equal(config.modelSource, "catalog");
	assert.equal(config.cnModelSource, "catalog");
});

test("the schema's protocols and the runtime's protocols agree", () => {
	assert.deepEqual([...WIRE_PROTOCOLS].sort(), [...SUPPORTED_PROTOCOLS].sort());
});

test("the schema and the adapter's defaults agree on the route key", () => {
	assert.match(DEFAULTS.providerRoute, /^[a-z0-9][a-z0-9-]*$/);
	assert.deepEqual([...MODEL_SOURCES], ["catalog", "selected"]);
});

test("invalid values are refused with the offending path", () => {
	assert.throws(() => Config({ baseURL: "amr-link" }), /baseURL/);
	assert.throws(() => Config({ providerRoute: "OpenDesign Plus" }), /providerRoute/);
	assert.throws(() => Config({ defaultApi: "grpc" }), /defaultApi/);
	assert.throws(() => Config({ region: "mars" }), /region/);
	assert.throws(() => Config({ cnBaseURL: "api.opendesign.cn" }), /cnBaseURL/);
	assert.throws(() => Config({ cnModelSource: "offline" }), /cnModelSource/);
	assert.throws(() => Config({ models: [{ id: "m", maxTokens: 0 }] }), /models\.0\.maxTokens/);
	assert.throws(() => Config({ cnModels: [{ id: "m", maxTokens: 0 }] }), /cnModels\.0\.maxTokens/);
	assert.throws(() => Config({ models: [{ id: "m", api: "soap" }] }), /models\.0\.api/);
});

test("model entries keep their recorded protocol and capacities", () => {
	const config = Config({
		models: [{ id: "deepseek-v4.1-flash", contextWindow: 1000000, maxTokens: 384000, input: ["text", "image"], api: "openai-completions" }]
	});
	assert.deepEqual(config.models[0], {
		id: "deepseek-v4.1-flash",
		contextWindow: 1000000,
		maxTokens: 384000,
		input: ["text", "image"],
		api: "openai-completions"
	});
	const domestic = Config({ region: "cn", cnModels: [{ id: "deepseek-v4.1-flash", api: "openai-completions" }] });
	assert.equal(domestic.region, "cn");
	assert.deepEqual(domestic.models, []);
	assert.deepEqual(domestic.cnModels, [{ id: "deepseek-v4.1-flash", api: "openai-completions" }]);
});

test("the legacy Schemastery descriptor exposes every scalar field", () => {
	const descriptor = Config.toJSON();
	const dict = descriptor.refs[descriptor.uid].dict;
	assert.ok(dict.showUsage !== undefined);
	assert.ok(dict.defaultApi !== undefined);
	assert.equal(descriptor.refs[dict.models].type, "array");
	assert.equal(descriptor.refs[dict.cnModels].type, "array");
	assert.equal(descriptor.refs[dict.region].type, "string");
	for (const [key, ref] of Object.entries(dict)) {
		assert.ok(Object.hasOwn(DEFAULTS, key), `descriptor field ${key} has no default`);
		assert.equal(descriptor.refs[ref] !== undefined, true, `descriptor field ${key} points at a missing ref`);
	}
});
