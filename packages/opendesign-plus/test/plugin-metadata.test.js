import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assertDshPluginManifest } from "@yumusb/dsh-plugin-kit/testing";

test("package publishes DSH-localized OpenDesign metadata", async () => {
	const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
	assertDshPluginManifest(manifest, {
		name: "dsh-opendesign-plus",
		icon: "assets/opendesign-plus.svg"
	});
	const en = JSON.parse(await readFile(new URL("../locale/en.json", import.meta.url), "utf8"));
	const zh = JSON.parse(await readFile(new URL("../locale/zh.json", import.meta.url), "utf8"));
	const icon = await readFile(new URL("../assets/opendesign-plus.svg", import.meta.url), "utf8");

	assert.match(icon, /^<svg\b/);
	assert.ok(Buffer.byteLength(icon, "utf8") <= 256 * 1024);
	assert.equal(en.meta.title, "OpenDesign Plus");
	assert.equal(zh.meta.title, "OpenDesign Plus");
	assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
	assert.match(import.meta.resolve("dsh-opendesign-plus/locale/zh.json"), /locale\/zh\.json$/);
});
