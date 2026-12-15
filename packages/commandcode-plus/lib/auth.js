// @ts-check
/**
 * Command Code Studio browser sign-in (`cmd login` loopback callback flow).
 *
 * Unlike OAuth device authorization, Command Code Studio redirects back to a
 * short-lived loopback HTTP server (`http://127.0.0.1:<port>/callback`) with the
 * user's API key (`apiKey`), identity (`userId`, `userName`), and key label
 * (`keyName`). The host binds the loopback server, verifies the random CSRF
 * `state`, immediately 303-redirects to `/done` so the credential never lingers in
 * browser history, and persists `apiKey` in DSH's credential store.
 *
 * @module dsh-commandcode-plus/auth
 */

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

export const STUDIO_ORIGIN = "https://commandcode.ai";
export const AUTH_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Generate a 256-bit URL-safe state token for CSRF protection on `/callback`.
 * @returns {string}
 */
export function generateAuthState() {
	return randomBytes(32).toString("base64url");
}

/**
 * Build the Studio CLI sign-in URL targeting the ephemeral loopback server.
 * @param {object} opts
 * @param {number} opts.port
 * @param {string} opts.state
 * @param {string} [opts.studioOrigin]
 * @returns {string}
 */
export function buildCommandAuthUrl({ port, state, studioOrigin = STUDIO_ORIGIN }) {
	const callback = `http://127.0.0.1:${port}/callback`;
	return `${studioOrigin}/studio/auth/cli?callback=${encodeURIComponent(callback)}&state=${encodeURIComponent(state)}&mode=redirect`;
}

/**
 * @param {string} title
 * @param {string} message
 * @param {boolean} [ok]
 */
function renderHtmlPage(title, message, ok = false) {
	const escape = (/** @type {string} */ s) => s
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
	const accent = ok ? "#16a34a" : "#dc2626";
	return `<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)}</title></head>`
		+ `<body style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:72px auto;padding:0 20px;text-align:center;color:#111">`
		+ `<h1 style="font-size:20px;color:${accent};margin-bottom:8px">${escape(title)}</h1>`
		+ `<p style="font-size:14px;color:#555;line-height:1.5">${escape(message)}</p>`
		+ `</body></html>`;
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
function applyCorsHeaders(req, res) {
	const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
	if (origin === STUDIO_ORIGIN || /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin)) {
		res.setHeader("access-control-allow-origin", origin);
	} else {
		res.setHeader("access-control-allow-origin", STUDIO_ORIGIN);
	}
	res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
	res.setHeader("access-control-allow-headers", "Content-Type");
	if (req.headers["access-control-request-private-network"] === "true") {
		res.setHeader("access-control-allow-private-network", "true");
	}
}

/**
 * Start an ephemeral `127.0.0.1:0` HTTP callback server for Command Code Studio login.
 * @param {object} opts
 * @param {string} opts.state
 * @param {string} [opts.studioOrigin]
 * @param {number} [opts.timeoutMs]
 * @param {(result: { apiKey: string, userId: string, userName: string, keyName: string }) => Promise<void> | void} opts.onComplete
 * @param {(message: string, denied?: boolean) => Promise<void> | void} opts.onError
 * @returns {Promise<{ port: number, authUrl: string, close: () => void }>}
 */
