import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CARD_PREFIXES, cardCss, usageWidgetCss } from "../lib/client-theme.js";

const bundles = [
	{ file: "commandcode-plus/lib/client.js", kind: "commandcode", prefix: CARD_PREFIXES.commandcode },
	{ file: "opencode-go-plus/lib/client.js", kind: "opencode", prefix: CARD_PREFIXES.opencode },
	{ file: "opendesign-plus/lib/client.js", kind: "opendesign", prefix: CARD_PREFIXES.opendesign }
];

function embeddedCss(source, name) {
	const marker = new RegExp(`// @dsh-${name}-css-start[^\\n]*\\n([\\s\\S]*?)\\n[ \\t]*// @dsh-${name}-css-end`);
	const match = source.match(marker);
	assert.ok(match, `generated ${name} CSS markers are missing; run \`pnpm sync:ui\``);
	return match[1]
		.split("\n")
		.map((line) => JSON.parse(line.trim().replace(/,$/, "")))
		.join("\n");
}

for (const { file, kind, prefix } of bundles) {
	test(`${file} embeds the canonical card and sidebar stylesheets for ${kind}`, () => {
		const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
		assert.equal(embeddedCss(source, "card"), cardCss(prefix), "run `pnpm sync:ui` to refresh the embedded card stylesheet");
		assert.equal(embeddedCss(source, "sidebar"), usageWidgetCss(kind), "run `pnpm sync:ui` to refresh the embedded sidebar stylesheet");
		// The shell and every shared component are present in the bundle markup
		// (class literals only, not just the generated stylesheet rules).
		const markup = source
			.replace(/\/\/ @dsh-card-css-start[\s\S]*?\/\/ @dsh-card-css-end/, "")
			.replace(/\/\/ @dsh-sidebar-css-start[\s\S]*?\/\/ @dsh-sidebar-css-end/, "");
		const classes = new Set();
		for (const match of markup.matchAll(/className:\s*"([^"]+)"/g)) {
			for (const token of match[1].split(/\s+/)) classes.add(token);
		}
		for (const suffix of ["card", "head", "title-row", "badge", "section", "section-head", "section-title", "field-group", "btn", "primary", "pending", "seg-btn", "list", "cand"]) {
			assert.ok(classes.has(`${prefix}-${suffix}`), `${file} is missing ${prefix}-${suffix} markup`);
		}
	});
}

test("cardCss is deterministic, validated, and only emits theme-token colours", () => {
	assert.equal(cardCss("ccgp"), cardCss("ccgp"));
	assert.notEqual(cardCss("ccgp"), cardCss("ocgp"));
	assert.throws(() => cardCss("Bad Prefix"), /lowercase alphanumeric/);
	const css = cardCss("ccgp");
	assert.match(css, /\.ccgp-chip\[aria-pressed="true"\]:hover:not\(:disabled\)\{background:var\(--dsw-alias-button-primary-hover\)/);
	assert.match(css, /\.ccgp-seg-btn\[aria-pressed="true"\]:hover\{background:var\(--dsw-alias-button-primary-hover\)/);
	assert.match(css, /\.ccgp-seg-btn:focus-visible\{outline-offset:-2px\}/);
	assert.match(css, /\.ccgp-check:has\(input:not\(:disabled\)\)\{cursor:pointer\}/);
	assert.match(css, /\.ccgp-option:hover:has\(input:not\(:disabled\)\)\{background:var\(--dsw-alias-interactive-bg-hover\)\}/);
	assert.match(css, /\.ccgp-btn\{[^}]*min-height:32px[^}]*\}/);
	assert.match(css, /\.ccgp-field\{[^}]*min-width:min\(180px,100%\)[^}]*\}/);
	assert.match(css, /\.ccgp-row-top\{align-items:flex-start\}/);
	assert.match(css, /\.ccgp-field-group\.ccgp-field-grow\{flex:2 1 320px\}/);
	assert.match(css, /\.ccgp-field-group\.ccgp-field-compact\{flex:1 1 200px;max-width:320px\}/);
	assert.match(css, /\.ccgp-select-wrap>\.ccgp-field\{appearance:none;-webkit-appearance:none;width:100%;min-width:0;padding-right:32px;padding-top:0;padding-bottom:0;line-height:30px;cursor:pointer\}/);
	assert.match(css, /\.ccgp-select-wrap::after\{content:"";position:absolute;right:12px;top:50%;width:6px;height:6px;border-right:1\.5px solid var\(--dsw-alias-label-secondary\);border-bottom:1\.5px solid var\(--dsw-alias-label-secondary\);transform:translateY\(-65%\) rotate\(45deg\);pointer-events:none\}/);
	for (const prefix of Object.values(CARD_PREFIXES)) {
		for (const rule of cardCss(prefix).split("\n")) {
			// Every colour comes from a --dsw-* theme token. The only literal is the
			// warning-token fallback that the host tokens already use elsewhere.
			const withoutTokens = rule.replace(/var\(--dsw-[^)]+(?:\([^)]*\))?\)/g, "").replace(/#c98a00/g, "");
			assert.doesNotMatch(withoutTokens, /#[0-9a-f]{3,8}\b|\brgb\(|\bhsl\(/i, `hard-coded colour in ${rule}`);
		}
	}
});

test("usageWidgetCss shares one layout and token set across all three widgets", () => {
	assert.equal(usageWidgetCss("commandcode"), usageWidgetCss("commandcode"));
	assert.throws(() => usageWidgetCss("unknown"), /unknown plugin/);
	for (const kind of ["commandcode", "opencode", "opendesign"]) {
		const css = usageWidgetCss(kind);
		assert.match(css, /\{box-sizing:border-box;width:100%;min-width:0;padding:6px 6px 4px;display:flex;flex-direction:column;gap:4px;border-top:1px solid var\(--dsw-alias-border-l2\)/);
		assert.match(css, /height:5px;border-radius:3px;background:var\(--dsw-alias-border-l2\)/);
		assert.match(css, /width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:8px/);
		for (const rule of css.split("\n")) {
			const withoutTokens = rule.replace(/var\(--dsw-[^)]+(?:\([^)]*\))?\)/g, "").replace(/#c98a00/g, "");
			assert.doesNotMatch(withoutTokens, /#[0-9a-f]{3,8}\b|\brgb\(|\bhsl\(/i, `hard-coded colour in ${rule}`);
		}
	}
});
