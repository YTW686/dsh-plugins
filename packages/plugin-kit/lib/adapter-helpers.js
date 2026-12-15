// @ts-check
/**
 * Shared adapter helpers across `dsh-*-plus` LLM adapters:
 * output token clamping, reasoning effort labels, image attachment scaling
 * (`ImageRequestTarget` across pre/post DSH 0.2.2-rc.5), and the 20 MiB
 * encoded-image request budget guard.
 *
 * @module @yumusb/dsh-plugin-kit/adapter-helpers
 */

import { LlmError, ReasoningEffortId } from "./compat.js";

/** Default long-edge bound for one request image. */
export const IMAGE_MAX_LONG_EDGE = 2048;
/** Default encoded-byte budget for one request image (before base64 expansion). */
export const IMAGE_TARGET_BYTES = 2 * 1024 * 1024;
/** Shared encoded base64 budget across all images in one request. */
export const IMAGE_REQUEST_BUDGET_BYTES = 20 * 1024 * 1024;

/** Selectable reasoning-effort display names, per UI language. */
export const EFFORT_NAMES = Object.freeze({
	zh: { off: "关闭", minimal: "最小", low: "低", medium: "中", high: "高", xhigh: "超高", max: "最大" },
	en: { off: "Off", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" }
});

/**
 * The display label for one thinking level in the active language.
 * @param {string} level
 * @param {"zh"|"en"} [locale]
 * @returns {string}
 */
export function effortLabel(level, locale = "zh") {
	return (EFFORT_NAMES[locale] ?? EFFORT_NAMES.zh)[level] ?? level;
}

/**
 * The output cap sent on one request: clamp the route's `defaultMaxTokens`
 * by the model's output capability and context window, floored at 1024.
 * @param {{ maxTokens?: number, contextWindow?: number }} resolved
 * @param {{ defaultMaxTokens?: number, defaultContextWindow?: number }} config
 * @returns {number}
 */
export function requestOutputCap(resolved, config) {
	const desired = config.defaultMaxTokens ?? 32768;
	const ceiling = resolved.maxTokens ?? desired;
	const context = resolved.contextWindow ?? config.defaultContextWindow;
	const bounded = Math.min(desired, ceiling);
	return Math.max(context !== undefined && context > 0 ? Math.min(bounded, context) : bounded, 1024);
}

/**
 * The request-image ladder target for one attachment.
 *
 * DSH 0.2.2-rc.5 split `ImageRequestTarget.maxBytes` into `maxImageBytes` and
 * `imageTargetBytes`. Emit both new fields alongside `maxBytes` so hosts both
 * before and after 0.2.2-rc.5 accept the target.
 *
 * @param {unknown} _ref
 * @param {number|undefined} width
 * @param {number|undefined} height
 * @param {object} [limits]
 * @param {number} [limits.maxLongEdge]
 * @param {number} [limits.maxImageBytes]
 * @param {number} [limits.imageTargetBytes]
 * @returns {{ width: number, height: number, maxImageBytes: number, imageTargetBytes: number, maxBytes: number }}
 */
export function imageRequestTarget(
	_ref,
	width,
	height,
	{ maxLongEdge = IMAGE_MAX_LONG_EDGE, maxImageBytes = IMAGE_TARGET_BYTES, imageTargetBytes = maxImageBytes } = {}
) {
	const longEdge = Math.max(width ?? 0, height ?? 0);
	const scale = longEdge > maxLongEdge ? maxLongEdge / longEdge : 1;
	return {
		width: Math.max(Math.round((width ?? 0) * scale), 1),
		height: Math.max(Math.round((height ?? 0) * scale), 1),
		maxImageBytes,
		imageTargetBytes,
		maxBytes: maxImageBytes
	};
}

/**
 * Whether a call carries any non-offloaded image the adapter would have to forward.
 * @param {ReadonlyArray<import("@deepseek-ai/dsh-llm").ChatMessage>} messages
 * @returns {boolean}
 */
export function messageHasImages(messages) {
	const visit = (/** @type {readonly any[]} */ blocks) => {
		for (const block of blocks) {
			if (block.type === "image" && block.offloaded !== true) return true;
			if (block.type === "tool-result" && visit(block.content ?? [])) return true;
		}
		return false;
	};
	for (const message of messages) {
		if (message.role !== "user" && message.role !== "tool") continue;
		if (visit(message.content)) return true;
	}
	return false;
}

/**
 * Collect and read the request images of one call, enforcing the base64
 * representation budget and signalling `IMAGE_OFFLOAD_REQUIRED` when exceeded.
 * @param {import("@deepseek-ai/dsh-llm").GenerateOptions} options
 * @param {unknown} [attachments] - the AttachmentStore service, when mounted.
 * @param {boolean} acceptsImages - whether this model declared image input.
 * @param {object} [opts]
 * @param {(ref: any, width: number|undefined, height: number|undefined) => any} [opts.targetFn]
 * @param {number} [opts.maxRequestBytes]
 * @returns {Promise<Map<string, { data: Uint8Array, mediaType: string, width: number, height: number }>>}
 */
export async function prepareImages(
	options,
	attachments,
	acceptsImages,
	{ targetFn = imageRequestTarget, maxRequestBytes = IMAGE_REQUEST_BUDGET_BYTES } = {}
) {
	const images = new Map();
	if (!acceptsImages || attachments === undefined || attachments === null) return images;
	/** @type {import("@deepseek-ai/dsh-llm").ImageAttachmentRef[]} */
	const refs = [];
	const collect = (/** @type {readonly import("@deepseek-ai/dsh-llm").ContentBlock[]} */ content) => {
		for (const block of content) {
			if (block.type === "image" && block.offloaded !== true) {
				if (!refs.some((ref) => ref.attachmentId === block.attachment.attachmentId)) refs.push(block.attachment);
			} else if (block.type === "tool-result") collect(block.content);
		}
	};
	for (const message of options.messages) {
		if (message.role === "user" || message.role === "tool") collect(message.content);
	}
	if (refs.length === 0) return images;
	/** @type {{ readImageRequest(ref: any, target: any, signal?: AbortSignal): Promise<any> }} */
	const store = /** @type {any} */ (attachments);
	const versions = await Promise.all(refs.map((ref) => store.readImageRequest(
		ref,
		targetFn(ref, ref.width, ref.height),
		options.signal
	)));
	refs.forEach((ref, index) => {
		const version = versions[index];
		images.set(ref.attachmentId, {
			data: version.data,
			mediaType: version.mediaType,
			width: version.width,
			height: version.height
		});
	});
	const versionBytes = (/** @type {{ data: Uint8Array }} */ version) => Math.ceil(version.data.byteLength * 4 / 3);
	const ordered = refs.map((ref) => images.get(ref.attachmentId)).filter((version) => version !== undefined);
	const total = ordered.reduce((sum, version) => sum + versionBytes(version), 0);
	if (total > maxRequestBytes) {
		let remaining = total;
		let offload = 0;
		while (remaining > maxRequestBytes && offload < ordered.length) {
			remaining -= versionBytes(ordered[offload]);
			offload += 1;
		}
		throw new LlmError(
			`request images total ${total} bytes exceeds the ${maxRequestBytes} request budget; offload the ${offload} oldest image(s) and retry`,
			"IMAGE_OFFLOAD_REQUIRED",
			{ offloadImages: offload }
		);
	}
	return images;
}

/**
 * Build the shared gateway retry policy with configurable `retries` and optional
 * plugin-specific retryable error codes (e.g. `"STREAM_CLOSED"`, `"ABORTED"`).
 * @param {number|undefined} retries
 * @param {readonly string[]} [extraCodes]
 */
export function buildRetryPolicy(retries, extraCodes = []) {
	return {
		mode: "normal",
		maxRetries: Number.isInteger(retries) && /** @type {number} */ (retries) >= 0 ? /** @type {number} */ (retries) : 3,
		retryableCodes: ["EMPTY_RESPONSE", "RATE_LIMIT", "SERVER", "TIMEOUT", "TRANSPORT", "PROVIDER_ERROR", ...extraCodes],
		initialDelayMs: 800,
		maxDelayMs: 15000,
		jitterRatio: 0.1
	};
}

/**
 * Build the resolved model descriptor expected by `LlmAdapter.resolveModel`.
 * @param {object} params
 * @param {string} params.provider
 * @param {string} params.id
 * @param {Record<string, any>} params.resolved
 * @param {{ defaultContextWindow?: number, defaultMaxTokens?: number }} params.config
 * @param {"zh"|"en"} params.locale
 * @param {number} [params.fallbackContextWindow]
 */
export function buildResolvedModelInfo({ provider, id, resolved, config, locale, fallbackContextWindow }) {
	const reasoning = resolved.reasoning === true && Array.isArray(resolved.efforts) && resolved.efforts.length > 0
		? {
			efforts: ["off", ...resolved.efforts].map((effortId) => ({
				id: /** @type {any} */ (ReasoningEffortId(effortId)),
				name: effortLabel(effortId, locale)
			})),
			...(resolved.efforts.includes("high") || resolved.efforts.includes("max")
				? { defaultEffort: /** @type {any} */ (ReasoningEffortId(resolved.efforts.includes("high") ? "high" : "max")) }
				: {})
		}
		: undefined;
	return {
		provider,
		id,
		name: resolved.name ?? id,
		context: {
			contextWindow: resolved.contextWindow ?? config.defaultContextWindow ?? fallbackContextWindow
		},
		defaultMaxTokens: requestOutputCap(resolved, config),
		...(reasoning !== undefined ? { reasoning } : {}),
		...(Array.isArray(resolved.input) ? { inputModalities: /** @type {any} */ (resolved.input) } : {})
	};
}
