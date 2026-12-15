import assert from "node:assert/strict";
import test from "node:test";

import {
	CONTEXT_WINDOW_EXCEEDED_CODE,
	EMPTY_RESPONSE_CODE,
	INVALID_CREDENTIAL_CODE,
	LlmAdapter,
	LlmError,
	QUOTA_EXCEEDED_CODE,
	ReasoningEffortId,
	assertUsableApiKey,
	attributionHeaders,
	credentialRef,
	isContextWindowExceededError,
	isQuotaExceededError,
	launchEnvironmentOf,
	legacyAssertUsableApiKey,
	legacyResolveImageAttachmentAccess,
	legacyToolCallId,
	llmErrorCode,
	requiredExport
} from "../lib/compat.js";

test("host package exports resolve and LlmAdapter can be subclassed", () => {
	class DummyAdapter extends LlmAdapter {}
	const adapter = new DummyAdapter();
	assert.ok(adapter instanceof LlmAdapter);
	assert.equal(typeof ReasoningEffortId, "function");
	assert.equal(typeof attributionHeaders, "function");
	assert.equal(typeof launchEnvironmentOf, "function");
	assert.equal(typeof credentialRef, "function");
	assert.equal(typeof isContextWindowExceededError, "function");
	assert.equal(typeof isQuotaExceededError, "function");
	assert.equal(typeof CONTEXT_WINDOW_EXCEEDED_CODE, "string");
	assert.equal(typeof EMPTY_RESPONSE_CODE, "string");
	assert.equal(typeof QUOTA_EXCEEDED_CODE, "string");
});

test("requiredExport throws an informative diagnostic when a host export is missing", () => {
	assert.throws(
		() => requiredExport({}, "@deepseek-ai/dsh-llm", "MissingExport", "sample-plugin"),
		/sample-plugin needs @deepseek-ai\/dsh-llm\.MissingExport/
	);
});

test("llmErrorCode normalizes DSH 0.2 and 0.3 LlmError shapes", () => {
	const err = new LlmError("bad key", INVALID_CREDENTIAL_CODE);
	assert.equal(llmErrorCode(err), INVALID_CREDENTIAL_CODE);
	assert.equal(llmErrorCode({ code: "LEGACY_CODE" }), "LEGACY_CODE");
	assert.equal(llmErrorCode({ failure: { code: "MODERN_CODE" } }), "MODERN_CODE");
});

test("legacy DSH helper fallbacks preserve plain tool ids and mapped images", () => {
	assert.equal(legacyToolCallId("call_123"), "call_123");
	assert.deepEqual(
		legacyResolveImageAttachmentAccess(
			{ imageHostPath() { return "/host/image.png"; } },
			(hostPath) => `/sandbox${hostPath}`,
			{ attachmentId: "image_1" }
		),
		{ readonlyPath: "/sandbox/host/image.png" }
	);
	assert.equal(
		legacyResolveImageAttachmentAccess({}, () => "/unreachable", { attachmentId: "image_1" }),
		undefined
	);
});

test("API-key validation survives the dsh-llm 0.2.3 removal", () => {
	assert.equal(legacyAssertUsableApiKey("  sk-test  ", "pkg", "REF"), "sk-test");
	for (const bad of ["   ", "sk test", "sk\tkey", "user_\u00e9"]) {
		assert.throws(
			() => legacyAssertUsableApiKey(bad, "pkg", "REF"),
			(error) => llmErrorCode(error) === INVALID_CREDENTIAL_CODE
		);
	}
	assert.equal(assertUsableApiKey("  sk-test  ", "pkg", "REF"), "sk-test");
});
