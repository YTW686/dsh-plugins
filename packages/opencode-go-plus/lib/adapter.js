// @ts-check
/**
 * `OpenCodeGoAdapter` — the harness `LlmAdapter` for the OpenCode GO gateway.
 *
 * One configurable route (settings `providerRoute`) selects this adapter;
 * every fact a call needs — endpoint, key, models, per-model wire protocol,
 * context, modalities, thinking levels — resolves from the adapter's own
 * settings generation, never from `llm-pi-ai`. Per-model protocol is the
 * capability this adapter exists for: `union-alpha` speaks the Anthropic
 * messages wire, everything else chat completions, on one base URL.
 *
 * Every wire request carries `attributionHeaders()` (the adapter contract)
 * and the gateway's required `x-opencode-session` routing header keyed by the
 * harness session id, so the fetch-wrapper patch is never needed.
 *
 * @module dsh-opencode-go-plus/adapter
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
	prepareImages,
	requestOutputCap
} from "@yumusb/dsh-plugin-kit/adapter-helpers";
import { resolveEntry, servedEntries } from "./catalog.js";
import { streamVia, toPiContext, toPiModel } from "./pi-wire.js";
import { oauthInferenceBase } from "./auth.js";
import { randomUUID } from "node:crypto";

export class OpenCodeGoAdapter extends LlmAdapter {
	/**
	 * @param {object} dependencies
	 * @param {() => import("./types.js").ResolvedSettings} dependencies.options - settings snapshot thunk.
	 * @param {(refName: string) => Promise<string>} dependencies.resolveApiKey
	 * @param {() => Promise<{ kind: "oauth"|"apiKey", apiKey: string, orgId?: string }>} [dependencies.resolveAuth] -
	 *   resolves the logged-in OAuth credential or the legacy API key. When
	 *   omitted, `resolveApiKey` is treated as a legacy API key.
	 * @param {() => unknown} [dependencies.resolveAttachments]
	 * @param {import("@deepseek-ai/dsh-llm").ImageAttachmentAccessResolver} [dependencies.resolveImageAccess]
	 * @param {() => Map<string, import("./modelsdev.js").ExternalEntry>} [dependencies.metadata] -
	 *   the live `models.dev` catalog — the only metadata source.
	 */
	constructor({ options, resolveApiKey, resolveAuth, resolveAttachments, resolveImageAccess, metadata, loadMetadata, locale }) {
		super();
		this.dependencies = { options, resolveApiKey, resolveAuth, resolveAttachments, resolveImageAccess, metadata, loadMetadata, locale };
	}

	/** The active UI language for displayed labels ("zh" | "en"). */
	uiLocale() {
		return this.dependencies.locale?.() ?? "zh";
	}

	/** The live catalog when the host has loaded one, else an empty map. */
	catalog() {
		return this.dependencies.metadata?.() ?? new Map();
	}

	/**
	 * The resolved entry for one model, with the live catalog loaded if the
	 * entry needs it.
	 *
	 * A stored entry carries its own `api`, capacities and modalities, so it
	 * needs nothing else — that is what makes an offline deployment work. An
	 * entry lacking a protocol (a hand-written one, or one stored before the
	 * card wrote `api`) has to consult the catalog, so wait for that load
	 * instead of guessing a wire and failing obscurely at the gateway.
	 * @param {string} id
	 * @param {Record<string, unknown> & { id?: string }} entry
	 * @param {"zh"|"en"} [locale] - language for the displayed capability tags.
	 * @returns {Promise<ReturnType<typeof resolveEntry>>}
	 */
	async resolvedEntry(id, entry, locale) {
		const first = resolveEntry(id, entry, this.catalog(), locale);
		if (first.api !== undefined) return first;
		await this.dependencies.loadMetadata?.();
		const second = resolveEntry(id, entry, this.catalog(), locale);
		if (second.api === undefined) {
			throw new LlmError(
				`model "${id}" has no known wire protocol: enable it from the plugin card while online so the entry records one, or set "api" on its settings entry`,
				"INVALID_REQUEST"
			);
		}
		return second;
	}

	/** @override */
	providerInfo(provider) {
		// Deliberately NOT "OpenCode GO": that name belongs to the llm-pi-ai
		// route a user may also configure, and two identical labels in the model
		// picker cannot be told apart.
		return { id: provider, name: "OpenCode GO Plus" };
	}

	/** @override */
	providerRetryPolicy() {
		// The gateway TLS and upstream pool are flaky, so the transient set is
		// wider than the harness default and the count comes from `retries`.
		// The runtime captures this once per registration, so a change to
		// `retries` has to re-register — the host does that in `onChange`.
		const retries = this.dependencies.options().retries;
		return {
			mode: "normal",
			maxRetries: Number.isInteger(retries) && retries >= 0 ? retries : 3,
			retryableCodes: ["EMPTY_RESPONSE", "RATE_LIMIT", "SERVER", "TIMEOUT", "TRANSPORT", "PROVIDER_ERROR"],
			initialDelayMs: 800,
			maxDelayMs: 15000,
			jitterRatio: 0.1
		};
	}

	/** @override */
	imageRequestTarget(_provider, _model, image) {
		return imageRequestTarget(image, image?.width, image?.height);
	}

	/** Current settings generation's resolved entries (catalog when unset). */
	entries() {
		const config = this.dependencies.options();
		const live = this.catalog();
		const locale = this.uiLocale();
		return servedEntries(config.models, config.modelSource, live)
			.map((model) => ({ id: model.id, entry: resolveEntry(model.id, model, live, locale) }));
	}

	/** @override */
	async listModels(provider) {
		// the picker is typically the first consumer after a cold start, so let
		// the catalog load land before answering with bare ids
		if (this.catalog().size === 0) await this.dependencies.loadMetadata?.();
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
		const resolved = await this.resolvedEntry(model, entry, locale);
		const reasoning = resolved.reasoning === true && Array.isArray(resolved.efforts) && resolved.efforts.length > 0
			? {
				efforts: ["off", ...resolved.efforts].map((id) => ({
					id: /** @type {any} */ (ReasoningEffortId(id)),
					name: effortLabel(id, locale)
				})),
				...(resolved.efforts.includes("high") || resolved.efforts.includes("max")
					? { defaultEffort: /** @type {any} */ (ReasoningEffortId(resolved.efforts.includes("high") ? "high" : "max")) }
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
			// the REQUEST cap (not the model's capability): the harness materializes
			// this when a caller names none, so reporting the 384k capability here
			// would ask every request for 384k output tokens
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

	/** @override */
	/**
	 * @override
	 *
	 * Every protocol decision lives in `pi-wire`: the model descriptor carries
	 * the model's own `api`, pi-ai encodes the request for it, and the event
	 * mapping back to harness chunks is protocol-independent. What stays here is
	 * what pi-ai cannot know — the route's own configuration, the credential
	 * reference, request images, and the gateway's session header.
	 */
	async *stream(options) {
		const config = this.dependencies.options();
		const route = options.provider ?? config.providerRoute;
		if (route !== config.providerRoute) {
			throw new LlmError(`route "${route}" is not served by this adapter`, "INVALID_REQUEST");
		}
		const auth = typeof this.dependencies.resolveAuth === "function"
			? await this.dependencies.resolveAuth()
			: { kind: "apiKey", apiKey: await this.dependencies.resolveApiKey(config.apiKeyEnv) };
		const key = assertUsableApiKey(auth.apiKey, "dsh-opencode-go-plus", config.apiKeyEnv);
		const oauth = auth.kind === "oauth";
		if (oauth && (typeof auth.orgId !== "string" || auth.orgId.length === 0)) {
			throw new LlmError("OpenCode account sign-in has no workspace selected — sign in again from the plugin card", "MISSING_CREDENTIAL");
		}

		const entry = config.models.find((candidate) => candidate.id === options.model) ?? { id: options.model };
		const resolved = await this.resolvedEntry(options.model, entry, this.uiLocale());
		const acceptsImages = Array.isArray(resolved.input) && resolved.input.includes("image");
		const images = await prepareImages(options, this.dependencies.resolveAttachments?.(), acceptsImages);

		const model = toPiModel({
			id: options.model,
			resolved,
			// Account sessions use the canonical protocol-specific inference routes;
			// legacy API keys keep the configured gateway base unchanged.
			baseURL: oauth ? oauthInferenceBase(config.baseURL, resolved.api) : config.baseURL,
			provider: config.providerRoute
		});
		const context = toPiContext({ options, images, api: resolved.api, provider: config.providerRoute });

		// An auxiliary call (the session-title generator) must not spend the
		// model's thinking budget: a title costs one short round trip.
		const auxiliary = options.purpose === "session-title";
		const effort = auxiliary ? undefined : /** @type {string|undefined} */ (options.reasoningEffort);
		// A caller-named cap wins; otherwise the route default, clamped.
		const maxTokens = options.maxTokens !== undefined && options.maxTokens > 0
			? Math.max(options.maxTokens, 1024)
			: requestOutputCap(resolved, config);

		// A Console session token rides the same per-wire auth as a key (pi-ai's
		// OpenAI SDKs send Bearer, its Anthropic SDK sends x-api-key), but on the
		// canonical `/inference/go/*` routes and with the gateway's Console
		// identity headers. `x-opencode-org-id` is the inference-workspace header;
		// `x-org-id` is only for Console API calls such as usage.
		const authHeaders = oauth
			? {
				"x-opencode-org-id": String(auth.orgId),
				"x-opencode-client": "dsh-opencode-go-plus",
				"x-opencode-request": randomUUID()
			}
			: {};
		yield* streamVia({
			model,
			context,
			options: {
				apiKey: key,
				// pi-ai owns the protocol's auth header; these ride alongside it.
				// `x-opencode-session` is required by the gateway for routing.
				headers: {
					...attributionHeaders(),
					...authHeaders,
					// The gateway 400s any request without this header (verified
					// against both the official domain and relays). Every DSH
					// caller stamps a session id (agent loop, compaction,
					// session title, headless), so this is normally the real
					// per-conversation id — but a caller that omits it would 400
					// outright, so fall back to a route-stable sentinel that
					// keeps the request routable.
					"x-opencode-session": String(
						options.sessionId !== undefined && options.sessionId !== null
							? options.sessionId
							: "dsh-opencode-go-plus"
					)
				},
				// the harness owns retries (dsh-llm-retry); pi-ai must not add its own
				maxRetries: 0,
				// Without this the Anthropic SDK applies its own 10-minute default,
				// so a stalled connection hangs the turn instead of failing fast
				// into the harness's retry path.
				timeoutMs: config.streamTimeoutMs,
				...(effort !== undefined && effort !== "off" ? { reasoning: effort } : {}),
				maxTokens,
				...(typeof options.temperature === "number" ? { temperature: options.temperature } : {}),
				...(options.signal !== undefined ? { signal: options.signal } : {})
			}
		});
	}
}