export async function createCommandAuthServer({
	state,
	studioOrigin = STUDIO_ORIGIN,
	timeoutMs = AUTH_TIMEOUT_MS,
	onComplete,
	onError
}) {
	let settled = false;
	/** @type {ReturnType<typeof setTimeout>|undefined} */
	let timer;
	const close = () => {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
		server.closeIdleConnections?.();
		server.close();
	};
	const finishError = async (/** @type {string} */ msg, denied = false) => {
		if (settled) return;
		settled = true;
		close();
		await onError(msg, denied);
	};
	const finishComplete = async (/** @type {{ apiKey: string, userId: string, userName: string, keyName: string }} */ creds) => {
		if (settled) return;
		settled = true;
		close();
		await onComplete(creds);
	};

	const server = createServer((req, res) => {
		applyCorsHeaders(req, res);
		if (req.method === "OPTIONS") {
			res.writeHead(204);
			res.end();
			return;
		}
		let url;
		try {
			url = new URL(req.url ?? "/", "http://127.0.0.1");
		} catch {
			res.writeHead(400, { "content-type": "application/json" });
			res.end(JSON.stringify({ success: false, error: "bad request" }));
			return;
		}

		if (url.pathname === "/done") {
			const status = url.searchParams.get("status");
			const html = status === "ok"
				? renderHtmlPage("Signed in to Command Code", "Authentication complete. You can close this tab and return to DeepSeek Harness.", true)
				: renderHtmlPage("Command Code Sign-in", "You can close this tab and return to DeepSeek Harness.", false);
			res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", connection: "close" });
			res.end(html);
			return;
		}

		if (url.pathname !== "/callback") {
			res.writeHead(404, { "content-type": "text/plain; charset=utf-8", connection: "close" });
			res.end("Not Found");
			return;
		}

		if (req.method === "GET") {
			const params = url.searchParams;
			const reqState = params.get("state") ?? "";
			if (reqState !== state) {
				res.writeHead(403, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", connection: "close" });
				res.end(renderHtmlPage("Invalid state token", "The state token did not match this login attempt. Return to DeepSeek Harness and try again."));
				return;
			}
			const err = params.get("error");
			if (err) {
				const desc = params.get("error_description") || err;
				const denied = err === "access_denied";
				res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", connection: "close" });
				res.end(renderHtmlPage(
					denied ? "Sign-in cancelled" : "Sign-in failed",
					denied ? "You cancelled sign-in in Command Code. Return to DeepSeek Harness." : desc
				), () => {
					void finishError(denied ? "sign-in cancelled in Command Code" : desc, denied);
				});
				return;
			}
			const apiKey = (params.get("apiKey") ?? "").trim();
			const userId = params.get("userId") ?? "";
			const userName = params.get("userName") ?? "";
			const keyName = params.get("keyName") ?? "";
			if (!apiKey) {
				res.writeHead(400, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", connection: "close" });
				res.end(renderHtmlPage("Missing API key", "The callback did not include an API key. Return to DeepSeek Harness and retry."));
				return;
			}
			res.writeHead(303, { location: "/done?status=ok", "cache-control": "no-store", "content-length": "0" });
			res.end(() => {
				void finishComplete({ apiKey, userId, userName, keyName });
			});
			return;
		}

		if (req.method === "POST") {
			/** @type {Buffer[]} */
			const chunks = [];
			req.on("data", (chunk) => chunks.push(chunk));
			req.on("end", () => {
				let body;
				try {
					body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
				} catch {
					res.writeHead(400, { "content-type": "application/json" });
					res.end(JSON.stringify({ success: false, error: "Invalid JSON" }));
					return;
				}
				if (!body || typeof body !== "object" || body.state !== state) {
					res.writeHead(403, { "content-type": "application/json" });
					res.end(JSON.stringify({ success: false, error: "Invalid state token" }));
					return;
				}
				if (typeof body.error === "string" && body.error.length > 0) {
					const denied = body.error === "access_denied";
					const desc = typeof body.error_description === "string" && body.error_description.length > 0
						? body.error_description
						: body.error;
					res.writeHead(200, { "content-type": "application/json" });
					res.end(JSON.stringify({ success: true }), () => {
						void finishError(denied ? "sign-in cancelled in Command Code" : desc, denied);
					});
					return;
				}
				const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
				if (!apiKey) {
					res.writeHead(400, { "content-type": "application/json" });
					res.end(JSON.stringify({ success: false, error: "Missing apiKey" }));
					return;
				}
				res.writeHead(200, { "content-type": "application/json" });
				res.end(JSON.stringify({ success: true }), () => {
					void finishComplete({
						apiKey,
						userId: typeof body.userId === "string" ? body.userId : "",
						userName: typeof body.userName === "string" ? body.userName : "",
						keyName: typeof body.keyName === "string" ? body.keyName : ""
					});
				});
			});
			return;
		}

		res.writeHead(405, { "content-type": "application/json" });
		res.end(JSON.stringify({ success: false, error: "Method not allowed" }));
	});

	await new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			server.off("error", reject);
			resolve();
		});
	});
	const addr = server.address();
	if (!addr || typeof addr === "string") {
		close();
		throw new Error("failed to bind loopback callback port");
	}
	timer = setTimeout(() => {
		void finishError("sign-in timed out — start again", false);
	}, timeoutMs);
	timer.unref?.();

	return {
		port: addr.port,
		authUrl: buildCommandAuthUrl({ port: addr.port, state, studioOrigin }),
		close
	};
}
