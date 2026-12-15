// @ts-check
/**
 * Shared Cordis host, credential, HTTP route, and browser bundle mounting
 * helpers across DSH host generations.
 *
 * @module @yumusb/dsh-plugin-kit/host-helpers
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { LlmError, assertUsableApiKey, launchEnvironmentOf } from "./compat.js";

/**
 * Read an effective settings value on both DSH settings generations. DSH
 * <= 0.1.6 exposes `get()`; DSH >= 0.1.7 exposes Loader Config projections
 * through `describe()` and no longer has `get()`.
 *
 * @param {any} ctx
 * @param {string} ns
 * @returns {any}
 */
export function settingsValue(ctx, ns) {
	if (typeof ctx.settings.get === "function") return ctx.settings.get(ns);
	if (typeof ctx.settings.describe !== "function") return undefined;
	return ctx.settings.describe().find((entry) => entry.ns === ns)?.value;
}

/**
 * Resolve an optional credential string from `ctx.get("credentials")` or the
 * launch environment fallback.
 * @param {any} ctx
 * @param {string} refName
 * @returns {Promise<string|undefined>}
 */
export async function resolveCredential(ctx, refName) {
	const credentials = ctx.get("credentials");
	const hit = credentials !== undefined ? await credentials.resolve(refName) : launchEnvironmentOf(ctx).get(refName);
	const value = /** @type {any} */ (hit)?.value;
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Require and validate a non-empty, header-safe credential.
 * @param {any} ctx
 * @param {string} refName
 * @param {string} [pkg]
 * @returns {Promise<string>}
 */
export async function requireCredential(ctx, refName, pkg = "@yumusb/dsh-plugin-kit") {
	const value = await resolveCredential(ctx, refName);
	if (value === undefined) {
		throw new LlmError(
			`no API key — store credential ${refName} (Web Settings → Models, or ~/.dsh/.credentials.yaml)`,
			"MISSING_CREDENTIAL"
		);
	}
	return assertUsableApiKey(value, pkg, refName);
}

/**
 * Read a JSON-shaped request body.
 * @param {import("node:http").IncomingMessage} req
 * @returns {Promise<Record<string, unknown>>}
 */
export function readJsonBody(req) {
	return new Promise((resolve, reject) => {
		/** @type {Buffer[]} */
		const chunks = [];
		req.on("data", (chunk) => chunks.push(chunk));
		req.on("end", () => {
			try {
				const text = Buffer.concat(chunks).toString("utf8");
				resolve(text.length === 0 ? {} : JSON.parse(text));
			} catch {
				reject(new Error("invalid JSON body"));
			}
		});
		req.on("error", reject);
	});
}

/**
 * The wire base for gateway listing: settings `baseURL` with its version
 * segment (`.../v1`) normalized.
 * @param {string} baseURL
 * @returns {string}
 */
export function wireBase(baseURL) {
	const base = String(baseURL ?? "").replace(/\/+$/, "");
	return /\/v\d+$/.test(base) ? base : `${base}/v1`;
}

/**
 * Refuse a state-changing request a random web page could forge.
 * @param {import("node:http").IncomingMessage} req
 */
export function assertMutationRequest(req) {
	const method = String(req.method ?? "GET").toUpperCase();
	if (method !== "POST") throw new Error(`${method} is not allowed here; use POST`);
	const headers = /** @type {any} */ (req.headers ?? {});
	const site = headers["sec-fetch-site"];
	if (typeof site === "string" && site.length > 0 && site !== "same-origin" && site !== "none") {
		throw new Error("cross-site requests are refused");
	}
	const contentType = headers["content-type"];
	if (typeof contentType === "string" && contentType.length > 0 && !contentType.toLowerCase().startsWith("application/json")) {
		throw new Error("content-type must be application/json");
	}
}

/**
 * A short content hash for cache-busted bundle URLs.
 * @param {string} text
 * @returns {string}
 */
export function shortHash(text) {
	return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

/**
 * Inject one graph row into the index.html boot manifest
 * (`window.__DSH_BOOT__ = [...]`), skipping when the id is already present.
 * @param {string} html
 * @param {{ id: string, url: string, rev: string, inject?: string[], immediately?: boolean }} row
 * @returns {string}
 */
export function injectGraphRow(html, row) {
	const marker = "window.__DSH_BOOT__ = ";
	const start = html.indexOf(marker);
	if (start === -1) return html;
	const bodyStart = start + marker.length;
	const end = html.indexOf("</script>", bodyStart);
	if (end === -1) return html;
	let graph;
	try {
		graph = JSON.parse(html.slice(bodyStart, end).trim());
	} catch {
		return html;
	}
	if (!Array.isArray(graph)) return html;
	if (graph.some((entry) => entry !== null && typeof entry === "object" && entry.id === row.id)) return html;
	graph.push(row);
	return html.slice(0, bodyStart) + JSON.stringify(graph).replaceAll("<", "\\u003c") + html.slice(end);
}

/**
 * Self-host a plugin's browser `client.js` bundle and inject its boot-graph row.
 * @param {any} ctx
 * @param {object} opts
 * @param {string} opts.id
 * @param {string} opts.routePath
 * @param {URL | string} opts.bundleUrl
 * @param {string[]} [opts.inject]
 * @param {boolean} [opts.immediately]
 * @returns {boolean} whether the bundle file was present and mounted
 */
export function mountClientBundle(
	ctx,
	{ id, routePath, bundleUrl, inject = ["@deepseek-ai/dsh-client-runtime"], immediately = true }
) {
	/** @type {Buffer|null} */
	let bundleBytes = null;
	try {
		bundleBytes = readFileSync(bundleUrl);
	} catch {
		return false;
	}
	const bytes = /** @type {Buffer} */ (bundleBytes);
	const rev = shortHash(bytes.toString("utf8"));
	const serveBundle = async (_req, res) => {
		res.setHeader("content-type", "text/javascript; charset=utf-8");
		res.setHeader("cache-control", "no-cache");
		let latest = bytes;
		try {
			latest = readFileSync(bundleUrl);
		} catch {
			// startup bytes are the fallback
		}
		res.end(latest);
	};
	ctx.effect(() => ctx.webServer.register({
		kind: "exact",
		path: routePath,
		handler: serveBundle
	}), `${id}: client bundle route`);
	ctx.effect(() => ctx.webServer.tapIndex((html) => injectGraphRow(html, {
		id,
		url: `${routePath}?rev=${rev}`,
		rev,
		inject,
		immediately
	})), `${id}: boot graph injection`);
	return true;
}

/**
 * Configure standard uncached JSON headers on an HTTP response.
 * @param {import("node:http").ServerResponse} res
 */
export function jsonResponse(res) {
	res.setHeader("content-type", "application/json; charset=utf-8");
	res.setHeader("cache-control", "no-store");
}

/**
 * Active UI language (`"zh"` | `"en"`) from DSH's `locale` namespace.
 * @param {any} ctx
 * @returns {"zh"|"en"}
 */
export function uiLocale(ctx) {
	return settingsValue(ctx, "locale")?.preference === "en" ? "en" : "zh";
}

/**
 * Run `worker` over `items` with at most `limit` in flight, preserving order.
 * @template T, R
 * @param {ReadonlyArray<T>} items
 * @param {number} limit
 * @param {(item: T, index: number) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
export async function mapLimit(items, limit, worker) {
	const results = new Array(items.length);
	let next = 0;
	const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
		for (;;) {
			const index = next++;
			if (index >= items.length) return;
			results[index] = await worker(items[index], index);
		}
	});
	await Promise.all(runners);
	return results;
}

const ROUTE_KEY_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Bind plugin configuration across DSH settings generations (`0.1.0–0.1.1`
 * `register`, `0.1.2–0.1.6` `installSection`, and `0.1.7+` Loader Config).
 * @param {any} ctx
 * @param {object} opts
 * @param {string} opts.ns
 * @param {(raw: unknown) => any} opts.Config
 * @param {Record<string, unknown>} [opts.rawConfig]
 */
export function createSettingsBinding(ctx, { ns, Config, rawConfig = {} }) {
	const legacySettings = typeof ctx.settings.register === "function"
		&& typeof ctx.settings.get === "function";
	const legacySectionInstaller = legacySettings
		&& typeof ctx.settings.installSection === "function";
	let directConfig = rawConfig;
	let current = () => directConfig;
	let lastRaw = /** @type {unknown} */ (undefined);
	let memoized = /** @type {any} */ (undefined);

	const invalidate = () => {
		lastRaw = undefined;
		memoized = undefined;
	};
	const resolved = () => {
		const raw = current();
		if (raw === lastRaw && memoized !== undefined) return memoized;
		const next = Config(raw);
		lastRaw = raw;
		memoized = next;
		return next;
	};
	resolved();

	/** @param {() => void} onChange */
	const attach = (onChange) => {
		const runChange = () => {
			invalidate();
			onChange();
		};
		const hooks = {
			setSource: (source) => {
				current = source;
				invalidate();
			},
			onChange: runChange
		};
		if (legacySectionInstaller) {
			ctx.settings.installSection(ctx, ns, Config, rawConfig, hooks);
		} else if (legacySettings) {
			const scope = ctx.settings.register(ns, Config, { base: rawConfig });
			current = typeof scope?.get === "function"
				? () => scope.get()
				: () => ctx.settings.get(ns) ?? rawConfig;
			runChange();
			if (typeof scope?.watch === "function") {
				ctx.effect(() => scope.watch(runChange), `${ns}: legacy settings watcher`);
			}
		} else {
			if (typeof ctx.settings.configure === "function") {
				ctx.effect(() => ctx.settings.configure({ auto: false }, ctx.fiber), `${ns}: settings presentation`);
			}
			runChange();
		}
	};

	/** @param {Record<string, unknown>} patch */
	const updateOwnConfig = async (patch) => {
		if (legacySettings) {
			await ctx.settings.update(ns, patch);
			return resolved();
		}
		const entry = ctx.fiber?.entry;
		const editor = ctx.get("configEditor");
		if (entry !== undefined && typeof editor?.edit === "function") {
			/** @type {Record<string, unknown>|undefined} */
			let written;
			await editor.edit(entry, (raw) => {
				const base = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
				written = { ...base, ...structuredClone(patch) };
				Config(written);
				return written;
			});
			return Config(written ?? { ...resolved(), ...patch });
		}
		if (typeof ctx.settings.update === "function") {
			const targetNs = ctx.fiber?.entry?.options?.id ?? ns;
			await ctx.settings.update(targetNs, patch);
			return Config(settingsValue(ctx, targetNs) ?? { ...resolved(), ...patch });
		}
		throw new Error("DSH has no writable configuration service for this plugin");
	};

	return {
		legacySettings,
		invalidate,
		resolved,
		attach,
		updateOwnConfig
	};
}

/**
 * Conflict-tolerant LLM adapter registration with 30s retry on route collisions,
 * live `retries` replacement, and cleanup of the retry timer via `ctx.effect`.
 * @param {any} ctx
 * @param {object} opts
 * @param {string} opts.ns
 * @param {() => any} opts.resolved
 * @param {any} opts.adapter
 * @param {() => void} [opts.onAfterChange]
 */
export function createAdapterRegistrar(ctx, { ns, resolved, adapter, onAfterChange }) {
	/** @type {any} */
	let registration = null;
	/** @type {string|null} */
	let registeredRoute = null;
	let registeredRetries = resolved().retries;
	/** @type {ReturnType<typeof setInterval>|undefined} */
	let retryTimer;

	const stopRetry = () => {
		if (retryTimer !== undefined) {
			clearInterval(retryTimer);
			retryTimer = undefined;
		}
	};
	ctx.effect(() => () => stopRetry(), `${ns}: adapter registration retry cleanup`);

	const tryRegister = () => {
		const route = resolved().providerRoute;
		if (typeof route !== "string" || !ROUTE_KEY_RE.test(route)) return;
		if (route === registeredRoute) return;
		if (registration === null) {
			try {
				registration = ctx.llm.registerAdapter([route], adapter);
			} catch (error) {
				if (/** @type {any} */ (error)?.code !== "DUPLICATE_ADAPTER") throw error;
				if (retryTimer === undefined) {
					ctx.logger.warn(
						`${ns}: route "${route}" is currently owned by another adapter (llm-pi-ai?) — clear that route's configuration and restart dsh web; both routes work in parallel meanwhile; retrying every 30 s`
					);
					retryTimer = setInterval(function retry() {
						try {
							tryRegister();
						} catch {
							// keep retrying; the warn above explains the state
						}
					}, 30000);
					retryTimer.unref?.();
				}
				return;
			}
		} else {
			try {
				registration.replace([route]);
			} catch (error) {
				ctx.logger.error(
					`${ns}: keeping routes "${registeredRoute}" after a refused replace (${/** @type {any} */ (error)?.message ?? String(error)})`
				);
				return;
			}
		}
		registeredRoute = route;
		stopRetry();
	};
	tryRegister();

	const onConfigChange = () => {
		try {
			tryRegister();
			onAfterChange?.();
			if (registration !== null && registeredRetries !== resolved().retries) {
				registration.replace([resolved().providerRoute]);
				registeredRetries = resolved().retries;
			}
		} catch (error) {
			ctx.logger.error(`${ns}: adapter registration failed`);
			ctx.logger.error(/** @type {Error} */ (error));
		}
	};

	return { tryRegister, onConfigChange, stopRetry };
}

/**
 * Other configured routes serving the same upstream provider family (e.g. `llm-pi-ai`).
 * @param {any} ctx
 * @param {object} opts
 * @param {string} opts.ns - this plugin's own settings namespace.
 * @param {string} [opts.servicePrefix] - provider id prefix to match (e.g. `"commandcode"` or `"opencode-go"`).
 * @param {readonly string[]} [opts.servicePrefixes] - additional accepted provider id prefixes (for vendors known under aliases).
 */
export function findConflictingRoutes(ctx, { ns, servicePrefix, servicePrefixes }) {
	const prefixes = Array.isArray(servicePrefixes) ? [...servicePrefixes] : [];
	if (typeof servicePrefix === "string" && servicePrefix.length > 0) prefixes.push(servicePrefix);
	const conflicts = [];
	for (const entry of ctx.llm.listConfigurableProviders()) {
		if (entry.settingsNs === ns) continue;
		const provider = String(entry.provider ?? "");
		if (!prefixes.some((prefix) => provider === prefix || provider.startsWith(`${prefix}-`))) continue;
		const section = settingsValue(ctx, entry.settingsNs);
		if (section === undefined || section === null) continue;
		let profile = section;
		for (const key of entry.settingsPath) {
			profile = profile?.[key];
			if (profile === undefined || profile === null) break;
		}
		if (profile === undefined || profile === null) continue;
		conflicts.push({
			provider,
			displayName: entry.displayName ?? provider,
			settingsNs: entry.settingsNs,
			settingsPath: [...entry.settingsPath],
			apiKeyEnv: typeof profile.apiKeyEnv === "string" ? profile.apiKeyEnv : undefined,
			modelCount: Array.isArray(profile.models) ? profile.models.length : null,
			removable: entry.settingsPath.length > 0
		});
	}
	return conflicts;
}

/**
 * Create a deduplicating conflict logger for one plugin.
 * @param {any} ctx
 * @param {object} opts
 * @param {string} opts.ns
 * @param {string} [opts.servicePrefix]
 * @param {readonly string[]} [opts.servicePrefixes]
 * @param {string} opts.serviceLabel
 */
export function createConflictReporter(ctx, { ns, servicePrefix, servicePrefixes, serviceLabel }) {
	let lastSummary = "";
	return () => {
		try {
			const conflicts = findConflictingRoutes(ctx, { ns, servicePrefix, servicePrefixes });
			const summary = conflicts.map((entry) => entry.provider).sort().join(",");
			if (summary === lastSummary) return;
			lastSummary = summary;
			if (conflicts.length === 0) return;
			ctx.logger.warn(
				`${ns}: ${serviceLabel} is also configured on ${conflicts.map((entry) => `"${entry.provider}" (${entry.settingsNs})`).join(", ")} — `
				+ "every shared model will appear twice in the model picker; remove that route on the plugin card under Settings → Plugins"
			);
		} catch (error) {
			ctx.logger.warn(`${ns}: conflict check failed (${error instanceof Error ? error.message : String(error)})`);
		}
	};
}

/**
 * The provider route the harness default model currently points at, if set.
 * @param {any} ctx
 * @returns {string|undefined}
 */
export function defaultModelProvider(ctx) {
	const selection = settingsValue(ctx, "agent-default-model");
	const provider = selection?.provider;
	return typeof provider === "string" && provider.length > 0 ? provider : undefined;
}

/**
 * Remove one conflicting route from another plugin's user settings section,
 * refusing if the target is not a real conflict or still backs the default model.
 * @param {any} ctx
 * @param {object} opts
 * @param {string} opts.ns
 * @param {string} [opts.servicePrefix]
 * @param {readonly string[]} [opts.servicePrefixes]
 * @param {string} opts.serviceLabel
 * @param {string} opts.ownRoute
 * @param {string} opts.settingsNs
 * @param {string[]} opts.settingsPath
 */
export async function removeConflictingRoute(ctx, { ns, servicePrefix, servicePrefixes, serviceLabel, ownRoute, settingsNs, settingsPath }) {
	if (settingsNs.length === 0 || settingsPath.length === 0) {
		throw new Error("settingsNs and a non-empty settingsPath are required");
	}
	if (settingsNs === ns) {
		throw new Error("this route belongs to the plugin itself; disable models on the card instead");
	}
	const conflicts = findConflictingRoutes(ctx, { ns, servicePrefix, servicePrefixes });
	const target = conflicts.find((entry) => entry.settingsNs === settingsNs
		&& entry.settingsPath.length === settingsPath.length
		&& entry.settingsPath.every((key, index) => key === settingsPath[index]));
	if (target === undefined) {
		throw new Error(`that route is not a conflicting ${serviceLabel} route`);
	}
	const defaultProvider = defaultModelProvider(ctx);
	if (defaultProvider !== undefined && defaultProvider === target.provider) {
		throw new Error(`the default model still uses route "${target.provider}"; point the default model at "${ownRoute}" (or another provider) first, then remove this route`);
	}
	const descriptor = ctx.settings.describe().find((entry) => entry.ns === settingsNs);
	if (descriptor === undefined) throw new Error(`settings namespace "${settingsNs}" is not registered`);
	const user = structuredClone(descriptor.user ?? {});
	let parent = user;
	for (const key of settingsPath.slice(0, -1)) {
		parent = parent?.[key];
		if (parent === null || typeof parent !== "object") {
			throw new Error(`"${settingsNs}" has no user setting at ${settingsPath.join(".")} — it may come from the composition layer, which cannot be edited here`);
		}
	}
	delete parent[settingsPath[settingsPath.length - 1]];
	await ctx.settings.replace(settingsNs, user, descriptor.revision);
	return {
		removed: { settingsNs, settingsPath, provider: target.provider },
		remaining: findConflictingRoutes(ctx, { ns, servicePrefix, servicePrefixes })
	};
}

/** Read a response body as text without throwing if the stream fails. */
export async function responseText(res) {
	try {
		return await res.text();
	} catch {
		return "";
	}
}

/** Endpoint path one wire protocol posts to. */
export function completionPath(api) {
	if (api === "anthropic-messages") return "messages";
	if (api === "openai-responses") return "responses";
	return "chat/completions";
}

/** Deliberately empty validation probe body matching one wire protocol. */
export function probeBody(api, model) {
	return api === "openai-responses"
		? { model, max_output_tokens: 1, input: [] }
		: { model, max_tokens: 1, messages: [] };
}

/** Narrow matcher for explicit gateway model retirement/unavailability messages. */
export const MODEL_UNAVAILABLE_RE = /model is unavailable|model not (?:found|available)|no such model|unknown model|model does not exist|not a valid model|unsupported model|model has been (?:removed|retired|deprecated)/i;

/**
 * Classify one probe verdict for model availability independent of credential status.
 * @param {number} status
 * @param {string} message
 * @param {boolean} credentialRejected
 * @returns {"available"|"unavailable"|"blocked"|"unknown"}
 */
export function availabilityOf(status, message, credentialRejected) {
	if (MODEL_UNAVAILABLE_RE.test(message)) return "unavailable";
	if (credentialRejected || status === 0 || status === 401) return "unknown";
	if (status === 403) return "blocked";
	if (status >= 200 && status < 500) return "available";
	return "unknown";
}

/**
 * Probe one wire protocol with an intentionally invalid empty body so auth is
 * verified without generating any tokens.
 * @param {object} input
 * @param {string} input.baseURL
 * @param {string} input.api
 * @param {string} input.model
 * @param {number} input.timeoutMs
 * @param {Record<string, string>} input.headers
 */
export async function probeWireCredential({ baseURL, api, model, timeoutMs, headers }) {
	const url = `${wireBase(baseURL)}/${completionPath(api)}`;
	let res;
	try {
		res = await fetch(url, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json",
				...headers
			},
			body: JSON.stringify(probeBody(api, model)),
			signal: AbortSignal.timeout(timeoutMs)
		});
	} catch (error) {
		return {
			ok: false,
			status: 0,
			api,
			model,
			detail: error instanceof Error ? error.message : String(error),
			availability: "unknown"
		};
	}
	const text = await responseText(res).catch(() => "");
	let parsed = null;
	try { parsed = JSON.parse(text); } catch { /* non-JSON error page */ }
	const message = String(parsed?.error?.message ?? parsed?.message ?? text.slice(0, 200));
	const authFailure = res.status === 401 || /invalid.?api.?key|autherror|unauthor|authentication/i.test(message);
	const availability = availabilityOf(res.status, message, authFailure);
	if (res.ok) return { ok: true, status: res.status, api, model, verdict: "accepted", detail: message, availability };
	if (authFailure) return { ok: false, status: res.status, api, model, verdict: "rejected", detail: message, availability };
	if (res.status === 400) return { ok: true, status: res.status, api, model, verdict: "accepted", detail: message, availability };
	if (res.status === 403) return { ok: true, status: res.status, api, model, verdict: "accepted", blocked: true, detail: message, availability };
	return { ok: false, status: res.status, api, model, verdict: "rejected", detail: message, availability };
}
