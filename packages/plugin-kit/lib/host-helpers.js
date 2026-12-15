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
