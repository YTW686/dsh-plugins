import assert from "node:assert/strict";
import test from "node:test";

import {
	catalogEntryFields,
	catalogIds,
	declaredInput,
	displayName,
	normalizeLocale,
	resolveEntry,
	servedEntries
} from "../lib/catalog.js";

test("catalog resolves entries, capability tags, and modelSource semantics", () => {
	assert.equal(normalizeLocale("en"), "en");
	assert.equal(normalizeLocale("fr"), "zh");
	assert.equal(declaredInput([]), undefined);
	assert.deepEqual(declaredInput(["text"]), ["text"]);

	const live = new Map([
		["m1", { name: "Model One", contextWindow: 128000, maxTokens: 16384, input: ["text", "image"], reasoning: true, efforts: ["low", "high"], offWire: "none", api: "anthropic-messages", minimumPlan: "pro" }]
	]);
	assert.equal(displayName(live.get("m1"), "zh"), "Model One · 推理 · 图文");
	assert.equal(displayName(live.get("m1"), "en"), "Model One · Reasoning · Image");

	const merged = resolveEntry("m1", { id: "m1", input: [] }, live, "en", { extraMergedFields: ["minimumPlan"] });
	assert.equal(merged.name, "Model One · Reasoning · Image");
	assert.deepEqual(merged.input, ["text", "image"]);
	assert.equal(merged.minimumPlan, "pro");

	const fields = catalogEntryFields("m1", live);
	assert.equal(fields.name, "Model One");
	assert.equal(fields.api, "anthropic-messages");

	assert.deepEqual(catalogIds(live), ["m1"]);
	assert.deepEqual(catalogIds(["a", "b"]), ["a", "b"]);
	assert.deepEqual(servedEntries([], "catalog", live), [{ id: "m1" }]);
	assert.deepEqual(servedEntries([], "selected", live), []);
});
