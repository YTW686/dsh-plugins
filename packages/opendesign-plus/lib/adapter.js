// @ts-check
/**
 * `OpenDesignAdapter` — the harness `LlmAdapter` for OpenDesign.
 *
 * One configurable route (settings `providerRoute`) selects this adapter;
 * every fact a call needs — endpoint, key, models, per-model wire protocol,
 * context, modalities, thinking levels — resolves from the adapter's own
 * settings generation, never from `llm-pi-ai`.
 *
 * The gateway answers three wires on one base URL (verified against
 * `deepseek-v4.1-flash`: `/chat/completions`, `/responses` and `/messages` all
 * stream). Which wire a call uses is recorded per model by the settings card,
 * with `defaultApi` as the fallback for entries that record none — the
 * per-model field exists so a model that only answers one wire stays callable
 * offline.
 *
 * @module dsh-opendesign-plus/adapter
 */

import {
	LlmAdapter,
	LlmError,
	ReasoningEffortId,
	assertUsableApiKey,
	attributionHeaders
} from "./dsh-compat.js";
import {
	effortLabel,
	imageRequestTarget,
	messageHasImages,
	prepareImages,
	requestOutputCap
} from "@yumusb/dsh-plugin-kit/adapter-helpers";
import { resolveEntry, servedEntries } from "./catalog.js";
import { streamVia, toPiContext, toPiModel } from "./pi-wire.js";

export { imageRequestTarget, messageHasImages };

export class OpenDesignAdapter extends LlmAdapter {
	/**
	 * @param {object} dependencies
	 * @param {() => import("./types.js").ResolvedSettings} dependencies.options - settings snapshot thunk.
	 * @param {(refName: string) => Promise<string>} dependencies.resolveApiKey
	 * @param {() => unknown} [dependencies.resolveAttachments]
	 * @param {() => Map<string, Record<string, any>>} [dependencies.metadata] - the merged catalog.
	 * @param {() => readonly string[]} [dependencies.liveIds] - ids the gateway currently lists.
	 * @param {() => Promise<unknown>} [dependencies.loadMetadata]
	 * @param {() => ("zh"|"en")} [dependencies.locale]
	 */
	constructor({ options, resolveApiKey, resolveAttachments, metadata, liveIds, loadMetadata, locale }) {
		super();
		this.dependencies = { options, resolveApiKey, resolveAttachments, metadata, liveIds, loadMetadata, locale };
	}

	/** The active UI language for displayed labels ("zh" | "en"). */
	uiLocale() {
		return this.dependencies.locale?.() ?? "zh";
	}

	/** The merged catalog when the host has loaded one, else an empty map. */
	catalog() {
		return this.dependencies.metadata?.() ?? new Map();
	}

	/** The ids the gateway currently lists, in gateway order. */
	liveIds() {
		return this.dependencies.liveIds?.() ?? [];
	}

	/**
	 * The resolved entry for one model.
	 *
	 * A stored entry carries its own `api`, capacities and modalities, so it
	 * needs nothing else — that is what makes an offline deployment work. An
	 * entry lacking a protocol uses the route default (`defaultApi`), which is
	 * safe on this gateway because all three wires are served from one base.
	 * @param {string} id
	 * @param {Record<string, unknown> & { id?: string }} entry
	 * @param {"zh"|"en"} [locale]
	 * @returns {ReturnType<typeof resolveEntry> & { api: string }}
	 */
	resolvedEntry(id, entry, locale) {
		const config = this.dependencies.options();
		const resolved = resolveEntry(id, entry, this.catalog(), locale);
		return { ...resolved, api: resolved.api ?? config.defaultApi };
	}

	/** @override */
	providerInfo(provider) {
		return { id: provider, name: "OpenDesign Plus" };
	}

	/** @override */
	providerRetryPolicy() {
		// The gateway sits behind Cloudflare with an upstream pool, so the
		// transient set is wider than the harness default and the count comes
		// from `retries`. The runtime captures this once per registration, so a
		// change to `retries` re-registers (the host does that in `onChange`).
		const retries = this.dependencies.options().retries;
		return {
			mode: "normal",
			maxRetries: Number.isInteger(retries) && retries >= 0 ? retries : 3,
			retryableCodes: ["EMPTY_RESPONSE", "RATE_LIMIT", "SERVER", "TIMEOUT", "TRANSPORT", "PROVIDER_ERROR", "STREAM_CLOSED", "ABORTED"],
			initialDelayMs: 800,
			maxDelayMs: 15000,
			jitterRatio: 0.1
		};
	}

	/** @override */
	imageRequestTarget(_provider, _model, image) {
		return imageRequestTarget(image, image?.width, image?.height);
	}

	/** Current settings generation's resolved entries (gateway list when unset). */
	entries() {
		const config = this.dependencies.options();
		const locale = this.uiLocale();
		return servedEntries(config.models, config.modelSource, this.liveIds())
			.map((model) => ({ id: model.id, entry: this.resolvedEntry(model.id, model, locale) }));
	}

	/** @override */
	async listModels(provider) {
		// the picker is typically the first consumer after a cold start, so let
		// the catalog load land before answering with bare ids
		if (this.liveIds().length === 0) await this.dependencies.loadMetadata?.();
		return this.entries().map(({ id, entry }) => ({
			provider,
			id,
			name: entry.name ?? id,
			...(Array.isArray(entry.input) ? { inputModalities: /** @type {any} */ (entry.input) } : {})
		}));
	}

