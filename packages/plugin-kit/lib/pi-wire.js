// @ts-check
/**
 * Shared `@earendil-works/pi-ai` wire layer across `dsh-*-plus` adapters.
 *
 * Handles per-model protocol dispatch (`anthropic-messages`, `openai-completions`,
 * `openai-responses`), endpoint `/v1` normalization, DSH ⇄ pi-ai message/event
 * conversion, DeepSeek `reasoning_content` replay, and unified error classification.
 *
 * @module @yumusb/dsh-plugin-kit/pi-wire
 */

import { isContextOverflow } from "@earendil-works/pi-ai";
import { anthropicMessagesApi } from "@earendil-works/pi-ai/api/anthropic-messages.lazy";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { openAIResponsesApi } from "@earendil-works/pi-ai/api/openai-responses.lazy";
import {
	CONTEXT_WINDOW_EXCEEDED_CODE,
	EMPTY_RESPONSE_CODE,
	LlmError,
	QUOTA_EXCEEDED_CODE,
	ToolCallId,
	isContextWindowExceededError,
	isQuotaExceededError
} from "./compat.js";

/** @type {Record<string, any>} */
const STREAMS = {
	"anthropic-messages": anthropicMessagesApi(),
	"openai-completions": openAICompletionsApi(),
	"openai-responses": openAIResponsesApi()
};

/** Every wire protocol this module can drive. */
export const SUPPORTED_PROTOCOLS = Object.freeze(Object.keys(STREAMS));

