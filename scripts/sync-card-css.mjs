#!/usr/bin/env node
// Regenerate the embedded settings-card and sidebar-widget stylesheets in every browser bundle.
// The canonical design contract lives in packages/plugin-kit/lib/client-theme.js.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CARD_PREFIXES, cardCss, usageWidgetCss } from "../packages/plugin-kit/lib/client-theme.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const bundles = [
	{ file: "packages/commandcode-plus/lib/client.js", kind: "commandcode", prefix: CARD_PREFIXES.commandcode },
	{ file: "packages/opencode-go-plus/lib/client.js", kind: "opencode", prefix: CARD_PREFIXES.opencode },
	{ file: "packages/opendesign-plus/lib/client.js", kind: "opendesign", prefix: CARD_PREFIXES.opendesign }
];
const markerPattern = (name) => new RegExp(`([ \\t]*// @dsh-${name}-css-start[^\\n]*\\n)[\\s\\S]*?([ \\t]*// @dsh-${name}-css-end)`);
const cardPattern = markerPattern("card");
const sidebarPattern = markerPattern("sidebar");
const renderLines = (css) => css.split("\n").map((line) => `\t\t\t\t${JSON.stringify(line)},`).join("\n");

let changed = 0;
for (const { file, kind, prefix } of bundles) {
	const path = join(root, file);
	const source = readFileSync(path, "utf8");
	if (!cardPattern.test(source)) throw new Error(`missing generated card CSS markers in ${file}`);
	if (!sidebarPattern.test(source)) throw new Error(`missing generated sidebar CSS markers in ${file}`);
	const next = source
		.replace(cardPattern, `$1${renderLines(cardCss(prefix))}\n$2`)
		.replace(sidebarPattern, `$1${renderLines(usageWidgetCss(kind))}\n$2`);
	if (next !== source) {
		writeFileSync(path, next);
		changed += 1;
	}
}
console.log(changed === 0 ? "card and sidebar CSS already in sync" : `updated card and sidebar CSS in ${changed} bundle(s)`);
