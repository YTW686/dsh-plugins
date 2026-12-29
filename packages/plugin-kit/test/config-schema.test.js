import assert from "node:assert/strict";
import test from "node:test";

import { createConfigSchema, MODEL_SOURCES, WIRE_PROTOCOLS } from "../lib/config-schema.js";

test("createConfigSchema validates fields, runs extraValidate, and generates exact toJSON uid", () => {
	const defaults = Object.freeze({
		providerRoute: "demo-plus",
		baseURL: "https://api.demo.test/v1",
		apiKeyEnv: "DEMO_API_KEY",
		modelSource: "catalog",
		retries: 3,
		timeoutMs: 15000,
		streamTimeoutMs: 300000,
		defaultContextWindow: 262144,
		defaultMaxTokens: 32768,
		showUsage: true,
		models: Object.freeze([])
	});
	const Config = createConfigSchema({
		vendor: "dsh-demo-plus",
		defaults,
		scalars: {
			providerRoute: "string",
			baseURL: "string",
			apiKeyEnv: "string",
			modelSource: "string",
			retries: "number",
			timeoutMs: "number",
			streamTimeoutMs: "number",
			defaultContextWindow: "number",
			defaultMaxTokens: "number",
			showUsage: "boolean"
		},
		extraValidate(value, issues) {
			if (!/^https?:\/\/[^/]/.test(value.baseURL)) {
				issues.push({ message: "baseURL must start with http:// or https://", path: ["baseURL"] });
			}
		}
	});

	assert.equal(Config.type, "custom");
	assert.deepEqual(Config.meta, {});
	assert.deepEqual(MODEL_SOURCES, ["catalog", "selected"]);
	assert.deepEqual(WIRE_PROTOCOLS, ["openai-completions", "anthropic-messages", "openai-responses"]);

	const parsed = Config({});
	assert.equal(parsed.providerRoute, "demo-plus");
	assert.throws(() => Config({ baseURL: "not-a-url" }), /baseURL must start with http/);
	assert.throws(() => Config({ models: [{ id: "m1", api: "unknown-wire" }] }), /models\.0\.api/);

	const schemaJson = Config.toJSON();
	assert.equal(schemaJson.refs[schemaJson.uid].type, "object");
	assert.equal(schemaJson.refs[schemaJson.uid].dict.baseURL, 2);
	assert.equal(schemaJson.refs[schemaJson.refs[schemaJson.uid].dict.models].type, "array");
});

test("createConfigSchema supports multiple validated model arrays via modelFields", () => {
	const defaults = Object.freeze({ providerRoute: "demo-plus", modelSource: "catalog", cnModelSource: "catalog", models: Object.freeze([]), cnModels: Object.freeze([]) });
	const Config = createConfigSchema({
		vendor: "dsh-demo-plus",
		defaults,
		scalars: { providerRoute: "string", modelSource: "string", cnModelSource: "string" },
		modelFields: ["models", "cnModels"]
	});
	const parsed = Config({ models: [{ id: "global-model" }], cnModels: [{ id: "cn-model", api: "openai-completions" }] });
	assert.deepEqual(parsed.models, [{ id: "global-model" }]);
	assert.deepEqual(parsed.cnModels, [{ id: "cn-model", api: "openai-completions" }]);
	assert.throws(() => Config({ cnModels: [{ id: "m", api: "bad" }] }), /cnModels\.0\.api/);
	const schemaJson = Config.toJSON();
	const dict = schemaJson.refs[schemaJson.uid].dict;
	assert.equal(schemaJson.refs[dict.models].type, "array");
	assert.equal(schemaJson.refs[dict.cnModels].type, "array");
	assert.notEqual(dict.models, dict.cnModels);
	assert.ok(schemaJson.uid > dict.models && schemaJson.uid > dict.cnModels);
});