/** No-cost descriptor: plugins report tokens/usage separately. */
const NO_COST = Object.freeze({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

/**
 * Normalize `Model.baseUrl` for the chosen wire protocol.
 * Anthropic SDK appends `/v1/messages`, while OpenAI SDKs expect `/v1` already.
 * @param {string} baseURL
 * @param {string} api
 * @returns {string}
 */
export function endpointFor(baseURL, api) {
	const base = String(baseURL ?? "").replace(/\/+$/, "");
	if (api === "anthropic-messages") return base.replace(/\/v\d+$/, "");
	return /\/v\d+$/.test(base) ? base : `${base}/v1`;
}

/**
 * Build the pi-ai model descriptor for one resolved entry.
 * @param {object} input
 * @param {string} input.id
 * @param {Record<string, any>} input.resolved
 * @param {string} input.baseURL
 * @param {string} input.provider
 * @param {number} [input.defaultContextWindow]
 * @returns {any}
 */
export function toPiModel({ id, resolved, baseURL, provider, defaultContextWindow = 262144 }) {
	const efforts = Array.isArray(resolved.efforts) ? resolved.efforts : [];
	/** @type {Record<string, string|null>} */
	const thinkingLevelMap = {};
	if (resolved.reasoning === true && efforts.length > 0) {
		thinkingLevelMap.off = resolved.offWire ?? null;
		for (const level of efforts) thinkingLevelMap[level] = level;
	}
	const openAIWire = resolved.api === "openai-completions" || resolved.api === "openai-responses";
	const compat = openAIWire
		? {
			supportsDeveloperRole: false,
			...(resolved.api === "openai-completions" && /deepseek/i.test(id)
				? { requiresReasoningContentOnAssistantMessages: true }
				: {})
		}
		: undefined;
	return {
		id,
		name: resolved.name ?? id,
		api: resolved.api,
		provider,
		baseUrl: endpointFor(baseURL, resolved.api),
		reasoning: resolved.reasoning === true,
		...(compat !== undefined ? { compat } : {}),
		...(Object.keys(thinkingLevelMap).length > 0 ? { thinkingLevelMap } : {}),
		input: Array.isArray(resolved.input) && resolved.input.length > 0 ? [...resolved.input] : ["text"],
		cost: NO_COST,
		contextWindow: resolved.contextWindow ?? defaultContextWindow,
		maxTokens: resolved.maxTokens ?? 32768
	};
}

/**
 * Convert a DSH conversation into pi-ai's `Context`.
 * Supports both DSH >= 0.1.7 `role: "tool"` messages and legacy `source.kind === "tool"` user messages.
 * @param {object} input
 * @param {import("@deepseek-ai/dsh-llm").GenerateOptions} input.options
 * @param {Map<string, { data: Uint8Array, mediaType: string }>} input.images
 * @param {string} [input.api]
 * @param {string} [input.provider]
 * @returns {any}
 */
export function toPiContext({ options, images, api, provider = "@yumusb/dsh-plugin-kit" }) {
	/** @type {any[]} */
	const messages = [];
	/** @type {Map<string, string>} */
	const toolNames = new Map();

	const contentOf = (/** @type {readonly any[]} */ blocks) => {
		/** @type {any[]} */
		const parts = [];
		for (const block of blocks) {
			if (block.type === "text") {
				if (block.text.length > 0) parts.push({ type: "text", text: block.text });
			} else if (block.type === "image") {
				if (block.offloaded === true) continue;
				const version = images.get(block.attachment.attachmentId);
				if (version === undefined) continue;
				parts.push({
					type: "image",
					data: Buffer.from(version.data).toString("base64"),
					mimeType: version.mediaType
				});
			}
		}
		return parts;
	};

	for (const message of options.messages) {
		if (message.role === "system") continue;
		if (message.role === "tool") {
			const result = /** @type {any} */ (message);
			messages.push({
				role: "toolResult",
				toolCallId: result.toolCallId,
				toolName: toolNames.get(String(result.toolCallId)) ?? "",
				content: contentOf(result.content ?? []),
				isError: result.isError === true,
				timestamp: Date.now()
			});
			continue;
		}
		if (message.role === "user") {
			if (/** @type {any} */ (message.source)?.kind === "tool") {
				const result = /** @type {any} */ (message).content[0];
				messages.push({
					role: "toolResult",
					toolCallId: result.toolCallId,
					toolName: toolNames.get(String(result.toolCallId)) ?? "",
					content: contentOf(result.content ?? []),
					isError: result.isError === true,
					timestamp: Date.now()
				});
				continue;
			}
			const parts = contentOf(message.content);
			if (parts.length === 0) continue;
			messages.push({
				role: "user",
				content: parts.every((part) => part.type === "text") ? parts.map((part) => part.text).join("") : parts,
				timestamp: Date.now()
			});
			continue;
		}
		/** @type {any[]} */
		const parts = [];
		for (const block of message.content) {
			if (block.type === "text") {
				if (block.text.length > 0) parts.push({ type: "text", text: block.text });
			} else if (block.type === "tool-call") {
				toolNames.set(String(block.id), block.name);
				let args = {};
				try { args = JSON.parse(block.arguments); } catch { args = {}; }
				parts.push({ type: "toolCall", id: block.id, name: block.name, arguments: args });
			} else if (block.type === "reasoning" && api === "openai-completions") {
				if (block.text.length > 0) {
					parts.push({ type: "thinking", thinking: block.text, thinkingSignature: "reasoning_content" });
				}
			}
		}
		if (parts.length === 0) continue;
		messages.push({
			role: "assistant",
			content: parts,
			api: api ?? "openai-completions",
			provider,
			model: options.model,
			usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: NO_COST },
			stopReason: "stop",
			timestamp: Date.now()
		});
	}

	/** @type {string[]} */
	const systemParts = [];
	if (typeof options.system === "string" && options.system.length > 0) systemParts.push(options.system);
	for (const message of options.messages) {
		if (message.role !== "system") continue;
		const text = message.content.filter((block) => block.type === "text").map((block) => block.text).join("");
		if (text.length > 0) systemParts.push(text);
	}

	return {
		...(systemParts.length > 0 ? { systemPrompt: systemParts.join("\n\n") } : {}),
		messages,
		...(Array.isArray(options.tools) && options.tools.length > 0
			? { tools: options.tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters })) }
			: {})
	};
}

/**
 * Map pi-ai's usage counters to the harness vocabulary.
 * @param {any} usage
 * @returns {import("@deepseek-ai/dsh-llm").TokenUsage}
 */
export function mapUsage(usage) {
	return {
		inputTokens: usage?.input ?? 0,
		outputTokens: usage?.output ?? 0,
		...(typeof usage?.totalTokens === "number" ? { totalTokens: usage.totalTokens } : {}),
		...(usage?.cacheRead > 0 ? { cacheReadTokens: usage.cacheRead } : {}),
		...(usage?.cacheWrite > 0 ? { cacheWriteTokens: usage.cacheWrite } : {})
	};
}

