import assert from "node:assert/strict";
import test from "node:test";

import {
	assertMutationRequest,
	injectGraphRow,
	settingsValue,
	shortHash,
	wireBase
} from "../lib/host-helpers.js";

test("settingsValue supports both legacy get() and modern describe()", () => {
	assert.deepEqual(
		settingsValue({ settings: { get: (ns) => (ns === "locale" ? { preference: "en" } : undefined) } }, "locale"),
		{ preference: "en" }
	);
	assert.deepEqual(
		settingsValue({ settings: { describe: () => [{ ns: "locale", value: { preference: "zh" } }] } }, "locale"),
		{ preference: "zh" }
	);
});

test("wireBase, shortHash, and assertMutationRequest behave consistently", () => {
	assert.equal(wireBase("https://api.example.com/"), "https://api.example.com/v1");
	assert.equal(wireBase("https://api.example.com/v1/"), "https://api.example.com/v1");
	assert.equal(shortHash("abc").length, 12);

	assert.doesNotThrow(() => assertMutationRequest({ method: "POST", headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" } }));
	assert.throws(() => assertMutationRequest({ method: "GET", headers: {} }), /use POST/);
	assert.throws(() => assertMutationRequest({ method: "POST", headers: { "sec-fetch-site": "cross-site" } }), /cross-site/);
	assert.throws(() => assertMutationRequest({ method: "POST", headers: { "content-type": "text/plain" } }), /application\/json/);
});

test("injectGraphRow inserts once and escapes <", () => {
	const html = '<html><script>window.__DSH_BOOT__ = [{"id":"core"}]</script></html>';
	const once = injectGraphRow(html, { id: "my-plugin", url: "/my-plugin/client.js?rev=1", rev: "<tag>" });
	assert.match(once, /"id":"my-plugin"/);
	assert.doesNotMatch(once, /<tag>/);
	const twice = injectGraphRow(once, { id: "my-plugin", url: "/my-plugin/client.js?rev=1", rev: "<tag>" });
	assert.equal(twice, once);
});