	/** @override */
	async resolveModel(provider, model, _signal) {
		const config = this.dependencies.options();
		const entry = config.models.find((candidate) => candidate.id === model) ?? { id: model };
		const locale = this.uiLocale();
		const resolved = this.resolvedEntry(model, entry, locale);
		const reasoning = resolved.reasoning === true && Array.isArray(resolved.efforts) && resolved.efforts.length > 0
			? {
				efforts: ["off", ...resolved.efforts].map((id) => ({
					id: /** @type {any} */ (ReasoningEffortId(id)),
					name: effortLabel(id, locale)
				})),
				...(resolved.defaultEffort !== undefined && resolved.efforts.includes(resolved.defaultEffort)
					? { defaultEffort: /** @type {any} */ (ReasoningEffortId(resolved.defaultEffort)) }
					: resolved.efforts.includes("medium")
						? { defaultEffort: /** @type {any} */ (ReasoningEffortId("medium")) }
						: {})
			}
			: undefined;
		return {
			provider,
			id: model,
			name: resolved.name ?? model,
			context: {
				contextWindow: resolved.contextWindow ?? config.defaultContextWindow
			},
			// the REQUEST cap (not the model's capability): the harness
			// materializes this when a caller names none
			defaultMaxTokens: requestOutputCap(resolved, config),
			...(reasoning !== undefined ? { reasoning } : {}),
			...(Array.isArray(resolved.input) ? { inputModalities: /** @type {any} */ (resolved.input) } : {})
		};
	}

	/** @override Bind one settings generation for both metadata and dispatch. */
	async prepareCall(provider, model, signal) {
		return {
			model: await this.resolveModel(provider, model, signal),
			stream: (options) => this.stream({ ...options, provider, model })
		};
	}

	/**
	 * @override
	 *
	 * The wire is chosen once per call from the entry (`api`, else
	 * `settings.defaultApi`): the model descriptor carries it, pi-ai encodes
	 * the request for it, and the event mapping back to harness chunks is
	 * protocol-independent. What stays here is what no wire can know — the
	 * route configuration, the credential reference, request images, and the
	 * thinking/token policy.
	 */
	async *stream(options) {
		const config = this.dependencies.options();
		const route = options.provider ?? config.providerRoute;
		if (route !== config.providerRoute) {
			throw new LlmError(`route "${route}" is not served by this adapter`, "INVALID_REQUEST");
		}
		const key = await this.dependencies.resolveApiKey(config.apiKeyEnv);
		assertUsableApiKey(key, "dsh-opendesign-plus", config.apiKeyEnv);

		const entry = config.models.find((candidate) => candidate.id === options.model) ?? { id: options.model };
		const resolved = this.resolvedEntry(options.model, entry, this.uiLocale());
		const acceptsImages = Array.isArray(resolved.input) && resolved.input.includes("image");
		if (!acceptsImages && resolved.input === undefined && messageHasImages(options.messages)) {
			// Undocumented, not text-only: refusing loudly beats dropping the image
			throw new LlmError(
				`model "${options.model}" has no documented input modalities, so an image cannot be forwarded; declare \"input\": [\"text\",\"image\"] on its entry in this plugin's settings if the model accepts images`,
				"INVALID_REQUEST"
			);
		}
		const images = await prepareImages(options, this.dependencies.resolveAttachments?.(), acceptsImages);

		// An auxiliary call (the session-title generator) must not spend the
		// model's thinking budget: a title costs one short round trip.
		const auxiliary = options.purpose === "session-title";
		const effort = auxiliary ? undefined : /** @type {string|undefined} */ (options.reasoningEffort);
		// A caller-named cap wins; otherwise the route default, clamped.
		const maxTokens = options.maxTokens !== undefined && options.maxTokens > 0
			? Math.max(options.maxTokens, 1024)
			: requestOutputCap(resolved, config);

		const model = toPiModel({
			id: options.model,
			resolved,
			baseURL: config.baseURL,
			provider: config.providerRoute
		});
		const context = toPiContext({ options, images, api: resolved.api, provider: config.providerRoute });

		const events = streamVia({
			model,
			context,
			options: {
				apiKey: key,
				// pi-ai owns each protocol's own auth header. The gateway documents
				// bearer auth for all three wires (verified with bearer on
				// `/messages`), while the Anthropic SDK sends only `x-api-key`, so
				// the messages wire gets an explicit bearer header alongside it, and
				// `anthropic-version` because that wire requires it.
				headers: {
					...attributionHeaders(),
					...(resolved.api === "anthropic-messages"
						? { authorization: `Bearer ${key}`, "anthropic-version": "2023-06-01" }
						: {})
				},
				// the harness owns retries (dsh-llm-retry); pi-ai must not add its own
				maxRetries: 0,
				// Without this the Anthropic SDK applies its own 10-minute default,
				// so a stalled connection hangs the turn instead of failing fast.
				timeoutMs: config.streamTimeoutMs,
				...(effort !== undefined && effort !== "off" ? { reasoning: effort } : {}),
				maxTokens,
				...(typeof options.temperature === "number" ? { temperature: options.temperature } : {}),
				...(options.signal !== undefined ? { signal: options.signal } : {})
			}
		});

		for await (const chunk of events) {
			yield chunk;
		}
	}
}