/**
 * Classify one pi-ai error message into a harness failure code.
 * @param {string} message
 * @param {ReadonlyArray<{ pattern: RegExp, code: string }>} [extraRules]
 * @returns {string}
 */
export function classifyPiAiError(message, extraRules = []) {
	for (const rule of extraRules) {
		if (rule.pattern.test(message)) return rule.code;
	}
	if (/DataPolicyError|requires explicit opt in/i.test(message)) return "DATA_POLICY";
	if (/upgrade_required|MODEL_NOT_IN_PLAN|permission_error|not (?:in|available on) (?:your|the) plan/i.test(message)) return "FORBIDDEN";
	if (/missing_api_key|missing or invalid authorization|invalid '?authorization'? header or token/i.test(message)) return "AUTH";
	if (/\b401\b/.test(message)) return "AUTH";
	if (/invalid.?api.?key|incorrect api key|authentication_error|autherror|unauthor/i.test(message)) return "AUTH";
	if (/\b403\b|forbidden/i.test(message)) return "FORBIDDEN";
	if (/\b402\b|insufficient (?:credits|balance)|credit(?:s)? (?:exhausted|insufficient)/i.test(message)) return QUOTA_EXCEEDED_CODE;
	if (isQuotaExceededError(message)) return QUOTA_EXCEEDED_CODE;
	if (/\b429\b|rate.?limit/i.test(message)) return "RATE_LIMIT";
	if (/\b413\b|failed to buffer the request body:\s*length limit exceeded|payload too large|request body too large/i.test(message)) return "INVALID_REQUEST";
	if (/\b400\b|invalid.?request|invalid.?parameter/i.test(message)) return "INVALID_REQUEST";
	if (/\b5\d\d\b/.test(message)) return "SERVER";
	if (/\btime(?:d)?\s*out\b|timeout/i.test(message)) return "TIMEOUT";
	if (/stream ended (?:before|without)\b/i.test(message)) return "TRANSPORT";
	if (/\b(?:network|connection|socket|fetch)\b|\bECONN[A-Z]+\b/i.test(message)
		|| /\b(?:other side closed|HTTP2 request did not get a response|WebSocket closed unexpectedly)\b/i.test(message)
		|| /\bterminated\b|premature close/i.test(message)) return "TRANSPORT";
	return "PI_AI_ERROR";
}

/**
 * Map pi-ai's terminal message to a harness finish reason.
 * @param {any} message
 * @param {number} contextWindow
 * @param {object} [opts]
 * @param {(message: string) => string} [opts.classifyError]
 * @param {(message: string) => string} [opts.formatErrorMessage]
 * @returns {import("@deepseek-ai/dsh-llm").FinishReason}
 */
export function mapStopReason(message, contextWindow, { classifyError = classifyPiAiError, formatErrorMessage } = {}) {
	const errorMessage = String(message?.errorMessage ?? "");
	let usageOverflow = false;
	try {
		usageOverflow = isContextOverflow(message, contextWindow);
	} catch {
		usageOverflow = false;
	}
	const overflow = usageOverflow
		|| (message?.stopReason === "error" && isContextWindowExceededError(errorMessage));
	if (overflow) {
		return {
			kind: "error",
			failure: {
				message: message?.errorMessage ?? `context window exceeded for model "${message?.model}"`,
				code: CONTEXT_WINDOW_EXCEEDED_CODE
			}
		};
	}
	const formatMessage = (/** @type {string} */ text) => (typeof formatErrorMessage === "function" ? formatErrorMessage(text) : text);
	switch (message?.stopReason) {
		case "stop":
			return Array.isArray(message.content) && message.content.length === 0
				? { kind: "error", failure: { message: `model "${message.model}" returned a completed response with no content`, code: EMPTY_RESPONSE_CODE } }
				: { kind: "stop" };
		case "length": return { kind: "max-tokens" };
		case "toolUse": return { kind: "tool-calls" };
		case "aborted": return { kind: "aborted", failure: { message: message.errorMessage ?? "stream aborted", code: "ABORTED" } };
		case "pending": return { kind: "error", failure: { message: `stream for model "${message?.model}" ended pending`, code: "PI_AI_ERROR" } };
		case "deferred": return { kind: "error", failure: { message: `deferred response for model "${message?.model}" is not supported`, code: "PI_AI_ERROR" } };
		case "error": return { kind: "error", failure: { message: formatMessage(errorMessage || "provider stream failed"), code: classifyError(errorMessage) } };
		default: return {
			kind: "error",
			failure: { message: formatMessage(errorMessage || `stopped: ${String(message?.stopReason)}`), code: classifyError(errorMessage) }
		};
	}
}

