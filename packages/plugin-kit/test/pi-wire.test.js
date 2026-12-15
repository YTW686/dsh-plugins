import assert from "node:assert/strict";
import test from "node:test";

import { QUOTA_EXCEEDED_CODE } from "../lib/compat.js";
import {
	SUPPORTED_PROTOCOLS,
	classifyPiAiError,
	endpointFor,
	mapStopReason,
	toPiContext,
	toPiModel
} from "../lib/pi-wire.js";

test("SUPPORTED_PROTOCOLS and endpointFor handle anthropic vs openai families", () => {
	assert.deepEqual([...SUPPORTED_PROTOCOLS].sort(), ["anthropic-messages", "openai-completions", "openai-responses"]);
	assert.equal(endpointFor("https://gateway.example/v1", "anthropic-messages"), "https://gateway.example");
	assert.equal(endpointFor("https://gateway.example/v1", "openai-completions"), "https://gateway.example/v1");
	assert.equal(endpointFor("https://gateway.example", "openai-responses"), "https://gateway.example/v1");
});

test("toPiModel declares compat flags for OpenAI wires and DeepSeek completions", () => {
	const deepseek = toPiModel({
		id: "deepseek-v4.1-flash",
		resolved: { api: "openai-completions", reasoning: true, efforts: ["high"], offWire: "none", input: ["text", "image"] },
		baseURL: "https://relay.example/v1",
		provider: "p1"
	});
	assert.equal(deepseek.compat.supportsDeveloperRole, false);
	assert.equal(deepseek.compat.requiresReasoningContentOnAssistantMessages, true);
	assert.equal(deepseek.thinkingLevelMap.off, "none");

	const anthropic = toPiModel({
		id: "claude-sonnet-5",
		resolved: { api: "anthropic-messages", reasoning: false },
		baseURL: "https://relay.example/v1",
		provider: "p1"
	});
	assert.equal(anthropic.baseUrl, "https://relay.example");
	assert.equal(anthropic.compat, undefined);
});

test("toPiContext handles modern role=tool, legacy source.kind=tool, and DeepSeek reasoning replay", () => {
	const options = {
		model: "deepseek-v4.1-flash",
		system: "sys1",
		messages: [
			{ role: "system", content: [{ type: "text", text: "sys2" }] },
			{ role: "user", content: [{ type: "text", text: "q" }] },
			{
				role: "assistant",
				content: [
					{ type: "reasoning", text: "thought" },
					{ type: "tool-call", id: "c1", name: "read", arguments: "{\"a\":1}" }
				]
			},
			{ role: "tool", toolCallId: "c1", content: [{ type: "text", text: "ok1" }], isError: false },
			{ role: "user", source: { kind: "tool" }, content: [{ toolCallId: "c1", content: [{ type: "text", text: "ok2" }], isError: true }] }
		]
	};
	const completionsCtx = toPiContext({ options, images: new Map(), api: "openai-completions", provider: "p1" });
	assert.equal(completionsCtx.systemPrompt, "sys1\n\nsys2");
	assert.equal(completionsCtx.messages[1].content[0].thinkingSignature, "reasoning_content");
	assert.equal(completionsCtx.messages[2].role, "toolResult");
	assert.equal(completionsCtx.messages[2].toolName, "read");
	assert.equal(completionsCtx.messages[3].role, "toolResult");
	assert.equal(completionsCtx.messages[3].isError, true);

	const anthropicCtx = toPiContext({ options, images: new Map(), api: "anthropic-messages", provider: "p1" });
	assert.equal(anthropicCtx.messages[1].content.some((block) => block.type === "thinking"), false);
});

test("classifyPiAiError and mapStopReason handle missing usage and custom formatter", () => {
	assert.equal(classifyPiAiError("401 missing_api_key"), "AUTH");
	assert.equal(classifyPiAiError("upgrade_required"), "FORBIDDEN");
	assert.equal(classifyPiAiError("DataPolicyError: opt in"), "DATA_POLICY");
	assert.equal(classifyPiAiError("402 insufficient credits"), QUOTA_EXCEEDED_CODE);
	assert.equal(classifyPiAiError("429 rate limit"), "RATE_LIMIT");
	assert.equal(classifyPiAiError("502 Bad Gateway"), "SERVER");
	assert.equal(classifyPiAiError("Connection error."), "TRANSPORT");

	const err = mapStopReason(
		{ stopReason: "error", errorMessage: "upgrade_required" },
		200000,
		{ formatErrorMessage: (msg) => `${msg} [hint]` }
	);
	assert.equal(err.kind, "error");
	assert.equal(err.failure.code, "FORBIDDEN");
	assert.equal(err.failure.message, "upgrade_required [hint]");
});