/**
 * Drive one model call through pi-ai and translate its events into harness chunks.
 * @param {object} input
 * @param {any} input.model
 * @param {any} input.context
 * @param {object} input.options
 * @param {(message: string) => string} [input.classifyError]
 * @param {(message: string) => string} [input.formatErrorMessage]
 * @returns {AsyncIterable<import("@deepseek-ai/dsh-llm").StreamChunk>}
 */
export async function* streamVia({ model, context, options, classifyError, formatErrorMessage }) {
	const streams = STREAMS[model.api];
	if (streams === undefined) {
		throw new LlmError(`unsupported wire protocol "${model.api}" for model "${model.id}"`, "INVALID_REQUEST");
	}
	const events = streams.streamSimple(model, context, options);
	/** @type {Map<number, { id: string, name: string }>} */
	const toolIds = new Map();
	const stopOpts = { classifyError, formatErrorMessage };
	for await (const event of events) {
		switch (event.type) {
			case "start":
				break;
			case "text_start":
				yield { type: "block-start", index: event.contentIndex, blockType: "text" };
				break;
			case "text_delta":
				yield { type: "text-delta", index: event.contentIndex, text: event.delta };
				break;
			case "text_end":
				yield { type: "block-end", index: event.contentIndex, block: { type: "text", text: event.content } };
				break;
			case "thinking_start":
				yield { type: "block-start", index: event.contentIndex, blockType: "reasoning" };
				break;
			case "thinking_delta":
				yield { type: "reasoning-delta", index: event.contentIndex, text: event.delta };
				break;
			case "thinking_end":
				yield { type: "block-end", index: event.contentIndex, block: { type: "reasoning", text: event.content } };
				break;
			case "toolcall_start": {
				const partial = event.partial?.content?.[event.contentIndex];
				const known = {
					id: partial?.type === "toolCall" ? String(partial.id) : "",
					name: partial?.type === "toolCall" ? String(partial.name) : ""
				};
				toolIds.set(event.contentIndex, known);
				yield { type: "block-start", index: event.contentIndex, blockType: "tool-call" };
				break;
			}
			case "toolcall_delta": {
				const known = toolIds.get(event.contentIndex);
				yield {
					type: "tool-call-delta",
					index: event.contentIndex,
					id: /** @type {any} */ (ToolCallId(known?.id ?? "")),
					...(known?.name !== undefined && known.name.length > 0 ? { name: known.name } : {}),
					argumentsDelta: event.delta
				};
				break;
			}
			case "toolcall_end":
				yield {
					type: "block-end",
					index: event.contentIndex,
					block: {
						type: "tool-call",
						id: /** @type {any} */ (ToolCallId(String(event.toolCall.id))),
						name: String(event.toolCall.name),
						arguments: JSON.stringify(event.toolCall.arguments ?? {})
					}
				};
				break;
			case "done":
				yield { type: "usage", usage: mapUsage(event.message?.usage) };
				yield { type: "finish", reason: mapStopReason(event.message, model.contextWindow, stopOpts) };
				return;
			case "error": {
				const failure = event.error ?? {};
				yield { type: "usage", usage: mapUsage(failure.usage) };
				yield {
					type: "finish",
					reason: mapStopReason(
						options?.signal?.aborted === true ? { ...failure, stopReason: "aborted" } : failure,
						model.contextWindow,
						stopOpts
					)
				};
				return;
			}
			default:
				break;
		}
	}
	throw new LlmError("pi-ai event stream ended without done/error", "STREAM_CLOSED");
}
